import React, { useState, useEffect, useRef, useCallback } from 'react';
import hljs from 'highlight.js';
import { textfileAPI } from '../api/client';
import { useAutocomplete } from '../hooks/useAutocomplete';
import './TextEditor.css';

const LANG_MAP = {
  '.txt':  null,
  '.md':   'markdown',
  '.json': 'json',
  '.html': 'html',
  '.htm':  'html',
  '.css':  'css',
  '.js':   'javascript',
  '.py':   'python',
  '.xml':  'xml',
  '.yaml': 'yaml',
  '.yml':  'yaml',
};

export function TextEditor({ path }) {
  const [text, setText]           = useState('');
  const [highlighted, setHighlighted] = useState('');
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');
  const [dirty, setDirty]         = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const textareaRef               = useRef(null);
  const highlightRef              = useRef(null);
  const ghostRef                  = useRef(null);
  const linesRef                  = useRef(null);
  const savedRef                  = useRef('');
  const textRef                   = useRef('');

  const ext   = path ? '.' + path.split('.').pop().toLowerCase() : '';
  const lang  = LANG_MAP[ext];
  const fname = path ? path.split(/[\\/]/).pop() : '';
  const isCode = !!lang;

  // ── Подсветка синтаксиса ──────────────────────────────────────
  const updateHighlight = useCallback((code) => {
    if (!lang) {
      setHighlighted(code);
      return;
    }
    try {
      const highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      setHighlighted(highlighted);
    } catch {
      setHighlighted(code);
    }
  }, [lang]);

  // ── Автодополнение ────────────────────────────────────────────
  const getContext = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return null;
    const pos = el.selectionStart;
    const t = textRef.current;
    return { textBefore: t.slice(0, pos), textAfter: t.slice(pos) };
  }, []);

  const { suggestion, trigger, accept, dismiss } = useAutocomplete({
    getContext,
    language: lang || '',
    fileType: isCode ? 'code' : 'text',
  });

  // ── Загрузка файла ──────────────────────────────────────────────
  useEffect(() => {
    if (!path) return;
    setLoading(true);
    setError('');
    setDirty(false);
    setSaveStatus('');
    textfileAPI.getText(path)
      .then(r => {
        const raw = typeof r.data === 'string' ? r.data : '';
        setText(raw);
        textRef.current = raw;
        updateHighlight(raw);
        savedRef.current = raw;
      })
      .catch(e => setError(e.message || 'Ошибка загрузки'))
      .finally(() => setLoading(false));
  }, [path, updateHighlight]);

  // ── Сохранение ─────────────────────────────────────────────────
  const save = useCallback(async () => {
    if (!dirty) return;
    setSaveStatus('saving');
    try {
      await textfileAPI.saveText(path, text);
      savedRef.current = text;
      setDirty(false);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus(''), 2000);
    } catch (e) {
      setSaveStatus('error');
      setTimeout(() => setSaveStatus(''), 3000);
    }
  }, [path, text, dirty]);

  // ── Ctrl+S ─────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [save]);

  // ── Синхронизация скролла ──────────────────────────────────────
  const syncScroll = useCallback(() => {
    if (highlightRef.current && linesRef.current && textareaRef.current) {
      const { scrollTop, scrollLeft } = textareaRef.current;
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
      linesRef.current.scrollTop = scrollTop;
      if (ghostRef.current) {
        ghostRef.current.scrollTop = scrollTop;
        ghostRef.current.scrollLeft = scrollLeft;
      }
    }
  }, []);

  // ── Обработка изменений ────────────────────────────────────────
  const handleChange = useCallback((e) => {
    const val = e.target.value;
    setText(val);
    textRef.current = val;
    updateHighlight(val);
    setDirty(val !== savedRef.current);
    setSaveStatus('');
    dismiss();
    requestAnimationFrame(() => trigger());
  }, [updateHighlight, dismiss, trigger]);

  // ── Клавиши ───────────────────────────────────────────────────
  const handleKeyDown = useCallback((e) => {
    // Автодополнение: Tab принимает, Escape отклоняет
    if (suggestion) {
      if (e.key === 'Tab') {
        e.preventDefault();
        const el = e.target;
        const pos = el.selectionStart;
        const completionText = accept();
        const newVal = text.slice(0, pos) + completionText + text.slice(pos);
        setText(newVal);
        textRef.current = newVal;
        updateHighlight(newVal);
        setDirty(newVal !== savedRef.current);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = pos + completionText.length;
        });
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
        return;
      }
    }

    // Tab → 2 пробела (если нет подсказки)
    if (e.key === 'Tab') {
      e.preventDefault();
      const el     = e.target;
      const start  = el.selectionStart;
      const end    = el.selectionEnd;
      const newVal = text.slice(0, start) + '  ' + text.slice(end);
      setText(newVal);
      textRef.current = newVal;
      updateHighlight(newVal);
      setDirty(newVal !== savedRef.current);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  }, [text, updateHighlight, suggestion, accept, dismiss]);

  const lineCount = text.split('\n').length;

  if (loading) return <div className="te-state te-loading">Загрузка...</div>;
  if (error)   return <div className="te-state te-error">{error}</div>;

  // Подготовка ghost-text
  const ghostContent = suggestion && textareaRef.current ? (() => {
    const pos = textareaRef.current.selectionStart;
    const before = text.slice(0, pos);
    const after = text.slice(pos);
    return { before, suggestion: suggestion.text, after };
  })() : null;

  return (
    <div className="te-root">
      {/* ── Шапка ── */}
      <div className="te-header">
        <span className="te-fname">{fname}</span>
        {dirty && <span className="te-dot" title="Несохранённые изменения" />}
        {lang && <span className="te-lang">{lang.toUpperCase()}</span>}
        <div className="te-header-right">
          {saveStatus === 'saved' && <span className="te-status te-status--ok">✓ Сохранено</span>}
          {saveStatus === 'error' && <span className="te-status te-status--err">✗ Ошибка</span>}
          {saveStatus === 'saving' && <span className="te-status">Сохранение...</span>}
          <button
            className={`te-save-btn${dirty ? '' : ' te-save-btn--dim'}`}
            onClick={save}
            disabled={!dirty}
            title="Сохранить (Ctrl+S)"
          >
            Сохранить
          </button>
        </div>
      </div>

      {/* ── Редактор ── */}
      <div className="te-body">
        <div className="te-lines" ref={linesRef} aria-hidden="true">
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className="te-line-num">{i + 1}</div>
          ))}
        </div>
        <div className="te-editor-wrapper">
          <pre className="te-highlight" ref={highlightRef} aria-hidden="true">
            <code className={lang ? `hljs language-${lang}` : 'hljs'} dangerouslySetInnerHTML={{ __html: highlighted }} />
          </pre>

          {/* Ghost-text оверлей */}
          {ghostContent && (
            <pre className="te-ghost-overlay" ref={ghostRef} aria-hidden="true">
              <span className="te-ghost-spacer">{ghostContent.before}</span>
              <span className="te-ghost-text">{ghostContent.suggestion}</span>
            </pre>
          )}

          <textarea
            ref={textareaRef}
            className="te-textarea"
            value={text}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            wrap="off"
          />
        </div>
      </div>

      {/* ── Статусбар ── */}
      <div className="te-statusbar">
        <span>Строк: {lineCount}</span>
        <span>Символов: {text.length}</span>
        <span>{dirty ? 'Изменено' : 'Сохранено'}</span>
      </div>
    </div>
  );
}
