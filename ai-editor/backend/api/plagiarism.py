"""
Детектор плагиата через TF-IDF + cosine similarity.
С интеграцией Semantic Scholar для поиска научных работ.
"""

from flask import Blueprint, request, jsonify
import re

plagiarism_bp = Blueprint('plagiarism', __name__, url_prefix='/api')

# Lazy-load heavy deps to avoid blocking app startup.
_sch = None


def _get_sch():
    global _sch
    if _sch is None:
        from semanticscholar import SemanticScholar
        _sch = SemanticScholar()
    return _sch


def _get_vectorizer():
    from sklearn.feature_extraction.text import TfidfVectorizer
    return TfidfVectorizer(analyzer='word', ngram_range=(1, 2), max_features=1000)


def normalize_text(text: str) -> str:
    """Нормализирует текст для анализа."""
    text = text.lower()
    text = re.sub(r'[^\w\s]', ' ', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text


def calculate_similarity(text1: str, text2: str) -> float:
    """Вычисляет cosine similarity между текстами."""
    if not text1 or not text2:
        return 0.0

    norm1 = normalize_text(text1)
    norm2 = normalize_text(text2)

    if len(norm1) < 10 or len(norm2) < 10:
        return 0.0

    try:
        from sklearn.metrics.pairwise import cosine_similarity
        vectorizer = _get_vectorizer()
        vectors = vectorizer.fit_transform([norm1, norm2])
        similarity = cosine_similarity(vectors)[0][1]
        return round(float(similarity) * 100, 2)
    except Exception as e:
        print(f"Ошибка: {e}")
        return 0.0


def get_matching_fragments(text1: str, text2: str, window_size: int = 50) -> list:
    """Находит совпадающие фрагменты."""
    norm1 = normalize_text(text1)
    norm2 = normalize_text(text2)
