import React, { useRef, useEffect, useLayoutEffect, useState, useMemo, useCallback } from 'react';
import {
  Plus,
  Trash2,
  CheckSquare,
  Square,
  BookOpen,
  Scissors,
  RotateCw,
} from 'lucide-react';
import {
  CalloutBlock,
  DocBlock,
  DocumentModel,
  ImageBlock,
  Lang,
  PageOrientation,
  PageSetup,
  PaperSizeName,
  ParagraphBlock,
  ParagraphStyleName,
  SafeFontName,
  SectionBreakBlock,
  TableBlock,
  TableCellData,
  TextRun,
  TextSelectionRange,
  TocBlock,
} from '../types';
import { DrawingCanvasBlock } from './DrawingCanvasBlock';
import { DocumentRuler, RulerDragGuide } from './DocumentRuler';
import {
  applyDualScriptFontsToRuns,
  createDefaultRun,
  detectActiveScriptFonts,
  extractOutline,
  isCjkChar,
  normalizeRuns,
  replaceTextRunsSlice,
  sliceTextRuns,
} from '../utils/docAst';

export interface FocusCaretRequest {
  blockId: string;
  offset: number;
  endOffset?: number;
  seq: number;
}

interface DocumentCanvasStageProps {
  lang: Lang;
  doc: DocumentModel;
  zoom: number;
  showRuler: boolean;
  selectedBlockId: string | null;
  selectedCell: { row: number; col: number } | null;
  selectedDrawingItemIds: string[];
  defaultCjkFont: SafeFontName;
  defaultLatinFont: SafeFontName;
  selectionRange: TextSelectionRange | null;
  focusRequest: FocusCaretRequest | null;
  isDocumentAllSelected?: boolean;
  searchQuery: string;
  onZoomChange: (newZoom: number) => void;
  onSelectBlock: (blockId: string, cell?: { row: number; col: number } | null) => void;
  onSelectDrawingItems: (ids: string[]) => void;
  onSelectionChange: (range: TextSelectionRange | null) => void;
  onContextMenuRequest: (e: React.MouseEvent, blockId: string) => void;
  onUpdateBlock: (blockId: string, updater: (b: DocBlock) => DocBlock, recordUndo?: boolean) => void;
  onSplitParagraph: (blockId: string, offset: number) => void;
  onMergeWithPrevious: (blockId: string) => void;
  onInsertParagraphAfter: (blockId: string) => void;
  onInsertPageBreakAfter: (blockId: string) => void;
  onInsertSectionBreakAfter: (blockId: string) => void;
  onToggleSectionOrientation: (
    sectionIndex: number,
    sectionBreakBlockId: string | null,
    nextOrient: PageOrientation
  ) => void;
  onNavigateAdjacentParagraph: (currentBlockId: string, dir: -1 | 1, pos: 'start' | 'end') => void;
  onDeleteBlock: (blockId: string) => void;
  onMoveBlock: (blockId: string, dir: -1 | 1) => void;
  onDuplicateBlock: (blockId: string) => void;
  onUpdatePageSetup: (patch: Partial<PageSetup>, recordUndo?: boolean) => void;
  onUpdateParagraphIndent: (
    nextLeftPt: number,
    nextFirstLinePt: number,
    nextRightPt: number,
    recordUndo?: boolean
  ) => void;
  onDropImageFile: (file: File) => void;
  onTableAddRow: (blockId: string) => void;
  onTableDeleteRow: (blockId: string, rowIdx: number) => void;
  onTableAddCol: (blockId: string) => void;
  onTableDeleteCol: (blockId: string, colIdx: number) => void;
}

/**
 * Auto-growing multi-line textarea with zero scrollbars and automatic word wrap.
 * Used in Table Cells and Callout Boxes so text is never truncated horizontally or vertically.
 */
interface AutoGrowTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
}

const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({ value, style, onChange, ...rest }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(22, el.scrollHeight)}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, style?.lineHeight, style?.fontSize, adjustHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => adjustHeight());
    ro.observe(el);
    return () => ro.disconnect();
  }, [adjustHeight]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      style={{
        ...style,
        overflow: 'hidden',
        resize: 'none',
      }}
      onChange={(e) => {
        adjustHeight();
        onChange?.(e);
      }}
      {...rest}
    />
  );
};

/**
 * Helper functions for DOM <-> TextRun[] conversion and Selection Offset Calculation
 */
type RunFormatMeta = Omit<TextRun, 'text'>;

function getRunMeta(run: TextRun): RunFormatMeta {
  return {
    fontFamily: run.fontFamily,
    fontSizePt: run.fontSizePt,
    bold: run.bold,
    italic: run.italic,
    underline: run.underline,
    strike: run.strike,
    superscript: run.superscript,
    subscript: run.subscript,
    color: run.color,
    highlight: run.highlight,
    link: run.link,
  };
}

function applyRunStyleToSpan(span: HTMLSpanElement, run: RunFormatMeta): void {
  span.style.fontFamily = `"${run.fontFamily}", "Microsoft JhengHei", sans-serif`;
  span.style.fontSize = `${run.fontSizePt}pt`;
  span.style.fontWeight = run.bold ? '700' : '400';
  span.style.fontStyle = run.italic ? 'italic' : 'normal';
  const decorations: string[] = [];
  if (run.underline) decorations.push('underline');
  if (run.strike) decorations.push('line-through');
  span.style.textDecoration = decorations.length > 0 ? decorations.join(' ') : 'none';
  if (run.superscript) {
    span.style.verticalAlign = 'super';
    span.style.fontSize = `${Math.max(7, Math.round(run.fontSizePt * 0.72))}pt`;
  } else if (run.subscript) {
    span.style.verticalAlign = 'sub';
    span.style.fontSize = `${Math.max(7, Math.round(run.fontSizePt * 0.72))}pt`;
  } else {
    span.style.verticalAlign = 'baseline';
  }
  span.style.color = run.color || 'var(--doc-ink)';
  span.style.backgroundColor = run.highlight || 'transparent';
  if (run.highlight) {
    span.style.borderRadius = '2px';
    span.style.padding = '0 1px';
  }
}

function buildRunsSignature(runs: TextRun[]): string {
  return JSON.stringify(runs);
}

function syncDomWithRuns(
  container: HTMLDivElement,
  runs: TextRun[],
  fallbackStyle: ParagraphStyleName
): void {
  const safeRuns = runs && runs.length > 0 ? runs : [createDefaultRun('', fallbackStyle)];
  const totalText = safeRuns.map((r) => r.text).join('');
  container.replaceChildren();

  if (totalText.length === 0) {
    // Store default run metadata on the container so typing into an empty paragraph uses it
    container.dataset.defaultRunMeta = JSON.stringify(getRunMeta(safeRuns[0]));
    return;
  }

  container.dataset.defaultRunMeta = JSON.stringify(getRunMeta(safeRuns[0]));

  for (const run of safeRuns) {
    if (run.text.length === 0) continue;
    const span = document.createElement('span');
    const meta = getRunMeta(run);
    span.dataset.runMeta = JSON.stringify(meta);
    applyRunStyleToSpan(span, meta);
    span.textContent = run.text;
    container.appendChild(span);
  }
}

function extractRunsFromDom(
  container: HTMLDivElement,
  fallbackRun: TextRun,
  fallbackStyle: ParagraphStyleName
): TextRun[] {
  const defaultMeta: RunFormatMeta = (() => {
    try {
      if (container.dataset.defaultRunMeta) {
        return JSON.parse(container.dataset.defaultRunMeta) as RunFormatMeta;
      }
    } catch {
      // ignore
    }
    return getRunMeta(fallbackRun);
  })();

  const extracted: TextRun[] = [];

  const walk = (node: Node, activeMeta: RunFormatMeta) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').replace(/\r/g, '');
      if (txt.length > 0) {
        extracted.push({
          ...activeMeta,
          text: txt,
        });
      }
      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.tagName === 'BR') {
        return;
      }
      let nextMeta = activeMeta;
      if (el.dataset.runMeta) {
        try {
          nextMeta = JSON.parse(el.dataset.runMeta) as RunFormatMeta;
        } catch {
          nextMeta = activeMeta;
        }
      }
      for (let i = 0; i < el.childNodes.length; i++) {
        walk(el.childNodes[i], nextMeta);
      }
    }
  };

  for (let i = 0; i < container.childNodes.length; i++) {
    walk(container.childNodes[i], defaultMeta);
  }

  return normalizeRuns(extracted, fallbackStyle, defaultMeta.fontFamily);
}

function getDomSelectionOffsets(container: HTMLDivElement): { startOffset: number; endOffset: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
    return null;
  }

  const computeOffset = (targetNode: Node, targetOffset: number): number => {
    if (targetNode === container) {
      let total = 0;
      for (let i = 0; i < targetOffset && i < container.childNodes.length; i++) {
        total += (container.childNodes[i].textContent || '').length;
      }
      return total;
    }

    let total = 0;
    let found = false;
    const walk = (node: Node) => {
      if (found) return;
      if (node === targetNode) {
        if (node.nodeType === Node.TEXT_NODE) {
          total += targetOffset;
        } else {
          for (let i = 0; i < targetOffset && i < node.childNodes.length; i++) {
            total += (node.childNodes[i].textContent || '').length;
          }
        }
        found = true;
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        total += (node.textContent || '').length;
      } else {
        for (let i = 0; i < node.childNodes.length; i++) {
          walk(node.childNodes[i]);
          if (found) return;
        }
      }
    };

    walk(container);
    return total;
  };

  const s = computeOffset(range.startContainer, range.startOffset);
  const e = computeOffset(range.endContainer, range.endOffset);
  return {
    startOffset: Math.min(s, e),
    endOffset: Math.max(s, e),
  };
}

function setDomSelectionRange(container: HTMLDivElement, startOffset: number, endOffset: number): void {
  const sel = window.getSelection();
  if (!sel) return;

  const textNodes: Text[] = [];
  const collectTextNodes = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      textNodes.push(node as Text);
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        collectTextNodes(node.childNodes[i]);
      }
    }
  };
  collectTextNodes(container);

  const range = document.createRange();
  if (textNodes.length === 0) {
    range.selectNodeContents(container);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    return;
  }

  const locatePoint = (target: number): { node: Text; offset: number } => {
    let acc = 0;
    for (let i = 0; i < textNodes.length; i++) {
      const tn = textNodes[i];
      const len = tn.data.length;
      if (target <= acc + len || i === textNodes.length - 1) {
        return {
          node: tn,
          offset: Math.max(0, Math.min(len, target - acc)),
        };
      }
      acc += len;
    }
    const last = textNodes[textNodes.length - 1];
    return { node: last, offset: last.data.length };
  };

  const startPt = locatePoint(startOffset);
  const endPt = locatePoint(endOffset);
  range.setStart(startPt.node, startPt.offset);
  range.setEnd(endPt.node, endPt.offset);
  sel.removeAllRanges();
  sel.addRange(range);
}

function isCaretOnFirstVisualLine(container: HTMLDivElement, startOffset: number): boolean {
  if (startOffset === 0) return true;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return true;
  const rangeRect = sel.getRangeAt(0).getBoundingClientRect();
  const boxRect = container.getBoundingClientRect();
  if (rangeRect.height === 0 && rangeRect.top === 0) return startOffset === 0;
  return rangeRect.top - boxRect.top < (rangeRect.height * 1.15 || 24);
}

function isCaretOnLastVisualLine(container: HTMLDivElement, endOffset: number, textLen: number): boolean {
  if (endOffset >= textLen) return true;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return true;
  const rangeRect = sel.getRangeAt(0).getBoundingClientRect();
  const boxRect = container.getBoundingClientRect();
  if (rangeRect.height === 0 && rangeRect.bottom === 0) return endOffset >= textLen;
  return boxRect.bottom - rangeRect.bottom < (rangeRect.height * 1.15 || 24);
}

