import {
  AnchorPortSide,
  ConnectorPresetKind,
  DrawingBlock,
  DrawingConnectorItem,
  DrawingShapeItem,
  DrawingShapeKind,
  SafeFontName,
  StrokeDashStyle,
} from '../types';

export interface ShapeCatalogEntry {
  kind: DrawingShapeKind;
  group: 'basic' | 'arrows';
  labelZh: string;
  labelEn: string;
  defaultWidth: number;
  defaultHeight: number;
  defaultTextZh: string;
  defaultTextEn: string;
}

export const DRAWING_SHAPE_CATALOG: ShapeCatalogEntry[] = [
  { kind: 'rect', group: 'basic', labelZh: '矩形', labelEn: 'Rectangle', defaultWidth: 140, defaultHeight: 68, defaultTextZh: '流程步驟', defaultTextEn: 'Process' },
  { kind: 'roundRect', group: 'basic', labelZh: '圓角矩形', labelEn: 'Rounded Rect', defaultWidth: 144, defaultHeight: 68, defaultTextZh: '起始／結束', defaultTextEn: 'Start / End' },
  { kind: 'ellipse', group: 'basic', labelZh: '橢圓／圓形', labelEn: 'Ellipse', defaultWidth: 120, defaultHeight: 74, defaultTextZh: '節點', defaultTextEn: 'Node' },
  { kind: 'diamond', group: 'basic', labelZh: '菱形判斷', labelEn: 'Diamond', defaultWidth: 124, defaultHeight: 84, defaultTextZh: '條件判斷', defaultTextEn: 'Decision' },
  { kind: 'triangle', group: 'basic', labelZh: '三角形', labelEn: 'Triangle', defaultWidth: 112, defaultHeight: 88, defaultTextZh: '階段', defaultTextEn: 'Stage' },
  { kind: 'parallelogram', group: 'basic', labelZh: '平行四邊形', labelEn: 'Parallelogram', defaultWidth: 148, defaultHeight: 66, defaultTextZh: '輸入／輸出', defaultTextEn: 'Input / Output' },
  { kind: 'hexagon', group: 'basic', labelZh: '六邊形', labelEn: 'Hexagon', defaultWidth: 136, defaultHeight: 72, defaultTextZh: '前置準備', defaultTextEn: 'Preparation' },
  { kind: 'star5', group: 'basic', labelZh: '五角星', labelEn: '5-Point Star', defaultWidth: 92, defaultHeight: 92, defaultTextZh: '重點', defaultTextEn: 'Star' },
  { kind: 'textBox', group: 'basic', labelZh: '文字方塊', labelEn: 'Text Box', defaultWidth: 140, defaultHeight: 42, defaultTextZh: '說明文字', defaultTextEn: 'Annotation' },
  { kind: 'wedgeRoundRectCallout', group: 'arrows', labelZh: '圓角對話框', labelEn: 'Rounded Callout', defaultWidth: 152, defaultHeight: 78, defaultTextZh: '備註說明', defaultTextEn: 'Callout' },
  { kind: 'rightArrow', group: 'arrows', labelZh: '向右箭頭', labelEn: 'Right Arrow', defaultWidth: 124, defaultHeight: 54, defaultTextZh: '下一步', defaultTextEn: 'Next' },
  { kind: 'leftArrow', group: 'arrows', labelZh: '向左箭頭', labelEn: 'Left Arrow', defaultWidth: 124, defaultHeight: 54, defaultTextZh: '返回', defaultTextEn: 'Back' },
  { kind: 'upArrow', group: 'arrows', labelZh: '向上箭頭', labelEn: 'Up Arrow', defaultWidth: 72, defaultHeight: 100, defaultTextZh: '上升', defaultTextEn: 'Up' },
  { kind: 'downArrow', group: 'arrows', labelZh: '向下箭頭', labelEn: 'Down Arrow', defaultWidth: 72, defaultHeight: 100, defaultTextZh: '下降', defaultTextEn: 'Down' },
];

