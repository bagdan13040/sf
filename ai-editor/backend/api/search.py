"""
Search API endpoint.
POST /api/search
  Body: { query, web_search, stream, temperature, system_prompt, model, history }
"""

import json
import os
import sys
from flask import Blueprint, request, jsonify, Response, stream_with_context

search_bp = Blueprint("search", __name__, url_prefix="/api")

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(os.path.dirname(BACKEND_DIR))
SEARCH_AGENT_DIR = os.path.join(PROJECT_ROOT, "search_agent")
if SEARCH_AGENT_DIR not in sys.path:
    sys.path.insert(0, SEARCH_AGENT_DIR)

MAX_HISTORY_MESSAGES = 8
MAX_HISTORY_CHARS = 1200
MAX_SNIPPET_CHARS = 900


def _sanitize_history(raw_history):
    if not isinstance(raw_history, list):
        return []
    cleaned = []
    for m in raw_history:
        if not isinstance(m, dict):
            continue
        role = m.get("role")
        content = (m.get("content") or m.get("text") or "").strip()
        if role not in ("system", "user", "assistant") or not content:
            continue
        cleaned.append({"role": role, "content": content[:MAX_HISTORY_CHARS]})
    return cleaned[-MAX_HISTORY_MESSAGES:]


def _sources_from_results(results):
    out = []
    seen = set()
    for r in results or []:
        url = (r.get("url") or "").strip()
        if not url or url in seen:
            continue
        seen.add(url)
        out.append({
            "title": (r.get("title") or "").strip() or url,
            "url": url,
        })
    return out


def _snippet_chunks(results):
    chunks = []
    for i, r in enumerate(results or []):
        snippet = (r.get("snippet") or "").strip()
        if not snippet:
            continue
        chunks.append({
            "chunk_index": i,
            "title": (r.get("title") or "").strip() or (r.get("url") or ""),
            "url": (r.get("url") or "").strip(),
            "text": snippet[:MAX_SNIPPET_CHARS],
            "score": 0.0,
        })
    return chunks


def _rank_chunks(query, chunks):
    if not chunks:
        return []
    try:
        from retriever import VectorStore
        store = VectorStore()
        store.build(chunks)
        ranked = store.search(query)
        return ranked if ranked else chunks[:6]
    except Exception as e:
        print(f"[search] rank fallback (no vector): {e}")
        return chunks[:6]


def _build_web_context(query):
    from searcher import search, fetch_all
    from parser import parse_and_chunk

    results = search(query)
    sources = _sources_from_results(results)
    if not results:
        return [], sources

    fetched = fetch_all(results)
    chunks = []
    try:
        chunks = parse_and_chunk(fetched)
    except Exception as e:
        print(f"[search] parse_and_chunk failed: {e}")

    if not chunks:
        chunks = _snippet_chunks(results)

    ranked = _rank_chunks(query, chunks)
    return ranked, sources


def _run_pipeline(query, use_web, temperature, system_prompt, model, history):
    from generator import _chat, build_messages

    chunks = []
    sources = []

    if use_web:
        try:
            chunks, sources = _build_web_context(query)
        except Exception as e:
            print(f"[search] web context failed: {e}")
            chunks = []
            sources = []
            use_web = False

    msgs = build_messages(query, chunks if (use_web and chunks) else None, system_prompt or None, history)
    answer = _chat(msgs, temperature=temperature, stream=False, model=model)
    return answer, sources


@search_bp.route("/search", methods=["POST"])
def handle_search():
    data = request.get_json(silent=True) or {}
    query = (data.get("query") or "").strip()
    use_web = bool(data.get("web_search", True))
    do_stream = bool(data.get("stream", False))
    temperature = float(data.get("temperature", 1.0))
    system_prompt = (data.get("system_prompt") or "").strip()
    model = (data.get("model") or "").strip()
    history = _sanitize_history(data.get("history") or [])

    if not query:
        return jsonify({"error": "Empty query"}), 400

    if not do_stream:
        try:
            answer, sources = _run_pipeline(query, use_web, temperature, system_prompt, model, history)
            return jsonify({"answer": answer, "sources": sources})
        except Exception as e:
            # Last resort: generate answer with no web context
            try:
                answer, sources = _run_pipeline(query, False, temperature, system_prompt, model, history)
                return jsonify({"answer": answer, "sources": sources, "warning": str(e)})
            except Exception as e2:
                return jsonify({"error": str(e2)}), 500

    def generate():
        try:
            from generator import _chat, build_messages

            chunks = []
            sources = []
            use_web_local = use_web

            if use_web_local:
                try:
                    chunks, sources = _build_web_context(query)
                    if sources:
                        yield f"data: {json.dumps({'type': 'sources', 'sources': sources})}\n\n"
                except Exception as e:
                    print(f"[search] stream web context failed: {e}")
                    chunks = []
                    sources = []
                    use_web_local = False

            msgs = build_messages(
                query,
                chunks if (use_web_local and chunks) else None,
                system_prompt or None,
                history,
            )
            stream = _chat(msgs, temperature=temperature, stream=True, model=model)
            for chunk in stream:
                delta = chunk.choices[0].delta.content if chunk.choices else None
                if delta:
                    yield f"data: {json.dumps({'type': 'delta', 'text': delta})}\n\n"

            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'text': str(e)})}\n\n"
            yield "data: [DONE]\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )

