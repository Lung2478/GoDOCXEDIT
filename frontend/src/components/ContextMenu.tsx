import React, { useEffect, useRef } from 'react';
import {
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Plus,
  Table,
  Code2,
  Copy,
  ArrowUp,
  ArrowDown,
  Trash2,
  Scissors,
} from 'lucide-react';
import { CalloutVariant, Lang, SafeFontName, TextAlign } from '../types';
import {
  FONT_SIZE_PRESETS,
  HIGHLIGHT_COLOR_PALETTE,
  SAFE_FONTS,
  TEXT_COLOR_PALETTE,
} from '../utils/compatChecker';

interface ContextMenuProps {
  lang: Lang;
  x: number;
  y: number;
  currentFont: SafeFontName;
  currentFontSize: number;
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
  currentAlign: TextAlign;
  onClose: () => void;
  onChangeFont: (font: SafeFontName) => void;
  onChangeFontSize: (sizePt: number) => void;
  onToggleFormat: (prop: 'bold' | 'italic' | 'underline') => void;
  onChangeAlign: (align: TextAlign) => void;
  onChangeColor: (hex: string) => void;
  onChangeHighlight: (hex: string | null) => void;
  onInsertParagraphBelow: () => void;
  onInsertTable: () => void;
  onInsertCallout: (variant: CalloutVariant) => void;
  onInsertPageBreak: () => void;
  onInsertSectionBreak: () => void;
  onDuplicateBlock: () => void;
  onMoveBlock: (dir: -1 | 1) => void;
  onDeleteBlock: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  lang,
  x,
  y,
  currentFont,
  currentFontSize,
  isBold,
  isItalic,
  isUnderline,
  currentAlign,
  onClose,
  onChangeFont,
  onChangeFontSize,
  onToggleFormat,
  onChangeAlign,
  onChangeColor,
  onChangeHighlight,
  onInsertParagraphBelow,
  onInsertTable,
  onInsertCallout,
  onInsertPageBreak,
  onInsertSectionBreak,
  onDuplicateBlock,
  onMoveBlock,
  onDeleteBlock,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  // Viewport collision clamping
  const clampedX = Math.max(12, Math.min(x, window.innerWidth - 310));
  const clampedY = Math.max(12, Math.min(y, window.innerHeight - 380));

