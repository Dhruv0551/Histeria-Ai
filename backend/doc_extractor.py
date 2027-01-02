import base64
import io
import logging
import os
from pathlib import Path

import docx
import pymupdf
from groq import AsyncGroq

logger = logging.getLogger(__name__)

MAX_FILES = 3
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".docx"}
MIN_TEXT_THRESHOLD = 30
MAX_OCR_PAGES = 20
MAX_TOTAL_CONTEXT_CHARS = 24000
VISION_MODEL_NAME = os.getenv(
    "GROQ_VISION_MODEL", "meta-llama/llama-4-scout-17b-16e-instruct"
)


def count_pdf_pages(data: bytes) -> int:
    pdf_doc = pymupdf.open(stream=data, filetype="pdf")
    try:
        return len(pdf_doc)
    finally:
        pdf_doc.close()


def validate_upload_metadata(filename: str, size_bytes: int | None = None) -> str:
    clean_name = (filename or "").strip()
    if not clean_name:
        raise ValueError("Uploaded file is missing a filename.")
    ext = Path(clean_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file type '{ext or 'unknown'}' for '{clean_name}'. Allowed types: PDF, TXT, DOCX."
        )
    if size_bytes is not None and size_bytes > MAX_FILE_SIZE_BYTES:
        raise ValueError(f"File '{clean_name}' exceeds the 10MB size limit.")
    return ext


def _extract_txt(data: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return data.decode(encoding).strip()
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace").strip()


def _extract_docx(data: bytes) -> str:
    document = docx.Document(io.BytesIO(data))
    parts = []
    for para in document.paragraphs:
        text = para.text.strip()
        if text:
            parts.append(text)
    for table in document.tables:
        for row in table.rows:
            row_text = " | ".join(
                cell.text.strip().replace("\n", " ") for cell in row.cells
            ).strip()
            if row_text and row_text.replace("|", "").strip():
                parts.append(row_text)
    return "\n\n".join(parts).strip()


async def _ocr_image_with_groq(image_bytes: bytes) -> str:
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if not groq_key or groq_key == "MISSING_GROQ_API_KEY":
        logger.warning("GROQ_API_KEY missing; skipping OCR for scanned PDF page.")
        return ""

    b64_image = base64.b64encode(image_bytes).decode("ascii")
    client = AsyncGroq(api_key=groq_key)
    try:
        response = await client.chat.completions.create(
            model=VISION_MODEL_NAME,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": (
                                "Extract all visible text, headings, tables, and numbers from this "
                                "scanned document page verbatim. Return only the extracted text."
                            ),
                        },
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/png;base64,{b64_image}"},
                        },
                    ],
                }
            ],
            temperature=0.0,
            max_tokens=2048,
        )
        return (response.choices[0].message.content or "").strip()
    except Exception as exc:
        logger.warning("Vision OCR failed for scanned PDF page: %s", exc)
        return ""


async def _extract_pdf(data: bytes, filename: str) -> dict:
    pdf_doc = pymupdf.open(stream=data, filetype="pdf")
    page_count = len(pdf_doc)
    pages_text = []
    ocr_pages = 0

    try:
        for idx, page in enumerate(pdf_doc):
            text = page.get_text("text").strip()
            if len(text) >= MIN_TEXT_THRESHOLD:
                pages_text.append(f"[Page {idx + 1}]\n{text}")
            elif ocr_pages < MAX_OCR_PAGES:
                pixmap = page.get_pixmap(dpi=150)
                ocr_text = await _ocr_image_with_groq(pixmap.tobytes("png"))
                ocr_pages += 1
                if ocr_text:
                    pages_text.append(f"[Page {idx + 1} - OCR]\n{ocr_text}")
                elif text:
                    pages_text.append(f"[Page {idx + 1}]\n{text}")
            elif text:
                pages_text.append(f"[Page {idx + 1}]\n{text}")
    finally:
        pdf_doc.close()

    return {
        "filename": filename,
        "extension": ".pdf",
        "text": "\n\n".join(pages_text).strip(),
        "page_count": page_count,
        "ocr_pages": ocr_pages,
    }


async def extract_document(filename: str, data: bytes) -> dict:
    ext = validate_upload_metadata(filename, len(data))
    if len(data) == 0:
        raise ValueError(f"File '{filename}' is empty.")

    if ext == ".pdf":
        result = await _extract_pdf(data, filename)
    elif ext == ".docx":
        result = {
            "filename": filename,
            "extension": ext,
            "text": _extract_docx(data),
            "page_count": None,
            "ocr_pages": 0,
        }
    else:
        result = {
            "filename": filename,
            "extension": ext,
            "text": _extract_txt(data),
            "page_count": None,
            "ocr_pages": 0,
        }

    result["size_bytes"] = len(data)
    if not result["text"]:
        raise ValueError(f"Could not extract any readable text from '{filename}'.")
    return result


def format_documents_context(docs: list[dict]) -> str:
    if not docs:
        return ""
    per_doc_budget = max(2000, MAX_TOTAL_CONTEXT_CHARS // len(docs))
    sections = []
    for idx, doc in enumerate(docs, start=1):
        text = doc.get("text", "")
        if len(text) > per_doc_budget:
            head = per_doc_budget // 2
            tail = per_doc_budget - head
            text = f"{text[:head]}\n\n[... truncated ...]\n\n{text[-tail:]}"
        meta_parts = [doc.get("extension", "").lstrip(".").upper()]
        if doc.get("page_count"):
            meta_parts.append(f"{doc['page_count']} pages")
        if doc.get("ocr_pages"):
            meta_parts.append(f"{doc['ocr_pages']} OCR pages")
        meta = ", ".join(p for p in meta_parts if p)
        sections.append(
            f"=== DOCUMENT {idx}: {doc['filename']} ({meta}) ===\n{text}"
        )
    return "\n\n".join(sections)
