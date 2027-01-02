import contextvars
import ipaddress
import logging
import socket
import time
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup
from config import get_settings
from langchain_core.tools import tool
from tavily import TavilyClient

logger = logging.getLogger(__name__)

_tavily_client: TavilyClient | None = None

_SEARCH_CACHE_TTL_SECONDS = 600  # 10 minutes
_SEARCH_CACHE_MAX_SIZE = 256
_MAX_FETCH_BYTES = 256 * 1024  # 256 KB
_MAX_SCRAPED_CHARS = 3000

_search_cache: dict[str, tuple[float, list[dict]]] = {}
# Use a mutable dict inside ContextVar so increments made in sync worker threads
# (LangChain/LangGraph runs sync tools via thread executors) propagate back to the request.
_search_budget: contextvars.ContextVar[dict[str, int] | None] = contextvars.ContextVar(
    "histeria_search_budget", default=None
)


def reset_search_budget(limit: int) -> None:
    _search_budget.set({"used": 0, "limit": max(0, int(limit))})


def get_search_calls_used() -> int:
    budget = _search_budget.get()
    return int(budget["used"]) if budget else 0


def clear_search_cache() -> None:
    _search_cache.clear()


def _get_tavily() -> TavilyClient:
    global _tavily_client
    if _tavily_client is None:
        tavily_key = get_settings().tavily_api_key.strip()
        _tavily_client = TavilyClient(api_key=tavily_key)
    return _tavily_client


def _cached_search(query: str) -> list[dict]:
    normalized = " ".join(query.lower().split())
    now = time.monotonic()

    cached = _search_cache.get(normalized)
    if cached and cached[0] > now:
        return [dict(item) for item in cached[1]]

    # Evict expired entries first, then oldest if still at capacity
    if len(_search_cache) >= _SEARCH_CACHE_MAX_SIZE:
        expired = [k for k, (exp, _) in _search_cache.items() if exp <= now]
        for k in expired:
            _search_cache.pop(k, None)
        if len(_search_cache) >= _SEARCH_CACHE_MAX_SIZE:
            oldest_key = min(_search_cache, key=lambda k: _search_cache[k][0])
            _search_cache.pop(oldest_key, None)

    tav_client = _get_tavily()
    response = tav_client.search(query)
    results = response.get("results", [])
    top_results = sorted(
        results, key=lambda item: item.get("score") or 0, reverse=True
    )[:5]

    relevant_results = []
    for result in top_results:
        content = result.get("content") or ""
        relevant_results.append(
            {
                "title": result.get("title", ""),
                "summary": content[:400],
                "url": result.get("url", ""),
            }
        )

    _search_cache[normalized] = (now + _SEARCH_CACHE_TTL_SECONDS, relevant_results)
    return [dict(item) for item in relevant_results]


@tool
def search_tool(query: str) -> list:
    """Takes a search query as string and returns top 5 results as a list."""
    settings = get_settings()
    if not settings.tavily_configured:
        logger.warning("TAVILY_API_KEY is not set. Returning informative notice.")
        return [
            {
                "title": "Tavily Search Unavailable",
                "summary": "TAVILY_API_KEY is not configured in backend/.env. Live web search is currently unavailable.",
                "url": "https://tavily.com",
            }
        ]

    budget = _search_budget.get()
    if budget is None:
        budget = {"used": 0, "limit": settings.user_max_search_calls}
        _search_budget.set(budget)

    if budget["used"] >= budget["limit"]:
        logger.info("Search budget reached (%s/%s) for query.", budget["used"], budget["limit"])
        return [
            {
                "title": "Search Budget Reached",
                "summary": f"Per-query web search limit ({budget['limit']}) reached. Synthesize from gathered findings.",
                "url": "",
            }
        ]

    budget["used"] += 1
    try:
        return _cached_search(query)
    except Exception as e:
        logger.error("Tavily search execution failed: %s", e)
        return [
            {
                "title": "Search Error",
                "summary": f"Web search could not be completed: {str(e)}. Please check your TAVILY_API_KEY in backend/.env.",
                "url": "https://tavily.com",
            }
        ]


def _is_public_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_url(url: str) -> bool:
    """Allow only public http/https URLs (blocks SSRF to private, loopback, and metadata IPs)."""
    try:
        parsed = urlparse(url=url.strip())
    except ValueError:
        return False

    if parsed.scheme.lower() not in {"http", "https"}:
        return False
    hostname = parsed.hostname
    if not hostname:
        return False

    lower_host = hostname.lower()
    if lower_host in {"localhost", "localhost.localdomain"} or lower_host.endswith(".local"):
        return False

    # Direct IP literal check before DNS
    try:
        ipaddress.ip_address(hostname)
        return _is_public_ip(hostname)
    except ValueError:
        pass

    try:
        addr_info = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror:
        return False

    if not addr_info:
        return False

    for entry in addr_info:
        ip_addr = entry[4][0]
        if not _is_public_ip(ip_addr):
            return False
    return True


@tool
async def get_data_from_url(url: str) -> str:
    """Takes website url as input and returns extracted text content."""
    if not validate_url(url):
        return "URL blocked: only public http/https urls are allowed."

    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
            async with client.stream("GET", url, headers={"User-Agent": "HisteriaAI/1.0"}) as resp:
                if resp.status_code in {301, 302, 303, 307, 308}:
                    location = resp.headers.get("location", "")
                    return f"Redirect blocked for security ({resp.status_code}) to {location or 'unknown target'}."
                resp.raise_for_status()
                chunks: list[bytes] = []
                total = 0
                async for chunk in resp.aiter_bytes():
                    chunks.append(chunk)
                    total += len(chunk)
                    if total >= _MAX_FETCH_BYTES:
                        break
                raw_html = b"".join(chunks).decode("utf-8", errors="replace")

        soup = BeautifulSoup(raw_html, "html.parser")
        for element in soup(["script", "style", "noscript"]):
            element.decompose()

        return soup.get_text(separator=" ", strip=True)[:_MAX_SCRAPED_CHARS]
    except httpx.RequestError as e:
        return f"Error fetching webpage: {e}"
    except httpx.HTTPStatusError as e:
        return f"HTTP error {e.response.status_code} fetching webpage: {e}"


Tools = [search_tool, get_data_from_url]
