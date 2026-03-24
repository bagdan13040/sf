import React, { useEffect, useRef, useCallback, useState, useMemo } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit       from '@tiptap/starter-kit';
import Underline        from '@tiptap/extension-underline';
import Placeholder      from '@tiptap/extension-placeholder';
import { TextAlign }    from '@tiptap/extension-text-align';
import { TextStyle }  from '@tiptap/extension-text-style';
import FontFamily     from '@tiptap/extension-font-family';
import Color          from '@tiptap/extension-color';
import { Extension }  from '@tiptap/core';
import { Highlight }    from '@tiptap/extension-highlight';
import { Table }        from '@tiptap/extension-table';
import TableRow         from '@tiptap/extension-table-row';
import TableHeader      from '@tiptap/extension-table-header';
import TableCell        from '@tiptap/extension-table-cell';
import Image            from '@tiptap/extension-image';
import { Link }         from '@tiptap/extension-link';
import { Subscript }    from '@tiptap/extension-subscript';
import { Superscript }  from '@tiptap/extension-superscript';
import TaskList         from '@tiptap/extension-task-list';
import TaskItem         from '@tiptap/extension-task-item';
import { useAutocomplete } from '../hooks/useAutocomplete';
import { searchAPI, documentAPI, textfileAPI } from '../api/client';
import { filesToAttachments, buildContextBlock, tiptapToText } from '../utils/fileContext';
import { MarkdownLite } from '../utils/markdownLite';
import './Editor.css';
// Кастомное расширение FontSize (не входит в бесплатный тариф TipTap)
const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() { return { types: ['textStyle'] }; },
  addGlobalAttributes() {
    return [{ types: this.options.types, attributes: {
      fontSize: {
        default: null,
        parseHTML: el => el.style.fontSize || null,
        renderHTML: attrs => attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {},
      },
    }}];
  },
  addCommands() {
    return {
      setFontSize:   fs => ({ chain }) => chain().setMark('textStyle', { fontSize: fs }).run(),
      unsetFontSize: () => ({ chain }) => chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});
// ——— Вспомогательные компоненты тулбара —————————————————————————————————
const FONT_FAMILIES = [
  { label: 'По умолчанию', value: '' },
  { label: 'Arial',        value: 'Arial, sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", serif' },
  { label: 'Courier New', value: '"Courier New", monospace' },
  { label: 'Georgia',     value: 'Georgia, serif' },
  { label: 'Verdana',     value: 'Verdana, sans-serif' },
];
const FONT_SIZES = ['8px','9px','10px','11px','12px','14px','16px','18px','20px',
                    '22px','24px','28px','32px','36px','48px','72px'];
