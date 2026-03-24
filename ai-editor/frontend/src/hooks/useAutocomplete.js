import { useState, useRef, useCallback, useEffect } from 'react';
import { autocompleteAPI } from '../api/client';

const MAX_BEFORE = 1500;
const MAX_AFTER = 500;
const MAX_CHARS = 160;
const MIN_SHOW_CHARS = 2;

const API_BASE = 'http://localhost:5000/api';

const isProbablyCode = (text) => {
  if (!text) return false;
  const sample = text.slice(-400);
  const hits = [
    /[{};]/,
    /\b(function|class|const|let|var|return|import|from|def|class)\b/,
    /=>/,
    /<\/?[A-Za-z]/,
  ];
  return hits.some((re) => re.test(sample));
};

const trimOverlap = (textBefore, completion) => {
  if (!completion) return '';
  const tail = textBefore.slice(-200);
  const maxK = Math.min(tail.length, completion.length);
  for (let k = maxK; k > 0; k -= 1) {
    if (tail.endsWith(completion.slice(0, k))) return completion.slice(k);
  }
  return completion;
};

const trimOverlapAfter = (textAfter, completion) => {
  if (!completion || !textAfter) return completion;
  const maxK = Math.min(textAfter.length, completion.length);
  for (let k = maxK; k > 0; k -= 1) {
    if (completion.endsWith(textAfter.slice(0, k))) return completion.slice(0, -k);
  }
  return completion;
};