  return (
    <div
      className="ms-office-context-wrapper"
      ref={menuRef}
      style={{ left: `${clampedX}px`, top: `${clampedY}px` }}
      onMouseDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (tag !== 'SELECT' && tag !== 'OPTION' && tag !== 'INPUT') {
          e.preventDefault();
        }
      }}
    >
      {/* Top Tier: MS Office Floating Mini Formatting Toolbar */}
      <div className="context-mini-toolbar">
        <div className="mini-toolbar-row">
          <select
            className="mini-select font"
            value={currentFont}
            onChange={(e) => onChangeFont(e.target.value as SafeFontName)}
          >
            {SAFE_FONTS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <select
            className="mini-select size"
            value={currentFontSize}
            onChange={(e) => onChangeFontSize(Number(e.target.value))}
          >
            {FONT_SIZE_PRESETS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`mini-btn ${isBold ? 'active' : ''}`}
            onClick={() => onToggleFormat('bold')}
            title="Bold"
          >
            <Bold size={13} />
          </button>
          <button
            type="button"
            className={`mini-btn ${isItalic ? 'active' : ''}`}
            onClick={() => onToggleFormat('italic')}
            title="Italic"
          >
            <Italic size={13} />
          </button>
          <button
            type="button"
            className={`mini-btn ${isUnderline ? 'active' : ''}`}
            onClick={() => onToggleFormat('underline')}
            title="Underline"
          >
            <Underline size={13} />
          </button>
        </div>

        <div className="mini-toolbar-row">
          <button
            type="button"
            className={`mini-btn ${currentAlign === 'left' ? 'active' : ''}`}
            onClick={() => onChangeAlign('left')}
          >
            <AlignLeft size={13} />
          </button>
          <button
            type="button"
            className={`mini-btn ${currentAlign === 'center' ? 'active' : ''}`}
            onClick={() => onChangeAlign('center')}
          >
            <AlignCenter size={13} />
          </button>
          <button
            type="button"
            className={`mini-btn ${currentAlign === 'right' ? 'active' : ''}`}
            onClick={() => onChangeAlign('right')}
          >
            <AlignRight size={13} />
          </button>
          <button
            type="button"
            className={`mini-btn ${currentAlign === 'justify' ? 'active' : ''}`}
            onClick={() => onChangeAlign('justify')}
          >
            <AlignJustify size={13} />
          </button>
          <div className="mini-sep" />
          {TEXT_COLOR_PALETTE.slice(0, 5).map((c) => (
            <button
              key={c.hex}
              type="button"
              className="mini-color-dot"
              style={{ backgroundColor: c.hex }}
              title={lang === 'zh' ? c.labelZh : c.labelEn}
              onClick={() => onChangeColor(c.hex)}
            />
          ))}
          <div className="mini-sep" />
          {HIGHLIGHT_COLOR_PALETTE.slice(1, 4).map((hl) => (
            <button
              key={hl.hex || 'none'}
              type="button"
              className="mini-color-dot square"
              style={{ backgroundColor: hl.hex || 'transparent' }}
              title={lang === 'zh' ? hl.labelZh : hl.labelEn}
              onClick={() => onChangeHighlight(hl.hex)}
            />
          ))}
        </div>
      </div>

      {/* Bottom Tier: Standard Context Action Menu */}
      <div className="context-action-menu">
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onInsertParagraphBelow();
            onClose();
          }}
        >
          <Plus size={14} />
          <span>{lang === 'zh' ? '在下方新增段落' : 'Insert Paragraph Below'}</span>
        </button>
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onInsertTable();
            onClose();
          }}
        >
          <Table size={14} />
          <span>{lang === 'zh' ? '插入 3×3 原生表格' : 'Insert 3×3 Table'}</span>
        </button>
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onInsertCallout('info');
            onClose();
          }}
        >
          <Code2 size={14} />
          <span>{lang === 'zh' ? '插入商務底色提示框' : 'Insert Business Callout Box'}</span>
        </button>
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onInsertPageBreak();
            onClose();
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 9V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5" />
            <line x1="2" y1="12" x2="6" y2="12" />
            <line x1="10" y1="12" x2="14" y2="12" />
            <line x1="18" y1="12" x2="22" y2="12" />
            <path d="M5 15v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
          </svg>
          <span>{lang === 'zh' ? '插入分頁符號 (Ctrl+Enter)' : 'Insert Page Break'}</span>
        </button>
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onInsertSectionBreak();
            onClose();
          }}
        >
          <Scissors size={14} />
          <span>
            {lang === 'zh'
              ? '插入分節符號：下一頁 (獨立直向／橫向)'
              : 'Insert Section Break: Next Page'}
          </span>
        </button>

        <div className="dropdown-sep" />

        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onDuplicateBlock();
            onClose();
          }}
        >
          <Copy size={14} />
          <span>{lang === 'zh' ? '複製此區塊' : 'Duplicate Block'}</span>
        </button>
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onMoveBlock(-1);
            onClose();
          }}
        >
          <ArrowUp size={14} />
          <span>{lang === 'zh' ? '將區塊上移' : 'Move Block Up'}</span>
        </button>
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            onMoveBlock(1);
            onClose();
          }}
        >
          <ArrowDown size={14} />
          <span>{lang === 'zh' ? '將區塊下移' : 'Move Block Down'}</span>
        </button>
        <button
          type="button"
          className="ctx-menu-item danger"
          onClick={() => {
            onDeleteBlock();
            onClose();
          }}
        >
          <Trash2 size={14} />
          <span>{lang === 'zh' ? '刪除此區塊' : 'Delete Block'}</span>
        </button>
      </div>
    </div>
  );
};
