import { DocumentModel, FolderNode } from '../types';
import { SAFE_FONTS } from '../utils/compatChecker';
import { createBrowserFallbackWelcomeDoc, createParagraphBlock, createDefaultPageSetup, makeId } from '../utils/docAst';

interface PyWebViewApi {
  get_initial_state(preferredLang?: string): Promise<any>;
  set_ui_lang(lang: string): Promise<any>;
  get_show_ruler(): Promise<boolean>;
  set_show_ruler(show: boolean): Promise<any>;
  get_safe_fonts(): Promise<string[]>;
  get_folder_tree(folderPath?: string, maxDepth?: number, maxNodes?: number): Promise<any>;
  select_folder_dialog(): Promise<any>;
  new_document(title?: string): Promise<any>;
  open_quick_start_manual(lang?: string, clean?: boolean): Promise<any>;
  open_file_dialog(): Promise<any>;
  open_file_by_path(filePath: string): Promise<any>;
  save_document(filePath: string, docModel: DocumentModel): Promise<any>;
  save_document_as(docModel: DocumentModel, defaultExt?: string): Promise<any>;
  export_document(docModel: DocumentModel, fmt: string, currentPath?: string): Promise<any>;
  pick_and_normalize_image(): Promise<any>;
  normalize_image_data_url(dataUrl: string): Promise<any>;
  open_external_url(url: string): Promise<any>;
}

declare global {
  interface Window {
    pywebview?: {
      api?: PyWebViewApi;
    };
  }
}

export async function waitForPyWebView(timeoutMs = 8000): Promise<PyWebViewApi | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (
      window.pywebview &&
      window.pywebview.api &&
      typeof window.pywebview.api.get_initial_state === 'function'
    ) {
      return window.pywebview.api;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
}

