import io
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import docx
import pymupdf
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent))

from auth import get_current_user
from database import get_db
from db_models import Thread, User
from doc_extractor import (
    MAX_FILE_SIZE_BYTES,
    extract_document,
    format_documents_context,
    validate_upload_metadata,
)
from main import app
import uuid


def make_docx_bytes(text: str, table_rows: list[list[str]] | None = None) -> bytes:
    document = docx.Document()
    document.add_paragraph(text)
    if table_rows:
        table = document.add_table(rows=len(table_rows), cols=len(table_rows[0]))
        for r_idx, row in enumerate(table_rows):
            for c_idx, val in enumerate(row):
                table.cell(r_idx, c_idx).text = val
    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()


def make_text_pdf_bytes(text: str) -> bytes:
    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text((72, 72), text)
    return pdf.tobytes()


def make_scanned_pdf_bytes() -> bytes:
    pdf = pymupdf.open()
    page = pdf.new_page(width=200, height=200)
    page.draw_rect(pymupdf.Rect(20, 20, 180, 180), color=(0, 0, 0), fill=(0.9, 0.9, 0.9))
    return pdf.tobytes()


class TestDocExtractor(unittest.IsolatedAsyncioTestCase):
    def test_validate_upload_metadata(self):
        self.assertEqual(validate_upload_metadata("notes.txt", 1024), ".txt")
        self.assertEqual(validate_upload_metadata("report.PDF", MAX_FILE_SIZE_BYTES), ".pdf")
        self.assertEqual(validate_upload_metadata("spec.docx", 500), ".docx")

        with self.assertRaises(ValueError):
            validate_upload_metadata("image.png", 100)

        with self.assertRaises(ValueError):
            validate_upload_metadata("large.pdf", MAX_FILE_SIZE_BYTES + 1)

    async def test_extract_txt(self):
        result = await extract_document("notes.txt", b"Quarterly revenue rose 24%.")
        self.assertEqual(result["extension"], ".txt")
        self.assertIn("Quarterly revenue rose 24%.", result["text"])

    async def test_extract_docx_with_table(self):
        raw = make_docx_bytes("Project Overview", [["Metric", "Value"], ["Latency", "120ms"]])
        result = await extract_document("overview.docx", raw)
        self.assertEqual(result["extension"], ".docx")
        self.assertIn("Project Overview", result["text"])
        self.assertIn("Latency | 120ms", result["text"])

    async def test_extract_text_pdf(self):
        raw = make_text_pdf_bytes("This PDF contains selectable text exceeding thirty characters.")
        result = await extract_document("text.pdf", raw)
        self.assertEqual(result["extension"], ".pdf")
        self.assertEqual(result["ocr_pages"], 0)
        self.assertIn("selectable text", result["text"])

    async def test_extract_scanned_pdf_uses_ocr(self):
        raw = make_scanned_pdf_bytes()
        with patch("doc_extractor._ocr_image_with_groq", new=AsyncMock(return_value="Scanned Invoice Total: $4,200")):
            result = await extract_document("scanned.pdf", raw)
        self.assertEqual(result["ocr_pages"], 1)
        self.assertIn("Scanned Invoice Total: $4,200", result["text"])

    def test_format_documents_context(self):
        formatted = format_documents_context(
            [{"filename": "a.txt", "extension": ".txt", "text": "Alpha content"}]
        )
        self.assertIn("DOCUMENT 1: a.txt", formatted)
        self.assertIn("Alpha content", formatted)


class TestQueryWithDocsEndpoint(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.fake_user = User(
            id=uuid.uuid4(),
            supabase_uid="test-uid",
            email="tester@example.com",
            auth_provider="email",
            role="user",
            is_active=True,
        )
        self.fake_thread = Thread(
            id=uuid.uuid4(),
            user_id=self.fake_user.id,
            title="Test Docs",
        )
        app.dependency_overrides[get_current_user] = lambda: self.fake_user
        app.dependency_overrides[get_db] = lambda: object()

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_requires_authentication(self):
        app.dependency_overrides.pop(get_current_user, None)
        res = self.client.post(
            "/query-with-docs",
            data={"query": "Summarize"},
            files=[("files", ("a.txt", b"hello world", "text/plain"))],
        )
        self.assertEqual(res.status_code, 401)

    def test_rejects_empty_prompt_with_docs(self):
        res = self.client.post(
            "/query-with-docs",
            data={"query": "   "},
            files=[("files", ("a.txt", b"hello world", "text/plain"))],
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("prompt is required", res.json()["detail"].lower())

    def test_rejects_more_than_three_files(self):
        files = [
            ("files", (f"doc{i}.txt", b"content", "text/plain"))
            for i in range(4)
        ]
        res = self.client.post(
            "/query-with-docs",
            data={"query": "Summarize these"},
            files=files,
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("up to 3", res.json()["detail"].lower())

    def test_rejects_oversized_file(self):
        oversized = b"a" * (MAX_FILE_SIZE_BYTES + 1)
        res = self.client.post(
            "/query-with-docs",
            data={"query": "Summarize"},
            files=[("files", ("big.txt", oversized, "text/plain"))],
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("10mb", res.json()["detail"].lower())

    def test_rejects_unsupported_extension(self):
        res = self.client.post(
            "/query-with-docs",
            data={"query": "Analyze"},
            files=[("files", ("photo.png", b"1234", "image/png"))],
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("unsupported", res.json()["detail"].lower())

    def test_accepts_valid_docs_and_prompt(self):
        with (
            patch(
                "main._prepare_persisted_turn",
                new=AsyncMock(return_value=(self.fake_thread, [])),
            ),
            patch("main.process_user_query", return_value={"ok": True}) as mock_process,
        ):
            res = self.client.post(
                "/query-with-docs",
                data={"query": "Summarize the key points"},
                files=[("files", ("notes.txt", b"Important research findings.", "text/plain"))],
            )
        self.assertEqual(res.status_code, 200)
        mock_process.assert_called_once()
        _, kwargs = mock_process.call_args
        self.assertEqual(len(kwargs["documents"]), 1)
        self.assertEqual(kwargs["documents"][0]["filename"], "notes.txt")
        self.assertEqual(kwargs["user_id"], self.fake_user.id)
        self.assertEqual(kwargs["thread_db_id"], self.fake_thread.id)


if __name__ == "__main__":
    unittest.main()
