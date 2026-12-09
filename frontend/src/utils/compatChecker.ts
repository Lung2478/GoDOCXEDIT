import { SafeFontName } from '../types';

export const SAFE_FONTS: SafeFontName[] = [
  'Microsoft JhengHei',
  'PMingLiU',
  'DFKai-SB',
  'Calibri',
  'Arial',
  'Arial Black',
  'Verdana',
  'Tahoma',
  'Trebuchet MS',
  'Impact',
  'Times New Roman',
  'Georgia',
  'Cambria',
  'Garamond',
  'Courier New',
];

export const CJK_SAFE_FONTS: SafeFontName[] = [
  'Microsoft JhengHei',
  'PMingLiU',
  'DFKai-SB',
];

export const LATIN_SAFE_FONTS: SafeFontName[] = [
  'Calibri',
  'Arial',
  'Times New Roman',
  'Georgia',
  'Cambria',
  'Garamond',
  'Verdana',
  'Tahoma',
  'Trebuchet MS',
  'Impact',
  'Arial Black',
  'Courier New',
];

export const SAFE_FONT_SHORT_LABELS: Record<SafeFontName, { zh: string; en: string }> = {
  'Microsoft JhengHei': { zh: '微軟正黑體', en: 'Microsoft JhengHei' },
  'PMingLiU': { zh: '新細明體', en: 'PMingLiU' },
  'DFKai-SB': { zh: '標楷體', en: 'DFKai-SB' },
  'Calibri': { zh: 'Calibri', en: 'Calibri' },
  'Arial': { zh: 'Arial', en: 'Arial' },
  'Arial Black': { zh: 'Arial Black', en: 'Arial Black' },
  'Verdana': { zh: 'Verdana', en: 'Verdana' },
  'Tahoma': { zh: 'Tahoma', en: 'Tahoma' },
  'Trebuchet MS': { zh: 'Trebuchet MS', en: 'Trebuchet MS' },
  'Impact': { zh: 'Impact', en: 'Impact' },
  'Times New Roman': { zh: 'Times New Roman', en: 'Times New Roman' },
  'Georgia': { zh: 'Georgia', en: 'Georgia' },
  'Cambria': { zh: 'Cambria', en: 'Cambria' },
  'Garamond': { zh: 'Garamond', en: 'Garamond' },
  'Courier New': { zh: 'Courier New', en: 'Courier New' },
};

export const SAFE_FONT_LABELS: Record<SafeFontName, { zh: string; en: string; category: string }> = {
  'Microsoft JhengHei': { zh: '微軟正黑體 (Microsoft JhengHei)', en: 'Microsoft JhengHei (CJK Sans)', category: 'CJK' },
  'PMingLiU': { zh: '新細明體 (PMingLiU)', en: 'PMingLiU (CJK Serif)', category: 'CJK' },
  'DFKai-SB': { zh: '標楷體 (DFKai-SB)', en: 'DFKai-SB (CJK Kai)', category: 'CJK' },
  'Calibri': { zh: 'Calibri (商務無襯線)', en: 'Calibri (Sans-Serif)', category: 'Sans' },
  'Arial': { zh: 'Arial (通用無襯線)', en: 'Arial (Sans-Serif)', category: 'Sans' },
  'Arial Black': { zh: 'Arial Black (粗黑標題)', en: 'Arial Black (Display)', category: 'Sans' },
  'Verdana': { zh: 'Verdana (高易讀性)', en: 'Verdana (Sans-Serif)', category: 'Sans' },
  'Tahoma': { zh: 'Tahoma (緊湊無襯線)', en: 'Tahoma (Sans-Serif)', category: 'Sans' },
  'Trebuchet MS': { zh: 'Trebuchet MS (現代無襯線)', en: 'Trebuchet MS (Sans-Serif)', category: 'Sans' },
  'Impact': { zh: 'Impact (醒目海報體)', en: 'Impact (Display)', category: 'Sans' },
  'Times New Roman': { zh: 'Times New Roman (經典襯線)', en: 'Times New Roman (Serif)', category: 'Serif' },
  'Georgia': { zh: 'Georgia (優雅襯線)', en: 'Georgia (Serif)', category: 'Serif' },
  'Cambria': { zh: 'Cambria (報告襯線)', en: 'Cambria (Serif)', category: 'Serif' },
  'Garamond': { zh: 'Garamond (書籍襯線)', en: 'Garamond (Serif)', category: 'Serif' },
  'Courier New': { zh: 'Courier New (等寬程式碼)', en: 'Courier New (Monospace)', category: 'Mono' },
};

