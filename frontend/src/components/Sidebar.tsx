import React, { useState } from 'react';
import {
  Folder,
  FolderOpen,
  FileText,
  ListTree,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Hash,
} from 'lucide-react';
import { DocBlock, FolderNode, Lang } from '../types';
import { extractOutline } from '../utils/docAst';

interface SidebarProps {
  lang: Lang;
  folderName: string;
  folderPath: string;
  tree: FolderNode[];
  blocks: DocBlock[];
  activeFilePath: string;
  selectedBlockId: string | null;
  onSelectFolder: () => void;
  onRefreshFolder: () => void;
  onOpenFileFromTree: (filePath: string) => void;
  onJumpToBlock: (blockId: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  lang,
  folderName,
  folderPath,
  tree,
  blocks,
  activeFilePath,
  selectedBlockId,
  onSelectFolder,
  onRefreshFolder,
  onOpenFileFromTree,
  onJumpToBlock,
}) => {
  const [activeTab, setActiveTab] = useState<'outline' | 'files'>('outline');
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const outlineItems = React.useMemo(() => extractOutline(blocks), [blocks]);

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const renderTreeNodes = (nodes: FolderNode[], depth = 0): React.ReactNode => {
    if (!nodes || nodes.length === 0) {
      return (
        <div className="sidebar-empty-hint">
          {lang === 'zh'
            ? '此目錄下尚無支援的文件檔 (.docx/.odt/.rtf/.html/.txt/.md)'
            : 'No supported documents in this folder'}
        </div>
      );
    }

    return nodes.map((node) => {
      if (node.isDir) {
        const isOpen = !!expandedDirs[node.path];
        return (
          <div key={node.path} className="tree-dir-group">
            <button
              type="button"
              className="tree-node-btn dir-node"
              aria-expanded={isOpen}
              style={{ paddingLeft: `${10 + depth * 14}px` }}
              onClick={() => toggleDir(node.path)}
            >
              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <Folder size={14} className="tree-folder-icon" />
              <span className="tree-node-name">{node.name}</span>
            </button>
            {isOpen && node.children && (
              <div className="tree-dir-children">{renderTreeNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const isActive =
        activeFilePath &&
        node.path.replace(/\\/g, '/').toLowerCase() === activeFilePath.replace(/\\/g, '/').toLowerCase();

      return (
        <button
          key={node.path}
          type="button"
          className={`tree-node-btn file-node ${isActive ? 'active' : ''}`}
          style={{ paddingLeft: `${18 + depth * 14}px` }}
          onClick={() => onOpenFileFromTree(node.path)}
          title={node.path}
        >
          <FileText size={14} className="tree-file-icon" />
          <span className="tree-node-name">{node.name}</span>
          {node.ext && <span className="tree-ext-badge">{node.ext}</span>}
        </button>
      );
    });
  };

  return (
    <aside className="left-sidebar">
      {/* 38px Header aligned horizontally with right Document TabBar */}
      <div
        className="sidebar-header-tabs"
        role="tablist"
        aria-label={lang === 'zh' ? '側邊欄切換' : 'Sidebar Views'}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'outline'}
          className={`sidebar-tab-btn ${activeTab === 'outline' ? 'active' : ''}`}
          onClick={() => setActiveTab('outline')}
        >
          <ListTree size={14} />
          <span>{lang === 'zh' ? '文件大綱' : 'Outline'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'files'}
          className={`sidebar-tab-btn ${activeTab === 'files' ? 'active' : ''}`}
          onClick={() => setActiveTab('files')}
        >
          <Folder size={14} />
          <span>{lang === 'zh' ? '檔案樹' : 'Files'}</span>
        </button>
      </div>

      {activeTab === 'outline' ? (
        <div className="sidebar-body">
          <div className="sidebar-Subheader">
            <span className="sidebar-folder-title">
              {lang === 'zh' ? 'H1 ~ H4 章節導覽' : 'Document Headings (H1-H4)'}
            </span>
            <span className="outline-count-badge">{outlineItems.length}</span>
          </div>
          <div className="outline-list">
            {outlineItems.length === 0 ? (
              <div className="sidebar-empty-hint">
                {lang === 'zh'
                  ? '將段落設為「標題 1 ~ 標題 4」後，此處將自動生成互動式章節大綱。'
                  : 'Apply Heading 1 - Heading 4 styles to paragraphs to populate the document outline.'}
              </div>
            ) : (
              outlineItems.map((item) => (
                <button
                  key={item.blockId}
                  type="button"
                  className={`outline-item-btn level-${item.level} ${
                    selectedBlockId === item.blockId ? 'active' : ''
                  }`}
                  style={{ paddingLeft: `${10 + (item.level - 1) * 14}px` }}
                  onClick={() => onJumpToBlock(item.blockId)}
                >
                  <Hash size={12} className="outline-hash-icon" />
                  <span className="outline-lvl-tag">H{item.level}</span>
                  <span className="outline-item-text">{item.text}</span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="sidebar-body">
          <div className="sidebar-Subheader">
            <span className="sidebar-folder-title" title={folderPath}>
              {folderName || (lang === 'zh' ? '工作區目錄' : 'Workspace')}
            </span>
            <div className="sidebar-subheader-actions">
              <button
                type="button"
                className="mini-icon-btn"
                onClick={onSelectFolder}
                title={lang === 'zh' ? '切換資料夾' : 'Change Folder'}
                aria-label={lang === 'zh' ? '切換資料夾' : 'Change Folder'}
              >
                <FolderOpen size={13} />
              </button>
              <button
                type="button"
                className="mini-icon-btn"
                onClick={onRefreshFolder}
                title={lang === 'zh' ? '重新整理檔案樹' : 'Refresh Folder Tree'}
                aria-label={lang === 'zh' ? '重新整理檔案樹' : 'Refresh Folder Tree'}
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>
          <div className="file-tree-list">{renderTreeNodes(tree)}</div>
        </div>
      )}
    </aside>
  );
};
