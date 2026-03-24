import { useRef, useEffect, useState } from 'react';
import { filesToAttachments } from '../utils/fileContext';
import { MarkdownLite } from '../utils/markdownLite';
import './ChatPage.css';

export function ChatPage({ messages, onSendMessage, loading, searchEnabled, onOpenBrowser, attachments, onAddAttachments, onRemoveAttachment, onAddAttachmentRefs, modelLabel }) {
  const [input, setInput]   = useState('');
  const [dragOver, setDragOver] = useState(false);
  const bottomRef           = useRef(null);
  const textareaRef         = useRef(null);
  const fileInputRef        = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = () => {
    const q = input.trim();
    if (!q || loading) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendMessage(q);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleTextareaInput = (e) => {
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  };

  const handleSourceClick = (s) => {
    const url = s.url || s.link || s.source;
    const title = s.title || url;
    if (onOpenBrowser && url) {
      onOpenBrowser(url, title);
    }
  };

  const handleFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const items = await filesToAttachments(fileList);
    if (items.length > 0 && onAddAttachments) {
      onAddAttachments(items);
    }
  };

  const parseInternal = (e) => {
    const raw = e.dataTransfer?.getData('application/x-aieditor-file')
      || e.dataTransfer?.getData('text/plain');
    if (!raw) return null;
    try {
      const payload = JSON.parse(raw);
      return Array.isArray(payload) ? payload : [payload];
    } catch {
      return null;
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragOver(false);
    const items = parseInternal(e);
    if (items && onAddAttachmentRefs) {
      onAddAttachmentRefs(items);
      return;
    }
    const files = e.dataTransfer?.files;
    await handleFiles(files);
  };

  return (
    <div
      className={`chat-page${dragOver ? ' chat-page--drag' : ''}`}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >

      {/* Заголовок */}
      <div className="chat-header">
        <div className="chat-header-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </div>
        <span>AI Поиск</span>
        <div className="chat-header-right">
          {!searchEnabled && (
            <span className="chat-header-badge">без веб-поиска</span>
          )}
          <span className="chat-header-model">{modelLabel || 'mimo-v2-flash'} · OpenRouter</span>
        </div>
      </div>

      {/* Лента сообщений */}
      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <div className="chat-empty-icon">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
            </div>
            <p>Задай любой вопрос — агент найдёт информацию<br/>в интернете и сформирует ответ</p>
            <div className="chat-hints">
              {['Что такое RAG?', 'Как устроен трансформер?', 'Чем отличается BERT от GPT?'].map(hint => (
                <button key={hint} className="chat-hint" onClick={() => setInput(hint)}>
                  {hint}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`chat-msg chat-msg--${msg.role}`}>
            {msg.role === 'ai' && (
              <div className="chat-msg-avatar">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
              </div>
            )}
            <div className="chat-msg-body">
              <div className="chat-msg-text">{msg.role === 'ai' ? <MarkdownLite text={msg.text} /> : msg.text}</div>
              {msg.sources?.length > 0 && (
                <div className="chat-msg-sources">
                  <div className="chat-sources-label">Источники</div>
                  {msg.sources.map((s, si) => (
                    <button
                      key={si}
                      className="chat-source"
                      onClick={() => handleSourceClick(s)}
                      title={s.url}
                    >
                      <span className="chat-source-num">{si + 1}</span>
                      <span className="chat-source-title">{s.title}</span>
                      <span className="chat-source-host">
                        {(() => { try { return new URL(s.url).hostname; } catch { return s.url; } })()}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="chat-msg chat-msg--ai">
            <div className="chat-msg-avatar">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
            </div>
            <div className="chat-msg-body">
              <div className="chat-typing">
                <span/><span/><span/>
              </div>
              <div className="chat-status-text">
                {searchEnabled ? 'Ищу информацию...' : 'Генерирую ответ...'}
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Поле ввода */}
      <div className="chat-input-wrap">
        <div className="chat-attachments">
          <button className="chat-attach-btn" onClick={() => fileInputRef.current?.click()}>
            Добавить файл
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={async (e) => {
              await handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          {attachments?.length > 0 && (
            <div className="chat-attach-list">
              {attachments.map((a, i) => (
                <div key={`${a.name}-${i}`} className="chat-attach-item">
                  <span className="chat-attach-name" title={a.name}>{a.name}</span>
                  <button className="chat-attach-remove" onClick={() => onRemoveAttachment?.(i)} title="Убрать">✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="chat-input-box">
          <textarea
            ref={textareaRef}
            className="chat-textarea"
            placeholder="Спроси что-нибудь... (Enter — отправить, Shift+Enter — новая строка)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onInput={handleTextareaInput}
            disabled={loading}
            rows={1}
          />
          <button
            className="chat-send-btn"
            onClick={handleSend}
            disabled={!input.trim() || loading}
            title="Отправить"
          >
            {loading ? (
              <span className="chat-send-spinner" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13"/>
                <polygon points="22 2 15 22 11 13 2 9 22 2"/>
              </svg>
            )}
          </button>
        </div>
        <div className="chat-input-hint">
          {searchEnabled
            ? 'DuckDuckGo + FAISS + OpenRouter · ~20-40 сек на ответ'
            : 'OpenRouter (без веб-поиска) · ~5-10 сек на ответ'}
        </div>
      </div>

    </div>
  );
}