import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CornerDownRight,
  Diamond,
  Square,
  Trash2,
  Type as TypeIcon,
} from 'lucide-react';
import {
  AnchorPortSide,
  ConnectorPresetKind,
  DrawingBlock,
  DrawingConnectorItem,
  DrawingShapeItem,
  DrawingShapeKind,
  Lang,
  SafeFontName,
} from '../types';
import {
  buildShapeSvgPath,
  computeConnectorPolyline,
  computeSmartGuides,
  createDrawingConnector,
  createDrawingShape,
  findNearestSnapPort,
  getAllShapePorts,
  getConnectorMidpoint,
  makeDrawingItemId,
  SmartGuideLine,
  strokeDashToSvgArray,
  syncDrawingConnectors,
} from '../utils/drawingGeometry';

interface DrawingCanvasBlockProps {
  block: DrawingBlock;
  lang: Lang;
  maxWidthPx: number;
  isBlockSelected: boolean;
  selectedItemIds: string[];
  defaultCjkFont: SafeFontName;
  defaultLatinFont: SafeFontName;
  onSelectBlock: () => void;
  onSelectItems: (ids: string[]) => void;
  onChangeBlock: (next: DrawingBlock) => void;
  onDeleteBlock: () => void;
}

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type DragMode =
  | {
      kind: 'move_shapes';
      startX: number;
      startY: number;
      origShapes: Record<string, { x: number; y: number }>;
      origConns: Record<string, { x1: number; y1: number; x2: number; y2: number }>;
    }
  | {
      kind: 'resize_shape';
      shapeId: string;
      dir: HandleDir;
      startX: number;
      startY: number;
      orig: { x: number; y: number; width: number; height: number };
    }
  | {
      kind: 'rotate_shape';
      shapeId: string;
      cx: number;
      cy: number;
    }
  | {
      kind: 'drag_conn_end';
      connId: string;
      end: 'start' | 'end';
    }
  | {
      kind: 'marquee';
      startX: number;
      startY: number;
      curX: number;
      curY: number;
    }
  | {
      kind: 'resize_canvas_height';
      startClientY: number;
      origHeight: number;
    };

const HANDLES: { dir: HandleDir; fx: number; fy: number; cursor: string }[] = [
  { dir: 'nw', fx: 0, fy: 0, cursor: 'nwse-resize' },
  { dir: 'n', fx: 0.5, fy: 0, cursor: 'ns-resize' },
  { dir: 'ne', fx: 1, fy: 0, cursor: 'nesw-resize' },
  { dir: 'e', fx: 1, fy: 0.5, cursor: 'ew-resize' },
  { dir: 'se', fx: 1, fy: 1, cursor: 'nwse-resize' },
  { dir: 's', fx: 0.5, fy: 1, cursor: 'ns-resize' },
  { dir: 'sw', fx: 0, fy: 1, cursor: 'nesw-resize' },
  { dir: 'w', fx: 0, fy: 0.5, cursor: 'ew-resize' },
];

