import {
  CalloutBlock,
  CalloutVariant,
  DocBlock,
  DocumentModel,
  ImageBlock,
  PageSetup,
  ParagraphBlock,
  ParagraphStyleName,
  SafeFontName,
  SpacingCategoryKey,
  StyleSpacingConfig,
  TableBlock,
  TableCellData,
  TextRun,
  WatermarkConfig,
} from '../types';

export function makeId(prefix = 'blk'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export const STYLE_FONT_SIZE_MAP: Record<ParagraphStyleName, number> = {
  Title: 24,
  Subtitle: 14,
  'Heading 1': 18,
  'Heading 2': 15,
  'Heading 3': 13,
  'Heading 4': 11.5,
  Normal: 11,
};

export const DEFAULT_STYLE_SPACING: Record<SpacingCategoryKey, StyleSpacingConfig> = {
  Title: { lineSpacing: 1.25, spaceBeforePt: 0, spaceAfterPt: 6 },
  Subtitle: { lineSpacing: 1.35, spaceBeforePt: 0, spaceAfterPt: 10 },
  'Heading 1': { lineSpacing: 1.35, spaceBeforePt: 10, spaceAfterPt: 6 },
  'Heading 2': { lineSpacing: 1.35, spaceBeforePt: 8, spaceAfterPt: 4 },
  'Heading 3': { lineSpacing: 1.35, spaceBeforePt: 6, spaceAfterPt: 4 },
  'Heading 4': { lineSpacing: 1.35, spaceBeforePt: 4, spaceAfterPt: 4 },
  Normal: { lineSpacing: 1.5, spaceBeforePt: 0, spaceAfterPt: 8 },
  callout: { lineSpacing: 1.5, spaceBeforePt: 4, spaceAfterPt: 8 },
  table: { lineSpacing: 1.35, spaceBeforePt: 4, spaceAfterPt: 8 },
};

export function clampLineSpacing(val: number, fallback = 1.5): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Number(Math.max(1.0, Math.min(3.0, num)).toFixed(2));
}

export function clampSpacePt(val: number, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(Math.max(0, Math.min(72, num)));
}

export function getStyleSpacingForCategory(
  pageSetup: PageSetup | undefined,
  category: SpacingCategoryKey
): StyleSpacingConfig {
  const base = DEFAULT_STYLE_SPACING[category] || DEFAULT_STYLE_SPACING.Normal;
  const custom = pageSetup?.styleSpacingDefaults?.[category];
  if (!custom) return { ...base };
  return {
    lineSpacing: clampLineSpacing(custom.lineSpacing, base.lineSpacing),
    spaceBeforePt: clampSpacePt(custom.spaceBeforePt, base.spaceBeforePt),
    spaceAfterPt: clampSpacePt(custom.spaceAfterPt, base.spaceAfterPt),
  };
}

export function getBlockSpacingCategory(block: DocBlock | null): SpacingCategoryKey | null {
  if (!block) return null;
  if (block.type === 'paragraph') return block.style;
  if (block.type === 'callout') return 'callout';
  if (block.type === 'table') return 'table';
  return null;
}

export function getBlockSpacingConfig(
  block: DocBlock,
  pageSetup?: PageSetup
): StyleSpacingConfig {
  const cat = getBlockSpacingCategory(block) || 'Normal';
  const def = getStyleSpacingForCategory(pageSetup, cat);
  if (block.type === 'paragraph') {
    return {
      lineSpacing: clampLineSpacing(block.lineSpacing, def.lineSpacing),
      spaceBeforePt: clampSpacePt(block.spaceBeforePt, def.spaceBeforePt),
      spaceAfterPt: clampSpacePt(block.spaceAfterPt, def.spaceAfterPt),
    };
  }
  if (block.type === 'callout' || block.type === 'table') {
    return {
      lineSpacing: clampLineSpacing(block.lineSpacing ?? def.lineSpacing, def.lineSpacing),
      spaceBeforePt: clampSpacePt(block.spaceBeforePt ?? def.spaceBeforePt, def.spaceBeforePt),
      spaceAfterPt: clampSpacePt(block.spaceAfterPt ?? def.spaceAfterPt, def.spaceAfterPt),
    };
  }
  return def;
}

export function createDefaultWatermarkConfig(): WatermarkConfig {
  return {
    type: 'none',
    text: '機密 CONFIDENTIAL',
    fontFamily: 'Microsoft JhengHei',
    fontSizePt: 54,
    color: '#94A3B8',
    opacity: 0.28,
    layout: 'diagonal',
    imageDataUrl: null,
    imageScale: 100,
  };
}

export function createDefaultPageSetup(): PageSetup {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    marginPreset: 'normal',
    marginsMm: { top: 25.4, bottom: 25.4, left: 25.4, right: 25.4 },
    columns: 1,
    viewMode: 'paged',
    differentFirstPage: false,
    headerText: 'GoDOCXEDIT | Microsoft Word & Google Docs Compatible Document',
    footerText: 'Confidential & Cross-Platform Verified (.docx)',
    firstPageHeaderText: '',
    firstPageFooterText: '',
    showPageNumbers: true,
    pageNumberAlign: 'right',
    watermark: createDefaultWatermarkConfig(),
  };
}

