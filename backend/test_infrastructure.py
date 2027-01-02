import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from config import Settings  # noqa: E402
from database import Base  # noqa: E402
import db_models  # noqa: F401, E402
import main as backend_main  # noqa: E402


class TestSettingsConfig(unittest.TestCase):
    def test_cors_origins_deduplicates_and_strips_slashes(self):
        cfg = Settings(
            _env_file=None,
            allowed_origins="http://localhost:5173/, http://localhost:5173, https://example.com/ , ",
        )
        self.assertEqual(cfg.cors_origins, ["http://localhost:5173", "https://example.com"])

    def test_async_database_url_normalizes_postgres_schemes(self):
        cfg_short = Settings(_env_file=None, database_url="postgres://u:p@db:5432/app")
        self.assertEqual(cfg_short.async_database_url, "postgresql+asyncpg://u:p@db:5432/app")

        cfg_std = Settings(_env_file=None, database_url="postgresql://u:p@db:5432/app")
        self.assertEqual(cfg_std.async_database_url, "postgresql+asyncpg://u:p@db:5432/app")

        cfg_async = Settings(_env_file=None, database_url="postgresql+asyncpg://u:p@db:5432/app")
        self.assertEqual(cfg_async.async_database_url, "postgresql+asyncpg://u:p@db:5432/app")

    def test_placeholder_keys_not_treated_as_configured(self):
        cfg = Settings(
            _env_file=None,
            groq_api_key="gsk_your_groq_api_key_here",
            tavily_api_key="tvly-your_tavily_api_key_here",
            supabase_url="",
            supabase_jwt_secret="",
        )
        self.assertFalse(cfg.groq_configured)
        self.assertFalse(cfg.tavily_configured)
        self.assertFalse(cfg.supabase_configured)

    def test_quota_defaults(self):
        cfg = Settings(_env_file=None)
        self.assertEqual(cfg.demo_daily_limit, 3)
        self.assertEqual(cfg.user_daily_limit, 5)
        self.assertEqual(cfg.user_doc_daily_limit, 2)


class TestDatabaseMetadata(unittest.TestCase):
    def test_core_tables_registered(self):
        tables = set(Base.metadata.tables.keys())
        self.assertTrue(
            {"users", "threads", "messages", "attachments", "usage_events"}.issubset(tables)
        )


class TestHealthEndpoints(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(backend_main.app)

    def test_health_live_returns_200(self):
        res = self.client.get("/health/live")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ok")

    def test_health_ready_returns_200_when_db_and_redis_ok(self):
        with (
            patch.object(
                backend_main, "check_database_connection", new=AsyncMock(return_value={"ok": True})
            ),
            patch.object(
                backend_main, "check_redis_connection", new=AsyncMock(return_value={"ok": True})
            ),
        ):
            res = self.client.get("/health/ready")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ready")

    def test_health_ready_returns_503_when_dependency_fails(self):
        with (
            patch.object(
                backend_main,
                "check_database_connection",
                new=AsyncMock(return_value={"ok": False, "error": "down"}),
            ),
            patch.object(
                backend_main, "check_redis_connection", new=AsyncMock(return_value={"ok": True})
            ),
        ):
            res = self.client.get("/health/ready")
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.json()["status"], "degraded")


if __name__ == "__main__":
    unittest.main()
