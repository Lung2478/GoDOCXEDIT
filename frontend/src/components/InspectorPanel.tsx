import React, { useEffect, useRef, useState } from 'react';
import {
  FileSliders,
  Type,
  Layers,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Wand2,
  Scissors,
  Stamp,
  ImagePlus,
} from 'lucide-react';
import {
  ArrowHeadStyle,
  CalloutVariant,
  ConnectorRouting,
  DocBlock,
  DocumentModel,
  DrawingConnectorItem,
  DrawingShapeItem,
  DrawingShapeKind,
  Lang,
  PageOrientation,
  PageSetup,
  PaperSizeName,
  ParagraphStyleName,
  SafeFontName,
  SpacingCategoryKey,
  StrokeDashStyle,
  StyleFontConfig,
  StyleSpacingConfig,
  TextAlign,
  WatermarkConfig,
  WatermarkLayout,
  WatermarkType,
} from '../types';
import {
  alignOrDistributeShapes,
  DRAWING_FILL_SWATCHES,
  DRAWING_SHAPE_CATALOG,
  DRAWING_STROKE_SWATCHES,
  ShapeAlignAction,
  syncDrawingConnectors,
} from '../utils/drawingGeometry';
import {
  CJK_SAFE_FONTS,
  FONT_SIZE_PRESETS,
  LATIN_SAFE_FONTS,
  SAFE_FONTS,
  SAFE_FONT_LABELS,
  SAFE_FONT_SHORT_LABELS,
  TEXT_COLOR_PALETTE,
} from '../utils/compatChecker';
import {
  ActiveSectionInfo,
  clampLineSpacing,
  clampSpacePt,
  createDefaultWatermarkConfig,
  getBlockSpacingCategory,
  getBlockSpacingConfig,
  getStyleSpacingForCategory,
  mergeTableCellDown,
  mergeTableCellRight,
  unmergeTableCell,
} from '../utils/docAst';

interface InspectorPanelProps {
  lang: Lang;
  doc: DocumentModel;
  selectedBlock: DocBlock | null;
  selectedCell: { row: number; col: number } | null;
  selectedDrawingItemIds: string[];
  activeSection: ActiveSectionInfo;
  wasNormalizedOnImport: boolean;
  currentCjkFont: SafeFontName;
  currentLatinFont: SafeFontName;
  currentFontSize: number;
  onUpdatePageSetup: (patch: Partial<PageSetup>) => void;
  onSetSectionOrientation: (orient: PageOrientation, applyToWholeDoc: boolean) => void;
  onInsertSectionBreak: () => void;
  onPickWatermarkImage: () => void;
  onUpdateSelectedBlock: (updater: (b: DocBlock) => DocBlock) => void;
  onChangeCjkFont: (font: SafeFontName) => void;
  onChangeLatinFont: (font: SafeFontName) => void;
  onChangeFontSize: (sizePt: number) => void;
  onApplyFontByScope: (
    scope: 'category' | 'all_keep_size' | 'all_with_size',
    category: SpacingCategoryKey,
    config: StyleFontConfig
  ) => void;
  onApplySpacingByScope: (
    scope: 'category' | 'all',
    category: SpacingCategoryKey,
    spacing: StyleSpacingConfig
  ) => void;
  onClearNotices: () => void;
  onNormalizeAllBlocks: () => void;
}

const LINE_SPACING_PRESETS = [1.0, 1.15, 1.25, 1.5, 1.75, 2.0];

const SPACING_CATEGORY_LABELS: Record<SpacingCategoryKey, { zh: string; en: string }> = {
  Title: { zh: 'Title (主標題)', en: 'Title' },
  Subtitle: { zh: 'Subtitle (副標題)', en: 'Subtitle' },
  'Heading 1': { zh: 'Heading 1 (一階標題)', en: 'Heading 1' },
  'Heading 2': { zh: 'Heading 2 (二階標題)', en: 'Heading 2' },
  'Heading 3': { zh: 'Heading 3 (三階標題)', en: 'Heading 3' },
  'Heading 4': { zh: 'Heading 4 (四階標題)', en: 'Heading 4' },
  Normal: { zh: 'Normal (一般內文)', en: 'Normal (Body)' },
  callout: { zh: '提示框與程式碼區塊', en: 'Callout & Code Blocks' },
  table: { zh: '表格儲存格內文', en: 'Table Cells' },
};

const WATERMARK_TEXT_PRESETS = [
  { zh: '機密', en: 'Confidential', val: '機密 CONFIDENTIAL' },
  { zh: '草稿', en: 'Draft', val: '草稿 DRAFT' },
  { zh: '內部文件', en: 'Internal', val: '內部文件 INTERNAL' },
  { zh: '嚴禁複製', en: 'Do Not Copy', val: '嚴禁複製 DO NOT COPY' },
  { zh: '樣本', en: 'Sample', val: '樣本 SAMPLE' },
];

