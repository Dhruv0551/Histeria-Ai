import os
import sys
import unittest
import uuid
from pathlib import Path
from unittest.mock import MagicMock, patch

import pymupdf
from fastapi import HTTPException
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from config import Settings  # noqa: E402
import context_budget  # noqa: E402
from doc_extractor import count_pdf_pages  # noqa: E402
import main as backend_main  # noqa: E402
import rate_limiter  # noqa: E402
import redis_client  # noqa: E402
import tools  # noqa: E402


class _FakeResponse:
    def __init__(self, usage_metadata=None, response_metadata=None):
        self.usage_metadata = usage_metadata
        self.response_metadata = response_metadata or {}


class TestContextBudget(unittest.TestCase):
    def test_estimate_tokens_and_truncation_modes(self):
        self.assertEqual(context_budget.estimate_tokens(""), 0)
        self.assertGreater(context_budget.estimate_tokens("hello world"), 0)

        long_text = "A" * 500 + "MIDDLE" + "Z" * 500
        clipped, was_cut = context_budget.truncate_to_token_budget(long_text, 60, mode="head_tail")
        self.assertTrue(was_cut)
        self.assertTrue(clipped.startswith("A"))
        self.assertTrue(clipped.endswith("Z"))
        self.assertIn("truncated", clipped)

        head_clipped, head_cut = context_budget.truncate_to_token_budget(long_text, 60, mode="head")
        self.assertTrue(head_cut)
        self.assertTrue(head_clipped.startswith("A"))

    def test_extract_response_usage_and_tracker(self):
        r1 = _FakeResponse(usage_metadata={"input_tokens": 120, "output_tokens": 30, "total_tokens": 150})
        r2 = _FakeResponse(response_metadata={"token_usage": {"prompt_tokens": 80, "completion_tokens": 20}})
        tracker = context_budget.TokenTracker()
        tracker.record_response(r1)
        tracker.record_response(r2)
        self.assertEqual(tracker.prompt_tokens, 200)
        self.assertEqual(tracker.completion_tokens, 50)
        self.assertEqual(tracker.total_tokens, 250)

    def test_build_history_window_flags_truncation_and_summary(self):
        history = [
            {"role": "user" if i % 2 == 0 else "assistant", "content": f"Turn {i}: " + ("detail " * 80)}
            for i in range(10)
        ]
        ctx, truncated, should_summarize = context_budget.build_history_window(
            history, summary="Previous session summary.", max_tokens=500, max_recent=4
        )
        self.assertTrue(truncated)
        self.assertTrue(should_summarize)
        self.assertIn("Earlier Conversation Summary", ctx)
        self.assertIn("Turn 9:", ctx)