export function createDefaultRun(
  text = '',
  style: ParagraphStyleName = 'Normal',
  fontFamily: SafeFontName = 'Microsoft JhengHei'
): TextRun {
  return {
    text,
    fontFamily,
    fontSizePt: STYLE_FONT_SIZE_MAP[style] || 11,
    bold: style === 'Title' || style === 'Heading 1' || style === 'Heading 2' || style === 'Heading 3',
    italic: style === 'Subtitle',
    underline: false,
    strike: false,
    superscript: false,
    subscript: false,
    color: style === 'Title' || style === 'Heading 1' ? '#0775BF' : '#1E293B',
    highlight: null,
    link: null,
  };
}

export function createParagraphBlock(
  text = '',
  style: ParagraphStyleName = 'Normal',
  fontFamily: SafeFontName = 'Microsoft JhengHei',
  pageSetup?: PageSetup
): ParagraphBlock {
  const sp = getStyleSpacingForCategory(pageSetup, style);
  return {
    id: makeId('p'),
    type: 'paragraph',
    style,
    align: 'left',
    lineSpacing: sp.lineSpacing,
    spaceBeforePt: sp.spaceBeforePt,
    spaceAfterPt: sp.spaceAfterPt,
    leftIndentPt: 0,
    rightIndentPt: 0,
    firstLineIndentPt: 0,
    listType: 'none',
    checked: false,
    blockquote: false,
    runs: [createDefaultRun(text, style, fontFamily)],
  };
}

export function createTableBlock(rowsCount = 3, colsCount = 3, pageSetup?: PageSetup): TableBlock {
  const sp = getStyleSpacingForCategory(pageSetup, 'table');
  const rows: TableCellData[][] = [];
  for (let r = 0; r < rowsCount; r++) {
    const row: TableCellData[] = [];
    for (let c = 0; c < colsCount; c++) {
      row.push({
        text: r === 0 ? `欄位 ${c + 1} / Header ${c + 1}` : '',
        backgroundColor: r === 0 ? '#EBF5FF' : null,
        fontFamily: 'Microsoft JhengHei',
        fontSizePt: 10.5,
        bold: r === 0,
        color: r === 0 ? '#0775BF' : '#0F172A',
        align: 'left',
      });
    }
    rows.push(row);
  }
  return {
    id: makeId('tbl'),
    type: 'table',
    rows,
    headerRow: true,
    borderColor: '#CBD5E1',
    borderWidthPt: 1,
    lineSpacing: sp.lineSpacing,
    spaceBeforePt: sp.spaceBeforePt,
    spaceAfterPt: sp.spaceAfterPt,
  };
}

export function createCalloutBlock(
  variant: CalloutVariant = 'info',
  pageSetup?: PageSetup
): CalloutBlock {
  const sp = getStyleSpacingForCategory(pageSetup, 'callout');
  const presets: Record<
    CalloutVariant,
    { title: string; text: string; bg: string; border: string; font: SafeFontName }
  > = {
    info: {
      title: '商務重點提示 / Business Note',
      text: '此單格底色提示框在 Microsoft Word 與 Google Docs 中皆以標準帶框線底色表格儲存，100% 保持原貌不跑版。',
      bg: '#F0F7FF',
      border: '#0775BF',
      font: 'Microsoft JhengHei',
    },
    warning: {
      title: '注意事項 / Caution',
      text: '請確認所有外部條款與數據皆已完成雙向審閱。',
      bg: '#FFFBEB',
      border: '#D97706',
      font: 'Microsoft JhengHei',
    },
    success: {
      title: '核准通過 / Approved',
      text: '本節規格已通過 Microsoft Word 與 Google Docs 雙平台相容性檢驗。',
      bg: '#ECFDF5',
      border: '#059669',
      font: 'Microsoft JhengHei',
    },
    code: {
      title: '程式碼與技術規格範例 / Code & Technical Block',
      text: 'Document Specification: Microsoft Word & Google Docs 100% Compatible\nDefault Format: .docx | Supported Sizes: A3, B4, A4, B5, A5, Letter, Legal',
      bg: '#F8FAFC',
      border: '#334155',
      font: 'Courier New',
    },
  };
  const cfg = presets[variant];
  return {
    id: makeId('cal'),
    type: 'callout',
    variant,
    title: cfg.title,
    text: cfg.text,
    fontFamily: cfg.font,
    backgroundColor: cfg.bg,
    borderColor: cfg.border,
    lineSpacing: sp.lineSpacing,
    spaceBeforePt: sp.spaceBeforePt,
    spaceAfterPt: sp.spaceAfterPt,
  };
}

export function createImageBlock(dataUrl: string, widthPx = 420, heightPx = 260, caption = ''): ImageBlock {
  return {
    id: makeId('img'),
    type: 'image',
    dataUrl,
    widthPx,
    heightPx,
    align: 'center',
    caption,
  };
}

export function cloneDocumentModel(doc: DocumentModel): DocumentModel {
  return JSON.parse(JSON.stringify(doc)) as DocumentModel;
}

