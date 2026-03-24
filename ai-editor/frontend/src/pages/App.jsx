import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Editor }            from '../components/Editor';
import { ChatPage }          from '../components/ChatPage';
import { FileExplorer }      from '../components/FileExplorer';
import { TabBar }            from '../components/TabBar';
import { BrowserView }       from '../components/BrowserView';
import { NewTabPage }        from '../components/NewTabPage';
import { PdfViewer }         from '../components/PdfViewer';
import { SpreadsheetViewer } from '../components/SpreadsheetViewer';
import { ImageViewer }       from '../components/ImageViewer';
import { TextEditor }        from '../components/TextEditor';
import { documentAPI, fileAPI, searchAPI, workspaceAPI, textfileAPI } from '../api/client';
import { buildContextBlock, tiptapToText } from '../utils/fileContext';
import { useTauriAPI }  from '../hooks/useTauriAPI';
import './App.css';
const API_BASE = 'http://localhost:5000/api';
// ——— helpers ——————————————————————————————————————————————
const uid = () => Date.now().toString() + Math.random().toString(36).slice(2, 6);
function makeTab(type, extra = {}) {
  const base = { id: uid(), type };
  switch (type) {
    case 'new-tab':  return { ...base, title: 'Новая вкладка', ...extra };
    case 'document': return { ...base, title: (extra.path || '').split('/').pop() || 'документ', ...extra };
    case 'browser':  return { ...base, title: (() => { try { return new URL(extra.url).hostname; } catch { return extra.url || 'Браузер'; } })(), ...extra };
    case 'chat':     return { ...base, title: 'AI Поиск', messages: [], loading: false, attachments: [], ...extra };
    default:         return { ...base, ...extra };
  }
}
const CHAT_MODELS = [
  { id: 'xiaomi/mimo-v2-flash', label: 'mimo-v2-flash' },
  { id: 'deepseek/deepseek-v3.2', label: 'deepseek-v3.2' },
  { id: 'minimax/minimax-m2.7', label: 'minimax-m2.7' },
  { id: 'z-ai/glm-5', label: 'glm-5' },
];
// ——— Начальная вкладка (создаётся один раз при загрузке модуля) ———
const _initialTab = makeTab('new-tab');
// ——— App ——————————————————————————————————————————————————
function App() {
  const { flaskError, loading: flaskLoading } = useTauriAPI();
  // Tabs — основной стейт
  const [openTabs, setOpenTabs]       = useState([_initialTab]);
  const [activeTabId, setActiveTabId] = useState(_initialTab.id);
  // Документ
  const [content, setContent]       = useState({});
  const [saveStatus, setSaveStatus] = useState('');
  // Файловое дерево
  const [fileTree, setFileTree] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  // Глобальные настройки чата
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [streamingEnabled, setStreamingEnabled] = useState(false);
  const [temperature, setTemperature]           = useState(1.0);
  const [systemPrompt, setSystemPrompt]         = useState('');
  const [chatModel, setChatModel]               = useState(() => localStorage.getItem('chatModel') || CHAT_MODELS[0].id);
  // Тема оформления
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);
  const toggleTheme = useCallback(() => setTheme(t => t === 'dark' ? 'light' : 'dark'), []);
  const saveTimerRef   = useRef(null);
  const currentDocRef  = useRef(null);
  const contentRef     = useRef({});
  const importInputRef = useRef(null);
  const streamAbortRef = useRef(null);
  const currentIsWorkspaceRef = useRef(false);  // is current doc a workspace file?
  const currentEditableRef    = useRef(true);   // is current doc editable?
  // Рефы для актуального состояния внутри async-колбэков (избегаем stale closure)
  const openTabsRef    = useRef(openTabs);
  const activeTabIdRef = useRef(activeTabId);
  // Счётчик загрузок документов: если при получении ответа счётчик уже сменился — ответ устарел
  const docLoadSeqRef  = useRef(0);
  const activeTab  = openTabs.find(t => t.id === activeTabId) ?? openTabs[0] ?? null;
  const currentDoc = activeTab?.type === 'document' ? activeTab.path : null;
  useEffect(() => { currentDocRef.current = currentDoc; }, [currentDoc]);
  useEffect(() => {
    currentIsWorkspaceRef.current = activeTab?.type === 'document' && !!activeTab.isWorkspace;
    currentEditableRef.current    = activeTab?.type === 'document' ? (activeTab.editable !== false) : false;
  }, [activeTab]);
  useEffect(() => { contentRef.current = content; }, [content]);
  useEffect(() => { openTabsRef.current = openTabs; }, [openTabs]);
  useEffect(() => { activeTabIdRef.current = activeTabId; }, [activeTabId]);
  useEffect(() => { loadFileTree(); loadWorkspaces(); }, []);
  useEffect(() => { localStorage.setItem('chatModel', chatModel); }, [chatModel]);
  // Ctrl+T → новая вкладка
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 't') { e.preventDefault(); openNewTab(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'w') { e.preventDefault(); if (activeTabId) closeTab(activeTabId); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeTabId]);
  // ——— File tree ———
  const flattenTree = (nodes) => {
    const set = new Set();
    const walk = (list) => list.forEach(n => {
      if (n.type === 'file') set.add(n.path);
      else if (n.children) walk(n.children);
    });
    walk(nodes);
    return set;
  };
  const flattenFiles = (nodes) => {
    const out = [];
    const walk = (list) => list.forEach(n => {
      if (n.type === 'file') out.push({ path: n.path, name: n.name || n.path.split('/').pop() });
      else if (n.children) walk(n.children);
    });
    walk(nodes);
    return out;
  };
  const loadFileTree = async () => {
    try {
      const response = await fileAPI.getTree();
      const tree = response.data;
      setFileTree(tree);
      const allPaths = flattenTree(tree);
      setOpenTabs(prev => {
        const next = prev.map(t =>
          t.type === 'document' && !t.isWorkspace && !allPaths.has(t.path)
            ? { ...t, type: 'new-tab', title: 'Новая вкладка', path: undefined }
            : t
        );
        return next;
      });
    } catch (e) {
      console.error('Ошибка загрузки дерева:', e);
    }
  };
  const loadWorkspaces = async () => {
    try {
      const r = await workspaceAPI.list();
      setWorkspaces(r.data);
    } catch (e) {
      console.error('Ошибка загрузки рабочих пространств:', e);
    }
  };
  const addWorkspace = async (path) => {
    try {
      const r = await workspaceAPI.add(path);
      setWorkspaces(prev => [...prev, r.data]);
    } catch (e) {
      console.error('Ошибка добавления папки:', e);
      setSaveStatus('Ошибка: ' + (e.response?.data?.error || e.message));
    }
  };
  const removeWorkspace = async (id) => {
    await workspaceAPI.remove(id);
    setWorkspaces(prev => prev.filter(ws => ws.id !== id));
  };
  // ——— Autosave ———
  const scheduleAutosave = useCallback((docName, docContent) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSaveStatus('Сохранение...');
    const isWs = currentIsWorkspaceRef.current;
    saveTimerRef.current = setTimeout(async () => {
      try {
        if (isWs) await workspaceAPI.saveFile(docName, docContent);
        else       await documentAPI.updateDocument(docName, docContent);
        setSaveStatus('Сохранено');
        setTimeout(() => setSaveStatus(''), 3000);
      } catch {
        setSaveStatus('Ошибка сохранения');
      }
    }, 2000);
  }, []);
  const handleContentChange = useCallback((newContent) => {
    setContent(newContent);
    if (currentDocRef.current && currentEditableRef.current) {
      scheduleAutosave(currentDocRef.current, newContent);
    }
  }, [scheduleAutosave]);
  const forceSave = useCallback(async () => {
    if (!currentDocRef.current || !saveTimerRef.current) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    const isWs = currentIsWorkspaceRef.current;
    try {
      if (isWs) await workspaceAPI.saveFile(currentDocRef.current, contentRef.current);
      else       await documentAPI.updateDocument(currentDocRef.current, contentRef.current);
      setSaveStatus('Сохранено');
      setTimeout(() => setSaveStatus(''), 2000);
    } catch { /* ignore */ }
  }, []);
  // ——— Вспомогатель — обновить конкретную вкладку ———
  const patchTab = useCallback((tabId, patches) => {
    setOpenTabs(prev => prev.map(t => t.id === tabId ? { ...t, ...patches } : t));
  }, []);
  // ——— Открыть документ ———
  const openDocument = useCallback(async (docPath) => {
    // Берём актуальное состояние из рефов (не из замыкания)
    const tabs          = openTabsRef.current;
    const curActiveId   = activeTabIdRef.current;
    const curActiveTab  = tabs.find(t => t.id === curActiveId) ?? tabs[0] ?? null;
    // Получаем уникальный номер этого запроса; все предыдущие станут «устаревшими»
    const seq = ++docLoadSeqRef.current;
    // Уже открыт в одной из вкладок?
    const existing = tabs.find(t => t.type === 'document' && !t.isWorkspace && t.path === docPath);
    if (existing) {
      if (existing.id !== curActiveId) {
        await forceSave();
        const r = await documentAPI.getDocument(docPath);
        if (seq !== docLoadSeqRef.current) return;
        setContent(r.data.content || {});
        setActiveTabId(existing.id);  // после setContent — в одном рендере
        setSaveStatus('');
      }
      return;
    }
    await forceSave();
    try {
      const r = await documentAPI.getDocument(docPath);
      if (seq !== docLoadSeqRef.current) return; // устаревший ответ
      const title = docPath.split('/').pop();
      if (curActiveTab?.type === 'new-tab') {
        patchTab(curActiveId, { type: 'document', title, path: docPath, isWorkspace: false, editable: true });
      } else {
        const newTab = makeTab('document', { path: docPath });
        newTab.title = title;
        setOpenTabs(prev => [...prev, newTab]);
        setActiveTabId(newTab.id);
      }
      setContent(r.data.content || {});
      setSaveStatus('');
    } catch (e) {
      console.error('Ошибка открытия документа:', e);
    }
  }, [forceSave, patchTab]); // больше не зависит от openTabs/activeTabId/activeTab
  // ——— Открыть браузер в новой вкладке ———
  const openBrowserTab = useCallback((url, title) => {
    if (!url) return;
    const tabs        = openTabsRef.current;
    const curActiveId = activeTabIdRef.current;
    const curActiveTab = tabs.find(t => t.id === curActiveId) ?? null;
    let label = title;
    if (!label) { try { label = new URL(url).hostname; } catch { label = url; } }
    if (curActiveTab?.type === 'new-tab') {
      patchTab(curActiveId, { type: 'browser', title: label, url });
    } else {
      const newTab = makeTab('browser', { url, title: label });
      setOpenTabs(prev => [...prev, newTab]);
      setActiveTabId(newTab.id);
    }
  }, [patchTab]);
  // ——— Открыть файл из рабочего пространства ———
  const openWorkspaceFile = useCallback(async (absPath, viewMode) => {
    const tabs         = openTabsRef.current;
    const curActiveId  = activeTabIdRef.current;
    const curActiveTab = tabs.find(t => t.id === curActiveId) ?? tabs[0] ?? null;
    const title        = absPath.split(/[/\\]/).pop();
    const isViewer     = viewMode === 'pdf' || viewMode === 'spreadsheet' || viewMode === 'image' || viewMode === 'text';
    // Уже открыт?
    const existing = tabs.find(t => t.path === absPath &&
      (t.type === 'workspace-viewer' || (t.type === 'document' && t.isWorkspace)));
    if (existing) {
      if (existing.id !== curActiveId) {
        await forceSave();
        if (existing.type === 'document') {
          const seq = ++docLoadSeqRef.current;
          const r = await workspaceAPI.getFile(absPath);
          if (seq !== docLoadSeqRef.current) return;
          setContent(r.data.content || {});
          setActiveTabId(existing.id);
        } else {
          setActiveTabId(existing.id);
        }
        setSaveStatus('');
      }
      return;
    }
    await forceSave();
    if (isViewer) {
      // PDF и таблицы — вьюер, без загрузки TipTap
      if (curActiveTab?.type === 'new-tab') {
        patchTab(curActiveId, { type: 'workspace-viewer', title, path: absPath, viewMode });
      } else {
        const newTab = makeTab('workspace-viewer', { path: absPath, viewMode });
        newTab.title   = title;
        newTab.viewMode = viewMode;
        setOpenTabs(prev => [...prev, newTab]);
        setActiveTabId(newTab.id);
      }
      setContent({});
      setSaveStatus('');
    } else {
      // .docx / .txt / .md — редактор TipTap
      try {
        const seq = ++docLoadSeqRef.current;
        const r   = await workspaceAPI.getFile(absPath);
        if (seq !== docLoadSeqRef.current) return;
        const editable = r.data.editable !== false;
        if (curActiveTab?.type === 'new-tab') {
          patchTab(curActiveId, { type: 'document', title, path: absPath, isWorkspace: true, editable });
        } else {
          const newTab = makeTab('document', { path: absPath });
          newTab.title       = title;
          newTab.isWorkspace = true;
          newTab.editable    = editable;
          setOpenTabs(prev => [...prev, newTab]);
          setActiveTabId(newTab.id);
        }
        setContent(r.data.content || {});
        setSaveStatus(editable ? '' : 'Только просмотр');
        if (!editable) setTimeout(() => setSaveStatus(''), 4000);
      } catch (e) {
        console.error('Ошибка открытия файла:', e);
        setSaveStatus('Ошибка открытия');
      }
    }
  }, [forceSave, patchTab]);
  // ——— Перенавигировать текущую вкладку ———
  const navigateCurrentTab = useCallback(async (type) => {
    const curActiveId  = activeTabIdRef.current;
    const curActiveTab = openTabsRef.current.find(t => t.id === curActiveId) ?? null;
    if (!curActiveId) return;
    await forceSave();
    if (type === 'chat') {
      if (curActiveTab?.type === 'chat') return;
      patchTab(curActiveId, { type: 'chat', title: 'AI Поиск', messages: [], loading: false, attachments: [], path: undefined, url: undefined });
      setContent({});
      setSaveStatus('');
    } else if (type === 'new-tab') {
      if (curActiveTab?.type === 'new-tab') return;
      patchTab(curActiveId, { type: 'new-tab', title: 'Новая вкладка', path: undefined, url: undefined, messages: undefined, loading: undefined, attachments: undefined });
      setContent({});
      setSaveStatus('');
    }
  }, [forceSave, patchTab]);
  // ——— Новая вкладка ———
  const openNewTab = useCallback(() => {
    const newTab = makeTab('new-tab');
    setOpenTabs(prev => [...prev, newTab]);
    setActiveTabId(newTab.id);
    setContent({});
    setSaveStatus('');
  }, []);
  // ——— Активировать вкладку ———
  const activateTab = useCallback(async (tabId) => {
    if (tabId === activeTabIdRef.current) return;
    const tab = openTabsRef.current.find(t => t.id === tabId);
    if (!tab) return;
    const seq = ++docLoadSeqRef.current;
    await forceSave();
    if (tab.type === 'document') {
      try {
        const r = tab.isWorkspace
          ? await workspaceAPI.getFile(tab.path)
          : await documentAPI.getDocument(tab.path);
        if (seq !== docLoadSeqRef.current) return;
        setContent(r.data.content || {});
        setActiveTabId(tabId);
        setSaveStatus('');
      } catch (e) { console.error('Ошибка переключения вкладки:', e); }
    } else {
      setContent({});
      setActiveTabId(tabId);
      setSaveStatus('');
    }
  }, [forceSave]);
  // ——— Закрыть вкладку ———
  const closeTab = useCallback(async (tabId) => {
    const tabs = openTabsRef.current;
    const curActiveId = activeTabIdRef.current;
    const idx = tabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;
    // Отменяем активный стрим если закрывается chat-вкладка
    const closingTab = tabs[idx];
    if (closingTab?.type === 'chat' && streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    if (tabId === curActiveId) await forceSave();
    // Минимум 1 вкладка — превращаем в new-tab вместо удаления
    if (tabs.length === 1) {
      patchTab(tabId, { type: 'new-tab', title: 'Новая вкладка', path: undefined, url: undefined, messages: undefined, loading: undefined });
      setContent({});
      setSaveStatus('');
      return;
    }
    const next = tabs.filter(t => t.id !== tabId);
    setOpenTabs(next);
    if (tabId === curActiveId) {
      const newIdx = Math.max(0, Math.min(idx - 1, next.length - 1));
      const newTab = next[newIdx < next.length ? newIdx : next.length - 1];
      const seq = ++docLoadSeqRef.current;
      if (newTab.type === 'document') {
        try {
          const r = newTab.isWorkspace
            ? await workspaceAPI.getFile(newTab.path)
            : await documentAPI.getDocument(newTab.path);
          if (seq !== docLoadSeqRef.current) return;
          setContent(r.data.content || {});
          setActiveTabId(newTab.id);
          setSaveStatus('');
        } catch (e) { console.error(e); }
      } else {
        setContent({});
        setActiveTabId(newTab.id);
        setSaveStatus('');
      }
    }
  }, [forceSave, patchTab]);
  // ——— Export / Import ———
  const openInWord = async () => {
    const tab = openTabsRef.current.find(t => t.id === activeTabIdRef.current);
    if (!tab || tab.type !== 'document') return;
    try {
      if (tab.isWorkspace) {
        if (tab.editable) await workspaceAPI.saveFile(tab.path, contentRef.current);
        await workspaceAPI.openInSystem(tab.path);
      } else {
        await documentAPI.updateDocument(tab.path, contentRef.current);
        await fetch(`${API_BASE}/documents/${encodeURIComponent(tab.path)}/open`, { method: 'POST' });
      }
      setSaveStatus('Открыто в приложении');
      setTimeout(() => setSaveStatus(''), 3000);
    } catch (e) {
      console.error('Ошибка открытия файла:', e);
      setSaveStatus('Ошибка');
    }
  };
  const handleImportClick = () => importInputRef.current?.click();
  const handleImportFile = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      setSaveStatus('Импорт...');
      const response = await documentAPI.importFile(file);
      const { raw, viewMode, path: rawPath, content: imported, filename } = response.data;
      // ── Нативный файл (PDF, Excel, изображение) — открываем во вьюере ──
      if (raw && rawPath) {
        const title = file.name;
        await loadFileTree();
        if (activeTab?.type === 'new-tab') {
          patchTab(activeTabId, { type: 'workspace-viewer', title, path: rawPath, viewMode });
        } else {
          const newTab = makeTab('workspace-viewer', { path: rawPath, viewMode });
          newTab.title = title;
          setOpenTabs(prev => [...prev, newTab]);
          setActiveTabId(newTab.id);
        }
        setContent({});
        setSaveStatus('Открыто');
        setTimeout(() => setSaveStatus(''), 3000);
        return;
      }
      // ── Текстовый / офисный файл — сохраняем как документ TipTap ──
      const docName = filename || file.name.replace(/\.[^.]+$/, '');
      const created = await documentAPI.createDocument(docName, imported);
      const docPath = created.data?.path || docName;
      await loadFileTree();
      const title = docPath.split('/').pop();
      if (activeTab?.type === 'new-tab') {
        patchTab(activeTabId, { type: 'document', title, path: docPath, isWorkspace: false, editable: true });
      } else {
        const newTab = makeTab('document', { path: docPath });
        newTab.title = title;
        setOpenTabs(prev => [...prev, newTab]);
        setActiveTabId(newTab.id);
      }
      setContent(imported);
      setSaveStatus('Импортировано');
      setTimeout(() => setSaveStatus(''), 3000);
    } catch (e) {
      console.error('Ошибка импорта:', e);
      setSaveStatus('Ошибка импорта');
    }
  };
  const addChatAttachments = useCallback((items) => {
    if (!items || items.length === 0) return;
    setOpenTabs(prev => prev.map(tb => {
      if (tb.id !== activeTabId || tb.type !== 'chat') return tb;
      const existing = tb.attachments || [];
      const merged = [...existing];
      for (const it of items) {
        const key = `${it.name}:${it.size || 0}:${it.text?.length || 0}`;
        if (existing.some(e => `${e.name}:${e.size || 0}:${e.text?.length || 0}` === key)) continue;
        merged.push(it);
      }
      return { ...tb, attachments: merged };
    }));
  }, [activeTabId]);
  const addChatAttachmentRefs = useCallback(async (refs) => {
    if (!refs || refs.length === 0) return;
    const items = [];
    for (const ref of refs) {
      if (!ref) continue;
      if (ref.kind === 'project') {
        try {
          const r = await documentAPI.getDocument(ref.path);
          const text = tiptapToText(r.data.content || {});
          items.push({ name: ref.name || ref.path, text, size: text.length, truncated: false });
        } catch {
          items.push({ name: ref.name || ref.path, text: '[Не удалось прочитать документ]', size: 0, truncated: true, error: 'read_failed' });
        }
      } else if (ref.kind === 'workspace') {
        try {
          const r = await textfileAPI.getText(ref.path);
          const raw = typeof r.data === 'string' ? r.data : '';
          items.push({ name: ref.name || ref.path, text: raw, size: raw.length, truncated: false });
        } catch {
          items.push({ name: ref.name || ref.path, text: '[Не удалось прочитать файл]', size: 0, truncated: true, error: 'read_failed' });
        }
      }
    }
    if (items.length) addChatAttachments(items);
  }, [addChatAttachments]);
  const removeChatAttachment = useCallback((idx) => {
    setOpenTabs(prev => prev.map(tb => {
      if (tb.id !== activeTabId || tb.type !== 'chat') return tb;
      const next = (tb.attachments || []).filter((_, i) => i !== idx);
      return { ...tb, attachments: next };
    }));
  }, [activeTabId]);
  // ——— Чат — отправить сообщение (обновляет текущую chat-вкладку) ———
  const sendChatMessage = useCallback(async (text) => {
    const tab = openTabs.find(t => t.id === activeTabId);
    if (!tab || tab.type !== 'chat' || !text.trim() || tab.loading) return;
    const contextBlock = buildContextBlock(tab.attachments || []);
    const queryText = contextBlock ? `${text}\n\n${contextBlock}` : text;
    const history = [
      ...(tab.summary ? [{ role: 'system', content: `Краткое резюме диалога: ${tab.summary}` }] : []),
      ...(tab.messages || [])
        .filter(m => (m.role === 'user' || m.role === 'ai') && (m.text || '').trim())
        .slice(-4)
        .map(m => ({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.text }))
    ];
    const userMsg = { role: 'user', text };
    const newTitle = tab.messages.length === 0
      ? (text.length > 30 ? text.slice(0, 30) + '…' : text)
      : tab.title;
    const currentTabId = activeTabId;
    patchTab(currentTabId, {
      messages: [...tab.messages, userMsg],
      title:    newTitle,
      loading:  true,
    });
    if (streamingEnabled) {
      // Отменяем предыдущий поток, если есть
      if (streamAbortRef.current) streamAbortRef.current.abort();
      const controller = new AbortController();
      streamAbortRef.current = controller;
      const placeholder = { role: 'ai', text: '', sources: [], streaming: true };
      patchTab(currentTabId, {
        messages: [...tab.messages, userMsg, placeholder],
        loading:  true,
      });
      let aiText = '';
      let sources = [];
      const updateStream = (t, s) => {
        setOpenTabs(prev => prev.map(tb => {
          if (tb.id !== currentTabId) return tb;
          const last = tb.messages.length - 1;
          return {
            ...tb,
            messages: tb.messages.map((m, i) => i === last ? { ...m, text: t, sources: s } : m),
          };
        }));
      };
      try {
        const resp = await fetch(`${API_BASE}/search`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: queryText, web_search: webSearchEnabled, stream: true,
            temperature, system_prompt: systemPrompt,
            model: chatModel,
            history,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const reader  = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let done   = false;
        while (!done) {
          const { done: rd, value } = await reader.read();
          if (rd) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop();
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const raw = line.slice(6).trim();
            if (raw === '[DONE]') { done = true; break; }
            try {
              const evt = JSON.parse(raw);
              if (evt.type === 'sources') sources = evt.sources;
              else if (evt.type === 'delta') aiText += evt.text;
              else if (evt.type === 'error') aiText = `Ошибка: ${evt.text}`;
              updateStream(aiText, sources);
            } catch { /* skip */ }
          }
        }
      } catch (err) {
        if (err.name === 'AbortError') return;  // пользователь переключил вкладку
        updateStream(`Ошибка: ${err.message}`, []);
      } finally {
        setOpenTabs(prev => prev.map(tb => {
          if (tb.id !== currentTabId) return tb;
          const last = tb.messages.length - 1;
          return {
            ...tb,
            loading: false,
            messages: tb.messages.map((m, i) => i === last ? { ...m, streaming: false } : m),
          };
        }));
        const finalTab = openTabsRef.current.find(t => t.id === currentTabId);
        if (finalTab) summarizeChat(currentTabId, finalTab.messages, finalTab.summary);
      }
    } else {
      try {
        const res = await searchAPI(queryText, webSearchEnabled, temperature, systemPrompt, chatModel, history);
        const { answer, sources } = res.data;
        setOpenTabs(prev => prev.map(tb => tb.id !== currentTabId ? tb : {
          ...tb,
          loading: false,
          messages: [...tb.messages, { role: 'ai', text: answer, sources }],
        }));
        summarizeChat(currentTabId, [...tab.messages, userMsg, { role: 'ai', text: answer }], tab.summary);
      } catch (err) {
        const errText = err.response?.data?.error || err.message || 'Неизвестная ошибка';
        setOpenTabs(prev => prev.map(tb => tb.id !== currentTabId ? tb : {
          ...tb,
          loading: false,
          messages: [...tb.messages, { role: 'ai', text: `Ошибка: ${errText}`, sources: [] }],
        }));
      }
    }
  }, [openTabs, activeTabId, webSearchEnabled, streamingEnabled, temperature, systemPrompt, chatModel, patchTab]);
  const summarizeChat = useCallback(async (tabId, messages, prevSummary) => {
    if (!tabId) return;
    const cleaned = (messages || []).filter(m => (m.role === 'user' || m.role === 'ai') && (m.text || '').trim());
    if (cleaned.length < 6) return;
    const tail = cleaned.slice(-10).map(m => `${m.role === 'user' ? 'Пользователь' : 'Ассистент'}: ${m.text}`);
    const summaryPrompt = [
      'Сделай краткое резюме диалога в 3-6 пунктах. Без воды. На русском.',
      prevSummary ? `Текущее резюме: ${prevSummary}` : '',
      'Диалог:',
      ...tail,
      'Ответь только резюме.'
    ].filter(Boolean).join('\n');
    try {
      patchTab(tabId, { summaryUpdating: true });
      const res = await searchAPI(summaryPrompt, false, 0.2, 'Ты кратко суммируешь диалоги.', chatModel, []);
      const summary = (res?.data?.answer || '').trim();
      if (summary) patchTab(tabId, { summary });
    } catch { /* ignore */ }
    finally { patchTab(tabId, { summaryUpdating: false }); }
  }, [patchTab, chatModel]);
  const clearChat = useCallback(() => {
    patchTab(activeTabId, { messages: [], title: 'AI Поиск', loading: false, attachments: [] });
  }, [activeTabId, patchTab]);
  // ——— Производные ———
  const statusClass = saveStatus === 'Сохранено' || saveStatus === 'Импортировано'
    ? 'status-ok'
    : saveStatus.includes('Ошибка') ? 'status-error' : 'status-loading';
  const isChatTab = activeTab?.type === 'chat';
  const chatModelLabel = (CHAT_MODELS.find(m => m.id === chatModel) || {}).label || chatModel;
  // ——— Loading / Error ———
  if (flaskLoading) {
    return (
      <div className="app-loading">
        <div className="app-loading-inner">
          <div className="app-loading-spinner" />
          <div className="app-loading-text">Запуск сервера...</div>
        </div>
      </div>
    );
  }
  if (flaskError) {
    return (
      <div className="app-loading">
        <div className="app-loading-inner">
          <div className="app-loading-error">{flaskError}</div>
          <p style={{ color: '#888', fontSize: '13px', marginTop: '8px' }}>
            Проверьте что Python установлен и попробуйте перезапустить приложение
          </p>
        </div>
      </div>
    );
  }
  // ——— Render ———
  return (
    <div className="app">
      {/* ——— Левая панель ——— */}
      <div className="sidebar">
        <div className="sidebar-header">
          <h2>{isChatTab ? 'AI Поиск' : 'Редактор'}</h2>
        </div>
        {isChatTab ? (
          /* ——— Чат-режим ——— */
          <div className="chat-sidebar">
            <button className="new-chat-btn" onClick={() => {
              const newTab = makeTab('chat');
              setOpenTabs(prev => [...prev, newTab]);
              setActiveTabId(newTab.id);
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              Новый чат
            </button>
            <div className="chat-file-explorer">
              <FileExplorer
                tree={fileTree}
                currentFile={currentDoc}
                onOpen={(path) => addChatAttachmentRefs([{ kind: 'project', path }])}
                onRefresh={loadFileTree}
                workspaces={workspaces}
                onOpenWorkspaceFile={(absPath, viewMode) => addChatAttachmentRefs([{ kind: 'workspace', path: absPath, viewMode }])}
                onOpenNativeFile={(absPath, viewMode) => addChatAttachmentRefs([{ kind: 'workspace', path: absPath, viewMode }])}
                onAddWorkspace={addWorkspace}
                onRemoveWorkspace={removeWorkspace}
                onRefreshWorkspaces={loadWorkspaces}
              />
            </div>
            <div className="chat-settings">
              <div className="search-toggle-row">
                <div className="search-toggle-label">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                  </svg>
                  Поиск в интернете
                </div>
                <button className={`toggle-switch ${webSearchEnabled ? 'on' : ''}`} onClick={() => setWebSearchEnabled(v => !v)}>
                  <span className="toggle-knob" />
                </button>
              </div>
              <div className="search-toggle-row">
                <div className="search-toggle-label">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                  </svg>
                  Стриминг
                </div>
                <button className={`toggle-switch ${streamingEnabled ? 'on' : ''}`} onClick={() => setStreamingEnabled(v => !v)}>
                  <span className="toggle-knob" />
                </button>
              </div>
              <div className="chat-model-row">
                <div className="search-toggle-label">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="4" y1="6" x2="20" y2="6"/>
                    <line x1="4" y1="12" x2="20" y2="12"/>
                    <line x1="4" y1="18" x2="20" y2="18"/>
                    <circle cx="9" cy="6" r="2"/>
                    <circle cx="15" cy="12" r="2"/>
                    <circle cx="7" cy="18" r="2"/>
                  </svg>
                  Модель
                </div>
                <select className="chat-model-select" value={chatModel} onChange={e => setChatModel(e.target.value)}>
                  {CHAT_MODELS.map(m => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div className="temp-row">
                <div className="search-toggle-label">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>
                  </svg>
                  Температура
                </div>
                <span className="temp-value">{temperature.toFixed(1)}</span>
              </div>
              <input type="range" className="temp-slider" min="0" max="2" step="0.1"
                value={temperature} onChange={e => setTemperature(parseFloat(e.target.value))} />
              <div className="temp-labels"><span>точно</span><span>творчески</span></div>
              <div className="sysprompt-section">
                <div className="search-toggle-label sysprompt-label">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                  Системный промпт
                </div>
                <textarea className="sysprompt-textarea"
                  placeholder="Например: Ты краткий ассистент. Отвечай только по делу."
                  value={systemPrompt} onChange={e => setSystemPrompt(e.target.value)} rows={3} />
              </div>
              {activeTab?.messages?.length > 0 && (
                <button className="action-btn action-btn--danger" onClick={clearChat} style={{ marginTop: 8 }}>
                  Очистить чат
                </button>
              )}
            </div>
          </div>
        ) : (
          /* ——— Редактор-режим ——— */
          <>
            <FileExplorer
              tree={fileTree}
              currentFile={currentDoc}
              onOpen={openDocument}
              onRefresh={loadFileTree}
              workspaces={workspaces}
              onOpenWorkspaceFile={openWorkspaceFile}
              onOpenNativeFile={openWorkspaceFile}
              onAddWorkspace={addWorkspace}
              onRemoveWorkspace={removeWorkspace}
              onRefreshWorkspaces={loadWorkspaces}
            />
            {currentDoc && (
              <>
                <div className="sidebar-divider" />
                <div className="sidebar-section sidebar-section--actions">
                  <button onClick={openInWord} className="action-btn">Открыть в Word</button>
                </div>
              </>
            )}
            <div className="sidebar-divider" />
            <div className="sidebar-section sidebar-section--actions">
              <button onClick={handleImportClick} className="action-btn action-btn--import">Импорт файла</button>
              <input ref={importInputRef} type="file"
                accept=".docx,.xlsx,.xls,.csv,.pdf,.txt,.md,.html,.htm,.pptx,.rtf,.jpg,.jpeg,.png,.gif,.webp,.bmp"
                style={{ display: 'none' }} onChange={handleImportFile} />
            </div>
            {saveStatus && (
              <div className={`action-status ${statusClass}`}>{saveStatus}</div>
            )}
          </>
        )}
      </div>
      {/* ——— Основной контент ——— */}
      <div className="main-content">
        <TabBar
          tabs={openTabs}
          activeTabId={activeTab?.id ?? null}
          onActivate={activateTab}
          onClose={closeTab}
          onNewTab={openNewTab}
        />
        {activeTab?.type === 'chat' ? (
          <ChatPage
            key={activeTab.id}
            messages={activeTab.messages ?? []}
            onSendMessage={sendChatMessage}
            loading={activeTab.loading ?? false}
            searchEnabled={webSearchEnabled}
            streaming={streamingEnabled}
            onOpenBrowser={openBrowserTab}
            attachments={activeTab.attachments ?? []}
            onAddAttachments={addChatAttachments}
            onRemoveAttachment={removeChatAttachment}
            onAddAttachmentRefs={addChatAttachmentRefs}
            modelLabel={chatModelLabel}
          />
        ) : activeTab?.type === 'browser' ? (
          <BrowserView key={activeTab.id} url={activeTab.url} title={activeTab.title} />
        ) : activeTab?.type === 'workspace-viewer' ? (
          activeTab.viewMode === 'pdf'
            ? <PdfViewer key={activeTab.id} path={activeTab.path} />
            : activeTab.viewMode === 'image'
              ? <ImageViewer key={activeTab.id} path={activeTab.path} />
              : activeTab.viewMode === 'text'
                ? <TextEditor key={activeTab.id} path={activeTab.path} />
                : <SpreadsheetViewer key={activeTab.id} path={activeTab.path} />
        ) : activeTab?.type === 'document' ? (
          <Editor
            content={content}
            onChange={handleContentChange}
            documentTitle={currentDoc}
            saveStatus={saveStatus}
            projectFiles={flattenFiles(fileTree)}
            chatModel={chatModel}
          />
        ) : (
          /* new-tab или нет вкладок */
          <NewTabPage
            onProjectCreate={loadFileTree}
            projects={fileTree.filter(n => n.type === 'folder')}
          />
        )}
      </div>
      {/* ——— Правая мини-панель ——— */}
      <div className="right-mini-panel">
        <button
          className={`mini-panel-btn mini-panel-btn--editor ${activeTab?.type === 'new-tab' || activeTab?.type === 'document' ? 'active' : ''}`}
          title="Редактор (текущая вкладка)"
          onClick={() => navigateCurrentTab('new-tab')}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </button>
        <button
          className={`mini-panel-btn mini-panel-btn--chat ${activeTab?.type === 'chat' ? 'active' : ''}`}
          title="AI Поиск (текущая вкладка)"
          onClick={() => navigateCurrentTab('chat')}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </button>
      </div>
      {/* ——— Плавающая кнопка смены темы ——— */}
      <button
        className="float-theme-btn"
        title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
        onClick={toggleTheme}
      >
        {theme === 'dark' ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="5"/>
            <line x1="12" y1="1" x2="12" y2="3"/>
            <line x1="12" y1="21" x2="12" y2="23"/>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
            <line x1="1" y1="12" x2="3" y2="12"/>
            <line x1="21" y1="12" x2="23" y2="12"/>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
          </svg>
        )}
      </button>
    </div>
  );
}
export default App;
