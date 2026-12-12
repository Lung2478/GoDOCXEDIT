import React, { useState, useRef } from 'react';
import {
  PanelLeft,
  PanelRight,
  FolderOpen,
  FilePlus,
  FileText,
  Save,
  Printer,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Superscript,
  Subscript,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Table,
  Image as ImageIcon,
  Code2,
  Columns,
  FileDown,
  Search,
  Sun,
  Moon,
  ChevronDown,
  SeparatorHorizontal,
  BookOpen,
  Eraser,
  Omega,
  Info,
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  Scissors,
  RotateCw,
  Stamp,
  ImagePlus,
  Ban,
  Shapes,
  MoveUpRight,
  LayoutGrid,
  Workflow,
} from 'lucide-react';
import {
  CalloutVariant,
  ConnectorPresetKind,
  DrawingShapeKind,
  Lang,
  ListType,
  PageOrientation,
  PageSetup,
  PaperSizeName,
  ParagraphStyleName,
  SafeFontName,
  TextAlign,
  ThemeMode,
} from '../types';
import { createDefaultWatermarkConfig } from '../utils/docAst';
import {
  buildShapeSvgPath,
  CONNECTOR_PRESETS,
  DRAWING_SHAPE_CATALOG,
} from '../utils/drawingGeometry';
import {
  CJK_SAFE_FONTS,
  FONT_SIZE_PRESETS,
  FORMULA_PRESETS,
  HIGHLIGHT_COLOR_PALETTE,
  LATIN_SAFE_FONTS,
  SAFE_FONT_LABELS,
  SAFE_FONT_SHORT_LABELS,
  SPECIAL_SYMBOL_GROUPS,
  TEXT_COLOR_PALETTE,
} from '../utils/compatChecker';

interface TopNavbarProps {
  lang: Lang;
  theme: ThemeMode;
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  autoSave: boolean;
  canUndo: boolean;
  canRedo: boolean;
  currentStyle: ParagraphStyleName;
  currentCjkFont: SafeFontName;
  currentLatinFont: SafeFontName;
  currentFontSize: number;
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
  isStrike: boolean;
  isSuperscript: boolean;
  isSubscript: boolean;
  currentColor: string;
  currentHighlight: string | null;
  currentAlign: TextAlign;
  currentListType: ListType;
  isBlockquote: boolean;
  pageSetup: PageSetup;
  activeSectionIndex: number;
  activeSectionOrientation: PageOrientation;
  onToggleSidebar: () => void;
  onToggleInspector: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onToggleAutoSave: () => void;
  onToggleSearch: () => void;
  onNewDoc: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onOpenQuickStartManual: () => void;
  onSave: () => void;
  onSaveAs: (ext?: string) => void;
  onExport: (fmt: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onChangeStyle: (style: ParagraphStyleName) => void;
  onChangeCjkFont: (font: SafeFontName) => void;
  onChangeLatinFont: (font: SafeFontName) => void;
  onChangeFontSize: (sizePt: number) => void;
  onToggleFormat: (
    prop: 'bold' | 'italic' | 'underline' | 'strike' | 'superscript' | 'subscript'
  ) => void;
  onChangeColor: (hex: string) => void;
  onChangeHighlight: (hex: string | null) => void;
  onClearFormatting: () => void;
  onChangeAlign: (align: TextAlign) => void;
  onChangeListType: (listType: ListType) => void;
  onToggleBlockquote: () => void;
  onInsertTable: (rows: number, cols: number) => void;
  onInsertCallout: (variant: CalloutVariant) => void;
  onInsertImage: () => void;
  onInsertDrawingShape: (kind: DrawingShapeKind) => void;
  onInsertDrawingConnector: (preset: ConnectorPresetKind) => void;
  onInsertBlankDrawingCanvas: () => void;
  onInsertFlowchartTemplate: () => void;
  onInsertSymbolOrFormula: (text: string) => void;
  onInsertToc: () => void;
  onInsertHr: () => void;
  onInsertPageBreak: () => void;
  onInsertSectionBreak: () => void;
  onToggleActiveSectionOrientation: () => void;
  onPickWatermarkImage: () => void;
  onOpenWatermarkInspector: () => void;
  onUpdatePageSetup: (patch: Partial<PageSetup>) => void;
}

type NavMenuName =
  | 'file'
  | 'color'
  | 'highlight'
  | 'table'
  | 'callout'
  | 'shapes'
  | 'connectors'
  | 'symbol'
  | 'watermark';

const supportsNavAnchorPositioning = (): boolean =>
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('position-area', 'block-end');

export const TopNavbar: React.FC<TopNavbarProps> = ({
  lang,
  theme,
  sidebarOpen,
  inspectorOpen,
  autoSave,
  canUndo,
  canRedo,
  currentStyle,
  currentCjkFont,
  currentLatinFont,
  currentFontSize,
  isBold,
  isItalic,
  isUnderline,
  isStrike,
  isSuperscript,
  isSubscript,
  currentColor,
  currentHighlight,
  currentAlign,
  currentListType,
  isBlockquote,
  pageSetup,
  activeSectionIndex,
  activeSectionOrientation,
  onToggleSidebar,
  onToggleInspector,
  onToggleTheme,
  onToggleLang,
  onToggleAutoSave,
  onToggleSearch,
  onNewDoc,
  onOpenFile,
  onOpenFolder,
  onOpenQuickStartManual,
  onSave,
  onSaveAs,
  onExport,
  onUndo,
  onRedo,
  onChangeStyle,
  onChangeCjkFont,
  onChangeLatinFont,
  onChangeFontSize,
  onToggleFormat,
  onChangeColor,
  onChangeHighlight,
  onClearFormatting,
  onChangeAlign,
  onChangeListType,
  onToggleBlockquote,
  onInsertTable,
  onInsertCallout,
  onInsertImage,
  onInsertDrawingShape,
  onInsertDrawingConnector,
  onInsertBlankDrawingCanvas,
  onInsertFlowchartTemplate,
  onInsertSymbolOrFormula,
  onInsertToc,
  onInsertHr,
  onInsertPageBreak,
  onInsertSectionBreak,
  onToggleActiveSectionOrientation,
  onPickWatermarkImage,
  onOpenWatermarkInspector,
  onUpdatePageSetup,
}) => {
  const [openMenu, setOpenMenu] = useState<NavMenuName | null>(null);
  const currentWatermark = pageSetup.watermark || createDefaultWatermarkConfig();
  const [hoverTable, setHoverTable] = useState<{ r: number; c: number }>({ r: 3, c: 3 });
  const navRef = useRef<HTMLElement>(null);
  const popoverRefs = useRef<Partial<Record<NavMenuName, HTMLDivElement | null>>>({});
  const triggerRefs = useRef<Partial<Record<NavMenuName, HTMLButtonElement | null>>>({});

  const closeMenu = (name?: NavMenuName) => {
    const target = name || openMenu;
    if (target) {
      const el = popoverRefs.current[target];
      if (el && el.matches(':popover-open')) {
        el.hidePopover();
      }
    } else {
      (Object.values(popoverRefs.current) as Array<HTMLDivElement | null>).forEach((el) => {
        if (el && el.matches(':popover-open')) {
          el.hidePopover();
        }
      });
    }
    setOpenMenu(null);
  };

  const handlePopoverToggle =
    (name: NavMenuName) => (e: React.ToggleEvent<HTMLDivElement>) => {
      const nextState = (e.nativeEvent as Event & { newState?: string }).newState;
      const isOpen = nextState === 'open';
      if (isOpen) {
        setOpenMenu(name);
        if (!supportsNavAnchorPositioning()) {
          const trigger = triggerRefs.current[name];
          const panel = popoverRefs.current[name];
          if (trigger && panel) {
            const rect = trigger.getBoundingClientRect();
            const panelW = panel.offsetWidth || 260;
            const panelH = panel.offsetHeight || 260;
            const left = Math.max(8, Math.min(window.innerWidth - panelW - 8, rect.left));
            const top =
              rect.bottom + 6 + panelH <= window.innerHeight - 8
                ? rect.bottom + 6
                : Math.max(8, rect.top - panelH - 6);
            panel.style.left = `${Math.round(left)}px`;
            panel.style.top = `${Math.round(top)}px`;
          }
        }
      } else {
        setOpenMenu((prev) => (prev === name ? null : prev));
      }
    };

  return (
    <header
      className="top-navbar"
      ref={navRef}
      onMouseDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (tag !== 'SELECT' && tag !== 'OPTION' && tag !== 'INPUT') {
          e.preventDefault();
        }
      }}
    >
      <div className="nav-group-left">
        {/* Container 1: Brand Badge + Sidebar Toggle + File Menu + Quick Save + History + Style/Font/Size */}
        <div className="nav-group">
          <div className="brand-logo" title="GoDOCXEDIT — Microsoft Word & Google Docs 100% Compatible Editor">
            <div className="logo-box">
              <div className="logo-de">DX</div>
              <div className="logo-icon">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="8" y1="13" x2="16" y2="13" />
                  <line x1="8" y1="17" x2="13" y2="17" />
                </svg>
              </div>
            </div>
            <div className="logo-text">
              Go<span className="highlight">DOCXEDIT</span>
            </div>
          </div>