const TEXT_COLORS = [
  '#000000','#434343','#666666','#999999','#b7b7b7','#ffffff',
  '#ff1a1a','#ff6600','#ffcc00','#33cc33','#3399ff','#9933ff',
  '#ff66b2','#00cccc','#cc6600','#006600','#003399','#330066',
];
const HIGHLIGHT_COLORS = [
  '#ffff00','#00ff00','#00ffff','#ff00ff','#ff6600',
  '#ffcccc','#ccffcc','#cce5ff','#ffe5cc','#e5ccff',
];
function Sep() { return <div className="tb-sep" />; }
function TbBtn({ onClick, active, disabled, title, className, children }) {
  return (
    <button
      className={`tb-btn${active ? ' tb-btn--active' : ''}${disabled ? ' tb-btn--disabled' : ''}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
    </button>
  );
}
function ColorPicker({ color, onChange, title, label }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  return (
    <div ref={ref} className="color-picker-wrap">
      <button className="tb-btn tb-btn--color" title={title} onClick={() => setOpen(o => !o)}>
        <span className="color-btn-label">{label}</span>
        <span className="color-btn-bar" style={{ background: color || '#000000' }} />
      </button>
      {open && (
        <div className="color-dropdown">
          {(label === 'A' ? TEXT_COLORS : HIGHLIGHT_COLORS).map(c => (
            <div key={c} className="color-swatch" style={{ background: c }}
              onClick={() => { onChange(c); setOpen(false); }} />
          ))}
          <label className="color-custom">
            <input type="color" value={color || '#000000'}
              onChange={e => { onChange(e.target.value); }} />
            ···
          </label>
        </div>
      )}
    </div>
  );
}
function TablePicker({ onInsert }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover]   = useState({ r: -1, c: -1 });
  const ref = useRef(null);
  const ROWS = 8; const COLS = 8;
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  return (
    <div ref={ref} className="table-picker-wrap">
      <TbBtn onClick={() => setOpen(o => !o)} title="Вставить таблицу">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="18" height="18" rx="1"/>
          <line x1="3"  y1="9"  x2="21" y2="9"/>
          <line x1="3"  y1="15" x2="21" y2="15"/>
          <line x1="9"  y1="3"  x2="9"  y2="21"/>
          <line x1="15" y1="3"  x2="15" y2="21"/>
        </svg>
      </TbBtn>
      {open && (
        <div className="table-picker-grid">
          {Array.from({ length: ROWS }).map((_, r) => (
            <div key={r} className="table-picker-row">
              {Array.from({ length: COLS }).map((_, c) => (
                <div key={c}
                  className={`table-picker-cell${r <= hover.r && c <= hover.c ? ' active' : ''}`}
                  onMouseEnter={() => setHover({ r, c })}
                  onClick={() => { onInsert(hover.r + 1, hover.c + 1); setOpen(false); setHover({ r: -1, c: -1 }); }}
                />
              ))}
            </div>
          ))}
          <div className="table-picker-label">
            {hover.r >= 0 ? `${hover.r + 1} × ${hover.c + 1}` : 'Выберите размер'}
          </div>
        </div>
      )}
    </div>
  );
}
// ——— Главный компонент ——————————————————————————————————————————————————
const PAGE_HEIGHT    = 1056;
const PAGE_GAP       = 24;
const PAGE_PADDING_Y = 96;
export function Editor({ content, onChange, documentTitle, saveStatus, projectFiles = [], chatModel = "" }) {
  const editorWrapperRef = useRef(null);
  const [pageCount, setPageCount] = useState(1);
  const [textColor, setTextColor] = useState('#000000');
  const [hlColor,   setHlColor]   = useState('#ffff00');
  const [fontSize,  setFontSize]  = useState('');     // '' = default
  const [fontFamily, setFontFamily] = useState('');   // '' = default
  const [ghostPos, setGhostPos]   = useState(null);   // { top, left } for ghost text
  const [aiOpen, setAiOpen]       = useState(false);
  const [aiMessages, setAiMessages] = useState([]);
  const [aiInput, setAiInput]     = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiFiles, setAiFiles]     = useState([]);
  const [aiSummary, setAiSummary] = useState('');
  const [aiSummaryUpdating, setAiSummaryUpdating] = useState(false);
  const [aiDragOver, setAiDragOver] = useState(false);
  const [aiFileMenuOpen, setAiFileMenuOpen] = useState(false);
  const [aiFileFilter, setAiFileFilter] = useState('');
  const aiEndRef = useRef(null);
  const aiFileInputRef = useRef(null);
  const aiFileMenuRef = useRef(null);
  // ── Автодополнение ────────────────────────────────────────────
  const editorRef = useRef(null);
  const getContext = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return null;
    const { doc, selection } = ed.state;
    const pos = selection.from;
    const textBefore = doc.textBetween(0, pos, '\n');
    const textAfter = doc.textBetween(pos, doc.content.size, '\n');
    return { textBefore, textAfter };
  }, []);
  const { suggestion, trigger, accept, dismiss } = useAutocomplete({
    getContext,
    language: '',
    fileType: 'auto',
  });
  const suggestionRef = useRef(null);
  suggestionRef.current = suggestion;
  const acceptRef = useRef(null);
  acceptRef.current = accept;
  const dismissRef = useRef(null);
  dismissRef.current = dismiss;
  const triggerRef = useRef(null);
  triggerRef.current = trigger;
  // TipTap extension for Tab/Escape autocomplete shortcuts
  const AutocompleteKeys = useRef(
    Extension.create({
      name: 'autocompleteKeys',
      addKeyboardShortcuts() {
        return {
          Tab: () => {
            if (suggestionRef.current) {
              const completionText = acceptRef.current();
              this.editor.commands.insertContent(completionText);
              return true;
            }
            return false;
          },
          Escape: () => {
            if (suggestionRef.current) {
              dismissRef.current();
              return true;
            }
            return false;
          },
        };
      },
    })
  ).current;
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ history: { depth: 100 } }),
      Underline,
      Placeholder.configure({ placeholder: 'Начните вводить текст...' }),
      TextStyle,
      FontSize,
      FontFamily,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Subscript,
      Superscript,
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Image.configure({ inline: false }),
      Link.configure({ openOnClick: false }),
      AutocompleteKeys,
    ],
    content,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getJSON());
      dismiss();
      requestAnimationFrame(() => trigger());
    },
  });
  // Keep editorRef in sync
  useEffect(() => { editorRef.current = editor; }, [editor]);
  // Update ghost text position when suggestion changes
  useEffect(() => {
    if (!suggestion || !editor) {
      setGhostPos(null);
      return;
    }
    try {
      const view = editor.view;
      const coords = view.coordsAtPos(editor.state.selection.from);
      const editorDom = view.dom.closest('.page-area');
      if (editorDom) {
        const rect = editorDom.getBoundingClientRect();
        setGhostPos({
          top: coords.top - rect.top + editorDom.scrollTop,
          left: coords.left - rect.left,
        });
      }
    } catch {
      setGhostPos(null);
    }
  }, [suggestion, editor]);
  // Обновление контента при смене документа
  useEffect(() => {
    if (editor && documentTitle !== undefined) {
      editor.commands.setContent(content || {});
    }
  }, [documentTitle]);
  // ResizeObserver для подсчёта листов
  useEffect(() => {
    if (!editorWrapperRef.current) return;
    const obs = new ResizeObserver((entries) => {
      const h = entries[0].contentRect.height;
      const perPage = PAGE_HEIGHT - PAGE_PADDING_Y * 2;
      setPageCount(Math.max(1, Math.ceil(h / perPage)));
    });
    obs.observe(editorWrapperRef.current);
    return () => obs.disconnect();
  }, [editor]);
  // ——— Команды ——————————————————————————————————————————————————
  const applyFontSize = useCallback((sz) => {
    setFontSize(sz);
    if (!editor) return;
    if (sz) editor.chain().focus().setFontSize(sz).run();
    else    editor.chain().focus().unsetFontSize().run();
  }, [editor]);
  const applyFontFamily = useCallback((ff) => {
    setFontFamily(ff);
    if (!editor) return;
    if (ff) editor.chain().focus().setFontFamily(ff).run();
    else    editor.chain().focus().unsetFontFamily().run();
  }, [editor]);
  const applyColor = useCallback((c) => {
    setTextColor(c);
    editor?.chain().focus().setColor(c).run();
  }, [editor]);
  const applyHighlight = useCallback((c) => {
    setHlColor(c);
    editor?.chain().focus().toggleHighlight({ color: c }).run();
  }, [editor]);
  const insertImage = useCallback(() => {
    const url = window.prompt('URL изображения:');
    if (url) editor?.chain().focus().setImage({ src: url }).run();
  }, [editor]);
  const sendAi = useCallback(async () => {
    const text = aiInput.trim();
    if (!text || aiLoading) return;
    setAiInput('');
    setAiLoading(true);
    const history = [
      ...(aiSummary ? [{ role: 'system', content: `Краткое резюме диалога: ${aiSummary}` }] : []),
      ...aiMessages
        .filter(m => (m.role === 'user' || m.role === 'ai') && (m.text || '').trim() && !m.loading)
        .slice(-4)
        .map(m => ({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.text }))
    ];
    setAiMessages(prev => [
      ...prev,
      { role: 'user', text },
      { role: 'ai', text: '...', loading: true },
    ]);
    try {
      const contextBlock = buildContextBlock(aiFiles);
      const queryText = contextBlock ? `${text}\n\n${contextBlock}` : text;
      const res = await searchAPI(queryText, false, 0.7, '', chatModel, history);
      const answer = res?.data?.answer || '';
      setAiMessages(prev => {
        const next = [...prev];
        const idx = next.findIndex(m => m.role === 'ai' && m.loading);
        if (idx !== -1) next[idx] = { role: 'ai', text: answer || 'Нет ответа', loading: false };
        return next;
      });
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || 'Ошибка';
      setAiMessages(prev => {
        const next = [...prev];
        const idx = next.findIndex(m => m.role === 'ai' && m.loading);
        if (idx !== -1) next[idx] = { role: 'ai', text: `Ошибка: ${msg}`, loading: false };
        return next;
      });
    } finally {
      setAiLoading(false);
    }
  }, [aiInput, aiLoading, aiFiles, chatModel, aiMessages, aiSummary, summarizeMiniChat]);
  
  const summarizeMiniChat = useCallback(async (messages, prevSummary) => {
    const cleaned = (messages || []).filter(m => (m.role === 'user' || m.role === 'ai') && (m.text || '').trim() && !m.loading);
    if (cleaned.length < 6 || aiSummaryUpdating) return;
    const tail = cleaned.slice(-10).map(m => `${m.role === 'user' ? 'Пользователь' : 'Ассистент'}: ${m.text}`);
    const summaryPrompt = [
      'Сделай краткое резюме диалога в 3-6 пунктах. Без воды. На русском.',
      prevSummary ? `Текущее резюме: ${prevSummary}` : '',
      'Диалог:',
      ...tail,
      'Ответь только резюме.'
    ].filter(Boolean).join('\n');
    try {
      setAiSummaryUpdating(true);
      const res = await searchAPI(summaryPrompt, false, 0.2, '', chatModel, []);
      const summary = (res?.data?.answer || '').trim();
      if (summary) setAiSummary(summary);
    } catch { /* ignore */ }
    finally { setAiSummaryUpdating(false); }
  }, [aiSummaryUpdating, chatModel]);
const addAiFiles = useCallback(async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const items = await filesToAttachments(fileList);
    if (!items.length) return;
    setAiFiles(prev => {
      const merged = [...prev];
      for (const it of items) {
        const key = `${it.name}:${it.size || 0}:${it.text?.length || 0}`;
        if (merged.some(e => `${e.name}:${e.size || 0}:${e.text?.length || 0}` === key)) continue;
        merged.push(it);
      }
      return merged;
    });
  }, []);
  const addAiFileRefs = useCallback(async (refs) => {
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
    if (!items.length) return;
    setAiFiles(prev => {
      const merged = [...prev];
      for (const it of items) {
        const key = `${it.name}:${it.size || 0}:${it.text?.length || 0}`;
        if (merged.some(e => `${e.name}:${e.size || 0}:${e.text?.length || 0}` === key)) continue;
        merged.push(it);
      }
      return merged;
    });
  }, []);
  useEffect(() => {
    if (aiOpen && aiEndRef.current) {
      aiEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiOpen, aiMessages]);
  useEffect(() => {
    if (!aiFileMenuOpen) return;
    const handler = (e) => {
      if (aiFileMenuRef.current && !aiFileMenuRef.current.contains(e.target)) {
        setAiFileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [aiFileMenuOpen]);
  const isInTable = editor?.isActive('table');
  if (!editor) return null;
  const saveClass = saveStatus === 'Сохранено' || saveStatus === 'Открыто в Word' ? 'saved'
    : saveStatus?.includes('Ошибка') ? 'saving-err' : 'saving';
  const stackHeight = pageCount * PAGE_HEIGHT + (pageCount - 1) * PAGE_GAP;
  const filteredProjectFiles = useMemo(() => {
    const list = Array.isArray(projectFiles) ? projectFiles : [];
    const q = aiFileFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(f => {
      const name = (f?.name || '').toLowerCase();
      const path = (f?.path || '').toLowerCase();
      return name.includes(q) || path.includes(q);
    });
  }, [projectFiles, aiFileFilter]);
  return (
    <div className="editor-container">
      {/* ——— Тулбар ——— */}
      <div className="toolbar">
        {/* Строка 1 */}
        <div className="toolbar-row">
          {/* История */}
          <TbBtn onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()} title="Отменить (Ctrl+Z)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M3 7v6h6"/><path d="M3 13C5 8.5 9.5 5 15 5a9 9 0 0 1 9 9 9 9 0 0 1-9 9 9 9 0 0 1-6-2.3"/></svg>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()} title="Повторить (Ctrl+Y)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 7v6h-6"/><path d="M21 13C19 8.5 14.5 5 9 5a9 9 0 0 0-9 9 9 9 0 0 0 9 9 9 9 0 0 0 6-2.3"/></svg>
          </TbBtn>
          <Sep/>
          {/* Шрифт */}
          <select className="tb-select tb-select--font"
            value={fontFamily}
            onChange={e => applyFontFamily(e.target.value)}
            title="Шрифт">
            {FONT_FAMILIES.map(f => (
              <option key={f.value} value={f.value} style={{ fontFamily: f.value || 'inherit' }}>
                {f.label}
              </option>
            ))}
          </select>
          {/* Размер */}
          <select className="tb-select tb-select--size"
            value={fontSize}
            onChange={e => applyFontSize(e.target.value)}
            title="Размер шрифта">
            <option value="">—</option>
            {FONT_SIZES.map(s => <option key={s} value={s}>{s.replace('px','')}</option>)}
          </select>
          <Sep/>
          {/* Форматирование */}
          <TbBtn onClick={() => editor.chain().focus().toggleBold().run()}
            active={editor.isActive('bold')} title="Жирный (Ctrl+B)">
            <strong style={{ fontSize: 13 }}>Ж</strong>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().toggleItalic().run()}
            active={editor.isActive('italic')} title="Курсив (Ctrl+I)">
            <em style={{ fontSize: 13 }}>К</em>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().toggleUnderline().run()}
            active={editor.isActive('underline')} title="Подчёркивание (Ctrl+U)">
            <u style={{ fontSize: 13 }}>П</u>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().toggleStrike().run()}
            active={editor.isActive('strike')} title="Зачёркивание">
            <s style={{ fontSize: 13 }}>З</s>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().toggleSubscript().run()}
            active={editor.isActive('subscript')} title="Подстрочный">
            X<sub style={{ fontSize: 9 }}>₂</sub>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().toggleSuperscript().run()}
            active={editor.isActive('superscript')} title="Надстрочный">
            X<sup style={{ fontSize: 9 }}>²</sup>
          </TbBtn>
          <Sep/>
          {/* Цвет */}
          <ColorPicker color={textColor} onChange={applyColor} title="Цвет текста" label="A" />
          <ColorPicker color={hlColor}   onChange={applyHighlight} title="Выделение" label="✎" />
          <Sep/>
          {/* Выравнивание */}
          <TbBtn onClick={() => editor.chain().focus().setTextAlign('left').run()}
            active={editor.isActive({ textAlign: 'left' })} title="По левому краю">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="18" y2="18"/></svg>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().setTextAlign('center').run()}
            active={editor.isActive({ textAlign: 'center' })} title="По центру">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().setTextAlign('right').run()}
            active={editor.isActive({ textAlign: 'right' })} title="По правому краю">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="9" y1="12" x2="21" y2="12"/><line x1="6" y1="18" x2="21" y2="18"/></svg>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().setTextAlign('justify').run()}
            active={editor.isActive({ textAlign: 'justify' })} title="По ширине">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          </TbBtn>
          <Sep/>
          {/* Стили абзаца */}
          <select className="tb-select tb-select--para"
            value={
              editor.isActive('heading', { level: 1 }) ? '1' :
              editor.isActive('heading', { level: 2 }) ? '2' :
              editor.isActive('heading', { level: 3 }) ? '3' : '0'
            }
            onChange={e => {
              const v = e.target.value;
              if (v === '0') editor.chain().focus().setParagraph().run();
              else editor.chain().focus().toggleHeading({ level: parseInt(v) }).run();
            }}
            title="Стиль абзаца">
            <option value="0">Обычный</option>
            <option value="1">Заголовок 1</option>
            <option value="2">Заголовок 2</option>
            <option value="3">Заголовок 3</option>
          </select>
          <Sep/>
          {/* Списки */}
          <TbBtn onClick={() => editor.chain().focus().toggleBulletList().run()}
            active={editor.isActive('bulletList')} title="Маркированный список">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="9" y1="6" x2="21" y2="6"/><line x1="9" y1="12" x2="21" y2="12"/><line x1="9" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1.5" fill="currentColor"/><circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="4" cy="18" r="1.5" fill="currentColor"/></svg>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().toggleOrderedList().run()}
            active={editor.isActive('orderedList')} title="Нумерованный список">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><text x="2" y="8" fontSize="7" fill="currentColor" stroke="none">1.</text><text x="2" y="14" fontSize="7" fill="currentColor" stroke="none">2.</text><text x="2" y="20" fontSize="7" fill="currentColor" stroke="none">3.</text></svg>
          </TbBtn>
          <TbBtn onClick={() => editor.chain().focus().toggleTaskList().run()}
            active={editor.isActive('taskList')} title="Список задач">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="4" height="4" rx="0.5"/><line x1="10" y1="7" x2="21" y2="7"/><rect x="3" y="11" width="4" height="4" rx="0.5"/><line x1="10" y1="13" x2="21" y2="13"/><rect x="3" y="17" width="4" height="4" rx="0.5"/><line x1="10" y1="19" x2="21" y2="19"/></svg>
          </TbBtn>
          <Sep/>
          {/* Таблицы */}
          <TablePicker onInsert={(rows, cols) =>
            editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run()} />
          {/* Разделитель */}
          <TbBtn onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Горизонтальная линия">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="2" y1="12" x2="22" y2="12"/></svg>
          </TbBtn>
          {/* Ссылка */}
          <TbBtn active={editor.isActive('link')}
            onClick={() => {
              if (editor.isActive('link')) {
                editor.chain().focus().unsetLink().run();
              } else {
                const href = window.prompt('URL ссылки:', 'https://');
                if (href) editor.chain().focus().setLink({ href: /^https?:\/\//i.test(href) ? href : 'https://' + href }).run();
              }
            }} title="Ссылка">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          </TbBtn>
          {/* Изображение */}
          <TbBtn onClick={insertImage} title="Вставить изображение">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          </TbBtn>
          <Sep/>
          <TbBtn onClick={() => setAiOpen(v => !v)} title="AI чат (мини)" className="tb-btn--ai">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
            AI
          </TbBtn>
          {saveStatus && (
            <div className={`autosave-indicator ${saveClass}`} style={{ marginLeft: 'auto' }}>
              {saveStatus.includes('Ошибка') ? '✗' : '✓'} {saveStatus}
            </div>
          )}
        </div>
        {/* Строка 2: операции с таблицей (только когда курсор в таблице) */}
        {isInTable && (
          <div className="toolbar-row toolbar-row--table">
            <span className="tb-label">Таблица:</span>
            <TbBtn onClick={() => editor.chain().focus().addRowBefore().run()} title="Добавить строку выше">↑ Строка</TbBtn>
            <TbBtn onClick={() => editor.chain().focus().addRowAfter().run()}  title="Добавить строку ниже">↓ Строка</TbBtn>
            <TbBtn onClick={() => editor.chain().focus().deleteRow().run()}    title="Удалить строку">✕ Строка</TbBtn>
            <Sep/>
            <TbBtn onClick={() => editor.chain().focus().addColumnBefore().run()} title="Добавить столбец слева">← Столбец</TbBtn>
            <TbBtn onClick={() => editor.chain().focus().addColumnAfter().run()}  title="Добавить столбец справа">→ Столбец</TbBtn>
            <TbBtn onClick={() => editor.chain().focus().deleteColumn().run()}    title="Удалить столбец">✕ Столбец</TbBtn>
            <Sep/>
            <TbBtn onClick={() => editor.chain().focus().mergeOrSplit().run()} title="Объединить / разделить">Объединить</TbBtn>
            <TbBtn onClick={() => editor.chain().focus().deleteTable().run()}
              title="Удалить таблицу" style={{ color: '#d32f2f' }}>
              Удалить таблицу
            </TbBtn>
          </div>
        )}
      </div>
      {/* ——— Область с листами ——— */}
      <div className="page-area">
        <div className="pages-stack" style={{ height: stackHeight }}>
          {Array.from({ length: pageCount }, (_, i) => (
            <div key={i} className="page-bg-sheet"
              style={{ top: i * (PAGE_HEIGHT + PAGE_GAP) }} />
          ))}
          <div className="editor-overlay" ref={editorWrapperRef}>
            <EditorContent editor={editor} className="editor-content" />
          </div>
        </div>
        {/* Ghost-text подсказка */}
        {suggestion && ghostPos && (
          <div className="tiptap-ghost-text" style={{ top: ghostPos.top, left: ghostPos.left }}>
            {suggestion.text}
          </div>
        )}
      </div>
      {aiOpen && (
        <div
          className={`editor-ai-panel${aiDragOver ? ' editor-ai-panel--drag' : ''}`}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setAiDragOver(true); }}
          onDragLeave={() => setAiDragOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setAiDragOver(false);
            const raw = e.dataTransfer?.getData('application/x-aieditor-file')
              || e.dataTransfer?.getData('text/plain');
            if (raw) {
              try {
                const payload = JSON.parse(raw);
                const items = Array.isArray(payload) ? payload : [payload];
                await addAiFileRefs(items);
                return;
              } catch { /* fallthrough */ }
            }
            await addAiFiles(e.dataTransfer?.files);
          }}
        >
          <div className="editor-ai-header">
            <span>AI чат</span>
            <button className="editor-ai-close" onClick={() => setAiOpen(false)} title="Закрыть">✕</button>
          </div>
          <div className="editor-ai-attach">
            <button className="editor-ai-attach-btn" onClick={() => aiFileInputRef.current?.click()}>
              Добавить файл
            </button>
            <input
              ref={aiFileInputRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={async (e) => {
                await addAiFiles(e.target.files);
                e.target.value = '';
              }}
            />
            {aiFiles.length > 0 && (
              <div className="editor-ai-attach-list">
                {aiFiles.map((f, i) => (
                  <div key={`${f.name}-${i}`} className="editor-ai-attach-item">
                    <span className="editor-ai-attach-name" title={f.name}>{f.name}</span>
                    <button
                      className="editor-ai-attach-remove"
                      onClick={() => setAiFiles(prev => prev.filter((_, idx) => idx !== i))}
                      title="Убрать"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="editor-ai-messages">
            {aiMessages.length === 0 && (
              <div className="editor-ai-empty">Спроси что‑нибудь по тексту</div>
            )}
            {aiMessages.map((m, i) => (
              <div key={i} className={`editor-ai-msg editor-ai-msg--${m.role}`}>
                {m.role === 'ai' ? <MarkdownLite text={m.text} /> : m.text}
              </div>
            ))}
            <div ref={aiEndRef} />
          </div>
          <div className="editor-ai-input">
            <div className="editor-ai-plus-wrap" ref={aiFileMenuRef}>
              <button
                className="editor-ai-plus-btn"
                onClick={() => setAiFileMenuOpen(v => !v)}
                title="Добавить файл из проекта"
              >
                +
              </button>
              {aiFileMenuOpen && (
                <div className="editor-ai-file-menu">
                  <div className="editor-ai-file-search">
                    <input
                      type="text"
                      value={aiFileFilter}
                      onChange={(e) => setAiFileFilter(e.target.value)}
                      placeholder="Поиск по файлам..."
                    />
                  </div>
                  <div className="editor-ai-file-list">
                    {filteredProjectFiles.length === 0 ? (
                      <div className="editor-ai-file-empty">Файлы не найдены</div>
                    ) : (
                      filteredProjectFiles.map((f, i) => (
                        <button
                          key={`${f.path}-${i}`}
                          className="editor-ai-file-item"
                          onClick={async () => {
                            await addAiFileRefs([{ kind: 'project', path: f.path, name: f.name }]);
                            setAiFileMenuOpen(false);
                            setAiFileFilter('');
                          }}
                          title={f.path}
                        >
                          <span>{f.name || f.path}</span>
                          {f.path && <span className="editor-ai-file-path">{f.path}</span>}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <textarea
              value={aiInput}
              onChange={e => setAiInput(e.target.value)}
              placeholder="Задай вопрос..."
              rows={2}
            />
            <button className="editor-ai-send-btn" onClick={sendAi} disabled={aiLoading || !aiInput.trim()}>
              {aiLoading ? "..." : "Отправить"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
