import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Plus,
  X,
  FileText,
  FolderOpen,
  FilePlus,
  BookOpen,
  Search,
  Replace,
  ShieldCheck,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import {
  CalloutVariant,
  ConnectorPresetKind,
  DocBlock,
  DocumentModel,
  DocumentTab,
  DrawingShapeKind,
  FolderNode,
  Lang,
  ListType,
  PageOrientation,
  PageSetup,
  ParagraphBlock,
  ParagraphStyleName,
  SafeFontName,
  SpacingCategoryKey,
  StyleFontConfig,
  StyleSpacingConfig,
  TableBlock,
  TextAlign,
  TextSelectionRange,
  ThemeMode,
} from './types';
import { bridge } from './services/bridge';
import {
  DEFAULT_STYLE_SPACING,
  STYLE_FONT_SIZE_MAP,
  applyDualScriptFontsToRuns,
  applyRunFormattingToRange,
  applyScriptFontToRange,
  cloneDocumentModel,
  createCalloutBlock,
  createImageBlock,
  createParagraphBlock,
  createTableBlock,
  detectActiveScriptFonts,
  getActiveSectionInfo,
  getBlockPlainText,
  getBlockSpacingCategory,
  getRunAtOffset,
  getStyleSpacingForCategory,
  insertTextIntoRuns,
  isRangeAllMatching,
  makeId,
  mergeParagraphBlocks,
  splitParagraphAtOffset,
} from './utils/docAst';
import { normalizeSafeFont, rasterizeImageFileToPngDataUrl } from './utils/compatChecker';
import {
  copyDocxTableToSuiteClipboard,
  decodeGoXeditClipboardToDocBlock,
} from './utils/suiteTransfer';
import {
  createDrawingConnector,
  createDrawingShape,
  createEmptyDrawingBlock,
  createFlowchartTemplateDrawing,
} from './utils/drawingGeometry';
import { TopNavbar } from './components/TopNavbar';
import { Sidebar } from './components/Sidebar';
import { DocumentCanvasStage, FocusCaretRequest } from './components/DocumentCanvasStage';
import { InspectorPanel } from './components/InspectorPanel';
import { ContextMenu } from './components/ContextMenu';
import { StatusBar } from './components/StatusBar';

const UI_LANG_STORAGE_KEY = 'godocxedit_ui_lang';
const SHOW_RULER_STORAGE_KEY = 'godocxedit_show_ruler';

function getInitialCachedUiLang(): Lang | undefined {
  try {
    const raw = window.localStorage.getItem(UI_LANG_STORAGE_KEY);
    if (raw === 'zh' || raw === 'en') return raw;
  } catch {
    // Ignore localStorage access errors
  }
  return undefined;
}

