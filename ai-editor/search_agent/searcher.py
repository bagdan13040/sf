"""
Web search and page fetching with resilient fallbacks.
"""

import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import quote_plus, unquote, urlparse

import requests
from bs4 import BeautifulSoup

from config import FETCH_HEADERS, FETCH_TIMEOUT, MAX_PAGES

_DDG_HTML_URL = "https://duckduckgo.com/html/?q={query}"
_JINA_PREFIX = "https://r.jina.ai/http://"


def _clean_url(url: str) -> str:
    if not url:
        return ""
    u = url.strip()
    if u.startswith("//"):
        u = "https:" + u
    if u.startswith("http://") or u.startswith("https://"):
        pass
    else:
        return ""

    # DuckDuckGo redirect links often look like /l/?uddg=<encoded>
    parsed = urlparse(u)
    if parsed.netloc.endswith("duckduckgo.com") and parsed.path.startswith("/l/"):
        m = re.search(r"(?:^|&)uddg=([^&]+)", parsed.query)
        if m:
            target = unquote(m.group(1))
            if target.startswith("http://") or target.startswith("https://"):
                return target
    return u


def _dedupe(results: list[dict], max_results: int) -> list[dict]:
    out = []
    seen = set()
    for r in results:
        url = _clean_url(r.get("url", ""))
        if not url or url in seen:
            continue
        seen.add(url)
        out.append({
            "title": (r.get("title") or "").strip() or url,
            "url": url,
            "snippet": (r.get("snippet") or "").strip(),
        })
        if len(out) >= max_results:
            break
    return out


def _search_ddgs(query: str, max_results: int) -> list[dict]:
    try:
        from ddgs import DDGS
    except Exception as e:
        raise RuntimeError(f"ddgs package unavailable: {e}")

    rows = []
    with DDGS() as ddgs:
        for r in ddgs.text(query, max_results=max_results, region="wt-wt", safesearch="moderate"):
            rows.append({
                "title": r.get("title", ""),
                "url": r.get("href", ""),
                "snippet": r.get("body", ""),
            })
    return rows


def _search_ddg_html(query: str, max_results: int) -> list[dict]:
    url = _DDG_HTML_URL.format(query=quote_plus(query))
    resp = requests.get(url, headers=FETCH_HEADERS, timeout=FETCH_TIMEOUT, allow_redirects=True)
    resp.raise_for_status()

    soup = BeautifulSoup(resp.text, "html.parser")
    rows = []

    # New and old layouts
    for a in soup.select("a.result__a, a[data-testid='result-title-a']"):
        href = a.get("href") or ""
        title = a.get_text(" ", strip=True)
        snippet = ""

        # try sibling snippet blocks
        parent = a.find_parent()
        if parent:
            sn = parent.select_one(".result__snippet") or parent.select_one("[data-result='snippet']")
            if sn:
                snippet = sn.get_text(" ", strip=True)

        rows.append({"title": title, "url": href, "snippet": snippet})
        if len(rows) >= max_results * 2:
            break

    return rows


def search(query: str, max_results: int = MAX_PAGES) -> list[dict]:
    """Searches the web and returns [{title,url,snippet}]."""
    q = (query or "").strip()
    if not q:
        return []

    results = []

    # Strategy 1: ddgs API
    try:
        results = _search_ddgs(q, max_results)
    except Exception as e:
        print(f"  [search] ddgs failed: {e}")

    # Strategy 2: DDG HTML fallback
    if not results:
        try:
            results = _search_ddg_html(q, max_results)
        except Exception as e:
            print(f"  [search] duckduckgo html failed: {e}")

    return _dedupe(results, max_results)


def _fetch_direct(url: str) -> str | None:
    try:
        resp = requests.get(url, headers=FETCH_HEADERS, timeout=FETCH_TIMEOUT, allow_redirects=True)
        resp.raise_for_status()
        resp.encoding = resp.apparent_encoding
        return resp.text
    except Exception:
        return None


def _fetch_via_jina(url: str) -> str | None:
    try:
        clean = _clean_url(url)
        if not clean:
            return None
        if clean.startswith("https://"):
            clean = clean[len("https://"):]
        elif clean.startswith("http://"):
            clean = clean[len("http://"):]
        proxy_url = _JINA_PREFIX + clean
        resp = requests.get(proxy_url, headers=FETCH_HEADERS, timeout=FETCH_TIMEOUT + 5, allow_redirects=True)
        resp.raise_for_status()
        text = resp.text or ""
        return text if len(text.strip()) > 200 else None
    except Exception:
        return None


def fetch_page(url: str) -> str | None:
    """Fetches page content with direct + jina fallback."""
    html = _fetch_direct(url)
    if html and len(html) > 400:
        return html
    return _fetch_via_jina(url)


def fetch_all(results: list[dict]) -> list[dict]:
    """Fetches pages for each search result in parallel."""
    if not results:
        return results

    out = [dict(r) for r in results]

    with ThreadPoolExecutor(max_workers=min(8, max(2, len(out)))) as ex:
        fut_map = {ex.submit(fetch_page, r.get("url", "")): i for i, r in enumerate(out)}
        for fut in as_completed(fut_map):
            i = fut_map[fut]
            try:
                out[i]["html"] = fut.result()
            except Exception:
                out[i]["html"] = None

    return out