export const DrawingCanvasBlock: React.FC<DrawingCanvasBlockProps> = ({
  block,
  lang,
  maxWidthPx,
  isBlockSelected,
  selectedItemIds,
  defaultCjkFont,
  defaultLatinFont,
  onSelectBlock,
  onSelectItems,
  onChangeBlock,
  onDeleteBlock,
}) => {
  const isEn = lang === 'en';
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragMode | null>(null);
  const draftBlockRef = useRef<DrawingBlock | null>(null);

  const [draftBlock, setDraftBlock] = useState<DrawingBlock | null>(null);
  const [guides, setGuides] = useState<SmartGuideLine[]>([]);
  const [snapHighlight, setSnapHighlight] = useState<{
    shapeId: string;
    port: AnchorPortSide;
    x: number;
    y: number;
  } | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [editingShapeId, setEditingShapeId] = useState<string | null>(null);
  const [editingConnId, setEditingConnId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>('');
  const isComposingRef = useRef(false);

  const activeBlock = draftBlock || block;
  const effectiveW = Math.max(160, Math.min(maxWidthPx, activeBlock.widthPx || 560));
  const effectiveH = Math.max(80, activeBlock.heightPx || 260);
  const scaleToDisplay = effectiveW / Math.max(120, activeBlock.widthPx || 560);
  const displayH = Math.round(effectiveH * scaleToDisplay);

  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);

  const toCanvasCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const vbW = activeBlock.widthPx || 560;
    const vbH = activeBlock.heightPx || 260;
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * vbW;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * vbH;
    return { x, y };
  };

  // Global pointer move & up listeners for smooth dragging even outside SVG bounds
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const dm = dragRef.current;
      if (!dm) return;

      if (dm.kind === 'resize_canvas_height') {
        const dy = (e.clientY - dm.startClientY) / Math.max(0.25, scaleToDisplay);
        const nextH = Math.max(100, Math.min(760, Math.round(dm.origHeight + dy)));
        const base = draftBlockRef.current || block;
        const next = { ...base, heightPx: nextH };
        draftBlockRef.current = next;
        setDraftBlock(next);
        return;
      }

      const pt = toCanvasCoords(e.clientX, e.clientY);
      const base = draftBlockRef.current || block;
      const vbW = base.widthPx || 560;
      const vbH = base.heightPx || 260;

      if (dm.kind === 'marquee') {
        dm.curX = pt.x;
        dm.curY = pt.y;
        const x = Math.min(dm.startX, dm.curX);
        const y = Math.min(dm.startY, dm.curY);
        const w = Math.abs(dm.curX - dm.startX);
        const h = Math.abs(dm.curY - dm.startY);
        setMarqueeRect({ x, y, w, h });
        return;
      }

      if (dm.kind === 'move_shapes') {
        let dx = pt.x - dm.startX;
        let dy = pt.y - dm.startY;
        const movingIds = Object.keys(dm.origShapes);
        if (movingIds.length > 0) {
          const movingSet = new Set(movingIds);
          const others = base.shapes.filter((s) => !movingSet.has(s.id));
          // Compute bounding box of moving group
          const minX = Math.min(...movingIds.map((id) => dm.origShapes[id].x));
          const minY = Math.min(...movingIds.map((id) => dm.origShapes[id].y));
          const maxX = Math.max(
            ...movingIds.map((id) => {
              const sh = base.shapes.find((s) => s.id === id);
              return dm.origShapes[id].x + (sh?.width || 0);
            })
          );
          const maxY = Math.max(
            ...movingIds.map((id) => {
              const sh = base.shapes.find((s) => s.id === id);
              return dm.origShapes[id].y + (sh?.height || 0);
            })
          );
          const { snappedX, snappedY, guides: nextGuides } = computeSmartGuides(
            { x: minX + dx, y: minY + dy, width: maxX - minX, height: maxY - minY },
            others,
            vbW,
            vbH,
            5
          );
          dx = snappedX - minX;
          dy = snappedY - minY;
          setGuides(nextGuides);
        }

        const nextShapes = base.shapes.map((s) => {
          const orig = dm.origShapes[s.id];
          if (!orig) return s;
          return {
            ...s,
            x: Math.max(0, Math.min(vbW - s.width, Math.round(orig.x + dx))),
            y: Math.max(0, Math.min(vbH - s.height, Math.round(orig.y + dy))),
          };
        });
        const nextConns = base.connectors.map((c) => {
          const orig = dm.origConns[c.id];
          if (!orig) return c;
          return {
            ...c,
            fromShapeId: null,
            fromPort: null,
            toShapeId: null,
            toPort: null,
            x1: Math.max(0, Math.min(vbW, Math.round(orig.x1 + dx))),
            y1: Math.max(0, Math.min(vbH, Math.round(orig.y1 + dy))),
            x2: Math.max(0, Math.min(vbW, Math.round(orig.x2 + dx))),
            y2: Math.max(0, Math.min(vbH, Math.round(orig.y2 + dy))),
          };
        });
        const synced = syncDrawingConnectors({ ...base, shapes: nextShapes, connectors: nextConns });
        draftBlockRef.current = synced;
        setDraftBlock(synced);
        return;
      }

      if (dm.kind === 'resize_shape') {
        const dx = pt.x - dm.startX;
        const dy = pt.y - dm.startY;
        let { x, y, width, height } = dm.orig;
        const minSize = 24;
        if (dm.dir.includes('e')) width = Math.max(minSize, Math.min(vbW - x, width + dx));
        if (dm.dir.includes('s')) height = Math.max(minSize, Math.min(vbH - y, height + dy));
        if (dm.dir.includes('w')) {
          const nextX = Math.max(0, Math.min(x + width - minSize, x + dx));
          width = x + width - nextX;
          x = nextX;
        }
        if (dm.dir.includes('n')) {
          const nextY = Math.max(0, Math.min(y + height - minSize, y + dy));
          height = y + height - nextY;
          y = nextY;
        }
        const nextShapes = base.shapes.map((s) =>
          s.id === dm.shapeId
            ? { ...s, x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
            : s
        );
        const synced = syncDrawingConnectors({ ...base, shapes: nextShapes });
        draftBlockRef.current = synced;
        setDraftBlock(synced);
        return;
      }

      if (dm.kind === 'rotate_shape') {
        const rawAngle = (Math.atan2(pt.y - dm.cy, pt.x - dm.cx) * 180) / Math.PI + 90;
        let deg = ((rawAngle % 360) + 360) % 360;
        if (e.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        } else {
          deg = Math.round(deg);
        }
        const nextShapes = base.shapes.map((s) =>
          s.id === dm.shapeId ? { ...s, rotation: deg % 360 } : s
        );
        const synced = syncDrawingConnectors({ ...base, shapes: nextShapes });
        draftBlockRef.current = synced;
        setDraftBlock(synced);
        return;
      }

      if (dm.kind === 'drag_conn_end') {
        const snap = findNearestSnapPort(base.shapes, pt.x, pt.y, 16);
        setSnapHighlight(snap);
        const cx = snap ? Math.round(snap.x) : Math.max(0, Math.min(vbW, Math.round(pt.x)));
        const cy = snap ? Math.round(snap.y) : Math.max(0, Math.min(vbH, Math.round(pt.y)));
        const nextConns = base.connectors.map((c) => {
          if (c.id !== dm.connId) return c;
          if (dm.end === 'start') {
            return {
              ...c,
              x1: cx,
              y1: cy,
              fromShapeId: snap ? snap.shapeId : null,
              fromPort: snap ? snap.port : null,
            };
          }
          return {
            ...c,
            x2: cx,
            y2: cy,
            toShapeId: snap ? snap.shapeId : null,
            toPort: snap ? snap.port : null,
          };
        });
        const next = { ...base, connectors: nextConns };
        draftBlockRef.current = next;
        setDraftBlock(next);
      }
    };

    const handlePointerUp = () => {
      const dm = dragRef.current;
      if (!dm) return;
      dragRef.current = null;
      setGuides([]);
      setSnapHighlight(null);

      if (dm.kind === 'marquee') {
        const x = Math.min(dm.startX, dm.curX);
        const y = Math.min(dm.startY, dm.curY);
        const w = Math.abs(dm.curX - dm.startX);
        const h = Math.abs(dm.curY - dm.startY);
        setMarqueeRect(null);
        if (w > 4 || h > 4) {
          const hits: string[] = [];
          for (const s of block.shapes) {
            if (s.x + s.width >= x && s.x <= x + w && s.y + s.height >= y && s.y <= y + h) {
              hits.push(s.id);
            }
          }
          for (const c of block.connectors) {
            const minX = Math.min(c.x1, c.x2);
            const maxX = Math.max(c.x1, c.x2);
            const minY = Math.min(c.y1, c.y2);
            const maxY = Math.max(c.y1, c.y2);
            if (maxX >= x && minX <= x + w && maxY >= y && minY <= y + h) {
              hits.push(c.id);
            }
          }
          onSelectItems(hits);
        } else {
          onSelectItems([]);
        }
        return;
      }

      if (draftBlockRef.current) {
        const committed = draftBlockRef.current;
        draftBlockRef.current = null;
        setDraftBlock(null);
        onChangeBlock(committed);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [block, onChangeBlock, onSelectItems, scaleToDisplay]);

  // Keyboard shortcuts while canvas has selected items (not editing text)
  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingShapeId || editingConnId) return;
    if (!isBlockSelected || selectedItemIds.length === 0) return;

    if (e.key === 'Escape') {
      e.stopPropagation();
      onSelectItems([]);
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      const delSet = new Set(selectedItemIds);
      const nextShapes = block.shapes.filter((s) => !delSet.has(s.id));
      const nextConns = block.connectors
        .filter((c) => !delSet.has(c.id))
        .map((c) => ({
          ...c,
          fromShapeId: c.fromShapeId && delSet.has(c.fromShapeId) ? null : c.fromShapeId,
          fromPort: c.fromShapeId && delSet.has(c.fromShapeId) ? null : c.fromPort,
          toShapeId: c.toShapeId && delSet.has(c.toShapeId) ? null : c.toShapeId,
          toPort: c.toShapeId && delSet.has(c.toShapeId) ? null : c.toPort,
        }));
      onSelectItems([]);
      onChangeBlock({ ...block, shapes: nextShapes, connectors: nextConns });
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      e.stopPropagation();
      const newIds: string[] = [];
      const dupShapes: DrawingShapeItem[] = [];
      const idRemap = new Map<string, string>();
      for (const s of block.shapes) {
        if (selectedSet.has(s.id)) {
          const nid = makeDrawingItemId('sh');
          idRemap.set(s.id, nid);
          newIds.push(nid);
          dupShapes.push({
            ...s,
            id: nid,
            x: Math.min((block.widthPx || 560) - s.width, s.x + 18),
            y: Math.min((block.heightPx || 260) - s.height, s.y + 18),
          });
        }
      }
      const dupConns: DrawingConnectorItem[] = [];
      for (const c of block.connectors) {
        if (selectedSet.has(c.id)) {
          const nid = makeDrawingItemId('conn');
          newIds.push(nid);
          dupConns.push({
            ...c,
            id: nid,
            x1: c.x1 + 18,
            y1: c.y1 + 18,
            x2: c.x2 + 18,
            y2: c.y2 + 18,
            fromShapeId: c.fromShapeId ? idRemap.get(c.fromShapeId) || null : null,
            fromPort: c.fromShapeId && idRemap.has(c.fromShapeId) ? c.fromPort : null,
            toShapeId: c.toShapeId ? idRemap.get(c.toShapeId) || null : null,
            toPort: c.toShapeId && idRemap.has(c.toShapeId) ? c.toPort : null,
          });
        }
      }
      if (newIds.length > 0) {
        onSelectItems(newIds);
        onChangeBlock(
          syncDrawingConnectors({
            ...block,
            shapes: [...block.shapes, ...dupShapes],
            connectors: [...block.connectors, ...dupConns],
          })
        );
      }
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      const vbW = block.widthPx || 560;
      const vbH = block.heightPx || 260;
      const nextShapes = block.shapes.map((s) =>
        selectedSet.has(s.id)
          ? {
              ...s,
              x: Math.max(0, Math.min(vbW - s.width, s.x + dx)),
              y: Math.max(0, Math.min(vbH - s.height, s.y + dy)),
            }
          : s
      );
      const nextConns = block.connectors.map((c) =>
        selectedSet.has(c.id)
          ? {
              ...c,
              fromShapeId: null,
              fromPort: null,
              toShapeId: null,
              toPort: null,
              x1: Math.max(0, Math.min(vbW, c.x1 + dx)),
              y1: Math.max(0, Math.min(vbH, c.y1 + dy)),
              x2: Math.max(0, Math.min(vbW, c.x2 + dx)),
              y2: Math.max(0, Math.min(vbH, c.y2 + dy)),
            }
          : c
      );
      onChangeBlock(syncDrawingConnectors({ ...block, shapes: nextShapes, connectors: nextConns }));
    }
  };

  const commitInlineTextEdit = () => {
    if (editingShapeId) {
      const targetId = editingShapeId;
      const val = editingText;
      setEditingShapeId(null);
      onChangeBlock({
        ...block,
        shapes: block.shapes.map((s) => (s.id === targetId ? { ...s, text: val } : s)),
      });
    } else if (editingConnId) {
      const targetId = editingConnId;
      const val = editingText.trim();
      setEditingConnId(null);
      onChangeBlock({
        ...block,
        connectors: block.connectors.map((c) => (c.id === targetId ? { ...c, label: val } : c)),
      });
    }
  };

  const handleQuickAddShape = (kind: DrawingShapeKind) => {
    const vbW = block.widthPx || 560;
    const vbH = block.heightPx || 260;
    const count = block.shapes.length;
    const x = Math.max(16, Math.min(vbW - 150, 32 + (count % 4) * 32));
    const y = Math.max(16, Math.min(vbH - 80, 32 + (count % 3) * 26));
    const item = createDrawingShape(kind, x, y, defaultCjkFont, defaultLatinFont, isEn);
    onSelectBlock();
    onSelectItems([item.id]);
    onChangeBlock({ ...block, shapes: [...block.shapes, item] });
  };

  const handleQuickAddConnector = (preset: ConnectorPresetKind) => {
    const vbW = block.widthPx || 560;
    const vbH = block.heightPx || 260;
    const cy = Math.round(vbH / 2);
    const conn = createDrawingConnector(preset, Math.round(vbW * 0.25), cy, Math.round(vbW * 0.7), cy);
    onSelectBlock();
    onSelectItems([conn.id]);
    onChangeBlock({ ...block, connectors: [...block.connectors, conn] });
  };

  const renderArrowMarker = (id: string, style: string, color: string, isStart: boolean) => {
    if (style === 'none') return null;
    const orient = isStart ? 'auto-start-reverse' : 'auto';
    if (style === 'triangle') {
      return (
        <marker
          key={id}
          id={id}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient={orient}
        >
          <path d="M 0 1 L 10 5 L 0 9 Z" fill={color} />
        </marker>
      );
    }
    if (style === 'open') {
      return (
        <marker
          key={id}
          id={id}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="7.5"
          markerHeight="7.5"
          orient={orient}
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      );
    }
    return (
      <marker
        key={id}
        id={id}
        viewBox="0 0 10 10"
        refX="5"
        refY="5"
        markerWidth="6"
        markerHeight="6"
        orient={orient}
      >
        <circle cx="5" cy="5" r="3.5" fill={color} />
      </marker>
    );
  };

  const alignJustify =
    activeBlock.align === 'left' ? 'flex-start' : activeBlock.align === 'right' ? 'flex-end' : 'center';
  const showAnchors = dragRef.current?.kind === 'drag_conn_end';
  const singleSelectedShape =
    isBlockSelected && selectedItemIds.length === 1
      ? activeBlock.shapes.find((s) => s.id === selectedItemIds[0]) || null
      : null;

  return (
    <div
      ref={containerRef}
      className={`doc-drawing-block-wrap ${isBlockSelected ? 'selected' : ''}`}
      tabIndex={0}
      onKeyDown={handleContainerKeyDown}
      onMouseDown={(e) => {
        e.stopPropagation();
        onSelectBlock();
      }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: alignJustify,
        marginTop: `${Math.round((activeBlock.spaceBeforePt ?? 6) * 1.333)}px`,
        marginBottom: `${Math.round((activeBlock.spaceAfterPt ?? 8) * 1.333)}px`,
        outline: 'none',
      }}
    >
      {/* Floating quick mini-bar when canvas is selected (hidden in print) */}
      {isBlockSelected && (
        <div
          className="drawing-canvas-minibar no-print"
          style={{ width: `${effectiveW}px` }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <span className="drawing-minibar-badge">
            {isEn ? 'Drawing Canvas' : '繪圖畫布'} ({activeBlock.widthPx}×{activeBlock.heightPx})
          </span>
          <div className="drawing-minibar-actions">
            <button
              type="button"
              className="drawing-mini-btn"
              title={isEn ? 'Add Rectangle' : '新增矩形'}
              onClick={() => handleQuickAddShape('rect')}
            >
              <Square size={12} />
              <span>{isEn ? 'Rect' : '矩形'}</span>
            </button>
            <button
              type="button"
              className="drawing-mini-btn"
              title={isEn ? 'Add Diamond' : '新增菱形'}
              onClick={() => handleQuickAddShape('diamond')}
            >
              <Diamond size={12} />
              <span>{isEn ? 'Diamond' : '菱形'}</span>
            </button>
            <button
              type="button"
              className="drawing-mini-btn"
              title={isEn ? 'Add Text Box' : '新增文字方塊'}
              onClick={() => handleQuickAddShape('textBox')}
            >
              <TypeIcon size={12} />
              <span>{isEn ? 'Text' : '文字'}</span>
            </button>
            <button
              type="button"
              className="drawing-mini-btn"
              title={isEn ? 'Add Arrow' : '新增箭頭'}
              onClick={() => handleQuickAddConnector('arrow')}
            >
              <ArrowRight size={12} />
              <span>{isEn ? 'Arrow' : '箭頭'}</span>
            </button>
            <button
              type="button"
              className="drawing-mini-btn"
              title={isEn ? 'Add Elbow Arrow' : '新增折線箭頭'}
              onClick={() => handleQuickAddConnector('elbowArrow')}
            >
              <CornerDownRight size={12} />
              <span>{isEn ? 'Elbow' : '折線'}</span>
            </button>
            <button
              type="button"
              className="drawing-mini-btn danger"
              title={isEn ? 'Delete Drawing Canvas' : '刪除此繪圖畫布'}
              onClick={onDeleteBlock}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Main SVG Drawing Surface */}
      <div
        className={`drawing-canvas-surface ${isBlockSelected ? 'is-active' : ''}`}
        style={{
          width: `${effectiveW}px`,
          height: `${displayH}px`,
          position: 'relative',
          backgroundColor:
            activeBlock.backgroundColor && activeBlock.backgroundColor !== 'transparent'
              ? activeBlock.backgroundColor
              : 'transparent',
          border:
            activeBlock.borderColor && activeBlock.borderColor !== 'transparent'
              ? `1px solid ${activeBlock.borderColor}`
              : isBlockSelected
              ? '1px dashed #0775BF'
              : '1px solid transparent',
        }}
      >
        <svg
          ref={svgRef}
          width={effectiveW}
          height={displayH}
          viewBox={`0 0 ${activeBlock.widthPx || 560} ${activeBlock.heightPx || 260}`}
          style={{ display: 'block', userSelect: 'none', overflow: 'visible' }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            onSelectBlock();
            containerRef.current?.focus();
            if (editingShapeId || editingConnId) {
              commitInlineTextEdit();
            }
            const pt = toCanvasCoords(e.clientX, e.clientY);
            dragRef.current = {
              kind: 'marquee',
              startX: pt.x,
              startY: pt.y,
              curX: pt.x,
              curY: pt.y,
            };
          }}
        >
          <defs>
            {activeBlock.connectors.map((c) => (
              <React.Fragment key={`mk-${c.id}`}>
                {renderArrowMarker(`m-start-${block.id}-${c.id}`, c.startArrow, c.strokeColor || '#0775BF', true)}
                {renderArrowMarker(`m-end-${block.id}-${c.id}`, c.endArrow, c.strokeColor || '#0775BF', false)}
              </React.Fragment>
            ))}
          </defs>

          {/* Subtle dot grid when canvas is selected (hidden in print) */}
          {isBlockSelected && (
            <g className="no-print" opacity="0.28" pointerEvents="none">
              {Array.from({ length: Math.floor((activeBlock.widthPx || 560) / 24) }).map((_, gx) =>
                Array.from({ length: Math.floor((activeBlock.heightPx || 260) / 24) }).map((__, gy) => (
                  <circle key={`g-${gx}-${gy}`} cx={(gx + 1) * 24} cy={(gy + 1) * 24} r="0.8" fill="#94A3B8" />
                ))
              )}
            </g>
          )}

          {/* Empty state hint */}
          {activeBlock.shapes.length === 0 && activeBlock.connectors.length === 0 && (
            <text
              x={(activeBlock.widthPx || 560) / 2}
              y={(activeBlock.heightPx || 260) / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#94A3B8"
              fontSize="12"
              className="no-print"
              pointerEvents="none"
            >
              {isEn
                ? 'Use the toolbar above to add geometric shapes or connector arrows'
                : '點擊上方工具列新增幾何圖形或連結線／箭頭'}
            </text>
          )}

          {/* 1. Render Shapes */}
          {activeBlock.shapes.map((sh) => {
            const isSel = isBlockSelected && selectedSet.has(sh.id);
            const isEditing = editingShapeId === sh.id;
            const cx = sh.x + sh.width / 2;
            const cy = sh.y + sh.height / 2;
            const strokePx = Math.max(0, (sh.strokeWidthPt ?? 1.5) * 1.333);
            const dashArr = strokeDashToSvgArray(sh.strokeDash || 'solid', strokePx);
            const dPath = buildShapeSvgPath(sh.kind, sh.width, sh.height);
            const fillVal = !sh.fillColor || sh.fillColor === 'transparent' ? 'none' : sh.fillColor;
            const strokeVal =
              !sh.strokeColor || sh.strokeColor === 'transparent' || strokePx <= 0 ? 'none' : sh.strokeColor;
            const justifyContent =
              sh.vAlign === 'top' ? 'flex-start' : sh.vAlign === 'bottom' ? 'flex-end' : 'center';
            const fontStack = sh.latinFontFamily
              ? `'${sh.latinFontFamily}', '${sh.fontFamily}', sans-serif`
              : `'${sh.fontFamily}', sans-serif`;

            return (
              <g
                key={sh.id}
                transform={`translate(${sh.x}, ${sh.y}) rotate(${sh.rotation || 0} ${sh.width / 2} ${sh.height / 2})`}
                style={{ cursor: isEditing ? 'text' : 'move' }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || isEditing) return;
                  e.stopPropagation();
                  onSelectBlock();
                  containerRef.current?.focus();
                  if (editingShapeId || editingConnId) commitInlineTextEdit();

                  let nextSelected: string[];
                  if (e.shiftKey) {
                    nextSelected = selectedSet.has(sh.id)
                      ? selectedItemIds.filter((id) => id !== sh.id)
                      : [...selectedItemIds, sh.id];
                  } else if (selectedSet.has(sh.id)) {
                    nextSelected = selectedItemIds;
                  } else {
                    nextSelected = [sh.id];
                  }
                  onSelectItems(nextSelected);

                  const pt = toCanvasCoords(e.clientX, e.clientY);
                  const origShapes: Record<string, { x: number; y: number }> = {};
                  const origConns: Record<string, { x1: number; y1: number; x2: number; y2: number }> = {};
                  const selNow = new Set(nextSelected);
                  activeBlock.shapes.forEach((s) => {
                    if (selNow.has(s.id)) origShapes[s.id] = { x: s.x, y: s.y };
                  });
                  activeBlock.connectors.forEach((c) => {
                    if (selNow.has(c.id)) origConns[c.id] = { x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2 };
                  });
                  dragRef.current = {
                    kind: 'move_shapes',
                    startX: pt.x,
                    startY: pt.y,
                    origShapes,
                    origConns,
                  };
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectBlock();
                  onSelectItems([sh.id]);
                  setEditingConnId(null);
                  setEditingShapeId(sh.id);
                  setEditingText(sh.text || '');
                }}
              >
                {/* Invisible hit fill for transparent textboxes */}
                <path d={dPath} fill="rgba(0,0,0,0.001)" stroke="none" />
                <path
                  d={dPath}
                  fill={fillVal}
                  stroke={
                    strokeVal !== 'none'
                      ? strokeVal
                      : sh.kind === 'textBox' && isBlockSelected
                      ? '#CBD5E1'
                      : 'none'
                  }
                  strokeWidth={strokeVal !== 'none' ? strokePx : sh.kind === 'textBox' && isBlockSelected ? 1 : 0}
                  strokeDasharray={
                    strokeVal !== 'none'
                      ? dashArr
                      : sh.kind === 'textBox' && isBlockSelected
                      ? '4,3'
                      : undefined
                  }
                  strokeLinejoin="round"
                />

                {/* Shape text / inline editor */}
                <foreignObject
                  x={4}
                  y={4}
                  width={Math.max(4, sh.width - 8)}
                  height={Math.max(4, sh.height - 8)}
                  style={{ overflow: 'visible', pointerEvents: isEditing ? 'auto' : 'none' }}
                >
                  {isEditing ? (
                    <textarea
                      autoFocus
                      value={editingText}
                      onCompositionStart={() => {
                        isComposingRef.current = true;
                      }}
                      onCompositionEnd={() => {
                        isComposingRef.current = false;
                      }}
                      onChange={(e) => setEditingText(e.target.value)}
                      onBlur={commitInlineTextEdit}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Escape' && !isComposingRef.current) {
                          commitInlineTextEdit();
                        }
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{
                        width: '100%',
                        height: '100%',
                        border: 'none',
                        outline: '1px solid #0775BF',
                        background: 'rgba(255,255,255,0.88)',
                        resize: 'none',
                        padding: '2px',
                        margin: 0,
                        fontFamily: fontStack,
                        fontSize: `${sh.fontSizePt}pt`,
                        fontWeight: sh.bold ? 700 : 400,
                        fontStyle: sh.italic ? 'italic' : 'normal',
                        color: sh.textColor || '#1E293B',
                        textAlign: sh.textAlign || 'center',
                        lineHeight: 1.25,
                        boxSizing: 'border-box',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent,
                        alignItems:
                          sh.textAlign === 'left'
                            ? 'flex-start'
                            : sh.textAlign === 'right'
                            ? 'flex-end'
                            : 'center',
                        fontFamily: fontStack,
                        fontSize: `${sh.fontSizePt}pt`,
                        fontWeight: sh.bold ? 700 : 400,
                        fontStyle: sh.italic ? 'italic' : 'normal',
                        color: sh.textColor || '#1E293B',
                        textAlign: sh.textAlign || 'center',
                        lineHeight: 1.25,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        overflow: 'hidden',
                        padding: '2px',
                        boxSizing: 'border-box',
                      }}
                    >
                      {sh.text}
                    </div>
                  )}
                </foreignObject>

                {/* Selection bounding outline (hidden in print) */}
                {isSel && (
                  <rect
                    className="no-print"
                    x={-2}
                    y={-2}
                    width={sh.width + 4}
                    height={sh.height + 4}
                    fill="none"
                    stroke="#0775BF"
                    strokeWidth={1.25}
                    strokeDasharray={selectedItemIds.length > 1 ? '4,3' : undefined}
                    pointerEvents="none"
                  />
                )}

                {/* 8-handle resize + top rotation handle (only when single shape selected) */}
                {singleSelectedShape && singleSelectedShape.id === sh.id && !isEditing && (
                  <g className="no-print">
                    {/* Rotation stem & handle */}
                    <line
                      x1={sh.width / 2}
                      y1={-2}
                      x2={sh.width / 2}
                      y2={-20}
                      stroke="#0775BF"
                      strokeWidth={1.2}
                    />
                    <circle
                      cx={sh.width / 2}
                      cy={-22}
                      r={5}
                      fill="#FFFFFF"
                      stroke="#0775BF"
                      strokeWidth={1.6}
                      style={{ cursor: 'grab' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = { kind: 'rotate_shape', shapeId: sh.id, cx, cy };
                      }}
                    />
                    {HANDLES.map((h) => (
                      <rect
                        key={h.dir}
                        x={h.fx * sh.width - 4}
                        y={h.fy * sh.height - 4}
                        width={8}
                        height={8}
                        rx={1.5}
                        fill="#FFFFFF"
                        stroke="#0775BF"
                        strokeWidth={1.5}
                        style={{ cursor: h.cursor }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const pt = toCanvasCoords(e.clientX, e.clientY);
                          dragRef.current = {
                            kind: 'resize_shape',
                            shapeId: sh.id,
                            dir: h.dir,
                            startX: pt.x,
                            startY: pt.y,
                            orig: { x: sh.x, y: sh.y, width: sh.width, height: sh.height },
                          };
                        }}
                      />
                    ))}
                  </g>
                )}
              </g>
            );
          })}

          {/* 2. Render Connectors & Arrows */}
          {activeBlock.connectors.map((c) => {
            const isSel = isBlockSelected && selectedSet.has(c.id);
            const pts = computeConnectorPolyline(c, activeBlock.shapes);
            const ptsStr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
            const mid = getConnectorMidpoint(pts);
            const strokePx = Math.max(1.2, (c.strokeWidthPt || 2.0) * 1.333);
            const dashArr = strokeDashToSvgArray(c.strokeDash || 'solid', strokePx);
            const pStart = pts[0];
            const pEnd = pts[pts.length - 1];
            const isEditingLbl = editingConnId === c.id;
            const lblText = (c.label || '').trim();
            const pillW = Math.max(44, Math.min(180, lblText.length * 13 + 16));

            return (
              <g key={c.id}>
                {/* Wide invisible hit target */}
                <polyline
                  points={ptsStr}
                  fill="none"
                  stroke="rgba(0,0,0,0.001)"
                  strokeWidth={14}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    onSelectBlock();
                    containerRef.current?.focus();
                    if (editingShapeId || editingConnId) commitInlineTextEdit();
                    const nextSelected = e.shiftKey
                      ? selectedSet.has(c.id)
                        ? selectedItemIds.filter((id) => id !== c.id)
                        : [...selectedItemIds, c.id]
                      : [c.id];
                    onSelectItems(nextSelected);
                    const pt = toCanvasCoords(e.clientX, e.clientY);
                    dragRef.current = {
                      kind: 'move_shapes',
                      startX: pt.x,
                      startY: pt.y,
                      origShapes: {},
                      origConns: { [c.id]: { x1: pStart.x, y1: pStart.y, x2: pEnd.x, y2: pEnd.y } },
                    };
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectBlock();
                    onSelectItems([c.id]);
                    setEditingShapeId(null);
                    setEditingConnId(c.id);
                    setEditingText(c.label || '');
                  }}
                />
                {/* Visible connector polyline */}
                <polyline
                  points={ptsStr}
                  fill="none"
                  stroke={c.strokeColor || '#0775BF'}
                  strokeWidth={strokePx}
                  strokeDasharray={dashArr}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  markerStart={c.startArrow !== 'none' ? `url(#m-start-${block.id}-${c.id})` : undefined}
                  markerEnd={c.endArrow !== 'none' ? `url(#m-end-${block.id}-${c.id})` : undefined}
                  pointerEvents="none"
                />

                {/* Midpoint label pill or inline editor */}
                {isEditingLbl ? (
                  <foreignObject
                    x={mid.x - 56}
                    y={mid.y - 14}
                    width={112}
                    height={28}
                    className="no-print"
                  >
                    <input
                      autoFocus
                      type="text"
                      value={editingText}
                      placeholder={isEn ? 'Label...' : '線段標籤...'}
                      onCompositionStart={() => {
                        isComposingRef.current = true;
                      }}
                      onCompositionEnd={() => {
                        isComposingRef.current = false;
                      }}
                      onChange={(e) => setEditingText(e.target.value)}
                      onBlur={commitInlineTextEdit}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if ((e.key === 'Enter' || e.key === 'Escape') && !isComposingRef.current) {
                          commitInlineTextEdit();
                        }
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{
                        width: '100%',
                        height: '24px',
                        border: '1px solid #0775BF',
                        borderRadius: '4px',
                        background: '#FFFFFF',
                        fontSize: '9.5pt',
                        textAlign: 'center',
                        padding: '0 4px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </foreignObject>
                ) : lblText ? (
                  <g
                    style={{ cursor: 'text' }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onSelectBlock();
                      onSelectItems([c.id]);
                      setEditingShapeId(null);
                      setEditingConnId(c.id);
                      setEditingText(c.label || '');
                    }}
                  >
                    <rect
                      x={mid.x - pillW / 2}
                      y={mid.y - 10}
                      width={pillW}
                      height={20}
                      rx={4}
                      fill="#FFFFFF"
                      stroke="#E2E8F0"
                      strokeWidth={0.8}
                    />
                    <text
                      x={mid.x}
                      y={mid.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontFamily={`'${c.labelFontFamily || 'Microsoft JhengHei'}', sans-serif`}
                      fontSize={`${c.labelFontSizePt || 9.5}pt`}
                      fill={c.labelColor || '#1E293B'}
                    >
                      {lblText}
                    </text>
                  </g>
                ) : null}

                {/* Selected connector endpoint handles */}
                {isSel && (
                  <g className="no-print">
                    <circle
                      cx={pStart.x}
                      cy={pStart.y}
                      r={5.5}
                      fill={c.fromShapeId ? '#0775BF' : '#FFFFFF'}
                      stroke="#0775BF"
                      strokeWidth={2}
                      style={{ cursor: 'crosshair' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = { kind: 'drag_conn_end', connId: c.id, end: 'start' };
                      }}
                    />
                    <circle
                      cx={pEnd.x}
                      cy={pEnd.y}
                      r={5.5}
                      fill={c.toShapeId ? '#0775BF' : '#FFFFFF'}
                      stroke="#0775BF"
                      strokeWidth={2}
                      style={{ cursor: 'crosshair' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = { kind: 'drag_conn_end', connId: c.id, end: 'end' };
                      }}
                    />
                  </g>
                )}
              </g>
            );
          })}

          {/* 3. Magnetic 4-point snap anchor indicators when dragging a connector endpoint */}
          {showAnchors && (
            <g className="no-print" pointerEvents="none">
              {activeBlock.shapes.map((sh) =>
                getAllShapePorts(sh).map((p) => {
                  const isHit =
                    snapHighlight &&
                    snapHighlight.shapeId === sh.id &&
                    snapHighlight.port === p.port;
                  return (
                    <circle
                      key={`port-${sh.id}-${p.port}`}
                      cx={p.x}
                      cy={p.y}
                      r={isHit ? 6.5 : 4}
                      fill={isHit ? '#0775BF' : '#FFFFFF'}
                      stroke="#0775BF"
                      strokeWidth={isHit ? 2.5 : 1.5}
                    />
                  );
                })
              )}
            </g>
          )}

          {/* 4. Smart Alignment Guide Lines */}
          {guides.length > 0 && (
            <g className="no-print" pointerEvents="none">
              {guides.map((g, idx) =>
                g.orientation === 'v' ? (
                  <line
                    key={`gv-${idx}`}
                    x1={g.pos}
                    y1={0}
                    x2={g.pos}
                    y2={activeBlock.heightPx || 260}
                    stroke="#0775BF"
                    strokeWidth={1}
                    strokeDasharray="4,3"
                  />
                ) : (
                  <line
                    key={`gh-${idx}`}
                    x1={0}
                    y1={g.pos}
                    x2={activeBlock.widthPx || 560}
                    y2={g.pos}
                    stroke="#0775BF"
                    strokeWidth={1}
                    strokeDasharray="4,3"
                  />
                )
              )}
            </g>
          )}

          {/* 5. Marquee multi-select box */}
          {marqueeRect && (
            <rect
              className="no-print"
              x={marqueeRect.x}
              y={marqueeRect.y}
              width={marqueeRect.w}
              height={marqueeRect.h}
              fill="rgba(7, 117, 191, 0.12)"
              stroke="#0775BF"
              strokeWidth={1}
              strokeDasharray="4,3"
              pointerEvents="none"
            />
          )}
        </svg>

        {/* Bottom height resize bar when canvas is selected */}
        {isBlockSelected && (
          <div
            className="drawing-canvas-height-handle no-print"
            title={isEn ? 'Drag to adjust canvas height' : '上下拖曳調整畫布高度'}
            onPointerDown={(e) => {
              e.stopPropagation();
              dragRef.current = {
                kind: 'resize_canvas_height',
                startClientY: e.clientY,
                origHeight: activeBlock.heightPx || 260,
              };
            }}
          />
        )}
      </div>

      {/* Optional figure caption */}
      {(activeBlock.caption || isBlockSelected) && (
        <input
          type="text"
          className={`drawing-canvas-caption ${!activeBlock.caption ? 'no-print' : ''}`}
          style={{ width: `${effectiveW}px` }}
          value={activeBlock.caption || ''}
          placeholder={isEn ? 'Add diagram caption (optional)...' : '輸入圖表說明文字（選填）...'}
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) => onChangeBlock({ ...activeBlock, caption: e.target.value })}
        />
      )}
    </div>
  );
};