export function getBlockPlainText(block: DocBlock): string {
  if (block.type === 'paragraph') {
    return block.runs.map((r) => r.text).join('');
  }
  if (block.type === 'callout') {
    return `${block.title ? block.title + '\n' : ''}${block.text}`;
  }
  if (block.type === 'table') {
    return block.rows
      .map((r) =>
        r
          .filter((c) => !c.merged)
          .map((c) => {
            const subTxt = (c.subTables || []).map((st) => getBlockPlainText(st)).join(' ');
            return subTxt ? `${c.text} ${subTxt}`.trim() : c.text;
          })
          .join(' ')
      )
      .join('\n');
  }
  if (block.type === 'toc') {
    if (block.entries && block.entries.length > 0) {
      return block.entries.map((e) => `${e.text} ${e.pageNumber || ''}`.trim()).join('\n');
    }
    return block.title || '';
  }
  if (block.type === 'image') {
    return block.caption || '';
  }
  if (block.type === 'drawing') {
    const parts: string[] = [];
    for (const s of block.shapes || []) {
      if (s.text && s.text.trim()) parts.push(s.text.trim());
    }
    for (const c of block.connectors || []) {
      if (c.label && c.label.trim()) parts.push(c.label.trim());
    }
    if (block.caption && block.caption.trim()) parts.push(block.caption.trim());
    return parts.join('\n');
  }
  return '';
}

export function getCellGridStartCol(row: TableCellData[], cellIndex: number): number {
  let gridCol = 0;
  for (let i = 0; i < cellIndex && i < row.length; i++) {
    gridCol += Math.max(1, row[i].colSpan || 1);
  }
  return gridCol;
}

export function findCellIndexAtGridCol(row: TableCellData[], targetGridCol: number): number {
  let gridCol = 0;
  for (let i = 0; i < row.length; i++) {
    const span = Math.max(1, row[i].colSpan || 1);
    if (gridCol === targetGridCol) return i;
    gridCol += span;
  }
  return -1;
}

export function mergeTableCellRight(
  block: TableBlock,
  rowIdx: number,
  colIdx: number
): TableBlock {
  const rows = block.rows.map((r) => r.map((c) => ({ ...c })));
  const row = rows[rowIdx];
  if (!row || !row[colIdx] || row[colIdx].merged) return block;
  if (colIdx + 1 >= row.length) return block;
  const target = row[colIdx];
  const rightCell = row[colIdx + 1];
  if (rightCell.merged || (target.rowSpan || 1) !== (rightCell.rowSpan || 1)) {
    return block;
  }
  const newColSpan = Math.max(1, target.colSpan || 1) + Math.max(1, rightCell.colSpan || 1);
  const combinedText = [target.text, rightCell.text].filter(Boolean).join(' ');
  const rowSpan = Math.max(1, target.rowSpan || 1);
  const startGridCol = getCellGridStartCol(row, colIdx);

  row[colIdx] = {
    ...target,
    text: combinedText,
    colSpan: newColSpan,
  };
  row.splice(colIdx + 1, 1);

  // If this cell also spans multiple rows vertically, merge the continuation cells in lower rows
  for (let r = rowIdx + 1; r < rowIdx + rowSpan && r < rows.length; r++) {
    const cIdxBelow = findCellIndexAtGridCol(rows[r], startGridCol);
    if (cIdxBelow >= 0 && cIdxBelow + 1 < rows[r].length) {
      rows[r][cIdxBelow] = {
        ...rows[r][cIdxBelow],
        colSpan: newColSpan,
      };
      rows[r].splice(cIdxBelow + 1, 1);
    }
  }
  return { ...block, rows };
}

export function mergeTableCellDown(
  block: TableBlock,
  rowIdx: number,
  colIdx: number
): TableBlock {
  const rows = block.rows.map((r) => r.map((c) => ({ ...c })));
  const row = rows[rowIdx];
  if (!row || !row[colIdx] || row[colIdx].merged) return block;
  const target = row[colIdx];
  const curRowSpan = Math.max(1, target.rowSpan || 1);
  const nextRowIdx = rowIdx + curRowSpan;
  if (nextRowIdx >= rows.length) return block;

  const startGridCol = getCellGridStartCol(row, colIdx);
  const belowCellIdx = findCellIndexAtGridCol(rows[nextRowIdx], startGridCol);
  if (belowCellIdx < 0) return block;
  const belowCell = rows[nextRowIdx][belowCellIdx];
  if (
    belowCell.merged ||
    Math.max(1, belowCell.colSpan || 1) !== Math.max(1, target.colSpan || 1)
  ) {
    return block;
  }

  const addRows = Math.max(1, belowCell.rowSpan || 1);
  const combinedText = [target.text, belowCell.text].filter(Boolean).join('\n');
  row[colIdx] = {
    ...target,
    text: combinedText,
    rowSpan: curRowSpan + addRows,
  };
  rows[nextRowIdx][belowCellIdx] = {
    ...belowCell,
    text: '',
    rowSpan: 1,
    merged: true,
  };
  return { ...block, rows };
}

