import os
import sys
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import httpx
import jwt
from fastapi import HTTPException
from httpx import ASGITransport

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import auth  # noqa: E402
from config import Settings  # noqa: E402
from controllers import format_conversation_history, format_report_markdown  # noqa: E402
import database  # noqa: E402
from db_models import Message, Thread, User  # noqa: E402
from main import app  # noqa: E402
from routes_threads import generate_thread_title  # noqa: E402
from schemas import ResponseFormat, Source  # noqa: E402
from sqlalchemy import delete, select  # noqa: E402

TEST_JWT_SECRET = "unit-test-supabase-jwt-secret-key-32-bytes"


def _make_hs256_token(
    *,
    sub: str,
    email: str,
    provider: str = "email",
    user_metadata: dict | None = None,
    exp_delta: timedelta = timedelta(hours=1),
    secret: str = TEST_JWT_SECRET,
) -> str:
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "exp": datetime.now(timezone.utc) + exp_delta,
        "app_metadata": {"provider": provider, "providers": [provider]},
        "user_metadata": user_metadata or {},
    }
    return jwt.encode(payload, secret, algorithm="HS256")


class TestAuthHelpers(unittest.TestCase):
    def _mock_settings(self):
        return Settings(
            _env_file=None,
            supabase_url="https://demo.supabase.co",
            supabase_jwt_secret=TEST_JWT_SECRET,
            supabase_jwt_audience="authenticated",
        )

    def test_verify_valid_hs256_jwt(self):
        token = _make_hs256_token(sub="uid-123", email="dev@example.com", provider="github")
        with patch.object(auth, "get_settings", return_value=self._mock_settings()):
            claims = auth.verify_supabase_jwt(token)
        self.assertEqual(claims["sub"], "uid-123")
        self.assertEqual(auth.resolve_auth_provider(claims), "github")

    def test_verify_expired_jwt_raises_401(self):
        token = _make_hs256_token(
            sub="uid-123",
            email="dev@example.com",
            exp_delta=timedelta(minutes=-5),
        )
        with patch.object(auth, "get_settings", return_value=self._mock_settings()):
            with self.assertRaises(HTTPException) as ctx:
                auth.verify_supabase_jwt(token)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_verify_bad_signature_raises_401(self):
        token = _make_hs256_token(
            sub="uid-123",
            email="dev@example.com",
            secret="wrong-secret-key-not-matching-server-secret",
        )
        with patch.object(auth, "get_settings", return_value=self._mock_settings()):
            with self.assertRaises(HTTPException) as ctx:
                auth.verify_supabase_jwt(token)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_provider_and_profile_extraction_google_github(self):
        google_claims = {
            "app_metadata": {"provider": "google"},
            "user_metadata": {
                "full_name": "Ada Lovelace",
                "picture": "https://lh3.googleusercontent.com/a/ada",
            },
        }
        self.assertEqual(auth.resolve_auth_provider(google_claims), "google")
        self.assertEqual(auth.resolve_display_name(google_claims, "ada@example.com"), "Ada Lovelace")
        self.assertEqual(
            auth.resolve_avatar_url(google_claims),
            "https://lh3.googleusercontent.com/a/ada",
        )

        gh_claims = {
            "app_metadata": {"providers": ["github"]},
            "user_metadata": {"user_name": "octocat", "avatar_url": "https://avatars.githubusercontent.com/u/1"},
        }
        self.assertEqual(auth.resolve_auth_provider(gh_claims), "github")
        self.assertEqual(auth.resolve_display_name(gh_claims, "octo@example.com"), "octocat")


class TestThreadAndHistoryHelpers(unittest.TestCase):
    def test_generate_thread_title_truncates_cleanly(self):
        self.assertEqual(generate_thread_title("   "), "New Research Run")
        self.assertEqual(generate_thread_title("Quick   AI\nquestion"), "Quick AI question")
        long_q = "Compare the latest open-source reasoning language models across benchmarks and inference cost"
        title = generate_thread_title(long_q, max_length=40)
        self.assertTrue(title.endswith("…"))
        self.assertLessEqual(len(title), 41)

    def test_format_conversation_history_includes_summary_and_recent_turns(self):
        history = [
            {"role": "user", "content": "What is LangGraph?"},
            {"role": "assistant", "content": "LangGraph is a stateful agent orchestration library."},
        ]
        formatted = format_conversation_history(history, summary="User is evaluating agent frameworks.")
        self.assertIn("Earlier Conversation Summary", formatted)
        self.assertIn("What is LangGraph?", formatted)
        self.assertIn("LangGraph is a stateful", formatted)

    def test_format_report_markdown(self):
        report = ResponseFormat(
            answer="Summary text.",
            key_points=["Point A"],
            sources=[Source(title="Example", url="https://example.com", relevance="Primary")],
            limitations=["Limited window"],
        )
        md = format_report_markdown(report)
        self.assertIn("Summary text.", md)
        self.assertIn("### Key Points", md)
        self.assertIn("[Example](https://example.com)", md)
        self.assertIn("### Limitations", md)


