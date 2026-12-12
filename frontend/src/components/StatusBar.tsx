import React, { useMemo, useRef, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Minus,
  Plus,
  Maximize2,
  FileCheck2,
  Ruler,
} from 'lucide-react';
import { DocumentModel, Lang } from '../types';
import { computeDocumentStats } from '../utils/docAst';

interface StatusBarProps {
  lang: Lang;
  doc: DocumentModel;
  zoom: number;
  showRuler: boolean;
  isDirty: boolean;
  wasNormalizedOnImport: boolean;
  statusMessage: string;
  onZoomChange: (newZoom: number) => void;
  onToggleRuler: () => void;
  onOpenCompatInspector: () => void;
}

const supportsAnchorPositioning = (): boolean =>
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('position-area', 'block-start');

export const StatusBar: React.FC<StatusBarProps> = ({
  lang,
  doc,
  zoom,
  showRuler,
  isDirty,
  wasNormalizedOnImport,
  statusMessage,
  onZoomChange,
  onToggleRuler,
  onOpenCompatInspector,
}) => {
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const zoomTriggerRef = useRef<HTMLButtonElement>(null);
  const zoomPopoverRef = useRef<HTMLDivElement>(null);
  const stats = useMemo(() => computeDocumentStats(doc), [doc]);
  const { pageSetup, notices } = doc;

  const closeZoomPopover = () => {
    const el = zoomPopoverRef.current;
    if (el && el.matches(':popover-open')) {
      el.hidePopover();
    }
  };

  const handleZoomPopoverToggle = (e: React.ToggleEvent<HTMLDivElement>) => {
    const nextState = (e.nativeEvent as Event & { newState?: string }).newState;
    const isOpen = nextState === 'open';
    setShowZoomMenu(isOpen);

    if (isOpen && !supportsAnchorPositioning() && zoomTriggerRef.current && zoomPopoverRef.current) {
      const rect = zoomTriggerRef.current.getBoundingClientRect();
      const pop = zoomPopoverRef.current;
      const popW = pop.offsetWidth || 72;
      const popH = pop.offsetHeight || 220;
      const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.right - popW));
      const top = Math.max(8, rect.top - popH - 6);
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    }
  };

  return (
    <footer className="bottom-status-bar">
      <div className="status-left-items">
        <button
          type="button"
          className={`status-compat-pill ${notices.length > 0 ? 'has-notices' : 'clean'}`}
          onClick={onOpenCompatInspector}
          aria-label={
            lang === 'zh'
              ? '開啟雙平台相容性診斷面板'
              : 'Open Word and Google Docs Compatibility Diagnostics'
          }
          title={
            lang === 'zh'
              ? '點擊檢視 Microsoft Word ∩ Google Docs 相容性診斷面板'
              : 'Click to open Word ∩ Google Docs Compatibility Diagnostics'
          }
        >
          {notices.length > 0 ? <AlertTriangle size={13} /> : <ShieldCheck size={13} />}
          <span>
            {notices.length > 0
              ? lang === 'zh'
                ? `已自動正規化 ${notices.length} 項跨平台差異`
                : `${notices.length} Normalized Notice(s)`
              : lang === 'zh'
              ? 'Word ∩ Google Docs 100% 相容'
              : 'Word ∩ Google Docs 100% Verified'}
          </span>
        </button>

        {wasNormalizedOnImport && isDirty && (
          <span className="status-protection-pill">
            {lang === 'zh'
              ? '非覆寫保護中 (按 Ctrl+S 儲存)'
              : 'Non-Overwrite Protected (Press Ctrl+S)'}
          </span>
        )}

        <span className="status-sep">|</span>

        <span className="status-stat-item">
          {lang === 'zh'
            ? `預估 ${stats.estimatedPages} 頁`
            : `Est. ${stats.estimatedPages} Page(s)`}
        </span>
        <span className="status-stat-item">
          {lang === 'zh' ? `${stats.words} 字詞` : `${stats.words} Words`}
        </span>
        <span className="status-stat-item">
          {lang === 'zh' ? `${stats.chars} 字元` : `${stats.chars} Chars`}
        </span>
        <span className="status-stat-item">
          {pageSetup.viewMode === 'paged'
            ? `${pageSetup.paperSize} (${pageSetup.columns}${lang === 'zh' ? '欄' : 'C'})`
            : lang === 'zh'
            ? '無分頁連續模式'
            : 'Pageless Mode'}
        </span>

        {statusMessage && (
          <>
            <span className="status-sep">|</span>
            <span className="status-toast-msg">
              <FileCheck2 size={12} />
              <span>{statusMessage}</span>
            </span>
          </>
        )}
      </div>

      {/* Center / Right Ruler Toggle & Zoom Controller (25% ~ 200%) */}
      <div className="status-right-zoom">
        <button
          type="button"
          className={`status-ruler-toggle-btn ${
            showRuler && pageSetup.viewMode === 'paged' ? 'active' : ''
          }`}
          aria-pressed={showRuler && pageSetup.viewMode === 'paged'}
          onClick={onToggleRuler}
          disabled={pageSetup.viewMode !== 'paged'}
          title={
            pageSetup.viewMode !== 'paged'
              ? lang === 'zh'
                ? '無分頁模式下自動隱藏尺規（切換回整頁模式即可使用）'
                : 'Ruler is hidden in Pageless mode (switch to Pages mode)'
              : showRuler
              ? lang === 'zh'
                ? '隱藏水平尺規 (公分)'
                : 'Hide Horizontal Ruler (cm)'
              : lang === 'zh'
              ? '顯示水平尺規 (公分)'
              : 'Show Horizontal Ruler (cm)'
          }
        >
          <Ruler size={12} />
          <span>{lang === 'zh' ? '尺規' : 'Ruler'}</span>
        </button>

        <span className="status-sep">|</span>

        <button
          type="button"
          className="zoom-step-btn"
          onClick={() => onZoomChange(Math.max(25, zoom - 10))}
          aria-label={lang === 'zh' ? '縮小畫布 (-10%)' : 'Zoom Out (-10%)'}
          title={lang === 'zh' ? '縮小畫布 (-10%)' : 'Zoom Out (-10%)'}
        >
          <Minus size={13} />
        </button>

        <input
          type="range"
          className="zoom-slider"
          aria-label={lang === 'zh' ? '畫布縮放比例' : 'Canvas Zoom Level'}
          min={25}
          max={200}
          step={5}
          value={zoom}
          onChange={(e) => onZoomChange(Number(e.target.value))}
          title={lang === 'zh' ? '畫布縮放比例 (Ctrl + 滾輪)' : 'Canvas Zoom (Ctrl + Wheel)'}
        />

        <button
          type="button"
          className="zoom-step-btn"
          onClick={() => onZoomChange(Math.min(200, zoom + 10))}
          aria-label={lang === 'zh' ? '放大畫布 (+10%)' : 'Zoom In (+10%)'}
          title={lang === 'zh' ? '放大畫布 (+10%)' : 'Zoom In (+10%)'}
        >
          <Plus size={13} />
        </button>

        <div className="zoom-pct-anchor">
          <button
            ref={zoomTriggerRef}
            type="button"
            className="zoom-pct-btn anchor-status-zoom"
            popoverTarget="status-popover-zoom"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={showZoomMenu}
            aria-controls="status-popover-zoom"
            aria-label={lang === 'zh' ? `畫布縮放比例 ${zoom}%，開啟預設比例選單` : `Canvas zoom ${zoom}%, open presets`}
            onMouseDown={(e) => e.preventDefault()}
          >
            {zoom}%
          </button>
          <div
            ref={zoomPopoverRef}
            id="status-popover-zoom"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '縮放比例預設值' : 'Zoom Presets'}
            className="zoom-preset-popover"
            onToggle={handleZoomPopoverToggle}
            onMouseDown={(e) => e.preventDefault()}
          >
            {[50, 75, 90, 100, 125, 150, 175, 200].map((pct) => (
              <button
                key={pct}
                type="button"
                role="menuitem"
                className={`zoom-preset-item ${zoom === pct ? 'active' : ''}`}
                onClick={() => {
                  onZoomChange(pct);
                  closeZoomPopover();
                }}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="zoom-fit-btn"
          onClick={() => onZoomChange(100)}
          aria-label={lang === 'zh' ? '重設為 100% (Ctrl+0)' : 'Reset to 100% (Ctrl+0)'}
          title={lang === 'zh' ? '重設為 100% (Ctrl+0)' : 'Reset to 100% (Ctrl+0)'}
        >
          <Maximize2 size={12} />
          <span>Fit</span>
        </button>
      </div>
    </footer>
  );
};