export function unmergeTableCell(
  block: TableBlock,
  rowIdx: number,
  colIdx: number
): TableBlock {
  const rows = block.rows.map((r) => r.map((c) => ({ ...c })));
  const row = rows[rowIdx];
  if (!row || !row[colIdx]) return block;
  const target = row[colIdx];
  const colSpan = Math.max(1, target.colSpan || 1);
  const rowSpan = Math.max(1, target.rowSpan || 1);
  if (colSpan <= 1 && rowSpan <= 1) return block;

  const startGridCol = getCellGridStartCol(row, colIdx);

  // Restore vertical continuation cells first
  for (let r = rowIdx; r < rowIdx + rowSpan && r < rows.length; r++) {
    const cIdxAtRow = r === rowIdx ? colIdx : findCellIndexAtGridCol(rows[r], startGridCol);
    if (cIdxAtRow < 0) continue;
    const baseCell = rows[r][cIdxAtRow];
    const restoredCells: TableCellData[] = [];
    for (let s = 0; s < colSpan; s++) {
      restoredCells.push({
        ...baseCell,
        text: r === rowIdx && s === 0 ? target.text : '',
        colSpan: 1,
        rowSpan: 1,
        merged: false,
      });
    }
    rows[r].splice(cIdxAtRow, 1, ...restoredCells);
  }

  return { ...block, rows };
}

export interface DocumentStats {
  words: number;
  chars: number;
  paragraphs: number;
  estimatedPages: number;
}

export function computeDocumentStats(doc: DocumentModel): DocumentStats {
  let chars = 0;
  let words = 0;
  let paragraphs = 0;
  let explicitBreaks = 0;

  for (const b of doc.blocks) {
    if (b.type === 'page_break' || b.type === 'section_break') {
      explicitBreaks += 1;
      continue;
    }
    const txt = getBlockPlainText(b).trim();
    if (b.type === 'paragraph' || b.type === 'callout') {
      paragraphs += 1;
    }
    if (!txt) continue;
    chars += txt.length;
    // Count CJK characters individually + Western word tokens
    const cjkMatches = txt.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || [];
    const nonCjkTokens = txt
      .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    words += cjkMatches.length + nonCjkTokens.length;
  }

  const estimatedPages = Math.max(1, explicitBreaks + Math.ceil(Math.max(1, chars) / 1400));
  return { words, chars, paragraphs, estimatedPages };
}

export interface ActiveSectionInfo {
  sectionIndex: number; // 0-based (0 = Section 1)
  totalSections: number;
  orientation: 'portrait' | 'landscape';
  sectionBreakBlockId: string | null; // null for Section 1 (stored on pageSetup.orientation), block.id for Section 2+
}

export function getActiveSectionInfo(
  doc: DocumentModel,
  selectedBlockId: string | null
): ActiveSectionInfo {
  let totalSections = 1;
  let currentSectionIndex = 0;
  let currentOrientation: 'portrait' | 'landscape' = doc.pageSetup.orientation || 'portrait';
  let currentBreakId: string | null = null;

  let activeSectionIndex = 0;
  let activeOrientation: 'portrait' | 'landscape' = currentOrientation;
  let activeBreakId: string | null = null;
  let foundTarget = !selectedBlockId;

  for (const b of doc.blocks) {
    if (!foundTarget && b.id === selectedBlockId) {
      activeSectionIndex = currentSectionIndex;
      activeOrientation = currentOrientation;
      activeBreakId = currentBreakId;
      foundTarget = true;
    }
    if (b.type === 'section_break') {
      totalSections += 1;
      currentSectionIndex += 1;
      currentOrientation = b.nextOrientation || 'portrait';
      currentBreakId = b.id;
      // If the user selected the section_break block itself, treat the section AFTER it as the target section
      if (b.id === selectedBlockId) {
        activeSectionIndex = currentSectionIndex;
        activeOrientation = currentOrientation;
        activeBreakId = currentBreakId;
        foundTarget = true;
      }
    }
  }

  return {
    sectionIndex: activeSectionIndex,
    totalSections,
    orientation: activeOrientation,
    sectionBreakBlockId: activeBreakId,
  };
}

export interface OutlineItem {
  blockId: string;
  level: 1 | 2 | 3 | 4;
  text: string;
}

export function extractOutline(blocks: DocBlock[]): OutlineItem[] {
  const items: OutlineItem[] = [];
  for (const b of blocks) {
    if (b.type === 'paragraph' && b.style.startsWith('Heading ')) {
      const lvl = Number(b.style.replace('Heading ', '')) as 1 | 2 | 3 | 4;
      const text = getBlockPlainText(b).trim() || '(未命名標題 / Untitled Heading)';
      items.push({
        blockId: b.id,
        level: lvl >= 1 && lvl <= 4 ? lvl : 1,
        text,
      });
    }
  }
  return items;
}

export function areRunsSameFormat(a: TextRun, b: TextRun): boolean {
  return (
    a.fontFamily === b.fontFamily &&
    a.fontSizePt === b.fontSizePt &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.strike === b.strike &&
    a.superscript === b.superscript &&
    a.subscript === b.subscript &&
    a.color.toUpperCase() === b.color.toUpperCase() &&
    (a.highlight || null) === (b.highlight || null) &&
    (a.link || null) === (b.link || null)
  );
}