/**
 * Estimate the rendered height (in unscaled CSS pixels) of a single table row,
 * accounting for colSpan, rowSpan, nested sub-tables, and dense form layouts.
 */
function estimateTableRowHeightPx(
  row: TableCellData[],
  safeWidth: number,
  colWidths?: number[],
  rowHeightPt?: number | null
): number {
  const isDenseForm = Boolean(colWidths && colWidths.length >= 10);
  const totalGridW =
    colWidths && colWidths.length > 0
      ? colWidths.reduce((acc, w) => acc + Math.max(10, w), 0)
      : row.reduce((acc, c) => acc + (c.colSpan || 1), 0) * 100;

  const minRowPx = rowHeightPt ? Math.max(22, Math.round(rowHeightPt * 1.3333)) : isDenseForm ? 26 : 34;
  let maxCellH = minRowPx;
  let gridCursor = 0;

  for (const cell of row) {
    const span = Math.max(1, cell.colSpan || 1);
    if (cell.merged) {
      gridCursor += span;
      continue;
    }

    let cellWidthRatio = span / Math.max(1, row.length);
    if (colWidths && colWidths.length > 0 && totalGridW > 0) {
      let spanW = 0;
      for (let k = 0; k < span; k++) {
        spanW += colWidths[Math.min(colWidths.length - 1, gridCursor + k)] || 60;
      }
      cellWidthRatio = spanW / totalGridW;
    }
    gridCursor += span;

    const cellWidthPx = Math.max(36, Math.floor(safeWidth * cellWidthRatio) - (isDenseForm ? 8 : 16));
    const fontPt = cell.fontSizePt || (isDenseForm ? 9 : 10.5);
    const charWidthPx = Math.max(7, fontPt * 1.18);
    const charsPerLine = Math.max(3, Math.floor(cellWidthPx / charWidthPx));
    const rawLines = (cell.text || '').split('\n');
    let wrappedLines = 0;
    for (const ln of rawLines) {
      wrappedLines += Math.max(1, Math.ceil(Math.max(1, ln.length) / charsPerLine));
    }

    const linePx = Math.round(fontPt * 1.3333 * (isDenseForm ? 1.28 : 1.45));
    let cellH = wrappedLines * linePx + (isDenseForm ? 6 : 12);

    if (cell.subTables && cell.subTables.length > 0) {
      for (const sub of cell.subTables) {
        cellH += sub.rows.length * 24 + 8;
      }
    }

    const rSpan = Math.max(1, cell.rowSpan || 1);
    const perRowContribution = rSpan > 1 ? Math.ceil(cellH / rSpan) : cellH;
    if (perRowContribution > maxCellH) {
      maxCellH = perRowContribution;
    }
  }

  return maxCellH;
}

interface ParagraphVisualLine {
  startChar: number;
  endChar: number;
}

interface ParagraphVisualMetrics {
  lines: ParagraphVisualLine[];
  lineHeightPx: number;
  spaceBeforePx: number;
  spaceAfterPx: number;
  totalHeightPx: number;
}

const CJK_KINSOKU_CLOSING_RE = /^[，。！？；：、」』）》〉】〕…—]/;

/**
 * Computes exact visual line character ranges and pixel heights for a paragraph,
 * accounting for CJK full-width characters, first-line indentation, left indentation,
 * explicit line breaks, and CJK kinsoku closing punctuation rules.
 */
function computeParagraphVisualLines(
  block: ParagraphBlock,
  printableWidthPx: number
): ParagraphVisualMetrics {
  const safeWidth = Math.max(240, printableWidthPx);
  const firstRun = block.runs[0];
  const fontSizePt =
    firstRun?.fontSizePt ||
    (block.style === 'Title' ? 24 : block.style.startsWith('Heading 1') ? 18 : 11);
  const fontSizePx = fontSizePt * 1.3333;
  const lineHeightPx = Math.max(16, Math.round(fontSizePx * (block.lineSpacing || 1.5) * 1.24));
  const spaceBeforePx = Math.round((block.spaceBeforePt || 0) * 1.25 * 1.3333);
  const spaceAfterPx =
    Math.round((block.spaceAfterPt ?? 6) * 1.35 * 1.3333) + (block.style === 'Title' ? 16 : 0);

  const leftPadPx = block.blockquote
    ? Math.max(26, (block.leftIndentPt || 0) * 1.3333)
    : Math.max(0, (block.leftIndentPt || 0) * 1.3333);
  const rightPadPx = Math.max(0, (block.rightIndentPt || 0) * 1.3333);
  const listPadPx = block.listType && block.listType !== 'none' ? 26 : 0;
  const baseLineWidthPx = Math.max(120, safeWidth - leftPadPx - rightPadPx - listPadPx);
  const clampedFirstIndentPt = Math.max(-(block.leftIndentPt || 0), block.firstLineIndentPt || 0);
  const firstIndentPx = clampedFirstIndentPt * 1.3333;
  const firstLineWidthPx = Math.max(80, baseLineWidthPx - firstIndentPx);

  const fullText = block.runs.map((r) => r.text || '').join('');
  if (fullText.length === 0) {
    return {
      lines: [{ startChar: 0, endChar: 0 }],
      lineHeightPx,
      spaceBeforePx,
      spaceAfterPx,
      totalHeightPx: lineHeightPx + spaceBeforePx + spaceAfterPx,
    };
  }

  const lines: ParagraphVisualLine[] = [];
  let lineStart = 0;
  let curWidthPx = 0;
  let isFirstLineOfPara = true;

  for (let i = 0; i < fullText.length; i++) {
    const ch = fullText[i];
    if (ch === '\n') {
      lines.push({ startChar: lineStart, endChar: i + 1 });
      lineStart = i + 1;
      curWidthPx = 0;
      isFirstLineOfPara = true;
      continue;
    }

    const code = ch.charCodeAt(0);
    // Full-width CJK characters and punctuation occupy 1.0em + slight subpixel kerning safety margin
    const charW = code >= 0x2e80 ? fontSizePx * 1.045 : fontSizePx * 0.58;
    const maxLineW = isFirstLineOfPara ? firstLineWidthPx : baseLineWidthPx;

    if (curWidthPx + charW > maxLineW && i > lineStart) {
      let splitIdx = i;
      // If the character that would start the next line is a CJK closing punctuation mark,
      // wrap 1 character earlier (just as Chromium CJK kinsoku line-breaking does).
      if (CJK_KINSOKU_CLOSING_RE.test(ch) && splitIdx - 1 > lineStart) {
        splitIdx -= 1;
      }
      lines.push({ startChar: lineStart, endChar: splitIdx });
      lineStart = splitIdx;
      isFirstLineOfPara = false;
      curWidthPx = 0;
      for (let k = splitIdx; k <= i; k++) {
        const kc = fullText.charCodeAt(k);
        curWidthPx += kc >= 0x2e80 ? fontSizePx * 1.045 : fontSizePx * 0.58;
      }
    } else {
      curWidthPx += charW;
    }
  }

  if (lineStart < fullText.length || lines.length === 0) {
    lines.push({ startChar: lineStart, endChar: fullText.length });
  }

  const totalHeightPx = lines.length * lineHeightPx + spaceBeforePx + spaceAfterPx;
  return {
    lines,
    lineHeightPx,
    spaceBeforePx,
    spaceAfterPx,
    totalHeightPx,
  };
}

/**
 * Deterministic initial block height estimator (in unscaled 96 DPI CSS pixels)
 * used before the first DOM measurement pass or for newly inserted blocks.
 */
function estimateBlockHeightPx(block: DocBlock, printableWidthPx: number, outlineCount: number): number {
  const safeWidth = Math.max(240, printableWidthPx);
  if (block.type === 'paragraph') {
    return computeParagraphVisualLines(block, safeWidth).totalHeightPx;
  }
  if (block.type === 'toc') {
    const itemCount =
      block.mode !== 'dynamic' && block.entries && block.entries.length > 0
        ? block.entries.length
        : outlineCount;
    const rows = Math.max(1, itemCount);
    return 72 + rows * 30;
  }
  if (block.type === 'callout') {
    const textLines = Math.max(1, Math.ceil((block.text || '').length / 38) + (block.text || '').split('\n').length - 1);
    return 74 + textLines * 26;
  }
  if (block.type === 'table') {
    let totalH = 16;
    for (let rIdx = 0; rIdx < block.rows.length; rIdx++) {
      totalH += estimateTableRowHeightPx(
        block.rows[rIdx],
        safeWidth,
        block.colWidths,
        block.rowHeightsPt?.[rIdx]
      );
    }
    return totalH;
  }
  if (block.type === 'image') {
    return Math.min(420, Math.round((block.widthPx || 320) * 0.68) + 46);
  }
  if (block.type === 'drawing') {
    const scaleRatio = Math.min(1, safeWidth / Math.max(120, block.widthPx || 560));
    const dispH = Math.round((block.heightPx || 260) * scaleRatio);
    const extra = (block.caption ? 34 : 16) + 32;
    return dispH + extra;
  }
  if (block.type === 'hr') {
    return 32;
  }
  return 36;
}

interface ParagraphCharRange {
  startChar: number;
  endChar: number;
  isFirstSlice: boolean;
  isLastSlice: boolean;
}

interface PageBlockItem {
  block: DocBlock;
  orderedNumber: number;
  paragraphCharRange?: ParagraphCharRange;
  tableRowRange?: {
    startRow: number;
    endRow: number;
  };
  tocEntryRange?: {
    startIdx: number;
    endIdx: number;
  };
}

interface PageSheetDescriptor {
  pageNumber: number;
  sectionIndex: number;
  sectionBreakBlockId: string | null;
  orientation: PageOrientation;
  paperWidthPx: number;
  paperHeightPx: number;
  printableWidthMm: number;
  printableHeightPx: number;
  blocks: PageBlockItem[];
}

interface RichParagraphEditorProps {
  block: ParagraphBlock;
  lang: Lang;
  isSelected: boolean;
  selectionRange: TextSelectionRange | null;
  focusRequest: FocusCaretRequest | null;
  hasMultipleBlocks: boolean;
  onSelect: () => void;
  onSelectionChange: (range: TextSelectionRange) => void;
  onUpdateRuns: (runs: TextRun[]) => void;
  onClearListType: () => void;
  onSplitParagraph: (offset: number) => void;
  onMergeWithPrevious: () => void;
  onInsertPageBreak: () => void;
  onInsertSectionBreak: () => void;
  onNavigateAdjacent: (dir: -1 | 1, pos: 'start' | 'end') => void;
}

