"""
AI-автодополнение через OpenRouter.
POST /api/autocomplete
"""

import sys
import os
import json

from flask import Blueprint, request, jsonify, Response, stream_with_context

autocomplete_bp = Blueprint('autocomplete', __name__, url_prefix='/api')

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(os.path.dirname(BACKEND_DIR))
SEARCH_AGENT_DIR = os.path.join(PROJECT_ROOT, 'search_agent')
if SEARCH_AGENT_DIR not in sys.path:
    sys.path.insert(0, SEARCH_AGENT_DIR)

SYSTEM_PROMPT_CODE = (
    "You are an inline code autocomplete engine. "
    "You receive the code before and after the cursor. "
    "Return ONLY the completion text that should be inserted at the cursor position. "
    "Do NOT repeat any of the text before or after the cursor. "
    "Keep completions short: 1-2 lines maximum. "
    "Do NOT include explanations, markdown formatting, or code fences. "
    "If there is nothing meaningful to complete, return an empty string."
)

SYSTEM_PROMPT_TEXT = (
    "You are an inline text autocomplete engine. "
    "You receive the text before and after the cursor. "
    "Return ONLY the completion text that should be inserted at the cursor position. "
    "Do NOT repeat any of the text before or after the cursor. "
    "Keep completions short: 1 sentence maximum. "
    "Do NOT include explanations or markdown formatting. "
    "If there is nothing meaningful to complete, return an empty string."
)


def _strip_code_fences(text: str) -> str:
    if not text:
        return ""
    if text.strip().startswith("```"):
        lines = [l for l in text.split("\n") if not l.strip().startswith("```")]
        return "\n".join(lines).strip()
    return text


def _trim_overlap(text_before: str, completion: str) -> str:
    if not completion:
        return ""
    tail = text_before[-200:]
    max_k = min(len(tail), len(completion))
    for k in range(max_k, 0, -1):
        if tail.endswith(completion[:k]):
            return completion[k:]
    return completion


def _trim_overlap_after(text_after: str, completion: str) -> str:
    if not completion or not text_after:
        return completion
    max_k = min(len(text_after), len(completion))
    for k in range(max_k, 0, -1):
        if completion.endswith(text_after[:k]):
            return completion[:-k]
    return completion


def _is_low_value(text: str, file_type: str) -> bool:
    s = (text or "").strip()
    if not s:
        return True
    if len(s) < 2:
        return True
    if all(ch in ".,:;!?\"'()[]{}<>`~+-=*/\\|_" for ch in s):
        return True
    if file_type != "code" and not any(ch.isalnum() for ch in s):
        return True
    if len(set(s)) == 1:
        return True
    return False


def _sanitize_completion(text_before: str, text_after: str, completion: str, file_type: str) -> str:
    completion = _strip_code_fences((completion or "").strip())
    completion = _trim_overlap(text_before, completion)
    completion = _trim_overlap_after(text_after, completion)
    completion = completion.strip()
    if _is_low_value(completion, file_type):
        return ""
    return completion


@autocomplete_bp.route('/autocomplete', methods=['POST'])
def handle_autocomplete():
    data = request.get_json(silent=True) or {}
    text_before = data.get('text_before', '')
    text_after = data.get('text_after', '')
    language = data.get('language', '')
    file_type = data.get('file_type', 'text')
    do_stream = bool(data.get('stream', False))
    max_chars = int(data.get('max_chars', 160 if file_type == 'code' else 200))

    if not text_before.strip():
        return jsonify({'completion': ''})

    system_prompt = SYSTEM_PROMPT_CODE if file_type == 'code' else SYSTEM_PROMPT_TEXT

    user_content = f"[CODE BEFORE CURSOR]\n{text_before[-1500:]}"
    if text_after.strip():
        user_content += f"\n[CODE AFTER CURSOR]\n{text_after[:500]}"
    if language:
        user_content = f"Language: {language}\n{user_content}"

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_content},
    ]

    if not do_stream:
        try:
            from generator import _chat
            completion = _chat(messages, temperature=0.2, stream=False)
            completion = _sanitize_completion(text_before, text_after, completion, file_type)
            if completion:
                completion = completion[:max_chars]
            return jsonify({'completion': completion})
        except Exception as e:
            return jsonify({'completion': '', 'error': str(e)}), 200

    def generate():
        try:
            from generator import _chat
            stream = _chat(messages, temperature=0.2, stream=True)
            raw = ""
            for chunk in stream:
                delta = chunk.choices[0].delta.content if chunk.choices else None
                if not delta:
                    continue
                raw += delta
                if len(raw) > max_chars * 2:
                    raw = raw[: max_chars * 2]
                yield f"data: {{\"type\":\"delta\",\"text\":{json.dumps(delta)}}}\n\n"
            final = _sanitize_completion(text_before, text_after, raw, file_type)
            if final:
                final = final[:max_chars]
            yield f"data: {{\"type\":\"done\",\"text\":{json.dumps(final)}}}\n\n"
        except Exception as e:
            yield f"data: {{\"type\":\"error\",\"text\":{json.dumps(str(e))}}}\n\n"
            yield "data: {\"type\":\"done\",\"text\":\"\"}\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype='text/event-stream',
        headers={'Cache-Control': 'no-cache'}
    )