export function normalizeRuns(
  runs: TextRun[],
  fallbackStyle: ParagraphStyleName = 'Normal',
  fallbackFont: SafeFontName = 'Microsoft JhengHei'
): TextRun[] {
  if (!runs || runs.length === 0) {
    return [createDefaultRun('', fallbackStyle, fallbackFont)];
  }
  const nonEmpty = runs.filter((r) => r.text.length > 0);
  if (nonEmpty.length === 0) {
    return [{ ...runs[0], text: '' }];
  }
  const merged: TextRun[] = [];
  for (const r of nonEmpty) {
    const prev = merged[merged.length - 1];
    if (prev && areRunsSameFormat(prev, r)) {
      prev.text += r.text;
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

export function sliceTextRuns(
  runs: TextRun[],
  startChar: number,
  endChar: number,
  fallbackStyle: ParagraphStyleName = 'Normal'
): TextRun[] {
  if (!runs || runs.length === 0) {
    return [createDefaultRun('', fallbackStyle)];
  }
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const runStart = pos;
    const runEnd = pos + r.text.length;
    pos = runEnd;
    if (runEnd <= startChar || runStart >= endChar) continue;
    const s = Math.max(0, startChar - runStart);
    const e = Math.min(r.text.length, endChar - runStart);
    if (e > s) {
      out.push({
        ...r,
        text: r.text.slice(s, e),
      });
    }
  }
  if (out.length === 0) {
    return [{ ...runs[0], text: '' }];
  }
  return out;
}

export function replaceTextRunsSlice(
  runs: TextRun[],
  startChar: number,
  endChar: number,
  replacementSlice: TextRun[],
  fallbackStyle: ParagraphStyleName = 'Normal'
): TextRun[] {
  const safeRuns = runs && runs.length > 0 ? runs : [createDefaultRun('', fallbackStyle)];
  const totalLen = safeRuns.reduce((acc, r) => acc + r.text.length, 0);
  const before = startChar > 0 ? sliceTextRuns(safeRuns, 0, startChar, fallbackStyle).filter((r) => r.text.length > 0) : [];
  const after = endChar < totalLen ? sliceTextRuns(safeRuns, endChar, totalLen, fallbackStyle).filter((r) => r.text.length > 0) : [];
  const middle = (replacementSlice || []).filter((r) => r.text.length > 0);
  return normalizeRuns([...before, ...middle, ...after], fallbackStyle, safeRuns[0]?.fontFamily);
}

const CJK_SCRIPT_CHAR_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;

export function isCjkChar(ch: string): boolean {
  return CJK_SCRIPT_CHAR_RE.test(ch);
}

/**
 * Splits a single TextRun into contiguous CJK vs Latin/ASCII segments, applying
 * the target font to the requested script ('cjk', 'latin', or 'both').
 */
export function splitRunByScriptFont(
  run: TextRun,
  script: 'cjk' | 'latin' | 'both',
  targetFont: SafeFontName
): TextRun[] {
  if (script === 'both') {
    return [{ ...run, fontFamily: targetFont }];
  }
  const txt = run.text || '';
  if (txt.length === 0) {
    return [{ ...run, fontFamily: targetFont }];
  }

  const segments: { text: string; isCjk: boolean }[] = [];
  let curText = '';
  let curIsCjk: boolean | null = null;

  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    // Treat neutral whitespace as inheriting the preceding character's script (or next if at start)
    let charCjk: boolean;
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      charCjk = curIsCjk !== null ? curIsCjk : isCjkChar(txt.slice(i + 1)[0] || '');
    } else {
      charCjk = isCjkChar(ch);
    }

    if (curIsCjk === null || charCjk === curIsCjk) {
      curText += ch;
      curIsCjk = charCjk;
    } else {
      segments.push({ text: curText, isCjk: curIsCjk });
      curText = ch;
      curIsCjk = charCjk;
    }
  }
  if (curText.length > 0 && curIsCjk !== null) {
    segments.push({ text: curText, isCjk: curIsCjk });
  }

  return segments.map((seg) => {
    const shouldUpdate =
      (script === 'cjk' && seg.isCjk) || (script === 'latin' && !seg.isCjk);
    return {
      ...run,
      text: seg.text,
      fontFamily: shouldUpdate ? targetFont : run.fontFamily,
    };
  });
}

/**
 * Applies both a CJK font and a Latin/ASCII font to all characters in a TextRun[],
 * optionally updating fontSizePt at the same time.
 */
export function applyDualScriptFontsToRuns(
  runs: TextRun[],
  cjkFont: SafeFontName,
  latinFont: SafeFontName,
  fallbackStyle: ParagraphStyleName = 'Normal',
  nextFontSizePt?: number
): TextRun[] {
  const safeRuns = runs && runs.length > 0 ? runs : [createDefaultRun('', fallbackStyle, cjkFont)];
  const afterCjk: TextRun[] = [];
  for (const r of safeRuns) {
    const baseRun = nextFontSizePt !== undefined ? { ...r, fontSizePt: nextFontSizePt } : r;
    if (cjkFont === latinFont) {
      afterCjk.push({ ...baseRun, fontFamily: cjkFont });
    } else {
      const cjkSplit = splitRunByScriptFont(baseRun, 'cjk', cjkFont);
      for (const sr of cjkSplit) {
        afterCjk.push(...splitRunByScriptFont(sr, 'latin', latinFont));
      }
    }
  }
  return normalizeRuns(afterCjk, fallbackStyle, cjkFont);
}