const RichParagraphEditor: React.FC<RichParagraphEditorProps> = ({
  block,
  lang,
  isSelected,
  selectionRange,
  focusRequest,
  hasMultipleBlocks,
  onSelect,
  onSelectionChange,
  onUpdateRuns,
  onClearListType,
  onSplitParagraph,
  onMergeWithPrevious,
  onInsertPageBreak,
  onInsertSectionBreak,
  onNavigateAdjacent,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const isComposingRef = useRef(false);
  const lastSyncedSigRef = useRef<string>('');
  const lastFocusSeqRef = useRef<number>(0);

  const firstRun = block.runs[0] || createDefaultRun('', block.style);
  const fullText = block.runs.map((r) => r.text).join('');
  const currentSig = buildRunsSignature(block.runs);

  // Synchronize DOM when runs change externally (formatting toolbar, style switch, undo/redo, initial mount)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (isComposingRef.current) return;

    if (lastSyncedSigRef.current !== currentSig) {
      syncDomWithRuns(el, block.runs, block.style);
      lastSyncedSigRef.current = currentSig;

      if (isSelected && selectionRange && selectionRange.blockId === block.id) {
        el.focus({ preventScroll: true });
        setDomSelectionRange(el, selectionRange.startOffset, selectionRange.endOffset);
      }
    }
  }, [currentSig, block.runs, block.style, block.id, isSelected, selectionRange]);

  // Handle explicit focus requests (e.g., after Enter split, Backspace merge, or cross-paragraph Arrow navigation)
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !focusRequest || focusRequest.blockId !== block.id) return;
    if (lastFocusSeqRef.current === focusRequest.seq) return;
    lastFocusSeqRef.current = focusRequest.seq;

    el.focus({ preventScroll: true });
    const targetEnd = focusRequest.endOffset ?? focusRequest.offset;
    setDomSelectionRange(el, focusRequest.offset, targetEnd);
    onSelectionChange({
      blockId: block.id,
      startOffset: focusRequest.offset,
      endOffset: targetEnd,
    });
  }, [focusRequest, block.id, onSelectionChange]);

  const reportSelection = useCallback(() => {
    const el = editorRef.current;
    if (!el || isComposingRef.current) return;
    const offsets = getDomSelectionOffsets(el);
    if (offsets) {
      onSelectionChange({
        blockId: block.id,
        startOffset: offsets.startOffset,
        endOffset: offsets.endOffset,
      });
    }
  }, [block.id, onSelectionChange]);

  const commitDomChanges = useCallback(() => {
    const el = editorRef.current;
    if (!el || isComposingRef.current) return;
    const offsets = getDomSelectionOffsets(el);
    let nextRuns = extractRunsFromDom(el, firstRun, block.style);

    // If paragraph has separate CJK and Latin fonts, automatically split any mixed-script run
    const { cjkFont, latinFont } = detectActiveScriptFonts(block.runs);
    const hasMixedScriptRun =
      cjkFont !== latinFont &&
      nextRuns.some((r) => {
        let seenCjk = false;
        let seenLatin = false;
        for (let i = 0; i < r.text.length; i++) {
          const ch = r.text[i];
          if (ch === ' ' || ch === '\t' || ch === '\n') continue;
          if (isCjkChar(ch)) seenCjk = true;
          else seenLatin = true;
          if (seenCjk && seenLatin) return true;
        }
        return false;
      });

    if (hasMixedScriptRun) {
      nextRuns = applyDualScriptFontsToRuns(nextRuns, cjkFont, latinFont, block.style);
    }

    const nextSig = buildRunsSignature(nextRuns);

    // If user typed into an empty paragraph (creating a bare text node) or mixed scripts were split, re-sync DOM spans
    const hasBareTextNode = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE);
    if (hasBareTextNode || hasMixedScriptRun) {
      syncDomWithRuns(el, nextRuns, block.style);
      if (offsets) {
        setDomSelectionRange(el, offsets.startOffset, offsets.endOffset);
      }
    }

    lastSyncedSigRef.current = nextSig;
    onUpdateRuns(nextRuns);

    if (offsets) {
      onSelectionChange({
        blockId: block.id,
        startOffset: offsets.startOffset,
        endOffset: offsets.endOffset,
      });
    }
  }, [block.id, block.runs, block.style, firstRun, onSelectionChange, onUpdateRuns]);

  const placeholderText =
    block.style === 'Title'
      ? lang === 'zh'
        ? '輸入文件主標題...'
        : 'Document Title...'
      : block.style.startsWith('Heading ')
      ? `${block.style}...`
      : '';

  return (
    <div
      ref={editorRef}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      data-placeholder={placeholderText}
      data-empty={fullText.length === 0 && placeholderText.length > 0 ? 'true' : 'false'}
      className={`rich-paragraph-editable style-${block.style.replace(/\s+/g, '-').toLowerCase()} ${
        block.listType === 'checklist' && block.checked ? 'checklist-done-text' : ''
      }`}
      style={{
        fontFamily: `"${firstRun.fontFamily}", "Microsoft JhengHei", sans-serif`,
        fontSize: `${firstRun.fontSizePt}pt`,
        fontWeight: firstRun.bold ? 700 : 400,
        fontStyle: firstRun.italic ? 'italic' : 'normal',
        color: firstRun.color || 'var(--doc-ink)',
        textAlign: block.align,
      }}
      onFocus={() => {
        onSelect();
        reportSelection();
      }}
      onMouseUp={() => {
        reportSelection();
      }}
      onKeyUp={() => {
        reportSelection();
      }}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
        commitDomChanges();
      }}
      onInput={() => {
        if (!isComposingRef.current) {
          commitDomChanges();
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        const plain = e.clipboardData.getData('text/plain').replace(/\r\n/g, '\n');
        document.execCommand('insertText', false, plain);
      }}
      onKeyDown={(e) => {
        if (isComposingRef.current) return;
        const el = editorRef.current;
        const offsets = el ? getDomSelectionOffsets(el) : null;
        const startOffset = offsets ? offsets.startOffset : fullText.length;
        const endOffset = offsets ? offsets.endOffset : fullText.length;

        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.shiftKey) {
          e.preventDefault();
          onInsertSectionBreak();
          return;
        }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          onInsertPageBreak();
          return;
        }
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onSplitParagraph(startOffset);
          return;
        }
        if (e.key === 'Backspace' && startOffset === 0 && endOffset === 0) {
          if (block.listType !== 'none') {
            e.preventDefault();
            onClearListType();
            return;
          }
          if (hasMultipleBlocks) {
            e.preventDefault();
            onMergeWithPrevious();
            return;
          }
        }
        // Seamless MS Word-style cross-paragraph arrow key navigation
        if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && startOffset === endOffset) {
          if (e.key === 'ArrowLeft' && startOffset === 0) {
            e.preventDefault();
            onNavigateAdjacent(-1, 'end');
            return;
          }
          if (e.key === 'ArrowRight' && endOffset >= fullText.length) {
            e.preventDefault();
            onNavigateAdjacent(1, 'start');
            return;
          }
          if (e.key === 'ArrowUp' && el && isCaretOnFirstVisualLine(el, startOffset)) {
            e.preventDefault();
            onNavigateAdjacent(-1, 'end');
            return;
          }
          if (e.key === 'ArrowDown' && el && isCaretOnLastVisualLine(el, endOffset, fullText.length)) {
            e.preventDefault();
            onNavigateAdjacent(1, 'start');
            return;
          }
        }
      }}
    />
  );
};

