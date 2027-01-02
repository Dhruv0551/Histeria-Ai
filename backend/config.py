from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parent
_ROOT_DIR = _BACKEND_DIR.parent


def _resolve_env_files() -> tuple[str, ...]:
    candidates = (_ROOT_DIR / ".env", _BACKEND_DIR / ".env")
    return tuple(str(path) for path in candidates if path.exists())


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_resolve_env_files() or (str(_BACKEND_DIR / ".env"),),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "Histeria-AI Backend"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    debug: bool = False
    port: int = 8000
    allowed_origins: str = (
        "https://histeria-ai.vercel.app,"
        "https://histeria-ai.onrender.com,"
        "http://localhost:5173,"
        "http://127.0.0.1:5173,"
        "http://localhost:3000,"
        "http://127.0.0.1:3000,"
        "http://localhost:8000"
    )

    # LLM & Search providers
    groq_api_key: str = ""
    tavily_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_classifier_model: str = "openai/gpt-oss-20b"
    groq_research_model: str | None = None
    groq_synthesizer_model: str = "openai/gpt-oss-20b"
    groq_vision_model: str = "meta-llama/llama-4-scout-17b-16e-instruct"

    # Database (PostgreSQL via asyncpg)
    database_url: str = "postgresql+asyncpg://histeria:histeria@localhost:5432/histeria"
    db_echo: bool = False
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_connect_timeout_seconds: float = 5.0

    # Redis (rate limiting, concurrency locks, TTL cache)
    redis_url: str = "redis://localhost:6379/0"
    redis_connect_timeout_seconds: float = 3.0

    # Supabase Auth (Email/Password + Google & GitHub OAuth)
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_jwt_secret: str = ""
    supabase_jwt_audience: str = "authenticated"
    auth_cookie_secure: bool = False
    demo_cookie_secret: str = Field(
        default="change-me-in-production-demo-secret",
        description="Secret used to sign anonymous demo identity cookies.",
    )

    # Quotas, Rate Limits & Context Boundaries
    demo_daily_limit: int = 3
    demo_ip_daily_limit: int = 8
    demo_burst_seconds: int = 20
    demo_max_prompt_chars: int = 1000
    demo_max_search_calls: int = 2

    user_daily_limit: int = 5
    user_doc_daily_limit: int = 2
    user_burst_per_minute: int = 2
    user_max_concurrent_streams: int = 1
    user_max_prompt_chars: int = 4000
    user_daily_token_limit: int = 100_000
    user_max_search_calls: int = 5
    max_total_pdf_pages: int = 25

    @property
    def resolved_research_model(self) -> str:
        return (self.groq_research_model or self.groq_model).strip()

    @property
    def groq_configured(self) -> bool:
        key = self.groq_api_key.strip()
        return bool(key and key != "MISSING_GROQ_API_KEY" and not key.startswith("gsk_your_"))

    @property
    def tavily_configured(self) -> bool:
        key = self.tavily_api_key.strip()
        return bool(key and not key.startswith("tvly-your_"))

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url.strip() and (self.supabase_jwt_secret.strip() or self.supabase_anon_key.strip()))

    @property
    def cors_origins(self) -> list[str]:
        origins: list[str] = []
        for item in self.allowed_origins.split(","):
            cleaned = item.strip().rstrip("/")
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
        return origins

    @property
    def async_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+asyncpg://", 1)
        if url.startswith("postgresql://") and "+asyncpg" not in url:
            return url.replace("postgresql://", "postgresql+asyncpg://", 1)
        return url


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