/**
 * Applies a script-specific font ('cjk' | 'latin' | 'both') to the selected character range
 * [startOffset, endOffset] (or to the entire paragraph if startOffset === endOffset).
 */
export function applyScriptFontToRange(
  runs: TextRun[],
  startOffset: number,
  endOffset: number,
  script: 'cjk' | 'latin' | 'both',
  targetFont: SafeFontName,
  fallbackStyle: ParagraphStyleName = 'Normal'
): TextRun[] {
  const safeRuns = runs && runs.length > 0 ? runs : [createDefaultRun('', fallbackStyle, targetFont)];
  const totalLen = safeRuns.reduce((acc, r) => acc + r.text.length, 0);
  const s = Math.max(0, Math.min(startOffset, endOffset));
  const e = Math.min(totalLen, Math.max(startOffset, endOffset));

  // If no partial range is highlighted (or whole paragraph is selected), apply to entire paragraph
  if (s === e || (s === 0 && e === totalLen)) {
    const out: TextRun[] = [];
    for (const r of safeRuns) {
      out.push(...splitRunByScriptFont(r, script, targetFont));
    }
    return normalizeRuns(out, fallbackStyle, targetFont);
  }

  const before = s > 0 ? sliceTextRuns(safeRuns, 0, s, fallbackStyle).filter((r) => r.text.length > 0) : [];
  const selectedSlice = sliceTextRuns(safeRuns, s, e, fallbackStyle).filter((r) => r.text.length > 0);
  const after = e < totalLen ? sliceTextRuns(safeRuns, e, totalLen, fallbackStyle).filter((r) => r.text.length > 0) : [];

  const updatedMiddle: TextRun[] = [];
  for (const r of selectedSlice) {
    updatedMiddle.push(...splitRunByScriptFont(r, script, targetFont));
  }

  return normalizeRuns([...before, ...updatedMiddle, ...after], fallbackStyle, safeRuns[0]?.fontFamily || targetFont);
}

/**
 * Detects the active CJK font and Latin/ASCII font in the given runs / selection range.
 */
export function detectActiveScriptFonts(
  runs: TextRun[],
  startOffset = 0,
  endOffset = 0,
  defaultCjk: SafeFontName = 'Microsoft JhengHei',
  defaultLatin: SafeFontName = 'Calibri'
): { cjkFont: SafeFontName; latinFont: SafeFontName } {
  if (!runs || runs.length === 0) {
    return { cjkFont: defaultCjk, latinFont: defaultLatin };
  }
  const totalLen = runs.reduce((acc, r) => acc + r.text.length, 0);
  const s = Math.max(0, Math.min(startOffset, endOffset));
  const e = Math.min(totalLen, Math.max(startOffset, endOffset));
  const targetRuns =
    e > s ? sliceTextRuns(runs, s, e) : runs;

  let foundCjk: SafeFontName | null = null;
  let foundLatin: SafeFontName | null = null;

  for (const r of targetRuns) {
    for (let i = 0; i < r.text.length; i++) {
      const ch = r.text[i];
      if (ch === ' ' || ch === '\t' || ch === '\n') continue;
      if (isCjkChar(ch)) {
        if (!foundCjk) foundCjk = r.fontFamily;
      } else {
        if (!foundLatin) foundLatin = r.fontFamily;
      }
      if (foundCjk && foundLatin) break;
    }
    if (foundCjk && foundLatin) break;
  }

  const fallbackFont = targetRuns[0]?.fontFamily || runs[0]?.fontFamily;
  return {
    cjkFont: foundCjk || fallbackFont || defaultCjk,
    latinFont: foundLatin || fallbackFont || defaultLatin,
  };
}

export function getRunAtOffset(
  runs: TextRun[],
  offset: number,
  fallbackStyle: ParagraphStyleName = 'Normal'
): TextRun {
  if (!runs || runs.length === 0) {
    return createDefaultRun('', fallbackStyle);
  }
  let pos = 0;
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    const nextPos = pos + r.text.length;
    if (offset <= nextPos || i === runs.length - 1) {
      return r;
    }
    pos = nextPos;
  }
  return runs[0];
}

export function isRangeAllMatching(
  runs: TextRun[],
  startOffset: number,
  endOffset: number,
  predicate: (r: TextRun) => boolean
): boolean {
  if (!runs || runs.length === 0) return false;
  if (endOffset <= startOffset) {
    return runs.every(predicate);
  }
  let pos = 0;
  let matchedAny = false;
  for (const r of runs) {
    const runStart = pos;
    const runEnd = pos + r.text.length;
    pos = runEnd;
    if (runEnd <= startOffset || runStart >= endOffset) continue;
    matchedAny = true;
    if (!predicate(r)) return false;
  }
  return matchedAny;
}

