"""
Шаг 1: Получение URL через DuckDuckGo (бесплатно, без API ключа)
Шаг 2: Скачивание HTML страниц
"""

import requests
from ddgs import DDGS
from config import FETCH_HEADERS, FETCH_TIMEOUT, MAX_PAGES


def search(query: str, max_results: int = MAX_PAGES) -> list[dict]:
    """Ищет запрос через DuckDuckGo, возвращает список результатов."""
    results = []
    with DDGS() as ddgs:
        for r in ddgs.text(query, max_results=max_results, region="ru-ru"):
            results.append({
                "title":   r.get("title", ""),
                "url":     r.get("href", ""),
                "snippet": r.get("body", ""),
            })
    return results


def fetch_page(url: str) -> str | None:
    """Скачивает HTML страницу. Возвращает текст или None при ошибке."""
    try:
        resp = requests.get(
            url,
            headers=FETCH_HEADERS,
            timeout=FETCH_TIMEOUT,
            allow_redirects=True,
        )
        resp.raise_for_status()
        resp.encoding = resp.apparent_encoding
        return resp.text
    except Exception as e:
        print(f"  [!] Не удалось скачать {url}: {e}")
        return None


def fetch_all(results: list[dict]) -> list[dict]:
    """Скачивает страницы для каждого результата поиска."""
    for r in results:
        print(f"  → Скачиваю: {r['url']}")
        r["html"] = fetch_page(r["url"])
    return results