function getInitialCachedShowRuler(): boolean {
  try {
    const raw = window.localStorage.getItem(SHOW_RULER_STORAGE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore localStorage access errors
  }
  return true;
}

function isQuickStartManualFileName(fileName?: string | null): boolean {
  const lower = (fileName || '').trim().toLowerCase();
  return lower === 'quick_start_manual_zh-tw.docx' || lower === 'quick_start_manual_en.docx';
}

function detectManualChapterIndex(
  doc: DocumentModel,
  currentSelectedBlockId: string | null
): number {
  const viewport = document.querySelector<HTMLElement>('.canvas-scroll-viewport');
  let anchorBlockId: string | null = null;

  if (viewport) {
    if (viewport.scrollTop < 110) {
      const firstId = doc.blocks[0]?.id || null;
      if (!currentSelectedBlockId || currentSelectedBlockId === firstId) {
        return -1;
      }
    } else {
      const vpRect = viewport.getBoundingClientRect();
      const wrappers = viewport.querySelectorAll<HTMLElement>(
        '.doc-block-wrapper[id^="doc-block-"]'
      );
      for (let i = 0; i < wrappers.length; i++) {
        const el = wrappers[i];
        const r = el.getBoundingClientRect();
        if (r.bottom > vpRect.top + 72) {
          anchorBlockId = el.id.replace(/^doc-block-/, '');
          break;
        }
      }
    }
  }

  const refId = anchorBlockId || currentSelectedBlockId;
  if (!refId) return -1;
  const targetIdx = doc.blocks.findIndex((b) => b.id === refId);
  if (targetIdx <= 0) return -1;

  let h1Ord = -1;
  for (let i = 0; i <= targetIdx; i++) {
    const blk = doc.blocks[i];
    if (blk.type === 'paragraph' && blk.style === 'Heading 1') {
      h1Ord += 1;
    }
  }
  return h1Ord;
}

function findHeading1BlockByOrdinal(doc: DocumentModel, ordinal: number): string | null {
  if (ordinal < 0) return doc.blocks[0]?.id || null;
  let seen = -1;
  for (const blk of doc.blocks) {
    if (blk.type === 'paragraph' && blk.style === 'Heading 1') {
      seen += 1;
      if (seen === ordinal) {
        return blk.id;
      }
    }
  }
  return doc.blocks[0]?.id || null;
}

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(() => {
    const cached = getInitialCachedUiLang();
    if (cached) return cached;
    if (
      typeof navigator !== 'undefined' &&
      (navigator.language || '').toLowerCase().startsWith('zh')
    ) {
      return 'zh';
    }
    return 'en';
  });
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [autoSave, setAutoSave] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [statusMessage, setStatusMessage] = useState('');

  // Folder Tree State
  const [folderPath, setFolderPath] = useState('');
  const [folderName, setFolderName] = useState('GoDOCXEDIT');
  const [folderTree, setFolderTree] = useState<FolderNode[]>([]);

  // Multi-Tab Document State
  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const tabBarRef = useRef<HTMLDivElement>(null);

  // Search & Replace Bar State
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const findInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  // Right-Click Context Menu State
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    blockId: string;
  } | null>(null);

  // Rich-Text Character Range Selection & Caret Focus State
  const [selectionRange, setSelectionRange] = useState<TextSelectionRange | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusCaretRequest | null>(null);
  const [isDocumentAllSelected, setIsDocumentAllSelected] = useState(false);
  const [selectedDrawingItemIds, setSelectedDrawingItemIds] = useState<string[]>([]);
  const [showRuler, setShowRuler] = useState<boolean>(getInitialCachedShowRuler);

  useEffect(() => {
    setIsDocumentAllSelected(false);
    setSelectedDrawingItemIds([]);
  }, [activeTabId]);

  const showToast = useCallback((msgZh: string, msgEn: string) => {
    setStatusMessage(lang === 'zh' ? msgZh : msgEn);
  }, [lang]);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = setTimeout(() => setStatusMessage(''), 3600);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const buildTabFromLoaded = useCallback(
    (item: {
      filePath: string;
      fileName: string;
      doc: DocumentModel;
      wasNormalizedOnImport?: boolean;
    }): DocumentTab => {
      const firstId = item.doc.blocks[0]?.id || null;
      const wasNorm = Boolean(item.wasNormalizedOnImport || item.doc.wasNormalizedOnImport);
      return {
        tabId: makeId('tab'),
        filePath: item.filePath || '',
        fileName: item.fileName || item.doc.title || 'Untitled.docx',
        doc: item.doc,
        isDirty: wasNorm, // Normalized external files start dirty with auto-save paused
        wasNormalizedOnImport: wasNorm,
        selectedBlockId: firstId,
        selectedCell: null,
        undoStack: [],
        redoStack: [],
      };
    },
    []
  );

  // Initial Cold-Start Handshake & Folder Scan
  useEffect(() => {
    let mounted = true;
    let appliedRealBackend = false;

    const applyInitialStatePayload = async (state: {
      uiLang?: 'zh' | 'en';
      showRuler?: boolean;
      currentFolder?: string;
      tabs?: {
        filePath: string;
        fileName: string;
        doc: DocumentModel;
        wasNormalizedOnImport?: boolean;
      }[];
    }) => {
      if (!mounted || !state) return;
      const isRealBackend = Boolean(
        state.currentFolder && state.currentFolder !== './'
      );
      if (appliedRealBackend && !isRealBackend) {
        return;
      }
      if (isRealBackend) {
        appliedRealBackend = true;
      }
      if (state.uiLang === 'zh' || state.uiLang === 'en') {
        setLang(state.uiLang);
        try {
          window.localStorage.setItem(UI_LANG_STORAGE_KEY, state.uiLang);
        } catch {
          // Ignore storage write errors
        }
      }
      if (typeof state.showRuler === 'boolean') {
        setShowRuler(state.showRuler);
        try {
          window.localStorage.setItem(SHOW_RULER_STORAGE_KEY, String(state.showRuler));
        } catch {
          // Ignore storage write errors
        }
      }
      if (state.tabs && state.tabs.length > 0) {
        const built = state.tabs.map((t) => buildTabFromLoaded(t));
        setTabs(built);
        setActiveTabId(built[0].tabId);
      }
      try {
        const treeRes = await bridge.getFolderTree(state.currentFolder);
        if (!mounted) return;
        setFolderPath(treeRes.folderPath);
        setFolderName(treeRes.folderName);
        setFolderTree(treeRes.tree);
      } catch {
        // Ignore transient folder scan errors
      }
    };

    const init = async () => {
      try {
        const state = await bridge.getInitialState(getInitialCachedUiLang());
        await applyInitialStatePayload(state);
      } catch {
        // Handled by godocxedit-backend-ready fallback
      }
    };
    init();

    const handleBackendReady = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.tabs && detail.tabs.length > 0 && !appliedRealBackend) {
        applyInitialStatePayload(detail);
      }
    };

    const handleExternalOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.status === 'ok' && detail.doc) {
        setTabs((prev) => {
          const existing = prev.find(
            (t) =>
              t.filePath &&
              detail.filePath &&
              t.filePath.replace(/\\/g, '/').toLowerCase() ===
                detail.filePath.replace(/\\/g, '/').toLowerCase()
          );
          if (existing) {
            setActiveTabId(existing.tabId);
            return prev;
          }
          const nt = buildTabFromLoaded(detail);
          setActiveTabId(nt.tabId);
          return [...prev, nt];
        });
      }
    };

    window.addEventListener('godocxedit-backend-ready', handleBackendReady);
    window.addEventListener('godocxedit-external-open', handleExternalOpen);
    return () => {
      mounted = false;
      window.removeEventListener('godocxedit-backend-ready', handleBackendReady);
      window.removeEventListener('godocxedit-external-open', handleExternalOpen);
    };
  }, [buildTabFromLoaded]);

  const activeTab = tabs.find((t) => t.tabId === activeTabId) || null;
  const selectedBlock =
    activeTab?.doc.blocks.find((b) => b.id === activeTab.selectedBlockId) ||
    activeTab?.doc.blocks[0] ||
    null;

  // Helper to mutate active tab's DocumentModel with optional Undo recording
  const mutateActiveDoc = useCallback(
    (updater: (doc: DocumentModel) => DocumentModel, recordUndo = true) => {
      if (!activeTabId) return;
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.tabId !== activeTabId) return tab;
          const snapshot = recordUndo ? cloneDocumentModel(tab.doc) : null;
          const nextDoc = updater(cloneDocumentModel(tab.doc));
          return {
            ...tab,
            doc: nextDoc,
            isDirty: true,
            undoStack: snapshot ? [...tab.undoStack.slice(-39), snapshot] : tab.undoStack,
            redoStack: recordUndo ? [] : tab.redoStack,
          };
        })
      );
    },
    [activeTabId]
  );

  // Undo & Redo
  const handleUndo = useCallback(() => {
    if (!activeTab || activeTab.undoStack.length === 0) return;
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.tabId !== activeTab.tabId || tab.undoStack.length === 0) return tab;
        const previousDoc = tab.undoStack[tab.undoStack.length - 1];
        const currentSnapshot = cloneDocumentModel(tab.doc);
        return {
          ...tab,
          doc: previousDoc,
          isDirty: true,
          undoStack: tab.undoStack.slice(0, -1),
          redoStack: [currentSnapshot, ...tab.redoStack.slice(0, 39)],
        };
      })
    );
  }, [activeTab]);

  const handleRedo = useCallback(() => {
    if (!activeTab || activeTab.redoStack.length === 0) return;
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.tabId !== activeTab.tabId || tab.redoStack.length === 0) return tab;
        const nextDoc = tab.redoStack[0];
        const currentSnapshot = cloneDocumentModel(tab.doc);
        return {
          ...tab,
          doc: nextDoc,
          isDirty: true,
          undoStack: [...tab.undoStack, currentSnapshot],
          redoStack: tab.redoStack.slice(1),
        };
      })
    );
  }, [activeTab]);

  // File Operations
  const handleNewDoc = useCallback(async () => {
    const res = await bridge.newDocument(`Untitled_${tabs.length + 1}.docx`);
    const nt = buildTabFromLoaded({
      filePath: res.filePath,
      fileName: res.fileName,
      doc: res.doc,
      wasNormalizedOnImport: false,
    });
    setTabs((prev) => [...prev, nt]);
    setActiveTabId(nt.tabId);
    showToast('已建立新文件 (.docx)', 'Created new document (.docx)');
  }, [tabs.length, buildTabFromLoaded, showToast]);

  const handleOpenFile = useCallback(async () => {
    const res = await bridge.openFileDialog();
    if (res && res.status === 'ok' && res.doc) {
      const existing = tabs.find(
        (t) =>
          t.filePath &&
          res.filePath &&
          t.filePath.replace(/\\/g, '/').toLowerCase() ===
            res.filePath.replace(/\\/g, '/').toLowerCase()
      );
      if (existing) {
        setActiveTabId(existing.tabId);
        return;
      }
      const nt = buildTabFromLoaded(res);
      setTabs((prev) => [...prev, nt]);
      setActiveTabId(nt.tabId);
      showToast(`已開啟 ${res.fileName}`, `Opened ${res.fileName}`);
    }
  }, [tabs, buildTabFromLoaded, showToast]);

  const handleOpenFileFromTree = useCallback(
    async (fpath: string) => {
      const existing = tabs.find(
        (t) =>
          t.filePath &&
          t.filePath.replace(/\\/g, '/').toLowerCase() === fpath.replace(/\\/g, '/').toLowerCase()
      );
      if (existing) {
        setActiveTabId(existing.tabId);
        return;
      }
      const res = await bridge.openFileByPath(fpath);
      if (res && res.status === 'ok' && res.doc) {
        const nt = buildTabFromLoaded(res);
        setTabs((prev) => [...prev, nt]);
        setActiveTabId(nt.tabId);
        showToast(`已開啟 ${res.fileName}`, `Opened ${res.fileName}`);
      }
    },
    [tabs, buildTabFromLoaded, showToast]
  );

  const handleRefreshFolder = useCallback(async () => {
    const res = await bridge.getFolderTree(folderPath);
    setFolderPath(res.folderPath);
    setFolderName(res.folderName);
    setFolderTree(res.tree);
  }, [folderPath]);

  const handleSelectFolder = useCallback(async () => {
    const res = await bridge.selectFolderDialog();
    if (res && res.status === 'ok') {
      setFolderPath(res.folderPath || '');
      setFolderName(res.folderName || 'Workspace');
      setFolderTree(res.tree || []);
    }
  }, []);

  const handleOpenQuickStartManual = useCallback(async () => {
    const expectedName =
      lang === 'en' ? 'Quick_Start_Manual_en.docx' : 'Quick_Start_Manual_zh-TW.docx';
    const existingByName = tabs.find(
      (t) => t.fileName.toLowerCase() === expectedName.toLowerCase()
    );
    if (existingByName) {
      setActiveTabId(existingByName.tabId);
      showToast(`已切換至 ${existingByName.fileName}`, `Switched to ${existingByName.fileName}`);
      return;
    }

    const res = await bridge.openQuickStartManual(lang, true);
    if (res && res.status === 'ok' && res.doc) {
      const existingManualTab = tabs.find((t) => isQuickStartManualFileName(t.fileName));
      if (existingManualTab) {
        const firstBlockId = res.doc.blocks[0]?.id || null;
        setTabs((prev) =>
          prev.map((t) =>
            t.tabId === existingManualTab.tabId
              ? {
                  ...t,
                  filePath: res.filePath || '',
                  fileName: res.fileName || expectedName,
                  doc: res.doc,
                  isDirty: false,
                  wasNormalizedOnImport: false,
                  selectedBlockId: firstBlockId,
                  selectedCell: null,
                  undoStack: [],
                  redoStack: [],
                }
              : t
          )
        );
        setActiveTabId(existingManualTab.tabId);
        showToast(
          `已開啟快速入門手冊 (${res.fileName})`,
          `Opened Quick Start Manual (${res.fileName})`
        );
        return;
      }

      const nt = buildTabFromLoaded(res);
      setTabs((prev) => [...prev, nt]);
      setActiveTabId(nt.tabId);
      showToast(
        `已開啟快速入門手冊 (${res.fileName})`,
        `Opened Quick Start Manual (${res.fileName})`
      );
      const treeRes = await bridge.getFolderTree(folderPath);
      setFolderTree(treeRes.tree);
    }
  }, [lang, tabs, buildTabFromLoaded, showToast, folderPath]);

  const handleToggleLang = useCallback(async () => {
    const nextLang: Lang = lang === 'zh' ? 'en' : 'zh';
    setLang(nextLang);
    try {
      window.localStorage.setItem(UI_LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage write errors
    }
    void bridge.setUiLang(nextLang);

    const hasOpenManual = tabs.some((t) => isQuickStartManualFileName(t.fileName));
    if (!hasOpenManual) {
      return;
    }

    const wasActiveManual = Boolean(
      activeTab && isQuickStartManualFileName(activeTab.fileName)
    );
    const chapterIdx =
      wasActiveManual && activeTab
        ? detectManualChapterIndex(activeTab.doc, activeTab.selectedBlockId)
        : -1;

    const res = await bridge.openQuickStartManual(nextLang, true);
    if (!res || res.status !== 'ok' || !res.doc) {
      return;
    }

    const expectedName =
      nextLang === 'en' ? 'Quick_Start_Manual_en.docx' : 'Quick_Start_Manual_zh-TW.docx';
    const targetBlockId = wasActiveManual
      ? findHeading1BlockByOrdinal(res.doc, chapterIdx)
      : res.doc.blocks[0]?.id || null;

    const manualTabsSnapshot = tabs.filter((t) => isQuickStartManualFileName(t.fileName));
    const preferredKeepTabId =
      (wasActiveManual && manualTabsSnapshot.find((t) => t.tabId === activeTabId)?.tabId) ||
      manualTabsSnapshot.find((t) => t.fileName.toLowerCase() === expectedName.toLowerCase())
        ?.tabId ||
      manualTabsSnapshot[0]?.tabId ||
      null;

    setTabs((prev) => {
      const manualTabs = prev.filter((t) => isQuickStartManualFileName(t.fileName));
      if (manualTabs.length === 0) return prev;
      const keepTab =
        (preferredKeepTabId && manualTabs.find((t) => t.tabId === preferredKeepTabId)) ||
        manualTabs[0];

      const updated: DocumentTab[] = [];
      for (const t of prev) {
        if (!isQuickStartManualFileName(t.fileName)) {
          updated.push(t);
        } else if (t.tabId === keepTab.tabId) {
          updated.push({
            ...t,
            filePath: res.filePath || '',
            fileName: res.fileName || expectedName,
            doc: res.doc,
            isDirty: false,
            wasNormalizedOnImport: false,
            selectedBlockId: targetBlockId,
            selectedCell: null,
            undoStack: [],
            redoStack: [],
          });
        }
      }
      return updated;
    });

    if (wasActiveManual) {
      if (preferredKeepTabId) {
        setActiveTabId(preferredKeepTabId);
      }
      setIsDocumentAllSelected(false);
      setSelectionRange(null);
      window.setTimeout(() => {
        const viewport = document.querySelector<HTMLElement>('.canvas-scroll-viewport');
        if (chapterIdx < 0) {
          if (viewport) viewport.scrollTop = 0;
        } else if (targetBlockId) {
          const dom = document.getElementById(`doc-block-${targetBlockId}`);
          dom?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 45);
      setStatusMessage(
        nextLang === 'zh'
          ? '已同步切換至繁體中文版教學文件'
          : 'Switched to English Quick Start Manual'
      );
    }
  }, [lang, tabs, activeTab, activeTabId]);

  const handleSave = useCallback(async () => {
    if (!activeTab) return;
    const res = await bridge.saveDocument(activeTab.filePath, activeTab.doc);
    if (res && res.status === 'ok') {
      setTabs((prev) =>
        prev.map((t) =>
          t.tabId === activeTab.tabId
            ? {
                ...t,
                filePath: res.filePath || t.filePath,
                fileName: res.fileName || t.fileName,
                isDirty: false,
                wasNormalizedOnImport: false, // Explicit save clears non-overwrite lock
              }
            : t
        )
      );
      showToast(`已儲存 ${res.fileName || activeTab.fileName}`, `Saved ${res.fileName || activeTab.fileName}`);
      handleRefreshFolder();
    }
  }, [activeTab, showToast, handleRefreshFolder]);

  const handleSaveAs = useCallback(
    async (ext = 'docx') => {
      if (!activeTab) return;
      const res = await bridge.saveDocumentAs(activeTab.doc, ext);
      if (res && res.status === 'ok') {
        setTabs((prev) =>
          prev.map((t) =>
            t.tabId === activeTab.tabId
              ? {
                  ...t,
                  filePath: res.filePath || t.filePath,
                  fileName: res.fileName || t.fileName,
                  isDirty: false,
                  wasNormalizedOnImport: false,
                }
              : t
          )
        );
        showToast(`已另存為 ${res.fileName}`, `Saved as ${res.fileName}`);
        handleRefreshFolder();
      }
    },
    [activeTab, showToast, handleRefreshFolder]
  );

  const handleExport = useCallback(
    async (fmt: string) => {
      if (!activeTab) return;
      const res = await bridge.exportDocument(activeTab.doc, fmt, activeTab.filePath);
      if (res && res.status === 'ok') {
        showToast(
          `已匯出 ${fmt.toUpperCase()} 格式`,
          `Exported as ${fmt.toUpperCase()}`
        );
        handleRefreshFolder();
      }
    },
    [activeTab, showToast, handleRefreshFolder]
  );

  // Background Auto-Save (Paused on normalized external files and built-in Quick Start Manuals)
  useEffect(() => {
    if (!autoSave || !activeTab || !activeTab.isDirty || !activeTab.filePath) return;
    if (activeTab.wasNormalizedOnImport) return;
    if (isQuickStartManualFileName(activeTab.fileName)) return;
    const timer = setTimeout(async () => {
      const res = await bridge.saveDocument(activeTab.filePath, activeTab.doc);
      if (res && res.status === 'ok') {
        setTabs((prev) =>
          prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, isDirty: false } : t))
        );
      }
    }, 2200);
    return () => clearTimeout(timer);
  }, [autoSave, activeTab]);

  // Block & Formatting Operations
  const handleUpdateBlock = useCallback(
    (blockId: string, updater: (b: DocBlock) => DocBlock, recordUndo = true) => {
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => (b.id === blockId ? updater(b) : b));
        return doc;
      }, recordUndo);
    },
    [mutateActiveDoc]
  );

  const handleUpdateSelectedBlock = useCallback(
    (updater: (b: DocBlock) => DocBlock) => {
      if (!selectedBlock) return;
      handleUpdateBlock(selectedBlock.id, updater, true);
    },
    [selectedBlock, handleUpdateBlock]
  );

  const handleToggleRuler = useCallback(() => {
    setShowRuler((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHOW_RULER_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write errors
      }
      void bridge.setShowRuler(next);
      return next;
    });
  }, []);

  const handleUpdatePageSetup = useCallback(
    (patch: Partial<PageSetup>, recordUndo = true) => {
      mutateActiveDoc((doc) => {
        doc.pageSetup = { ...doc.pageSetup, ...patch };
        return doc;
      }, recordUndo);
    },
    [mutateActiveDoc]
  );

  const handleUpdateParagraphIndent = useCallback(
    (
      nextLeftPt: number,
      nextFirstLinePt: number,
      nextRightPt: number,
      recordUndo = true
    ) => {
      const safeLeft = Math.max(0, Number(nextLeftPt) || 0);
      const safeRight = Math.max(0, Number(nextRightPt) || 0);
      const safeFirst = Math.max(-safeLeft, Number(nextFirstLinePt) || 0);
      if (isDocumentAllSelected) {
        mutateActiveDoc((doc) => {
          doc.blocks = doc.blocks.map((b) =>
            b.type === 'paragraph'
              ? {
                  ...b,
                  leftIndentPt: safeLeft,
                  firstLineIndentPt: safeFirst,
                  rightIndentPt: safeRight,
                }
              : b
          );
          return doc;
        }, recordUndo);
        return;
      }
      if (!selectedBlock || selectedBlock.type !== 'paragraph') return;
      handleUpdateBlock(
        selectedBlock.id,
        (b) =>
          b.type === 'paragraph'
            ? {
                ...b,
                leftIndentPt: safeLeft,
                firstLineIndentPt: safeFirst,
                rightIndentPt: safeRight,
              }
            : b,
        recordUndo
      );
    },
    [isDocumentAllSelected, selectedBlock, mutateActiveDoc, handleUpdateBlock]
  );

  // Extract active run formatting for toolbar state (respecting character selection offset)
  const activePara: ParagraphBlock | null =
    selectedBlock && selectedBlock.type === 'paragraph' ? selectedBlock : null;
  const activeRangeForPara =
    activePara && selectionRange && selectionRange.blockId === activePara.id
      ? selectionRange
      : null;
  const activeRun = activePara
    ? getRunAtOffset(
        activePara.runs,
        activeRangeForPara ? activeRangeForPara.startOffset : 0,
        activePara.style
      )
    : null;

  const firstDocPara = activeTab?.doc.blocks.find(
    (b): b is ParagraphBlock => b.type === 'paragraph'
  );
  const detectedScriptFonts = activePara
    ? detectActiveScriptFonts(
        activePara.runs,
        activeRangeForPara ? activeRangeForPara.startOffset : 0,
        activeRangeForPara ? activeRangeForPara.endOffset : 0
      )
    : firstDocPara
    ? detectActiveScriptFonts(firstDocPara.runs, 0, 0)
    : { cjkFont: 'Microsoft JhengHei' as SafeFontName, latinFont: 'Calibri' as SafeFontName };

  const currentStyle: ParagraphStyleName = activePara?.style || 'Normal';
  const currentFont: SafeFontName =
    activeRun?.fontFamily ||
    (selectedBlock?.type === 'callout'
      ? selectedBlock.fontFamily
      : detectedScriptFonts.cjkFont);
  const currentCjkFont: SafeFontName =
    selectedBlock?.type === 'callout'
      ? selectedBlock.fontFamily
      : detectedScriptFonts.cjkFont;
  const currentLatinFont: SafeFontName =
    selectedBlock?.type === 'callout'
      ? selectedBlock.fontFamily
      : detectedScriptFonts.latinFont;
  const currentFontSize: number =
    activeRun?.fontSizePt ||
    (selectedBlock?.type === 'table' && activeTab?.selectedCell
      ? selectedBlock.rows[activeTab.selectedCell.row]?.[activeTab.selectedCell.col]?.fontSizePt || 11
      : firstDocPara?.runs[0]?.fontSizePt || 11);
  const isBold = Boolean(activeRun?.bold);
  const isItalic = Boolean(activeRun?.italic);
  const isUnderline = Boolean(activeRun?.underline);
  const isStrike = Boolean(activeRun?.strike);
  const isSuperscript = Boolean(activeRun?.superscript);
  const isSubscript = Boolean(activeRun?.subscript);
  const currentColor = activeRun?.color || '#1E293B';
  const currentHighlight = activeRun?.highlight || null;
  const currentAlign: TextAlign = activePara?.align || 'left';
  const currentListType: ListType = activePara?.listType || 'none';
  const isBlockquote = Boolean(activePara?.blockquote);

  const updateTableCellsRecursively = (
    tbl: TableBlock,
    cellUpdater: (cell: TableBlock['rows'][0][0]) => TableBlock['rows'][0][0]
  ): TableBlock => ({
    ...tbl,
    rows: tbl.rows.map((row) =>
      row.map((cell) => {
        const nextCell = cellUpdater(cell);
        if (nextCell.subTables && nextCell.subTables.length > 0) {
          return {
            ...nextCell,
            subTables: nextCell.subTables.map((sub) => updateTableCellsRecursively(sub, cellUpdater)),
          };
        }
        return nextCell;
      })
    ),
  });

  const handleChangeStyle = (style: ParagraphStyleName) => {
    if (isDocumentAllSelected) {
      const styleSp = getStyleSpacingForCategory(activeTab?.doc.pageSetup, style);
      const defaultPt = STYLE_FONT_SIZE_MAP[style] || 11;
      const isHeading = style === 'Title' || style.startsWith('Heading ');
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => {
          if (b.type !== 'paragraph') return b;
          return {
            ...b,
            style,
            lineSpacing: styleSp.lineSpacing,
            spaceBeforePt: styleSp.spaceBeforePt,
            spaceAfterPt: styleSp.spaceAfterPt,
            runs: b.runs.map((r) => ({
              ...r,
              fontSizePt: defaultPt,
              bold: isHeading,
              italic: style === 'Subtitle',
              color: style === 'Title' || style === 'Heading 1' ? '#0775BF' : '#1E293B',
            })),
          };
        });
        return doc;
      }, true);
      return;
    }
    if (!selectedBlock || selectedBlock.type !== 'paragraph') return;
    const styleSp = getStyleSpacingForCategory(activeTab?.doc.pageSetup, style);
    handleUpdateBlock(selectedBlock.id, (b) => {
      if (b.type !== 'paragraph') return b;
      const defaultPt = STYLE_FONT_SIZE_MAP[style] || 11;
      const isHeading = style === 'Title' || style.startsWith('Heading ');
      return {
        ...b,
        style,
        lineSpacing: styleSp.lineSpacing,
        spaceBeforePt: styleSp.spaceBeforePt,
        spaceAfterPt: styleSp.spaceAfterPt,
        runs: b.runs.map((r) => ({
          ...r,
          fontSizePt: defaultPt,
          bold: isHeading,
          italic: style === 'Subtitle',
          color: style === 'Title' || style === 'Heading 1' ? '#0775BF' : '#1E293B',
        })),
      };
    });
  };

  const applyScriptFontChange = (script: 'cjk' | 'latin' | 'both', font: SafeFontName) => {
    if (isDocumentAllSelected) {
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => {
          if (b.type === 'paragraph') {
            return {
              ...b,
              runs: applyScriptFontToRange(b.runs, 0, 0, script, font, b.style),
            };
          }
          if (b.type === 'callout') {
            return { ...b, fontFamily: font };
          }
          if (b.type === 'table') {
            return updateTableCellsRecursively(b, (c) => ({ ...c, fontFamily: font }));
          }
          return b;
        });
        return doc;
      }, true);
      showToast(
        script === 'cjk'
          ? `已將全文件中文字型變更為 ${font}`
          : script === 'latin'
          ? `已將全文件英文字型變更為 ${font}`
          : `已將全文件字型變更為 ${font}`,
        `Applied ${font} across entire document`
      );
      return;
    }

    if (!selectedBlock) return;
    handleUpdateBlock(selectedBlock.id, (b) => {
      if (b.type === 'paragraph') {
        const s = selectionRange?.blockId === b.id ? selectionRange.startOffset : 0;
        const e = selectionRange?.blockId === b.id ? selectionRange.endOffset : 0;
        return {
          ...b,
          runs: applyScriptFontToRange(b.runs, s, e, script, font, b.style),
        };
      }
      if (b.type === 'callout') {
        return { ...b, fontFamily: font };
      }
      if (b.type === 'table' && activeTab?.selectedCell) {
        const { row, col } = activeTab.selectedCell;
        return {
          ...b,
          rows: b.rows.map((r, ri) =>
            ri === row ? r.map((c, ci) => (ci === col ? { ...c, fontFamily: font } : c)) : r
          ),
        };
      }
      return b;
    });
  };

  const handleChangeCjkFont = (font: SafeFontName) => {
    applyScriptFontChange('cjk', font);
  };

  const handleChangeLatinFont = (font: SafeFontName) => {
    applyScriptFontChange('latin', font);
  };

  const handleChangeFont = (font: SafeFontName) => {
    applyScriptFontChange('both', font);
  };

  const handleChangeFontSize = (sizePt: number) => {
    if (isDocumentAllSelected) {
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => {
          if (b.type === 'paragraph') {
            return {
              ...b,
              runs: b.runs.map((r) => ({ ...r, fontSizePt: sizePt })),
            };
          }
          if (b.type === 'table') {
            return updateTableCellsRecursively(b, (c) => ({ ...c, fontSizePt: sizePt }));
          }
          return b;
        });
        return doc;
      }, true);
      showToast(`已將全文件字級變更為 ${sizePt} pt`, `Applied ${sizePt} pt across entire document`);
      return;
    }

    if (!selectedBlock) return;
    handleUpdateBlock(selectedBlock.id, (b) => {
      if (b.type === 'paragraph') {
        const s = selectionRange?.blockId === b.id ? selectionRange.startOffset : 0;
        const e = selectionRange?.blockId === b.id ? selectionRange.endOffset : 0;
        return {
          ...b,
          runs: applyRunFormattingToRange(b.runs, s, e, (r) => ({ ...r, fontSizePt: sizePt }), b.style),
        };
      }
      if (b.type === 'table' && activeTab?.selectedCell) {
        const { row, col } = activeTab.selectedCell;
        return {
          ...b,
          rows: b.rows.map((r, ri) =>
            ri === row ? r.map((c, ci) => (ci === col ? { ...c, fontSizePt: sizePt } : c)) : r
          ),
        };
      }
      return b;
    });
  };

  const handleToggleFormat = useCallback(
    (prop: 'bold' | 'italic' | 'underline' | 'strike' | 'superscript' | 'subscript') => {
      if (isDocumentAllSelected) {
        mutateActiveDoc((doc) => {
          const allParasActive = doc.blocks
            .filter((b): b is ParagraphBlock => b.type === 'paragraph')
            .every((b) => b.runs.every((r) => Boolean(r[prop])));
          const targetVal = !allParasActive;
          doc.blocks = doc.blocks.map((b) => {
            if (b.type === 'paragraph') {
              return {
                ...b,
                runs: b.runs.map((r) => {
                  if (prop === 'superscript' && targetVal) {
                    return { ...r, superscript: true, subscript: false };
                  }
                  if (prop === 'subscript' && targetVal) {
                    return { ...r, subscript: true, superscript: false };
                  }
                  return { ...r, [prop]: targetVal };
                }),
              };
            }
            if (b.type === 'table' && prop === 'bold') {
              return updateTableCellsRecursively(b, (c) => ({ ...c, bold: targetVal }));
            }
            return b;
          });
          return doc;
        }, true);
        return;
      }

      if (!selectedBlock) return;
      handleUpdateBlock(selectedBlock.id, (b) => {
        if (b.type === 'paragraph') {
          const s = selectionRange?.blockId === b.id ? selectionRange.startOffset : 0;
          const e = selectionRange?.blockId === b.id ? selectionRange.endOffset : 0;
          const allCurrentlyActive = isRangeAllMatching(b.runs, s, e, (r) => Boolean(r[prop]));
          const targetVal = !allCurrentlyActive;

          return {
            ...b,
            runs: applyRunFormattingToRange(
              b.runs,
              s,
              e,
              (r) => {
                if (prop === 'superscript' && targetVal) {
                  return { ...r, superscript: true, subscript: false };
                }
                if (prop === 'subscript' && targetVal) {
                  return { ...r, subscript: true, superscript: false };
                }
                return { ...r, [prop]: targetVal };
              },
              b.style
            ),
          };
        }
        if (b.type === 'table' && prop === 'bold' && activeTab?.selectedCell) {
          const { row, col } = activeTab.selectedCell;
          return {
            ...b,
            rows: b.rows.map((r, ri) =>
              ri === row ? r.map((c, ci) => (ci === col ? { ...c, bold: !c.bold } : c)) : r
            ),
          };
        }
        return b;
      });
    },
    [isDocumentAllSelected, selectedBlock, selectionRange, activeTab?.selectedCell, handleUpdateBlock, mutateActiveDoc]
  );

  const handleChangeColor = (hex: string) => {
    if (isDocumentAllSelected) {
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => {
          if (b.type === 'paragraph') {
            return { ...b, runs: b.runs.map((r) => ({ ...r, color: hex })) };
          }
          if (b.type === 'table') {
            return updateTableCellsRecursively(b, (c) => ({ ...c, color: hex }));
          }
          return b;
        });
        return doc;
      }, true);
      return;
    }
    if (!selectedBlock) return;
    handleUpdateBlock(selectedBlock.id, (b) => {
      if (b.type === 'paragraph') {
        const s = selectionRange?.blockId === b.id ? selectionRange.startOffset : 0;
        const e = selectionRange?.blockId === b.id ? selectionRange.endOffset : 0;
        return {
          ...b,
          runs: applyRunFormattingToRange(b.runs, s, e, (r) => ({ ...r, color: hex }), b.style),
        };
      }
      if (b.type === 'table' && activeTab?.selectedCell) {
        const { row, col } = activeTab.selectedCell;
        return {
          ...b,
          rows: b.rows.map((r, ri) =>
            ri === row ? r.map((c, ci) => (ci === col ? { ...c, color: hex } : c)) : r
          ),
        };
      }
      return b;
    });
  };

  const handleChangeHighlight = (hex: string | null) => {
    if (isDocumentAllSelected) {
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) =>
          b.type === 'paragraph'
            ? { ...b, runs: b.runs.map((r) => ({ ...r, highlight: hex })) }
            : b
        );
        return doc;
      }, true);
      return;
    }
    if (!selectedBlock || selectedBlock.type !== 'paragraph') return;
    handleUpdateBlock(selectedBlock.id, (b) => {
      if (b.type !== 'paragraph') return b;
      const s = selectionRange?.blockId === b.id ? selectionRange.startOffset : 0;
      const e = selectionRange?.blockId === b.id ? selectionRange.endOffset : 0;
      return {
        ...b,
        runs: applyRunFormattingToRange(b.runs, s, e, (r) => ({ ...r, highlight: hex }), b.style),
      };
    });
  };

  const handleClearFormatting = () => {
    if (isDocumentAllSelected) {
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => {
          if (b.type !== 'paragraph') return b;
          return {
            ...b,
            align: 'left',
            listType: 'none',
            blockquote: false,
            leftIndentPt: 0,
            firstLineIndentPt: 0,
            runs: b.runs.map((r) => ({
              ...r,
              fontFamily: 'Microsoft JhengHei',
              fontSizePt: STYLE_FONT_SIZE_MAP[b.style] || 11,
              bold: b.style === 'Title' || b.style.startsWith('Heading '),
              italic: b.style === 'Subtitle',
              underline: false,
              strike: false,
              superscript: false,
              subscript: false,
              color: b.style === 'Title' || b.style === 'Heading 1' ? '#0775BF' : '#1E293B',
              highlight: null,
            })),
          };
        });
        return doc;
      }, true);
      return;
    }
    if (!selectedBlock || selectedBlock.type !== 'paragraph') return;
    handleUpdateBlock(selectedBlock.id, (b) => {
      if (b.type !== 'paragraph') return b;
      const s = selectionRange?.blockId === b.id ? selectionRange.startOffset : 0;
      const e = selectionRange?.blockId === b.id ? selectionRange.endOffset : 0;
      if (e > s) {
        return {
          ...b,
          runs: applyRunFormattingToRange(
            b.runs,
            s,
            e,
            (r) => ({
              ...r,
              fontFamily: 'Microsoft JhengHei',
              fontSizePt: STYLE_FONT_SIZE_MAP[b.style] || 11,
              bold: b.style === 'Title' || b.style.startsWith('Heading '),
              italic: b.style === 'Subtitle',
              underline: false,
              strike: false,
              superscript: false,
              subscript: false,
              color: b.style === 'Title' || b.style === 'Heading 1' ? '#0775BF' : '#1E293B',
              highlight: null,
            }),
            b.style
          ),
        };
      }
      return {
        ...b,
        style: 'Normal',
        align: 'left',
        listType: 'none',
        blockquote: false,
        leftIndentPt: 0,
        firstLineIndentPt: 0,
        runs: b.runs.map((r) => ({
          ...r,
          fontFamily: 'Microsoft JhengHei',
          fontSizePt: 11,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          superscript: false,
          subscript: false,
          color: '#1E293B',
          highlight: null,
        })),
      };
    });
  };

  const handleChangeAlign = (align: TextAlign) => {
    if (isDocumentAllSelected) {
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => {
          if (b.type === 'paragraph') return { ...b, align };
          if (b.type === 'image' && align !== 'justify') return { ...b, align };
          if (b.type === 'table') {
            return updateTableCellsRecursively(b, (c) => ({ ...c, align }));
          }
          return b;
        });
        return doc;
      }, true);
      return;
    }
    if (!selectedBlock) return;
    handleUpdateBlock(selectedBlock.id, (b) => {
      if (b.type === 'paragraph') return { ...b, align };
      if (b.type === 'image' && align !== 'justify') return { ...b, align };
      if (b.type === 'table' && activeTab?.selectedCell) {
        const { row, col } = activeTab.selectedCell;
        return {
          ...b,
          rows: b.rows.map((r, ri) =>
            ri === row ? r.map((c, ci) => (ci === col ? { ...c, align } : c)) : r
          ),
        };
      }
      return b;
    });
  };

  const handleChangeListType = (listType: ListType) => {
    if (!selectedBlock || selectedBlock.type !== 'paragraph') return;
    handleUpdateBlock(selectedBlock.id, (b) =>
      b.type === 'paragraph' ? { ...b, listType, checked: false } : b
    );
  };

  const handleToggleBlockquote = () => {
    if (!selectedBlock || selectedBlock.type !== 'paragraph') return;
    handleUpdateBlock(selectedBlock.id, (b) =>
      b.type === 'paragraph' ? { ...b, blockquote: !b.blockquote } : b
    );
  };

  // Block Insertion & Reordering
  const insertBlockAfterCurrent = useCallback(
    (newBlock: DocBlock, afterBlockId?: string) => {
      if (!activeTabId) return;
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.tabId !== activeTabId) return tab;
          const snapshot = cloneDocumentModel(tab.doc);
          const nextDoc = cloneDocumentModel(tab.doc);
          const targetId = afterBlockId || tab.selectedBlockId;
          const idx = nextDoc.blocks.findIndex((b) => b.id === targetId);
          if (idx >= 0) {
            nextDoc.blocks.splice(idx + 1, 0, newBlock);
          } else {
            nextDoc.blocks.push(newBlock);
          }
          return {
            ...tab,
            doc: nextDoc,
            isDirty: true,
            selectedBlockId: newBlock.id,
            selectedCell: null,
            undoStack: [...tab.undoStack.slice(-39), snapshot],
            redoStack: [],
          };
        })
      );
    },
    [activeTabId]
  );

  const handleInsertParagraphAfter = (afterId: string) => {
    const newPara = createParagraphBlock('', 'Normal', currentFont, activeTab?.doc.pageSetup);
    insertBlockAfterCurrent(newPara, afterId);
    setFocusRequest({
      blockId: newPara.id,
      offset: 0,
      seq: Date.now(),
    });
  };

  const handleSplitParagraph = useCallback(
    (blockId: string, offset: number) => {
      if (!activeTabId) return;
      let createdSecondId: string | null = null;
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.tabId !== activeTabId) return tab;
          const idx = tab.doc.blocks.findIndex((b) => b.id === blockId);
          if (idx < 0) return tab;
          const target = tab.doc.blocks[idx];
          if (target.type !== 'paragraph') return tab;

          const snapshot = cloneDocumentModel(tab.doc);
          const nextDoc = cloneDocumentModel(tab.doc);
          const [firstPara, secondPara] = splitParagraphAtOffset(target, offset, tab.doc.pageSetup);
          createdSecondId = secondPara.id;
          nextDoc.blocks.splice(idx, 1, firstPara, secondPara);

          return {
            ...tab,
            doc: nextDoc,
            isDirty: true,
            selectedBlockId: secondPara.id,
            selectedCell: null,
            undoStack: [...tab.undoStack.slice(-39), snapshot],
            redoStack: [],
          };
        })
      );
      if (createdSecondId) {
        setFocusRequest({
          blockId: createdSecondId,
          offset: 0,
          seq: Date.now(),
        });
      }
    },
    [activeTabId]
  );

  const handleMergeWithPrevious = useCallback(
    (blockId: string) => {
      if (!activeTabId) return;
      let targetFocusId: string | null = null;
      let targetFocusOffset = 0;

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.tabId !== activeTabId) return tab;
          const idx = tab.doc.blocks.findIndex((b) => b.id === blockId);
          if (idx <= 0) return tab;
          const curr = tab.doc.blocks[idx];
          const prevBlk = tab.doc.blocks[idx - 1];
          if (curr.type !== 'paragraph') return tab;

          const snapshot = cloneDocumentModel(tab.doc);
          const nextDoc = cloneDocumentModel(tab.doc);

          if (prevBlk.type === 'paragraph') {
            const { merged, cursorOffset } = mergeParagraphBlocks(prevBlk, curr);
            targetFocusId = merged.id;
            targetFocusOffset = cursorOffset;
            nextDoc.blocks.splice(idx - 1, 2, merged);
          } else if (getBlockPlainText(curr).length === 0) {
            targetFocusId = prevBlk.id;
            targetFocusOffset = 0;
            nextDoc.blocks.splice(idx, 1);
          } else {
            return tab;
          }

          return {
            ...tab,
            doc: nextDoc,
            isDirty: true,
            selectedBlockId: targetFocusId,
            selectedCell: null,
            undoStack: [...tab.undoStack.slice(-39), snapshot],
            redoStack: [],
          };
        })
      );

      if (targetFocusId) {
        setFocusRequest({
          blockId: targetFocusId,
          offset: targetFocusOffset,
          seq: Date.now(),
        });
      }
    },
    [activeTabId]
  );

  const handleInsertPageBreakAfter = (afterId?: string) => {
    insertBlockAfterCurrent({ id: makeId('pb'), type: 'page_break' }, afterId);
  };

  const activeSection = React.useMemo(() => {
    if (!activeTab) {
      return {
        sectionIndex: 0,
        totalSections: 1,
        orientation: 'portrait' as PageOrientation,
        sectionBreakBlockId: null,
      };
    }
    return getActiveSectionInfo(activeTab.doc, activeTab.selectedBlockId);
  }, [activeTab]);

  const handleInsertSectionBreakAfter = useCallback(
    (afterId?: string) => {
      if (!activeTabId || !activeTab) return;
      const targetId = afterId || activeTab.selectedBlockId;
      const secInfo = getActiveSectionInfo(activeTab.doc, targetId);
      const nextOrient: PageOrientation =
        secInfo.orientation === 'portrait' ? 'landscape' : 'portrait';
      const secBreakBlock: DocBlock = {
        id: makeId('sec'),
        type: 'section_break',
        nextOrientation: nextOrient,
      };
      let focusNewParaId: string | null = null;

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.tabId !== activeTabId) return tab;
          const snapshot = cloneDocumentModel(tab.doc);
          const nextDoc = cloneDocumentModel(tab.doc);
          const idx = nextDoc.blocks.findIndex((b) => b.id === targetId);
          const insertPos = idx >= 0 ? idx + 1 : nextDoc.blocks.length;
          const nextBlk = nextDoc.blocks[insertPos];

          if (!nextBlk || nextBlk.type === 'section_break' || nextBlk.type === 'page_break') {
            const blankPara = createParagraphBlock('', 'Normal', currentFont);
            focusNewParaId = blankPara.id;
            nextDoc.blocks.splice(insertPos, 0, secBreakBlock, blankPara);
          } else {
            nextDoc.blocks.splice(insertPos, 0, secBreakBlock);
            if (nextBlk.type === 'paragraph') {
              focusNewParaId = nextBlk.id;
            }
          }

          return {
            ...tab,
            doc: nextDoc,
            isDirty: true,
            selectedBlockId: focusNewParaId || secBreakBlock.id,
            selectedCell: null,
            undoStack: [...tab.undoStack.slice(-39), snapshot],
            redoStack: [],
          };
        })
      );

      if (focusNewParaId) {
        setFocusRequest({
          blockId: focusNewParaId,
          offset: 0,
          seq: Date.now(),
        });
      }
      showToast(
        `已插入分節符號（下一節預設為${nextOrient === 'landscape' ? '橫向' : '直向'}，可隨時切換）`,
        `Inserted Section Break (Next section set to ${nextOrient})`
      );
    },
    [activeTabId, activeTab, currentFont, showToast]
  );

  const handleSetSectionOrientation = useCallback(
    (
      sectionIndex: number,
      sectionBreakBlockId: string | null,
      nextOrient: PageOrientation,
      applyToWholeDoc = false
    ) => {
      mutateActiveDoc((doc) => {
        if (applyToWholeDoc) {
          doc.pageSetup = { ...doc.pageSetup, orientation: nextOrient };
          doc.blocks = doc.blocks.map((b) =>
            b.type === 'section_break' ? { ...b, nextOrientation: nextOrient } : b
          );
          return doc;
        }
        if (sectionIndex === 0 || !sectionBreakBlockId) {
          doc.pageSetup = { ...doc.pageSetup, orientation: nextOrient };
        } else {
          doc.blocks = doc.blocks.map((b) =>
            b.id === sectionBreakBlockId && b.type === 'section_break'
              ? { ...b, nextOrientation: nextOrient }
              : b
          );
        }
        return doc;
      }, true);
      showToast(
        applyToWholeDoc
          ? `已將整份文件所有章節設為${nextOrient === 'landscape' ? '橫向' : '直向'}`
          : `已將第 ${sectionIndex + 1} 節設為${nextOrient === 'landscape' ? '橫向 (Landscape)' : '直向 (Portrait)'}`,
        applyToWholeDoc
          ? `Applied ${nextOrient} orientation to entire document`
          : `Set Section ${sectionIndex + 1} to ${nextOrient}`
      );
    },
    [mutateActiveDoc, showToast]
  );

  const handleNavigateAdjacentParagraph = useCallback(
    (currentBlockId: string, dir: -1 | 1, pos: 'start' | 'end') => {
      if (!activeTab) return;
      const blocks = activeTab.doc.blocks;
      const curIdx = blocks.findIndex((b) => b.id === currentBlockId);
      if (curIdx < 0) return;

      for (let i = curIdx + dir; i >= 0 && i < blocks.length; i += dir) {
        const candidate = blocks[i];
        if (candidate.type === 'paragraph') {
          const targetOffset = pos === 'end' ? getBlockPlainText(candidate).length : 0;
          setTabs((prev) =>
            prev.map((t) =>
              t.tabId === activeTab.tabId
                ? { ...t, selectedBlockId: candidate.id, selectedCell: null }
                : t
            )
          );
          setFocusRequest({
            blockId: candidate.id,
            offset: targetOffset,
            seq: Date.now(),
          });
          return;
        }
      }
    },
    [activeTab]
  );

  const handleInsertTable = (rows = 3, cols = 3) => {
    insertBlockAfterCurrent(createTableBlock(rows, cols, activeTab?.doc.pageSetup));
  };

  const handleInsertCallout = (variant: CalloutVariant = 'info') => {
    insertBlockAfterCurrent(createCalloutBlock(variant, activeTab?.doc.pageSetup));
  };

  // GoXEDIT_TRANSFER_V1 Suite Paste Handler (Tables & 300 DPI Charts from GoSHEETSEDIT / GoSLIDEEDIT)
  useEffect(() => {
    const handleSuitePaste = (e: ClipboardEvent) => {
      if (!activeTab) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && !target.closest('.document-paper-sheet')) {
        return;
      }
      const block = decodeGoXeditClipboardToDocBlock(e.clipboardData, activeTab.doc.pageSetup);
      if (block) {
        e.preventDefault();
        e.stopPropagation();
        insertBlockAfterCurrent(block);
        if (block.type === 'table') {
          showToast('已從剪貼簿貼入交集相容表格', 'Pasted cross-platform table from clipboard');
        } else {
          showToast('已從剪貼簿貼入 300 DPI 圖表圖片', 'Pasted 300 DPI chart image from clipboard');
        }
      }
    };
    window.addEventListener('paste', handleSuitePaste, true);
    return () => window.removeEventListener('paste', handleSuitePaste, true);
  }, [activeTab, insertBlockAfterCurrent, showToast]);

  const handleApplySpacingByScope = useCallback(
    (
      scope: 'category' | 'all',
      category: SpacingCategoryKey,
      spacing: StyleSpacingConfig
    ) => {
      mutateActiveDoc((doc) => {
        const prevDefaults = doc.pageSetup.styleSpacingDefaults || {};
        if (scope === 'all') {
          const allCats = Object.keys(DEFAULT_STYLE_SPACING) as SpacingCategoryKey[];
          const nextDefaults: Partial<Record<SpacingCategoryKey, StyleSpacingConfig>> = {
            ...prevDefaults,
          };
          for (const cat of allCats) {
            nextDefaults[cat] = { ...spacing };
          }
          doc.pageSetup = {
            ...doc.pageSetup,
            styleSpacingDefaults: nextDefaults,
          };
          doc.blocks = doc.blocks.map((b) => {
            if (b.type === 'paragraph' || b.type === 'callout' || b.type === 'table') {
              return {
                ...b,
                lineSpacing: spacing.lineSpacing,
                spaceBeforePt: spacing.spaceBeforePt,
                spaceAfterPt: spacing.spaceAfterPt,
              };
            }
            return b;
          });
        } else {
          doc.pageSetup = {
            ...doc.pageSetup,
            styleSpacingDefaults: {
              ...prevDefaults,
              [category]: { ...spacing },
            },
          };
          doc.blocks = doc.blocks.map((b) => {
            const blkCat = getBlockSpacingCategory(b);
            if (blkCat === category && (b.type === 'paragraph' || b.type === 'callout' || b.type === 'table')) {
              return {
                ...b,
                lineSpacing: spacing.lineSpacing,
                spaceBeforePt: spacing.spaceBeforePt,
                spaceAfterPt: spacing.spaceAfterPt,
              };
            }
            return b;
          });
        }
        return doc;
      }, true);

      if (scope === 'all') {
        showToast(
          `已將行高 ${spacing.lineSpacing}x、段前 ${spacing.spaceBeforePt}pt、段後 ${spacing.spaceAfterPt}pt 統一套用至整份文件所有文字與元件`,
          `Applied ${spacing.lineSpacing}x line height & ${spacing.spaceBeforePt}pt/${spacing.spaceAfterPt}pt spacing to entire document`
        );
      } else {
        showToast(
          `已將行高 ${spacing.lineSpacing}x、段前 ${spacing.spaceBeforePt}pt、段後 ${spacing.spaceAfterPt}pt 套用至全文件所有「${category}」層級（其他層級不受影響）`,
          `Applied ${spacing.lineSpacing}x line height & ${spacing.spaceBeforePt}pt/${spacing.spaceAfterPt}pt spacing to all "${category}" blocks`
        );
      }
    },
    [mutateActiveDoc, showToast]
  );

  const handleApplyFontByScope = useCallback(
    (
      scope: 'category' | 'all_keep_size' | 'all_with_size',
      category: SpacingCategoryKey,
      config: StyleFontConfig
    ) => {
      const applySize = scope !== 'all_keep_size';
      mutateActiveDoc((doc) => {
        doc.blocks = doc.blocks.map((b) => {
          const blkCat = getBlockSpacingCategory(b);
          const shouldUpdate = scope === 'category' ? blkCat === category : blkCat !== null;
          if (!shouldUpdate) return b;

          if (b.type === 'paragraph') {
            return {
              ...b,
              runs: applyDualScriptFontsToRuns(
                b.runs,
                config.cjkFont,
                config.latinFont,
                b.style,
                applySize ? config.fontSizePt : undefined
              ),
            };
          }
          if (b.type === 'callout') {
            return {
              ...b,
              fontFamily: config.cjkFont,
            };
          }
          if (b.type === 'table') {
            return updateTableCellsRecursively(b, (cell) => ({
              ...cell,
              fontFamily: config.cjkFont,
              fontSizePt: applySize ? config.fontSizePt : cell.fontSizePt,
            }));
          }
          return b;
        });
        return doc;
      }, true);

      if (scope === 'category') {
        showToast(
          `已將中文字型「${config.cjkFont}」、英文字型「${config.latinFont}」與 ${config.fontSizePt}pt 套用至全文件所有「${category}」層級（其他層級不受影響）`,
          `Applied CJK ${config.cjkFont}, Latin ${config.latinFont} & ${config.fontSizePt}pt to all "${category}" blocks`
        );
      } else {
        showToast(
          `已將中文字型「${config.cjkFont}」與英文字型「${config.latinFont}」統一套用至全文件所有文字（保留各層級字級）`,
          `Applied CJK ${config.cjkFont} & Latin ${config.latinFont} across entire document`
        );
      }
    },
    [mutateActiveDoc, showToast]
  );

  const handleInsertToc = () => {
    insertBlockAfterCurrent({
      id: makeId('toc'),
      type: 'toc',
      title: lang === 'zh' ? '文件章節目錄 / Table of Contents' : 'Table of Contents',
    });
  };

  const handleInsertHr = () => {
    insertBlockAfterCurrent({ id: makeId('hr'), type: 'hr' });
  };

  const handleInsertImage = async () => {
    const res = await bridge.pickAndNormalizeImage();
    if (res && res.status === 'ok' && res.dataUrl) {
      insertBlockAfterCurrent(
        createImageBlock(res.dataUrl, res.widthPx || 420, res.heightPx || 260, res.fileName || '')
      );
      if (res.notices && res.notices.length > 0) {
        mutateActiveDoc((doc) => {
          doc.notices = [...doc.notices, ...res.notices];
          return doc;
        }, false);
      }
      showToast('圖片已正規化為 300 DPI PNG 並插入', 'Image normalized to 300 DPI PNG and inserted');
    }
  };

  const handlePickWatermarkImage = async () => {
    const res = await bridge.pickAndNormalizeImage();
    if (res && res.status === 'ok' && res.dataUrl) {
      mutateActiveDoc((doc) => {
        const curWm = doc.pageSetup.watermark || {
          type: 'none',
          text: '機密 CONFIDENTIAL',
          fontFamily: 'Microsoft JhengHei',
          fontSizePt: 54,
          color: '#94A3B8',
          opacity: 0.22,
          layout: 'diagonal',
          imageDataUrl: null,
          imageScale: 100,
        };
        doc.pageSetup = {
          ...doc.pageSetup,
          watermark: {
            ...curWm,
            type: 'image',
            imageDataUrl: res.dataUrl,
            opacity: curWm.type === 'image' ? curWm.opacity : 0.22,
          },
        };
        return doc;
      }, true);
      showToast(
        '已載入並正規化 300 DPI 圖片浮水印',
        'Applied normalized 300 DPI image watermark'
      );
    }
  };

  const handleOpenWatermarkInspector = () => {
    setInspectorOpen(true);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('godocxedit-focus-watermark'));
    }, 50);
  };

  // Smart In-Place Insertion for Geometric Shapes & Connectors / Arrows
  const handleInsertDrawingShape = (kind: DrawingShapeKind) => {
    const isEn = lang === 'en';
    if (selectedBlock && selectedBlock.type === 'drawing') {
      const vbW = selectedBlock.widthPx || 560;
      const vbH = selectedBlock.heightPx || 260;
      const cnt = selectedBlock.shapes.length;
      const x = Math.max(16, Math.min(vbW - 150, 32 + (cnt % 4) * 34));
      const y = Math.max(16, Math.min(vbH - 80, 32 + (cnt % 3) * 28));
      const shape = createDrawingShape(kind, x, y, currentCjkFont, currentLatinFont, isEn);
      handleUpdateBlock(selectedBlock.id, (b) =>
        b.type === 'drawing' ? { ...b, shapes: [...b.shapes, shape] } : b
      );
      setSelectedDrawingItemIds([shape.id]);
      showToast('已於目前繪圖畫布新增幾何圖形', 'Added geometric shape to current drawing canvas');
      return;
    }
    const canvas = createEmptyDrawingBlock(560, 240, '');
    const shape = createDrawingShape(kind, 210, 82, currentCjkFont, currentLatinFont, isEn);
    canvas.shapes = [shape];
    insertBlockAfterCurrent(canvas);
    setSelectedDrawingItemIds([shape.id]);
    showToast('已建立嵌入式繪圖畫布並插入幾何圖形', 'Inserted drawing canvas with geometric shape');
  };

  const handleInsertDrawingConnector = (preset: ConnectorPresetKind) => {
    if (selectedBlock && selectedBlock.type === 'drawing') {
      const vbW = selectedBlock.widthPx || 560;
      const vbH = selectedBlock.heightPx || 260;
      const cy = Math.round(vbH / 2);
      const conn = createDrawingConnector(preset, Math.round(vbW * 0.25), cy, Math.round(vbW * 0.72), cy);
      handleUpdateBlock(selectedBlock.id, (b) =>
        b.type === 'drawing' ? { ...b, connectors: [...b.connectors, conn] } : b
      );
      setSelectedDrawingItemIds([conn.id]);
      showToast('已於目前繪圖畫布新增連結線／箭頭', 'Added connector arrow to current drawing canvas');
      return;
    }
    const canvas = createEmptyDrawingBlock(560, 180, '');
    const conn = createDrawingConnector(preset, 120, 90, 440, preset === 'elbowArrow' ? 130 : 90);
    canvas.connectors = [conn];
    insertBlockAfterCurrent(canvas);
    setSelectedDrawingItemIds([conn.id]);
    showToast('已建立嵌入式繪圖畫布並插入連結線／箭頭', 'Inserted drawing canvas with connector arrow');
  };

  const handleInsertBlankDrawingCanvas = () => {
    const canvas = createEmptyDrawingBlock(560, 260, '');
    insertBlockAfterCurrent(canvas);
    setSelectedDrawingItemIds([]);
    showToast('已建立空白嵌入式繪圖畫布', 'Inserted blank drawing canvas');
  };

  const handleInsertFlowchartTemplate = () => {
    const canvas = createFlowchartTemplateDrawing(currentCjkFont, currentLatinFont, lang === 'en');
    insertBlockAfterCurrent(canvas);
    setSelectedDrawingItemIds([]);
    showToast('已插入三步驟商務流程圖範本', 'Inserted 3-step flowchart template');
  };

  const handleDropImageFile = async (file: File) => {
    try {
      const { dataUrl, widthPx, heightPx } = await rasterizeImageFileToPngDataUrl(file);
      const normRes = await bridge.normalizeImageDataUrl(dataUrl);
      insertBlockAfterCurrent(
        createImageBlock(
          normRes.dataUrl || dataUrl,
          normRes.widthPx || widthPx,
          normRes.heightPx || heightPx,
          file.name
        )
      );
      showToast('拖放圖片已轉換為 300 DPI PNG', 'Dropped image converted to 300 DPI PNG');
    } catch {
      showToast('圖片讀取失敗', 'Failed to load image');
    }
  };

  const handleInsertSymbolOrFormula = (symText: string) => {
    if (selectedBlock && selectedBlock.type === 'paragraph') {
      const targetId = selectedBlock.id;
      const totalLen = getBlockPlainText(selectedBlock).length;
      const s = selectionRange?.blockId === targetId ? selectionRange.startOffset : totalLen;
      const e = selectionRange?.blockId === targetId ? selectionRange.endOffset : totalLen;
      let nextCaretOffset = s + symText.length;

      handleUpdateBlock(targetId, (b) => {
        if (b.type !== 'paragraph') return b;
        const { runs, newOffset } = insertTextIntoRuns(b.runs, s, e, symText, b.style);
        nextCaretOffset = newOffset;
        return {
          ...b,
          runs,
        };
      });

      setFocusRequest({
        blockId: targetId,
        offset: nextCaretOffset,
        seq: Date.now(),
      });
    } else {
      insertBlockAfterCurrent(createParagraphBlock(symText, 'Normal'));
    }
  };

  const handleDeleteBlock = (blockId: string) => {
    mutateActiveDoc((doc) => {
      if (doc.blocks.length <= 1) return doc;
      doc.blocks = doc.blocks.filter((b) => b.id !== blockId);
      return doc;
    });
  };

  const handleMoveBlock = (blockId: string, dir: -1 | 1) => {
    mutateActiveDoc((doc) => {
      const idx = doc.blocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return doc;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= doc.blocks.length) return doc;
      const copy = [...doc.blocks];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      doc.blocks = copy;
      return doc;
    });
  };

  const handleDuplicateBlock = (blockId: string) => {
    if (!activeTab) return;
    const orig = activeTab.doc.blocks.find((b) => b.id === blockId);
    if (!orig) return;
    const cloned = structuredClone(orig);
    cloned.id = makeId(orig.type.slice(0, 3));
    insertBlockAfterCurrent(cloned, blockId);
  };

  // Table Row & Column Operations
  const handleTableAddRow = (blockId: string) => {
    handleUpdateBlock(blockId, (b) => {
      if (b.type !== 'table') return b;
      const cols = b.rows[0]?.length || 1;
      const newRow = Array.from({ length: cols }, () => ({
        text: '',
        backgroundColor: null,
        fontFamily: 'Microsoft JhengHei' as SafeFontName,
        fontSizePt: 10.5,
        bold: false,
        color: '#0F172A',
        align: 'left' as TextAlign,
      }));
      return { ...b, rows: [...b.rows, newRow] };
    });
  };

  const handleTableDeleteRow = (blockId: string, rowIdx: number) => {
    handleUpdateBlock(blockId, (b) => {
      if (b.type !== 'table' || b.rows.length <= 1) return b;
      return { ...b, rows: b.rows.filter((_, idx) => idx !== rowIdx) };
    });
  };

  const handleTableAddCol = (blockId: string) => {
    handleUpdateBlock(blockId, (b) => {
      if (b.type !== 'table') return b;
      return {
        ...b,
        rows: b.rows.map((r, rIdx) => [
          ...r,
          {
            text: rIdx === 0 ? `Header ${r.length + 1}` : '',
            backgroundColor: rIdx === 0 && b.headerRow ? '#EBF5FF' : null,
            fontFamily: 'Microsoft JhengHei' as SafeFontName,
            fontSizePt: 10.5,
            bold: rIdx === 0 && b.headerRow,
            color: rIdx === 0 && b.headerRow ? '#0775BF' : '#0F172A',
            align: 'left' as TextAlign,
          },
        ]),
      };
    });
  };

  const handleTableDeleteCol = (blockId: string, colIdx: number) => {
    handleUpdateBlock(blockId, (b) => {
      if (b.type !== 'table' || (b.rows[0]?.length || 1) <= 1) return b;
      return {
        ...b,
        rows: b.rows.map((r) => r.filter((_, ci) => ci !== colIdx)),
      };
    });
  };

  // Full Document Compatibility Sanitizer
  const handleNormalizeAllBlocks = () => {
    mutateActiveDoc((doc) => {
      doc.blocks = doc.blocks.map((b) => {
        if (b.type === 'paragraph') {
          return {
            ...b,
            runs: b.runs.map((r) => ({
              ...r,
              fontFamily: normalizeSafeFont(r.fontFamily),
            })),
          };
        }
        if (b.type === 'callout') {
          return { ...b, fontFamily: normalizeSafeFont(b.fontFamily) };
        }
        if (b.type === 'table') {
          return {
            ...b,
            rows: b.rows.map((row) =>
              row.map((c) => ({ ...c, fontFamily: normalizeSafeFont(c.fontFamily) }))
            ),
          };
        }
        if (b.type === 'drawing') {
          return {
            ...b,
            shapes: b.shapes.map((s) => ({
              ...s,
              fontFamily: normalizeSafeFont(s.fontFamily),
              latinFontFamily: s.latinFontFamily ? normalizeSafeFont(s.latinFontFamily) : null,
            })),
          };
        }
        return b;
      });
      return doc;
    });
    showToast(
      '已完成全文件 Word ∩ Google Docs 相容性正規化',
      'Completed full document compatibility normalization'
    );
  };

  // Search & Replace Computation, Navigation & Guardrails
  const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const searchStats = React.useMemo(() => {
    const q = searchQuery.trim();
    if (!q || !activeTab) {
      return { matchedBlockIds: [] as string[], totalOccurrences: 0 };
    }
    const regex = new RegExp(escapeRegExp(q), 'gi');
    const matchedBlockIds: string[] = [];
    let totalOccurrences = 0;

    for (const b of activeTab.doc.blocks) {
      let blockMatches = 0;
      if (b.type === 'paragraph') {
        const plain = getBlockPlainText(b);
        const found = plain.match(regex);
        blockMatches = found ? found.length : 0;
      } else if (b.type === 'callout') {
        const combined = `${b.title || ''}\n${b.text || ''}`;
        const found = combined.match(regex);
        blockMatches = found ? found.length : 0;
      } else if (b.type === 'table') {
        for (const row of b.rows) {
          for (const cell of row) {
            const found = (cell.text || '').match(regex);
            if (found) blockMatches += found.length;
          }
        }
      } else if (b.type === 'image') {
        const found = (b.caption || '').match(regex);
        blockMatches = found ? found.length : 0;
      }

      if (blockMatches > 0) {
        matchedBlockIds.push(b.id);
        totalOccurrences += blockMatches;
      }
    }

    return { matchedBlockIds, totalOccurrences };
  }, [searchQuery, activeTab]);

  useEffect(() => {
    setActiveMatchIdx(0);
  }, [searchQuery, activeTabId]);

  const handleNavigateMatch = useCallback(
    (dir: 1 | -1) => {
      const { matchedBlockIds } = searchStats;
      if (!activeTab || matchedBlockIds.length === 0) return;
      const nextIdx = (activeMatchIdx + dir + matchedBlockIds.length) % matchedBlockIds.length;
      setActiveMatchIdx(nextIdx);
      const targetId = matchedBlockIds[nextIdx];
      setTabs((prev) =>
        prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, selectedBlockId: targetId } : t))
      );
      const el = document.getElementById(`doc-block-${targetId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    [searchStats, activeTab, activeMatchIdx]
  );

  const replaceInSingleBlock = (b: DocBlock, regex: RegExp, replacement: string): { block: DocBlock; count: number } => {
    let count = 0;
    if (b.type === 'paragraph') {
      let runMatches = 0;
      const updatedRuns = b.runs.map((r) => {
        const found = r.text.match(regex);
        if (found) {
          runMatches += found.length;
          return { ...r, text: r.text.replace(regex, replacement) };
        }
        return r;
      });
      if (runMatches > 0) {
        return { block: { ...b, runs: updatedRuns }, count: runMatches };
      }
      // Fallback if match spanned across multiple TextRun boundaries
      const plain = getBlockPlainText(b);
      const crossFound = plain.match(regex);
      if (crossFound && crossFound.length > 0) {
        const baseRun = b.runs[0] || {
          text: '',
          fontFamily: 'Microsoft JhengHei' as SafeFontName,
          fontSizePt: 11,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          superscript: false,
          subscript: false,
          color: '#1E293B',
          highlight: null,
          link: null,
        };
        return {
          block: { ...b, runs: [{ ...baseRun, text: plain.replace(regex, replacement) }] },
          count: crossFound.length,
        };
      }
      return { block: b, count: 0 };
    }

    if (b.type === 'callout') {
      const fTitle = (b.title || '').match(regex);
      const fText = (b.text || '').match(regex);
      count = (fTitle ? fTitle.length : 0) + (fText ? fText.length : 0);
      if (count === 0) return { block: b, count: 0 };
      return {
        block: {
          ...b,
          title: (b.title || '').replace(regex, replacement),
          text: (b.text || '').replace(regex, replacement),
        },
        count,
      };
    }

    if (b.type === 'table') {
      const nextRows = b.rows.map((row) =>
        row.map((cell) => {
          const found = (cell.text || '').match(regex);
          if (found) {
            count += found.length;
            return { ...cell, text: (cell.text || '').replace(regex, replacement) };
          }
          return cell;
        })
      );
      return count > 0 ? { block: { ...b, rows: nextRows }, count } : { block: b, count: 0 };
    }

    if (b.type === 'image') {
      const found = (b.caption || '').match(regex);
      if (found) {
        return {
          block: { ...b, caption: (b.caption || '').replace(regex, replacement) },
          count: found.length,
        };
      }
    }

    return { block: b, count: 0 };
  };

  const canReplace =
    Boolean(activeTab) &&
    searchQuery.trim().length > 0 &&
    searchStats.totalOccurrences > 0 &&
    searchQuery.trim() !== replaceQuery;

  const handleReplaceCurrent = () => {
    const q = searchQuery.trim();
    if (!q || !activeTab) return;
    if (q === replaceQuery) {
      showToast('尋找與取代內容相同，無需取代', 'Search and replace strings are identical');
      return;
    }
    if (searchStats.matchedBlockIds.length === 0) {
      showToast('找不到符合的文字可取代', 'No matching text found to replace');
      return;
    }
    const targetBlockId =
      searchStats.matchedBlockIds[Math.min(activeMatchIdx, searchStats.matchedBlockIds.length - 1)];
    const regex = new RegExp(escapeRegExp(q), 'gi');
    let replacedCount = 0;

    mutateActiveDoc((doc) => {
      doc.blocks = doc.blocks.map((b) => {
        if (b.id !== targetBlockId) return b;
        const res = replaceInSingleBlock(b, regex, replaceQuery);
        replacedCount += res.count;
        return res.block;
      });
      return doc;
    });

    if (replacedCount > 0) {
      showToast(`已取代目前區塊共 ${replacedCount} 處`, `Replaced ${replacedCount} in current block`);
    }
  };

  const handleReplaceAll = () => {
    const q = searchQuery.trim();
    if (!q || !activeTab) return;
    if (q === replaceQuery) {
      showToast('尋找與取代內容相同，無需取代', 'Search and replace strings are identical');
      return;
    }
    if (searchStats.totalOccurrences === 0) {
      showToast('找不到符合的文字可取代', 'No matching text found to replace');
      return;
    }
    const regex = new RegExp(escapeRegExp(q), 'gi');
    let totalReplaced = 0;

    mutateActiveDoc((doc) => {
      doc.blocks = doc.blocks.map((b) => {
        const res = replaceInSingleBlock(b, regex, replaceQuery);
        totalReplaced += res.count;
        return res.block;
      });
      return doc;
    });

    showToast(
      `已完成全文件取代（共取代 ${totalReplaced} 處）`,
      `Replaced all ${totalReplaced} occurrences`
    );
  };

  const handleOpenFindOrReplace = useCallback(
    (mode: 'find' | 'replace') => {
      if (!activeTab) {
        showToast(
          '請先建立或開啟文件後再使用尋找與取代',
          'Please open or create a document before using Find & Replace'
        );
        return;
      }

      // Pre-fill selected text from active paragraph if a non-empty character range is selected
      let prefilled = searchQuery;
      if (
        activePara &&
        selectionRange &&
        selectionRange.blockId === activePara.id &&
        selectionRange.endOffset > selectionRange.startOffset
      ) {
        const slice = getBlockPlainText(activePara)
          .slice(selectionRange.startOffset, selectionRange.endOffset)
          .trim();
        if (slice.length > 0 && slice.length <= 100 && !slice.includes('\n')) {
          prefilled = slice;
          setSearchQuery(slice);
        }
      }

      setSearchOpen(true);
      setTimeout(() => {
        if (mode === 'find') {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        } else {
          // For Ctrl+H (Replace): if search query is already present, focus Replace input; otherwise focus Find input first
          if (prefilled.trim().length > 0) {
            replaceInputRef.current?.focus();
            replaceInputRef.current?.select();
          } else {
            findInputRef.current?.focus();
            findInputRef.current?.select();
          }
        }
      }, 20);
    },
    [activeTab, activePara, selectionRange, searchQuery, showToast]
  );

  const lastShortcutExecRef = useRef<number>(0);

  const handleCloseTab = useCallback(
    (tabId: string, e?: React.MouseEvent) => {
      e?.stopPropagation();
      setTabs((prev) => {
        const next = prev.filter((t) => t.tabId !== tabId);
        if (activeTabId === tabId) {
          setActiveTabId(next[next.length - 1]?.tabId || null);
        }
        if (next.length === 0) {
          setSearchOpen(false);
        }
        return next;
      });
    },
    [activeTabId]
  );

  const triggerShortcutAction = useCallback(
    (action: 'close_tab' | 'new_doc' | 'open_file' | 'next_tab' | 'prev_tab' | 'find' | 'replace') => {
      const now = Date.now();
      if (now - lastShortcutExecRef.current < 120) {
        return;
      }
      lastShortcutExecRef.current = now;

      if (action === 'close_tab') {
        if (activeTabId) {
          handleCloseTab(activeTabId);
        }
      } else if (action === 'new_doc') {
        handleNewDoc();
      } else if (action === 'open_file') {
        handleOpenFile();
      } else if (action === 'find') {
        handleOpenFindOrReplace('find');
      } else if (action === 'replace') {
        handleOpenFindOrReplace('replace');
      } else if (action === 'next_tab' || action === 'prev_tab') {
        if (tabs.length > 1 && activeTabId) {
          const idx = tabs.findIndex((t) => t.tabId === activeTabId);
          if (idx >= 0) {
            const nextIdx =
              action === 'prev_tab'
                ? (idx - 1 + tabs.length) % tabs.length
                : (idx + 1) % tabs.length;
            setActiveTabId(tabs[nextIdx].tabId);
          }
        }
      }
    },
    [activeTabId, tabs, handleCloseTab, handleNewDoc, handleOpenFile, handleOpenFindOrReplace]
  );

  // Global Keyboard Shortcuts (DOM Capture Phase + Native WebView2 Accelerator Bridge)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMod = e.ctrlKey || e.metaKey;
      const key = (e.key || '').toLowerCase();
      const code = e.code || '';

      if (e.key === 'Escape') {
        if (isDocumentAllSelected) {
          e.preventDefault();
          setIsDocumentAllSelected(false);
          return;
        }
        if (searchOpen) {
          e.preventDefault();
          setSearchOpen(false);
          return;
        }
      }

      if (
        isDocumentAllSelected &&
        !isMod &&
        !e.altKey &&
        (e.key === 'Delete' || e.key === 'Backspace')
      ) {
        e.preventDefault();
        e.stopPropagation();
        const resetPara = createParagraphBlock('', 'Normal', currentCjkFont);
        mutateActiveDoc((doc) => {
          doc.blocks = [resetPara];
          return doc;
        }, true);
        setIsDocumentAllSelected(false);
        showToast(
          '已刪除全選之文件內容（可按 Ctrl+Z 復原）',
          'Cleared selected document content (Press Ctrl+Z to Undo)'
        );
        return;
      }

      if (e.ctrlKey && !e.altKey && (e.key === 'Tab' || code === 'Tab')) {
        e.preventDefault();
        e.stopPropagation();
        triggerShortcutAction(e.shiftKey ? 'prev_tab' : 'next_tab');
        return;
      }

      if (!isMod || e.altKey) return;

      if (!e.shiftKey && (key === 'a' || code === 'KeyA')) {
        const activeEl = document.activeElement as HTMLElement | null;
        const tag = activeEl?.tagName || '';
        const isStandaloneInput =
          (tag === 'INPUT' || tag === 'TEXTAREA') &&
          !activeEl?.closest('.document-body-flow');
        if (!isStandaloneInput && activeTab) {
          e.preventDefault();
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
          setIsDocumentAllSelected(true);
          showToast(
            '已全選整份文件（可直接修改中英文字型、字級、顏色、粗斜體，或按 Ctrl+C 複製、Delete 清空）',
            'Selected entire document (Change fonts, size, color, copy with Ctrl+C, or Delete)'
          );
          return;
        }
      } else if (isDocumentAllSelected && !e.shiftKey && (key === 'c' || code === 'KeyC')) {
        if (activeTab) {
          e.preventDefault();
          e.stopPropagation();
          const lines: string[] = [];
          for (const b of activeTab.doc.blocks) {
            if (b.type === 'paragraph') {
              lines.push(getBlockPlainText(b));
            } else if (b.type === 'callout') {
              lines.push(`${b.title ? b.title + '\n' : ''}${b.text}`);
            } else if (b.type === 'table') {
              for (const row of b.rows) {
                lines.push(row.filter((c) => !c.merged).map((c) => c.text).join('\t'));
              }
            } else if (b.type === 'toc' && b.entries) {
              for (const ent of b.entries) {
                lines.push(`${ent.text}${ent.pageNumber ? '\t' + ent.pageNumber : ''}`);
              }
            }
          }
          navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
          showToast('已將整份文件文字複製至剪貼簿', 'Copied entire document text to clipboard');
          return;
        }
      } else if (!isDocumentAllSelected && !e.shiftKey && (key === 'c' || code === 'KeyC')) {
        const selText = window.getSelection()?.toString() || '';
        const selectedBlk = activeTab?.doc.blocks.find((b) => b.id === activeTab.selectedBlockId);
        if (!selText && selectedBlk && selectedBlk.type === 'table') {
          e.preventDefault();
          void copyDocxTableToSuiteClipboard(selectedBlk);
          showToast('已複製表格（支援 GoSHEETSEDIT / GoSLIDEEDIT / GoMDEDIT 移轉）', 'Copied GoXEDIT Table');
          return;
        }
      } else if (key === 's' || code === 'KeyS') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          handleSaveAs('docx');
        } else {
          handleSave();
        }
      } else if (!e.shiftKey && (key === 'n' || code === 'KeyN')) {
        e.preventDefault();
        e.stopPropagation();
        triggerShortcutAction('new_doc');
      } else if (!e.shiftKey && (key === 'o' || code === 'KeyO')) {
        e.preventDefault();
        e.stopPropagation();
        triggerShortcutAction('open_file');
      } else if (!e.shiftKey && (key === 'w' || code === 'KeyW')) {
        e.preventDefault();
        e.stopPropagation();
        triggerShortcutAction('close_tab');
      } else if (!e.shiftKey && (key === 'p' || code === 'KeyP')) {
        e.preventDefault();
        e.stopPropagation();
        handleExport('pdf');
      } else if (!e.shiftKey && (key === 'f' || code === 'KeyF')) {
        e.preventDefault();
        e.stopPropagation();
        triggerShortcutAction('find');
      } else if (!e.shiftKey && (key === 'h' || code === 'KeyH')) {
        e.preventDefault();
        e.stopPropagation();
        triggerShortcutAction('replace');
      } else if (!e.shiftKey && (key === 'z' || code === 'KeyZ')) {
        e.preventDefault();
        e.stopPropagation();
        handleUndo();
      } else if (key === 'y' || code === 'KeyY' || (e.shiftKey && (key === 'z' || code === 'KeyZ'))) {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
      } else if (!e.shiftKey && (key === 'b' || code === 'KeyB')) {
        e.preventDefault();
        e.stopPropagation();
        handleToggleFormat('bold');
      } else if (!e.shiftKey && (key === 'i' || code === 'KeyI')) {
        e.preventDefault();
        e.stopPropagation();
        handleToggleFormat('italic');
      } else if (!e.shiftKey && (key === 'u' || code === 'KeyU')) {
        e.preventDefault();
        e.stopPropagation();
        handleToggleFormat('underline');
      } else if (!e.shiftKey && (key === '0' || code === 'Digit0' || code === 'Numpad0')) {
        e.preventDefault();
        e.stopPropagation();
        setZoom(100);
      }
    };

    const handleNativeShortcut = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.action) {
        triggerShortcutAction(detail.action);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('godocxedit-native-shortcut', handleNativeShortcut);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('godocxedit-native-shortcut', handleNativeShortcut);
    };
  }, [
    searchOpen,
    isDocumentAllSelected,
    activeTab,
    currentCjkFont,
    mutateActiveDoc,
    showToast,
    handleSave,
    handleSaveAs,
    handleExport,
    handleUndo,
    handleRedo,
    handleToggleFormat,
    triggerShortcutAction,
  ]);

  return (
    <div className="godocxedit-app-shell">
      <TopNavbar
        lang={lang}
        theme={theme}
        sidebarOpen={sidebarOpen}
        inspectorOpen={inspectorOpen}
        autoSave={autoSave}
        canUndo={Boolean(activeTab && activeTab.undoStack.length > 0)}
        canRedo={Boolean(activeTab && activeTab.redoStack.length > 0)}
        currentStyle={currentStyle}
        currentCjkFont={currentCjkFont}
        currentLatinFont={currentLatinFont}
        currentFontSize={currentFontSize}
        isBold={isBold}
        isItalic={isItalic}
        isUnderline={isUnderline}
        isStrike={isStrike}
        isSuperscript={isSuperscript}
        isSubscript={isSubscript}
        currentColor={currentColor}
        currentHighlight={currentHighlight}
        currentAlign={currentAlign}
        currentListType={currentListType}
        isBlockquote={isBlockquote}
        pageSetup={
          activeTab?.doc.pageSetup || {
            paperSize: 'A4',
            orientation: 'portrait',
            marginPreset: 'normal',
            marginsMm: { top: 25.4, bottom: 25.4, left: 25.4, right: 25.4 },
            columns: 1,
            viewMode: 'paged',
            differentFirstPage: false,
            headerText: '',
            footerText: '',
            firstPageHeaderText: '',
            firstPageFooterText: '',
            showPageNumbers: true,
            pageNumberAlign: 'right',
          }
        }
        activeSectionIndex={activeSection.sectionIndex}
        activeSectionOrientation={activeSection.orientation}
        onToggleSidebar={() => setSidebarOpen((p) => !p)}
        onToggleInspector={() => setInspectorOpen((p) => !p)}
        onToggleTheme={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
        onToggleLang={handleToggleLang}
        onToggleAutoSave={() => setAutoSave((p) => !p)}
        onToggleSearch={() => (searchOpen ? setSearchOpen(false) : handleOpenFindOrReplace('find'))}
        onNewDoc={handleNewDoc}
        onOpenFile={handleOpenFile}
        onOpenFolder={handleSelectFolder}
        onOpenQuickStartManual={handleOpenQuickStartManual}
        onSave={handleSave}
        onSaveAs={handleSaveAs}
        onExport={handleExport}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onChangeStyle={handleChangeStyle}
        onChangeCjkFont={handleChangeCjkFont}
        onChangeLatinFont={handleChangeLatinFont}
        onChangeFontSize={handleChangeFontSize}
        onToggleFormat={handleToggleFormat}
        onChangeColor={handleChangeColor}
        onChangeHighlight={handleChangeHighlight}
        onClearFormatting={handleClearFormatting}
        onChangeAlign={handleChangeAlign}
        onChangeListType={handleChangeListType}
        onToggleBlockquote={handleToggleBlockquote}
        onInsertTable={handleInsertTable}
        onInsertCallout={handleInsertCallout}
        onInsertImage={handleInsertImage}
        onInsertDrawingShape={handleInsertDrawingShape}
        onInsertDrawingConnector={handleInsertDrawingConnector}
        onInsertBlankDrawingCanvas={handleInsertBlankDrawingCanvas}
        onInsertFlowchartTemplate={handleInsertFlowchartTemplate}
        onInsertSymbolOrFormula={handleInsertSymbolOrFormula}
        onInsertToc={handleInsertToc}
        onInsertHr={handleInsertHr}
        onInsertPageBreak={() => handleInsertPageBreakAfter()}
        onInsertSectionBreak={() => handleInsertSectionBreakAfter()}
        onToggleActiveSectionOrientation={() =>
          handleSetSectionOrientation(
            activeSection.sectionIndex,
            activeSection.sectionBreakBlockId,
            activeSection.orientation === 'landscape' ? 'portrait' : 'landscape',
            false
          )
        }
        onPickWatermarkImage={handlePickWatermarkImage}
        onOpenWatermarkInspector={handleOpenWatermarkInspector}
        onUpdatePageSetup={handleUpdatePageSetup}
      />

      <div className="workspace-main-body">
        {sidebarOpen && (
          <Sidebar
            lang={lang}
            folderName={folderName}
            folderPath={folderPath}
            tree={folderTree}
            blocks={activeTab?.doc.blocks || []}
            activeFilePath={activeTab?.filePath || ''}
            selectedBlockId={activeTab?.selectedBlockId || null}
            onSelectFolder={handleSelectFolder}
            onRefreshFolder={handleRefreshFolder}
            onOpenFileFromTree={handleOpenFileFromTree}
            onJumpToBlock={(blockId) => {
              if (!activeTab) return;
              setTabs((prev) =>
                prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, selectedBlockId: blockId } : t))
              );
              const el = document.getElementById(`doc-block-${blockId}`);
              el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          />
        )}

        <main className="center-editor-column">
          {/* 38px Horizontally Aligned Multi-Document TabBar */}
          <div
            className="document-tab-bar"
            ref={tabBarRef}
            onWheel={(e) => {
              if (tabBarRef.current) {
                tabBarRef.current.scrollLeft += e.deltaY;
              }
            }}
          >
            {tabs.map((tab) => {
              const isAct = tab.tabId === activeTabId;
              return (
                <div
                  key={tab.tabId}
                  className={`doc-tab-item ${isAct ? 'active' : ''}`}
                  onPointerDown={() => {
                    setActiveTabId(tab.tabId);
                    setDraggingTabId(tab.tabId);
                  }}
                  onPointerEnter={() => {
                    if (draggingTabId && draggingTabId !== tab.tabId) {
                      setTabs((prev) => {
                        const fromIdx = prev.findIndex((t) => t.tabId === draggingTabId);
                        const toIdx = prev.findIndex((t) => t.tabId === tab.tabId);
                        if (fromIdx < 0 || toIdx < 0) return prev;
                        const copy = [...prev];
                        const [moved] = copy.splice(fromIdx, 1);
                        copy.splice(toIdx, 0, moved);
                        return copy;
                      });
                    }
                  }}
                  onPointerUp={() => setDraggingTabId(null)}
                  title={tab.filePath || tab.fileName}
                >
                  <FileText size={13} className="tab-file-icon" />
                  <span className="tab-title-label">{tab.fileName}</span>
                  {tab.isDirty && <span className="tab-dirty-dot" title="Unsaved changes" />}
                  <button
                    type="button"
                    className="tab-close-btn"
                    onClick={(e) => handleCloseTab(tab.tabId, e)}
                    title={lang === 'zh' ? '關閉文件分頁 (Ctrl+W)' : 'Close Tab (Ctrl+W)'}
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              className="tab-new-btn"
              onClick={handleNewDoc}
              title={lang === 'zh' ? '新增空白文件 (Ctrl+N)' : 'New Document (Ctrl+N)'}
            >
              <Plus size={14} />
            </button>
          </div>

          {/* Search & Replace Bar */}
          {searchOpen && (
            <div className="find-replace-bar">
              <div className="find-input-group">
                <Search size={14} />
                <input
                  ref={findInputRef}
                  type="text"
                  aria-label={lang === 'zh' ? '尋找文字' : 'Find in document'}
                  placeholder={lang === 'zh' ? '尋找文字 (Ctrl+F)...' : 'Find in document (Ctrl+F)...'}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      e.preventDefault();
                      handleNavigateMatch(e.shiftKey ? -1 : 1);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setSearchOpen(false);
                    }
                  }}
                />
                {searchQuery.trim().length > 0 && (
                  <span
                    className={`find-match-badge ${
                      searchStats.totalOccurrences === 0 ? 'no-match' : ''
                    }`}
                    title={
                      lang === 'zh'
                        ? `共找到 ${searchStats.totalOccurrences} 處相符（分佈於 ${searchStats.matchedBlockIds.length} 個區塊）`
                        : `${searchStats.totalOccurrences} occurrences across ${searchStats.matchedBlockIds.length} blocks`
                    }
                  >
                    {searchStats.totalOccurrences > 0
                      ? `${Math.min(activeMatchIdx + 1, searchStats.matchedBlockIds.length)}/${
                          searchStats.matchedBlockIds.length
                        } (${searchStats.totalOccurrences})`
                      : lang === 'zh'
                      ? '0 相符'
                      : '0 match'}
                  </span>
                )}
              </div>

              <div className="find-nav-group">
                <button
                  type="button"
                  className="find-nav-btn"
                  disabled={searchStats.matchedBlockIds.length === 0}
                  onClick={() => handleNavigateMatch(-1)}
                  title={lang === 'zh' ? '上一個相符區塊 (Shift+Enter)' : 'Previous Match (Shift+Enter)'}
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="find-nav-btn"
                  disabled={searchStats.matchedBlockIds.length === 0}
                  onClick={() => handleNavigateMatch(1)}
                  title={lang === 'zh' ? '下一個相符區塊 (Enter)' : 'Next Match (Enter)'}
                >
                  <ChevronDown size={14} />
                </button>
              </div>

              <div className="find-input-group">
                <Replace size={14} />
                <input
                  ref={replaceInputRef}
                  type="text"
                  aria-label={lang === 'zh' ? '取代為' : 'Replace with'}
                  placeholder={lang === 'zh' ? '取代為 (Ctrl+H)...' : 'Replace with (Ctrl+H)...'}
                  value={replaceQuery}
                  onChange={(e) => setReplaceQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      e.preventDefault();
                      if (canReplace) {
                        handleReplaceCurrent();
                      }
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setSearchOpen(false);
                    }
                  }}
                />
              </div>

              <button
                type="button"
                className="find-action-btn secondary"
                disabled={!canReplace}
                onClick={handleReplaceCurrent}
                title={
                  lang === 'zh'
                    ? '取代目前所在相符區塊內的目標文字 (Enter)'
                    : 'Replace matches in current active block (Enter)'
                }
              >
                {lang === 'zh' ? '取代' : 'Replace'}
              </button>

              <button
                type="button"
                className="find-action-btn"
                disabled={!canReplace}
                onClick={handleReplaceAll}
                title={
                  lang === 'zh'
                    ? '一次取代整份文件所有相符文字（支援 Ctrl+Z 復原）'
                    : 'Replace all occurrences in document (supports Ctrl+Z Undo)'
                }
              >
                {lang === 'zh' ? '全部取代' : 'Replace All'}
              </button>

              <button
                type="button"
                className="find-close-btn"
                onClick={() => setSearchOpen(false)}
                title={lang === 'zh' ? '關閉尋找與取代列 (Esc)' : 'Close Find & Replace (Esc)'}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Main Document Canvas or Empty Workspace State */}
          {activeTab ? (
            <DocumentCanvasStage
              lang={lang}
              doc={activeTab.doc}
              zoom={zoom}
              showRuler={showRuler}
              selectedBlockId={activeTab.selectedBlockId}
              selectedCell={activeTab.selectedCell}
              selectedDrawingItemIds={selectedDrawingItemIds}
              defaultCjkFont={currentCjkFont}
              defaultLatinFont={currentLatinFont}
              selectionRange={selectionRange}
              focusRequest={focusRequest}
              isDocumentAllSelected={isDocumentAllSelected}
              searchQuery={searchQuery}
              onZoomChange={setZoom}
              onSelectBlock={(blockId, cell = null) => {
                setIsDocumentAllSelected(false);
                if (blockId !== activeTab.selectedBlockId) {
                  setSelectedDrawingItemIds([]);
                }
                setTabs((prev) =>
                  prev.map((t) =>
                    t.tabId === activeTab.tabId
                      ? { ...t, selectedBlockId: blockId, selectedCell: cell }
                      : t
                  )
                );
              }}
              onSelectDrawingItems={setSelectedDrawingItemIds}
              onSelectionChange={setSelectionRange}
              onContextMenuRequest={(e, blockId) => {
                setContextMenu({ x: e.clientX, y: e.clientY, blockId });
              }}
              onUpdateBlock={handleUpdateBlock}
              onSplitParagraph={handleSplitParagraph}
              onMergeWithPrevious={handleMergeWithPrevious}
              onInsertParagraphAfter={handleInsertParagraphAfter}
              onInsertPageBreakAfter={handleInsertPageBreakAfter}
              onInsertSectionBreakAfter={handleInsertSectionBreakAfter}
              onToggleSectionOrientation={(secIdx, secBreakId, nextOrient) =>
                handleSetSectionOrientation(secIdx, secBreakId, nextOrient, false)
              }
              onNavigateAdjacentParagraph={handleNavigateAdjacentParagraph}
              onDeleteBlock={handleDeleteBlock}
              onMoveBlock={handleMoveBlock}
              onDuplicateBlock={handleDuplicateBlock}
              onUpdatePageSetup={handleUpdatePageSetup}
              onUpdateParagraphIndent={handleUpdateParagraphIndent}
              onDropImageFile={handleDropImageFile}
              onTableAddRow={handleTableAddRow}
              onTableDeleteRow={handleTableDeleteRow}
              onTableAddCol={handleTableAddCol}
              onTableDeleteCol={handleTableDeleteCol}
            />
          ) : (
            <div className="empty-workspace-stage">
              <div className="empty-workspace-card">
                <div className="empty-brand-pill">
                  <ShieldCheck size={18} />
                  <span>GoDOCXEDIT · Microsoft Word ∩ Google Docs</span>
                </div>
                <h2>
                  {lang === 'zh'
                    ? '目前已關閉所有文件分頁'
                    : 'All Document Tabs Are Closed'}
                </h2>
                <p>
                  {lang === 'zh'
                    ? '請建立全新 .docx 商務文件，或開啟現有的 .docx / .odt / .rtf / .html / .txt / .md 檔案。'
                    : 'Create a new .docx document or open an existing .docx, .odt, .rtf, .html, .txt, or .md file.'}
                </p>
                <div className="empty-workspace-actions">
                  <button type="button" className="primary-action-btn" onClick={handleNewDoc}>
                    <FilePlus size={15} />
                    <span>{lang === 'zh' ? '新增空白文件 (.docx)' : 'New Document (.docx)'}</span>
                  </button>
                  <button type="button" className="secondary-action-btn" onClick={handleOpenFile}>
                    <FolderOpen size={15} />
                    <span>{lang === 'zh' ? '開啟現有檔案...' : 'Open Existing File...'}</span>
                  </button>
                  <button
                    type="button"
                    className="secondary-action-btn"
                    onClick={handleOpenQuickStartManual}
                  >
                    <BookOpen size={15} />
                    <span>{lang === 'zh' ? '開啟快速入門手冊' : 'Quick Start Manual'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        {inspectorOpen && activeTab && (
          <InspectorPanel
            lang={lang}
            doc={activeTab.doc}
            selectedBlock={selectedBlock}
            selectedCell={activeTab.selectedCell}
            selectedDrawingItemIds={selectedDrawingItemIds}
            activeSection={activeSection}
            wasNormalizedOnImport={activeTab.wasNormalizedOnImport}
            currentCjkFont={currentCjkFont}
            currentLatinFont={currentLatinFont}
            currentFontSize={currentFontSize}
            onUpdatePageSetup={handleUpdatePageSetup}
            onSetSectionOrientation={(orient, applyAll) =>
              handleSetSectionOrientation(
                activeSection.sectionIndex,
                activeSection.sectionBreakBlockId,
                orient,
                applyAll
              )
            }
            onInsertSectionBreak={() => handleInsertSectionBreakAfter()}
            onPickWatermarkImage={handlePickWatermarkImage}
            onUpdateSelectedBlock={handleUpdateSelectedBlock}
            onChangeCjkFont={handleChangeCjkFont}
            onChangeLatinFont={handleChangeLatinFont}
            onChangeFontSize={handleChangeFontSize}
            onApplyFontByScope={handleApplyFontByScope}
            onApplySpacingByScope={handleApplySpacingByScope}
            onClearNotices={() =>
              mutateActiveDoc((doc) => {
                doc.notices = [];
                return doc;
              }, false)
            }
            onNormalizeAllBlocks={handleNormalizeAllBlocks}
          />
        )}
      </div>

      {/* MS Office Two-Tier Floating Context Menu */}
      {contextMenu && activeTab && (
        <ContextMenu
          lang={lang}
          x={contextMenu.x}
          y={contextMenu.y}
          currentFont={currentFont}
          currentFontSize={currentFontSize}
          isBold={isBold}
          isItalic={isItalic}
          isUnderline={isUnderline}
          currentAlign={currentAlign}
          onClose={() => setContextMenu(null)}
          onChangeFont={handleChangeFont}
          onChangeFontSize={handleChangeFontSize}
          onToggleFormat={handleToggleFormat}
          onChangeAlign={handleChangeAlign}
          onChangeColor={handleChangeColor}
          onChangeHighlight={handleChangeHighlight}
          onInsertParagraphBelow={() => handleInsertParagraphAfter(contextMenu.blockId)}
          onInsertTable={() => handleInsertTable(3, 3)}
          onInsertCallout={(v) => handleInsertCallout(v)}
          onInsertPageBreak={() => handleInsertPageBreakAfter(contextMenu.blockId)}
          onInsertSectionBreak={() => handleInsertSectionBreakAfter(contextMenu.blockId)}
          onDuplicateBlock={() => handleDuplicateBlock(contextMenu.blockId)}
          onMoveBlock={(dir) => handleMoveBlock(contextMenu.blockId, dir)}
          onDeleteBlock={() => handleDeleteBlock(contextMenu.blockId)}
        />
      )}

      {/* Bottom Status Bar */}
      {activeTab && (
        <StatusBar
          lang={lang}
          doc={activeTab.doc}
          zoom={zoom}
          showRuler={showRuler}
          isDirty={activeTab.isDirty}
          wasNormalizedOnImport={activeTab.wasNormalizedOnImport}
          statusMessage={statusMessage}
          onZoomChange={setZoom}
          onToggleRuler={handleToggleRuler}
          onOpenCompatInspector={() => setInspectorOpen(true)}
        />
      )}
    </div>
  );
};

export default App;
