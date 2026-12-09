import React, { useRef, useState } from 'react';
import { DocBlock, Lang, ParagraphBlock, TableBlock } from '../types';

export const RULER_MM_TO_PX = 3.7795;
const PT_TO_PX = 96 / 72;
const MM_TO_PT = 72 / 25.4;
const PT_TO_CM = 2.54 / 72;
const CM_TO_PT = 72 / 2.54;
const MIN_PRINTABLE_MM = 40;
const MIN_MARGIN_MM = 5;
const MIN_INDENT_GAP_PT = 24;
const MIN_TABLE_COL_PT = 24;
const SNAP_CM = 0.25;

export interface RulerDragGuide {
  xShellPx: number;
  label: string;
}

export interface DocumentRulerProps {
  lang: Lang;
  paperWidthPx: number;
  paperWidthMm: number;
  marginsMm: { top: number; bottom: number; left: number; right: number };
  scale: number;
  paperLeftOffsetPx: number;
  selectedBlock: DocBlock | null;
  isDocumentAllSelected: boolean;
  firstParagraphBlock: ParagraphBlock | null;
  onUpdateMargins: (nextLeftMm: number, nextRightMm: number, recordUndo: boolean) => void;
  onUpdateParagraphIndent: (
    nextLeftPt: number,
    nextFirstLinePt: number,
    nextRightPt: number,
    recordUndo: boolean
  ) => void;
  onUpdateTableColWidths: (blockId: string, nextColWidths: number[], recordUndo: boolean) => void;
  onDragGuideChange: (guide: RulerDragGuide | null) => void;
}

type DragKind =
  | 'left-margin'
  | 'right-margin'
  | 'first-line'
  | 'left-indent'
  | 'right-indent'
  | 'table-col';

interface ActiveDragState {
  kind: DragKind;
  pointerId: number;
  startClientX: number;
  hasRecordedUndo: boolean;
  origLeftMm: number;
  origRightMm: number;
  origLeftPt: number;
  origFirstLinePt: number;
  origRightPt: number;
  tableBlockId?: string;
  tableColIndex?: number;
  origTableColsPt?: number[];
}

function snapValue(val: number, step: number, freeDrag: boolean, precision = 1): number {
  if (freeDrag) {
    const f = Math.pow(10, precision);
    return Math.round(val * f) / f;
  }
  return Math.round(val / step) * step;
}

function fmtCm(cm: number): string {
  return `${Math.max(0, cm).toFixed(2)} cm`;
}

function getEffectiveTableColWidthsPt(table: TableBlock, printableWidthPt: number): number[] {
  const safePrintable = Math.max(MIN_TABLE_COL_PT * 2, printableWidthPt);
  if (table.colWidths && table.colWidths.length > 0) {
    const cleaned = table.colWidths.map((w) => Math.max(10, Number(w) || 48));
    const sum = cleaned.reduce((a, b) => a + b, 0) || 1;
    return cleaned.map((w) => (w / sum) * safePrintable);
  }
  const firstRow = table.rows[0] || [];
  const colCount = Math.max(
    1,
    firstRow.reduce((acc, cell) => acc + Math.max(1, cell.colSpan || 1), 0)
  );
  const each = safePrintable / colCount;
  return Array.from({ length: colCount }, () => each);
}