export const FONT_SIZE_PRESETS: number[] = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 72];

export const TEXT_COLOR_PALETTE: { hex: string; labelZh: string; labelEn: string }[] = [
  { hex: '#0F172A', labelZh: '深石板黑', labelEn: 'Slate Black' },
  { hex: '#1E293B', labelZh: '標準炭黑', labelEn: 'Charcoal' },
  { hex: '#475569', labelZh: '商務深灰', labelEn: 'Muted Slate' },
  { hex: '#0775BF', labelZh: 'Antigravity 醒目藍', labelEn: 'Antigravity Blue' },
  { hex: '#2D71C7', labelZh: '皇家文書藍', labelEn: 'Royal Blue' },
  { hex: '#059669', labelZh: '商務翡翠綠', labelEn: 'Emerald Green' },
  { hex: '#D97706', labelZh: '琥珀暖橘', labelEn: 'Amber Ochre' },
  { hex: '#DC2626', labelZh: '警示緋紅', labelEn: 'Crimson Red' },
  { hex: '#7C3AED', labelZh: '深邃紫羅蘭', labelEn: 'Deep Violet' },
  { hex: '#0891B2', labelZh: '青瓷藍綠', labelEn: 'Cyan Teal' },
];

export const HIGHLIGHT_COLOR_PALETTE: { hex: string | null; labelZh: string; labelEn: string }[] = [
  { hex: null, labelZh: '無醒目提示', labelEn: 'No Highlight' },
  { hex: '#FEF08A', labelZh: '螢光黃', labelEn: 'Yellow Highlight' },
  { hex: '#BBF7D0', labelZh: '薄荷綠', labelEn: 'Mint Green' },
  { hex: '#BFDBFE', labelZh: '冰川藍', labelEn: 'Ice Blue' },
  { hex: '#A5F3FC', labelZh: '青空藍', labelEn: 'Cyan Highlight' },
  { hex: '#FBCFE8', labelZh: '櫻花粉', labelEn: 'Sakura Pink' },
  { hex: '#E9D5FF', labelZh: '薰衣草紫', labelEn: 'Lavender' },
  { hex: '#E5E7EB', labelZh: '淺霧灰', labelEn: 'Soft Gray' },
];

export const SPECIAL_SYMBOL_GROUPS: {
  categoryZh: string;
  categoryEn: string;
  symbols: { char: string; nameZh: string; nameEn: string }[];
}[] = [
  {
    categoryZh: '數學與科學運算',
    categoryEn: 'Math & Science',
    symbols: [
      { char: '±', nameZh: '正負號', nameEn: 'Plus-Minus' },
      { char: '×', nameZh: '乘號', nameEn: 'Multiply' },
      { char: '÷', nameZh: '除號', nameEn: 'Divide' },
      { char: '≠', nameZh: '不等於', nameEn: 'Not Equal' },
      { char: '≈', nameZh: '約等於', nameEn: 'Approximately' },
      { char: '≤', nameZh: '小於等於', nameEn: 'Less or Equal' },
      { char: '≥', nameZh: '大於等於', nameEn: 'Greater or Equal' },
      { char: '∞', nameZh: '無限大', nameEn: 'Infinity' },
      { char: '∑', nameZh: '總和 Sigma', nameEn: 'Summation' },
      { char: '√', nameZh: '平方根', nameEn: 'Square Root' },
      { char: '∆', nameZh: '變化量 Delta', nameEn: 'Delta' },
      { char: 'π', nameZh: '圓周率 Pi', nameEn: 'Pi' },
      { char: '°', nameZh: '度數符號', nameEn: 'Degree' },
      { char: '‰', nameZh: '千分比', nameEn: 'Per Mille' },
    ],
  },
  {
    categoryZh: '希臘字母與工程符號',
    categoryEn: 'Greek & Engineering',
    symbols: [
      { char: 'α', nameZh: 'Alpha', nameEn: 'Alpha' },
      { char: 'β', nameZh: 'Beta', nameEn: 'Beta' },
      { char: 'γ', nameZh: 'Gamma', nameEn: 'Gamma' },
      { char: 'θ', nameZh: 'Theta', nameEn: 'Theta' },
      { char: 'λ', nameZh: 'Lambda', nameEn: 'Lambda' },
      { char: 'μ', nameZh: 'Micro / Mu', nameEn: 'Micro / Mu' },
      { char: 'σ', nameZh: '標準差 Sigma', nameEn: 'Sigma' },
      { char: 'Ω', nameZh: '歐姆 Omega', nameEn: 'Ohm / Omega' },
    ],
  },
  {
    categoryZh: '商務法務與貨幣符號',
    categoryEn: 'Business, Legal & Currency',
    symbols: [
      { char: '©', nameZh: '版權所有', nameEn: 'Copyright' },
      { char: '®', nameZh: '註冊商標', nameEn: 'Registered' },
      { char: '™', nameZh: '商標符號', nameEn: 'Trademark' },
      { char: '§', nameZh: '法條節次', nameEn: 'Section Sign' },
      { char: '¶', nameZh: '段落標記', nameEn: 'Pilcrow' },
      { char: 'NT$', nameZh: '新臺幣', nameEn: 'New Taiwan Dollar' },
      { char: 'US$', nameZh: '美元', nameEn: 'US Dollar' },
      { char: '€', nameZh: '歐元', nameEn: 'Euro' },
      { char: '¥', nameZh: '日圓 / 人民幣', nameEn: 'Yen / Yuan' },
      { char: '£', nameZh: '英鎊', nameEn: 'Pound Sterling' },
    ],
  },
];

