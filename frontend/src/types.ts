export type SafeFontName =
  | 'Arial'
  | 'Arial Black'
  | 'Calibri'
  | 'Verdana'
  | 'Tahoma'
  | 'Trebuchet MS'
  | 'Impact'
  | 'Times New Roman'
  | 'Georgia'
  | 'Cambria'
  | 'Garamond'
  | 'Courier New'
  | 'Microsoft JhengHei'
  | 'PMingLiU'
  | 'DFKai-SB';

export type ParagraphStyleName =
  | 'Title'
  | 'Subtitle'
  | 'Heading 1'
  | 'Heading 2'
  | 'Heading 3'
  | 'Heading 4'
  | 'Normal';

export type TextAlign = 'left' | 'center' | 'right' | 'justify';
export type ListType = 'none' | 'bullet' | 'ordered' | 'checklist';
export type CalloutVariant = 'info' | 'warning' | 'success' | 'code';
export type PaperSizeName = 'A3' | 'B4' | 'A4' | 'B5' | 'A5' | 'Letter' | 'Legal';
export type PageOrientation = 'portrait' | 'landscape';
export type WatermarkType = 'none' | 'text' | 'image';
export type WatermarkLayout = 'diagonal' | 'horizontal';

export type SpacingCategoryKey =
  | ParagraphStyleName
  | 'callout'
  | 'table';

export interface StyleSpacingConfig {
  lineSpacing: number;
  spaceBeforePt: number;
  spaceAfterPt: number;
}

export interface StyleFontConfig {
  cjkFont: SafeFontName;
  latinFont: SafeFontName;
  fontSizePt: number;
}

export interface WatermarkConfig {
  type: WatermarkType;
  text: string;
  fontFamily: SafeFontName;
  fontSizePt: number;
  color: string;
  opacity: number;
  layout: WatermarkLayout;
  imageDataUrl: string | null;
  imageScale: number;
}

export interface PageSetup {
  paperSize: PaperSizeName;
  orientation: PageOrientation;
  marginPreset: 'normal' | 'narrow' | 'wide' | 'custom';
  marginsMm: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  columns: 1 | 2 | 3;
  viewMode: 'paged' | 'pageless';
  differentFirstPage: boolean;
  headerText: string;
  footerText: string;
  firstPageHeaderText: string;
  firstPageFooterText: string;
  showPageNumbers: boolean;
  pageNumberAlign: 'left' | 'center' | 'right';
  watermark?: WatermarkConfig;
  styleSpacingDefaults?: Partial<Record<SpacingCategoryKey, StyleSpacingConfig>>;
  headerLogoDataUrl?: string | null;
  headerLogoWidthPx?: number;
  headerLogoHeightPx?: number;
}

export interface TextRun {
  text: string;
  fontFamily: SafeFontName;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  superscript: boolean;
  subscript: boolean;
  color: string;
  highlight: string | null;
  link: string | null;
}

export interface ParagraphBlock {
  id: string;
  type: 'paragraph';
  style: ParagraphStyleName;
  align: TextAlign;
  lineSpacing: number;
  spaceBeforePt: number;
  spaceAfterPt: number;
  leftIndentPt: number;
  rightIndentPt?: number;
  firstLineIndentPt: number;
  listType: ListType;
  checked: boolean;
  blockquote: boolean;
  runs: TextRun[];
  bookmarkId?: string;
}

export interface TableCellBorders {
  top?: string | null;
  bottom?: string | null;
  left?: string | null;
  right?: string | null;
}

export interface TableCellData {
  text: string;
  backgroundColor: string | null;
  fontFamily: SafeFontName;
  fontSizePt: number;
  bold: boolean;
  color: string;
  align: TextAlign;
  colSpan?: number;
  rowSpan?: number;
  merged?: boolean;
  vAlign?: 'top' | 'center' | 'middle' | 'bottom';
  borders?: TableCellBorders;
  subTables?: TableBlock[];
}

export interface TableBlock {
  id: string;
  type: 'table';
  rows: TableCellData[][];
  headerRow: boolean;
  borderColor: string;
  borderWidthPt: number;
  lineSpacing?: number;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  colWidths?: number[];
  rowHeightsPt?: (number | null)[];
}

export interface CalloutBlock {
  id: string;
  type: 'callout';
  variant: CalloutVariant;
  title: string;
  text: string;
  fontFamily: SafeFontName;
  backgroundColor: string;
  borderColor: string;
  lineSpacing?: number;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
}

