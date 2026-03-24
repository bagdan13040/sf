import React, { useState, useRef, useEffect } from 'react';
import './BrowserView.css';

// Определяем — URL или поисковый запрос
function resolveInput(raw) {
  const s = raw.trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  // Выглядит как домен: есть точка, нет пробелов, нет кирилицы
  const looksLikeDomain = /^[a-zA-Z0-9]([a-zA-Z0-9-]*\.)+[a-zA-Z]{2,}(\/.*)?$/.test(s);
  if (looksLikeDomain) return 'https://' + s;
  // Иначе — поиск
  return 'https://www.google.com/search?q=' + encodeURIComponent(s);
}

export function BrowserView({ url }) {
  const [currentUrl, setCurrentUrl]   = useState(() => url ? resolveInput(url) : '');
  const [inputUrl, setInputUrl]       = useState(url || '');
  const [loading, setLoading]         = useState(!!url);
  const [blocked, setBlocked]         = useState(false);
  const iframeRef                     = useRef(null);
  const loadTimerRef                  = useRef(null);
  const addressRef                    = useRef(null);

  // При смене URL извне — обновляем поле адреса
  useEffect(() => {
    const resolved = url ? resolveInput(url) : '';
    setCurrentUrl(resolved);
    setInputUrl(url || '');
    setLoading(!!resolved);
    setBlocked(false);
  }, [url]);

  // Если URL пустой — фокус на адресную строку
  useEffect(() => {
    if (!url) {
      setTimeout(() => addressRef.current?.focus(), 50);
    }
  }, []);

  const navigate = (raw) => {
    const nav = resolveInput(raw);
    if (!nav) return;
    const display = raw.trim();
    setCurrentUrl(nav);
    setInputUrl(display);
    setLoading(true);
    setBlocked(false);
  };

  const handleIframeLoad = () => {
    clearTimeout(loadTimerRef.current);
    setLoading(false);
    // Определяем X-Frame-Options блок: если после загрузки iframe показывает about:blank
    try {
      const loc = iframeRef.current?.contentDocument?.location?.href;
      setBlocked(loc === 'about:blank');
    } catch {
      // Cross-origin — страница загружена нормально
      setBlocked(false);
    }
  };

  const handleIframeError = () => {
    clearTimeout(loadTimerRef.current);
    setLoading(false);
    setBlocked(true);
  };

  const refresh = () => {
    setLoading(true);
    setBlocked(false);
    // Перезагружаем iframe через сброс src
    const src = currentUrl;
    setCurrentUrl('');
    requestAnimationFrame(() => setCurrentUrl(src));
  };

  return (
    <div className="browser-view">

      {/* Тулбар */}
      <div className="browser-toolbar">
        <button
          className="browser-btn"
          onClick={() => iframeRef.current?.contentWindow?.history.back()}
          title="Назад"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
        <button
          className="browser-btn"
          onClick={() => iframeRef.current?.contentWindow?.history.forward()}
          title="Вперёд"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </button>
        <button
          className="browser-btn"
          onClick={refresh}
          title="Обновить"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="23 4 23 10 17 10"/>
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
          </svg>
        </button>

        <input
          ref={addressRef}
          className="browser-address"
          value={inputUrl}
          onChange={(e) => setInputUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && navigate(inputUrl)}
          onFocus={(e) => e.target.select()}
          placeholder="Поиск или адрес сайта..."
          spellCheck={false}
        />

        <a
          className="browser-btn browser-btn--external"
          href={currentUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Открыть в системном браузере"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
            <polyline points="15 3 21 3 21 9"/>
            <line x1="10" y1="14" x2="21" y2="3"/>
          </svg>
        </a>
      </div>

      {/* Полоса загрузки */}
      {loading && <div className="browser-progress" />}

      {/* Заблокировано X-Frame-Options */}
      {blocked && !loading && (
        <div className="browser-blocked">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#666" strokeWidth="1.5">
            <circle cx="12" cy="12" r="10"/>
            <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
          </svg>
          <p>Сайт запрещает встроенный просмотр</p>
          <a
            className="browser-blocked-link"
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Открыть в браузере →
          </a>
        </div>
      )}

      {/* Iframe */}
      {currentUrl && (
        <iframe
          ref={iframeRef}
          key={currentUrl}
          src={currentUrl}
          className={`browser-frame ${blocked ? 'browser-frame--hidden' : ''}`}
          onLoad={handleIframeLoad}
          onError={handleIframeError}
          title="Browser"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
        />
      )}
    </div>
  );
}