const WATERMARK_COLOR_SWATCHES = [
  '#94A3B8',
  '#475569',
  '#DC2626',
  '#0775BF',
  '#D97706',
  '#059669',
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  lang,
  doc,
  selectedBlock,
  selectedCell,
  selectedDrawingItemIds,
  activeSection,
  wasNormalizedOnImport,
  currentCjkFont,
  currentLatinFont,
  currentFontSize,
  onUpdatePageSetup,
  onSetSectionOrientation,
  onInsertSectionBreak,
  onPickWatermarkImage,
  onUpdateSelectedBlock,
  onChangeCjkFont,
  onChangeLatinFont,
  onChangeFontSize,
  onApplyFontByScope,
  onApplySpacingByScope,
  onClearNotices,
  onNormalizeAllBlocks,
}) => {
  const [activeTab, setActiveTab] = useState<'page' | 'paragraph' | 'element' | 'compat'>('page');
  const [fallbackCategory, setFallbackCategory] = useState<SpacingCategoryKey>('Normal');
  const watermarkSectionRef = useRef<HTMLDivElement>(null);
  const { pageSetup, notices } = doc;
  const watermark: WatermarkConfig = pageSetup.watermark || createDefaultWatermarkConfig();

  const selectedSpacingCategory = getBlockSpacingCategory(selectedBlock);
  const activeCategory: SpacingCategoryKey = selectedSpacingCategory || fallbackCategory;
  const currentSpacing: StyleSpacingConfig = selectedBlock && selectedSpacingCategory
    ? getBlockSpacingConfig(selectedBlock, pageSetup)
    : getStyleSpacingForCategory(pageSetup, activeCategory);

  const sameCategoryCount = doc.blocks.filter(
    (b) => getBlockSpacingCategory(b) === activeCategory
  ).length;
  const totalSpacedBlockCount = doc.blocks.filter(
    (b) => getBlockSpacingCategory(b) !== null
  ).length;

  const updateCurrentBlockSpacing = (patch: Partial<StyleSpacingConfig>) => {
    const nextSpacing: StyleSpacingConfig = {
      lineSpacing:
        patch.lineSpacing !== undefined
          ? clampLineSpacing(patch.lineSpacing, currentSpacing.lineSpacing)
          : currentSpacing.lineSpacing,
      spaceBeforePt:
        patch.spaceBeforePt !== undefined
          ? clampSpacePt(patch.spaceBeforePt, currentSpacing.spaceBeforePt)
          : currentSpacing.spaceBeforePt,
      spaceAfterPt:
        patch.spaceAfterPt !== undefined
          ? clampSpacePt(patch.spaceAfterPt, currentSpacing.spaceAfterPt)
          : currentSpacing.spaceAfterPt,
    };

    if (selectedBlock && selectedSpacingCategory) {
      onUpdateSelectedBlock((b) => {
        if (b.type === 'paragraph' || b.type === 'callout' || b.type === 'table') {
          return {
            ...b,
            lineSpacing: nextSpacing.lineSpacing,
            spaceBeforePt: nextSpacing.spaceBeforePt,
            spaceAfterPt: nextSpacing.spaceAfterPt,
          };
        }
        return b;
      });
    } else {
      onApplySpacingByScope('category', activeCategory, nextSpacing);
    }
  };

  const updateWatermark = (patch: Partial<WatermarkConfig>) => {
    onUpdatePageSetup({
      watermark: {
        ...watermark,
        ...patch,
      },
    });
  };

  useEffect(() => {
    const handleFocusWatermark = () => {
      setActiveTab('page');
      window.setTimeout(() => {
        watermarkSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    };
    window.addEventListener('godocxedit-focus-watermark', handleFocusWatermark);
    return () => window.removeEventListener('godocxedit-focus-watermark', handleFocusWatermark);
  }, []);

  const applyMarginPreset = (preset: 'normal' | 'narrow' | 'wide') => {
    const map = {
      normal: { top: 25.4, bottom: 25.4, left: 25.4, right: 25.4 },
      narrow: { top: 12.7, bottom: 12.7, left: 12.7, right: 12.7 },
      wide: { top: 25.4, bottom: 25.4, left: 50.8, right: 50.8 },
    };
    onUpdatePageSetup({
      marginPreset: preset,
      marginsMm: map[preset],
    });
  };

  return (
    <aside className="right-inspector-panel">
      <div
        className="inspector-header-tabs"
        role="tablist"
        aria-label={lang === 'zh' ? '屬性面板分頁' : 'Inspector Tabs'}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'page'}
          className={`insp-tab-btn ${activeTab === 'page' ? 'active' : ''}`}
          onClick={() => setActiveTab('page')}
          title={lang === 'zh' ? '頁面、分欄與頁首頁尾設定' : 'Page, Columns & Header/Footer'}
        >
          <FileSliders size={13} />
          <span>{lang === 'zh' ? '版面' : 'Page'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'paragraph'}
          className={`insp-tab-btn ${activeTab === 'paragraph' ? 'active' : ''}`}
          onClick={() => setActiveTab('paragraph')}
          title={lang === 'zh' ? '段落行距與縮排微調' : 'Paragraph & Spacing'}
        >
          <Type size={13} />
          <span>{lang === 'zh' ? '段落' : 'Para'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'element'}
          className={`insp-tab-btn ${activeTab === 'element' ? 'active' : ''}`}
          onClick={() => setActiveTab('element')}
          title={lang === 'zh' ? '表格、提示框與圖片屬性' : 'Table, Callout & Image'}
        >
          <Layers size={13} />
          <span>{lang === 'zh' ? '元件' : 'Element'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'compat'}
          className={`insp-tab-btn ${activeTab === 'compat' ? 'active' : ''}`}
          onClick={() => setActiveTab('compat')}
          title={lang === 'zh' ? '雙平台相容性診斷與重製助手' : 'Compatibility & Remake Assistant'}
        >
          <ShieldCheck size={13} />
          <span>{lang === 'zh' ? '相容' : 'Compat'}</span>
          {notices.length > 0 && <span className="insp-badge-dot">{notices.length}</span>}
        </button>
      </div>

      <div className="inspector-scroll-body">
        {activeTab === 'page' && (
          <div className="insp-section">
            <div className="insp-group-title">
              {lang === 'zh' ? '檢視模式與紙張規格' : 'View Mode & Paper Size'}
            </div>

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '檢視模式' : 'View Mode'}</span>
              <select
                value={pageSetup.viewMode}
                onChange={(e) => onUpdatePageSetup({ viewMode: e.target.value as 'paged' | 'pageless' })}
              >
                <option value="paged">{lang === 'zh' ? '模擬紙張整頁模式 (Pages)' : 'Paged Print Layout'}</option>
                <option value="pageless">{lang === 'zh' ? '無分頁連續模式 (Pageless)' : 'Pageless Continuous'}</option>
              </select>
            </label>

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '紙張尺寸' : 'Paper Size'}</span>
              <select
                value={pageSetup.paperSize}
                onChange={(e) => onUpdatePageSetup({ paperSize: e.target.value as PaperSizeName })}
              >
                <option value="A3">A3 (297 × 420 mm)</option>
                <option value="B4">B4 (250 × 353 mm)</option>
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="B5">B5 (176 × 250 mm)</option>
                <option value="A5">A5 (148 × 210 mm)</option>
                <option value="Letter">US Letter (215.9 × 279.4 mm)</option>
                <option value="Legal">US Legal (215.9 × 355.6 mm)</option>
              </select>
            </label>

            <label className="insp-field-row">
              <span>
                {lang === 'zh'
                  ? `本節方向 (第 ${activeSection.sectionIndex + 1}/${activeSection.totalSections} 節)`
                  : `Sec ${activeSection.sectionIndex + 1}/${activeSection.totalSections} Orient`}
              </span>
              <select
                value={activeSection.orientation}
                onChange={(e) =>
                  onSetSectionOrientation(e.target.value as 'portrait' | 'landscape', false)
                }
              >
                <option value="portrait">{lang === 'zh' ? '直向 (Portrait)' : 'Portrait'}</option>
                <option value="landscape">{lang === 'zh' ? '橫向 (Landscape)' : 'Landscape'}</option>
              </select>
            </label>

            <div className="insp-section-break-box">
              <button
                type="button"
                className="insp-action-btn"
                onClick={onInsertSectionBreak}
                title={
                  lang === 'zh'
                    ? '在游標段落後方插入分節符號 (下一頁)，讓下一節獨立設定直向或橫向'
                    : 'Insert Section Break (Next Page) for mixed Portrait/Landscape sections'
                }
              >
                <Scissors size={13} />
                <span>
                  {lang === 'zh'
                    ? '插入分節符號：下一頁 (獨立直向／橫向)'
                    : 'Insert Section Break (Next Page)'}
                </span>
              </button>
              {activeSection.totalSections > 1 && (
                <button
                  type="button"
                  className="insp-sub-btn"
                  onClick={() => onSetSectionOrientation(activeSection.orientation, true)}
                >
                  {lang === 'zh'
                    ? `將「${activeSection.orientation === 'landscape' ? '橫向' : '直向'}」套用至整份文件 (${activeSection.totalSections} 節)`
                    : `Apply ${activeSection.orientation} to all ${activeSection.totalSections} sections`}
                </button>
              )}
            </div>

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '多欄排版' : 'Columns'}</span>
              <select
                value={pageSetup.columns}
                onChange={(e) => onUpdatePageSetup({ columns: Number(e.target.value) as 1 | 2 | 3 })}
              >
                <option value={1}>{lang === 'zh' ? '單欄 (1 Column)' : '1 Column'}</option>
                <option value={2}>{lang === 'zh' ? '雙欄 (2 Columns)' : '2 Columns'}</option>
                <option value={3}>{lang === 'zh' ? '三欄 (3 Columns)' : '3 Columns'}</option>
              </select>
            </label>

            <div className="insp-sep" />
            <div className="insp-group-title">
              {lang === 'zh' ? '紙張邊距設定 (mm)' : 'Page Margins (mm)'}
            </div>

            <div className="preset-btn-row">
              {(['normal', 'narrow', 'wide'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`preset-chip ${pageSetup.marginPreset === p ? 'active' : ''}`}
                  onClick={() => applyMarginPreset(p)}
                >
                  {p === 'normal'
                    ? lang === 'zh'
                      ? '標準 (25.4mm)'
                      : 'Normal'
                    : p === 'narrow'
                    ? lang === 'zh'
                      ? '窄 (12.7mm)'
                      : 'Narrow'
                    : lang === 'zh'
                    ? '寬 (50.8mm)'
                    : 'Wide'}
                </button>
              ))}
            </div>

            <div className="margin-grid-2x2">
              {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
                <label key={side} className="insp-mini-field">
                  <span>
                    {side === 'top'
                      ? lang === 'zh'
                        ? '上 (Top)'
                        : 'Top'
                      : side === 'bottom'
                      ? lang === 'zh'
                        ? '下 (Bottom)'
                        : 'Bottom'
                      : side === 'left'
                      ? lang === 'zh'
                        ? '左 (Left)'
                        : 'Left'
                      : lang === 'zh'
                      ? '右 (Right)'
                      : 'Right'}
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={75}
                    step={1}
                    value={pageSetup.marginsMm[side]}
                    onChange={(e) =>
                      onUpdatePageSetup({
                        marginPreset: 'custom',
                        marginsMm: {
                          ...pageSetup.marginsMm,
                          [side]: Math.max(5, Math.min(75, Number(e.target.value) || 0)),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>

            <div className="insp-sep" />
            <div className="insp-group-title">
              {lang === 'zh' ? '頁首、頁尾與頁碼控制' : 'Header, Footer & Page Numbers'}
            </div>

            <label className="insp-checkbox-row">
              <input
                type="checkbox"
                checked={pageSetup.differentFirstPage}
                onChange={(e) => onUpdatePageSetup({ differentFirstPage: e.target.checked })}
              />
              <span>
                {lang === 'zh'
                  ? '首頁不同 (封面頁專用)'
                  : 'Different First Page'}
              </span>
            </label>

            <label className="insp-checkbox-row">
              <input
                type="checkbox"
                checked={pageSetup.showPageNumbers}
                onChange={(e) => onUpdatePageSetup({ showPageNumbers: e.target.checked })}
              />
              <span>{lang === 'zh' ? '於頁尾顯示自動頁碼' : 'Show Page Numbers in Footer'}</span>
            </label>

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '頁碼對齊' : 'Page Number Align'}</span>
              <select
                value={pageSetup.pageNumberAlign}
                onChange={(e) =>
                  onUpdatePageSetup({
                    pageNumberAlign: e.target.value as 'left' | 'center' | 'right',
                  })
                }
              >
                <option value="left">{lang === 'zh' ? '靠左' : 'Left'}</option>
                <option value="center">{lang === 'zh' ? '置中' : 'Center'}</option>
                <option value="right">{lang === 'zh' ? '靠右' : 'Right'}</option>
              </select>
            </label>

            <div className="insp-sep" />
            <div ref={watermarkSectionRef} id="insp-watermark-group" className="insp-group-title">
              <Stamp size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              {lang === 'zh' ? '頁面浮水印設定' : 'Page Watermark'}
            </div>

            <div className="preset-btn-row">
              {(['none', 'text', 'image'] as WatermarkType[]).map((wt) => (
                <button
                  key={wt}
                  type="button"
                  className={`preset-chip ${watermark.type === wt ? 'active' : ''}`}
                  onClick={() => {
                    if (wt === 'image' && !watermark.imageDataUrl) {
                      updateWatermark({ type: 'image', opacity: 0.22 });
                      onPickWatermarkImage();
                    } else if (wt === 'text') {
                      updateWatermark({
                        type: 'text',
                        text: watermark.text.trim() ? watermark.text : '機密 CONFIDENTIAL',
                      });
                    } else {
                      updateWatermark({ type: wt });
                    }
                  }}
                >
                  {wt === 'none'
                    ? lang === 'zh'
                      ? '無浮水印'
                      : 'None'
                    : wt === 'text'
                    ? lang === 'zh'
                      ? '文字浮水印'
                      : 'Text'
                    : lang === 'zh'
                    ? '圖片浮水印'
                    : 'Image'}
                </button>
              ))}
            </div>

            {watermark.type === 'text' && (
              <div className="insp-watermark-controls">
                <div className="insp-sub-label">
                  {lang === 'zh' ? '常用商務快選詞' : 'Quick Presets'}
                </div>
                <div className="preset-btn-row" style={{ flexWrap: 'wrap', gap: '4px' }}>
                  {WATERMARK_TEXT_PRESETS.map((item) => (
                    <button
                      key={item.val}
                      type="button"
                      className={`preset-chip ${watermark.text === item.val ? 'active' : ''}`}
                      onClick={() => updateWatermark({ text: item.val })}
                    >
                      {lang === 'zh' ? item.zh : item.en}
                    </button>
                  ))}
                </div>

                <label className="insp-field-col">
                  <span>{lang === 'zh' ? '自訂浮水印文字' : 'Watermark Text'}</span>
                  <input
                    type="text"
                    value={watermark.text}
                    placeholder={lang === 'zh' ? '輸入浮水印文字...' : 'Enter watermark text...'}
                    onChange={(e) => updateWatermark({ text: e.target.value })}
                  />
                </label>

                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '安全字型' : 'Safe Font'}</span>
                  <select
                    value={watermark.fontFamily}
                    onChange={(e) => updateWatermark({ fontFamily: e.target.value as SafeFontName })}
                  >
                    {SAFE_FONTS.map((f) => (
                      <option key={f} value={f}>
                        {lang === 'zh' ? SAFE_FONT_LABELS[f].zh : SAFE_FONT_LABELS[f].en}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '文字尺寸' : 'Font Size'}</span>
                  <select
                    value={watermark.fontSizePt}
                    onChange={(e) => updateWatermark({ fontSizePt: Number(e.target.value) })}
                  >
                    <option value={36}>{lang === 'zh' ? '小 (36 pt)' : 'Small (36 pt)'}</option>
                    <option value={54}>{lang === 'zh' ? '標準 (54 pt)' : 'Medium (54 pt)'}</option>
                    <option value={72}>{lang === 'zh' ? '大 (72 pt)' : 'Large (72 pt)'}</option>
                    <option value={90}>{lang === 'zh' ? '特大 (90 pt)' : 'Extra Large (90 pt)'}</option>
                  </select>
                </label>

                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '排列方向' : 'Layout'}</span>
                  <select
                    value={watermark.layout}
                    onChange={(e) => updateWatermark({ layout: e.target.value as WatermarkLayout })}
                  >
                    <option value="diagonal">{lang === 'zh' ? '斜向 (-45°)' : 'Diagonal (-45°)'}</option>
                    <option value="horizontal">{lang === 'zh' ? '水平 (0°)' : 'Horizontal (0°)'}</option>
                  </select>
                </label>

                <div className="insp-sub-label">
                  {lang === 'zh' ? '浮水印色彩' : 'Watermark Color'}
                </div>
                <div className="insp-swatch-grid">
                  {WATERMARK_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`insp-color-dot ${watermark.color === hex ? 'active' : ''}`}
                      style={{ backgroundColor: hex }}
                      onClick={() => updateWatermark({ color: hex })}
                      title={hex}
                    />
                  ))}
                </div>

                <label className="insp-field-col" style={{ marginTop: 6 }}>
                  <span>
                    {lang === 'zh'
                      ? `不透明度 (刷淡程度)：${Math.round(watermark.opacity * 100)}%`
                      : `Opacity: ${Math.round(watermark.opacity * 100)}%`}
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={80}
                    step={2}
                    value={Math.round(watermark.opacity * 100)}
                    onChange={(e) => updateWatermark({ opacity: Number(e.target.value) / 100 })}
                  />
                </label>
              </div>
            )}

            {watermark.type === 'image' && (
              <div className="insp-watermark-controls">
                <button
                  type="button"
                  className="insp-action-btn"
                  onClick={onPickWatermarkImage}
                  style={{ marginBottom: 8 }}
                >
                  <ImagePlus size={13} />
                  <span>
                    {watermark.imageDataUrl
                      ? lang === 'zh'
                        ? '更換浮水印圖片 (300 DPI PNG)...'
                        : 'Change Watermark Image...'
                      : lang === 'zh'
                      ? '選擇浮水印圖片 (300 DPI PNG)...'
                      : 'Select Watermark Image...'}
                  </span>
                </button>

                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '縮放比例' : 'Image Scale'}</span>
                  <select
                    value={watermark.imageScale}
                    onChange={(e) => updateWatermark({ imageScale: Number(e.target.value) })}
                  >
                    <option value={50}>50%</option>
                    <option value={75}>75%</option>
                    <option value={100}>100%</option>
                    <option value={125}>125%</option>
                    <option value={150}>150%</option>
                    <option value={200}>200%</option>
                  </select>
                </label>

                <label className="insp-field-col" style={{ marginTop: 6 }}>
                  <span>
                    {lang === 'zh'
                      ? `刷淡不透明度：${Math.round(watermark.opacity * 100)}%`
                      : `Washout Opacity: ${Math.round(watermark.opacity * 100)}%`}
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={80}
                    step={2}
                    value={Math.round(watermark.opacity * 100)}
                    onChange={(e) => updateWatermark({ opacity: Number(e.target.value) / 100 })}
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {activeTab === 'paragraph' && (
          <div className="insp-section">
            <div className="insp-group-title">
              {lang === 'zh'
                ? '字體與字級設定（中英分開設定）'
                : 'Font & Size (Separate CJK & Latin)'}
            </div>

            {selectedBlock && selectedSpacingCategory ? (
              <div className="insp-sub-label" style={{ marginBottom: 6 }}>
                {lang === 'zh'
                  ? `目前選取（預設僅調整此單一區塊）：${SPACING_CATEGORY_LABELS[activeCategory].zh}`
                  : `Selected (Adjusts single block by default): ${SPACING_CATEGORY_LABELS[activeCategory].en}`}
              </div>
            ) : (
              <label className="insp-field-row">
                <span>{lang === 'zh' ? '目標層級' : 'Target Layer'}</span>
                <select
                  value={fallbackCategory}
                  onChange={(e) => setFallbackCategory(e.target.value as SpacingCategoryKey)}
                >
                  {(Object.keys(SPACING_CATEGORY_LABELS) as SpacingCategoryKey[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {lang === 'zh'
                        ? SPACING_CATEGORY_LABELS[cat].zh
                        : SPACING_CATEGORY_LABELS[cat].en}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '中文字型 (CJK)' : 'Chinese Font (CJK)'}</span>
              <select
                value={currentCjkFont}
                onChange={(e) => onChangeCjkFont(e.target.value as SafeFontName)}
              >
                <optgroup label={lang === 'zh' ? '繁體中文安全字型' : 'CJK Safe Fonts'}>
                  {CJK_SAFE_FONTS.map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>
                      {lang === 'zh' ? SAFE_FONT_SHORT_LABELS[f].zh : SAFE_FONT_SHORT_LABELS[f].en}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={lang === 'zh' ? '西文安全字型' : 'Western Safe Fonts'}>
                  {LATIN_SAFE_FONTS.map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>
                      {SAFE_FONT_SHORT_LABELS[f].en}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '英文字型 (ASCII)' : 'English Font (ASCII)'}</span>
              <select
                value={currentLatinFont}
                onChange={(e) => onChangeLatinFont(e.target.value as SafeFontName)}
              >
                <optgroup label={lang === 'zh' ? '西文安全字型' : 'Western Safe Fonts'}>
                  {LATIN_SAFE_FONTS.map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>
                      {SAFE_FONT_SHORT_LABELS[f].en}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={lang === 'zh' ? '繁體中文安全字型' : 'CJK Safe Fonts'}>
                  {CJK_SAFE_FONTS.map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>
                      {lang === 'zh' ? SAFE_FONT_SHORT_LABELS[f].zh : SAFE_FONT_SHORT_LABELS[f].en}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '字級大小 (pt)' : 'Font Size (pt)'}</span>
              <select
                value={currentFontSize}
                onChange={(e) => onChangeFontSize(Number(e.target.value))}
              >
                {FONT_SIZE_PRESETS.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} pt
                  </option>
                ))}
              </select>
            </label>

            <div className="insp-section-break-box" style={{ marginTop: 6, marginBottom: 8 }}>
              <button
                type="button"
                className="insp-action-btn"
                onClick={() =>
                  onApplyFontByScope('category', activeCategory, {
                    cjkFont: currentCjkFont,
                    latinFont: currentLatinFont,
                    fontSizePt: currentFontSize,
                  })
                }
                title={
                  lang === 'zh'
                    ? `將中文字型「${SAFE_FONT_SHORT_LABELS[currentCjkFont].zh}」、英文字型「${SAFE_FONT_SHORT_LABELS[currentLatinFont].en}」與字級 ${currentFontSize}pt 一鍵套用至全文件所有「${SPACING_CATEGORY_LABELS[activeCategory].zh}」（不影響其他層級之標題或內文字級）`
                    : `Apply CJK font ${currentCjkFont}, Latin font ${currentLatinFont}, and ${currentFontSize}pt to all ${SPACING_CATEGORY_LABELS[activeCategory].en} blocks`
                }
              >
                <span>
                  {lang === 'zh'
                    ? `套用字體與字級至所有「${SPACING_CATEGORY_LABELS[activeCategory].zh}」(${sameCategoryCount} 處)`
                    : `Apply Font & Size to All "${SPACING_CATEGORY_LABELS[activeCategory].en}" (${sameCategoryCount})`}
                </span>
              </button>

              <button
                type="button"
                className="insp-sub-btn"
                onClick={() =>
                  onApplyFontByScope('all_keep_size', activeCategory, {
                    cjkFont: currentCjkFont,
                    latinFont: currentLatinFont,
                    fontSizePt: currentFontSize,
                  })
                }
                title={
                  lang === 'zh'
                    ? `將中文字型「${SAFE_FONT_SHORT_LABELS[currentCjkFont].zh}」與英文字型「${SAFE_FONT_SHORT_LABELS[currentLatinFont].en}」統一套用至全文件所有段落、標題、表格與提示框，同時保留各標題與內文原有的字級大小`
                    : 'Apply CJK & Latin fonts across the entire document while keeping existing heading/body font sizes'
                }
              >
                {lang === 'zh'
                  ? `套用中英文字型至全文件所有文字 (保留各層級字級)`
                  : `Apply CJK & Latin Fonts to Entire Doc (Keep Sizes)`}
              </button>
            </div>

            <div className="insp-sep" />
            <div className="insp-group-title">
              {lang === 'zh'
                ? '文字行高與段落間距設定'
                : 'Line Height & Paragraph Spacing'}
            </div>

            {selectedBlock && selectedBlock.type === 'paragraph' && (
              <label className="insp-field-row">
                <span>{lang === 'zh' ? '段落層級' : 'Style'}</span>
                <select
                  value={selectedBlock.style}
                  onChange={(e) => {
                    const nextStyle = e.target.value as ParagraphStyleName;
                    const styleDef = getStyleSpacingForCategory(pageSetup, nextStyle);
                    onUpdateSelectedBlock((b) =>
                      b.type === 'paragraph'
                        ? {
                            ...b,
                            style: nextStyle,
                            lineSpacing: styleDef.lineSpacing,
                            spaceBeforePt: styleDef.spaceBeforePt,
                            spaceAfterPt: styleDef.spaceAfterPt,
                          }
                        : b
                    );
                  }}
                >
                  <option value="Normal">Normal (一般內文)</option>
                  <option value="Title">Title (主標題)</option>
                  <option value="Subtitle">Subtitle (副標題)</option>
                  <option value="Heading 1">Heading 1 (一階標題)</option>
                  <option value="Heading 2">Heading 2 (二階標題)</option>
                  <option value="Heading 3">Heading 3 (三階標題)</option>
                  <option value="Heading 4">Heading 4 (四階標題)</option>
                </select>
              </label>
            )}

            <div className="insp-sub-label">
              {lang === 'zh' ? '常用行高倍數快選' : 'Quick Line Height Presets'}
            </div>
            <div className="preset-btn-row" style={{ flexWrap: 'wrap', gap: '4px', marginBottom: 6 }}>
              {LINE_SPACING_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`preset-chip ${
                    Math.abs(currentSpacing.lineSpacing - preset) < 0.01 ? 'active' : ''
                  }`}
                  onClick={() => updateCurrentBlockSpacing({ lineSpacing: preset })}
                >
                  {preset}x
                </button>
              ))}
            </div>

            <label className="insp-field-row">
              <span>{lang === 'zh' ? '自訂行高倍數 (1.0~3.0)' : 'Custom Line Height (1.0~3.0)'}</span>
              <input
                type="number"
                min={1.0}
                max={3.0}
                step={0.05}
                value={currentSpacing.lineSpacing}
                onChange={(e) =>
                  updateCurrentBlockSpacing({
                    lineSpacing: Number(e.target.value) || 1.15,
                  })
                }
                style={{ width: 84, textAlign: 'right' }}
              />
            </label>

            <div className="margin-grid-2x2" style={{ marginTop: 6 }}>
              <label className="insp-mini-field">
                <span>{lang === 'zh' ? '段前間距 (pt)' : 'Before (pt)'}</span>
                <input
                  type="number"
                  min={0}
                  max={72}
                  step={1}
                  value={currentSpacing.spaceBeforePt}
                  onChange={(e) =>
                    updateCurrentBlockSpacing({
                      spaceBeforePt: Math.max(0, Math.min(72, Number(e.target.value) || 0)),
                    })
                  }
                />
              </label>
              <label className="insp-mini-field">
                <span>{lang === 'zh' ? '段後間距 (pt)' : 'After (pt)'}</span>
                <input
                  type="number"
                  min={0}
                  max={72}
                  step={1}
                  value={currentSpacing.spaceAfterPt}
                  onChange={(e) =>
                    updateCurrentBlockSpacing({
                      spaceAfterPt: Math.max(0, Math.min(72, Number(e.target.value) || 0)),
                    })
                  }
                />
              </label>

              {selectedBlock && selectedBlock.type === 'paragraph' && (
                <>
                  <label className="insp-mini-field">
                    <span>{lang === 'zh' ? '左縮排 (pt)' : 'Left Indent (pt)'}</span>
                    <input
                      type="number"
                      min={0}
                      max={288}
                      step={6}
                      value={Number((selectedBlock.leftIndentPt || 0).toFixed(1))}
                      onChange={(e) => {
                        const nextLeft = Math.max(0, Math.min(288, Number(e.target.value) || 0));
                        onUpdateSelectedBlock((b) =>
                          b.type === 'paragraph'
                            ? {
                                ...b,
                                leftIndentPt: nextLeft,
                                firstLineIndentPt:
                                  b.firstLineIndentPt < 0
                                    ? Math.max(-nextLeft, b.firstLineIndentPt)
                                    : b.firstLineIndentPt,
                              }
                            : b
                        );
                      }}
                    />
                  </label>
                  <label className="insp-mini-field">
                    <span>{lang === 'zh' ? '右縮排 (pt)' : 'Right Indent (pt)'}</span>
                    <input
                      type="number"
                      min={0}
                      max={288}
                      step={6}
                      value={Number((selectedBlock.rightIndentPt || 0).toFixed(1))}
                      onChange={(e) => {
                        const nextRight = Math.max(0, Math.min(288, Number(e.target.value) || 0));
                        onUpdateSelectedBlock((b) =>
                          b.type === 'paragraph'
                            ? { ...b, rightIndentPt: nextRight }
                            : b
                        );
                      }}
                    />
                  </label>
                  <label className="insp-mini-field">
                    <span>
                      {lang === 'zh'
                        ? (selectedBlock.firstLineIndentPt || 0) < 0
                          ? '凸排 (負值 pt)'
                          : '首行 / 凸排 (pt)'
                        : (selectedBlock.firstLineIndentPt || 0) < 0
                        ? 'Hanging (-pt)'
                        : 'First / Hanging (pt)'}
                    </span>
                    <input
                      type="number"
                      min={-Math.round(selectedBlock.leftIndentPt || 0)}
                      max={144}
                      step={6}
                      value={Number((selectedBlock.firstLineIndentPt || 0).toFixed(1))}
                      onChange={(e) => {
                        const minHanging = -(selectedBlock.leftIndentPt || 0);
                        const rawVal = Number(e.target.value) || 0;
                        const clamped = Math.max(minHanging, Math.min(144, rawVal));
                        onUpdateSelectedBlock((b) =>
                          b.type === 'paragraph'
                            ? { ...b, firstLineIndentPt: clamped }
                            : b
                        );
                      }}
                    />
                  </label>
                </>
              )}
            </div>

            <div className="insp-sep" />
            <div className="insp-group-title">
              {lang === 'zh'
                ? '全文件同階層級 ／ 整份文件批次套用'
                : 'Batch Apply to Same Layer / Whole Document'}
            </div>
            <div className="insp-sub-label" style={{ marginBottom: 6, lineHeight: 1.45 }}>
              {lang === 'zh'
                ? '上方數值預設僅套用至目前選取之單一區塊。您可點擊下方按鈕，將目前的行高與段距一鍵同步至全文件所有同階層級（不影響其他層級），或套用至整份文件：'
                : 'Changes above apply to the current block by default. Click below to sync across all blocks of the same layer or the entire document:'}
            </div>

            <div className="insp-section-break-box">
              <button
                type="button"
                className="insp-action-btn"
                onClick={() =>
                  onApplySpacingByScope('category', activeCategory, currentSpacing)
                }
                title={
                  lang === 'zh'
                    ? `將行高 ${currentSpacing.lineSpacing}x、段前 ${currentSpacing.spaceBeforePt}pt、段後 ${currentSpacing.spaceAfterPt}pt 套用至全文件所有「${SPACING_CATEGORY_LABELS[activeCategory].zh}」並設為該層級預設值（其他層級完全不受影響）`
                    : `Apply ${currentSpacing.lineSpacing}x line height and ${currentSpacing.spaceBeforePt}pt/${currentSpacing.spaceAfterPt}pt spacing to all ${SPACING_CATEGORY_LABELS[activeCategory].en} blocks`
                }
              >
                <span>
                  {lang === 'zh'
                    ? `套用至全文件所有「${SPACING_CATEGORY_LABELS[activeCategory].zh}」(${sameCategoryCount} 處)`
                    : `Apply to All "${SPACING_CATEGORY_LABELS[activeCategory].en}" (${sameCategoryCount})`}
                </span>
              </button>

              <button
                type="button"
                className="insp-sub-btn"
                onClick={() =>
                  onApplySpacingByScope('all', activeCategory, currentSpacing)
                }
                title={
                  lang === 'zh'
                    ? `將行高 ${currentSpacing.lineSpacing}x、段前 ${currentSpacing.spaceBeforePt}pt、段後 ${currentSpacing.spaceAfterPt}pt 統一套用至整份文件所有段落、提示框與表格`
                    : 'Apply current line height and paragraph spacing to the entire document'
                }
              >
                {lang === 'zh'
                  ? `套用至全文件所有文字與元件 (共 ${totalSpacedBlockCount} 處統一)`
                  : `Apply to Entire Document (${totalSpacedBlockCount} blocks)`}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'element' && (
          <div className="insp-section">
            {selectedBlock?.type === 'table' && (
              <>
                <div className="insp-group-title">
                  {lang === 'zh' ? '表格與儲存格樣式' : 'Table & Cell Properties'}
                </div>
                <label className="insp-checkbox-row">
                  <input
                    type="checkbox"
                    checked={selectedBlock.headerRow}
                    onChange={(e) =>
                      onUpdateSelectedBlock((b) =>
                        b.type === 'table' ? { ...b, headerRow: e.target.checked } : b
                      )
                    }
                  />
                  <span>{lang === 'zh' ? '啟用首列標題列底色' : 'Enable Header Row Styling'}</span>
                </label>

                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '框線粗細 (pt)' : 'Border Width (pt)'}</span>
                  <select
                    value={selectedBlock.borderWidthPt}
                    onChange={(e) =>
                      onUpdateSelectedBlock((b) =>
                        b.type === 'table' ? { ...b, borderWidthPt: Number(e.target.value) } : b
                      )
                    }
                  >
                    <option value={0.5}>0.5 pt</option>
                    <option value={1}>1.0 pt</option>
                    <option value={1.5}>1.5 pt</option>
                    <option value={2}>2.0 pt</option>
                  </select>
                </label>

                {selectedCell && (
                  <>
                    <div className="insp-sep" />
                    <div className="insp-group-title">
                      {lang === 'zh'
                        ? `選中儲存格 (第 ${selectedCell.row + 1} 列, 第 ${selectedCell.col + 1} 欄)`
                        : `Selected Cell (R${selectedCell.row + 1}, C${selectedCell.col + 1})`}
                    </div>

                    <div className="insp-sub-label">
                      {lang === 'zh' ? '儲存格合併與分割' : 'Merge & Split Cells'}
                    </div>
                    <div className="insp-section-break-box" style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="insp-action-btn"
                          style={{ flex: 1 }}
                          onClick={() =>
                            onUpdateSelectedBlock((b) =>
                              b.type === 'table'
                                ? mergeTableCellRight(b, selectedCell.row, selectedCell.col)
                                : b
                            )
                          }
                          title={
                            lang === 'zh'
                              ? '將目前儲存格與右側相鄰儲存格水平合併'
                              : 'Merge current cell with the cell to its right'
                          }
                        >
                          <span>{lang === 'zh' ? '向右合併' : 'Merge Right'}</span>
                        </button>
                        <button
                          type="button"
                          className="insp-action-btn"
                          style={{ flex: 1 }}
                          onClick={() =>
                            onUpdateSelectedBlock((b) =>
                              b.type === 'table'
                                ? mergeTableCellDown(b, selectedCell.row, selectedCell.col)
                                : b
                            )
                          }
                          title={
                            lang === 'zh'
                              ? '將目前儲存格與下方相鄰儲存格垂直合併'
                              : 'Merge current cell with the cell below it'
                          }
                        >
                          <span>{lang === 'zh' ? '向下合併' : 'Merge Down'}</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="insp-sub-btn"
                        onClick={() =>
                          onUpdateSelectedBlock((b) =>
                            b.type === 'table'
                              ? unmergeTableCell(b, selectedCell.row, selectedCell.col)
                              : b
                          )
                        }
                        title={
                          lang === 'zh'
                            ? '將已合併的儲存格還原為獨立儲存格'
                            : 'Restore merged cell back to individual cells'
                        }
                      >
                        {lang === 'zh' ? '取消合併儲存格 (還原分割)' : 'Unmerge Selected Cell'}
                      </button>
                    </div>

                    <label className="insp-field-row" style={{ marginBottom: 8 }}>
                      <span>{lang === 'zh' ? '垂直對齊' : 'Vertical Align'}</span>
                      <select
                        value={
                          selectedBlock.rows[selectedCell.row]?.[selectedCell.col]?.vAlign || 'top'
                        }
                        onChange={(e) => {
                          const nextVAlign = e.target.value as 'top' | 'middle' | 'bottom';
                          onUpdateSelectedBlock((b) => {
                            if (b.type !== 'table') return b;
                            const nextRows = b.rows.map((r, ri) =>
                              ri === selectedCell.row
                                ? r.map((c, ci) =>
                                    ci === selectedCell.col ? { ...c, vAlign: nextVAlign } : c
                                  )
                                : r
                            );
                            return { ...b, rows: nextRows };
                          });
                        }}
                      >
                        <option value="top">{lang === 'zh' ? '靠上 (Top)' : 'Top'}</option>
                        <option value="middle">{lang === 'zh' ? '垂直置中 (Middle)' : 'Middle'}</option>
                        <option value="bottom">{lang === 'zh' ? '靠下 (Bottom)' : 'Bottom'}</option>
                      </select>
                    </label>

                    <div className="insp-sub-label">
                      {lang === 'zh' ? '儲存格底色' : 'Cell Background Shading'}
                    </div>
                    <div className="swatch-grid">
                      {[null, '#EBF5FF', '#F0FDF4', '#FEFCE8', '#FEF2F2', '#F8FAFC', '#E2E8F0'].map(
                        (bg, idx) => (
                          <button
                            key={bg || `none-${idx}`}
                            type="button"
                            className="swatch-btn"
                            style={{
                              backgroundColor: bg || '#ffffff',
                              border: '1px solid #94a3b8',
                            }}
                            title={bg || 'Clear Shading'}
                            onClick={() =>
                              onUpdateSelectedBlock((b) => {
                                if (b.type !== 'table') return b;
                                const nextRows = b.rows.map((r, ri) =>
                                  ri === selectedCell.row
                                    ? r.map((c, ci) =>
                                        ci === selectedCell.col ? { ...c, backgroundColor: bg } : c
                                      )
                                    : r
                                );
                                return { ...b, rows: nextRows };
                              })
                            }
                          >
                            {!bg && <span className="no-color-slash">/</span>}
                          </button>
                        )
                      )}
                    </div>
                  </>
                )}
              </>
            )}

            {selectedBlock?.type === 'toc' && (
              <>
                <div className="insp-group-title">
                  {lang === 'zh' ? '自動目錄設定' : 'Table of Contents Settings'}
                </div>
                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '目錄模式' : 'TOC Mode'}</span>
                  <select
                    value={
                      selectedBlock.entries &&
                      selectedBlock.entries.length > 0 &&
                      selectedBlock.mode !== 'dynamic'
                        ? 'imported'
                        : 'dynamic'
                    }
                    onChange={(e) => {
                      const nextMode = e.target.value as 'imported' | 'dynamic';
                      onUpdateSelectedBlock((b) =>
                        b.type === 'toc' ? { ...b, mode: nextMode } : b
                      );
                    }}
                  >
                    {selectedBlock.entries && selectedBlock.entries.length > 0 && (
                      <option value="imported">
                        {lang === 'zh'
                          ? `保留原始頁碼目錄 (${selectedBlock.entries.length} 項)`
                          : `Original Page TOC (${selectedBlock.entries.length})`}
                      </option>
                    )}
                    <option value="dynamic">
                      {lang === 'zh' ? '動態同步標題大綱 (H1~H4)' : 'Dynamic Heading Outline (H1-H4)'}
                    </option>
                  </select>
                </label>
              </>
            )}

            {selectedBlock?.type === 'callout' && (
              <>
                <div className="insp-group-title">
                  {lang === 'zh' ? '單格底色區塊設定' : 'Shaded Callout / Code Box'}
                </div>
                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '區塊類型' : 'Variant'}</span>
                  <select
                    value={selectedBlock.variant}
                    onChange={(e) => {
                      const v = e.target.value as CalloutVariant;
                      const map: Record<CalloutVariant, { bg: string; border: string; font: SafeFontName }> = {
                        info: { bg: '#F0F7FF', border: '#0775BF', font: 'Microsoft JhengHei' },
                        warning: { bg: '#FFFBEB', border: '#D97706', font: 'Microsoft JhengHei' },
                        success: { bg: '#ECFDF5', border: '#059669', font: 'Microsoft JhengHei' },
                        code: { bg: '#F8FAFC', border: '#334155', font: 'Courier New' },
                      };
                      const cfg = map[v];
                      onUpdateSelectedBlock((b) =>
                        b.type === 'callout'
                          ? {
                              ...b,
                              variant: v,
                              backgroundColor: cfg.bg,
                              borderColor: cfg.border,
                              fontFamily: cfg.font,
                            }
                          : b
                      );
                    }}
                  >
                    <option value="info">{lang === 'zh' ? '商務資訊 (Info)' : 'Business Info'}</option>
                    <option value="warning">{lang === 'zh' ? '注意事項 (Warning)' : 'Warning'}</option>
                    <option value="success">{lang === 'zh' ? '核准通過 (Success)' : 'Success'}</option>
                    <option value="code">{lang === 'zh' ? '程式碼區塊 (Code)' : 'Code Block'}</option>
                  </select>
                </label>
              </>
            )}

            {selectedBlock?.type === 'image' && (
              <>
                <div className="insp-group-title">
                  {lang === 'zh' ? '圖片尺寸與對齊' : 'Image Size & Alignment'}
                </div>
                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '顯示寬度 (px)' : 'Width (px)'}</span>
                  <input
                    type="number"
                    min={80}
                    max={720}
                    step={20}
                    value={selectedBlock.widthPx}
                    onChange={(e) => {
                      const nextW = Math.max(80, Math.min(720, Number(e.target.value) || 320));
                      onUpdateSelectedBlock((b) => {
                        if (b.type !== 'image') return b;
                        const ratio = b.heightPx / Math.max(1, b.widthPx);
                        return {
                          ...b,
                          widthPx: nextW,
                          heightPx: Math.max(48, Math.round(nextW * ratio)),
                        };
                      });
                    }}
                  />
                </label>
                <label className="insp-field-row">
                  <span>{lang === 'zh' ? '圖片對齊' : 'Alignment'}</span>
                  <select
                    value={selectedBlock.align}
                    onChange={(e) =>
                      onUpdateSelectedBlock((b) =>
                        b.type === 'image'
                          ? { ...b, align: e.target.value as 'left' | 'center' | 'right' }
                          : b
                      )
                    }
                  >
                    <option value="left">{lang === 'zh' ? '靠左' : 'Left'}</option>
                    <option value="center">{lang === 'zh' ? '置中' : 'Center'}</option>
                    <option value="right">{lang === 'zh' ? '靠右' : 'Right'}</option>
                  </select>
                </label>
              </>
            )}

            {selectedBlock?.type === 'drawing' && (() => {
              const selSet = new Set(selectedDrawingItemIds);
              const selShapes = selectedBlock.shapes.filter((s) => selSet.has(s.id));
              const selConns = selectedBlock.connectors.filter((c) => selSet.has(c.id));
              const primaryShape = selShapes[0] || null;
              const primaryConn = selConns[0] || null;

              const patchSelectedShapes = (patch: Partial<DrawingShapeItem>) => {
                onUpdateSelectedBlock((b) => {
                  if (b.type !== 'drawing') return b;
                  return syncDrawingConnectors({
                    ...b,
                    shapes: b.shapes.map((s) => (selSet.has(s.id) ? { ...s, ...patch } : s)),
                  });
                });
              };

              const patchSelectedConns = (patch: Partial<DrawingConnectorItem>) => {
                onUpdateSelectedBlock((b) => {
                  if (b.type !== 'drawing') return b;
                  return {
                    ...b,
                    connectors: b.connectors.map((c) => (selSet.has(c.id) ? { ...c, ...patch } : c)),
                  };
                });
              };

              const reorderShapes = (mode: 'front' | 'back') => {
                onUpdateSelectedBlock((b) => {
                  if (b.type !== 'drawing') return b;
                  const unselected = b.shapes.filter((s) => !selSet.has(s.id));
                  const selected = b.shapes.filter((s) => selSet.has(s.id));
                  return {
                    ...b,
                    shapes: mode === 'front' ? [...unselected, ...selected] : [...selected, ...unselected],
                  };
                });
              };

              const applyAlign = (action: ShapeAlignAction) => {
                onUpdateSelectedBlock((b) =>
                  b.type === 'drawing' ? alignOrDistributeShapes(b, selectedDrawingItemIds, action) : b
                );
              };

              return (
                <>
                  <div className="insp-group-title">
                    {lang === 'zh' ? '繪圖畫布設定（原生向量）' : 'Drawing Canvas (Native Vector)'}
                  </div>
                  <div className="insp-two-col-grid">
                    <label className="insp-mini-field">
                      <span>{lang === 'zh' ? '寬度 (px)' : 'Width (px)'}</span>
                      <input
                        type="number"
                        min={160}
                        max={720}
                        step={20}
                        value={selectedBlock.widthPx}
                        onChange={(e) => {
                          const w = Math.max(160, Math.min(720, Number(e.target.value) || 560));
                          onUpdateSelectedBlock((b) => (b.type === 'drawing' ? { ...b, widthPx: w } : b));
                        }}
                      />
                    </label>
                    <label className="insp-mini-field">
                      <span>{lang === 'zh' ? '高度 (px)' : 'Height (px)'}</span>
                      <input
                        type="number"
                        min={100}
                        max={760}
                        step={20}
                        value={selectedBlock.heightPx}
                        onChange={(e) => {
                          const h = Math.max(100, Math.min(760, Number(e.target.value) || 260));
                          onUpdateSelectedBlock((b) => (b.type === 'drawing' ? { ...b, heightPx: h } : b));
                        }}
                      />
                    </label>
                  </div>
                  <label className="insp-field-row">
                    <span>{lang === 'zh' ? '畫布對齊' : 'Canvas Align'}</span>
                    <select
                      value={selectedBlock.align}
                      onChange={(e) =>
                        onUpdateSelectedBlock((b) =>
                          b.type === 'drawing'
                            ? { ...b, align: e.target.value as 'left' | 'center' | 'right' }
                            : b
                        )
                      }
                    >
                      <option value="left">{lang === 'zh' ? '靠左' : 'Left'}</option>
                      <option value="center">{lang === 'zh' ? '置中' : 'Center'}</option>
                      <option value="right">{lang === 'zh' ? '靠右' : 'Right'}</option>
                    </select>
                  </label>
                  <label className="insp-field-row">
                    <span>{lang === 'zh' ? '畫布底色與框線' : 'Canvas Backdrop'}</span>
                    <select
                      value={`${selectedBlock.backgroundColor}|${selectedBlock.borderColor}`}
                      onChange={(e) => {
                        const [bg, bdr] = e.target.value.split('|');
                        onUpdateSelectedBlock((b) =>
                          b.type === 'drawing' ? { ...b, backgroundColor: bg, borderColor: bdr } : b
                        );
                      }}
                    >
                      <option value="#FFFFFF|#CBD5E1">{lang === 'zh' ? '純白底 ＋ 細灰框' : 'White + Border'}</option>
                      <option value="#F8FAFC|#CBD5E1">{lang === 'zh' ? '淺灰底 ＋ 細灰框' : 'Light Gray + Border'}</option>
                      <option value="transparent|transparent">{lang === 'zh' ? '透明無外框' : 'Transparent'}</option>
                    </select>
                  </label>

                  {/* Multi-select Align & Distribute */}
                  {selShapes.length >= 2 && (
                    <>
                      <div className="insp-group-title">
                        {lang === 'zh'
                          ? `多選排列對齊 (${selShapes.length} 個圖形)`
                          : `Align & Distribute (${selShapes.length})`}
                      </div>
                      <div className="insp-preset-row">
                        <button type="button" className="insp-pill-btn" onClick={() => applyAlign('left')}>
                          {lang === 'zh' ? '靠左' : 'Left'}
                        </button>
                        <button type="button" className="insp-pill-btn" onClick={() => applyAlign('centerH')}>
                          {lang === 'zh' ? '水平中' : 'Center H'}
                        </button>
                        <button type="button" className="insp-pill-btn" onClick={() => applyAlign('right')}>
                          {lang === 'zh' ? '靠右' : 'Right'}
                        </button>
                        <button type="button" className="insp-pill-btn" onClick={() => applyAlign('top')}>
                          {lang === 'zh' ? '靠上' : 'Top'}
                        </button>
                        <button type="button" className="insp-pill-btn" onClick={() => applyAlign('centerV')}>
                          {lang === 'zh' ? '垂直中' : 'Center V'}
                        </button>
                        <button type="button" className="insp-pill-btn" onClick={() => applyAlign('bottom')}>
                          {lang === 'zh' ? '靠下' : 'Bottom'}
                        </button>
                      </div>
                      {selShapes.length >= 3 && (
                        <div className="insp-preset-row" style={{ marginTop: 4 }}>
                          <button type="button" className="insp-pill-btn" onClick={() => applyAlign('distributeH')}>
                            {lang === 'zh' ? '水平等距分佈' : 'Distribute H'}
                          </button>
                          <button type="button" className="insp-pill-btn" onClick={() => applyAlign('distributeV')}>
                            {lang === 'zh' ? '垂直等距分佈' : 'Distribute V'}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {/* Selected Geometric Shape Properties */}
                  {primaryShape && (
                    <>
                      <div className="insp-group-title">
                        {lang === 'zh' ? '幾何圖形樣式' : 'Geometric Shape Style'}
                      </div>
                      <label className="insp-field-row">
                        <span>{lang === 'zh' ? '形狀類型' : 'Shape Kind'}</span>
                        <select
                          value={primaryShape.kind}
                          onChange={(e) => patchSelectedShapes({ kind: e.target.value as DrawingShapeKind })}
                        >
                          {DRAWING_SHAPE_CATALOG.map((cat) => (
                            <option key={cat.kind} value={cat.kind}>
                              {lang === 'zh' ? cat.labelZh : cat.labelEn}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="insp-sub-label">
                        {lang === 'zh' ? '填滿顏色 (純色交集)' : 'Fill Color'}
                      </div>
                      <div className="swatch-grid">
                        {DRAWING_FILL_SWATCHES.map((clr) => (
                          <button
                            key={`df-${clr}`}
                            type="button"
                            className={`swatch-btn ${primaryShape.fillColor === clr ? 'active' : ''}`}
                            style={{
                              backgroundColor: clr === 'transparent' ? '#ffffff' : clr,
                              border: '1px solid #94a3b8',
                            }}
                            title={clr}
                            onClick={() => patchSelectedShapes({ fillColor: clr })}
                          >
                            {clr === 'transparent' && <span className="no-color-slash">/</span>}
                          </button>
                        ))}
                      </div>

                      <div className="insp-sub-label">
                        {lang === 'zh' ? '邊框顏色' : 'Stroke Color'}
                      </div>
                      <div className="swatch-grid">
                        {DRAWING_STROKE_SWATCHES.map((clr) => (
                          <button
                            key={`ds-${clr}`}
                            type="button"
                            className={`swatch-btn ${primaryShape.strokeColor === clr ? 'active' : ''}`}
                            style={{
                              backgroundColor: clr === 'transparent' ? '#ffffff' : clr,
                              border: '1px solid #94a3b8',
                            }}
                            title={clr}
                            onClick={() =>
                              patchSelectedShapes({
                                strokeColor: clr,
                                strokeWidthPt: clr === 'transparent' ? 0 : Math.max(1, primaryShape.strokeWidthPt || 1.5),
                              })
                            }
                          >
                            {clr === 'transparent' && <span className="no-color-slash">/</span>}
                          </button>
                        ))}
                      </div>

                      <div className="insp-two-col-grid">
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '線寬 (pt)' : 'Stroke (pt)'}</span>
                          <input
                            type="number"
                            min={0}
                            max={6}
                            step={0.5}
                            value={primaryShape.strokeWidthPt}
                            onChange={(e) =>
                              patchSelectedShapes({
                                strokeWidthPt: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                              })
                            }
                          />
                        </label>
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '旋轉角度 (°)' : 'Rotation (°)'}</span>
                          <input
                            type="number"
                            min={0}
                            max={360}
                            step={15}
                            value={Math.round(primaryShape.rotation || 0)}
                            onChange={(e) =>
                              patchSelectedShapes({
                                rotation: ((Number(e.target.value) || 0) % 360 + 360) % 360,
                              })
                            }
                          />
                        </label>
                      </div>

                      <label className="insp-field-row">
                        <span>{lang === 'zh' ? '邊框樣式' : 'Border Dash'}</span>
                        <select
                          value={primaryShape.strokeDash || 'solid'}
                          onChange={(e) =>
                            patchSelectedShapes({ strokeDash: e.target.value as StrokeDashStyle })
                          }
                        >
                          <option value="solid">{lang === 'zh' ? '實線 (Solid)' : 'Solid'}</option>
                          <option value="dashed">{lang === 'zh' ? '虛線 (Dashed)' : 'Dashed'}</option>
                          <option value="dotted">{lang === 'zh' ? '點線 (Dotted)' : 'Dotted'}</option>
                        </select>
                      </label>

                      <div className="insp-group-title">
                        {lang === 'zh' ? '圖形內文字設定' : 'Shape Text Format'}
                      </div>
                      <label className="insp-field-row">
                        <span>{lang === 'zh' ? '中文字型' : 'CJK Font'}</span>
                        <select
                          value={primaryShape.fontFamily}
                          onChange={(e) => patchSelectedShapes({ fontFamily: e.target.value as SafeFontName })}
                        >
                          {CJK_SAFE_FONTS.map((f) => (
                            <option key={`scjk-${f}`} value={f}>
                              {lang === 'zh' ? SAFE_FONT_LABELS[f].zh : SAFE_FONT_LABELS[f].en}
                            </option>
                          ))}
                          {LATIN_SAFE_FONTS.map((f) => (
                            <option key={`slat-${f}`} value={f}>
                              {lang === 'zh' ? SAFE_FONT_SHORT_LABELS[f].zh : SAFE_FONT_SHORT_LABELS[f].en}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="insp-two-col-grid">
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '字級 (pt)' : 'Size (pt)'}</span>
                          <input
                            type="number"
                            min={8}
                            max={36}
                            step={0.5}
                            value={primaryShape.fontSizePt}
                            onChange={(e) =>
                              patchSelectedShapes({
                                fontSizePt: Math.max(8, Math.min(36, Number(e.target.value) || 10.5)),
                              })
                            }
                          />
                        </label>
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '水平對齊' : 'Text Align'}</span>
                          <select
                            value={primaryShape.textAlign}
                            onChange={(e) => patchSelectedShapes({ textAlign: e.target.value as TextAlign })}
                          >
                            <option value="left">{lang === 'zh' ? '靠左' : 'Left'}</option>
                            <option value="center">{lang === 'zh' ? '置中' : 'Center'}</option>
                            <option value="right">{lang === 'zh' ? '靠右' : 'Right'}</option>
                          </select>
                        </label>
                      </div>
                      <div className="insp-preset-row">
                        <button
                          type="button"
                          className={`insp-pill-btn ${primaryShape.bold ? 'active' : ''}`}
                          onClick={() => patchSelectedShapes({ bold: !primaryShape.bold })}
                        >
                          {lang === 'zh' ? '粗體 B' : 'Bold'}
                        </button>
                        <button
                          type="button"
                          className={`insp-pill-btn ${primaryShape.italic ? 'active' : ''}`}
                          onClick={() => patchSelectedShapes({ italic: !primaryShape.italic })}
                        >
                          {lang === 'zh' ? '斜體 I' : 'Italic'}
                        </button>
                        <button
                          type="button"
                          className="insp-pill-btn"
                          onClick={() => reorderShapes('front')}
                        >
                          {lang === 'zh' ? '移至最前' : 'Bring Front'}
                        </button>
                        <button
                          type="button"
                          className="insp-pill-btn"
                          onClick={() => reorderShapes('back')}
                        >
                          {lang === 'zh' ? '移至最底' : 'Send Back'}
                        </button>
                      </div>
                      <div className="swatch-grid" style={{ marginTop: 6 }}>
                        {TEXT_COLOR_PALETTE.slice(0, 8).map((tc) => (
                          <button
                            key={`stc-${tc.hex}`}
                            type="button"
                            className={`swatch-btn ${primaryShape.textColor === tc.hex ? 'active' : ''}`}
                            style={{ backgroundColor: tc.hex, border: '1px solid #94a3b8' }}
                            title={lang === 'zh' ? tc.labelZh : tc.labelEn}
                            onClick={() => patchSelectedShapes({ textColor: tc.hex })}
                          />
                        ))}
                      </div>
                    </>
                  )}

                  {/* Selected Connector / Arrow Properties */}
                  {primaryConn && (
                    <>
                      <div className="insp-group-title">
                        {lang === 'zh' ? '連結線／箭頭樣式' : 'Connector / Arrow Style'}
                      </div>
                      <label className="insp-field-row">
                        <span>{lang === 'zh' ? '線段路由' : 'Routing'}</span>
                        <select
                          value={primaryConn.routing}
                          onChange={(e) =>
                            patchSelectedConns({ routing: e.target.value as ConnectorRouting })
                          }
                        >
                          <option value="straight">{lang === 'zh' ? '直線 (Straight)' : 'Straight Line'}</option>
                          <option value="elbow">{lang === 'zh' ? '直角折線 (Elbow)' : 'Elbow Connector'}</option>
                        </select>
                      </label>
                      <div className="insp-two-col-grid">
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '起點箭頭' : 'Start Arrow'}</span>
                          <select
                            value={primaryConn.startArrow}
                            onChange={(e) =>
                              patchSelectedConns({ startArrow: e.target.value as ArrowHeadStyle })
                            }
                          >
                            <option value="none">{lang === 'zh' ? '無' : 'None'}</option>
                            <option value="triangle">{lang === 'zh' ? '實心三角' : 'Triangle'}</option>
                            <option value="open">{lang === 'zh' ? '開放箭頭' : 'Open'}</option>
                            <option value="dot">{lang === 'zh' ? '圓點' : 'Dot'}</option>
                          </select>
                        </label>
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '終點箭頭' : 'End Arrow'}</span>
                          <select
                            value={primaryConn.endArrow}
                            onChange={(e) =>
                              patchSelectedConns({ endArrow: e.target.value as ArrowHeadStyle })
                            }
                          >
                            <option value="none">{lang === 'zh' ? '無' : 'None'}</option>
                            <option value="triangle">{lang === 'zh' ? '實心三角' : 'Triangle'}</option>
                            <option value="open">{lang === 'zh' ? '開放箭頭' : 'Open'}</option>
                            <option value="dot">{lang === 'zh' ? '圓點' : 'Dot'}</option>
                          </select>
                        </label>
                      </div>
                      <div className="insp-two-col-grid">
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '線寬 (pt)' : 'Width (pt)'}</span>
                          <input
                            type="number"
                            min={1}
                            max={6}
                            step={0.5}
                            value={primaryConn.strokeWidthPt}
                            onChange={(e) =>
                              patchSelectedConns({
                                strokeWidthPt: Math.max(1, Math.min(6, Number(e.target.value) || 2)),
                              })
                            }
                          />
                        </label>
                        <label className="insp-mini-field">
                          <span>{lang === 'zh' ? '線條樣式' : 'Dash Style'}</span>
                          <select
                            value={primaryConn.strokeDash}
                            onChange={(e) =>
                              patchSelectedConns({ strokeDash: e.target.value as StrokeDashStyle })
                            }
                          >
                            <option value="solid">{lang === 'zh' ? '實線' : 'Solid'}</option>
                            <option value="dashed">{lang === 'zh' ? '虛線' : 'Dashed'}</option>
                            <option value="dotted">{lang === 'zh' ? '點線' : 'Dotted'}</option>
                          </select>
                        </label>
                      </div>
                      <label className="insp-field-row">
                        <span>{lang === 'zh' ? '中點標籤' : 'Midpoint Label'}</span>
                        <input
                          type="text"
                          value={primaryConn.label || ''}
                          placeholder={lang === 'zh' ? '例如：是 / 否' : 'e.g. Yes / No'}
                          onChange={(e) => patchSelectedConns({ label: e.target.value })}
                        />
                      </label>
                      <div className="insp-sub-label">
                        {lang === 'zh' ? '線條顏色' : 'Connector Color'}
                      </div>
                      <div className="swatch-grid">
                        {DRAWING_STROKE_SWATCHES.filter((c) => c !== 'transparent').map((clr) => (
                          <button
                            key={`cs-${clr}`}
                            type="button"
                            className={`swatch-btn ${primaryConn.strokeColor === clr ? 'active' : ''}`}
                            style={{ backgroundColor: clr, border: '1px solid #94a3b8' }}
                            title={clr}
                            onClick={() => patchSelectedConns({ strokeColor: clr })}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        className="insp-pill-btn"
                        style={{ marginTop: 6, width: '100%' }}
                        onClick={() => {
                          onUpdateSelectedBlock((b) => {
                            if (b.type !== 'drawing') return b;
                            return {
                              ...b,
                              connectors: b.connectors.map((c) =>
                                selSet.has(c.id)
                                  ? {
                                      ...c,
                                      x1: c.x2,
                                      y1: c.y2,
                                      x2: c.x1,
                                      y2: c.y1,
                                      fromShapeId: c.toShapeId,
                                      fromPort: c.toPort,
                                      toShapeId: c.fromShapeId,
                                      toPort: c.fromPort,
                                    }
                                  : c
                              ),
                            };
                          });
                        }}
                      >
                        {lang === 'zh' ? '反轉連結線起終點方向' : 'Reverse Connector Direction'}
                      </button>
                    </>
                  )}

                  {!primaryShape && !primaryConn && (
                    <div className="insp-empty-note" style={{ marginTop: 8 }}>
                      {lang === 'zh'
                        ? '點擊畫布內的幾何圖形或連結線即可調整顏色、線寬、箭頭與對齊；雙擊可直接編輯文字，按住 Shift 或拖拉空白處可多選。'
                        : 'Click any shape or connector inside the canvas to edit style, arrows, and alignment; double-click to edit text.'}
                    </div>
                  )}
                </>
              );
            })()}

            {(!selectedBlock ||
              (selectedBlock.type !== 'table' &&
                selectedBlock.type !== 'callout' &&
                selectedBlock.type !== 'image' &&
                selectedBlock.type !== 'drawing' &&
                selectedBlock.type !== 'toc')) && (
              <div className="insp-empty-note">
                {lang === 'zh'
                  ? '點選表格、單格底色區塊、圖片或繪圖畫布，即可在此調整進階樣式、圖形、箭頭與尺寸。'
                  : 'Select a Table, Callout Box, Image, or Drawing Canvas to configure its properties.'}
              </div>
            )}
          </div>
        )}

        {activeTab === 'compat' && (
          <div className="insp-section">
            <div className="compat-status-card">
              <div className="compat-card-header">
                <CheckCircle2 size={16} className="compat-ok-icon" />
                <span>
                  {lang === 'zh'
                    ? 'Word ∩ Google Docs 100% 雙向相容防護'
                    : 'Word ∩ Google Docs 100% Verified'}
                </span>
              </div>
              <p className="compat-card-desc">
                {lang === 'zh'
                  ? '所有文字段落均自動綁定中西文安全字型與標準排版度量，確保跨平台開啟不跳字、不跑版。'
                  : 'All text paragraphs automatically bind cross-platform safe fonts and standard layout metrics.'}
              </p>
              <button
                type="button"
                className="remake-assistant-btn"
                onClick={onNormalizeAllBlocks}
              >
                <Wand2 size={14} />
                <span>
                  {lang === 'zh'
                    ? '執行全文件相容性巡檢與一鍵正規化'
                    : 'Run Full Compatibility Sanitizer'}
                </span>
              </button>
            </div>

            {wasNormalizedOnImport && (
              <div className="non-overwrite-banner">
                <AlertTriangle size={14} />
                <span>
                  {lang === 'zh'
                    ? '非覆寫安全保護中：此檔案匯入時已經過正規化，自動存檔已暫停，請按 Ctrl+S 確認寫入。'
                    : 'Non-Overwrite Protection Active: Auto-save paused until manual Ctrl+S.'}
                </span>
              </div>
            )}

            <div className="insp-sep" />
            <div className="insp-group-title">
              <span>
                {lang === 'zh'
                  ? `匯入正規化診斷紀錄 (${notices.length})`
                  : `Normalization Diagnostics (${notices.length})`}
              </span>
              {notices.length > 0 && (
                <button type="button" className="link-clear-btn" onClick={onClearNotices}>
                  {lang === 'zh' ? '清除紀錄' : 'Clear'}
                </button>
              )}
            </div>

            {notices.length === 0 ? (
              <div className="insp-empty-note">
                {lang === 'zh'
                  ? '目前文件無任何非白名單字型或跨平台不相容項目。'
                  : 'Zero compatibility warnings. All fonts and elements are strictly in the intersection.'}
              </div>
            ) : (
              <div className="notice-list">
                {notices.map((n) => (
                  <div key={n.id} className="notice-card">
                    <div className="notice-code-tag">{n.code}</div>
                    <div className="notice-msg">
                      {lang === 'zh' ? n.messageZh : n.messageEn}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
