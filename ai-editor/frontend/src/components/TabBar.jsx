import React from 'react';
import './TabBar.css';

const FileIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <path d="M4 1.5A1.5 1.5 0 0 1 5.5 0h5.086a1 1 0 0 1 .707.293l2.914 2.914a1 1 0 0 1 .293.707V14.5A1.5 1.5 0 0 1 13 16H5.5A1.5 1.5 0 0 1 4 14.5v-13z" fill="#519aba" opacity="0.9"/>
    <path d="M10.5 0v3a1 1 0 0 0 1 1h3L10.5 0z" fill="#8fc4d8" opacity="0.7"/>
  </svg>
);

const BrowserIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#89d185" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/>
    <line x1="2" y1="12" x2="22" y2="12"/>
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
  </svg>
);

const ChatIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#5ca6ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/>
    <line x1="21" y1="21" x2="16.65" y2="16.65"/>
  </svg>
);

const NewTabIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#858585" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/>
    <line x1="12" y1="8" x2="12" y2="16"/>
    <line x1="8" y1="12" x2="16" y2="12"/>
  </svg>
);

function TabIcon({ type }) {
  switch (type) {
    case 'browser':  return <BrowserIcon />;
    case 'chat':     return <ChatIcon />;
    case 'new-tab':  return <NewTabIcon />;
    default:         return <FileIcon />;
  }
}

export function TabBar({ tabs, activeTabId, onActivate, onClose, onNewTab }) {
  return (
    <div className="tab-bar">
      {tabs.map(tab => (
        <div
          key={tab.id}
          className={`tab-item ${tab.id === activeTabId ? 'tab-item--active' : ''}`}
          onClick={() => onActivate(tab.id)}
          title={tab.type === 'browser' ? tab.url : tab.type === 'document' ? tab.path : tab.title}
        >
          <span className="tab-item__icon">
            <TabIcon type={tab.type} />
          </span>
          <span className="tab-item__title">
            {tab.title}
            {tab.type === 'chat' && tab.loading && <span className="tab-item__loading" />}
          </span>
          <button
            className="tab-item__close"
            onClick={(e) => { e.stopPropagation(); onClose(tab.id); }}
            title="Закрыть"
          >
            ×
          </button>
        </div>
      ))}

      {/* Кнопка новой вкладки */}
      <button className="tab-new-btn" onClick={onNewTab} title="Новая вкладка (Ctrl+T)">
        +
      </button>
    </div>
  );
}
