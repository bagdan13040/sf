"""
Шаг 3: Парсинг HTML → чистый текст
Шаг 4: Разбивка на чанки с перекрытием
"""

import re
from bs4 import BeautifulSoup
from config import CHUNK_SIZE, CHUNK_OVERLAP


def parse_html(html: str, url: str = "", title: str = "") -> dict | None:
    """Извлекает основной текст из HTML страницы."""
    if not html:
        return None

    soup = BeautifulSoup(html, "html.parser")

    # Удаляем мусор
    for tag in soup(["script", "style", "noscript", "header",
                     "footer", "nav", "aside", "form", "iframe"]):
        tag.decompose()

    # Пробуем взять основной контент
    main = (
        soup.find("article") or
        soup.find("main") or
        soup.find("div", {"id": re.compile(r"content|main|article", re.I)}) or
        soup.find("div", {"class": re.compile(r"content|main|article|post", re.I)}) or
        soup.body
    )

    text = (main or soup).get_text(separator="\n", strip=True)

    # Убираем пустые строки
    lines = [l.strip() for l in text.splitlines() if len(l.strip()) > 30]
    text = "\n".join(lines)

    if len(text) < 100:
        return None

    return {
        "url":   url,
        "title": title,
        "text":  text,
    }


def chunk_text(text: str, url: str, title: str) -> list[dict]:
    """Разбивает текст на чанки слов с перекрытием."""
    words = text.split()
    chunks = []
    i = 0
    idx = 0

    while i < len(words):
        chunk_words = words[i : i + CHUNK_SIZE]
        chunk_text  = " ".join(chunk_words)
        chunks.append({
            "chunk_index": idx,
            "text":        chunk_text,
            "url":         url,
            "title":       title,
        })
        i  += CHUNK_SIZE - CHUNK_OVERLAP
        idx += 1

    return chunks


def parse_and_chunk(results: list[dict]) -> list[dict]:
    """Парсит страницы и возвращает все чанки со всех страниц."""
    all_chunks = []

    for r in results:
        parsed = parse_html(r.get("html", ""), r["url"], r["title"])
        if not parsed:
            print(f"  [!] Пустой контент: {r['url']}")
            continue

        chunks = chunk_text(parsed["text"], parsed["url"], parsed["title"])
        all_chunks.extend(chunks)
        print(f"  ✓ {r['title'][:50]}  → {len(chunks)} чанков")

    return all_chunks