class TestThreadsPostgresIntegration(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        cls.db_url = os.getenv(
            "TEST_DATABASE_URL",
            os.getenv("DATABASE_URL", ""),
        )
        if not cls.db_url:
            raise unittest.SkipTest("Set TEST_DATABASE_URL to run live Postgres integration tests.")

        cls.settings = Settings(
            _env_file=None,
            database_url=cls.db_url,
            supabase_url="https://demo.supabase.co",
            supabase_jwt_secret=TEST_JWT_SECRET,
            supabase_jwt_audience="authenticated",
        )

    async def asyncSetUp(self):
        database._engine = None
        database._session_factory = None
        self.suffix = uuid.uuid4().hex[:8]
        self.email_a = f"phase2-a-{self.suffix}@example.com"
        self.email_b = f"phase2-b-{self.suffix}@example.com"
        self.token_a = _make_hs256_token(
            sub=f"sub-a-{self.suffix}",
            email=self.email_a,
            provider="google",
            user_metadata={"full_name": "Alice Test"},
        )
        self.token_b = _make_hs256_token(
            sub=f"sub-b-{self.suffix}",
            email=self.email_b,
            provider="github",
            user_metadata={"user_name": "bob-test"},
        )

    async def asyncTearDown(self):
        with patch("database.get_settings", return_value=self.settings):
            factory = database.get_session_factory()
            async with factory() as db:
                await db.execute(delete(User).where(User.email.in_([self.email_a, self.email_b])))
                await db.commit()
            await database.close_database()

    async def test_auth_me_crud_import_and_isolation(self):
        headers_a = {"Authorization": f"Bearer {self.token_a}"}
        headers_b = {"Authorization": f"Bearer {self.token_b}"}

        with (
            patch("database.get_settings", return_value=self.settings),
            patch.object(auth, "get_settings", return_value=self.settings),
        ):
            async with httpx.AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                # /auth/me provisions User A with Google provider
                me_a = await client.get("/auth/me", headers=headers_a)
                self.assertEqual(me_a.status_code, 200)
                self.assertEqual(me_a.json()["auth_provider"], "google")
                self.assertEqual(me_a.json()["display_name"], "Alice Test")

                # /auth/me provisions User B with GitHub provider
                me_b = await client.get("/auth/me", headers=headers_b)
                self.assertEqual(me_b.status_code, 200)
                self.assertEqual(me_b.json()["auth_provider"], "github")

                # Create thread as User A
                created = await client.post(
                    "/threads",
                    json={"title": "Quantum Research Run"},
                    headers=headers_a,
                )
                self.assertEqual(created.status_code, 201)
                thread_id = created.json()["id"]

                # Search & list threads as User A
                listing = await client.get("/threads?q=Quantum", headers=headers_a)
                self.assertEqual(listing.status_code, 200)
                self.assertEqual(listing.json()["total"], 1)

                # User B gets 404 accessing/mutating/deleting User A's thread
                self.assertEqual((await client.get(f"/threads/{thread_id}", headers=headers_b)).status_code, 404)
                self.assertEqual(
                    (await client.patch(f"/threads/{thread_id}", json={"title": "Hijack"}, headers=headers_b)).status_code,
                    404,
                )
                self.assertEqual((await client.delete(f"/threads/{thread_id}", headers=headers_b)).status_code, 404)

                # Rename & archive as User A
                patched = await client.patch(
                    f"/threads/{thread_id}",
                    json={"title": "Renamed Run", "is_archived": True},
                    headers=headers_a,
                )
                self.assertEqual(patched.status_code, 200)
                self.assertEqual(patched.json()["title"], "Renamed Run")
                self.assertTrue(patched.json()["is_archived"])

                # Hidden from default list when archived, shown with include_archived=true
                self.assertEqual((await client.get("/threads", headers=headers_a)).json()["total"], 0)
                self.assertEqual(
                    (await client.get("/threads?include_archived=true", headers=headers_a)).json()["total"],
                    1,
                )

                # Import demo session into User A's account
                imported = await client.post(
                    "/threads/import",
                    json={
                        "messages": [
                            {"role": "user", "content": "Demo question about fusion"},
                            {
                                "role": "assistant",
                                "content": "Fusion update summary",
                                "report_json": {
                                    "answer": "Fusion update summary",
                                    "key_points": [],
                                    "sources": [],
                                    "limitations": [],
                                },
                            },
                        ]
                    },
                    headers=headers_a,
                )
                self.assertEqual(imported.status_code, 201)
                self.assertEqual(len(imported.json()["messages"]), 2)
                self.assertIn("Demo question", imported.json()["title"])

                # Verify User A cannot hijack or query User B's thread via POST /query
                bad_query = await client.post(
                    "/query",
                    json={"query": "Leak check", "thread_id": thread_id},
                    headers=headers_b,
                )
                self.assertEqual(bad_query.status_code, 404)

                # Delete thread as User A
                deleted = await client.delete(f"/threads/{thread_id}", headers=headers_a)
                self.assertEqual(deleted.status_code, 204)
                self.assertEqual((await client.get(f"/threads/{thread_id}", headers=headers_a)).status_code, 404)


if __name__ == "__main__":
    unittest.main()