class TestWebToolHardening(unittest.TestCase):
    def setUp(self):
        tools.clear_search_cache()
        tools.reset_search_budget(2)

    def test_validate_url_blocks_ssrf_targets(self):
        self.assertFalse(tools.validate_url("file:///etc/passwd"))
        self.assertFalse(tools.validate_url("ftp://example.com/file"))
        self.assertFalse(tools.validate_url("http://localhost:8000/health/live"))
        self.assertFalse(tools.validate_url("http://127.0.0.1:5432"))
        self.assertFalse(tools.validate_url("http://169.254.169.254/latest/meta-data/"))
        self.assertFalse(tools.validate_url("http://10.0.0.1/internal"))
        self.assertFalse(tools.validate_url("http://192.168.1.10/admin"))

        with patch("tools.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
            self.assertTrue(tools.validate_url("https://example.com/article"))

        with patch("tools.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("10.1.2.3", 80))]):
            self.assertFalse(tools.validate_url("http://rebind.evil.test/"))

    def test_search_tool_respects_budget_and_caches(self):
        mock_tavily = MagicMock()
        mock_tavily.search.return_value = {
            "results": [{"title": "T1", "content": "Summary", "url": "https://example.com", "score": 0.9}]
        }
        cfg = Settings(_env_file=None, tavily_api_key="tvly-real-key-123")
        with (
            patch.object(tools, "get_settings", return_value=cfg),
            patch.object(tools, "_get_tavily", return_value=mock_tavily),
        ):
            r1 = tools.search_tool.invoke("quantum error correction")
            r2 = tools.search_tool.invoke("quantum   error   correction")
            r3 = tools.search_tool.invoke("third blocked search")

        self.assertEqual(r1[0]["title"], "T1")
        self.assertEqual(r2[0]["title"], "T1")
        # Second call hit TTL cache, Tavily only invoked once
        self.assertEqual(mock_tavily.search.call_count, 1)
        # Third call blocked by budget=2
        self.assertEqual(r3[0]["title"], "Search Budget Reached")
        self.assertEqual(tools.get_search_calls_used(), 2)


class TestDemoCookiesAndPdfCaps(unittest.TestCase):
    def test_signed_demo_cookie_roundtrip_and_tamper_rejection(self):
        cfg = Settings(_env_file=None, demo_cookie_secret="super-secret-demo-key")
        with patch.object(rate_limiter, "get_settings", return_value=cfg):
            signed = rate_limiter._sign_demo_id("demo-abc-123")
            self.assertEqual(rate_limiter.verify_demo_cookie(signed), "demo-abc-123")
            self.assertIsNone(rate_limiter.verify_demo_cookie(signed + "x"))
            self.assertIsNone(rate_limiter.verify_demo_cookie("forged.deadbeef"))

    def test_count_pdf_pages(self):
        pdf = pymupdf.open()
        for _ in range(4):
            pdf.new_page()
        raw = pdf.tobytes()
        pdf.close()
        self.assertEqual(count_pdf_pages(raw), 4)

    def test_query_rejects_oversized_demo_prompt(self):
        client = TestClient(backend_main.app)
        res = client.post("/query", json={"query": "x" * 1001})
        self.assertEqual(res.status_code, 400)
        self.assertIn("1,000", res.json()["detail"])


class TestRateLimiterIntegration(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.redis_url = os.getenv("TEST_REDIS_URL", "")
        if not self.redis_url:
            # Force clean memory store for deterministic offline runs
            self.store = rate_limiter._MemoryFallbackStore()
            self._patch_store = patch.object(rate_limiter, "_memory", self.store)
            self._patch_store.start()
            self._patch_redis = patch.object(
                rate_limiter, "get_redis", side_effect=RuntimeError("offline test mode")
            )
            self._patch_redis.start()
        else:
            redis_client._redis_client = None
            self.settings = Settings(_env_file=None, redis_url=self.redis_url)
            self._patch_redis_cfg = patch.object(redis_client, "get_settings", return_value=self.settings)
            self._patch_redis_cfg.start()
            self._patch_store = None
            self._patch_redis = None

        self.rl_settings = Settings(
            _env_file=None,
            demo_daily_limit=3,
            demo_ip_daily_limit=5,
            demo_burst_seconds=20,
            user_daily_limit=5,
            user_doc_daily_limit=2,
            user_burst_per_minute=2,
            user_daily_token_limit=1000,
        )
        self._patch_rl_cfg = patch.object(rate_limiter, "get_settings", return_value=self.rl_settings)
        self._patch_rl_cfg.start()

    async def asyncTearDown(self):
        self._patch_rl_cfg.stop()
        if self._patch_store:
            self._patch_store.stop()
        if self._patch_redis:
            self._patch_redis.stop()
        if self.redis_url:
            await redis_client.close_redis()
            self._patch_redis_cfg.stop()

    async def test_demo_quota_burst_lock_and_refund(self):
        demo_id = f"demo-{uuid.uuid4().hex[:8]}"
        ip = f"203.0.113.{uuid.uuid4().int % 200 + 1}"

        res1 = await rate_limiter.check_and_reserve_demo(demo_id, ip)
        self.assertEqual(res1.remaining_today, 2)

        # Parallel stream blocked by concurrency lock
        with self.assertRaises(HTTPException) as lock_err:
            await rate_limiter.check_and_reserve_demo(demo_id, ip)
        self.assertEqual(lock_err.exception.status_code, 429)
        self.assertIn("Retry-After", lock_err.exception.headers)

        await res1.release()

        # Immediate second call blocked by burst cooldown
        with self.assertRaises(HTTPException) as burst_err:
            await rate_limiter.check_and_reserve_demo(demo_id, ip)
        self.assertEqual(burst_err.exception.status_code, 429)
        self.assertEqual(burst_err.exception.detail["code"], "BURST_COOLDOWN")

        # Refund restores quota slot
        await res1.refund()
        self.assertEqual(res1.remaining_today, 3)

        snap = await rate_limiter.get_usage_snapshot(user_id=None, demo_id=demo_id, ip_address=ip)
        self.assertEqual(snap["mode"], "demo")
        self.assertEqual(snap["queries_remaining"], 3)
        self.assertFalse(snap["uploads_allowed"])

    async def test_user_quota_doc_subcap_and_token_ceiling(self):
        uid = uuid.uuid4()

        # Two doc queries succeed (hits burst=2/min and doc_limit=2/day)
        r1 = await rate_limiter.check_and_reserve_user(uid, has_docs=True)
        await r1.release()
        r2 = await rate_limiter.check_and_reserve_user(uid, has_docs=True)
        await r2.record_tokens(1200)
        await r2.release()

        # Third query blocked by burst/min
        with self.assertRaises(HTTPException) as burst_err:
            await rate_limiter.check_and_reserve_user(uid, has_docs=False)
        self.assertEqual(burst_err.exception.status_code, 429)

        snap = await rate_limiter.get_usage_snapshot(user_id=uid, demo_id=None, ip_address="198.51.100.1")
        self.assertEqual(snap["mode"], "authenticated")
        self.assertEqual(snap["queries_used"], 2)
        self.assertEqual(snap["queries_remaining"], 3)
        self.assertEqual(snap["doc_queries_used"], 2)
        self.assertEqual(snap["doc_queries_remaining"], 0)
        self.assertEqual(snap["tokens_used"], 1200)
        self.assertTrue(snap["uploads_allowed"])


if __name__ == "__main__":
    unittest.main()
