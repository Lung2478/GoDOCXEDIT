// Copyright (c) 2026 GoXEDIT Project (Lung2478). All Rights Reserved.
/**
 * GoDOCXEDIT — GoXEDIT Suite Bidirectional Transfer Codec (GoXEDIT_TRANSFER_V1).
 * - Decodes GoSHEETSEDIT / GoSLIDEEDIT / Excel / Sheets HTML tables into native TableBlock
 * - Decodes GoSHEETSEDIT / GoSLIDEEDIT chart-v1 payloads into 300 DPI ImageBlock
 * - Encodes GoDOCXEDIT TableBlock into multi-format clipboard (TSV + GoXEDIT_TRANSFER_V1 HTML)
 */

import { ImageBlock, PageSetup, SafeFontName, TableBlock, TableCellData, TextAlign } from '../types';
import { normalizeSafeFont } from './compatChecker';
import { makeId } from './docAst';

function fromBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeAlign(a?: string): TextAlign {
  if (a === 'center' || a === 'right' || a === 'justify') return a;
  return 'left';
}

export function decodeGoXeditClipboardToDocBlock(
  clipboardData: DataTransfer | null,
  _pageSetup?: PageSetup
): TableBlock | ImageBlock | null {
  if (!clipboardData) return null;
  const html = clipboardData.getData('text/html') || '';
  if (!html) return null;

  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');

    // 1. Check for GoXEDIT_TRANSFER_V1 Chart payload -> 300 DPI ImageBlock
    const chartNode = doc.querySelector('[data-goxedit-transfer="chart-v1"]');
    if (chartNode) {
      const b64 = chartNode.getAttribute('data-goxedit-payload');
      if (b64) {
        const payload = JSON.parse(fromBase64Utf8(b64));
        const dataUrl = String(payload.pngDataUrl300Dpi || '');
        if (dataUrl.startsWith('data:image/')) {
          const w = Math.min(540, Number(payload.widthPx) || 480);
          const h = Math.min(380, Number(payload.heightPx) || 300);
          return {
            id: makeId('img'),
            type: 'image',
            dataUrl,
            widthPx: w,
            heightPx: h,
            align: 'center',
            caption: String(payload.title || ''),
          };
        }
      }
    }

    // 2. Check for GoXEDIT_TRANSFER_V1 Table payload -> Styled TableBlock
    const suiteTableNode = doc.querySelector('[data-goxedit-transfer="table-v1"]');
    if (suiteTableNode) {
      const b64 = suiteTableNode.getAttribute('data-goxedit-payload');
      if (b64) {
        const payload = JSON.parse(fromBase64Utf8(b64));
        if (Array.isArray(payload.cells) && payload.cells.length > 0) {
          const rows: TableCellData[][] = payload.cells.map((row: any[], rIdx: number) =>
            row.map((c: any) => ({
              text: String(c.text ?? ''),
              backgroundColor: c.fillColor ? String(c.fillColor) : rIdx === 0 ? '#ECFDF5' : null,
              fontFamily: normalizeSafeFont(c.fontFamily || 'Microsoft JhengHei') as SafeFontName,
              fontSizePt: Math.max(8, Math.min(36, Number(c.fontSizePt) || 10.5)),
              bold: Boolean(c.bold ?? rIdx === 0),
              color: c.color ? String(c.color) : '#0F172A',
              align: safeAlign(c.hAlign),
              colSpan: c.colSpan && Number(c.colSpan) > 1 ? Number(c.colSpan) : undefined,
              rowSpan: c.rowSpan && Number(c.rowSpan) > 1 ? Number(c.rowSpan) : undefined,
              merged: Boolean(c.merged),
              vAlign: c.vAlign || 'center',
            }))
          );
          return {
            id: makeId('tbl'),
            type: 'table',
            rows,
            headerRow: true,
            borderColor: '#CBD5E1',
            borderWidthPt: 0.75,
          };
        }
      }
    }

    // 3. Fallback: Generic HTML <table> (e.g., MS Excel / Google Sheets)
    const tableEl = doc.querySelector('table');
    if (tableEl) {
      const trs = Array.from(tableEl.querySelectorAll('tr'));
      if (trs.length > 0) {
        const rows: TableCellData[][] = [];
        trs.forEach((tr, rIdx) => {
          const cells = Array.from(tr.querySelectorAll('th, td'));
          if (cells.length === 0) return;
          rows.push(
            cells.map((td) => ({
              text: (td.textContent || '').trim(),
              backgroundColor: rIdx === 0 ? '#F1F5F9' : null,
              fontFamily: 'Microsoft JhengHei',
              fontSizePt: 10.5,
              bold: rIdx === 0 || td.tagName.toLowerCase() === 'th',
              color: '#0F172A',
              align: 'left',
              vAlign: 'center',
            }))
          );
        });
        if (rows.length > 0 && rows[0].length > 0) {
          return {
            id: makeId('tbl'),
            type: 'table',
            rows,
            headerRow: true,
            borderColor: '#CBD5E1',
            borderWidthPt: 0.75,
          };
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

export async function copyDocxTableToSuiteClipboard(table: TableBlock): Promise<void> {
  const tsvLines: string[] = [];
  const htmlRows: string[] = [];
  const payloadCells = table.rows.map((row) => {
    const tsvRow: string[] = [];
    const tds: string[] = [];
    const pRow = row.map((cell) => {
      const txt = cell.text || '';
      tsvRow.push(txt.replace(/\t/g, ' ').replace(/\r?\n/g, ' '));
      tds.push(
        `<td style="border:1px solid #cbd5e1;padding:4px 8px;font-family:'${cell.fontFamily}',sans-serif;${
          cell.bold ? 'font-weight:700;' : ''
        }${cell.backgroundColor ? `background:${cell.backgroundColor};` : ''}">${escapeHtml(txt)}</td>`
      );
      return {
        text: txt,
        fontFamily: cell.fontFamily,
        fontSizePt: cell.fontSizePt,
        bold: cell.bold,
        color: cell.color,
        fillColor: cell.backgroundColor || '',
        hAlign: cell.align === 'justify' ? 'left' : cell.align,
        colSpan: cell.colSpan,
        rowSpan: cell.rowSpan,
        merged: cell.merged,
      };
    });
    tsvLines.push(tsvRow.join('\t'));
    htmlRows.push(`<tr>${tds.join('')}</tr>`);
    return pRow;
  });

  const payload = {
    protocol: 'GoXEDIT_TRANSFER_V1',
    kind: 'table',
    sourceApp: 'GoDOCXEDIT',
    rows: table.rows.length,
    cols: table.rows[0]?.length || 0,
    cells: payloadCells,
  };
  const encoded = toBase64Utf8(JSON.stringify(payload));
  const html = `<table data-goxedit-transfer="table-v1" data-goxedit-payload="${encoded}" style="border-collapse:collapse;"><tbody>${htmlRows.join('')}</tbody></table>`;
  const tsv = tsvLines.join('\n');

  if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([tsv], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]);
      return;
    } catch {
      // Fallback
    }
  }
  await navigator.clipboard?.writeText?.(tsv);
}
