import React, { useEffect, useRef, useState, useCallback } from 'react';
import jspreadsheet from 'jspreadsheet-ce';
import * as XLSX from 'xlsx';
import 'jspreadsheet-ce/dist/jspreadsheet.css';
import 'jsuites/dist/jsuites.css';
import './SpreadsheetViewer.css';

const API_BASE = 'http://localhost:5000/api';
const col = i => XLSX.utils.encode_col(i);

/* Достаём значение CSS-свойства из строки или объекта */
function getStyleProp(styles, prop) {
  if (!styles) return '';
  if (typeof styles === 'string') {
    const m = styles.match(new RegExp(prop.replace('-', '\\-') + '\\s*:\\s*([^;]+)'));
    return m ? m[1].trim() : '';
  }
  return styles[prop] || '';
}

export function SpreadsheetViewer({ path }) {
  const containerRef    = useRef(null);
  const bodyRef         = useRef(null);
  const jRef            = useRef(null);
  const sheetsRef       = useRef([]);
  const activeSheetRef  = useRef(0);
  const selRef          = useRef({ x1: 0, y1: 0, x2: 0, y2: 0 });
  const textColorRef    = useRef(null);
  const bgColorRef      = useRef(null);

  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState('');
  const [saveStatus, setSaveStatus]   = useState('');
  const [sheets, setSheets]           = useState([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [cellRef, setCellRef]         = useState('A1');
  const [formulaVal, setFormulaVal]   = useState('');
  const [cellStyles, setCellStyles]   = useState({});

  const filename = path.split(/[/\\]/).pop();
  const ext      = filename.split('.').pop().toLowerCase();

  useEffect(() => { sheetsRef.current    = sheets;      }, [sheets]);
  useEffect(() => { activeSheetRef.current = activeSheet; }, [activeSheet]);

  /* ── Загрузка файла ─────────────────────────────────────────────────── */
  useEffect(() => {
    setLoading(true); setError(''); setSheets([]); setActiveSheet(0);
    setCellRef('A1'); setFormulaVal(''); setCellStyles({});

    fetch(`${API_BASE}/workspaces/file/raw?path=${encodeURIComponent(path)}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then(buf => {
        const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
        const parsed = wb.SheetNames.map(name => {
          const ws      = wb.Sheets[name];
          const aoa     = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
          const maxCols = aoa.reduce((m, r) => Math.max(m, r.length), 0);
          const cols    = Array.from({ length: Math.max(maxCols, 1) }, (_, i) => ({
            title: col(i), width: 100,
          }));
          return { name, data: aoa.length ? aoa : [['']], cols };
        });
        setSheets(parsed.length ? parsed
          : [{ name: 'Sheet1', data: [['']], cols: [{ title: 'A', width: 100 }] }]);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [path]);

  /* ── Инициализация jspreadsheet + ResizeObserver ────────────────────── */
  useEffect(() => {
    if (loading || !bodyRef.current || !sheets.length) return;
    const bodyEl = bodyRef.current;

    const initJss = (w, h) => {
      const el = containerRef.current;
      if (!el || !w || !h) return;
      if (jRef.current) { jspreadsheet.destroy(el); jRef.current = null; }
      const sheet = sheets[activeSheet];
      if (!sheet) return;

      // Растянуть столбцы, чтобы заполнить доступную ширину
      const colCount = Math.max(sheet.cols.length, 10);
      const colWidth = Math.max(Math.floor(w / colCount), 80);
      const cols = sheet.cols.map(c => ({ ...c, width: colWidth }));

      jRef.current = jspreadsheet(el, {
        data:              sheet.data,
        columns:           cols,
        minDimensions:     [colCount, Math.max(sheet.data.length, 30)],
        defaultColWidth:   colWidth,
        defaultRowHeight:  24,
        allowInsertRow:    true,
        allowInsertColumn: true,
        allowDeleteRow:    true,
        allowDeleteColumn: true,
        allowRenameColumn: true,
        columnSorting:     true,
        columnResize:      true,
        rowResize:         true,
        editable:          true,
        tableOverflow:     true,
        tableWidth:        w + 'px',
        tableHeight:       h + 'px',
        onselection: (_el, x1, y1, x2, y2) => {
          selRef.current = { x1, y1, x2, y2 };
          const ref = `${col(x1)}${y1 + 1}`;
          setCellRef(ref);
          try {
            const val = jRef.current?.getValue(ref);
            setFormulaVal(val != null ? String(val) : '');
            const st = jRef.current?.getStyle(ref);
            setCellStyles(st && typeof st === 'object' ? st : {});
          } catch { /* ignore */ }
        },
        onchange: (_el, _cell, x, y, value) => {
          const { x1, y1 } = selRef.current;
          if (x === x1 && y === y1) setFormulaVal(value != null ? String(value) : '');
        },
      });
    };

    const w = bodyEl.clientWidth, h = bodyEl.clientHeight;
    if (w > 0 && h > 0) initJss(w, h);

    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) initJss(Math.floor(width), Math.floor(height));
    });
    ro.observe(bodyEl);

    return () => {
      ro.disconnect();
      const el = containerRef.current;
      if (el && jRef.current) { jspreadsheet.destroy(el); jRef.current = null; }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets, activeSheet, loading]);

  /* ── Действия форматирования ────────────────────────────────────────── */
  const applyStyleRange = useCallback((prop, val) => {
    if (!jRef.current) return;
    const { x1, y1, x2, y2 } = selRef.current;
    for (let r = y1; r <= y2; r++)
      for (let c = x1; c <= x2; c++)
        jRef.current.setStyle(`${col(c)}${r + 1}`, prop, val);
  }, []);

  const toggle = useCallback((prop, onVal, offVal = '') => {
    if (!jRef.current) return;
    const cur = getStyleProp(
      jRef.current.getStyle(`${col(selRef.current.x1)}${selRef.current.y1 + 1}`), prop
    );
    applyStyleRange(prop, cur === onVal ? offVal : onVal);
    setCellStyles(s => ({ ...s, [prop]: cur === onVal ? offVal : onVal }));
  }, [applyStyleRange]);

  const setAlign = useCallback(a => {
    applyStyleRange('text-align', a);
    setCellStyles(s => ({ ...s, 'text-align': a }));
  }, [applyStyleRange]);

  const insertRowBelow   = useCallback(() => jRef.current?.insertRow(),     []);
  const deleteSelRow     = useCallback(() => {
    if (!jRef.current) return;
    const { y1, y2 } = selRef.current;
    jRef.current.deleteRow(y1, y2 - y1 + 1);
  }, []);
  const insertColRight   = useCallback(() => jRef.current?.insertColumn(),  []);
  const deleteSelCol     = useCallback(() => {
    if (!jRef.current) return;
    const { x1, x2 } = selRef.current;
    jRef.current.deleteColumn(x1, x2 - x1 + 1);
  }, []);

  const toggleMerge = useCallback(() => {
    if (!jRef.current) return;
    const { x1, y1, x2, y2 } = selRef.current;
    const cellName = `${col(x1)}${y1 + 1}`;
    try {
      const m = jRef.current.getMerge(cellName);
      if (m && (m.colspan > 1 || m.rowspan > 1)) jRef.current.removeMerge(cellName);
      else if (x1 !== x2 || y1 !== y2) jRef.current.setMerge(cellName, x2 - x1 + 1, y2 - y1 + 1);
    } catch { /* unsupported version */ }
  }, []);

  /* ── Строка формул ─────────────────────────────────────────────────── */
  const commitFormula = useCallback(() => {
    if (!jRef.current) return;
    const { x1, y1 } = selRef.current;
    jRef.current.setValue(`${col(x1)}${y1 + 1}`, formulaVal);
  }, [formulaVal]);

  const onFormulaKey = useCallback(e => {
    if (e.key === 'Enter')  { commitFormula(); e.preventDefault(); }
    if (e.key === 'Escape') {
      const v = jRef.current?.getValue(`${col(selRef.current.x1)}${selRef.current.y1 + 1}`);
      setFormulaVal(v != null ? String(v) : '');
    }
  }, [commitFormula]);

  /* ── Переключение листа ─────────────────────────────────────────────── */
  const switchSheet = useCallback(i => {
    if (i === activeSheetRef.current) return;
    if (jRef.current) {
      const cur = jRef.current.getData();
      setSheets(prev => prev.map((sh, idx) =>
        idx === activeSheetRef.current ? { ...sh, data: cur } : sh
      ));
    }
    setActiveSheet(i);
  }, []);

  /* ── Сохранение ─────────────────────────────────────────────────────── */
  const handleSave = useCallback(async () => {
    if (!jRef.current) return;
    setSaveStatus('Сохранение…');
    try {
      const cur = jRef.current.getData();
      const all = sheetsRef.current.map((sh, i) =>
        i === activeSheetRef.current ? { ...sh, data: cur } : sh
      );
      let body, ct;
      if (ext === 'csv') {
        body = XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(cur));
        ct = 'text/csv';
      } else {
        const wb = XLSX.utils.book_new();
        all.forEach(sh => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh.data), sh.name));
        body = new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })],
          { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      }
      const res = await fetch(`${API_BASE}/workspaces/file/raw?path=${encodeURIComponent(path)}`,
        { method: 'PUT', body, headers: { 'Content-Type': ct } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSaveStatus('Сохранено ✓');
      setTimeout(() => setSaveStatus(''), 2500);
    } catch (e) { setSaveStatus('Ошибка: ' + e.message); }
  }, [path, ext]);

  const handleOpenSystem = useCallback(async () => {
    try {
      await fetch(`${API_BASE}/workspaces/file/open?path=${encodeURIComponent(path)}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } catch { /* ignore */ }
  }, [path]);

  /* ── Рендер ──────────────────────────────────────────────────────────── */
  const bold    = getStyleProp(cellStyles, 'font-weight')     === 'bold';
  const italic  = getStyleProp(cellStyles, 'font-style')      === 'italic';
  const under   = getStyleProp(cellStyles, 'text-decoration') === 'underline';
  const strike  = getStyleProp(cellStyles, 'text-decoration') === 'line-through';
  const align   = getStyleProp(cellStyles, 'text-align')      || 'left';

  return (
    <div className="ss-viewer">

      {/* ── Верхний тулбар ──────── */}
      <div className="ss-toolbar">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#4caf6e" strokeWidth="2">
          <rect x="3" y="3" width="18" height="18" rx="1"/>
          <line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/>
          <line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/>
        </svg>
        <span className="ss-filename">{filename}</span>

        {sheets.length > 1 && (
          <div className="ss-sheet-tabs">
            {sheets.map((sh, i) => (
              <button key={i}
                className={`ss-sheet-tab${i === activeSheet ? ' ss-sheet-tab--active' : ''}`}
                onClick={() => switchSheet(i)}>{sh.name}</button>
            ))}
          </div>
        )}

        {saveStatus && (
          <span className={`ss-savestatus${saveStatus.startsWith('Ошибка') ? ' ss-savestatus--err' : ''}`}>
            {saveStatus}
          </span>
        )}
        <button className="ss-save-btn" onClick={handleSave} disabled={loading || !!error}>Сохранить</button>
        <button className="ss-open-btn" onClick={handleOpenSystem}>Открыть в Excel</button>
      </div>

      {/* ── Панель форматирования ── */}
      {!loading && !error && (
        <div className="ss-format-bar">

          {/* Undo / Redo */}
          <button className="ss-fb-btn" title="Отменить (Ctrl+Z)" onClick={() => jRef.current?.undo()}>
            <svg viewBox="0 0 24 24"><path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg>
          </button>
          <button className="ss-fb-btn" title="Повторить (Ctrl+Y)" onClick={() => jRef.current?.redo()}>
            <svg viewBox="0 0 24 24"><path d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z"/></svg>
          </button>
          <span className="ss-fb-sep"/>

          {/* Форматирование текста */}
          <button className={`ss-fb-btn${bold   ? ' ss-fb-active' : ''}`} title="Жирный"       onClick={() => toggle('font-weight',     'bold'     )}><b>B</b></button>
          <button className={`ss-fb-btn${italic ? ' ss-fb-active' : ''}`} title="Курсив"        onClick={() => toggle('font-style',      'italic'   )}><i>I</i></button>
          <button className={`ss-fb-btn${under  ? ' ss-fb-active' : ''}`} title="Подчёркнутый" onClick={() => toggle('text-decoration', 'underline')}><u>U</u></button>
          <button className={`ss-fb-btn${strike ? ' ss-fb-active' : ''}`} title="Зачёркнутый"  onClick={() => toggle('text-decoration', 'line-through')}><s>S</s></button>
          <span className="ss-fb-sep"/>

          {/* Размер шрифта */}
          <select className="ss-fb-select" title="Размер шрифта"
            defaultValue="13"
            onChange={e => applyStyleRange('font-size', e.target.value + 'px')}>
            {[8,9,10,11,12,13,14,16,18,20,22,24,28,32,36,48,72].map(s =>
              <option key={s} value={s}>{s}</option>
            )}
          </select>
          <span className="ss-fb-sep"/>

          {/* Выравнивание */}
          <button className={`ss-fb-btn${align === 'left'    ? ' ss-fb-active' : ''}`} title="По левому краю"  onClick={() => setAlign('left')}>
            <svg viewBox="0 0 24 24"><rect x="3" y="5"  width="18" height="2"/><rect x="3" y="11" width="12" height="2"/><rect x="3" y="17" width="15" height="2"/></svg>
          </button>
          <button className={`ss-fb-btn${align === 'center'  ? ' ss-fb-active' : ''}`} title="По центру"       onClick={() => setAlign('center')}>
            <svg viewBox="0 0 24 24"><rect x="3" y="5"  width="18" height="2"/><rect x="6" y="11" width="12" height="2"/><rect x="4" y="17" width="16" height="2"/></svg>
          </button>
          <button className={`ss-fb-btn${align === 'right'   ? ' ss-fb-active' : ''}`} title="По правому краю" onClick={() => setAlign('right')}>
            <svg viewBox="0 0 24 24"><rect x="3" y="5"  width="18" height="2"/><rect x="9" y="11" width="12" height="2"/><rect x="6" y="17" width="15" height="2"/></svg>
          </button>
          <span className="ss-fb-sep"/>

          {/* Цвет текста */}
          <button className="ss-fb-btn ss-fb-colorpick" title="Цвет текста"
            onClick={() => textColorRef.current?.click()}>
            <span className="ss-fb-a">A</span>
            <span className="ss-fb-colorstrip" id="ss-textcolor-strip"/>
          </button>
          <input ref={textColorRef} type="color" className="ss-hidden-color" defaultValue="#000000"
            onChange={e => {
              applyStyleRange('color', e.target.value);
              const el = document.getElementById('ss-textcolor-strip');
              if (el) el.style.background = e.target.value;
            }}/>

          {/* Цвет фона */}
          <button className="ss-fb-btn ss-fb-colorpick" title="Цвет фона"
            onClick={() => bgColorRef.current?.click()}>
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path d="M16.56 8.94L7.62 0 6.21 1.41l2.38 2.38-5.15 5.15a1.49 1.49 0 0 0 0 2.12l5.5 5.5c.29.29.68.44 1.06.44s.77-.15 1.06-.44l5.5-5.5c.59-.58.59-1.53 0-2.12zM5.21 10L10 5.21 14.79 10H5.21zM19 11.5s-2 2.17-2 3.5c0 1.1.9 2 2 2s2-.9 2-2c0-1.33-2-3.5-2-3.5z" fill="currentColor"/>
            </svg>
            <span className="ss-fb-colorstrip" id="ss-bgcolor-strip" style={{background:'#ffff00'}}/>
          </button>
          <input ref={bgColorRef} type="color" className="ss-hidden-color" defaultValue="#ffff00"
            onChange={e => {
              applyStyleRange('background-color', e.target.value);
              const el = document.getElementById('ss-bgcolor-strip');
              if (el) el.style.background = e.target.value;
            }}/>
          <span className="ss-fb-sep"/>

          {/* Объединить ячейки */}
          <button className="ss-fb-btn" title="Объединить / разъединить ячейки" onClick={toggleMerge}>
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path fill="currentColor" d="M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM9 21h2v-2H9v2zM7 11h10v2H7z"/>
            </svg>
          </button>
          <span className="ss-fb-sep"/>

          {/* Строки */}
          <button className="ss-fb-btn" title="Вставить строку ниже"  onClick={insertRowBelow}>
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path fill="currentColor" d="M20 9H4c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-2c0-1.1-.9-2-2-2zm0 4H4v-2h16v2zm-7 4h2v3h3l-4 4-4-4h3v-3z"/>
            </svg>
          </button>
          <button className="ss-fb-btn" title="Удалить строку(и)" onClick={deleteSelRow}>
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path fill="currentColor" d="M20 9H4c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-2c0-1.1-.9-2-2-2zm0 4H4v-2h16v2zm-2 4l-4 4-4-4h3v-3h2v3h3z" opacity=".5"/>
              <path fill="currentColor" d="M18 18l-4 4-4-4h3v-3h2v3h3z"/>
            </svg>
          </button>
          <span className="ss-fb-sep"/>

          {/* Столбцы */}
          <button className="ss-fb-btn" title="Вставить столбец справа" onClick={insertColRight}>
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path fill="currentColor" d="M10 4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H8V6h2v12zm7-3v-3h3l-4-4-4 4h3v3h-3l4 4 4-4h-3z"/>
            </svg>
          </button>
          <button className="ss-fb-btn" title="Удалить столбец(цы)" onClick={deleteSelCol}>
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path fill="currentColor" d="M10 4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H8V6h2v12zm7 0l-4-4h3v-3h2v3h3l-4 4z"/>
            </svg>
          </button>

        </div>
      )}

      {/* ── Строка формул ──────── */}
      {!loading && !error && (
        <div className="ss-formula-bar">
          <span className="ss-cell-ref">{cellRef}</span>
          <span className="ss-formula-fx">ƒx</span>
          <input
            className="ss-formula-input"
            value={formulaVal}
            onChange={e => setFormulaVal(e.target.value)}
            onKeyDown={onFormulaKey}
            onBlur={commitFormula}
            placeholder="Значение или =формула…"
            spellCheck={false}
          />
        </div>
      )}

      {/* ── Тело таблицы ───────── */}
      <div className="ss-body" ref={bodyRef}>
        {loading && <div className="ss-loading">Загрузка…</div>}
        {error   && <div className="ss-error">Ошибка: {error}</div>}
        {!loading && !error && <div ref={containerRef} className="ss-jss-wrap"/>}
      </div>

    </div>
  );
}