export const DocumentCanvasStage: React.FC<DocumentCanvasStageProps> = ({
  lang,
  doc,
  zoom,
  showRuler,
  selectedBlockId,
  selectedCell,
  selectedDrawingItemIds,
  defaultCjkFont,
  defaultLatinFont,
  selectionRange,
  focusRequest,
  isDocumentAllSelected = false,
  searchQuery,
  onZoomChange,
  onSelectBlock,
  onSelectDrawingItems,
  onSelectionChange,
  onContextMenuRequest,
  onUpdateBlock,
  onSplitParagraph,
  onMergeWithPrevious,
  onInsertPageBreakAfter,
  onInsertSectionBreakAfter,
  onToggleSectionOrientation,
  onNavigateAdjacentParagraph,
  onDeleteBlock,
  onUpdatePageSetup,
  onUpdateParagraphIndent,
  onDropImageFile,
  onTableAddRow,
  onTableDeleteRow,
  onTableAddCol,
  onTableDeleteCol,
}) => {
  const shellRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const { pageSetup, blocks } = doc;
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});
  const [paperLeftOffsetPx, setPaperLeftOffsetPx] = useState<number>(24);
  const [shellWidthPx, setShellWidthPx] = useState<number>(960);
  const [dragGuide, setDragGuide] = useState<RulerDragGuide | null>(null);

  // Intercept Ctrl + Wheel on the canvas viewport so WebView2 never scales the whole chrome
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 10 : -10;
        onZoomChange(Math.max(25, Math.min(200, zoom + delta)));
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoom, onZoomChange]);

  // Compute paper pixel dimensions at 96 DPI (1 mm ≈ 3.7795 px) — supports up to A3 (297 x 420 mm)
  const MM_TO_PX = 3.7795;
  const PAPER_DIMENSIONS_MM: Record<PaperSizeName, [number, number]> = useMemo(
    () => ({
      A3: [297.0, 420.0],
      B4: [250.0, 353.0],
      A4: [210.0, 297.0],
      B5: [176.0, 250.0],
      A5: [148.0, 210.0],
      Letter: [215.9, 279.4],
      Legal: [215.9, 355.6],
    }),
    []
  );

  const [baseW, baseH] = PAPER_DIMENSIONS_MM[pageSetup.paperSize] || PAPER_DIMENSIONS_MM.A4;

  const padTopPx = pageSetup.viewMode === 'pageless' ? 36 : Math.round(pageSetup.marginsMm.top * MM_TO_PX);
  const padBottomPx = pageSetup.viewMode === 'pageless' ? 48 : Math.round(pageSetup.marginsMm.bottom * MM_TO_PX);
  const padLeftPx = pageSetup.viewMode === 'pageless' ? 48 : Math.round(pageSetup.marginsMm.left * MM_TO_PX);
  const padRightPx = pageSetup.viewMode === 'pageless' ? 48 : Math.round(pageSetup.marginsMm.right * MM_TO_PX);

  const scale = zoom / 100;
  const outlineItems = useMemo(() => extractOutline(blocks), [blocks]);
  const isLargeDocument = blocks.length > 250;
  const [visiblePageNum, setVisiblePageNum] = useState<number>(1);

  // Real-time DOM block height measurement (in unscaled CSS pixels via el.offsetHeight)
  // Skipped on massive documents (> 250 blocks) to prevent layout thrashing across thousands of nodes.
  const measureAllBlocks = useCallback(() => {
    if (isLargeDocument) return;
    const root = viewportRef.current;
    if (!root) return;
    const wrappers = root.querySelectorAll<HTMLElement>('.doc-block-wrapper[data-block-id]');
    setMeasuredHeights((prev) => {
      let changed = false;
      const next: Record<string, number> = { ...prev };
      wrappers.forEach((el) => {
        const bid = el.dataset.blockId;
        if (!bid) return;
        const h = el.offsetHeight;
        if (h > 0 && Math.abs((prev[bid] || 0) - h) > 2) {
          next[bid] = h;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [isLargeDocument]);

  useLayoutEffect(() => {
    measureAllBlocks();
  }, [blocks, pageSetup.paperSize, pageSetup.orientation, pageSetup.marginsMm, pageSetup.columns, pageSetup.viewMode, measureAllBlocks]);

  useEffect(() => {
    if (isLargeDocument) return;
    const root = viewportRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureAllBlocks();
    });
    const wrappers = root.querySelectorAll<HTMLElement>('.doc-block-wrapper[data-block-id]');
    wrappers.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [blocks, isLargeDocument, measureAllBlocks]);

  // Helper to compute exact paper geometry for any section orientation
  const getSectionGeometry = useCallback(
    (orient: PageOrientation) => {
      const wMm = orient === 'landscape' ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
      const hMm = orient === 'landscape' ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
      const wPx = Math.round(wMm * MM_TO_PX);
      const hPx = Math.round(hMm * MM_TO_PX);
      const pWidthMm = Math.max(40, wMm - pageSetup.marginsMm.left - pageSetup.marginsMm.right);
      const pHeightPx = Math.max(180, (hPx - padTopPx - padBottomPx) * Math.max(1, pageSetup.columns || 1));
      return { wMm, hMm, wPx, hPx, pWidthMm, pHeightPx };
    },
    [baseW, baseH, pageSetup.marginsMm.left, pageSetup.marginsMm.right, padTopPx, padBottomPx, pageSetup.columns]
  );

  // Partition document blocks into fixed-size physical paper sheets
  // Supports multi-section portrait/landscape, multi-page table row continuation, and multi-page TOC continuation.
  const pages: PageSheetDescriptor[] = useMemo(() => {
    let ordCounter = 0;
    const blocksWithOrd: PageBlockItem[] = blocks.map((b) => {
      if (b.type === 'paragraph' && b.listType === 'ordered') {
        ordCounter += 1;
      } else {
        ordCounter = 0;
      }
      return { block: b, orderedNumber: ordCounter };
    });

    if (pageSetup.viewMode === 'pageless') {
      return [
        {
          pageNumber: 1,
          sectionIndex: 0,
          sectionBreakBlockId: null,
          orientation: pageSetup.orientation,
          paperWidthPx: 920,
          paperHeightPx: 760,
          printableWidthMm: 210,
          printableHeightPx: 999999,
          blocks: blocksWithOrd,
        },
      ];
    }

    const result: PageSheetDescriptor[] = [];
    let curSectionIdx = 0;
    let curSectionBreakId: string | null = null;
    let curOrient: PageOrientation = pageSetup.orientation;

    const createEmptyPage = (
      pageNum: number,
      secIdx: number,
      secBreakId: string | null,
      orient: PageOrientation
    ): PageSheetDescriptor => {
      const geo = getSectionGeometry(orient);
      return {
        pageNumber: pageNum,
        sectionIndex: secIdx,
        sectionBreakBlockId: secBreakId,
        orientation: orient,
        paperWidthPx: geo.wPx,
        paperHeightPx: geo.hPx,
        printableWidthMm: geo.pWidthMm,
        printableHeightPx: geo.pHeightPx,
        blocks: [],
      };
    };

    let currentPage = createEmptyPage(1, curSectionIdx, curSectionBreakId, curOrient);
    let currentUsedHeight = 0;

    for (let i = 0; i < blocksWithOrd.length; i++) {
      const item = blocksWithOrd[i];
      const b = item.block;

      if (b.type === 'section_break') {
        currentPage.blocks.push(item);
        result.push(currentPage);
        curSectionIdx += 1;
        curSectionBreakId = b.id;
        curOrient = b.nextOrientation || 'portrait';
        currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
        currentUsedHeight = 0;
        continue;
      }

      if (b.type === 'page_break') {
        currentPage.blocks.push(item);
        result.push(currentPage);
        currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
        currentUsedHeight = 0;
        continue;
      }

      const printableWidthPx = Math.max(240, currentPage.paperWidthPx - padLeftPx - padRightPx);

      // Multi-page TOC continuation when a TOC has many entries (e.g., 74 chapters)
      if (b.type === 'toc') {
        const isImportedMode = b.mode !== 'dynamic' && b.entries && b.entries.length > 0;
        const totalEntries = isImportedMode ? b.entries!.length : outlineItems.length;
        const estTocH = 56 + Math.max(1, totalEntries) * 28;
        if (totalEntries > 16 && currentUsedHeight + estTocH > currentPage.printableHeightPx) {
          if (currentPage.blocks.length > 0 && currentPage.printableHeightPx - currentUsedHeight < 140) {
            result.push(currentPage);
            currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
            currentUsedHeight = 0;
          }
          let startIdx = 0;
          while (startIdx < totalEntries) {
            const headerOverhead = startIdx === 0 ? 56 : 20;
            const availH = Math.max(140, currentPage.printableHeightPx - currentUsedHeight - headerOverhead);
            const count = Math.max(5, Math.floor(availH / 28));
            const endIdx = Math.min(totalEntries, startIdx + count);
            currentPage.blocks.push({
              block: b,
              orderedNumber: 0,
              tocEntryRange:
                startIdx === 0 && endIdx === totalEntries ? undefined : { startIdx, endIdx },
            });
            currentUsedHeight += headerOverhead + (endIdx - startIdx) * 28;
            if (endIdx < totalEntries) {
              result.push(currentPage);
              currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
              currentUsedHeight = 0;
            }
            startIdx = endIdx;
          }
          continue;
        }
      }

      // Multi-page Table row continuation when a table exceeds the remaining height of an A4 sheet
      if (b.type === 'table' && b.rows.length > 1) {
        const rowHeights = b.rows.map((row, rIdx) =>
          estimateTableRowHeightPx(row, printableWidthPx, b.colWidths, b.rowHeightsPt?.[rIdx])
        );
        const totalTableH = rowHeights.reduce((acc, h) => acc + h, 16);
        if (currentUsedHeight + totalTableH > currentPage.printableHeightPx) {
          const minFirstSliceH = Math.min(180, (rowHeights[0] || 28) + (rowHeights[1] || 28) + 20);
          if (
            currentPage.blocks.length > 0 &&
            currentPage.printableHeightPx - currentUsedHeight < minFirstSliceH
          ) {
            result.push(currentPage);
            currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
            currentUsedHeight = 0;
          }

          let startRow = 0;
          while (startRow < b.rows.length) {
            const availH = Math.max(80, currentPage.printableHeightPx - currentUsedHeight - 12);
            let splitRow = startRow;
            let accH = 0;

            while (splitRow < b.rows.length) {
              const rh = rowHeights[splitRow];
              if (splitRow > startRow && accH + rh > availH) {
                break;
              }
              accH += rh;
              splitRow += 1;
            }

            // Ensure we never split inside a vertical merge (rowSpan / vMerge) group
            let safeSplitRow = splitRow;
            for (let r = startRow; r < safeSplitRow; r++) {
              for (const cell of b.rows[r]) {
                if (!cell.merged && cell.rowSpan && cell.rowSpan > 1) {
                  const spanEnd = Math.min(b.rows.length, r + cell.rowSpan);
                  if (spanEnd > safeSplitRow) {
                    safeSplitRow = spanEnd;
                  }
                }
              }
            }
            splitRow = Math.max(startRow + 1, Math.min(b.rows.length, safeSplitRow));

            // Recompute slice height for [startRow .. splitRow)
            let sliceH = 12;
            for (let r = startRow; r < splitRow; r++) {
              sliceH += rowHeights[r];
            }

            currentPage.blocks.push({
              block: b,
              orderedNumber: 0,
              tableRowRange:
                startRow === 0 && splitRow === b.rows.length
                  ? undefined
                  : { startRow, endRow: splitRow },
            });
            currentUsedHeight += sliceH;

            if (splitRow < b.rows.length) {
              result.push(currentPage);
              currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
              currentUsedHeight = 0;
            }
            startRow = splitRow;
          }
          continue;
        }
      }

      const effectivePageMaxH = Math.max(160, currentPage.printableHeightPx - 20);

      // Multi-page Paragraph line continuation for multi-line Normal paragraphs crossing page boundaries
      if (
        b.type === 'paragraph' &&
        b.style === 'Normal' &&
        b.listType === 'none' &&
        !b.blockquote
      ) {
        const pMetrics = computeParagraphVisualLines(b, printableWidthPx);
        const totalLines = pMetrics.lines.length;
        const measuredFullH = measuredHeights[b.id];
        const fullParaH = measuredFullH ?? pMetrics.totalHeightPx;

        // If the entire paragraph fits on the current page, push it unsliced
        if (currentUsedHeight + fullParaH <= effectivePageMaxH) {
          currentPage.blocks.push(item);
          currentUsedHeight += fullParaH;
          continue;
        }

        // If it is a single-line paragraph and cannot fit on the current page, move to the next page
        if (totalLines < 2) {
          if (currentPage.blocks.length > 0) {
            result.push(currentPage);
            currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
            currentUsedHeight = 0;
          }
          currentPage.blocks.push(item);
          currentUsedHeight += fullParaH;
          continue;
        }

        // Multi-line Normal paragraph that crosses the bottom boundary of the page:
        // Slice visual lines so the lines that fit remain above the crop mark and the rest continue at the top of the next page.
        let lineCursor = 0;
        while (lineCursor < totalLines) {
          const isFirstSlice = lineCursor === 0;
          const topPad = isFirstSlice ? pMetrics.spaceBeforePx : 0;
          const availH = effectivePageMaxH - currentUsedHeight - topPad;
          const maxFitLines = Math.floor(availH / pMetrics.lineHeightPx);

          if (maxFitLines < 1 && currentPage.blocks.length > 0) {
            result.push(currentPage);
            currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
            currentUsedHeight = 0;
            continue;
          }

          const takeLines = Math.max(1, Math.min(totalLines - lineCursor, maxFitLines));
          const endLineIdx = lineCursor + takeLines;
          const isLastSlice = endLineIdx >= totalLines;
          const bottomPad = isLastSlice ? pMetrics.spaceAfterPx : 0;
          const startChar = pMetrics.lines[lineCursor].startChar;
          const endChar = pMetrics.lines[endLineIdx - 1].endChar;
          const sliceHeightPx = topPad + takeLines * pMetrics.lineHeightPx + bottomPad;

          currentPage.blocks.push({
            block: b,
            orderedNumber: item.orderedNumber,
            paragraphCharRange:
              isFirstSlice && isLastSlice
                ? undefined
                : {
                    startChar,
                    endChar,
                    isFirstSlice,
                    isLastSlice,
                  },
          });
          currentUsedHeight += sliceHeightPx;

          if (!isLastSlice) {
            result.push(currentPage);
            currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
            currentUsedHeight = 0;
          }
          lineCursor = endLineIdx;
        }
        continue;
      }

      const blkH = measuredHeights[b.id] ?? estimateBlockHeightPx(b, printableWidthPx, outlineItems.length);

      if (currentPage.blocks.length > 0 && currentUsedHeight + blkH > effectivePageMaxH) {
        result.push(currentPage);
        currentPage = createEmptyPage(result.length + 1, curSectionIdx, curSectionBreakId, curOrient);
        currentUsedHeight = 0;
      }

      currentPage.blocks.push(item);
      currentUsedHeight += blkH;
    }

    if (currentPage.blocks.length > 0 || result.length === 0) {
      result.push(currentPage);
    }

    return result;
  }, [blocks, pageSetup.viewMode, pageSetup.orientation, getSectionGeometry, padLeftPx, padRightPx, measuredHeights, outlineItems.length]);

  // Find active page for the horizontal ruler
  const activePage = useMemo(() => {
    if (selectedBlockId) {
      const found = pages.find((p) => p.blocks.some((item) => item.block.id === selectedBlockId));
      if (found) return found;
    }
    return pages[0];
  }, [pages, selectedBlockId]);

  const maxPaperWidthPx = useMemo(
    () => Math.max(...pages.map((p) => p.paperWidthPx), 794),
    [pages]
  );

  const selectedBlockObj = useMemo(
    () => blocks.find((b) => b.id === selectedBlockId) || null,
    [blocks, selectedBlockId]
  );
  const firstParagraphBlock = useMemo(
    () => blocks.find((b): b is ParagraphBlock => b.type === 'paragraph') || null,
    [blocks]
  );

  // Sync sticky horizontal ruler track offset with active paper sheet's real screen X
  const syncRulerAlignment = useCallback(() => {
    const shellEl = shellRef.current;
    const vpEl = viewportRef.current;
    if (!shellEl || !vpEl || !activePage) return;
    const shellRect = shellEl.getBoundingClientRect();
    if (shellRect.width > 0) {
      setShellWidthPx((prev) =>
        Math.abs(prev - shellRect.width) > 1 ? Math.round(shellRect.width) : prev
      );
    }
    const sheetEl = vpEl.querySelector<HTMLElement>(`#page-sheet-${activePage.pageNumber}`);
    if (sheetEl) {
      const sheetRect = sheetEl.getBoundingClientRect();
      const nextOffset = Math.round((sheetRect.left - shellRect.left) * 10) / 10;
      setPaperLeftOffsetPx((prev) => (Math.abs(prev - nextOffset) > 0.2 ? nextOffset : prev));
    }
  }, [activePage]);

  useLayoutEffect(() => {
    syncRulerAlignment();
  }, [
    syncRulerAlignment,
    zoom,
    maxPaperWidthPx,
    activePage?.paperWidthPx,
    pageSetup.viewMode,
    pageSetup.marginsMm,
    showRuler,
  ]);

  useEffect(() => {
    const vpEl = viewportRef.current;
    const shellEl = shellRef.current;
    if (!vpEl || !shellEl) return;
    const handleScrollOrResize = () => syncRulerAlignment();
    vpEl.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleScrollOrResize);
      ro.observe(shellEl);
      ro.observe(vpEl);
    }
    return () => {
      vpEl.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      ro?.disconnect();
    };
  }, [syncRulerAlignment]);

  const PAGE_GAP_PX = 28;

  const totalUnscaledStackHeightPx = useMemo(() => {
    if (pageSetup.viewMode === 'pageless') {
      return 820;
    }
    const pagesSum = pages.reduce((acc, p) => acc + p.paperHeightPx, 0);
    const gapsSum = Math.max(0, pages.length - 1) * PAGE_GAP_PX;
    return pagesSum + gapsSum + 24;
  }, [pageSetup.viewMode, pages]);

  // Track currently visible page center for viewport virtualization on large documents
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || pages.length <= 20) return;
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const viewMidUnscaled = (el.scrollTop + el.clientHeight * 0.5) / Math.max(0.25, scale);
        const avgPageStep = (pages[0]?.paperHeightPx || 1123) + PAGE_GAP_PX;
        const approxPage = Math.max(
          1,
          Math.min(pages.length, Math.floor(viewMidUnscaled / avgPageStep) + 1)
        );
        setVisiblePageNum((prev) => (prev === approxPage ? prev : approxPage));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [pages, scale]);

  const jumpToBlockById = useCallback(
    (targetBlockId: string) => {
      onSelectBlock(targetBlockId);
      const targetPage = pages.find((p) => p.blocks.some((item) => item.block.id === targetBlockId));
      if (targetPage) {
        setVisiblePageNum(targetPage.pageNumber);
      }
      window.requestAnimationFrame(() => {
        const dom = document.getElementById(`doc-block-${targetBlockId}`);
        if (dom) {
          dom.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (targetPage) {
          const sheetDom = document.getElementById(`page-sheet-${targetPage.pageNumber}`);
          sheetDom?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    },
    [onSelectBlock, pages]
  );

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files || []);
    const imgFile = files.find((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|svg|bmp|gif)$/i.test(f.name));
    if (imgFile) {
      onDropImageFile(imgFile);
    }
  };

  const renderParagraph = (
    b: ParagraphBlock,
    ordNumber: number,
    isInteractive = true,
    paragraphCharRange?: ParagraphCharRange
  ) => {
    const fullParagraphText = b.runs.map((r) => r.text).join('');
    const displayRuns = paragraphCharRange
      ? sliceTextRuns(b.runs, paragraphCharRange.startChar, paragraphCharRange.endChar)
      : b.runs;
    const sliceText = displayRuns.map((r) => r.text).join('');
    const sliceStartChar = paragraphCharRange ? paragraphCharRange.startChar : 0;
    const sliceEndChar = paragraphCharRange ? paragraphCharRange.endChar : fullParagraphText.length;
    const sliceLen = Math.max(0, sliceEndChar - sliceStartChar);
    const isFirstSlice = !paragraphCharRange || paragraphCharRange.isFirstSlice;
    const isLastSlice = !paragraphCharRange || paragraphCharRange.isLastSlice;

    const isMatched =
      searchQuery.trim().length > 0 &&
      sliceText.toLowerCase().includes(searchQuery.trim().toLowerCase());

    const firstRun = displayRuns[0] || b.runs[0] || createDefaultRun('', b.style);
    const fontSizePt =
      firstRun.fontSizePt ||
      (b.style === 'Title' ? 24 : b.style.startsWith('Heading 1') ? 18 : 11);
    const fontSizePx = fontSizePt * 1.3333;
    const lineHeightPx = Math.max(16, Math.round(fontSizePx * (b.lineSpacing || 1.5) * 1.24));
    const spaceBeforePx = Math.round((b.spaceBeforePt || 0) * 1.25 * 1.3333);
    const spaceAfterPx =
      Math.round((b.spaceAfterPt ?? 6) * 1.35 * 1.3333) + (b.style === 'Title' ? 16 : 0);

    const topPadPx = isFirstSlice ? spaceBeforePx : 0;
    const bottomPadPx = isLastSlice ? spaceAfterPx : 0;
    const effectiveFirstLineIndentPt = isFirstSlice ? b.firstLineIndentPt || 0 : 0;

    const sliceBlock: ParagraphBlock = paragraphCharRange
      ? {
          ...b,
          runs: displayRuns,
          firstLineIndentPt: effectiveFirstLineIndentPt,
        }
      : b;

    const localSelectionRange: TextSelectionRange | null = (() => {
      if (!selectionRange || selectionRange.blockId !== b.id) return null;
      if (!paragraphCharRange) return selectionRange;
      const inSlice = isFirstSlice
        ? selectionRange.startOffset >= sliceStartChar && selectionRange.startOffset <= sliceEndChar
        : selectionRange.startOffset > sliceStartChar && selectionRange.startOffset <= sliceEndChar;
      if (!inSlice) return null;
      return {
        blockId: b.id,
        startOffset: Math.max(0, selectionRange.startOffset - sliceStartChar),
        endOffset: Math.max(0, Math.min(sliceLen, selectionRange.endOffset - sliceStartChar)),
      };
    })();

    const localFocusRequest: FocusCaretRequest | null = (() => {
      if (!focusRequest || focusRequest.blockId !== b.id) return null;
      if (!paragraphCharRange) return focusRequest;
      const inSlice = isFirstSlice
        ? focusRequest.offset >= sliceStartChar && focusRequest.offset <= sliceEndChar
        : focusRequest.offset > sliceStartChar && focusRequest.offset <= sliceEndChar;
      if (!inSlice) return null;
      return {
        ...focusRequest,
        offset: Math.max(0, focusRequest.offset - sliceStartChar),
        endOffset:
          focusRequest.endOffset !== undefined
            ? Math.max(0, Math.min(sliceLen, focusRequest.endOffset - sliceStartChar))
            : undefined,
      };
    })();

    return (
      <div
        className={`doc-paragraph-wrap style-wrap-${b.style.replace(/\s+/g, '-').toLowerCase()} ${
          b.blockquote ? 'is-blockquote' : ''
        } ${isMatched ? 'search-match-highlight' : ''}`}
        style={{
          textAlign: b.align,
          lineHeight: `${lineHeightPx}px`,
          paddingTop: `${topPadPx}px`,
          paddingBottom: `${bottomPadPx}px`,
          paddingLeft: b.blockquote
            ? `${Math.max(14, Math.round((b.leftIndentPt || 0) * 1.3333))}px`
            : `${Math.max(0, b.leftIndentPt || 0)}pt`,
          paddingRight: `${Math.max(0, b.rightIndentPt || 0)}pt`,
          textIndent: `${Math.max(-(b.leftIndentPt || 0), effectiveFirstLineIndentPt)}pt`,
        }}
      >
        {isFirstSlice && b.listType === 'bullet' && <span className="list-marker bullet-marker">•</span>}
        {isFirstSlice && b.listType === 'ordered' && <span className="list-marker ordered-marker">{ordNumber}.</span>}
        {isFirstSlice && b.listType === 'checklist' && (
          <button
            type="button"
            className="checklist-toggle-btn"
            onClick={(e) => {
              e.stopPropagation();
              onUpdateBlock(b.id, (prev) =>
                prev.type === 'paragraph' ? { ...prev, checked: !prev.checked } : prev
              );
            }}
            title={lang === 'zh' ? '切換核取狀態' : 'Toggle Checkbox'}
          >
            {b.checked ? <CheckSquare size={15} className="checked-icon" /> : <Square size={15} />}
          </button>
        )}

        {isInteractive ? (
          <RichParagraphEditor
            block={sliceBlock}
            lang={lang}
            isSelected={selectedBlockId === b.id}
            selectionRange={localSelectionRange}
            focusRequest={localFocusRequest}
            hasMultipleBlocks={blocks.length > 1}
            onSelect={() => onSelectBlock(b.id)}
            onSelectionChange={(range) => {
              if (!range) {
                onSelectionChange(null);
                return;
              }
              onSelectionChange({
                blockId: b.id,
                startOffset: range.startOffset + sliceStartChar,
                endOffset: range.endOffset + sliceStartChar,
              });
            }}
            onUpdateRuns={(nextRuns) => {
              onUpdateBlock(
                b.id,
                (prev) => {
                  if (prev.type !== 'paragraph') return prev;
                  const mergedRuns = paragraphCharRange
                    ? replaceTextRunsSlice(
                        prev.runs,
                        paragraphCharRange.startChar,
                        paragraphCharRange.endChar,
                        nextRuns,
                        prev.style
                      )
                    : nextRuns;
                  return { ...prev, runs: mergedRuns };
                },
                false
              );
            }}
            onClearListType={() => {
              onUpdateBlock(b.id, (prev) =>
                prev.type === 'paragraph' ? { ...prev, listType: 'none' } : prev
              );
            }}
            onSplitParagraph={(offset) => onSplitParagraph(b.id, offset + sliceStartChar)}
            onMergeWithPrevious={() => onMergeWithPrevious(b.id)}
            onInsertPageBreak={() => onInsertPageBreakAfter(b.id)}
            onInsertSectionBreak={() => onInsertSectionBreakAfter(b.id)}
            onNavigateAdjacent={(dir, pos) => onNavigateAdjacentParagraph(b.id, dir, pos)}
          />
        ) : (
          <div
            className={`rich-paragraph-editable rich-paragraph-static style-${b.style.replace(/\s+/g, '-').toLowerCase()}`}
            style={{
              fontFamily: `"${firstRun.fontFamily}", "Microsoft JhengHei", sans-serif`,
              fontSize: `${firstRun.fontSizePt}pt`,
              fontWeight: firstRun.bold ? 700 : 400,
              fontStyle: firstRun.italic ? 'italic' : 'normal',
              color: firstRun.color || 'var(--doc-ink)',
              textAlign: b.align,
            }}
          >
            {sliceText}
          </div>
        )}
      </div>
    );
  };

  const renderTable = (
    b: TableBlock,
    tableRowRange?: { startRow: number; endRow: number }
  ) => {
    const isSelected = selectedBlockId === b.id;
    const tableLineHeight = Number(((b.lineSpacing || 1.35) * 1.2).toFixed(2));
    const startRow = tableRowRange ? tableRowRange.startRow : 0;
    const endRow = tableRowRange ? tableRowRange.endRow : b.rows.length;
    const isContinuationSlice = startRow > 0;
    const tableBeforePt = isContinuationSlice ? 0 : Math.round((b.spaceBeforePt ?? 4) * 1.25);
    const tableAfterPt = endRow < b.rows.length ? 0 : Math.round((b.spaceAfterPt ?? 8) * 1.35);

    const gridCols = b.colWidths && b.colWidths.length > 0 ? b.colWidths : null;
    const totalGridW = gridCols
      ? gridCols.reduce((acc, w) => acc + Math.max(10, w), 0) || 1
      : 1;
    const isDenseForm = Boolean(gridCols && gridCols.length >= 10);
    const logicalColCount = gridCols ? gridCols.length : b.rows[0]?.length || 1;

    const resolveBorderCss = (
      sideStyle: string | null | undefined,
      defaultWidthPt: number,
      defaultColor: string
    ): string => {
      if (sideStyle === 'none' || sideStyle === 'nil') return 'none';
      if (sideStyle === 'dashed' || sideStyle === 'dotted') {
        return `${defaultWidthPt}pt ${sideStyle} ${defaultColor}`;
      }
      if (sideStyle === 'double') {
        return `${Math.max(2, defaultWidthPt * 2)}pt double ${defaultColor}`;
      }
      return `${defaultWidthPt}pt solid ${defaultColor}`;
    };

    const visibleRows = b.rows.slice(startRow, endRow);

    return (
      <div
        className={`doc-table-container ${isDenseForm ? 'dense-form-table' : ''}`}
        style={{
          paddingTop: `${tableBeforePt}pt`,
          paddingBottom: `${tableAfterPt}pt`,
        }}
      >
        {isSelected && !isContinuationSlice && (
          <div className="table-quick-bar">
            <span className="table-quick-label">
              {lang === 'zh'
                ? `原生表格 (${b.rows.length} 列 × ${logicalColCount} 欄)`
                : `Table (${b.rows.length}R × ${logicalColCount}C)`}
            </span>
            <button
              type="button"
              className="table-quick-btn"
              onClick={(e) => {
                e.stopPropagation();
                onTableAddRow(b.id);
              }}
            >
              <Plus size={12} />
              <span>{lang === 'zh' ? '新增列' : '+ Row'}</span>
            </button>
            <button
              type="button"
              className="table-quick-btn"
              onClick={(e) => {
                e.stopPropagation();
                onTableAddCol(b.id);
              }}
            >
              <Plus size={12} />
              <span>{lang === 'zh' ? '新增欄' : '+ Col'}</span>
            </button>
            {b.rows.length > 1 && (
              <button
                type="button"
                className="table-quick-btn danger"
                onClick={(e) => {
                  e.stopPropagation();
                  const rIdx = selectedCell ? selectedCell.row : b.rows.length - 1;
                  onTableDeleteRow(b.id, rIdx);
                }}
              >
                <Trash2 size={12} />
                <span>{lang === 'zh' ? '刪除列' : '- Row'}</span>
              </button>
            )}
            {(b.rows[0]?.length || 1) > 1 && (
              <button
                type="button"
                className="table-quick-btn danger"
                onClick={(e) => {
                  e.stopPropagation();
                  const cIdx = selectedCell ? selectedCell.col : (b.rows[0]?.length || 1) - 1;
                  onTableDeleteCol(b.id, cIdx);
                }}
              >
                <Trash2 size={12} />
                <span>{lang === 'zh' ? '刪除欄' : '- Col'}</span>
              </button>
            )}
          </div>
        )}
        <table
          className={`doc-native-table ${isDenseForm ? 'is-dense-grid' : ''}`}
          style={{
            borderColor: b.borderColor || '#CBD5E1',
            tableLayout: gridCols ? 'fixed' : undefined,
          }}
        >
          {gridCols && (
            <colgroup>
              {gridCols.map((w, idx) => (
                <col
                  key={idx}
                  style={{
                    width: `${((Math.max(10, w) / totalGridW) * 100).toFixed(3)}%`,
                  }}
                />
              ))}
            </colgroup>
          )}
          <tbody>
            {visibleRows.map((row, localIdx) => {
              const rIdx = startRow + localIdx;
              const minRowHeightPt = b.rowHeightsPt?.[rIdx];
              return (
                <tr
                  key={rIdx}
                  style={
                    minRowHeightPt
                      ? { height: `${Math.max(16, Math.round(minRowHeightPt * 1.3333))}px` }
                      : undefined
                  }
                >
                  {row.map((cell, cIdx) => {
                    // Skip cells covered by a vertical merge (vMerge continue) from an earlier row in this slice
                    if (cell.merged && rIdx > startRow) {
                      return null;
                    }
                    const isCellFocused =
                      selectedBlockId === b.id &&
                      selectedCell?.row === rIdx &&
                      selectedCell?.col === cIdx;
                    const qLower = searchQuery.trim().toLowerCase();
                    const isCellMatched =
                      qLower.length > 0 && (cell.text || '').toLowerCase().includes(qLower);

                    const effectiveColSpan = cell.colSpan && cell.colSpan > 1 ? cell.colSpan : undefined;
                    const rawRowSpan = cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : 1;
                    const clampedRowSpan = Math.min(rawRowSpan, endRow - rIdx);
                    const effectiveRowSpan = clampedRowSpan > 1 ? clampedRowSpan : undefined;

                    const defBorderW = b.borderWidthPt || 1;
                    const defBorderC = b.borderColor || '#CBD5E1';
                    const bdr = cell.borders;

                    return (
                      <td
                        key={cIdx}
                        colSpan={effectiveColSpan}
                        rowSpan={effectiveRowSpan}
                        className={`doc-table-cell ${isCellFocused ? 'cell-selected' : ''} ${
                          isCellMatched ? 'search-match-highlight' : ''
                        }`}
                        style={{
                          backgroundColor: isCellMatched
                            ? '#FEF08A'
                            : cell.backgroundColor ||
                              (b.headerRow && rIdx === 0 ? '#EBF5FF' : 'transparent'),
                          verticalAlign:
                            cell.vAlign === 'center' ? 'middle' : cell.vAlign || 'top',
                          padding: isDenseForm ? '2px 4px' : undefined,
                          borderTop: resolveBorderCss(bdr?.top, defBorderW, defBorderC),
                          borderBottom: resolveBorderCss(bdr?.bottom, defBorderW, defBorderC),
                          borderLeft: resolveBorderCss(bdr?.left, defBorderW, defBorderC),
                          borderRight: resolveBorderCss(bdr?.right, defBorderW, defBorderC),
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectBlock(b.id, { row: rIdx, col: cIdx });
                        }}
                      >
                        {(cell.text.trim().length > 0 ||
                          !cell.subTables ||
                          cell.subTables.length === 0) && (
                          <AutoGrowTextarea
                            className="table-cell-input"
                            value={cell.text}
                            style={{
                              fontFamily: `"${cell.fontFamily}", "Microsoft JhengHei", sans-serif`,
                              fontSize: `${cell.fontSizePt || (isDenseForm ? 9 : 10.5)}pt`,
                              fontWeight: cell.bold || (b.headerRow && rIdx === 0) ? 700 : 400,
                              color: cell.color || '#0F172A',
                              textAlign: cell.align || 'left',
                              lineHeight: tableLineHeight,
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              onUpdateBlock(
                                b.id,
                                (prev) => {
                                  if (prev.type !== 'table') return prev;
                                  const nextRows = prev.rows.map((r, ri) =>
                                    ri === rIdx
                                      ? r.map((c, ci) => (ci === cIdx ? { ...c, text: val } : c))
                                      : r
                                  );
                                  return { ...prev, rows: nextRows };
                                },
                                false
                              );
                            }}
                          />
                        )}
                        {cell.subTables &&
                          cell.subTables.length > 0 &&
                          cell.subTables.map((subTbl, subIdx) => {
                            const subGrid =
                              subTbl.colWidths && subTbl.colWidths.length > 0
                                ? subTbl.colWidths
                                : null;
                            const subTotalW = subGrid
                              ? subGrid.reduce((acc, w) => acc + Math.max(10, w), 0) || 1
                              : 1;
                            return (
                              <table
                                key={`${subTbl.id || subIdx}`}
                                className="doc-nested-subtable"
                                style={{
                                  borderColor: subTbl.borderColor || b.borderColor || '#CBD5E1',
                                  tableLayout: subGrid ? 'fixed' : undefined,
                                }}
                              >
                                {subGrid && (
                                  <colgroup>
                                    {subGrid.map((sw, sColIdx) => (
                                      <col
                                        key={sColIdx}
                                        style={{
                                          width: `${((Math.max(10, sw) / subTotalW) * 100).toFixed(2)}%`,
                                        }}
                                      />
                                    ))}
                                  </colgroup>
                                )}
                                <tbody>
                                  {subTbl.rows.map((sRow, srIdx) => (
                                    <tr key={srIdx}>
                                      {sRow.map((sCell, scIdx) => {
                                        if (sCell.merged) return null;
                                        return (
                                          <td
                                            key={scIdx}
                                            colSpan={
                                              sCell.colSpan && sCell.colSpan > 1
                                                ? sCell.colSpan
                                                : undefined
                                            }
                                            rowSpan={
                                              sCell.rowSpan && sCell.rowSpan > 1
                                                ? sCell.rowSpan
                                                : undefined
                                            }
                                            className="doc-nested-subtable-cell"
                                            style={{
                                              backgroundColor:
                                                sCell.backgroundColor || 'transparent',
                                              verticalAlign:
                                                sCell.vAlign === 'center'
                                                  ? 'middle'
                                                  : sCell.vAlign || 'middle',
                                              borderColor:
                                                subTbl.borderColor || b.borderColor || '#CBD5E1',
                                            }}
                                          >
                                            <AutoGrowTextarea
                                              className="table-cell-input"
                                              value={sCell.text}
                                              style={{
                                                fontFamily: `"${sCell.fontFamily}", "Microsoft JhengHei", sans-serif`,
                                                fontSize: `${sCell.fontSizePt || 9}pt`,
                                                fontWeight: sCell.bold ? 700 : 400,
                                                color: sCell.color || '#0F172A',
                                                textAlign: sCell.align || 'left',
                                                lineHeight: tableLineHeight,
                                              }}
                                              onChange={(e) => {
                                                const nextVal = e.target.value;
                                                onUpdateBlock(
                                                  b.id,
                                                  (prev) => {
                                                    if (prev.type !== 'table') return prev;
                                                    const nextRows = prev.rows.map((r, ri) =>
                                                      ri === rIdx
                                                        ? r.map((c, ci) => {
                                                            if (ci !== cIdx || !c.subTables) return c;
                                                            const nextSubs = c.subTables.map(
                                                              (st, sti) =>
                                                                sti === subIdx
                                                                  ? {
                                                                      ...st,
                                                                      rows: st.rows.map(
                                                                        (sr, sri) =>
                                                                          sri === srIdx
                                                                            ? sr.map((sc, sci) =>
                                                                                sci === scIdx
                                                                                  ? {
                                                                                      ...sc,
                                                                                      text: nextVal,
                                                                                    }
                                                                                  : sc
                                                                              )
                                                                            : sr
                                                                      ),
                                                                    }
                                                                  : st
                                                            );
                                                            return { ...c, subTables: nextSubs };
                                                          })
                                                        : r
                                                    );
                                                    return { ...prev, rows: nextRows };
                                                  },
                                                  false
                                                );
                                              }}
                                            />
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            );
                          })}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderCallout = (b: CalloutBlock) => {
    const qLower = searchQuery.trim().toLowerCase();
    const isMatched =
      qLower.length > 0 &&
      (`${b.title || ''}\n${b.text || ''}`).toLowerCase().includes(qLower);
    const calloutLineHeight = Number(((b.lineSpacing || 1.5) * 1.2).toFixed(2));
    const calloutBeforePt = Math.round((b.spaceBeforePt ?? 4) * 1.25);
    const calloutAfterPt = Math.round((b.spaceAfterPt ?? 8) * 1.35);
    return (
      <div
        className={`doc-callout-box variant-${b.variant} ${isMatched ? 'search-match-highlight' : ''}`}
        style={{
          backgroundColor: isMatched ? '#FEF08A' : b.backgroundColor || '#F0F7FF',
          borderLeftColor: b.borderColor || '#0775BF',
          marginTop: `${calloutBeforePt}pt`,
          marginBottom: `${calloutAfterPt}pt`,
        }}
      >
        <AutoGrowTextarea
          className="callout-title-input"
          value={b.title}
          placeholder={lang === 'zh' ? '區塊標題 (選填)...' : 'Callout Title (Optional)...'}
          style={{
            color: b.borderColor || '#0775BF',
            lineHeight: calloutLineHeight,
          }}
          onChange={(e) => {
            const val = e.target.value;
            onUpdateBlock(b.id, (prev) => (prev.type === 'callout' ? { ...prev, title: val } : prev), false);
          }}
        />
        <AutoGrowTextarea
          className="callout-body-textarea"
          value={b.text}
          style={{
            fontFamily:
              b.variant === 'code'
                ? '"Courier New", monospace'
                : `"${b.fontFamily || 'Microsoft JhengHei'}", sans-serif`,
            lineHeight: calloutLineHeight,
          }}
          onChange={(e) => {
            const val = e.target.value;
            onUpdateBlock(b.id, (prev) => (prev.type === 'callout' ? { ...prev, text: val } : prev), false);
          }}
        />
      </div>
    );
  };

  const renderImage = (b: ImageBlock) => {
    return (
      <figure className="doc-image-figure" style={{ textAlign: b.align || 'center' }}>
        <div className="doc-image-frame">
          <img
            src={b.dataUrl}
            alt={b.caption || 'Document Figure'}
            style={{
              width: `${b.widthPx}px`,
              maxWidth: '100%',
              height: 'auto',
            }}
          />
        </div>
        <input
          type="text"
          className="doc-image-caption-input"
          value={b.caption}
          placeholder={lang === 'zh' ? '點擊輸入圖說文字 (Figure Caption)...' : 'Add figure caption...'}
          onChange={(e) => {
            const val = e.target.value;
            onUpdateBlock(b.id, (prev) => (prev.type === 'image' ? { ...prev, caption: val } : prev), false);
          }}
        />
      </figure>
    );
  };

  const renderToc = (
    b: TocBlock,
    tocEntryRange?: { startIdx: number; endIdx: number }
  ) => {
    const hasImportedEntries = Boolean(b.entries && b.entries.length > 0);
    const effectiveMode = hasImportedEntries && b.mode !== 'dynamic' ? 'imported' : 'dynamic';
    const isContinuationSlice = Boolean(tocEntryRange && tocEntryRange.startIdx > 0);

    const slicedImportedEntries =
      hasImportedEntries && b.entries
        ? tocEntryRange
          ? b.entries.slice(tocEntryRange.startIdx, tocEntryRange.endIdx)
          : b.entries
        : [];

    const slicedOutlineItems = tocEntryRange
      ? outlineItems.slice(tocEntryRange.startIdx, tocEntryRange.endIdx)
      : outlineItems;

    const handleImportedEntryClick = (entry: NonNullable<TocBlock['entries']>[number]) => {
      // 1. Match by OpenXML bookmarkId (_Toc...)
      if (entry.anchor) {
        const byAnchor = blocks.find(
          (blk) => blk.type === 'paragraph' && blk.bookmarkId === entry.anchor
        );
        if (byAnchor) {
          jumpToBlockById(byAnchor.id);
          return;
        }
      }
      // 2. Fallback match by chapter title text
      const cleanTitle = entry.text.replace(/^\d+[\.\、\s]+/, '').trim();
      if (cleanTitle) {
        const byHeading = outlineItems.find(
          (it) => it.text.includes(cleanTitle) || cleanTitle.includes(it.text)
        );
        if (byHeading) {
          jumpToBlockById(byHeading.blockId);
          return;
        }
      }
    };

    return (
      <div className="doc-toc-box">
        {!isContinuationSlice && (
          <div className="doc-toc-header">
            <BookOpen size={15} />
            <input
              type="text"
              className="doc-toc-title-input"
              value={b.title}
              onChange={(e) => {
                const val = e.target.value;
                onUpdateBlock(
                  b.id,
                  (prev) => (prev.type === 'toc' ? { ...prev, title: val } : prev),
                  false
                );
              }}
            />
            {hasImportedEntries && (
              <button
                type="button"
                className="doc-toc-mode-toggle-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  const nextMode = effectiveMode === 'imported' ? 'dynamic' : 'imported';
                  onUpdateBlock(b.id, (prev) =>
                    prev.type === 'toc' ? { ...prev, mode: nextMode } : prev
                  );
                }}
                title={
                  lang === 'zh'
                    ? '切換「保留原始頁碼目錄」與「動態自動目錄 (H1~H4)」'
                    : 'Toggle between Original Page TOC and Dynamic H1-H4 TOC'
                }
              >
                {effectiveMode === 'imported'
                  ? lang === 'zh'
                    ? '切換動態大綱'
                    : 'Use Dynamic H1-H4'
                  : lang === 'zh'
                  ? '還原原始頁碼'
                  : 'Use Original Pages'}
              </button>
            )}
            <span className="doc-toc-badge">
              {effectiveMode === 'imported'
                ? lang === 'zh'
                  ? `原始頁碼目錄 (${b.entries?.length || 0})`
                  : `Original Page TOC (${b.entries?.length || 0})`
                : lang === 'zh'
                ? '自動同步 H1~H4'
                : 'Auto-Synced H1-H4'}
            </span>
          </div>
        )}
        <div className="doc-toc-items">
          {effectiveMode === 'imported' ? (
            slicedImportedEntries.map((entry, idx) => (
              <button
                key={`${entry.anchor || idx}-${tocEntryRange?.startIdx || 0}-${idx}`}
                type="button"
                className="doc-toc-row"
                style={{ paddingLeft: `${Math.max(0, (entry.level - 1) * 18)}px` }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleImportedEntryClick(entry);
                }}
              >
                <span className="toc-row-text">{entry.text}</span>
                <span className="toc-row-dots" />
                {entry.pageNumber && <span className="toc-row-page-num">{entry.pageNumber}</span>}
              </button>
            ))
          ) : slicedOutlineItems.length === 0 ? (
            <div className="doc-toc-empty">
              {lang === 'zh'
                ? '尚未建立 H1 ~ H4 標題段落'
                : 'No Heading 1 - 4 paragraphs in document yet'}
            </div>
          ) : (
            slicedOutlineItems.map((item, idx) => (
              <button
                key={`${item.blockId}-${idx}`}
                type="button"
                className="doc-toc-row"
                style={{ paddingLeft: `${(item.level - 1) * 18}px` }}
                onClick={(e) => {
                  e.stopPropagation();
                  jumpToBlockById(item.blockId);
                }}
              >
                <span className="toc-row-bullet">•</span>
                <span className="toc-row-text">{item.text}</span>
                <span className="toc-row-dots" />
                <span className="toc-row-lvl">H{item.level}</span>
              </button>
            ))
          )}
        </div>
      </div>
    );
  };

  const renderSectionBreak = (b: SectionBreakBlock, secNumberAfter: number) => {
    const nextIsLandscape = b.nextOrientation === 'landscape';
    return (
      <div className="doc-section-break-band">
        <span className="section-break-double-line" />
        <span className="section-break-label">
          <Scissors size={11} />
          <span>
            {lang === 'zh'
              ? `分節符號 (下一頁：第 ${secNumberAfter} 節 · ${nextIsLandscape ? '橫向 Landscape' : '直向 Portrait'})`
              : `Section Break (Next Page: Sec ${secNumberAfter} · ${nextIsLandscape ? 'Landscape' : 'Portrait'})`}
          </span>
        </span>
        <button
          type="button"
          className="section-break-orient-btn"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSectionOrientation(
              secNumberAfter - 1,
              b.id,
              nextIsLandscape ? 'portrait' : 'landscape'
            );
          }}
          title={
            lang === 'zh'
              ? '點擊切換下一節的紙張方向 (直向 / 橫向)'
              : 'Toggle next section orientation (Portrait / Landscape)'
          }
        >
          <RotateCw size={11} />
          <span>
            {lang === 'zh'
              ? `改為${nextIsLandscape ? '直向' : '橫向'}`
              : `Set ${nextIsLandscape ? 'Portrait' : 'Landscape'}`}
          </span>
        </button>
        {blocks.length > 1 && (
          <button
            type="button"
            className="section-break-del-btn"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteBlock(b.id);
            }}
            title={lang === 'zh' ? '移除此分節符號' : 'Remove Section Break'}
          >
            <Trash2 size={11} />
          </button>
        )}
        <span className="section-break-double-line" />
      </div>
    );
  };

  const activeGeo = getSectionGeometry(activePage?.orientation || pageSetup.orientation);
  const portraitWMm = Math.min(baseW, baseH);
  const portraitHMm = Math.max(baseW, baseH);
  const landscapeWMm = Math.max(baseW, baseH);
  const landscapeHMm = Math.min(baseW, baseH);

  const printPageStyleText = `
    @media print {
      @page {
        size: ${activeGeo.wMm}mm ${activeGeo.hMm}mm;
        margin: 0mm;
      }
      @page godocx-portrait {
        size: ${portraitWMm}mm ${portraitHMm}mm;
        margin: 0mm;
      }
      @page godocx-landscape {
        size: ${landscapeWMm}mm ${landscapeHMm}mm;
        margin: 0mm;
      }
    }
  `;

  const clampedTooltipX = dragGuide
    ? Math.max(76, Math.min(Math.max(152, shellWidthPx - 76), dragGuide.xShellPx))
    : 0;

  return (
    <div className="canvas-stage-shell" ref={shellRef}>
      {/* Sticky Interactive Horizontal Ruler (Pages mode only; hidden in Pageless mode) */}
      {showRuler && pageSetup.viewMode === 'paged' && activePage && (
        <DocumentRuler
          lang={lang}
          paperWidthPx={activePage.paperWidthPx}
          paperWidthMm={activeGeo.wMm}
          marginsMm={pageSetup.marginsMm}
          scale={scale}
          paperLeftOffsetPx={paperLeftOffsetPx}
          selectedBlock={selectedBlockObj}
          isDocumentAllSelected={isDocumentAllSelected}
          firstParagraphBlock={firstParagraphBlock}
          onUpdateMargins={(nextLeftMm, nextRightMm, recordUndo) => {
            onUpdatePageSetup(
              {
                marginPreset: 'custom',
                marginsMm: {
                  ...pageSetup.marginsMm,
                  left: nextLeftMm,
                  right: nextRightMm,
                },
              },
              recordUndo
            );
          }}
          onUpdateParagraphIndent={(nextLeftPt, nextFirstLinePt, nextRightPt, recordUndo) => {
            onUpdateParagraphIndent(nextLeftPt, nextFirstLinePt, nextRightPt, recordUndo);
          }}
          onUpdateTableColWidths={(blockId, nextColWidths, recordUndo) => {
            onUpdateBlock(
              blockId,
              (b) => (b.type === 'table' ? { ...b, colWidths: nextColWidths } : b),
              recordUndo
            );
          }}
          onDragGuideChange={setDragGuide}
        />
      )}

      {/* Full-Height Vertical Dashed Alignment Guideline & Live Tooltip */}
      {dragGuide && (
        <>
          <div
            className="ruler-drag-guide-line no-print"
            style={{ left: `${dragGuide.xShellPx}px` }}
          />
          <div
            className="ruler-drag-guide-tooltip no-print"
            style={{ left: `${clampedTooltipX}px` }}
          >
            {dragGuide.label}
          </div>
        </>
      )}

      <div
        className={`canvas-stage-viewport view-${pageSetup.viewMode}`}
        ref={viewportRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <style>{printPageStyleText}</style>
        <div
          className="scale-sizer"
          style={{
            width: `${Math.round(maxPaperWidthPx * scale)}px`,
            minHeight: `${Math.round(totalUnscaledStackHeightPx * scale)}px`,
          }}
        >
          <div
            className="paper-zoom-transform-wrap"
            style={{
              width: `${maxPaperWidthPx}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            {/* Vertical Stack of Fixed-Size Physical Paper Sheets */}
            <div className="pages-vertical-stack">
            {pages.map((page) => {
              const isFirstPageOfDoc = page.pageNumber === 1;
              const pageWMm = page.orientation === 'landscape' ? landscapeWMm : portraitWMm;
              const pageHMm = page.orientation === 'landscape' ? landscapeHMm : portraitHMm;
              const isPageInteractive =
                pages.length <= 20 ||
                Math.abs(page.pageNumber - visiblePageNum) <= 2 ||
                Boolean(activePage && Math.abs(page.pageNumber - activePage.pageNumber) <= 1);
              const currentHeaderText =
                pageSetup.differentFirstPage && isFirstPageOfDoc
                  ? pageSetup.firstPageHeaderText
                  : pageSetup.headerText;
              const isHeaderMultiline = Boolean(currentHeaderText && currentHeaderText.includes('\n'));

              const isDeferredSheet =
                pageSetup.viewMode === 'paged' &&
                page.pageNumber > 1 &&
                page.pageNumber !== activePage?.pageNumber;

              return (
                <div
                  key={`page-sheet-${page.pageNumber}`}
                  id={`page-sheet-${page.pageNumber}`}
                  className={`document-paper-sheet ${
                    pageSetup.viewMode === 'pageless' ? 'pageless-sheet' : 'paged-sheet'
                  }${isDeferredSheet ? ' deferred-sheet' : ''} orient-${page.orientation}`}
                  style={
                    {
                      width: `${page.paperWidthPx}px`,
                      height: pageSetup.viewMode === 'paged' ? `${page.paperHeightPx}px` : undefined,
                      minHeight: `${page.paperHeightPx}px`,
                      paddingTop: `${padTopPx}px`,
                      paddingBottom: `${padBottomPx}px`,
                      paddingLeft: `${padLeftPx}px`,
                      paddingRight: `${padRightPx}px`,
                      '--sheet-intrinsic-w': `${page.paperWidthPx}px`,
                      '--sheet-intrinsic-h': `${page.paperHeightPx}px`,
                      '--print-page-w': `${pageWMm}mm`,
                      '--print-page-h': `${(pageHMm - 0.4).toFixed(1)}mm`,
                    } as React.CSSProperties
                  }
                  onClick={(e) => {
                    // Clicking empty paper area below content focuses the last paragraph on this page
                    if (
                      e.target === e.currentTarget ||
                      (e.target as HTMLElement).classList.contains('document-body-flow')
                    ) {
                      for (let idx = page.blocks.length - 1; idx >= 0; idx--) {
                        const candidate = page.blocks[idx].block;
                        if (candidate.type === 'paragraph') {
                          onSelectBlock(candidate.id);
                          const dom = document.querySelector<HTMLElement>(
                            `#doc-block-${candidate.id} .rich-paragraph-editable`
                          );
                          dom?.focus();
                          break;
                        }
                      }
                    }
                  }}
                >
                  {/* Page Watermark Layer (Behind Text & Tables, Centered on Every Sheet) */}
                  {pageSetup.watermark && pageSetup.watermark.type === 'text' && pageSetup.watermark.text.trim() && (
                    <div className="paper-watermark-layer" aria-hidden="true">
                      <div
                        className="paper-watermark-text"
                        style={{
                          fontFamily: `"${pageSetup.watermark.fontFamily || 'Microsoft JhengHei'}", sans-serif`,
                          fontSize: `${pageSetup.watermark.fontSizePt || 54}pt`,
                          color: pageSetup.watermark.color || '#94A3B8',
                          opacity: pageSetup.watermark.opacity ?? 0.28,
                          transform:
                            pageSetup.watermark.layout === 'horizontal' ? 'none' : 'rotate(-45deg)',
                        }}
                      >
                        {pageSetup.watermark.text}
                      </div>
                    </div>
                  )}
                  {pageSetup.watermark &&
                    pageSetup.watermark.type === 'image' &&
                    pageSetup.watermark.imageDataUrl && (
                      <div className="paper-watermark-layer" aria-hidden="true">
                        <img
                          src={pageSetup.watermark.imageDataUrl}
                          alt=""
                          className="paper-watermark-image"
                          style={{
                            width: `${Math.round(
                              320 * ((pageSetup.watermark.imageScale || 100) / 100)
                            )}px`,
                            opacity: pageSetup.watermark.opacity ?? 0.22,
                          }}
                        />
                      </div>
                    )}

                  {/* MS Word 4-Corner L-Shaped Margin Crop Marks (┘ └ ┐ ┌) on EVERY Page */}
                  {pageSetup.viewMode === 'paged' && (
                    <>
                      <div
                        className="margin-crop-mark tl"
                        style={{ left: `${padLeftPx - 18}px`, top: `${padTopPx - 18}px` }}
                      />
                      <div
                        className="margin-crop-mark tr"
                        style={{ right: `${padRightPx - 18}px`, top: `${padTopPx - 18}px` }}
                      />
                      <div
                        className="margin-crop-mark bl"
                        style={{ left: `${padLeftPx - 18}px`, bottom: `${padBottomPx - 18}px` }}
                      />
                      <div
                        className="margin-crop-mark br"
                        style={{ right: `${padRightPx - 18}px`, bottom: `${padBottomPx - 18}px` }}
                      />
                    </>
                  )}

                  {/* Interactive Page Header Band on EVERY Page */}
                  {pageSetup.viewMode === 'paged' && (
                    <div
                      className="paper-header-band"
                      style={{
                        left: `${padLeftPx}px`,
                        right: `${padRightPx}px`,
                        top: `${Math.max(10, Math.round(padTopPx * 0.28))}px`,
                      }}
                    >
                      {pageSetup.headerLogoDataUrl && (
                        <img
                          src={pageSetup.headerLogoDataUrl}
                          alt="Header Logo"
                          className="paper-header-logo"
                          style={{
                            width: pageSetup.headerLogoWidthPx
                              ? `${Math.min(180, pageSetup.headerLogoWidthPx)}px`
                              : 'auto',
                            maxHeight: '28px',
                          }}
                        />
                      )}
                      {isHeaderMultiline ? (
                        <AutoGrowTextarea
                          className="header-footer-input header-multiline-input"
                          value={currentHeaderText}
                          onChange={(e) =>
                            onUpdatePageSetup(
                              pageSetup.differentFirstPage && isFirstPageOfDoc
                                ? { firstPageHeaderText: e.target.value }
                                : { headerText: e.target.value }
                            )
                          }
                        />
                      ) : (
                        <input
                          type="text"
                          className="header-footer-input"
                          value={currentHeaderText}
                          placeholder={
                            pageSetup.differentFirstPage && isFirstPageOfDoc
                              ? lang === 'zh'
                                ? '首頁頁首 (Different First Page Header)...'
                                : 'First Page Header...'
                              : lang === 'zh'
                              ? '點擊編輯頁首文字 (Header)...'
                              : 'Click to edit document header...'
                          }
                          onChange={(e) =>
                            onUpdatePageSetup(
                              pageSetup.differentFirstPage && isFirstPageOfDoc
                                ? { firstPageHeaderText: e.target.value }
                                : { headerText: e.target.value }
                            )
                          }
                        />
                      )}
                      <button
                        type="button"
                        className="header-meta-pill clickable"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSectionOrientation(
                            page.sectionIndex,
                            page.sectionBreakBlockId,
                            page.orientation === 'landscape' ? 'portrait' : 'landscape'
                          );
                        }}
                        title={
                          lang === 'zh'
                            ? `點擊切換第 ${page.sectionIndex + 1} 節頁面方向（直向 / 橫向）`
                            : `Click to toggle Section ${page.sectionIndex + 1} orientation (Portrait / Landscape)`
                        }
                      >
                        <RotateCw size={10} />
                        <span>
                          {lang === 'zh' ? `第 ${page.sectionIndex + 1} 節` : `Sec ${page.sectionIndex + 1}`} ·{' '}
                          {pageSetup.paperSize} ·{' '}
                          {page.orientation === 'landscape'
                            ? lang === 'zh'
                              ? '橫向'
                              : 'Landscape'
                            : lang === 'zh'
                            ? '直向'
                            : 'Portrait'}
                          {pageSetup.columns > 1 && ` · ${pageSetup.columns} ${lang === 'zh' ? '欄' : 'Cols'}`}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Document Body Flow for this Page */}
                  <div
                    className="document-body-flow"
                    style={{
                      columnCount: pageSetup.columns || 1,
                      columnGap: pageSetup.columns > 1 ? '28px' : '0px',
                      columnRule: pageSetup.columns > 1 ? '1px solid rgba(148, 163, 184, 0.25)' : 'none',
                      maxHeight: pageSetup.viewMode === 'paged' ? `${page.printableHeightPx}px` : undefined,
                      overflow: pageSetup.viewMode === 'paged' ? 'hidden' : undefined,
                    }}
                  >
                    {page.blocks.map(({ block, orderedNumber, paragraphCharRange, tableRowRange, tocEntryRange }) => {
                      const isSelected = selectedBlockId === block.id;
                      const isFirstSlice =
                        (!paragraphCharRange || paragraphCharRange.isFirstSlice) &&
                        (!tableRowRange || tableRowRange.startRow === 0) &&
                        (!tocEntryRange || tocEntryRange.startIdx === 0);
                      const isUnsliced = !paragraphCharRange && !tableRowRange && !tocEntryRange;
                      const sliceKey = `${block.id}-${paragraphCharRange ? paragraphCharRange.startChar : 0}-${
                        tableRowRange ? tableRowRange.startRow : 0
                      }-${tocEntryRange ? tocEntryRange.startIdx : 0}`;

                      return (
                        <div
                          key={sliceKey}
                          id={isFirstSlice ? `doc-block-${block.id}` : undefined}
                          data-block-id={isUnsliced ? block.id : undefined}
                          className={`doc-block-wrapper type-${block.type} ${isSelected ? 'selected' : ''} ${
                            isDocumentAllSelected ? 'doc-all-selected' : ''
                          }`}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            onSelectBlock(block.id);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onSelectBlock(block.id);
                            onContextMenuRequest(e, block.id);
                          }}
                        >
                          {block.type === 'paragraph' &&
                            renderParagraph(
                              block,
                              orderedNumber,
                              isPageInteractive || isSelected,
                              paragraphCharRange
                            )}
                          {block.type === 'table' && renderTable(block, tableRowRange)}
                          {block.type === 'callout' && renderCallout(block)}
                          {block.type === 'image' && renderImage(block)}
                          {block.type === 'drawing' && (
                            <DrawingCanvasBlock
                              block={block}
                              lang={lang}
                              maxWidthPx={Math.max(240, page.paperWidthPx - padLeftPx - padRightPx)}
                              isBlockSelected={isSelected}
                              selectedItemIds={isSelected ? selectedDrawingItemIds : []}
                              defaultCjkFont={defaultCjkFont}
                              defaultLatinFont={defaultLatinFont}
                              onSelectBlock={() => onSelectBlock(block.id)}
                              onSelectItems={onSelectDrawingItems}
                              onChangeBlock={(nextDrw) => onUpdateBlock(block.id, () => nextDrw)}
                              onDeleteBlock={() => onDeleteBlock(block.id)}
                            />
                          )}
                          {block.type === 'toc' && renderToc(block, tocEntryRange)}
                          {block.type === 'hr' && <hr className="doc-hr-line" />}
                          {block.type === 'page_break' && (
                            <div className="doc-page-break-band">
                              <span className="page-break-line" />
                              <span className="page-break-label">
                                {lang === 'zh'
                                  ? '分頁符號 (Page Break)'
                                  : 'Page Break'}
                              </span>
                              {blocks.length > 1 && (
                                <button
                                  type="button"
                                  className="section-break-del-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteBlock(block.id);
                                  }}
                                  title={lang === 'zh' ? '移除分頁符號' : 'Remove Page Break'}
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                              <span className="page-break-line" />
                            </div>
                          )}
                          {block.type === 'section_break' &&
                            renderSectionBreak(block, page.sectionIndex + 2)}
                        </div>
                      );
                    })}
                  </div>

                  {/* Interactive Page Footer & Page Number Band on EVERY Page */}
                  {pageSetup.viewMode === 'paged' && (
                    <div
                      className="paper-footer-band"
                      style={{
                        textAlign: pageSetup.pageNumberAlign,
                        left: `${padLeftPx}px`,
                        right: `${padRightPx}px`,
                        bottom: `${Math.max(18, Math.round(padBottomPx * 0.35))}px`,
                      }}
                    >
                      <input
                        type="text"
                        className="header-footer-input"
                        value={
                          pageSetup.differentFirstPage && isFirstPageOfDoc
                            ? pageSetup.firstPageFooterText
                            : pageSetup.footerText
                        }
                        placeholder={
                          lang === 'zh' ? '點擊編輯頁尾文字 (Footer)...' : 'Click to edit document footer...'
                        }
                        onChange={(e) =>
                          onUpdatePageSetup(
                            pageSetup.differentFirstPage && isFirstPageOfDoc
                              ? { firstPageFooterText: e.target.value }
                              : { footerText: e.target.value }
                          )
                        }
                      />
                      {pageSetup.showPageNumbers && (
                        <span className="footer-page-number-badge">
                          {lang === 'zh'
                            ? `第 ${page.pageNumber} 頁 / 共 ${pages.length} 頁`
                            : `Page ${page.pageNumber} of ${pages.length}`}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
