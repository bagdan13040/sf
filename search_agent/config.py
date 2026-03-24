import os
from dotenv import load_dotenv

load_dotenv()

# Embeddings (локальная модель, не требует API ключа)
EMBEDDING_MODEL = os.getenv(
    "EMBEDDING_MODEL",
    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
)

# Chunking
CHUNK_SIZE    = int(os.getenv("CHUNK_SIZE", 300))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", 50))

# RAG
TOP_K     = int(os.getenv("TOP_K", 10))
MAX_PAGES = int(os.getenv("MAX_PAGES", 10))

# Fetch
FETCH_TIMEOUT  = int(os.getenv("FETCH_TIMEOUT", 10))
FETCH_HEADERS  = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    )
}