          <button
            type="button"
            className={`tool-btn ${sidebarOpen ? 'active' : ''}`}
            aria-pressed={sidebarOpen}
            aria-label={lang === 'zh' ? '切換左側導覽欄' : 'Toggle Left Sidebar'}
            onClick={onToggleSidebar}
            title={lang === 'zh' ? '切換左側導覽欄' : 'Toggle Left Sidebar'}
          >
            <PanelLeft size={16} />
          </button>

          <div className="toolbar-divider" />

          {/* File Dropdown Menu */}
          <div className="dropdown-anchor">
            <button
              ref={(el) => {
                triggerRefs.current.file = el;
              }}
              type="button"
              className={`file-menu-trigger anchor-nav-file ${openMenu === 'file' ? 'active' : ''}`}
              popoverTarget="nav-popover-file"
              popoverTargetAction="toggle"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'file'}
              aria-controls="nav-popover-file"
            >
              <FolderOpen size={15} />
              <span>{lang === 'zh' ? '檔案' : 'File'}</span>
              <ChevronDown size={13} />
            </button>

            <div
              ref={(el) => {
                popoverRefs.current.file = el;
              }}
              id="nav-popover-file"
              popover="auto"
              role="menu"
              aria-label={lang === 'zh' ? '檔案選單' : 'File Menu'}
              className="dropdown-panel file-dropdown-panel popover-nav-file"
              onToggle={handlePopoverToggle('file')}
              onMouseDown={(e) => e.preventDefault()}
            >
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onNewDoc();
                  }}
                >
                  <FilePlus size={15} />
                  <span>{lang === 'zh' ? '新增空白文件 (.docx)' : 'New Document (.docx)'}</span>
                  <kbd>Ctrl+N</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onOpenFile();
                  }}
                >
                  <FileText size={15} />
                  <span>
                    {lang === 'zh'
                      ? '開啟檔案 (.docx/.odt/.rtf/.html/.txt/.md)...'
                      : 'Open File (.docx/.odt/.rtf/.html/.txt/.md)...'}
                  </span>
                  <kbd>Ctrl+O</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onOpenFolder();
                  }}
                >
                  <FolderOpen size={15} />
                  <span>{lang === 'zh' ? '開啟工作區資料夾...' : 'Open Workspace Folder...'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onOpenQuickStartManual();
                  }}
                >
                  <BookOpen size={15} />
                  <span>
                    {lang === 'zh'
                      ? '開啟快速入門手冊 (.docx)'
                      : 'Open Quick Start Manual (.docx)'}
                  </span>
                </button>

                <div className="dropdown-sep" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onSave();
                  }}
                >
                  <Save size={15} />
                  <span>{lang === 'zh' ? '儲存檔案 (.docx)' : 'Save (.docx)'}</span>
                  <kbd>Ctrl+S</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onSaveAs('docx');
                  }}
                >
                  <FileDown size={15} />
                  <span>{lang === 'zh' ? '另存新檔 (.docx)...' : 'Save As (.docx)...'}</span>
                  <kbd>Ctrl+Shift+S</kbd>
                </button>

                <div className="dropdown-sep" role="separator" />
                <div className="dropdown-section-label">
                  {lang === 'zh'
                    ? '雙平台相容匯出 (Word ∩ Google Docs Export)'
                    : 'Cross-Platform Export (Word ∩ Google Docs)'}
                </div>

                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onExport('pdf');
                  }}
                >
                  <Printer size={15} />
                  <span>{lang === 'zh' ? '匯出為 PDF 文件 (.pdf)' : 'Export as PDF (.pdf)'}</span>
                  <kbd>Ctrl+P</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onExport('odt');
                  }}
                >
                  <FileDown size={15} />
                  <span>{lang === 'zh' ? '匯出為 OpenDocument (.odt)' : 'Export as OpenDocument (.odt)'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onExport('rtf');
                  }}
                >
                  <FileDown size={15} />
                  <span>{lang === 'zh' ? '匯出為 RTF 富文本 (.rtf)' : 'Export as Rich Text (.rtf)'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onExport('html');
                  }}
                >
                  <FileDown size={15} />
                  <span>{lang === 'zh' ? '匯出為離線網頁 (.html)' : 'Export as Offline HTML (.html)'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onExport('md');
                  }}
                >
                  <FileDown size={15} />
                  <span>{lang === 'zh' ? '匯出為 Markdown (.md)' : 'Export as Markdown (.md)'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('file');
                    onExport('txt');
                  }}
                >
                  <FileDown size={15} />
                  <span>{lang === 'zh' ? '匯出為純文字 (.txt)' : 'Export as Plain Text (.txt)'}</span>
                </button>
            </div>
          </div>

          <button
            type="button"
            className="tool-btn"
            aria-label={lang === 'zh' ? '快速儲存 (Ctrl+S)' : 'Quick Save (Ctrl+S)'}
            onClick={onSave}
            title={lang === 'zh' ? '快速儲存 (Ctrl+S)' : 'Quick Save (Ctrl+S)'}
          >
            <Save size={16} />
          </button>

          <div className="toolbar-divider" />

          {/* History */}
          <button
            type="button"
            className="tool-btn"
            disabled={!canUndo}
            aria-label={lang === 'zh' ? '復原 (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
            onClick={onUndo}
            title={lang === 'zh' ? '復原 (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="tool-btn"
            disabled={!canRedo}
            aria-label={lang === 'zh' ? '重做 (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
            onClick={onRedo}
            title={lang === 'zh' ? '重做 (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
          >
            <Redo2 size={15} />
          </button>

          <div className="toolbar-divider" />

          {/* Paragraph Style Select */}
          <select
            className="toolbar-select style-select"
            aria-label={lang === 'zh' ? '段落樣式' : 'Paragraph Style'}
            value={currentStyle}
            onChange={(e) => onChangeStyle(e.target.value as ParagraphStyleName)}
            title={lang === 'zh' ? '段落樣式 (Word ∩ Google Docs)' : 'Paragraph Style'}
          >
            <option value="Normal">{lang === 'zh' ? '內文 (Normal)' : 'Normal Text'}</option>
            <option value="Title">{lang === 'zh' ? '文件主標題 (Title)' : 'Document Title'}</option>
            <option value="Subtitle">{lang === 'zh' ? '副標題 (Subtitle)' : 'Subtitle'}</option>
            <option value="Heading 1">{lang === 'zh' ? '標題 1 (Heading 1)' : 'Heading 1'}</option>
            <option value="Heading 2">{lang === 'zh' ? '標題 2 (Heading 2)' : 'Heading 2'}</option>
            <option value="Heading 3">{lang === 'zh' ? '標題 3 (Heading 3)' : 'Heading 3'}</option>
            <option value="Heading 4">{lang === 'zh' ? '標題 4 (Heading 4)' : 'Heading 4'}</option>
          </select>

          {/* Dual-Script Safe Fonts Selects: CJK (Chinese) + Latin (English/ASCII) */}
          <select
            className="toolbar-select font-select font-select-cjk"
            aria-label={lang === 'zh' ? '中文字型' : 'Chinese / CJK Font'}
            value={currentCjkFont}
            onChange={(e) => onChangeCjkFont(e.target.value as SafeFontName)}
            title={
              lang === 'zh'
                ? '中文字型（僅套用至中文字元與全形標點）'
                : 'Chinese / CJK Font (applies to CJK characters)'
            }
          >
            <optgroup label={lang === 'zh' ? '繁體中文安全字型 (CJK)' : 'CJK Safe Fonts'}>
              {CJK_SAFE_FONTS.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {lang === 'zh' ? `中：${SAFE_FONT_SHORT_LABELS[f].zh}` : `CJK: ${SAFE_FONT_SHORT_LABELS[f].en}`}
                </option>
              ))}
            </optgroup>
            <optgroup label={lang === 'zh' ? '西文安全字型 (Western)' : 'Western Safe Fonts'}>
              {LATIN_SAFE_FONTS.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {lang === 'zh' ? `中：${SAFE_FONT_SHORT_LABELS[f].zh}` : `CJK: ${SAFE_FONT_SHORT_LABELS[f].en}`}
                </option>
              ))}
            </optgroup>
          </select>

          <select
            className="toolbar-select font-select font-select-latin"
            aria-label={lang === 'zh' ? '英文字型' : 'English / ASCII Font'}
            value={currentLatinFont}
            onChange={(e) => onChangeLatinFont(e.target.value as SafeFontName)}
            title={
              lang === 'zh'
                ? '英文字型（僅套用至英文字母、數字與半形符號）'
                : 'English / ASCII Font (applies to Latin letters & numbers)'
            }
          >
            <optgroup label={lang === 'zh' ? '西文安全字型 (Western)' : 'Western Safe Fonts'}>
              {LATIN_SAFE_FONTS.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {`EN：${SAFE_FONT_LABELS[f].en.split(' (')[0]}`}
                </option>
              ))}
            </optgroup>
            <optgroup label={lang === 'zh' ? '繁體中文安全字型 (CJK)' : 'CJK Safe Fonts'}>
              {CJK_SAFE_FONTS.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {lang === 'zh' ? `EN：${SAFE_FONT_SHORT_LABELS[f].zh}` : `EN: ${SAFE_FONT_SHORT_LABELS[f].en}`}
                </option>
              ))}
            </optgroup>
          </select>

          {/* Font Size Select */}
          <select
            className="toolbar-select size-select"
            aria-label={lang === 'zh' ? '字級大小 (pt)' : 'Font Size (pt)'}
            value={currentFontSize}
            onChange={(e) => onChangeFontSize(Number(e.target.value))}
            title={lang === 'zh' ? '字級大小 (pt)' : 'Font Size (pt)'}
          >
            {FONT_SIZE_PRESETS.map((sz) => (
              <option key={sz} value={sz}>
                {sz} pt
              </option>
            ))}
          </select>
        </div>

        {/* Container 2: Inline Styles + Alignment + Lists & Blockquote */}
        <div className="nav-group">
          <div className="toolbar-divider" />

          {/* Inline Styles: B / I / U / S / Sup / Sub */}
        <button
          type="button"
          className={`tool-btn ${isBold ? 'active' : ''}`}
          aria-pressed={isBold}
          aria-label={lang === 'zh' ? '粗體 (Ctrl+B)' : 'Bold (Ctrl+B)'}
          onClick={() => onToggleFormat('bold')}
          title={lang === 'zh' ? '粗體 (Ctrl+B)' : 'Bold (Ctrl+B)'}
        >
          <Bold size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${isItalic ? 'active' : ''}`}
          aria-pressed={isItalic}
          aria-label={lang === 'zh' ? '斜體 (Ctrl+I)' : 'Italic (Ctrl+I)'}
          onClick={() => onToggleFormat('italic')}
          title={lang === 'zh' ? '斜體 (Ctrl+I)' : 'Italic (Ctrl+I)'}
        >
          <Italic size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${isUnderline ? 'active' : ''}`}
          aria-pressed={isUnderline}
          aria-label={lang === 'zh' ? '底線 (Ctrl+U)' : 'Underline (Ctrl+U)'}
          onClick={() => onToggleFormat('underline')}
          title={lang === 'zh' ? '底線 (Ctrl+U)' : 'Underline (Ctrl+U)'}
        >
          <Underline size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${isStrike ? 'active' : ''}`}
          aria-pressed={isStrike}
          aria-label={lang === 'zh' ? '刪除線' : 'Strikethrough'}
          onClick={() => onToggleFormat('strike')}
          title={lang === 'zh' ? '刪除線' : 'Strikethrough'}
        >
          <Strikethrough size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${isSuperscript ? 'active' : ''}`}
          aria-pressed={isSuperscript}
          aria-label={lang === 'zh' ? '上標' : 'Superscript'}
          onClick={() => onToggleFormat('superscript')}
          title={lang === 'zh' ? '上標 (X²)' : 'Superscript (X²)'}
        >
          <Superscript size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${isSubscript ? 'active' : ''}`}
          aria-pressed={isSubscript}
          aria-label={lang === 'zh' ? '下標' : 'Subscript'}
          onClick={() => onToggleFormat('subscript')}
          title={lang === 'zh' ? '下標 (X₂)' : 'Subscript (X₂)'}
        >
          <Subscript size={15} />
        </button>

        {/* Text Color Picker */}
        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.color = el;
            }}
            type="button"
            className={`tool-btn color-btn anchor-nav-color ${openMenu === 'color' ? 'active' : ''}`}
            popoverTarget="nav-popover-color"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'color'}
            aria-controls="nav-popover-color"
            aria-label={lang === 'zh' ? '文字色彩' : 'Text Color'}
            title={lang === 'zh' ? '文字色彩' : 'Text Color'}
          >
            <span className="color-letter">A</span>
            <span className="color-bar" style={{ backgroundColor: currentColor }} />
          </button>
          <div
            ref={(el) => {
              popoverRefs.current.color = el;
            }}
            id="nav-popover-color"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '文字色彩選擇' : 'Text Color Picker'}
            className="dropdown-panel swatch-panel popover-nav-color"
            onToggle={handlePopoverToggle('color')}
            onMouseDown={(e) => e.preventDefault()}
          >
              <div className="dropdown-section-label">
                {lang === 'zh' ? '文字色彩 (Text Color)' : 'Text Color'}
              </div>
              <div className="swatch-grid">
                {TEXT_COLOR_PALETTE.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    role="menuitem"
                    className={`swatch-btn ${currentColor.toUpperCase() === c.hex ? 'selected' : ''}`}
                    style={{ backgroundColor: c.hex }}
                    title={lang === 'zh' ? c.labelZh : c.labelEn}
                    aria-label={lang === 'zh' ? c.labelZh : c.labelEn}
                    onClick={() => {
                      onChangeColor(c.hex);
                      closeMenu('color');
                    }}
                  />
                ))}
              </div>
          </div>
        </div>

        {/* Highlight Color Picker */}
        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.highlight = el;
            }}
            type="button"
            className={`tool-btn color-btn anchor-nav-highlight ${openMenu === 'highlight' ? 'active' : ''}`}
            popoverTarget="nav-popover-highlight"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'highlight'}
            aria-controls="nav-popover-highlight"
            aria-label={lang === 'zh' ? '醒目提示底色' : 'Highlight Color'}
            title={lang === 'zh' ? '醒目提示底色 (Highlight)' : 'Highlight Color'}
          >
            <span className="color-letter">H</span>
            <span
              className="color-bar"
              style={{ backgroundColor: currentHighlight || 'transparent', border: '1px solid #94a3b8' }}
            />
          </button>
          <div
            ref={(el) => {
              popoverRefs.current.highlight = el;
            }}
            id="nav-popover-highlight"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '醒目提示底色選擇' : 'Highlight Color Picker'}
            className="dropdown-panel swatch-panel popover-nav-highlight"
            onToggle={handlePopoverToggle('highlight')}
            onMouseDown={(e) => e.preventDefault()}
          >
              <div className="dropdown-section-label">
                {lang === 'zh' ? '醒目提示螢光筆 (Highlight)' : 'Highlight Color'}
              </div>
              <div className="swatch-grid">
                {HIGHLIGHT_COLOR_PALETTE.map((c, i) => (
                  <button
                    key={c.hex || `none-${i}`}
                    type="button"
                    role="menuitem"
                    className={`swatch-btn ${currentHighlight === c.hex ? 'selected' : ''}`}
                    style={{
                      backgroundColor: c.hex || '#ffffff',
                      border: c.hex ? '1px solid rgba(0,0,0,0.15)' : '1px dashed #64748b',
                    }}
                    title={lang === 'zh' ? c.labelZh : c.labelEn}
                    aria-label={lang === 'zh' ? c.labelZh : c.labelEn}
                    onClick={() => {
                      onChangeHighlight(c.hex);
                      closeMenu('highlight');
                    }}
                  >
                    {!c.hex && <span className="no-color-slash">/</span>}
                  </button>
                ))}
              </div>
          </div>
        </div>

        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '清除格式' : 'Clear Formatting'}
          onClick={onClearFormatting}
          title={lang === 'zh' ? '清除格式' : 'Clear Formatting'}
        >
          <Eraser size={15} />
        </button>

        <div className="toolbar-divider" />

        {/* Alignment */}
        <button
          type="button"
          className={`tool-btn ${currentAlign === 'left' ? 'active' : ''}`}
          aria-pressed={currentAlign === 'left'}
          aria-label={lang === 'zh' ? '靠左對齊' : 'Align Left'}
          onClick={() => onChangeAlign('left')}
          title={lang === 'zh' ? '靠左對齊' : 'Align Left'}
        >
          <AlignLeft size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${currentAlign === 'center' ? 'active' : ''}`}
          aria-pressed={currentAlign === 'center'}
          aria-label={lang === 'zh' ? '置中對齊' : 'Align Center'}
          onClick={() => onChangeAlign('center')}
          title={lang === 'zh' ? '置中對齊' : 'Align Center'}
        >
          <AlignCenter size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${currentAlign === 'right' ? 'active' : ''}`}
          aria-pressed={currentAlign === 'right'}
          aria-label={lang === 'zh' ? '靠右對齊' : 'Align Right'}
          onClick={() => onChangeAlign('right')}
          title={lang === 'zh' ? '靠右對齊' : 'Align Right'}
        >
          <AlignRight size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${currentAlign === 'justify' ? 'active' : ''}`}
          aria-pressed={currentAlign === 'justify'}
          aria-label={lang === 'zh' ? '左右對齊' : 'Justify'}
          onClick={() => onChangeAlign('justify')}
          title={lang === 'zh' ? '左右對齊 (Justify)' : 'Justify'}
        >
          <AlignJustify size={15} />
        </button>

        <div className="toolbar-divider" />

        {/* Lists & Blockquote */}
        <button
          type="button"
          className={`tool-btn ${currentListType === 'bullet' ? 'active' : ''}`}
          aria-pressed={currentListType === 'bullet'}
          aria-label={lang === 'zh' ? '項目符號清單' : 'Bulleted List'}
          onClick={() => onChangeListType(currentListType === 'bullet' ? 'none' : 'bullet')}
          title={lang === 'zh' ? '項目符號清單' : 'Bulleted List'}
        >
          <List size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${currentListType === 'ordered' ? 'active' : ''}`}
          aria-pressed={currentListType === 'ordered'}
          aria-label={lang === 'zh' ? '編號清單' : 'Numbered List'}
          onClick={() => onChangeListType(currentListType === 'ordered' ? 'none' : 'ordered')}
          title={lang === 'zh' ? '編號清單' : 'Numbered List'}
        >
          <ListOrdered size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${currentListType === 'checklist' ? 'active' : ''}`}
          aria-pressed={currentListType === 'checklist'}
          aria-label={lang === 'zh' ? '待辦核取清單' : 'Checklist'}
          onClick={() => onChangeListType(currentListType === 'checklist' ? 'none' : 'checklist')}
          title={lang === 'zh' ? '待辦核取清單' : 'Checklist'}
        >
          <CheckSquare size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn ${isBlockquote ? 'active' : ''}`}
          aria-pressed={isBlockquote}
          aria-label={lang === 'zh' ? '引用段落區塊' : 'Blockquote'}
          onClick={onToggleBlockquote}
          title={lang === 'zh' ? '引用段落區塊' : 'Blockquote'}
        >
          <Quote size={15} />
        </button>
        </div>

        {/* Container 3: Insert Elements + Columns & View Mode + Search */}
        <div className="nav-group">
          <div className="toolbar-divider" />

          {/* Insert Elements: Table, Callout/Code, Image, Symbols/Formula, TOC, HR, PageBreak */}
        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.table = el;
            }}
            type="button"
            className={`tool-btn anchor-nav-table ${openMenu === 'table' ? 'active' : ''}`}
            popoverTarget="nav-popover-table"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'table'}
            aria-controls="nav-popover-table"
            aria-label={lang === 'zh' ? '插入原生表格' : 'Insert Table'}
            title={lang === 'zh' ? '插入原生表格' : 'Insert Table'}
          >
            <Table size={15} />
          </button>
          <div
            ref={(el) => {
              popoverRefs.current.table = el;
            }}
            id="nav-popover-table"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '表格維度選擇' : 'Insert Table Grid'}
            className="dropdown-panel table-grid-panel popover-nav-table"
            onToggle={handlePopoverToggle('table')}
            onMouseDown={(e) => e.preventDefault()}
          >
              <div className="dropdown-section-label">
                {lang === 'zh'
                  ? `插入表格 (${hoverTable.r} 列 × ${hoverTable.c} 欄)`
                  : `Insert Table (${hoverTable.r} × ${hoverTable.c})`}
              </div>
              <div className="table-picker-grid">
                {[1, 2, 3, 4, 5, 6].map((r) =>
                  [1, 2, 3, 4, 5, 6].map((c) => (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      role="menuitem"
                      aria-label={lang === 'zh' ? `插入 ${r} 列 ${c} 欄表格` : `Insert ${r} by ${c} table`}
                      className={`table-picker-cell ${
                        r <= hoverTable.r && c <= hoverTable.c ? 'highlighted' : ''
                      }`}
                      onMouseEnter={() => setHoverTable({ r, c })}
                      onClick={() => {
                        onInsertTable(r, c);
                        closeMenu('table');
                      }}
                    />
                  ))
                )}
              </div>
          </div>
        </div>

        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.callout = el;
            }}
            type="button"
            className={`tool-btn anchor-nav-callout ${openMenu === 'callout' ? 'active' : ''}`}
            popoverTarget="nav-popover-callout"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'callout'}
            aria-controls="nav-popover-callout"
            aria-label={lang === 'zh' ? '插入單格底色提示框 / 程式碼區塊' : 'Insert Shaded Callout / Code Block'}
            title={lang === 'zh' ? '插入單格底色提示框 / 程式碼區塊' : 'Insert Shaded Callout / Code Block'}
          >
            <Code2 size={15} />
          </button>
          <div
            ref={(el) => {
              popoverRefs.current.callout = el;
            }}
            id="nav-popover-callout"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '提示框與程式碼區塊選單' : 'Callout and Code Block Menu'}
            className="dropdown-panel callout-dropdown-panel popover-nav-callout"
            onToggle={handlePopoverToggle('callout')}
            onMouseDown={(e) => e.preventDefault()}
          >
              <div className="dropdown-section-label">
                {lang === 'zh' ? '單格底色提示框／程式碼區塊' : 'Shaded Callout / Code Block'}
              </div>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  onInsertCallout('info');
                  closeMenu('callout');
                }}
              >
                <Info size={15} className="callout-menu-icon info" />
                <span>{lang === 'zh' ? '商務資訊提示框 (Info Callout)' : 'Business Info Callout'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  onInsertCallout('warning');
                  closeMenu('callout');
                }}
              >
                <AlertTriangle size={15} className="callout-menu-icon warning" />
                <span>{lang === 'zh' ? '注意事項警示框 (Warning Callout)' : 'Warning Callout'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  onInsertCallout('success');
                  closeMenu('callout');
                }}
              >
                <CheckCircle2 size={15} className="callout-menu-icon success" />
                <span>{lang === 'zh' ? '核准通過提示框 (Success Callout)' : 'Approved / Success Callout'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  onInsertCallout('code');
                  closeMenu('callout');
                }}
              >
                <FileCode2 size={15} className="callout-menu-icon code" />
                <span>{lang === 'zh' ? '等寬程式碼區塊 (Courier New Code Box)' : 'Monospace Code Block'}</span>
              </button>
          </div>
        </div>

        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '插入圖片' : 'Insert Image'}
          onClick={onInsertImage}
          title={lang === 'zh' ? '插入圖片 (自動正規化為 300 DPI PNG)' : 'Insert Image (Auto 300 DPI PNG)'}
        >
          <ImageIcon size={15} />
        </button>

        {/* Geometric Shapes Dropdown (14 Cross-Platform Safe Shapes) */}
        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.shapes = el;
            }}
            type="button"
            className={`tool-btn anchor-nav-shapes ${openMenu === 'shapes' ? 'active' : ''}`}
            popoverTarget="nav-popover-shapes"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'shapes'}
            aria-controls="nav-popover-shapes"
            aria-label={lang === 'zh' ? '插入幾何圖形' : 'Insert Geometric Shapes'}
            title={
              lang === 'zh'
                ? '插入幾何圖形（Word 與 Google Docs 雙平台交集原生向量）'
                : 'Insert Geometric Shapes (Word & Google Docs Native Vector)'
            }
          >
            <Shapes size={15} />
          </button>
          <div
            ref={(el) => {
              popoverRefs.current.shapes = el;
            }}
            id="nav-popover-shapes"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '幾何圖形選單' : 'Geometric Shapes Menu'}
            className="dropdown-panel shapes-dropdown-panel popover-nav-shapes"
            onToggle={handlePopoverToggle('shapes')}
            onMouseDown={(e) => e.preventDefault()}
          >
              <div className="dropdown-section-label">
                {lang === 'zh' ? '基本與流程圖形（雙平台交集）' : 'Basic & Flowchart Shapes'}
              </div>
              <div className="shapes-picker-grid">
                {DRAWING_SHAPE_CATALOG.filter((s) => s.group === 'basic').map((s) => (
                  <button
                    key={s.kind}
                    type="button"
                    role="menuitem"
                    className="shape-grid-btn"
                    title={lang === 'zh' ? s.labelZh : s.labelEn}
                    onClick={() => {
                      onInsertDrawingShape(s.kind);
                      closeMenu('shapes');
                    }}
                  >
                    <svg width="26" height="20" viewBox="0 0 26 20">
                      <path
                        d={buildShapeSvgPath(s.kind, 22, 16)}
                        transform="translate(2, 2)"
                        fill={s.kind === 'textBox' ? 'none' : 'rgba(7, 117, 191, 0.12)'}
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeDasharray={s.kind === 'textBox' ? '2.5,2' : undefined}
                        strokeLinejoin="round"
                      />
                      {s.kind === 'textBox' && (
                        <text x="13" y="13" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor">
                          T
                        </text>
                      )}
                    </svg>
                    <span>{lang === 'zh' ? s.labelZh : s.labelEn}</span>
                  </button>
                ))}
              </div>
              <div className="dropdown-section-label" style={{ marginTop: 6 }}>
                {lang === 'zh' ? '標註與區塊箭頭' : 'Callout & Block Arrows'}
              </div>
              <div className="shapes-picker-grid">
                {DRAWING_SHAPE_CATALOG.filter((s) => s.group === 'arrows').map((s) => (
                  <button
                    key={s.kind}
                    type="button"
                    role="menuitem"
                    className="shape-grid-btn"
                    title={lang === 'zh' ? s.labelZh : s.labelEn}
                    onClick={() => {
                      onInsertDrawingShape(s.kind);
                      closeMenu('shapes');
                    }}
                  >
                    <svg width="26" height="20" viewBox="0 0 26 20">
                      <path
                        d={buildShapeSvgPath(s.kind, 22, 16)}
                        transform="translate(2, 2)"
                        fill="rgba(7, 117, 191, 0.12)"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>{lang === 'zh' ? s.labelZh : s.labelEn}</span>
                  </button>
                ))}
              </div>
              <div className="dropdown-divider" />
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  onInsertFlowchartTemplate();
                  closeMenu('shapes');
                }}
              >
                <Workflow size={14} />
                <span>{lang === 'zh' ? '插入三步驟流程圖範本' : 'Insert 3-Step Flowchart Template'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  onInsertBlankDrawingCanvas();
                  closeMenu('shapes');
                }}
              >
                <LayoutGrid size={14} />
                <span>{lang === 'zh' ? '新建空白繪圖畫布' : 'New Blank Drawing Canvas'}</span>
              </button>
          </div>
        </div>

        {/* Connectors & Arrows Dropdown (4 Cross-Platform Line/Arrow Types) */}
        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.connectors = el;
            }}
            type="button"
            className={`tool-btn anchor-nav-connectors ${openMenu === 'connectors' ? 'active' : ''}`}
            popoverTarget="nav-popover-connectors"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'connectors'}
            aria-controls="nav-popover-connectors"
            aria-label={lang === 'zh' ? '插入連結線與箭頭' : 'Insert Connectors and Arrows'}
            title={
              lang === 'zh'
                ? '插入連結線／箭頭（支援 4 向磁吸自動跟隨與直角折線）'
                : 'Insert Connectors / Arrows (Magnetic Snap & Elbow Routing)'
            }
          >
            <MoveUpRight size={15} />
          </button>
          <div
            ref={(el) => {
              popoverRefs.current.connectors = el;
            }}
            id="nav-popover-connectors"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '連結線與箭頭選單' : 'Connectors and Arrows Menu'}
            className="dropdown-panel connectors-dropdown-panel popover-nav-connectors"
            onToggle={handlePopoverToggle('connectors')}
            onMouseDown={(e) => e.preventDefault()}
          >
              <div className="dropdown-section-label">
                {lang === 'zh' ? '連結線與箭頭（支援磁吸連線）' : 'Lines & Magnetic Connectors'}
              </div>
              {CONNECTOR_PRESETS.map((cp) => (
                <button
                  key={cp.preset}
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    onInsertDrawingConnector(cp.preset);
                    closeMenu('connectors');
                  }}
                >
                  <svg width="24" height="14" viewBox="0 0 24 14" style={{ flexShrink: 0 }}>
                    {cp.preset === 'line' && (
                      <line x1="2" y1="7" x2="22" y2="7" stroke="currentColor" strokeWidth="1.6" />
                    )}
                    {cp.preset === 'arrow' && (
                      <>
                        <line x1="2" y1="7" x2="18" y2="7" stroke="currentColor" strokeWidth="1.6" />
                        <path d="M 16 3.5 L 22 7 L 16 10.5 Z" fill="currentColor" />
                      </>
                    )}
                    {cp.preset === 'doubleArrow' && (
                      <>
                        <line x1="6" y1="7" x2="18" y2="7" stroke="currentColor" strokeWidth="1.6" />
                        <path d="M 8 3.5 L 2 7 L 8 10.5 Z" fill="currentColor" />
                        <path d="M 16 3.5 L 22 7 L 16 10.5 Z" fill="currentColor" />
                      </>
                    )}
                    {cp.preset === 'elbowArrow' && (
                      <>
                        <polyline
                          points="2,3 12,3 12,11 18,11"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                        />
                        <path d="M 16 7.5 L 22 11 L 16 14 Z" fill="currentColor" />
                      </>
                    )}
                  </svg>
                  <span>{lang === 'zh' ? cp.labelZh : cp.labelEn}</span>
                </button>
              ))}
          </div>
        </div>

        {/* Symbols & Formula Helper */}
        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.symbol = el;
            }}
            type="button"
            className={`tool-btn anchor-nav-symbol ${openMenu === 'symbol' ? 'active' : ''}`}
            popoverTarget="nav-popover-symbol"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'symbol'}
            aria-controls="nav-popover-symbol"
            aria-label={lang === 'zh' ? '插入特殊符號與公式' : 'Insert Symbols and Formulas'}
            title={lang === 'zh' ? '插入商務特殊符號與科學公式' : 'Insert Symbols & Formulas'}
          >
            <Omega size={15} />
          </button>
          <div
            ref={(el) => {
              popoverRefs.current.symbol = el;
            }}
            id="nav-popover-symbol"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '特殊符號與公式選單' : 'Symbols and Formulas Menu'}
            className="dropdown-panel symbol-dropdown-panel popover-nav-symbol"
            onToggle={handlePopoverToggle('symbol')}
            onMouseDown={(e) => e.preventDefault()}
          >
              {SPECIAL_SYMBOL_GROUPS.map((grp) => (
                <div key={grp.categoryEn} className="symbol-group-block">
                  <div className="dropdown-section-label">
                    {lang === 'zh' ? grp.categoryZh : grp.categoryEn}
                  </div>
                  <div className="symbol-btn-grid">
                    {grp.symbols.map((sym) => (
                      <button
                        key={sym.char}
                        type="button"
                        role="menuitem"
                        className="symbol-char-btn"
                        title={lang === 'zh' ? sym.nameZh : sym.nameEn}
                        aria-label={lang === 'zh' ? sym.nameZh : sym.nameEn}
                        onClick={() => {
                          onInsertSymbolOrFormula(sym.char);
                          closeMenu('symbol');
                        }}
                      >
                        {sym.char}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="dropdown-sep" role="separator" />
              <div className="dropdown-section-label">
                {lang === 'zh' ? '雙平台相容科學／財務公式範本' : 'Cross-Platform Formula Templates'}
              </div>
              {FORMULA_PRESETS.map((fp) => (
                <button
                  key={fp.expr}
                  type="button"
                  role="menuitem"
                  className="dropdown-item formula-preset-item"
                  onClick={() => {
                    onInsertSymbolOrFormula(fp.expr);
                    closeMenu('symbol');
                  }}
                >
                  <span>{lang === 'zh' ? fp.labelZh : fp.labelEn}</span>
                  <code>{fp.expr}</code>
                </button>
              ))}
          </div>
        </div>

        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '插入自動文件目錄' : 'Insert Table of Contents'}
          onClick={onInsertToc}
          title={lang === 'zh' ? '插入自動文件目錄 (Table of Contents)' : 'Insert Table of Contents'}
        >
          <BookOpen size={15} />
        </button>
        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '插入水平分隔線' : 'Insert Horizontal Rule'}
          onClick={onInsertHr}
          title={lang === 'zh' ? '插入水平分隔線' : 'Insert Horizontal Rule'}
        >
          <SeparatorHorizontal size={15} />
        </button>
        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '插入分頁符號 (Ctrl+Enter)' : 'Insert Page Break (Ctrl+Enter)'}
          onClick={onInsertPageBreak}
          title={lang === 'zh' ? '插入分頁符號 (Ctrl+Enter)' : 'Insert Page Break (Ctrl+Enter)'}
        >
          <svg
            width="15"
            height="15"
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
        </button>
        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '插入分節符號：下一頁' : 'Insert Section Break: Next Page'}
          onClick={onInsertSectionBreak}
          title={
            lang === 'zh'
              ? '插入分節符號：下一頁 (Ctrl+Shift+Enter) — 可獨立設定下一節直向／橫向'
              : 'Insert Section Break: Next Page (Ctrl+Shift+Enter) — Independent Portrait/Landscape'
          }
        >
          <Scissors size={15} />
        </button>

        <div className="toolbar-divider" />

        {/* Columns (1 / 2 / 3) & View Mode (Paged / Pageless) */}
        <div
          className="pill-toggle-group"
          role="group"
          aria-label={lang === 'zh' ? '多欄版面配置' : 'Multi-Column Layout'}
          title={lang === 'zh' ? '多欄版面配置' : 'Multi-Column Layout'}
        >
          <Columns size={14} className="pill-icon" />
          {([1, 2, 3] as const).map((colNum) => (
            <button
              key={colNum}
              type="button"
              aria-pressed={pageSetup.columns === colNum}
              className={`pill-seg-btn ${pageSetup.columns === colNum ? 'active' : ''}`}
              onClick={() => onUpdatePageSetup({ columns: colNum })}
            >
              {colNum}{lang === 'zh' ? '欄' : 'C'}
            </button>
          ))}
        </div>

        <div
          className="pill-toggle-group"
          role="group"
          aria-label={lang === 'zh' ? '頁面檢視模式切換' : 'Page View Mode'}
          title={lang === 'zh' ? '頁面檢視模式切換' : 'Page View Mode'}
        >
          <button
            type="button"
            aria-pressed={pageSetup.viewMode === 'paged'}
            className={`pill-seg-btn ${pageSetup.viewMode === 'paged' ? 'active' : ''}`}
            onClick={() => onUpdatePageSetup({ viewMode: 'paged' })}
          >
            {lang === 'zh' ? '整頁' : 'Pages'}
          </button>
          <button
            type="button"
            aria-pressed={pageSetup.viewMode === 'pageless'}
            className={`pill-seg-btn ${pageSetup.viewMode === 'pageless' ? 'active' : ''}`}
            onClick={() => onUpdatePageSetup({ viewMode: 'pageless' })}
          >
            {lang === 'zh' ? '無分頁' : 'Pageless'}
          </button>
        </div>

        {pageSetup.viewMode === 'paged' && (
          <>
            <select
              className="toolbar-select paper-size-select"
              aria-label={lang === 'zh' ? '紙張尺寸' : 'Paper Size'}
              value={pageSetup.paperSize}
              onChange={(e) => onUpdatePageSetup({ paperSize: e.target.value as PaperSizeName })}
              title={
                lang === 'zh'
                  ? '快速切換紙張尺寸（支援最大至 A3 尺寸）'
                  : 'Quick Paper Size Switcher (Up to A3)'
              }
            >
              <option value="A3">A3</option>
              <option value="B4">B4</option>
              <option value="A4">A4</option>
              <option value="B5">B5</option>
              <option value="A5">A5</option>
              <option value="Letter">Letter</option>
              <option value="Legal">Legal</option>
            </select>

            <button
              type="button"
              className={`tool-btn orient-quick-btn ${
                activeSectionOrientation === 'landscape' ? 'active' : ''
              }`}
              aria-pressed={activeSectionOrientation === 'landscape'}
              aria-label={lang === 'zh' ? '切換目前節頁面方向' : 'Toggle active section orientation'}
              onClick={onToggleActiveSectionOrientation}
              title={
                lang === 'zh'
                  ? `切換目前所在第 ${activeSectionIndex + 1} 節的頁面方向（目前：${
                      activeSectionOrientation === 'landscape' ? '橫向' : '直向'
                    }）`
                  : `Toggle Section ${activeSectionIndex + 1} orientation (Current: ${
                      activeSectionOrientation === 'landscape' ? 'Landscape' : 'Portrait'
                    })`
              }
            >
              <RotateCw size={13} />
              <span>
                {activeSectionOrientation === 'landscape'
                  ? lang === 'zh'
                    ? '橫向'
                    : 'Land'
                  : lang === 'zh'
                  ? '直向'
                  : 'Port'}
              </span>
            </button>
          </>
        )}

        {/* Watermark Quick Selector Dropdown */}
        <div className="dropdown-anchor">
          <button
            ref={(el) => {
              triggerRefs.current.watermark = el;
            }}
            type="button"
            className={`tool-btn anchor-nav-watermark ${
              openMenu === 'watermark' || currentWatermark.type !== 'none' ? 'active' : ''
            }`}
            popoverTarget="nav-popover-watermark"
            popoverTargetAction="toggle"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'watermark'}
            aria-controls="nav-popover-watermark"
            aria-label={lang === 'zh' ? '頁面浮水印設定' : 'Page Watermark Settings'}
            title={
              lang === 'zh'
                ? '頁面浮水印設定（支援文字浮水印與圖片浮水印）'
                : 'Page Watermark (Text & Image Watermark)'
            }
          >
            <Stamp size={15} />
            <ChevronDown size={11} />
          </button>

          <div
            ref={(el) => {
              popoverRefs.current.watermark = el;
            }}
            id="nav-popover-watermark"
            popover="auto"
            role="menu"
            aria-label={lang === 'zh' ? '文件浮水印選單' : 'Document Watermark Menu'}
            className="dropdown-panel callout-dropdown-panel popover-nav-watermark"
            style={{ minWidth: 235 }}
            onToggle={handlePopoverToggle('watermark')}
            onMouseDown={(e) => e.preventDefault()}
          >
              <div className="dropdown-section-label">
                {lang === 'zh' ? '文件浮水印 (Page Watermark)' : 'Document Watermark'}
              </div>

              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  closeMenu('watermark');
                  onUpdatePageSetup({
                    watermark: { ...currentWatermark, type: 'none' },
                  });
                }}
              >
                <Ban size={14} />
                <span>{lang === 'zh' ? '無浮水印 (移除)' : 'No Watermark (Remove)'}</span>
              </button>

              <div className="dropdown-sep" role="separator" />
              <div className="dropdown-section-label">
                {lang === 'zh' ? '快速套用文字浮水印' : 'Quick Text Watermarks'}
              </div>

              {[
                { zh: '機密 (CONFIDENTIAL)', en: 'CONFIDENTIAL', val: '機密 CONFIDENTIAL' },
                { zh: '草稿 (DRAFT)', en: 'DRAFT', val: '草稿 DRAFT' },
                { zh: '內部文件 (INTERNAL)', en: 'INTERNAL', val: '內部文件 INTERNAL' },
                { zh: '嚴禁複製 (DO NOT COPY)', en: 'DO NOT COPY', val: '嚴禁複製 DO NOT COPY' },
                { zh: '樣本 (SAMPLE)', en: 'SAMPLE', val: '樣本 SAMPLE' },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    closeMenu('watermark');
                    onUpdatePageSetup({
                      watermark: {
                        ...currentWatermark,
                        type: 'text',
                        text: preset.val,
                      },
                    });
                  }}
                >
                  <Stamp size={14} style={{ color: '#0775BF' }} />
                  <span>{lang === 'zh' ? preset.zh : preset.en}</span>
                </button>
              ))}

              <div className="dropdown-sep" role="separator" />

              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  closeMenu('watermark');
                  onPickWatermarkImage();
                }}
              >
                <ImagePlus size={14} style={{ color: '#059669' }} />
                <span>
                  {lang === 'zh'
                    ? '圖片浮水印 (選擇 Logo 圖片)...'
                    : 'Image Watermark (Select Logo)...'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  closeMenu('watermark');
                  onOpenWatermarkInspector();
                }}
              >
                <FileText size={14} />
                <span>
                  {lang === 'zh'
                    ? '開啟詳細浮水印設定 (字型／顏色／角度)...'
                    : 'More Watermark Settings...'}
                </span>
              </button>
          </div>
        </div>

        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '尋找與取代 (Ctrl+F / Ctrl+H)' : 'Find & Replace (Ctrl+F / Ctrl+H)'}
          onClick={onToggleSearch}
          title={lang === 'zh' ? '尋找與取代 (Ctrl+F / Ctrl+H)' : 'Find & Replace (Ctrl+F / Ctrl+H)'}
        >
          <Search size={15} />
        </button>
        </div>
      </div>

      {/* Right Controls: Auto-Save Capsule, Export PDF, Theme, Language, Inspector Toggle (Rightmost) */}
      <div className="nav-group nav-group-right">
        <button
          type="button"
          className={`auto-save-label ${autoSave ? 'active' : ''}`}
          aria-pressed={autoSave}
          onClick={() => onToggleAutoSave()}
          title={
            lang === 'zh'
              ? '自動儲存開關（外部正規化檔案在首次手動 Ctrl+S 前會自動暫停覆寫以保護原檔）'
              : 'Auto-Save Toggle (Paused on normalized external files until manual Ctrl+S)'
          }
        >
          <span>{lang === 'zh' ? '自動儲存' : 'Auto-Save'}</span>
        </button>

        <button
          type="button"
          className="primary-action-btn"
          onClick={() => onExport('pdf')}
          title={lang === 'zh' ? '列印或匯出 PDF (Ctrl+P)' : 'Print / Export PDF (Ctrl+P)'}
        >
          <Printer size={14} />
          <span>{lang === 'zh' ? '匯出 PDF' : 'Export PDF'}</span>
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-label={lang === 'zh' ? '切換深淺色主題' : 'Toggle Light/Dark Theme'}
          onClick={onToggleTheme}
          title={lang === 'zh' ? '切換深淺色主題' : 'Toggle Light/Dark Theme'}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-label="Switch Language (繁體中文 / English)"
          onClick={onToggleLang}
          title="Switch Language (繁體中文 / English)"
        >
          <span style={{ fontWeight: 700 }}>{lang === 'zh' ? 'EN' : '中'}</span>
        </button>

        <button
          type="button"
          className={`tool-btn ${inspectorOpen ? 'active' : ''}`}
          aria-pressed={inspectorOpen}
          aria-label={lang === 'zh' ? '切換右側屬性與相容性面板' : 'Toggle Right Inspector Panel'}
          onClick={onToggleInspector}
          title={lang === 'zh' ? '切換右側屬性與相容性面板' : 'Toggle Right Inspector Panel'}
        >
          <PanelRight size={16} />
        </button>
      </div>
    </header>
  );
};