export const CONNECTOR_PRESETS: {
  preset: ConnectorPresetKind;
  labelZh: string;
  labelEn: string;
}[] = [
  { preset: 'line', labelZh: '直線', labelEn: 'Straight Line' },
  { preset: 'arrow', labelZh: '單向箭頭', labelEn: 'Single Arrow' },
  { preset: 'doubleArrow', labelZh: '雙向箭頭', labelEn: 'Double Arrow' },
  { preset: 'elbowArrow', labelZh: '直角折線箭頭', labelEn: 'Elbow Connector Arrow' },
];

export const DRAWING_FILL_SWATCHES = [
  'transparent',
  '#FFFFFF',
  '#EBF5FF',
  '#DBEAFE',
  '#DCFCE7',
  '#FEF3C7',
  '#FEE2E2',
  '#F3E8FF',
  '#F1F5F9',
  '#0775BF',
];

export const DRAWING_STROKE_SWATCHES = [
  '#0775BF',
  '#1E293B',
  '#2563EB',
  '#059669',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#64748B',
  'transparent',
];

export function makeDrawingItemId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function strokeDashToSvgArray(dash: StrokeDashStyle, strokeWidthPx: number): string | undefined {
  const sw = Math.max(1, strokeWidthPx);
  if (dash === 'dashed') return `${(sw * 3.5).toFixed(1)},${(sw * 2.2).toFixed(1)}`;
  if (dash === 'dotted') return `${(sw * 1.1).toFixed(1)},${(sw * 2.0).toFixed(1)}`;
  return undefined;
}

/**
 * Build exact SVG path (`d`) for all 14 cross-platform safe geometric shapes in local [0..w, 0..h] coordinates.
 */
