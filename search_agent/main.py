"""
CLI точка входа. Запуск:
    python main.py
    python main.py "твой запрос"
"""

import sys
import io

# Принудительно UTF-8 на Windows
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")

from searcher  import search, fetch_all
from parser    import parse_and_chunk
from retriever import VectorStore
from generator import stream_answer


BANNER = """
============================================
         AI Search Agent  v0.1
  DuckDuckGo + sentence-transformers
  FAISS + OpenRouter (mimo-v2-flash)
============================================
Введи 'q' или 'exit' для выхода.
"""


def run(query: str) -> None:
    print(f"\n[?] Запрос: {query}\n")

    # 1. Поиск URL
    print("-- [1/4] Поиск в DuckDuckGo...")
    results = search(query)
    if not results:
        print("[!] Ничего не найдено. Попробуй другой запрос.")
        return
    for r in results:
        print(f"   * {r['title'][:60]}  ({r['url'][:60]})")

    # 2. Скачивание страниц
    print(f"\n-- [2/4] Скачивание {len(results)} страниц...")
    results = fetch_all(results)

    # 3. Парсинг и чанкинг
    print("\n-- [3/4] Парсинг и разбивка на чанки...")
    chunks = parse_and_chunk(results)
    if not chunks:
        print("[!] Не удалось извлечь текст со страниц.")
        return
    print(f"   Итого чанков: {len(chunks)}")

    # 4. Эмбеддинги + поиск + генерация
    print("\n-- [4/4] Эмбеддинги и поиск релевантных чанков...")
    store = VectorStore()
    store.build(chunks)
    top_chunks = store.search(query)

    # 5. Стриминг ответа
    stream_answer(query, top_chunks)


def main() -> None:
    print(BANNER)

    # Запрос из аргументов командной строки
    if len(sys.argv) > 1:
        run(" ".join(sys.argv[1:]))
        return

    # Интерактивный режим
    while True:
        try:
            query = input("\n> Введи запрос: ").strip()
        except (KeyboardInterrupt, EOFError):
            print("\nВыход.")
            break

        if not query:
            continue
        if query.lower() in ("q", "exit", "quit", "выход"):
            print("Выход.")
            break

        run(query)


if __name__ == "__main__":
    main()
