"""
Генерация ответа через OpenRouter (xiaomi/mimo-v2-flash).
"""

import os
from openai import OpenAI

OPENROUTER_KEY = os.getenv("OPENROUTER_KEY" )
if not OPENROUTER_KEY:
    raise RuntimeError("OpenRouter key is missing; set OPENROUTER_KEY environment variable")
DEFAULT_MODEL = "xiaomi/mimo-v2-flash"
AVAILABLE_MODELS = {
    "xiaomi/mimo-v2-flash",
    "deepseek/deepseek-v3.2",
    "minimax/minimax-m2.7",
    "z-ai/glm-5",
}


def _chat(messages: list, temperature: float = 1.0, stream: bool = False, model: str = None):
    """
    Отправляет messages в OpenRouter.
    stream=True  → возвращает итератор чанков
    stream=False → возвращает строку-ответ
    """
    client = OpenAI(
        base_url="https://openrouter.ai/api/v1",
        api_key=OPENROUTER_KEY,
    )
    use_model = model if model in AVAILABLE_MODELS else DEFAULT_MODEL
    resp = client.chat.completions.create(
        model=use_model,
        messages=messages,
        temperature=temperature,
        stream=stream,
    )
    if stream:
        return resp
    if not resp.choices:
        return ""
    return resp.choices[0].message.content or ""


def build_messages(query: str, chunks: list = None, system_prompt: str = None, history: list = None) -> list:
    """Собирает список сообщений для API."""
    msgs = []
    if system_prompt and system_prompt.strip():
        msgs.append({"role": "system", "content": system_prompt.strip()})

    if history:
        for m in history:
            role = m.get('role') if isinstance(m, dict) else None
            content = (m.get('content') or '').strip() if isinstance(m, dict) else ''
            if role in ('user', 'assistant', 'system') and content:
                msgs.append({'role': role, 'content': content})

    if chunks:
        msgs.append({"role": "user", "content": build_prompt(query, chunks)})
    else:
        msgs.append({"role": "user", "content": f"Ответь подробно на вопрос.\n\nВопрос: {query}"})
    return msgs


def build_prompt(query: str, chunks: list) -> str:
    context_parts = []
    for i, chunk in enumerate(chunks, 1):
        context_parts.append(
            f"[{i}] {chunk['title']}\n"
            f"URL: {chunk['url']}\n"
            f"Текст: {chunk['text'][:800]}"
        )
    context = "\n---\n".join(context_parts)

    return (
        f"Ты — поисковый ассистент. Ниже приведены источники из интернета по запросу пользователя.\n"
        f"Используй их как основу для ответа. Если источники не соответствуют запросу или содержат "
        f"нерелевантную информацию — используй собственные знания для правильного ответа.\n\n"
        f"Вопрос: {query}\n\n"
        f"Источники:\n{context}\n\n"
        f"Дай развёрнутый ответ на русском языке. "
        f"В конце укажи использованные источники в формате:\n"
        f"Источники:\n[1] Название — URL"
    )