export const bridge = {
  async getInitialState(preferredLang?: 'zh' | 'en'): Promise<{
    uiLang?: 'zh' | 'en';
    showRuler?: boolean;
    currentFolder: string;
    safeFonts: string[];
    tabs: {
      filePath: string;
      fileName: string;
      doc: DocumentModel;
      wasNormalizedOnImport: boolean;
    }[];
  }> {
    const api = await waitForPyWebView(6000);
    if (api) {
      try {
        const res = preferredLang
          ? await api.get_initial_state(preferredLang)
          : await api.get_initial_state();
        if (res && Array.isArray(res.tabs) && res.tabs.length > 0) {
          return {
            uiLang: res.uiLang === 'en' ? 'en' : res.uiLang === 'zh' ? 'zh' : undefined,
            showRuler: typeof res.showRuler === 'boolean' ? res.showRuler : undefined,
            currentFolder: res.currentFolder || '',
            safeFonts: res.safeFonts || SAFE_FONTS,
            tabs: res.tabs,
          };
        }
      } catch {
        // Fallback below if bridge call fails during initialization
      }
    }
    const fallbackLang: 'zh' | 'en' =
      preferredLang ||
      (typeof navigator !== 'undefined' &&
      (navigator.language || '').toLowerCase().startsWith('zh')
        ? 'zh'
        : 'en');
    const fname =
      fallbackLang === 'en' ? 'Quick_Start_Manual_en.docx' : 'Quick_Start_Manual_zh-TW.docx';
    const welcome = createBrowserFallbackWelcomeDoc(fallbackLang);
    return {
      uiLang: fallbackLang,
      showRuler: true,
      currentFolder: './',
      safeFonts: SAFE_FONTS,
      tabs: [
        {
          filePath: `./${fname}`,
          fileName: fname,
          doc: welcome,
          wasNormalizedOnImport: false,
        },
      ],
    };
  },

  async setUiLang(lang: 'zh' | 'en'): Promise<void> {
    const api = await waitForPyWebView(500);
    if (api && typeof api.set_ui_lang === 'function') {
      try {
        await api.set_ui_lang(lang);
      } catch {
        // Ignore transient write failures
      }
    }
  },

  async setShowRuler(show: boolean): Promise<void> {
    const api = await waitForPyWebView(500);
    if (api && typeof api.set_show_ruler === 'function') {
      try {
        await api.set_show_ruler(show);
      } catch {
        // Ignore transient write failures
      }
    }
  },

  async getFolderTree(folderPath?: string): Promise<{
    folderPath: string;
    folderName: string;
    tree: FolderNode[];
  }> {
    const api = await waitForPyWebView(5000);
    if (api) {
      try {
        const res = await api.get_folder_tree(folderPath, 3, 600);
        if (res && res.status === 'ok') {
          return {
            folderPath: res.folderPath || '',
            folderName: res.folderName || 'Workspace',
            tree: res.tree || [],
          };
        }
      } catch {
        // Fallback below
      }
    }
    return {
      folderPath: './',
      folderName: 'GoDOCXEDIT',
      tree: [
        {
          name: 'Quick_Start_Manual_zh-TW.docx',
          path: './Quick_Start_Manual_zh-TW.docx',
          isDir: false,
          ext: '.docx',
        },
        {
          name: 'Quick_Start_Manual_en.docx',
          path: './Quick_Start_Manual_en.docx',
          isDir: false,
          ext: '.docx',
        },
      ],
    };
  },

  async selectFolderDialog(): Promise<{
    status: string;
    folderPath?: string;
    folderName?: string;
    tree?: FolderNode[];
  }> {
    const api = await waitForPyWebView(500);
    if (api) {
      return await api.select_folder_dialog();
    }
    return { status: 'cancelled' };
  },

  async newDocument(title = 'Untitled.docx'): Promise<{
    filePath: string;
    fileName: string;
    doc: DocumentModel;
  }> {
    const api = await waitForPyWebView(500);
    if (api) {
      const res = await api.new_document(title);
      return {
        filePath: res.filePath || '',
        fileName: res.fileName || title,
        doc: res.doc,
      };
    }
    return {
      filePath: '',
      fileName: title,
      doc: {
        id: makeId('doc'),
        title,
        pageSetup: createDefaultPageSetup(),
        blocks: [
          createParagraphBlock('文件主標題 / Document Title', 'Title'),
          createParagraphBlock('請在此開始輸入內容...', 'Normal'),
        ],
        notices: [],
        wasNormalizedOnImport: false,
      },
    };
  },

  async openQuickStartManual(lang: 'zh' | 'en' = 'zh', clean = true): Promise<any> {
    const api = await waitForPyWebView(500);
    if (api && typeof api.open_quick_start_manual === 'function') {
      return await api.open_quick_start_manual(lang, clean);
    }
    const fname = lang === 'en' ? 'Quick_Start_Manual_en.docx' : 'Quick_Start_Manual_zh-TW.docx';
    return {
      status: 'ok',
      filePath: `./${fname}`,
      fileName: fname,
      doc: createBrowserFallbackWelcomeDoc(lang),
      wasNormalizedOnImport: false,
    };
  },

  async openFileDialog(): Promise<any> {
    const api = await waitForPyWebView(500);
    if (api) {
      return await api.open_file_dialog();
    }
    return { status: 'cancelled' };
  },

  async openFileByPath(filePath: string): Promise<any> {
    const api = await waitForPyWebView(500);
    if (api) {
      return await api.open_file_by_path(filePath);
    }
    return { status: 'error', message: 'PyWebView bridge not connected' };
  },

  async saveDocument(filePath: string, docModel: DocumentModel): Promise<any> {
    const api = await waitForPyWebView(500);
    if (api) {
      return await api.save_document(filePath, docModel);
    }
    return {
      status: 'ok',
      filePath: filePath || './Untitled.docx',
      fileName: docModel.title || 'Untitled.docx',
    };
  },

  async saveDocumentAs(docModel: DocumentModel, defaultExt = 'docx'): Promise<any> {
    const api = await waitForPyWebView(500);
    if (api) {
      return await api.save_document_as(docModel, defaultExt);
    }
    return { status: 'cancelled' };
  },

  async exportDocument(docModel: DocumentModel, fmt: string, currentPath?: string): Promise<any> {
    if (fmt === 'pdf') {
      window.print();
      return { status: 'ok' };
    }
    const api = await waitForPyWebView(500);
    if (api) {
      const res = await api.export_document(docModel, fmt, currentPath);
      if (res?.status === 'print_pdf') {
        window.print();
        return { status: 'ok' };
      }
      return res;
    }
    return { status: 'cancelled' };
  },

  async pickAndNormalizeImage(): Promise<any> {
    const api = await waitForPyWebView(500);
    if (api) {
      return await api.pick_and_normalize_image();
    }
    return { status: 'cancelled' };
  },

  async normalizeImageDataUrl(dataUrl: string): Promise<any> {
    const api = await waitForPyWebView(500);
    if (api) {
      return await api.normalize_image_data_url(dataUrl);
    }
    return { status: 'ok', dataUrl, widthPx: 420, heightPx: 260, notices: [] };
  },

  async openExternalUrl(url: string): Promise<void> {
    const api = await waitForPyWebView(500);
    if (api) {
      await api.open_external_url(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  },
};