const isLowValue = (text, fileType) => {
  const s = (text || '').trim();
  if (!s || s.length < MIN_SHOW_CHARS) return true;
  if (/^[\s\.,:;!?"'()\[\]{}<>`~+\-*/\\|_]+$/.test(s)) return true;
  if (fileType !== 'code' && !/[A-Za-zА-Яа-я0-9]/.test(s)) return true;
  if (new Set(s).size === 1) return true;
  return false;
};

const scoreSuggestion = (text, fileType) => {
  const s = (text || '').trim();
  if (!s) return 0;
  let score = 0;
  if (s.length >= 3) score += 1;
  if (/[A-Za-zА-Яа-я0-9]{3,}/.test(s)) score += 1;
  if (/[.!?\n]/.test(s) && fileType !== 'code') score += 0.5;
  if (/[(){}\[\]=;:]/.test(s) && fileType === 'code') score += 0.5;
  return score;
};

export function useAutocomplete({ getContext, language, fileType }) {
  const [suggestion, setSuggestion] = useState(null);

  const debounceRef  = useRef(null);
  const abortRef     = useRef(null);
  const requestIdRef = useRef(0);
  const lastTriggerRef = useRef(0);
  const rejectCacheRef = useRef(new Map());
  const lastRejectRef = useRef(null);

  const cancelPending = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    if (suggestion?.text) {
      const key = `${suggestion.contextKey || ''}`;
      if (key) {
        const cache = rejectCacheRef.current;
        const entry = cache.get(key) || new Set();
        entry.add(suggestion.text);
        cache.set(key, entry);
        if (cache.size > 200) {
          const first = cache.keys().next().value;
          cache.delete(first);
        }
        lastRejectRef.current = { key, text: suggestion.text };
      }
    }
    setSuggestion(null);
    cancelPending();
  }, [cancelPending, suggestion]);

  const accept = useCallback(() => {
    const text = suggestion?.text || '';
    setSuggestion(null);
    return text;
  }, [suggestion]);

  const shouldShow = useCallback((textBefore, textAfter, completion, fileTypeLocal) => {
    if (!completion) return false;
    let cleaned = trimOverlap(textBefore, completion);
    cleaned = trimOverlapAfter(textAfter, cleaned);
    cleaned = cleaned.trim();
    if (!cleaned || isLowValue(cleaned, fileTypeLocal)) return false;
    if (textAfter && textAfter.startsWith(cleaned)) return false;

    const score = scoreSuggestion(cleaned, fileTypeLocal);
    if (score < 1.2) return false;

    const key = `${textBefore.slice(-200)}||${textAfter.slice(0, 120)}||${fileTypeLocal}`;
    const cache = rejectCacheRef.current;
    const entry = cache.get(key);
    if (entry) {
      for (const t of entry) {
        if (cleaned.startsWith(t) || t.startsWith(cleaned)) return false;
      }
    }
    return cleaned;
  }, []);

  const runStream = useCallback(async (payload, signal, onChunk, onDone) => {
    const res = await fetch(`${API_BASE}/autocomplete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let raw = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const chunk = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const line = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        const data = line.slice(6).trim();
        if (!data) continue;
        const evt = JSON.parse(data);
        if (evt.type === 'delta') {
          raw += evt.text || '';
          onChunk(raw);
        } else if (evt.type === 'done') {
          onDone(evt.text || raw);
          return;
        } else if (evt.type === 'error') {
          onDone('');
          return;
        }
      }
    }
  }, []);

  const trigger = useCallback(() => {
    cancelPending();

    const now = Date.now();
    const delta = now - lastTriggerRef.current;
    lastTriggerRef.current = now;
    let debounceMs = 500;
    if (delta < 150) debounceMs = 900;
    else if (delta < 300) debounceMs = 700;
    else if (delta < 600) debounceMs = 550;
    else debounceMs = 400;

    debounceRef.current = setTimeout(async () => {
      const ctx = getContext();
      if (!ctx || !ctx.textBefore.trim()) {
        setSuggestion(null);
        return;
      }

      const textBefore = ctx.textBefore.slice(-MAX_BEFORE);
      const textAfter = (ctx.textAfter || '').slice(0, MAX_AFTER);
      const ft = fileType === 'auto' ? (isProbablyCode(textBefore) ? 'code' : 'text') : (fileType || 'text');

      const id = ++requestIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const payload = {
          text_before: textBefore,
          text_after: textAfter,
          language: language || '',
          file_type: ft,
          stream: true,
          max_chars: MAX_CHARS,
        };
        let shown = false;
        await runStream(payload, controller.signal, (raw) => {
          if (id !== requestIdRef.current) return;
          const cleaned = shouldShow(textBefore, textAfter, raw, ft);
          if (!cleaned) return;
          shown = true;
          const key = `${textBefore.slice(-200)}||${textAfter.slice(0, 120)}||${ft}`;
          setSuggestion({ text: cleaned.slice(0, MAX_CHARS), requestId: id, contextKey: key });
        }, (finalText) => {
          if (id !== requestIdRef.current) return;
          const cleaned = shouldShow(textBefore, textAfter, finalText, ft);
          if (!cleaned) {
            setSuggestion(null);
            return;
          }
          const key = `${textBefore.slice(-200)}||${textAfter.slice(0, 120)}||${ft}`;
          setSuggestion({ text: cleaned.slice(0, MAX_CHARS), requestId: id, contextKey: key });
        });

        if (!shown) {
          const res = await autocompleteAPI.getCompletion(
            textBefore,
            textAfter,
            language || '',
            ft,
            controller.signal
          );
          if (id === requestIdRef.current && res.data.completion) {
            const cleaned = shouldShow(textBefore, textAfter, res.data.completion, ft);
            if (cleaned) {
              const key = `${textBefore.slice(-200)}||${textAfter.slice(0, 120)}||${ft}`;
              setSuggestion({ text: cleaned.slice(0, MAX_CHARS), requestId: id, contextKey: key });
            }
          }
        }
      } catch {
        // Aborted or network error — ignore
      }
    }, debounceMs);
  }, [getContext, language, fileType, cancelPending, runStream, shouldShow]);

  useEffect(() => {
    return () => cancelPending();
  }, [cancelPending]);

  return { suggestion, trigger, accept, dismiss };
}