export function applyRunFormattingToRange(
  runs: TextRun[],
  startOffset: number,
  endOffset: number,
  updater: (r: TextRun) => TextRun,
  fallbackStyle: ParagraphStyleName = 'Normal'
): TextRun[] {
  const safeRuns = runs && runs.length > 0 ? runs : [createDefaultRun('', fallbackStyle)];
  if (endOffset <= startOffset) {
    return normalizeRuns(safeRuns.map((r) => updater({ ...r })), fallbackStyle);
  }

  const nextRuns: TextRun[] = [];
  let pos = 0;
  for (const r of safeRuns) {
    const runStart = pos;
    const runEnd = pos + r.text.length;
    pos = runEnd;

    if (runEnd <= startOffset || runStart >= endOffset) {
      nextRuns.push({ ...r });
      continue;
    }

    const overlapStart = Math.max(runStart, startOffset);
    const overlapEnd = Math.min(runEnd, endOffset);

    if (overlapStart > runStart) {
      nextRuns.push({
        ...r,
        text: r.text.slice(0, overlapStart - runStart),
      });
    }

    const middleSlice = r.text.slice(overlapStart - runStart, overlapEnd - runStart);
    if (middleSlice.length > 0) {
      nextRuns.push(
        updater({
          ...r,
          text: middleSlice,
        })
      );
    }

    if (overlapEnd < runEnd) {
      nextRuns.push({
        ...r,
        text: r.text.slice(overlapEnd - runStart),
      });
    }
  }

  return normalizeRuns(nextRuns, fallbackStyle, safeRuns[0]?.fontFamily);
}

export function insertTextIntoRuns(
  runs: TextRun[],
  startOffset: number,
  endOffset: number,
  insertedText: string,
  fallbackStyle: ParagraphStyleName = 'Normal'
): { runs: TextRun[]; newOffset: number } {
  const safeRuns = runs && runs.length > 0 ? runs : [createDefaultRun('', fallbackStyle)];
  const s = Math.max(0, Math.min(startOffset, endOffset));
  const e = Math.max(s, endOffset);
  const activeTemplate = getRunAtOffset(safeRuns, s, fallbackStyle);

  const nextRuns: TextRun[] = [];
  let pos = 0;
  let inserted = false;

  for (const r of safeRuns) {
    const runStart = pos;
    const runEnd = pos + r.text.length;
    pos = runEnd;

    if (runEnd < s) {
      nextRuns.push({ ...r });
      continue;
    }

    if (!inserted && s >= runStart && s <= runEnd) {
      const beforeText = r.text.slice(0, s - runStart);
      if (beforeText.length > 0) {
        nextRuns.push({ ...r, text: beforeText });
      }
      if (insertedText.length > 0) {
        nextRuns.push({ ...activeTemplate, text: insertedText });
      }
      inserted = true;
    }

    if (runEnd > e) {
      const afterStart = Math.max(0, e - runStart);
      const afterText = r.text.slice(afterStart);
      if (afterText.length > 0) {
        nextRuns.push({ ...r, text: afterText });
      }
    }
  }

  if (!inserted && insertedText.length > 0) {
    nextRuns.push({ ...activeTemplate, text: insertedText });
  }

  return {
    runs: normalizeRuns(nextRuns, fallbackStyle, activeTemplate.fontFamily),
    newOffset: s + insertedText.length,
  };
}

export function splitRunsAtOffset(
  runs: TextRun[],
  offset: number,
  fallbackStyle: ParagraphStyleName = 'Normal'
): [TextRun[], TextRun[]] {
  const safeRuns = runs && runs.length > 0 ? runs : [createDefaultRun('', fallbackStyle)];
  const leftRuns: TextRun[] = [];
  const rightRuns: TextRun[] = [];
  let pos = 0;

  for (const r of safeRuns) {
    const runStart = pos;
    const runEnd = pos + r.text.length;
    pos = runEnd;

    if (runEnd <= offset) {
      leftRuns.push({ ...r });
    } else if (runStart >= offset) {
      rightRuns.push({ ...r });
    } else {
      const cut = offset - runStart;
      leftRuns.push({ ...r, text: r.text.slice(0, cut) });
      rightRuns.push({ ...r, text: r.text.slice(cut) });
    }
  }

  const baseFont = safeRuns[0]?.fontFamily || 'Microsoft JhengHei';
  const normLeft =
    leftRuns.length > 0
      ? normalizeRuns(leftRuns, fallbackStyle, baseFont)
      : [{ ...(safeRuns[0] || createDefaultRun('', fallbackStyle, baseFont)), text: '' }];
  const normRight =
    rightRuns.length > 0
      ? normalizeRuns(rightRuns, fallbackStyle, baseFont)
      : [{ ...(safeRuns[safeRuns.length - 1] || createDefaultRun('', fallbackStyle, baseFont)), text: '' }];

  return [normLeft, normRight];
}