export const DocumentRuler: React.FC<DocumentRulerProps> = ({
  lang,
  paperWidthPx,
  paperWidthMm,
  marginsMm,
  scale,
  paperLeftOffsetPx,
  selectedBlock,
  isDocumentAllSelected,
  firstParagraphBlock,
  onUpdateMargins,
  onUpdateParagraphIndent,
  onUpdateTableColWidths,
  onDragGuideChange,
}) => {
  const dragRef = useRef<ActiveDragState | null>(null);
  const [activeKind, setActiveKind] = useState<DragKind | null>(null);
  const [activeColIdx, setActiveColIdx] = useState<number | null>(null);

  const safeScale = Math.max(0.25, scale);
  const scaledPaperWidthPx = paperWidthPx * safeScale;
  const pxPerMm = RULER_MM_TO_PX * safeScale;
  const pxPerCm = 10 * pxPerMm;
  const pxPerPt = PT_TO_PX * safeScale;

  const leftMarginPx = marginsMm.left * pxPerMm;
  const rightMarginPx = marginsMm.right * pxPerMm;
  const printableStartPx = leftMarginPx;
  const printableEndPx = Math.max(printableStartPx + 40, scaledPaperWidthPx - rightMarginPx);
  const printableWidthMm = Math.max(MIN_PRINTABLE_MM, paperWidthMm - marginsMm.left - marginsMm.right);
  const printableWidthPt = printableWidthMm * MM_TO_PT;

  // Determine active context: Table column markers OR Paragraph indents
  const activeTable: TableBlock | null =
    !isDocumentAllSelected && selectedBlock?.type === 'table' ? selectedBlock : null;

  const activePara: ParagraphBlock | null = isDocumentAllSelected
    ? firstParagraphBlock
    : selectedBlock?.type === 'paragraph'
    ? selectedBlock
    : null;

  const showParaHandles = Boolean(activePara) && !activeTable;
  const paraLeftPt = Math.max(0, activePara?.leftIndentPt || 0);
  const paraRightPt = Math.max(0, activePara?.rightIndentPt || 0);
  const rawFirstLinePt = activePara?.firstLineIndentPt || 0;
  const paraFirstLinePt = Math.max(-paraLeftPt, rawFirstLinePt);
  const firstLineAbsPt = Math.max(0, paraLeftPt + paraFirstLinePt);

  const firstLineX = Math.min(
    printableEndPx - 4,
    Math.max(printableStartPx, printableStartPx + firstLineAbsPt * pxPerPt)
  );
  const leftIndentX = Math.min(
    printableEndPx - 4,
    Math.max(printableStartPx, printableStartPx + paraLeftPt * pxPerPt)
  );
  const rightIndentX = Math.max(
    printableStartPx + 4,
    Math.min(printableEndPx, printableEndPx - paraRightPt * pxPerPt)
  );

  const tableColsPt = activeTable
    ? getEffectiveTableColWidthsPt(activeTable, printableWidthPt)
    : [];

  const tableDividers: { colIdx: number; xPx: number }[] = [];
  if (activeTable && tableColsPt.length > 1) {
    let accPt = 0;
    for (let i = 0; i < tableColsPt.length - 1; i++) {
      accPt += tableColsPt[i];
      tableDividers.push({
        colIdx: i,
        xPx: printableStartPx + accPt * pxPerPt,
      });
    }
  }

  // Generate cm scale ticks relative to 0 at printableStartPx
  const maxRightCm = Math.ceil((paperWidthMm - marginsMm.left) / 10);
  const maxLeftCm = Math.ceil(marginsMm.left / 10);
  const showHalfTicks = safeScale >= 0.55;
  const showQuarterTicks = safeScale >= 1.05;
  const labelStepCm = safeScale < 0.55 ? 2 : 1;

  const startDrag = (
    e: React.PointerEvent<HTMLElement>,
    kind: DragKind,
    tableColIndex?: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors in headless environments
    }

    const origCols = activeTable ? getEffectiveTableColWidthsPt(activeTable, printableWidthPt) : undefined;

    dragRef.current = {
      kind,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      hasRecordedUndo: false,
      origLeftMm: marginsMm.left,
      origRightMm: marginsMm.right,
      origLeftPt: paraLeftPt,
      origFirstLinePt: paraFirstLinePt,
      origRightPt: paraRightPt,
      tableBlockId: activeTable?.id,
      tableColIndex,
      origTableColsPt: origCols,
    };
    setActiveKind(kind);
    setActiveColIdx(tableColIndex ?? null);

    // Show initial guide immediately on pointer down
    let initTrackX = printableStartPx;
    let initLabel = '';
    if (kind === 'left-margin') {
      initTrackX = leftMarginPx;
      initLabel =
        lang === 'zh'
          ? `左邊界 ${fmtCm(marginsMm.left / 10)}`
          : `Left Margin ${fmtCm(marginsMm.left / 10)}`;
    } else if (kind === 'right-margin') {
      initTrackX = printableEndPx;
      initLabel =
        lang === 'zh'
          ? `右邊界 ${fmtCm(marginsMm.right / 10)}`
          : `Right Margin ${fmtCm(marginsMm.right / 10)}`;
    } else if (kind === 'first-line') {
      initTrackX = firstLineX;
      initLabel =
        paraFirstLinePt < -0.2
          ? lang === 'zh'
            ? `凸排 ${fmtCm(Math.abs(paraFirstLinePt) * PT_TO_CM)} (${Math.abs(paraFirstLinePt).toFixed(1)} pt)`
            : `Hanging ${fmtCm(Math.abs(paraFirstLinePt) * PT_TO_CM)} (${Math.abs(paraFirstLinePt).toFixed(1)} pt)`
          : lang === 'zh'
          ? `首行縮排 ${fmtCm(paraFirstLinePt * PT_TO_CM)} (${paraFirstLinePt.toFixed(1)} pt)`
          : `First Line ${fmtCm(paraFirstLinePt * PT_TO_CM)} (${paraFirstLinePt.toFixed(1)} pt)`;
    } else if (kind === 'left-indent') {
      initTrackX = leftIndentX;
      initLabel =
        lang === 'zh'
          ? `左縮排 ${fmtCm(paraLeftPt * PT_TO_CM)} (${paraLeftPt.toFixed(1)} pt)`
          : `Left Indent ${fmtCm(paraLeftPt * PT_TO_CM)} (${paraLeftPt.toFixed(1)} pt)`;
    } else if (kind === 'right-indent') {
      initTrackX = rightIndentX;
      initLabel =
        lang === 'zh'
          ? `右縮排 ${fmtCm(paraRightPt * PT_TO_CM)} (${paraRightPt.toFixed(1)} pt)`
          : `Right Indent ${fmtCm(paraRightPt * PT_TO_CM)} (${paraRightPt.toFixed(1)} pt)`;
    } else if (kind === 'table-col' && tableColIndex !== undefined && origCols) {
      const div = tableDividers.find((d) => d.colIdx === tableColIndex);
      initTrackX = div ? div.xPx : printableStartPx;
      const wL = origCols[tableColIndex] * PT_TO_CM;
      const wR = origCols[tableColIndex + 1] * PT_TO_CM;
      initLabel =
        lang === 'zh'
          ? `第 ${tableColIndex + 1} / ${tableColIndex + 2} 欄：${fmtCm(wL)} / ${fmtCm(wR)}`
          : `Col ${tableColIndex + 1} / ${tableColIndex + 2}: ${fmtCm(wL)} / ${fmtCm(wR)}`;
    }
    onDragGuideChange({
      xShellPx: paperLeftOffsetPx + initTrackX,
      label: initLabel,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragRef.current;
    if (!st || e.pointerId !== st.pointerId) return;
    e.preventDefault();

    const deltaScreenPx = e.clientX - st.startClientX;
    const freeDrag = e.altKey;
    const snapMm = SNAP_CM * 10; // 2.5 mm
    const snapPt = SNAP_CM * CM_TO_PT; // ~7.0866 pt

    if (st.kind === 'left-margin') {
      const deltaMm = deltaScreenPx / pxPerMm;
      const maxLeftMm = Math.max(MIN_MARGIN_MM, paperWidthMm - st.origRightMm - MIN_PRINTABLE_MM);
      const rawNext = st.origLeftMm + deltaMm;
      const snapped = snapValue(rawNext, snapMm, freeDrag, 1);
      const nextLeftMm = Number(Math.max(MIN_MARGIN_MM, Math.min(maxLeftMm, snapped)).toFixed(1));
      const changed = Math.abs(nextLeftMm - marginsMm.left) > 0.05;
      if (changed) {
        const recordUndo = !st.hasRecordedUndo;
        if (recordUndo) st.hasRecordedUndo = true;
        onUpdateMargins(nextLeftMm, st.origRightMm, recordUndo);
      }
      onDragGuideChange({
        xShellPx: paperLeftOffsetPx + nextLeftMm * pxPerMm,
        label:
          lang === 'zh'
            ? `左邊界 ${fmtCm(nextLeftMm / 10)}${freeDrag ? ' (微調)' : ''}`
            : `Left Margin ${fmtCm(nextLeftMm / 10)}${freeDrag ? ' (Free)' : ''}`,
      });
      return;
    }

    if (st.kind === 'right-margin') {
      const deltaMm = -deltaScreenPx / pxPerMm;
      const maxRightMm = Math.max(MIN_MARGIN_MM, paperWidthMm - st.origLeftMm - MIN_PRINTABLE_MM);
      const rawNext = st.origRightMm + deltaMm;
      const snapped = snapValue(rawNext, snapMm, freeDrag, 1);
      const nextRightMm = Number(Math.max(MIN_MARGIN_MM, Math.min(maxRightMm, snapped)).toFixed(1));
      const changed = Math.abs(nextRightMm - marginsMm.right) > 0.05;
      if (changed) {
        const recordUndo = !st.hasRecordedUndo;
        if (recordUndo) st.hasRecordedUndo = true;
        onUpdateMargins(st.origLeftMm, nextRightMm, recordUndo);
      }
      onDragGuideChange({
        xShellPx: paperLeftOffsetPx + (scaledPaperWidthPx - nextRightMm * pxPerMm),
        label:
          lang === 'zh'
            ? `右邊界 ${fmtCm(nextRightMm / 10)}${freeDrag ? ' (微調)' : ''}`
            : `Right Margin ${fmtCm(nextRightMm / 10)}${freeDrag ? ' (Free)' : ''}`,
      });
      return;
    }

    if (st.kind === 'first-line') {
      const deltaPt = deltaScreenPx / pxPerPt;
      const origAbsPt = Math.max(0, st.origLeftPt + st.origFirstLinePt);
      const maxAbsPt = Math.max(0, printableWidthPt - st.origRightPt - MIN_INDENT_GAP_PT);
      const snappedAbs = snapValue(origAbsPt + deltaPt, snapPt, freeDrag, 1);
      const nextAbsPt = Number(Math.max(0, Math.min(maxAbsPt, snappedAbs)).toFixed(1));
      let nextFirstLinePt = Number((nextAbsPt - st.origLeftPt).toFixed(1));
      if (Math.abs(nextFirstLinePt) < 0.4) nextFirstLinePt = 0;

      const changed = Math.abs(nextFirstLinePt - paraFirstLinePt) > 0.05;
      if (changed) {
        const recordUndo = !st.hasRecordedUndo;
        if (recordUndo) st.hasRecordedUndo = true;
        onUpdateParagraphIndent(st.origLeftPt, nextFirstLinePt, st.origRightPt, recordUndo);
      }
      const isHanging = nextFirstLinePt < -0.2;
      const absVal = Math.abs(nextFirstLinePt);
      onDragGuideChange({
        xShellPx: paperLeftOffsetPx + printableStartPx + nextAbsPt * pxPerPt,
        label: isHanging
          ? lang === 'zh'
            ? `凸排 ${fmtCm(absVal * PT_TO_CM)} (${absVal.toFixed(1)} pt)`
            : `Hanging ${fmtCm(absVal * PT_TO_CM)} (${absVal.toFixed(1)} pt)`
          : lang === 'zh'
          ? `首行縮排 ${fmtCm(absVal * PT_TO_CM)} (${absVal.toFixed(1)} pt)`
          : `First Line ${fmtCm(absVal * PT_TO_CM)} (${absVal.toFixed(1)} pt)`,
      });
      return;
    }

    if (st.kind === 'left-indent') {
      const deltaPt = deltaScreenPx / pxPerPt;
      const minLeftPt = st.origFirstLinePt < 0 ? Math.abs(st.origFirstLinePt) : 0;
      const extraFirst = st.origFirstLinePt > 0 ? st.origFirstLinePt : 0;
      const maxLeftPt = Math.max(
        minLeftPt,
        printableWidthPt - st.origRightPt - extraFirst - MIN_INDENT_GAP_PT
      );
      const snappedLeft = snapValue(st.origLeftPt + deltaPt, snapPt, freeDrag, 1);
      const nextLeftPt = Number(Math.max(minLeftPt, Math.min(maxLeftPt, snappedLeft)).toFixed(1));
      const nextFirstPt = st.origFirstLinePt;

      const changed = Math.abs(nextLeftPt - paraLeftPt) > 0.05;
      if (changed) {
        const recordUndo = !st.hasRecordedUndo;
        if (recordUndo) st.hasRecordedUndo = true;
        onUpdateParagraphIndent(nextLeftPt, nextFirstPt, st.origRightPt, recordUndo);
      }
      onDragGuideChange({
        xShellPx: paperLeftOffsetPx + printableStartPx + nextLeftPt * pxPerPt,
        label:
          lang === 'zh'
            ? `左縮排 ${fmtCm(nextLeftPt * PT_TO_CM)} (${nextLeftPt.toFixed(1)} pt)`
            : `Left Indent ${fmtCm(nextLeftPt * PT_TO_CM)} (${nextLeftPt.toFixed(1)} pt)`,
      });
      return;
    }

    if (st.kind === 'right-indent') {
      const deltaPt = -deltaScreenPx / pxPerPt;
      const occupiedLeft = Math.max(st.origLeftPt, st.origLeftPt + st.origFirstLinePt);
      const maxRightPt = Math.max(0, printableWidthPt - occupiedLeft - MIN_INDENT_GAP_PT);
      const snappedRight = snapValue(st.origRightPt + deltaPt, snapPt, freeDrag, 1);
      const nextRightPt = Number(Math.max(0, Math.min(maxRightPt, snappedRight)).toFixed(1));

      const changed = Math.abs(nextRightPt - paraRightPt) > 0.05;
      if (changed) {
        const recordUndo = !st.hasRecordedUndo;
        if (recordUndo) st.hasRecordedUndo = true;
        onUpdateParagraphIndent(st.origLeftPt, st.origFirstLinePt, nextRightPt, recordUndo);
      }
      onDragGuideChange({
        xShellPx: paperLeftOffsetPx + printableEndPx - nextRightPt * pxPerPt,
        label:
          lang === 'zh'
            ? `右縮排 ${fmtCm(nextRightPt * PT_TO_CM)} (${nextRightPt.toFixed(1)} pt)`
            : `Right Indent ${fmtCm(nextRightPt * PT_TO_CM)} (${nextRightPt.toFixed(1)} pt)`,
      });
      return;
    }

    if (
      st.kind === 'table-col' &&
      st.tableBlockId &&
      st.tableColIndex !== undefined &&
      st.origTableColsPt
    ) {
      const idx = st.tableColIndex;
      const origL = st.origTableColsPt[idx];
      const origR = st.origTableColsPt[idx + 1];
      if (origL === undefined || origR === undefined) return;
      const pairSum = origL + origR;
      const minW = Math.min(MIN_TABLE_COL_PT, pairSum * 0.35);
      const deltaPt = deltaScreenPx / pxPerPt;
      const snappedL = snapValue(origL + deltaPt, snapPt, freeDrag, 1);
      const nextL = Number(Math.max(minW, Math.min(pairSum - minW, snappedL)).toFixed(1));
      const nextR = Number(Math.max(minW, pairSum - nextL).toFixed(1));

      const nextCols = st.origTableColsPt.map((w, i) =>
        i === idx ? nextL : i === idx + 1 ? nextR : Number(w.toFixed(1))
      );

      const curL = tableColsPt[idx] ?? origL;
      if (Math.abs(nextL - curL) > 0.05) {
        const recordUndo = !st.hasRecordedUndo;
        if (recordUndo) st.hasRecordedUndo = true;
        onUpdateTableColWidths(st.tableBlockId, nextCols, recordUndo);
      }

      let cumPt = 0;
      for (let k = 0; k <= idx; k++) cumPt += nextCols[k];
      onDragGuideChange({
        xShellPx: paperLeftOffsetPx + printableStartPx + cumPt * pxPerPt,
        label:
          lang === 'zh'
            ? `第 ${idx + 1} / ${idx + 2} 欄：${fmtCm(nextL * PT_TO_CM)} / ${fmtCm(nextR * PT_TO_CM)}`
            : `Col ${idx + 1} / ${idx + 2}: ${fmtCm(nextL * PT_TO_CM)} / ${fmtCm(nextR * PT_TO_CM)}`,
      });
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragRef.current;
    if (!st || e.pointerId !== st.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    dragRef.current = null;
    setActiveKind(null);
    setActiveColIdx(null);
    onDragGuideChange(null);
  };

  // Build tick marks
  const tickElements: React.ReactNode[] = [];
  // Rightward ticks from printableStartPx (0 cm -> maxRightCm)
  for (let cm = 1; cm <= maxRightCm; cm++) {
    const xMajor = printableStartPx + cm * pxPerCm;
    if (xMajor < scaledPaperWidthPx - 2) {
      const inMargin = xMajor > printableEndPx + 1;
      tickElements.push(
        <React.Fragment key={`r-${cm}`}>
          {cm % labelStepCm === 0 && (
            <span
              className={`ruler-tick-num ${inMargin ? 'in-margin' : ''}`}
              style={{ left: `${xMajor}px` }}
            >
              {cm}
            </span>
          )}
          <span
            className={`ruler-tick-major ${inMargin ? 'in-margin' : ''}`}
            style={{ left: `${xMajor}px` }}
          />
        </React.Fragment>
      );
    }
    if (showHalfTicks) {
      const xHalf = printableStartPx + (cm - 0.5) * pxPerCm;
      if (xHalf > printableStartPx + 1 && xHalf < scaledPaperWidthPx - 2) {
        tickElements.push(
          <span key={`rh-${cm}`} className="ruler-tick-half" style={{ left: `${xHalf}px` }} />
        );
      }
    }
    if (showQuarterTicks) {
      for (const q of [0.25, 0.75]) {
        const xQ = printableStartPx + (cm - 1 + q) * pxPerCm;
        if (xQ > printableStartPx + 1 && xQ < scaledPaperWidthPx - 2) {
          tickElements.push(
            <span key={`rq-${cm}-${q}`} className="ruler-tick-quarter" style={{ left: `${xQ}px` }} />
          );
        }
      }
    }
  }

  // Leftward ticks into the left margin zone
  for (let cm = 1; cm <= maxLeftCm; cm++) {
    const xMajor = printableStartPx - cm * pxPerCm;
    if (xMajor > 4) {
      tickElements.push(
        <React.Fragment key={`l-${cm}`}>
          {cm % labelStepCm === 0 && (
            <span className="ruler-tick-num in-margin" style={{ left: `${xMajor}px` }}>
              {cm}
            </span>
          )}
          <span className="ruler-tick-major in-margin" style={{ left: `${xMajor}px` }} />
        </React.Fragment>
      );
    }
    if (showHalfTicks) {
      const xHalf = printableStartPx - (cm - 0.5) * pxPerCm;
      if (xHalf > 2 && xHalf < printableStartPx - 1) {
        tickElements.push(
          <span key={`lh-${cm}`} className="ruler-tick-half" style={{ left: `${xHalf}px` }} />
        );
      }
    }
  }

  return (
    <div
      className="ruler-sticky-bar no-print"
      aria-label={lang === 'zh' ? '文件水平尺規 (公分)' : 'Document Horizontal Ruler (cm)'}
    >
      <div
        className="ruler-paper-track"
        style={{
          width: `${scaledPaperWidthPx}px`,
          transform: `translateX(${paperLeftOffsetPx}px)`,
        }}
      >
        {/* Left & Right Margin Gray Zones */}
        <div
          className="ruler-zone-margin left"
          style={{ width: `${leftMarginPx}px` }}
        />
        <div
          className="ruler-zone-printable"
          style={{
            left: `${printableStartPx}px`,
            width: `${Math.max(0, printableEndPx - printableStartPx)}px`,
          }}
        />
        <div
          className="ruler-zone-margin right"
          style={{
            left: `${printableEndPx}px`,
            width: `${Math.max(0, scaledPaperWidthPx - printableEndPx)}px`,
          }}
        />

        {/* Unit Badge at Far Left */}
        <span className="ruler-unit-badge">cm</span>

        {/* Centimeter Scale Ticks & Numbers */}
        <div className="ruler-ticks-layer">{tickElements}</div>

        {/* Left Margin Drag Handle */}
        <div
          role="slider"
          aria-label={lang === 'zh' ? '左頁面邊界' : 'Left Page Margin'}
          aria-valuenow={Number((marginsMm.left / 10).toFixed(2))}
          className={`ruler-margin-handle left ${activeKind === 'left-margin' ? 'is-dragging' : ''}`}
          style={{ left: `${leftMarginPx}px` }}
          title={
            lang === 'zh'
              ? `左邊界：${fmtCm(marginsMm.left / 10)}（拖曳調整；按住 Alt 自由微調）`
              : `Left Margin: ${fmtCm(marginsMm.left / 10)} (Drag to resize; hold Alt for free drag)`
          }
          onPointerDown={(e) => startDrag(e, 'left-margin')}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />

        {/* Right Margin Drag Handle */}
        <div
          role="slider"
          aria-label={lang === 'zh' ? '右頁面邊界' : 'Right Page Margin'}
          aria-valuenow={Number((marginsMm.right / 10).toFixed(2))}
          className={`ruler-margin-handle right ${activeKind === 'right-margin' ? 'is-dragging' : ''}`}
          style={{ left: `${printableEndPx}px` }}
          title={
            lang === 'zh'
              ? `右邊界：${fmtCm(marginsMm.right / 10)}（拖曳調整；按住 Alt 自由微調）`
              : `Right Margin: ${fmtCm(marginsMm.right / 10)} (Drag to resize; hold Alt for free drag)`
          }
          onPointerDown={(e) => startDrag(e, 'right-margin')}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />

        {/* Google Docs Style Dual-Piece Paragraph Indent Handles (Antigravity Highlight Blue) */}
        {showParaHandles && (
          <>
            {/* Top Flat Bar: First-Line / Hanging Indent */}
            <div
              role="slider"
              aria-label={lang === 'zh' ? '首行縮排 / 凸排' : 'First Line / Hanging Indent'}
              aria-valuenow={Number((paraFirstLinePt * PT_TO_CM).toFixed(2))}
              className={`ruler-indent-handle first-line ${
                activeKind === 'first-line' ? 'is-dragging' : ''
              }`}
              style={{ left: `${firstLineX}px` }}
              title={
                lang === 'zh'
                  ? `${
                      paraFirstLinePt < -0.2
                        ? `凸排：${fmtCm(Math.abs(paraFirstLinePt) * PT_TO_CM)}`
                        : `首行縮排：${fmtCm(paraFirstLinePt * PT_TO_CM)}`
                    }（拖曳調整首行位置；往左拖曳即可建立凸排；按住 Alt 自由微調）`
                  : `${
                      paraFirstLinePt < -0.2
                        ? `Hanging Indent: ${fmtCm(Math.abs(paraFirstLinePt) * PT_TO_CM)}`
                        : `First Line Indent: ${fmtCm(paraFirstLinePt * PT_TO_CM)}`
                    } (Drag to adjust; drag left for hanging indent; hold Alt for free drag)`
              }
              onPointerDown={(e) => startDrag(e, 'first-line')}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <svg width="13" height="6" viewBox="0 0 13 6" aria-hidden="true">
                <rect x="0.75" y="0.75" width="11.5" height="4.5" rx="1.2" />
              </svg>
            </div>

            {/* Bottom Blue Triangle: Left Indent (moves both Left & First-Line together) */}
            <div
              role="slider"
              aria-label={lang === 'zh' ? '左縮排' : 'Left Indent'}
              aria-valuenow={Number((paraLeftPt * PT_TO_CM).toFixed(2))}
              className={`ruler-indent-handle left-indent ${
                activeKind === 'left-indent' ? 'is-dragging' : ''
              }`}
              style={{ left: `${leftIndentX}px` }}
              title={
                lang === 'zh'
                  ? `左縮排：${fmtCm(paraLeftPt * PT_TO_CM)}（拖曳整體移動段落左緣；按住 Alt 自由微調）`
                  : `Left Indent: ${fmtCm(paraLeftPt * PT_TO_CM)} (Drag to shift paragraph left indent; hold Alt for free drag)`
              }
              onPointerDown={(e) => startDrag(e, 'left-indent')}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <svg width="13" height="9" viewBox="0 0 13 9" aria-hidden="true">
                <polygon points="1,1 12,1 6.5,8" />
              </svg>
            </div>

            {/* Right Blue Triangle: Right Indent */}
            <div
              role="slider"
              aria-label={lang === 'zh' ? '右縮排' : 'Right Indent'}
              aria-valuenow={Number((paraRightPt * PT_TO_CM).toFixed(2))}
              className={`ruler-indent-handle right-indent ${
                activeKind === 'right-indent' ? 'is-dragging' : ''
              }`}
              style={{ left: `${rightIndentX}px` }}
              title={
                lang === 'zh'
                  ? `右縮排：${fmtCm(paraRightPt * PT_TO_CM)}（拖曳調整段落右緣；按住 Alt 自由微調）`
                  : `Right Indent: ${fmtCm(paraRightPt * PT_TO_CM)} (Drag to adjust paragraph right indent; hold Alt for free drag)`
              }
              onPointerDown={(e) => startDrag(e, 'right-indent')}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <svg width="13" height="9" viewBox="0 0 13 9" aria-hidden="true">
                <polygon points="1,1 12,1 6.5,8" />
              </svg>
            </div>
          </>
        )}

        {/* Table Column Divider Markers (shown when a Table block is selected) */}
        {activeTable &&
          tableDividers.map((div) => (
            <div
              key={`tbl-col-${div.colIdx}`}
              role="slider"
              aria-label={
                lang === 'zh'
                  ? `表格第 ${div.colIdx + 1} / ${div.colIdx + 2} 欄分隔線`
                  : `Table Column ${div.colIdx + 1} / ${div.colIdx + 2} Divider`
              }
              className={`ruler-table-col-handle ${
                activeKind === 'table-col' && activeColIdx === div.colIdx ? 'is-dragging' : ''
              }`}
              style={{ left: `${div.xPx}px` }}
              title={
                lang === 'zh'
                  ? `拖曳調整第 ${div.colIdx + 1} 與第 ${div.colIdx + 2} 欄寬度（維持表格總寬不超出邊界；按住 Alt 自由微調）`
                  : `Drag to resize column ${div.colIdx + 1} and ${div.colIdx + 2} (preserves table total width; hold Alt for free drag)`
              }
              onPointerDown={(e) => startDrag(e, 'table-col', div.colIdx)}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <svg width="9" height="14" viewBox="0 0 9 14" aria-hidden="true">
                <rect x="0.75" y="0.75" width="7.5" height="12.5" rx="1.5" className="tbl-marker-bg" />
                <line x1="3.4" y1="3.5" x2="3.4" y2="10.5" className="tbl-marker-grip" />
                <line x1="5.6" y1="3.5" x2="5.6" y2="10.5" className="tbl-marker-grip" />
              </svg>
            </div>
          ))}
      </div>
    </div>
  );
};
