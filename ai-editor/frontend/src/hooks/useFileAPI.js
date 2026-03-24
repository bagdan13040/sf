/**
 * useFileAPI — файловые операции через Tauri или HTTP API
 * Автоматически маршрутизирует запросы:
 * - В Tauri → нативные Rust команды
 * - В браузере → HTTP API (Flask)
 */

import { useCallback } from 'react';
import { isTauri } from './useTauriAPI';

async function safeInvoke(command, args = {}) {
  if (!isTauri()) throw new Error('Not in Tauri context');
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke(command, args);
}

/**
 * Hook для работы с файлами документов
 */
export function useFileAPI() {

  /**
   * Получить путь к папке документов (AppData/Roaming/AIEditor/documents)
   */
  const getAppDataDir = useCallback(async () => {
    if (isTauri()) {
      return safeInvoke('get_app_data_dir');
    }
    // В браузере — не изменяем поведение
    return null;
  }, []);

  /**
   * Прочитать документ по абсолютному пути
   */
  const readDocument = useCallback(async (path) => {
    if (isTauri()) {
      return safeInvoke('read_document', { path });
    }
    // Fallback: HTTP API
    const res = await fetch(`/api/documents/${encodeURIComponent(path)}`);
    return res.text();
  }, []);

  /**
   * Записать документ по абсолютному пути
   */
  const writeDocument = useCallback(async (path, content) => {
    if (isTauri()) {
      return safeInvoke('write_document', { path, content });
    }
    // Fallback: HTTP API
    await fetch(`/api/documents/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, content }),
    });
  }, []);

  /**
   * Список документов в папке
   */
  const listDocuments = useCallback(async (dir) => {
    if (isTauri()) {
      return safeInvoke('list_documents', { dir });
    }
    // Fallback: HTTP API
    const res = await fetch('/api/documents/');
    return res.json();
  }, []);

  /**
   * Удалить документ
   */
  const deleteDocument = useCallback(async (path) => {
    if (isTauri()) {
      return safeInvoke('delete_document', { path });
    }
    // Fallback: HTTP API
    await fetch(`/api/documents/${encodeURIComponent(path)}`, { method: 'DELETE' });
  }, []);

  return { getAppDataDir, readDocument, writeDocument, listDocuments, deleteDocument };
}
