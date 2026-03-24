import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { documentAPI, fileAPI } from '../api/client';
import './FileExplorer.css';

// ─── SVG иконки ──────────────────────────────────────────────────────────────

const ChevronRight = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <path d="M6 4l4 4-4 4V4z"/>
  </svg>
);

const ChevronDown = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    <path d="M4 6l4 4 4-4H4z"/>
  </svg>
);

const FolderIcon = ({ open }) => open ? (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.293a1 1 0 0 1 .707.293l.707.707H13A1.5 1.5 0 0 1 14.5 4v1H1.5V3z" fill="#c4a35a"/>
    <path d="M1.5 5.5h13A.5.5 0 0 1 15 6v7A1.5 1.5 0 0 1 13.5 14.5h-11A1.5 1.5 0 0 1 1 13V6a.5.5 0 0 1 .5-.5z" fill="#dcb67a"/>
  </svg>
) : (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.293a1 1 0 0 1 .707.293l.707.707H13A1.5 1.5 0 0 1 14.5 4v9A1.5 1.5 0 0 1 13 14.5H3A1.5 1.5 0 0 1 1.5 13V3z" fill="#c4a35a"/>
  </svg>
);

const FileIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M4 1.5A1.5 1.5 0 0 1 5.5 0h5.086a1 1 0 0 1 .707.293l2.914 2.914a1 1 0 0 1 .293.707V14.5A1.5 1.5 0 0 1 13 16H5.5A1.5 1.5 0 0 1 4 14.5v-13z" fill="#519aba" opacity="0.9"/>
    <path d="M10.5 0v3a1 1 0 0 0 1 1h3L10.5 0z" fill="#8fc4d8" opacity="0.7"/>
  </svg>
);

const _EXT_COLORS = {
  '.pdf':  ['#e06c75', '#f0a0a7'],
  '.xlsx': ['#4caf6e', '#7dd49a'],
  '.xls':  ['#4caf6e', '#7dd49a'],
  '.csv':  ['#56b06a', '#89d4a0'],
  '.jpg':  ['#c678dd', '#da9fe8'],
  '.jpeg': ['#c678dd', '#da9fe8'],
  '.png':  ['#c678dd', '#da9fe8'],
  '.gif':  ['#c678dd', '#da9fe8'],
  '.webp': ['#c678dd', '#da9fe8'],
  '.bmp':  ['#c678dd', '#da9fe8'],
  '.docx': ['#519aba', '#8fc4d8'],
  '.txt':  ['#d4a574', '#e8c5a0'],
  '.md':   ['#f5a623', '#f7c069'],
  '.json': ['#a6d9ff', '#c5e3ff'],
  '.html': ['#dd4b39', '#f0816d'],
  '.htm':  ['#dd4b39', '#f0816d'],
  '.css':  ['#2196f3', '#64b5f6'],
  '.js':   ['#f7df1e', '#fce181'],
  '.py':   ['#366994', '#649fd9'],
};

const FileIconTyped = ({ ext }) => {
  const [fill, corner] = _EXT_COLORS[ext] ?? ['#519aba', '#8fc4d8'];
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M4 1.5A1.5 1.5 0 0 1 5.5 0h5.086a1 1 0 0 1 .707.293l2.914 2.914a1 1 0 0 1 .293.707V14.5A1.5 1.5 0 0 1 13 16H5.5A1.5 1.5 0 0 1 4 14.5v-13z" fill={fill} opacity="0.9"/>
      <path d="M10.5 0v3a1 1 0 0 0 1 1h3L10.5 0z" fill={corner} opacity="0.7"/>
    </svg>
  );
};

const NewFileIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
    <polyline points="14 2 14 8 20 8"/>
    <line x1="12" y1="18" x2="12" y2="12"/>
    <line x1="9" y1="15" x2="15" y2="15"/>
  </svg>
);

const NewFolderIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
    <line x1="12" y1="11" x2="12" y2="17"/>
    <line x1="9" y1="14" x2="15" y2="14"/>
  </svg>
);

const RenameIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
  </svg>
);

const TrashIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"/>
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
    <path d="M10 11v6M14 11v6"/>
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
  </svg>
);

const RefreshIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="23 4 23 10 17 10"/>
    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
  </svg>
);

const AddFolderIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
    <line x1="12" y1="11" x2="12" y2="17"/>
    <line x1="9" y1="14" x2="15" y2="14"/>
  </svg>
);

const CloseIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <line x1="18" y1="6" x2="6" y2="18"/>
    <line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