export const FORMULA_PRESETS: { labelZh: string; labelEn: string; expr: string }[] = [
  { labelZh: '複利終值公式', labelEn: 'Compound Interest', expr: 'FV = PV × (1 + r)ⁿ' },
  { labelZh: '年化報酬率 (CAGR)', labelEn: 'CAGR Formula', expr: 'CAGR = (EV / BV)^(1/n) - 1' },
  { labelZh: '樣本平均值與標準差', labelEn: 'Mean & Std Dev', expr: 'x̄ = (∑xᵢ) / n ,  s = √[ ∑(xᵢ - x̄)² / (n - 1) ]' },
  { labelZh: '二次方程式公式解', labelEn: 'Quadratic Formula', expr: 'x = [ -b ± √(b² - 4ac) ] / 2a' },
  { labelZh: '畢氏定理 / 歐氏距離', labelEn: 'Euclidean Distance', expr: 'd = √( Δx² + Δy² )' },
  { labelZh: '愛因斯坦質能方程', labelEn: 'Mass-Energy', expr: 'E = mc²' },
  { labelZh: '化學反應平衡式', labelEn: 'Chemical Equation', expr: '2H₂ + O₂ → 2H₂O' },
];

export function normalizeSafeFont(fontName?: string | null): SafeFontName {
  if (!fontName) return 'Microsoft JhengHei';
  const cleaned = fontName.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  const found = SAFE_FONTS.find((f) => f.toLowerCase() === cleaned.toLowerCase());
  if (found) return found;
  if (cleaned.includes('正黑') || cleaned.includes('黑體') || cleaned.toLowerCase().includes('jhenghei')) {
    return 'Microsoft JhengHei';
  }
  if (cleaned.includes('細明') || cleaned.toLowerCase().includes('ming')) {
    return 'PMingLiU';
  }
  if (cleaned.includes('標楷') || cleaned.includes('楷') || cleaned.toLowerCase().includes('kai')) {
    return 'DFKai-SB';
  }
  if (cleaned.toLowerCase().includes('mono') || cleaned.toLowerCase().includes('consolas') || cleaned.toLowerCase().includes('code')) {
    return 'Courier New';
  }
  if (cleaned.toLowerCase().includes('serif') || cleaned.toLowerCase().includes('times')) {
    return 'Times New Roman';
  }
  return 'Calibri';
}

export async function rasterizeImageFileToPngDataUrl(file: File): Promise<{
  dataUrl: string;
  widthPx: number;
  heightPx: number;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const natW = img.naturalWidth || 480;
        const natH = img.naturalHeight || 300;
        const canvas = document.createElement('canvas');
        canvas.width = natW;
        canvas.height = natH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: String(reader.result), widthPx: Math.min(520, natW), heightPx: Math.round(Math.min(520, natW) * (natH / natW)) });
          return;
        }
        ctx.drawImage(img, 0, 0, natW, natH);
        const pngDataUrl = canvas.toDataURL('image/png');
        const displayW = Math.min(520, natW);
        const displayH = Math.max(48, Math.round(displayW * (natH / Math.max(1, natW))));
        resolve({ dataUrl: pngDataUrl, widthPx: displayW, heightPx: displayH });
      };
      img.onerror = () => reject(new Error('Invalid image stream'));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