export function splitParagraphAtOffset(
  block: ParagraphBlock,
  offset: number,
  pageSetup?: PageSetup
): [ParagraphBlock, ParagraphBlock] {
  const totalLen = getBlockPlainText(block).length;
  const clampedOffset = Math.max(0, Math.min(offset, totalLen));
  const [leftRuns, rightRuns] = splitRunsAtOffset(block.runs, clampedOffset, block.style);

  const firstPara: ParagraphBlock = {
    ...block,
    runs: leftRuns,
  };

  // In MS Word, pressing Enter at the end of a Title/Subtitle/Heading creates a Normal paragraph
  const isAtEndOfHeading = clampedOffset >= totalLen && block.style !== 'Normal';
  const secondStyle: ParagraphStyleName = isAtEndOfHeading ? 'Normal' : block.style;
  const baseFont = block.runs[block.runs.length - 1]?.fontFamily || 'Microsoft JhengHei';

  const secondPara: ParagraphBlock = isAtEndOfHeading
    ? createParagraphBlock('', 'Normal', baseFont, pageSetup)
    : {
        ...block,
        id: makeId('p'),
        style: secondStyle,
        checked: false,
        runs: rightRuns,
      };

  return [firstPara, secondPara];
}

export function mergeParagraphBlocks(
  prevBlock: ParagraphBlock,
  currBlock: ParagraphBlock
): { merged: ParagraphBlock; cursorOffset: number } {
  const prevText = getBlockPlainText(prevBlock);
  const cursorOffset = prevText.length;
  const combinedRuns = [...prevBlock.runs, ...currBlock.runs];
  const merged: ParagraphBlock = {
    ...prevBlock,
    runs: normalizeRuns(
      combinedRuns,
      prevBlock.style,
      prevBlock.runs[0]?.fontFamily || 'Microsoft JhengHei'
    ),
  };
  return { merged, cursorOffset };
}

export function createBrowserFallbackWelcomeDoc(lang: 'zh' | 'en' = 'zh'): DocumentModel {
  if (lang === 'en') {
    return {
      id: makeId('doc'),
      title: 'Quick_Start_Manual_en.docx',
      pageSetup: createDefaultPageSetup(),
      notices: [],
      wasNormalizedOnImport: false,
      blocks: [
        createParagraphBlock('GoDOCXEDIT Quick Start & Feature Manual', 'Title'),
        createParagraphBlock(
          'Complete First-Time User Guide — 100% Offline Single-Executable Word Processor Built on the Strict Intersection of Microsoft Word and Google Docs',
          'Subtitle'
        ),
        {
          id: makeId('toc'),
          type: 'toc',
          title: 'Table of Contents (Click Any Entry to Jump)',
        },
        createParagraphBlock('1. Why Choose GoDOCXEDIT? Six Signature Selling Points', 'Heading 1'),
        createParagraphBlock(
          'GoDOCXEDIT strictly enforces the 100% mutual intersection of Microsoft Word and Google Docs, pairing 15 cross-platform Safe Fonts with separate CJK and English font selectors.',
          'Normal'
        ),
        createCalloutBlock('info'),
        createParagraphBlock('2. Compatibility Notice on Custom MS-Word Resume Tables', 'Heading 1'),
        createParagraphBlock(
          'Due to proprietary MS-Word custom table formats, complex traditional Chinese resume grids built with staggered split cells may not render identically; Non-Overwrite Protection pauses auto-save to keep original files safe.',
          'Normal'
        ),
        createCalloutBlock('code'),
      ],
    };
  }
  return {
    id: makeId('doc'),
    title: 'Quick_Start_Manual_zh-TW.docx',
    pageSetup: createDefaultPageSetup(),
    notices: [],
    wasNormalizedOnImport: false,
    blocks: [
      createParagraphBlock('GoDOCXEDIT 快速入門與特色實戰手冊', 'Title'),
      createParagraphBlock(
        '專為初次使用者打造的全景操作指南 — 100% 離線單一執行檔、Microsoft Word 與 Google Docs 雙平台交集零跑版文書工作站',
        'Subtitle'
      ),
      {
        id: makeId('toc'),
        type: 'toc',
        title: '手冊章節導覽目錄（點擊條目可快速跳轉）',
      },
      createParagraphBlock('1. 為什麼選擇 GoDOCXEDIT？六大核心特色賣點', 'Heading 1'),
      createParagraphBlock(
        '在日常商務協作中，一份 .docx 合約或企劃書常在桌面版 Microsoft Word 與雲端 Google Docs 之間來回編修。GoDOCXEDIT 嚴格取兩大平台的 100% 雙平台交集，從根源消除跨平台跑版與字型跳號。',
        'Normal'
      ),
      createCalloutBlock('info'),
      createParagraphBlock('2. 15 款雙平台交集安全字型白名單', 'Heading 1'),
      createTableBlock(3, 3),
      createParagraphBlock('3. 進階商務排版與相容性邊界提醒', 'Heading 1'),
      {
        ...createParagraphBlock(
          '支援「模擬紙張整頁模式 (Paged A4 / Letter)」與「無分頁寬幅連續模式 (Pageless Mode)」一鍵切換。',
          'Normal'
        ),
        listType: 'checklist',
        checked: true,
      },
      {
        ...createParagraphBlock(
          '受限於 MS-Word 擁有較多自訂格式，如傳統中文履歷表常見的複雜錯位表格可能無法完全正常開啟；內建「非覆寫安全保護」會暫停自動存檔以保護原檔。',
          'Normal'
        ),
        listType: 'checklist',
        checked: true,
      },
      createCalloutBlock('code'),
    ],
  };
}