// ─── Контекстное меню ──────────────────────────────────────────────────────────

function ContextMenu({ x, y, onClose, actions }) {
  const ref = useRef();

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const menuRef = useCallback((node) => {
    if (node) {
      ref.current = node;
      const rect = node.getBoundingClientRect();
      if (rect.right > window.innerWidth) {
        node.style.left = `${x - rect.width}px`;
      }
      if (rect.bottom > window.innerHeight) {
        node.style.top = `${y - rect.height}px`;
      }
    }
  }, [x, y]);

  return ReactDOM.createPortal(
    <div ref={menuRef} className="fe-ctx" style={{ left: x, top: y }}>
      {actions.map((a, i) =>
        a === 'sep'
          ? <div key={`sep-${i}`} className="fe-ctx-sep" />
          : (
            <button
              key={a.label}
              className={`fe-ctx-item${a.danger ? ' fe-ctx-item--danger' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); a.onClick(); onClose(); }}
            >
              {a.label}
            </button>
          )
      )}
    </div>,
    document.body
  );
}

// ─── Основной компонент ────────────────────────────────────────────────────────

export function FileExplorer({ tree, currentFile, onOpen, onRefresh,
                               workspaces, onOpenWorkspaceFile, onOpenNativeFile,
                               onAddWorkspace, onRemoveWorkspace, onRefreshWorkspaces }) {
  const [expanded, setExpanded]           = useState(new Set());
  const [wsExpanded, setWsExpanded]       = useState(new Set()); // workspace folder paths
  const [wsCollapsed, setWsCollapsed]     = useState(new Set()); // collapsed workspace IDs
  const [contextMenu, setContextMenu]     = useState(null);
  const [dragging, setDragging]           = useState(null);
  const [dragOver, setDragOver]           = useState(null);
  const [renaming, setRenaming]           = useState(null);
  const [renameValue, setRenameValue]     = useState('');
  const [creating, setCreating]           = useState(null);
  const [createValue, setCreateValue]     = useState('');
  const [createFileType, setCreateFileType] = useState('.txt');
  const [fileTypeOpen, setFileTypeOpen]     = useState(false);
  const [fileTypePos, setFileTypePos]       = useState({ x: 0, y: 0 });
  const [addingFolder, setAddingFolder]   = useState(false);
  const [folderInput, setFolderInput]     = useState('');
  const [fsError, setFsError]             = useState('');
  const folderInputRef                    = useRef(null);
  const fileTypeRef                       = useRef(null);

  const FILE_TYPES = {
    '.txt': 'Текстовый файл',
    '.docx': 'Word документ',
    '.xlsx': 'Excel таблица',
    '.md': 'Markdown',
    '.json': 'JSON',
    '.html': 'HTML',
    '.css': 'CSS',
    '.js': 'JavaScript',
    '.py': 'Python',
    '.csv': 'CSV',
  };

  const toggleFolder = useCallback((path) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  // Закрыть dropdown при клике вне
  useEffect(() => {
    const handler = (e) => {
      if (fileTypeRef.current && !fileTypeRef.current.contains(e.target)) {
        setFileTypeOpen(false);
      }
    };
    if (fileTypeOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [fileTypeOpen]);

  const toggleWsFolder = useCallback((realPath) => {
    setWsExpanded(prev => {
      const next = new Set(prev);
      if (next.has(realPath)) next.delete(realPath);
      else next.add(realPath);
      return next;
    });
  }, []);

  const toggleWsCollapse = useCallback((wsId) => {
    setWsCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(wsId)) next.delete(wsId);
      else next.add(wsId);
      return next;
    });
  }, []);

  const showContextMenu = useCallback((e, node) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, node });
  }, []);

  const startRename = useCallback((node) => {
    setRenaming(node.path);
    setRenameValue(node.name);
  }, []);

  const commitRename = useCallback(async (path, originalName) => {
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === originalName) {
      setRenaming(null);
      return;
    }
    try {
      const res = await fileAPI.renameItem(path, trimmed);
      setRenaming(null);
      if (currentFile === path && res.data?.new_path) {
        onOpen(res.data.new_path);
      }
      onRefresh();
    } catch (e) {
      console.error('Rename error:', e);
      setFsError('Ошибка переименования');
      setTimeout(() => setFsError(''), 3000);
      setRenaming(null);
    }
  }, [renameValue, currentFile, onOpen, onRefresh]);

  const deleteNode = useCallback(async (node) => {
    const msg = node.type === 'folder'
      ? `Удалить папку «${node.name}» и всё её содержимое?`
      : `Удалить файл «${node.name}»?`;
    if (!window.confirm(msg)) return;
    try {
      if (node.type === 'folder') await fileAPI.deleteFolder(node.path);
      else await documentAPI.deleteDocument(node.path);
      onRefresh();
    } catch (e) {
      console.error('Delete error:', e);
      setFsError('Ошибка удаления');
      setTimeout(() => setFsError(''), 3000);
    }
  }, [onRefresh]);

  const startCreate = useCallback((parentPath, type) => {
    // Запретить создание файлов в корне — только папки (проекты)
    if (parentPath === '' && type === 'file') {
      setFsError('Файлы можно создавать только внутри проектов (папок). Создайте новый проект первым.');
      setTimeout(() => setFsError(''), 4000);
      return;
    }
    setCreating({ parentPath, type });
    setCreateValue('');
    setCreateFileType('.txt');
    if (parentPath) {
      setExpanded(prev => new Set([...prev, parentPath]));
    }
  }, []);

  const commitCreate = useCallback(async () => {
    const trimmed = createValue.trim();
    if (!trimmed) { setCreating(null); return; }
    try {
      if (creating.type === 'folder') {
        const path = creating.parentPath
          ? `${creating.parentPath}/${trimmed}`
          : trimmed;
        await fileAPI.createFolder(path);
      } else {
        // Для файлов: использовать выбранный тип
        const filename = `${trimmed}${createFileType}`;
        await fileAPI.createDocument(filename, '', creating.parentPath || '');
      }
      setCreating(null);
      onRefresh();
    } catch (e) {
      console.error('Create error:', e);
      setCreating(null);
    }
  }, [createValue, createFileType, creating, onRefresh]);

  const handleDrop = useCallback(async (targetPath) => {
    if (!dragging) return;
    if (dragging.path === targetPath) { setDragging(null); setDragOver(null); return; }
    if (targetPath.startsWith(dragging.path + '/')) {
      setDragging(null); setDragOver(null); return;
    }
    try {
      await fileAPI.moveItem(dragging.path, targetPath);
      setDragging(null);
      setDragOver(null);
      onRefresh();
    } catch (e) {
      console.error('Move error:', e);
      setDragging(null);
      setDragOver(null);
    }
  }, [dragging, onRefresh]);

  const handleDropRoot = useCallback(async (e) => {
    e.preventDefault();
    if (!dragging) return;
    try {
      await fileAPI.moveItem(dragging.path, '');
      setDragging(null);
      setDragOver(null);
      onRefresh();
    } catch (e) {
      console.error('Move to root error:', e);
      setDragging(null);
      setDragOver(null);
    }
  }, [dragging, onRefresh]);

  // Открыть папку через Tauri dialog или prompt
  const handleOpenFolder = useCallback(async () => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const path = await open({ directory: true, multiple: false });
      if (path) onAddWorkspace(path);
    } catch {
      setAddingFolder(true);
      setFolderInput('');
      setTimeout(() => folderInputRef.current?.focus(), 50);
    }
  }, [onAddWorkspace]);

  const commitAddFolder = useCallback(async () => {
    const trimmed = folderInput.trim();
    setAddingFolder(false);
    setFolderInput('');
    if (trimmed) onAddWorkspace(trimmed);
  }, [folderInput, onAddWorkspace]);

  // Строка создания нового элемента
  const renderCreateRow = (depth) => (
    <div className="fe-row fe-row--creating" style={{ paddingLeft: 8 + depth * 16 }}>
      <span className="fe-chevron" />
      <span className="fe-icon">
        {creating.type === 'folder' ? <FolderIcon open={false} /> : <FileIcon />}
      </span>
      <input
        className="fe-rename-input"
        autoFocus
        value={createValue}
        onChange={(e) => setCreateValue(e.target.value)}
        onBlur={() => setTimeout(commitCreate, 100)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitCreate();
          if (e.key === 'Escape') setCreating(null);
        }}
        placeholder={creating.type === 'folder' ? 'Имя папки' : 'Имя файла'}
      />
      {creating.type === 'file' && (
        <button
          ref={fileTypeRef}
          className="fe-file-type-btn"
          onMouseDown={(e) => {
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            setFileTypePos({ x: rect.left, y: rect.bottom + 2 });
            setFileTypeOpen((v) => !v);
          }}
        >
          <span>{FILE_TYPES[createFileType]} ({createFileType})</span>
          <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor">
            <path d="M2 4l4 4 4-4H2z"/>
          </svg>
        </button>
      )}
    </div>
  );

  // Рекурсивный рендер узла AIEditor-дерева
  const renderNode = (node, depth) => {
    const isExpanded = expanded.has(node.path);
    const isActive   = currentFile === node.path;
    const isDragOver = dragOver === node.path;
    const isRenaming = renaming === node.path;

    return (
      <div key={node.path}>
        <div
          className={[
            'fe-row',
            isActive   ? 'fe-row--active'  : '',
            isDragOver ? 'fe-row--dragover' : '',
          ].filter(Boolean).join(' ')}
          style={{ paddingLeft: 8 + depth * 16 }}
          onClick={() => {
            if (isRenaming) return;
            if (node.type === 'folder') toggleFolder(node.path);
            else if (node.viewMode && onOpenNativeFile) onOpenNativeFile(node.absPath, node.viewMode);
            else onOpen(node.path);
          }}
          onContextMenu={(e) => showContextMenu(e, node)}
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            setDragging(node);
            if (node.type === 'file') {
              try {
                const payload = { kind: 'project', path: node.path, name: node.name, ext: node.ext || '' };
                const data = JSON.stringify(payload);
                e.dataTransfer.setData('application/x-aieditor-file', data);
                e.dataTransfer.setData('text/plain', data);
                e.dataTransfer.effectAllowed = 'copy';
              } catch { /* ignore */ }
            }
          }}
          onDragEnd={() => { setDragging(null); setDragOver(null); }}
          onDragOver={node.type === 'folder' ? (e) => {
            e.preventDefault(); e.stopPropagation(); setDragOver(node.path);
          } : undefined}
          onDragLeave={node.type === 'folder' ? (e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(null);
          } : undefined}
          onDrop={node.type === 'folder' ? (e) => {
            e.preventDefault(); e.stopPropagation(); handleDrop(node.path);
          } : undefined}
        >
          <span className="fe-chevron">
            {node.type === 'folder' ? (isExpanded ? <ChevronDown /> : <ChevronRight />) : null}
          </span>
          <span className="fe-icon">
            {node.type === 'folder' ? <FolderIcon open={isExpanded} /> : <FileIconTyped ext={node.ext || '.docx'} />}
          </span>

          {isRenaming ? (
            <input
              className="fe-rename-input"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={() => commitRename(node.path, node.name)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(node.path, node.name);
                if (e.key === 'Escape') setRenaming(null);
              }}
            />
          ) : (
            <span className="fe-name">{node.name}</span>
          )}

          <div className="fe-actions">
            {node.type === 'folder' && (
              <>
                <button className="fe-action-btn" title="Новый файл"
                  onClick={(e) => { e.stopPropagation(); startCreate(node.path, 'file'); }}>
                  <NewFileIcon />
                </button>
                <button className="fe-action-btn" title="Новая папка"
                  onClick={(e) => { e.stopPropagation(); startCreate(node.path, 'folder'); }}>
                  <NewFolderIcon />
                </button>
              </>
            )}
            <button className="fe-action-btn" title="Переименовать"
              onClick={(e) => { e.stopPropagation(); startRename(node); }}>
              <RenameIcon />
            </button>
            <button className="fe-action-btn fe-action-btn--del" title="Удалить"
              onClick={(e) => { e.stopPropagation(); deleteNode(node); }}>
              <TrashIcon />
            </button>
          </div>
        </div>

        {node.type === 'folder' && isExpanded && (
          <>
            {node.children?.map((child) => renderNode(child, depth + 1))}
            {creating?.parentPath === node.path && renderCreateRow(depth + 1)}
          </>
        )}
      </div>
    );
  };

  // Рекурсивный рендер узла рабочего пространства
  const renderWsNode = (node, depth) => {
    if (node.type === 'folder') {
      const isOpen = wsExpanded.has(node.realPath);
      return (
        <div key={node.realPath}>
          <div className="fe-row" style={{ paddingLeft: 8 + depth * 16 }}
            onClick={() => toggleWsFolder(node.realPath)}>
            <span className="fe-chevron">{isOpen ? <ChevronDown /> : <ChevronRight />}</span>
            <span className="fe-icon"><FolderIcon open={isOpen} /></span>
            <span className="fe-name">{node.name}</span>
          </div>
          {isOpen && node.children?.map(child => renderWsNode(child, depth + 1))}
        </div>
      );
    }
    // Файл рабочего пространства
    const isActive = currentFile === node.realPath;
    return (
      <div key={node.realPath}
        className={`fe-row${isActive ? ' fe-row--active' : ''}${!node.editable ? ' fe-row--readonly' : ''}`}
        style={{ paddingLeft: 8 + depth * 16 }}
        onClick={() => onOpenWorkspaceFile(node.realPath, node.viewMode)}
        title={node.editable ? node.realPath : `Только просмотр: ${node.realPath}`}
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          try {
            const payload = { kind: 'workspace', path: node.realPath, name: node.name + (node.ext || ''), viewMode: node.viewMode };
            const data = JSON.stringify(payload);
            e.dataTransfer.setData('application/x-aieditor-file', data);
            e.dataTransfer.setData('text/plain', data);
            e.dataTransfer.effectAllowed = 'copy';
          } catch { /* ignore */ }
        }}
      >
        <span className="fe-chevron" />
        <span className="fe-icon"><FileIconTyped ext={node.ext} /></span>
        <span className="fe-name">{node.name}{node.ext}</span>
        {!node.editable && <span className="fe-badge">ro</span>}
      </div>
    );
  };

  // Пункты контекстного меню
  const contextActions = contextMenu
    ? contextMenu.node.type === 'folder'
      ? [
          { label: 'Новый файл', onClick: () => startCreate(contextMenu.node.path, 'file') },
          { label: 'Новая папка', onClick: () => startCreate(contextMenu.node.path, 'folder') },
          'sep',
          { label: 'Переименовать', onClick: () => startRename(contextMenu.node) },
          { label: 'Удалить', onClick: () => deleteNode(contextMenu.node), danger: true },
        ]
      : [
          { label: 'Открыть', onClick: () => {
              const n = contextMenu.node;
              if (n.viewMode && onOpenNativeFile) onOpenNativeFile(n.absPath, n.viewMode);
              else onOpen(n.path);
            }
          },
          'sep',
          { label: 'Переименовать', onClick: () => startRename(contextMenu.node) },
          { label: 'Удалить', onClick: () => deleteNode(contextMenu.node), danger: true },
        ]
    : [];

  return (
    <div className="fe-root">
      {/* ── ПРОВОДНИК ── */}
      <div className="fe-header">
        <span className="fe-header-title">ПРОВОДНИК</span>
        <div className="fe-header-actions">
          <button className="fe-hdr-btn" title="Новая папка" onClick={() => startCreate('', 'folder')}>
            <NewFolderIcon />
          </button>
          <button className="fe-hdr-btn" title="Обновить" onClick={onRefresh}>
            <RefreshIcon />
          </button>
        </div>
      </div>

      <div className="fe-tree" onDragOver={(e) => e.preventDefault()} onDrop={handleDropRoot}>
        {fsError && <div className="fe-error">{fsError}</div>}
        {tree.map((node) => renderNode(node, 0))}
        {creating?.parentPath === '' && renderCreateRow(0)}
        {tree.length === 0 && !creating && (
          <div className="fe-empty">Нет файлов.<br />Нажмите <b>+</b> чтобы создать.</div>
        )}
      </div>

      {/* Ввод пути (fallback если Tauri dialog недоступен) */}
      {addingFolder && (
        <div className="fe-folder-input-row">
          <input
            ref={folderInputRef}
            className="fe-rename-input fe-folder-input"
            placeholder="Путь к папке..."
            value={folderInput}
            onChange={(e) => setFolderInput(e.target.value)}
            onBlur={commitAddFolder}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitAddFolder();
              if (e.key === 'Escape') { setAddingFolder(false); setFolderInput(''); }
            }}
          />
        </div>
      )}

      <div className="fe-tree">
      </div>

      {/* Контекстное меню */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          actions={contextActions}
        />
      )}

      {/* Портальное меню выбора типа файла */}
      {fileTypeOpen && ReactDOM.createPortal(
        <>
          <div className="fe-file-type-overlay" onMouseDown={() => setFileTypeOpen(false)} />
          <div
            className="fe-file-type-menu"
            style={{ left: fileTypePos.x, top: fileTypePos.y }}
          >
            {Object.entries(FILE_TYPES).map(([ext, label]) => (
              <button
                key={ext}
                className={`fe-file-type-item${createFileType === ext ? ' fe-file-type-item--active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setCreateFileType(ext);
                  setFileTypeOpen(false);
                }}
              >
                <span className="fe-fti-label">{label}</span>
                <span className="fe-fti-ext">{ext}</span>
              </button>
            ))}
          </div>
        </>,
        document.body
      )}
    </div>
  );
}
