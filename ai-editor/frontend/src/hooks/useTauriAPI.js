/**
 * useTauriAPI — управление Flask backend из React
 * Используется только внутри Tauri (не в браузере)
 */

import { useState, useEffect, useCallback } from 'react';

// Проверка что работаем внутри Tauri
export const isTauri = () => typeof window !== 'undefined' && !!window.__TAURI__;

/**
 * Безопасный invoke — работает только в Tauri, иначе возвращает fallback
 */
async function safeInvoke(command, args = {}, fallback = null) {
  if (!isTauri()) return fallback;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke(command, args);
}

/**
 * Hook для управления Flask subprocess
 */
export function useTauriAPI() {
  const [flaskReady, setFlaskReady] = useState(!isTauri()); // В браузере всегда ready
  const [flaskError, setFlaskError] = useState(null);
  const [loading, setLoading] = useState(isTauri()); // Загрузка только в Tauri

  // Запустить Flask
  const launchFlask = useCallback(async () => {
    try {
      setLoading(true);
      setFlaskError(null);
      await safeInvoke('launch_flask');
      setFlaskReady(true);
    } catch (e) {
      setFlaskError(e?.toString() || 'Ошибка запуска сервера');
      console.error('[useTauriAPI] Flask launch error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  // Получить статус Flask
  const getFlaskStatus = useCallback(async () => {
    const status = await safeInvoke('get_flask_status', {}, true);
    setFlaskReady(!!status);
    return !!status;
  }, []);

  // Опрашиваем статус Flask при старте (только в Tauri)
  useEffect(() => {
    if (!isTauri()) return;

    let cancelled = false;

    const poll = async () => {
      // Ждём пока Flask будет готов (он запускается в Rust setup())
      for (let i = 0; i < 30; i++) {
        if (cancelled) return;
        try {
          const status = await safeInvoke('get_flask_status', {}, false);
          if (status) {
            setFlaskReady(true);
            setLoading(false);
            return;
          }
        } catch (_) {}
        await new Promise(r => setTimeout(r, 1000));
      }
      if (!cancelled) {
        setFlaskError('Flask сервер не отвечает');
        setLoading(false);
      }
    };

    poll();
    return () => { cancelled = true; };
  }, []);

  return { flaskReady, flaskError, loading, launchFlask, getFlaskStatus };
}
