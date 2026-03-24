import React, { useState, useRef, useCallback } from 'react';
import { fileAPI } from '../api/client';
import './NewTabPage.css';

export function NewTabPage({ onProjectCreate, projects = [] }) {
  const [creating, setCreating] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const handleCreateProject = useCallback(async () => {
    const trimmed = projectName.trim();
    if (!trimmed) {
      setError('Введите имя проекта');
      return;
    }
    try {
      await fileAPI.createFolder(trimmed);
      setProjectName('');
      setCreating(false);
      setError('');
      onProjectCreate?.();
    } catch (e) {
      setError('Ошибка создания проекта: ' + e.message);
    }
  }, [projectName, onProjectCreate]);

  return (
    <div className="new-tab-page">
      <div className="ntp-container">
        <div className="ntp-header">
          <div className="ntp-logo">
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#1a73e8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </div>
          <h1 className="ntp-title">AI Редактор</h1>
          <p className="ntp-subtitle">Создайте проект или откройте существующий</p>
        </div>

        <div className="ntp-actions">
          {!creating ? (
            <button
              className="ntp-btn ntp-btn--primary"
              onClick={() => { setCreating(true); setTimeout(() => inputRef.current?.focus(), 50); }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14M5 12h14"/>
              </svg>
              Создать новый проект
            </button>
          ) : (
            <div className="ntp-create-form">
              <input
                ref={inputRef}
                type="text"
                className="ntp-input"
                placeholder="Имя проекта"
                value={projectName}
                onChange={(e) => { setProjectName(e.target.value); setError(''); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateProject();
                  if (e.key === 'Escape') setCreating(false);
                }}
              />
              <div className="ntp-form-actions">
                <button className="ntp-btn ntp-btn--small ntp-btn--primary" onClick={handleCreateProject}>
                  Создать
                </button>
                <button className="ntp-btn ntp-btn--small" onClick={() => setCreating(false)}>
                  Отмена
                </button>
              </div>
              {error && <div className="ntp-error">{error}</div>}
            </div>
          )}
        </div>

        {projects.length > 0 && (
          <div className="ntp-projects">
            <h2 className="ntp-projects-title">Ваши проекты</h2>
            <ul className="ntp-projects-list">
              {projects.map((p) => (
                <li key={p.path} className="ntp-project-item">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.293a1 1 0 0 1 .707.293l.707.707H13A1.5 1.5 0 0 1 14.5 4v1H1.5V3z" fill="#c4a35a"/>
                    <path d="M1.5 5.5h13A.5.5 0 0 1 15 6v7A1.5 1.5 0 0 1 13.5 14.5h-11A1.5 1.5 0 0 1 1 13V6a.5.5 0 0 1 .5-.5z" fill="#dcb67a"/>
                  </svg>
                  <span>{p.name}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="ntp-help">
          <h2>Справка</h2>
          <ul>
            <li>Откройте папку слева чтобы видеть её содержимое</li>
            <li>Используйте <strong>+</strong> рядом с именем папки чтобы создавать файлы</li>
            <li>Поддерживаются: .txt, .md, .json, .html, .css, .js, .py, .xlsx, .pdf и другие</li>
            <li>Текстовые файлы будут отображаться с подсветкой синтаксиса</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