export function buildShapeSvgPath(kind: DrawingShapeKind, w: number, h: number): string {
  const W = Math.max(2, w);
  const H = Math.max(2, h);
  switch (kind) {
    case 'rect':
    case 'textBox':
      return `M 0 0 H ${W} V ${H} H 0 Z`;
    case 'roundRect': {
      const r = Math.min(14, W * 0.16, H * 0.25);
      return `M ${r} 0 H ${W - r} Q ${W} 0 ${W} ${r} V ${H - r} Q ${W} ${H} ${W - r} ${H} H ${r} Q 0 ${H} 0 ${H - r} V ${r} Q 0 0 ${r} 0 Z`;
    }
    case 'ellipse': {
      const rx = W / 2;
      const ry = H / 2;
      return `M ${rx} 0 A ${rx} ${ry} 0 1 0 ${rx} ${H} A ${rx} ${ry} 0 1 0 ${rx} 0 Z`;
    }
    case 'diamond':
      return `M ${W / 2} 0 L ${W} ${H / 2} L ${W / 2} ${H} L 0 ${H / 2} Z`;
    case 'triangle':
      return `M ${W / 2} 0 L ${W} ${H} L 0 ${H} Z`;
    case 'parallelogram': {
      const sk = W * 0.18;
      return `M ${sk} 0 L ${W} 0 L ${W - sk} ${H} L 0 ${H} Z`;
    }
    case 'hexagon': {
      const sk = W * 0.2;
      return `M ${sk} 0 L ${W - sk} 0 L ${W} ${H / 2} L ${W - sk} ${H} L ${sk} ${H} L 0 ${H / 2} Z`;
    }
    case 'star5': {
      const cx = W / 2;
      const cy = H / 2;
      const rxO = W / 2;
      const ryO = H / 2;
      const rxI = W * 0.2;
      const ryI = H * 0.2;
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = (-90 + i * 36) * (Math.PI / 180);
        const rx = i % 2 === 0 ? rxO : rxI;
        const ry = i % 2 === 0 ? ryO : ryI;
        const px = cx + rx * Math.cos(angle);
        const py = cy + ry * Math.sin(angle);
        pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`);
      }
      return `${pts.join(' ')} Z`;
    }
    case 'wedgeRoundRectCallout': {
      const bodyH = H * 0.78;
      const r = Math.min(10, W * 0.14, bodyH * 0.24);
      const tailX1 = W * 0.22;
      const tailX2 = W * 0.38;
      const tailTipX = W * 0.16;
      return [
        `M ${r} 0`,
        `H ${W - r}`,
        `Q ${W} 0 ${W} ${r}`,
        `V ${bodyH - r}`,
        `Q ${W} ${bodyH} ${W - r} ${bodyH}`,
        `H ${tailX2}`,
        `L ${tailTipX} ${H}`,
        `L ${tailX1} ${bodyH}`,
        `H ${r}`,
        `Q 0 ${bodyH} 0 ${bodyH - r}`,
        `V ${r}`,
        `Q 0 0 ${r} 0 Z`,
      ].join(' ');
    }
    case 'rightArrow': {
      const headW = Math.min(W * 0.36, H * 0.65);
      const shaftTop = H * 0.25;
      const shaftBot = H * 0.75;
      return `M 0 ${shaftTop} H ${W - headW} V 0 L ${W} ${H / 2} L ${W - headW} ${H} V ${shaftBot} H 0 Z`;
    }
    case 'leftArrow': {
      const headW = Math.min(W * 0.36, H * 0.65);
      const shaftTop = H * 0.25;
      const shaftBot = H * 0.75;
      return `M ${W} ${shaftTop} H ${headW} V 0 L 0 ${H / 2} L ${headW} ${H} V ${shaftBot} H ${W} Z`;
    }
    case 'upArrow': {
      const headH = Math.min(H * 0.36, W * 0.65);
      const shaftL = W * 0.25;
      const shaftR = W * 0.75;
      return `M ${shaftL} ${H} V ${headH} H 0 L ${W / 2} 0 L ${W} ${headH} H ${shaftR} V ${H} Z`;
    }
    case 'downArrow': {
      const headH = Math.min(H * 0.36, W * 0.65);
      const shaftL = W * 0.25;
      const shaftR = W * 0.75;
      return `M ${shaftL} 0 V ${H - headH} H 0 L ${W / 2} ${H} L ${W} ${H - headH} H ${shaftR} V 0 Z`;
    }
    default:
      return `M 0 0 H ${W} V ${H} H 0 Z`;
  }
}

export interface Point2D {
  x: number;
  y: number;
}

export function rotatePointAround(px: number, py: number, cx: number, cy: number, deg: number): Point2D {
  if (!deg || Math.abs(deg) < 0.01) return { x: px, y: py };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

export function getShapePortPoint(shape: DrawingShapeItem, port: AnchorPortSide): Point2D {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  let local: Point2D;
  switch (port) {
    case 'top':
      local = { x: cx, y: shape.y };
      break;
    case 'right':
      local = { x: shape.x + shape.width, y: cy };
      break;
    case 'bottom':
      local = { x: cx, y: shape.y + shape.height };
      break;
    case 'left':
      local = { x: shape.x, y: cy };
      break;
  }
  return rotatePointAround(local.x, local.y, cx, cy, shape.rotation || 0);
}

export function getAllShapePorts(shape: DrawingShapeItem): { port: AnchorPortSide; x: number; y: number }[] {
  const sides: AnchorPortSide[] = ['top', 'right', 'bottom', 'left'];
  return sides.map((port) => {
    const pt = getShapePortPoint(shape, port);
    return { port, x: pt.x, y: pt.y };
  });
}

export function findNearestSnapPort(
  shapes: DrawingShapeItem[],
  x: number,
  y: number,
  thresholdPx: number = 16
): { shapeId: string; port: AnchorPortSide; x: number; y: number } | null {
  let best: { shapeId: string; port: AnchorPortSide; x: number; y: number; dist: number } | null = null;
  for (const sh of shapes) {
    for (const p of getAllShapePorts(sh)) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= thresholdPx && (!best || d < best.dist)) {
        best = { shapeId: sh.id, port: p.port, x: p.x, y: p.y, dist: d };
      }
    }
  }
  return best ? { shapeId: best.shapeId, port: best.port, x: best.x, y: best.y } : null;
}

/**
 * Recompute connector coordinates from bound magnetic shape ports so arrows always stay locked to shapes.
 */
export function resolveConnectorEndpoints(
  conn: DrawingConnectorItem,
  shapes: DrawingShapeItem[]
): { x1: number; y1: number; x2: number; y2: number } {
  let x1 = conn.x1;
  let y1 = conn.y1;
  let x2 = conn.x2;
  let y2 = conn.y2;

  if (conn.fromShapeId && conn.fromPort) {
    const sh = shapes.find((s) => s.id === conn.fromShapeId);
    if (sh) {
      const pt = getShapePortPoint(sh, conn.fromPort);
      x1 = Math.round(pt.x);
      y1 = Math.round(pt.y);
    }
  }
  if (conn.toShapeId && conn.toPort) {
    const sh = shapes.find((s) => s.id === conn.toShapeId);
    if (sh) {
      const pt = getShapePortPoint(sh, conn.toPort);
      x2 = Math.round(pt.x);
      y2 = Math.round(pt.y);
    }
  }
  return { x1, y1, x2, y2 };
}

export function syncDrawingConnectors(block: DrawingBlock): DrawingBlock {
  if (!block.connectors || block.connectors.length === 0) return block;
  let changed = false;
  const nextConns = block.connectors.map((c) => {
    const pts = resolveConnectorEndpoints(c, block.shapes);
    if (pts.x1 !== c.x1 || pts.y1 !== c.y1 || pts.x2 !== c.x2 || pts.y2 !== c.y2) {
      changed = true;
      return { ...c, ...pts };
    }
    return c;
  });
  return changed ? { ...block, connectors: nextConns } : block;
}

/**
 * Compute polyline points for straight or orthogonal elbow connectors.
 */
export function computeConnectorPolyline(
  conn: DrawingConnectorItem,
  shapes: DrawingShapeItem[]
): Point2D[] {
  const { x1, y1, x2, y2 } = resolveConnectorEndpoints(conn, shapes);
  if (conn.routing !== 'elbow' || (Math.abs(x2 - x1) < 2 && Math.abs(y2 - y1) < 2)) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }

  // Respect bound port orientation when possible
  const horizStart = conn.fromPort === 'left' || conn.fromPort === 'right';
  const vertStart = conn.fromPort === 'top' || conn.fromPort === 'bottom';
  const preferHorizontal = horizStart
    ? true
    : vertStart
    ? false
    : Math.abs(x2 - x1) >= Math.abs(y2 - y1);

  if (preferHorizontal) {
    const mx = (x1 + x2) / 2;
    return [
      { x: x1, y: y1 },
      { x: mx, y: y1 },
      { x: mx, y: y2 },
      { x: x2, y: y2 },
    ];
  }
  const my = (y1 + y2) / 2;
  return [
    { x: x1, y: y1 },
    { x: x1, y: my },
    { x: x2, y: my },
    { x: x2, y: y2 },
  ];
}

export function getConnectorMidpoint(points: Point2D[]): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 2) {
    return {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2,
    };
  }
  // Middle segment of a 4-point elbow polyline
  const midIdx = Math.floor((points.length - 1) / 2);
  const a = points[midIdx];
  const b = points[midIdx + 1] || a;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export interface SmartGuideLine {
  orientation: 'v' | 'h';
  pos: number;
}

export function computeSmartGuides(
  movingRect: { x: number; y: number; width: number; height: number },
  otherShapes: DrawingShapeItem[],
  canvasW: number,
  canvasH: number,
  thresholdPx: number = 5
): { snappedX: number; snappedY: number; guides: SmartGuideLine[] } {
  let snappedX = movingRect.x;
  let snappedY = movingRect.y;
  const guides: SmartGuideLine[] = [];

  const vTargets: number[] = [canvasW / 2];
  const hTargets: number[] = [canvasH / 2];
  for (const s of otherShapes) {
    vTargets.push(s.x, s.x + s.width / 2, s.x + s.width);
    hTargets.push(s.y, s.y + s.height / 2, s.y + s.height);
  }

  // Vertical snap (left, centerX, right)
  const xEdges = [
    { val: movingRect.x, offset: 0 },
    { val: movingRect.x + movingRect.width / 2, offset: movingRect.width / 2 },
    { val: movingRect.x + movingRect.width, offset: movingRect.width },
  ];
  let bestDx = thresholdPx + 1;
  let bestVGuide: number | null = null;
  for (const edge of xEdges) {
    for (const target of vTargets) {
      const diff = Math.abs(edge.val - target);
      if (diff <= thresholdPx && diff < bestDx) {
        bestDx = diff;
        snappedX = Math.round(target - edge.offset);
        bestVGuide = target;
      }
    }
  }
  if (bestVGuide !== null) guides.push({ orientation: 'v', pos: bestVGuide });

  // Horizontal snap (top, centerY, bottom)
  const yEdges = [
    { val: movingRect.y, offset: 0 },
    { val: movingRect.y + movingRect.height / 2, offset: movingRect.height / 2 },
    { val: movingRect.y + movingRect.height, offset: movingRect.height },
  ];
  let bestDy = thresholdPx + 1;
  let bestHGuide: number | null = null;
  for (const edge of yEdges) {
    for (const target of hTargets) {
      const diff = Math.abs(edge.val - target);
      if (diff <= thresholdPx && diff < bestDy) {
        bestDy = diff;
        snappedY = Math.round(target - edge.offset);
        bestHGuide = target;
      }
    }
  }
  if (bestHGuide !== null) guides.push({ orientation: 'h', pos: bestHGuide });

  return { snappedX, snappedY, guides };
}

export type ShapeAlignAction =
  | 'left'
  | 'centerH'
  | 'right'
  | 'top'
  | 'centerV'
  | 'bottom'
  | 'distributeH'
  | 'distributeV';

export function alignOrDistributeShapes(
  block: DrawingBlock,
  selectedIds: string[],
  action: ShapeAlignAction
): DrawingBlock {
  const targets = block.shapes.filter((s) => selectedIds.includes(s.id));
  if (targets.length < 2) return block;

  const updates = new Map<string, Partial<DrawingShapeItem>>();
  const minX = Math.min(...targets.map((s) => s.x));
  const maxX = Math.max(...targets.map((s) => s.x + s.width));
  const minY = Math.min(...targets.map((s) => s.y));
  const maxY = Math.max(...targets.map((s) => s.y + s.height));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  if (action === 'left') {
    targets.forEach((s) => updates.set(s.id, { x: Math.round(minX) }));
  } else if (action === 'right') {
    targets.forEach((s) => updates.set(s.id, { x: Math.round(maxX - s.width) }));
  } else if (action === 'centerH') {
    targets.forEach((s) => updates.set(s.id, { x: Math.round(midX - s.width / 2) }));
  } else if (action === 'top') {
    targets.forEach((s) => updates.set(s.id, { y: Math.round(minY) }));
  } else if (action === 'bottom') {
    targets.forEach((s) => updates.set(s.id, { y: Math.round(maxY - s.height) }));
  } else if (action === 'centerV') {
    targets.forEach((s) => updates.set(s.id, { y: Math.round(midY - s.height / 2) }));
  } else if (action === 'distributeH' && targets.length >= 3) {
    const sorted = [...targets].sort((a, b) => a.x - b.x);
    const totalShapeW = sorted.reduce((acc, s) => acc + s.width, 0);
    const spanW = sorted[sorted.length - 1].x + sorted[sorted.length - 1].width - sorted[0].x;
    const gap = (spanW - totalShapeW) / (sorted.length - 1);
    let cursor = sorted[0].x;
    sorted.forEach((s) => {
      updates.set(s.id, { x: Math.round(cursor) });
      cursor += s.width + gap;
    });
  } else if (action === 'distributeV' && targets.length >= 3) {
    const sorted = [...targets].sort((a, b) => a.y - b.y);
    const totalShapeH = sorted.reduce((acc, s) => acc + s.height, 0);
    const spanH = sorted[sorted.length - 1].y + sorted[sorted.length - 1].height - sorted[0].y;
    const gap = (spanH - totalShapeH) / (sorted.length - 1);
    let cursor = sorted[0].y;
    sorted.forEach((s) => {
      updates.set(s.id, { y: Math.round(cursor) });
      cursor += s.height + gap;
    });
  }

  const nextShapes = block.shapes.map((s) => {
    const patch = updates.get(s.id);
    return patch ? { ...s, ...patch } : s;
  });
  return syncDrawingConnectors({ ...block, shapes: nextShapes });
}

export function createDrawingShape(
  kind: DrawingShapeKind,
  x: number,
  y: number,
  cjkFont: SafeFontName = 'Microsoft JhengHei',
  latinFont: SafeFontName = 'Calibri',
  isEn: boolean = false
): DrawingShapeItem {
  const entry = DRAWING_SHAPE_CATALOG.find((e) => e.kind === kind) || DRAWING_SHAPE_CATALOG[0];
  const isTextBox = kind === 'textBox';
  return {
    id: makeDrawingItemId('sh'),
    kind,
    x: Math.round(x),
    y: Math.round(y),
    width: entry.defaultWidth,
    height: entry.defaultHeight,
    rotation: 0,
    fillColor: isTextBox ? 'transparent' : '#EBF5FF',
    strokeColor: isTextBox ? 'transparent' : '#0775BF',
    strokeWidthPt: isTextBox ? 0 : 1.5,
    strokeDash: 'solid',
    text: isEn ? entry.defaultTextEn : entry.defaultTextZh,
    fontFamily: cjkFont,
    latinFontFamily: latinFont !== cjkFont ? latinFont : null,
    fontSizePt: 10.5,
    bold: false,
    italic: false,
    textColor: '#1E293B',
    textAlign: 'center',
    vAlign: 'center',
  };
}

export function createDrawingConnector(
  preset: ConnectorPresetKind,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): DrawingConnectorItem {
  return {
    id: makeDrawingItemId('conn'),
    routing: preset === 'elbowArrow' ? 'elbow' : 'straight',
    x1: Math.round(x1),
    y1: Math.round(y1),
    x2: Math.round(x2),
    y2: Math.round(y2),
    fromShapeId: null,
    fromPort: null,
    toShapeId: null,
    toPort: null,
    strokeColor: '#0775BF',
    strokeWidthPt: 2.0,
    strokeDash: 'solid',
    startArrow: preset === 'doubleArrow' ? 'triangle' : 'none',
    endArrow: preset === 'line' ? 'none' : 'triangle',
    label: '',
    labelFontFamily: 'Microsoft JhengHei',
    labelFontSizePt: 9.5,
    labelColor: '#1E293B',
  };
}

export function createEmptyDrawingBlock(
  widthPx: number = 560,
  heightPx: number = 260,
  caption: string = ''
): DrawingBlock {
  return {
    id: makeDrawingItemId('drw'),
    type: 'drawing',
    widthPx,
    heightPx,
    align: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    caption,
    shapes: [],
    connectors: [],
    spaceBeforePt: 6,
    spaceAfterPt: 8,
  };
}

export function createFlowchartTemplateDrawing(
  cjkFont: SafeFontName = 'Microsoft JhengHei',
  latinFont: SafeFontName = 'Calibri',
  isEn: boolean = false
): DrawingBlock {
  const s1: DrawingShapeItem = {
    ...createDrawingShape('roundRect', 24, 76, cjkFont, latinFont, isEn),
    width: 132,
    height: 64,
    fillColor: '#EBF5FF',
    strokeColor: '#0775BF',
    bold: true,
    text: isEn ? '1. Proposal' : '1. 需求提案',
  };
  const s2: DrawingShapeItem = {
    ...createDrawingShape('diamond', 214, 66, cjkFont, latinFont, isEn),
    width: 132,
    height: 84,
    fillColor: '#FEF3C7',
    strokeColor: '#D97706',
    bold: true,
    text: isEn ? '2. Review?' : '2. 審核通過？',
  };
  const s3: DrawingShapeItem = {
    ...createDrawingShape('rect', 404, 76, cjkFont, latinFont, isEn),
    width: 132,
    height: 64,
    fillColor: '#DCFCE7',
    strokeColor: '#059669',
    bold: true,
    text: isEn ? '3. Execute' : '3. 正式執行',
  };
  const c1: DrawingConnectorItem = {
    ...createDrawingConnector('arrow', 156, 108, 214, 108),
    fromShapeId: s1.id,
    fromPort: 'right',
    toShapeId: s2.id,
    toPort: 'left',
  };
  const c2: DrawingConnectorItem = {
    ...createDrawingConnector('arrow', 346, 108, 404, 108),
    fromShapeId: s2.id,
    fromPort: 'right',
    toShapeId: s3.id,
    toPort: 'left',
    label: isEn ? 'Yes' : '是',
  };
  return syncDrawingConnectors({
    id: makeDrawingItemId('drw'),
    type: 'drawing',
    widthPx: 560,
    heightPx: 220,
    align: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    caption: isEn ? 'Figure 1: Standard Business Workflow' : '圖 1：標準商務簽核流程圖',
    shapes: [s1, s2, s3],
    connectors: [c1, c2],
    spaceBeforePt: 6,
    spaceAfterPt: 8,
  });
}