export interface ImageBlock {
  id: string;
  type: 'image';
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  align: 'left' | 'center' | 'right';
  caption: string;
}

export interface TocEntryItem {
  id: string;
  text: string;
  pageNumber?: string;
  level: number;
  anchor?: string;
}

export interface TocBlock {
  id: string;
  type: 'toc';
  title: string;
  mode?: 'dynamic' | 'imported';
  entries?: TocEntryItem[];
}

export interface HrBlock {
  id: string;
  type: 'hr';
}

export interface PageBreakBlock {
  id: string;
  type: 'page_break';
}

export interface SectionBreakBlock {
  id: string;
  type: 'section_break';
  nextOrientation: 'portrait' | 'landscape';
}

export type DrawingShapeKind =
  | 'rect'
  | 'roundRect'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'parallelogram'
  | 'hexagon'
  | 'star5'
  | 'textBox'
  | 'wedgeRoundRectCallout'
  | 'rightArrow'
  | 'leftArrow'
  | 'upArrow'
  | 'downArrow';

export type ConnectorRouting = 'straight' | 'elbow';
export type ArrowHeadStyle = 'none' | 'triangle' | 'open' | 'dot';
export type StrokeDashStyle = 'solid' | 'dashed' | 'dotted';
export type AnchorPortSide = 'top' | 'right' | 'bottom' | 'left';
export type ConnectorPresetKind = 'line' | 'arrow' | 'doubleArrow' | 'elbowArrow';

export interface DrawingShapeItem {
  id: string;
  kind: DrawingShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fillColor: string;
  strokeColor: string;
  strokeWidthPt: number;
  strokeDash: StrokeDashStyle;
  text: string;
  fontFamily: SafeFontName;
  latinFontFamily?: SafeFontName | null;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  textColor: string;
  textAlign: TextAlign;
  vAlign: 'top' | 'center' | 'bottom';
}

export interface DrawingConnectorItem {
  id: string;
  routing: ConnectorRouting;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fromShapeId?: string | null;
  fromPort?: AnchorPortSide | null;
  toShapeId?: string | null;
  toPort?: AnchorPortSide | null;
  strokeColor: string;
  strokeWidthPt: number;
  strokeDash: StrokeDashStyle;
  startArrow: ArrowHeadStyle;
  endArrow: ArrowHeadStyle;
  label?: string;
  labelFontFamily?: SafeFontName;
  labelFontSizePt?: number;
  labelColor?: string;
}

export interface DrawingBlock {
  id: string;
  type: 'drawing';
  widthPx: number;
  heightPx: number;
  align: 'left' | 'center' | 'right';
  backgroundColor: string;
  borderColor: string;
  caption: string;
  shapes: DrawingShapeItem[];
  connectors: DrawingConnectorItem[];
  spaceBeforePt?: number;
  spaceAfterPt?: number;
}

export type DocBlock =
  | ParagraphBlock
  | TableBlock
  | CalloutBlock
  | ImageBlock
  | DrawingBlock
  | TocBlock
  | HrBlock
  | PageBreakBlock
  | SectionBreakBlock;

export interface NormalizationNotice {
  id: string;
  code: string;
  category: 'font' | 'layout' | 'media' | 'effect' | string;
  messageZh: string;
  messageEn: string;
  blockId?: string;
  originalValue?: string;
  normalizedValue?: string;
}

export interface DocumentModel {
  id: string;
  title: string;
  pageSetup: PageSetup;
  blocks: DocBlock[];
  notices: NormalizationNotice[];
  wasNormalizedOnImport?: boolean;
}

export interface TextSelectionRange {
  blockId: string;
  startOffset: number;
  endOffset: number;
}

export interface DocumentTab {
  tabId: string;
  filePath: string;
  fileName: string;
  doc: DocumentModel;
  isDirty: boolean;
  wasNormalizedOnImport: boolean;
  selectedBlockId: string | null;
  selectedCell: { row: number; col: number } | null;
  undoStack: DocumentModel[];
  redoStack: DocumentModel[];
}

export interface FolderNode {
  name: string;
  path: string;
  isDir: boolean;
  ext?: string;
  children?: FolderNode[];
}

export type Lang = 'zh' | 'en';
export type ThemeMode = 'light' | 'dark';
