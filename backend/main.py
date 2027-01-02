from contextlib import asynccontextmanager
import logging
import uuid
from auth import get_current_user, get_optional_user
from config import get_settings
from controllers import process_user_query
from database import check_database_connection, close_database, get_db
from db_models import Attachment, Message, Thread, User
from doc_extractor import (
    MAX_FILES,
    MAX_FILE_SIZE_BYTES,
    count_pdf_pages,
    extract_document,
    validate_upload_metadata,
)
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from models import (
    CLASSIFIER_MODEL_NAME,
    RESEARCH_MODEL_NAME,
    SYNTHESIZER_MODEL_NAME,
)
from rate_limiter import (
    attach_demo_cookie,
    check_and_reserve_demo,
    check_and_reserve_user,
    get_client_ip,
    resolve_demo_identity,
)
from redis_client import check_redis_connection, close_redis
from routes_auth import router as auth_router
from routes_threads import generate_thread_title, get_owned_thread, router as threads_router
from routes_usage import router as usage_router
from schemas import Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger("histeria-backend")
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    missing = []
    if not settings.groq_configured:
        missing.append("GROQ_API_KEY")
    if not settings.tavily_configured:
        missing.append("TAVILY_API_KEY")

    if missing:
        logger.warning(
            "\n" + "=" * 65 + "\n"
            f"[ENV WARNING] Missing configuration keys: {', '.join(missing)}\n"
            "Please check your backend/.env file.\n"
            "• GROQ_API_KEY is required for classification, research, and synthesis.\n"
            "• TAVILY_API_KEY is required for live web search tools.\n" +
            "=" * 65
        )
    else:
        logger.info(
            "[BOOT] Environment ready (%s). Models: Classifier=%s, Research=%s, Synthesizer=%s",
            settings.app_env,
            CLASSIFIER_MODEL_NAME,
            RESEARCH_MODEL_NAME,
            SYNTHESIZER_MODEL_NAME,
        )

    yield

    await close_redis()
    await close_database()


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(threads_router)
app.include_router(usage_router)


async def _prepare_persisted_turn(
    db: AsyncSession,
    user: User,
    raw_thread_id: str | None,
    clean_query: str,
    extracted_docs: list[dict] | None = None,
) -> tuple[Thread, list[dict]]:
    if raw_thread_id and raw_thread_id.strip():
        try:
            parsed_id = uuid.UUID(raw_thread_id.strip())
        except ValueError as exc:
            raise HTTPException(status_code=404, detail="Thread not found.") from exc
        thread = await get_owned_thread(db, user, parsed_id)
    else:
        thread = Thread(user_id=user.id, title=generate_thread_title(clean_query))
        db.add(thread)
        await db.flush()

    history_rows = (
        await db.execute(
            select(Message)
            .where(Message.thread_id == thread.id)
            .order_by(Message.created_at.asc())
        )
    ).scalars().all()
    history = [
        {"role": msg.role, "content": msg.content}
        for msg in history_rows
        if msg.role in {"user", "assistant"} and msg.content
    ]

    user_msg = Message(
        thread_id=thread.id,
        role="user",
        content=clean_query,
        status="completed",
    )
    db.add(user_msg)
    await db.flush()

    for doc in extracted_docs or []:
        db.add(
            Attachment(
                message_id=user_msg.id,
                filename=doc.get("filename", "document"),
                mime_type=doc.get("mime_type"),
                size_bytes=int(doc.get("size_bytes") or 0),
                page_count=doc.get("page_count"),
                ocr_pages=int(doc.get("ocr_pages") or 0),
                extracted_chars=len(doc.get("text") or ""),
            )
        )

    await db.commit()
    await db.refresh(thread)
    return thread, history


@app.api_route("/", methods=["GET", "HEAD"])
def default():
    return {
        "service": settings.app_name,
        "status": "ok" if settings.groq_configured else "degraded",
        "env": {
            "mode": settings.app_env,
            "groq_configured": settings.groq_configured,
            "tavily_configured": settings.tavily_configured,
            "supabase_configured": settings.supabase_configured,
        },
        "models": {
            "classifier": CLASSIFIER_MODEL_NAME,
            "research": RESEARCH_MODEL_NAME,
            "synthesizer": SYNTHESIZER_MODEL_NAME,
        },
    }


@app.get("/health/live")
def health_live():
    return {"status": "ok", "service": settings.app_name}


@app.get("/health/ready")
async def health_ready():
    db_status = await check_database_connection()
    redis_status = await check_redis_connection()
    ready = db_status["ok"] and redis_status["ok"]
    payload = {
        "status": "ready" if ready else "degraded",
        "checks": {
            "database": db_status,
            "redis": redis_status,
            "groq_configured": settings.groq_configured,
            "tavily_configured": settings.tavily_configured,
            "supabase_configured": settings.supabase_configured,
        },
    }
    return JSONResponse(status_code=200 if ready else 503, content=payload)


@app.post("/query")
async def processQuery(
    request: Query,
    http_request: Request,
    current_user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    clean_query = request.query.strip()
    if not clean_query:
        raise HTTPException(status_code=400, detail="A query prompt is required.")

    max_chars = settings.user_max_prompt_chars if current_user else settings.demo_max_prompt_chars
    if len(clean_query) > max_chars:
        raise HTTPException(
            status_code=400,
            detail=f"Query exceeds the {max_chars:,}-character limit.",
        )

    if current_user is not None:
        reservation = await check_and_reserve_user(current_user.id, has_docs=False)
        try:
            thread, history = await _prepare_persisted_turn(
                db, current_user, request.thread_id, clean_query
            )
        except Exception:
            await reservation.refund()
            await reservation.release()
            raise

        return process_user_query(
            clean_query,
            str(thread.id),
            history=history,
            thread_summary=thread.summary,
            summary_message_count=thread.summary_message_count,
            user_id=current_user.id,
            thread_db_id=thread.id,
            thread_title=thread.title,
            is_demo=False,
            endpoint="/query",
            request=http_request,
            rate_reservation=reservation,
        )

    demo_id, signed_cookie = resolve_demo_identity(http_request)
    reservation = await check_and_reserve_demo(demo_id, get_client_ip(http_request))
    thread_id = request.thread_id or str(uuid.uuid4())
    response = process_user_query(
        clean_query,
        thread_id,
        is_demo=True,
        endpoint="/query",
        request=http_request,
        rate_reservation=reservation,
    )
    attach_demo_cookie(response, signed_cookie)
    return response


@app.post("/query-with-docs")
async def processQueryWithDocs(
    http_request: Request,
    query: str = Form(...),
    thread_id: str | None = Form(None),
    files: list[UploadFile] = File(default=[]),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    clean_query = query.strip()
    if not clean_query:
        raise HTTPException(
            status_code=400,
            detail="A prompt is required even when documents are attached.",
        )

    if len(clean_query) > settings.user_max_prompt_chars:
        raise HTTPException(
            status_code=400,
            detail=f"Query exceeds the {settings.user_max_prompt_chars:,}-character limit.",
        )

    if len(files) > MAX_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"You can submit up to {MAX_FILES} documents at once.",
        )

    # Validate file metadata, size, and total PDF page count BEFORE running OCR or charging quota
    pending_uploads: list[tuple[str, str | None, bytes]] = []
    total_pdf_pages = 0
    for upload in files:
        try:
            ext = validate_upload_metadata(upload.filename or "", upload.size)
            data = await upload.read()
            if len(data) > MAX_FILE_SIZE_BYTES:
                raise ValueError(
                    f"File '{upload.filename}' exceeds the 10MB size limit."
                )
            if ext == ".pdf":
                total_pdf_pages += count_pdf_pages(data)
                if total_pdf_pages > settings.max_total_pdf_pages:
                    raise ValueError(
                        f"Attached PDFs exceed the {settings.max_total_pdf_pages}-page total limit."
                    )
            pending_uploads.append((upload.filename or "", upload.content_type, data))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        finally:
            await upload.close()

    reservation = await check_and_reserve_user(current_user.id, has_docs=bool(pending_uploads))
    try:
        extracted_docs = []
        for filename, content_type, data in pending_uploads:
            doc = await extract_document(filename, data)
            doc["mime_type"] = content_type
            extracted_docs.append(doc)

        thread, history = await _prepare_persisted_turn(
            db,
            current_user,
            thread_id,
            clean_query,
            extracted_docs=extracted_docs or None,
        )
    except ValueError as exc:
        await reservation.refund()
        await reservation.release()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception:
        await reservation.refund()
        await reservation.release()
        raise

    total_ocr_pages = sum(int(doc.get("ocr_pages") or 0) for doc in extracted_docs)
    return process_user_query(
        clean_query,
        str(thread.id),
        documents=extracted_docs or None,
        history=history,
        thread_summary=thread.summary,
        summary_message_count=thread.summary_message_count,
        user_id=current_user.id,
        thread_db_id=thread.id,
        thread_title=thread.title,
        is_demo=False,
        endpoint="/query-with-docs",
        doc_count=len(extracted_docs),
        ocr_pages=total_ocr_pages,
        request=http_request,
        rate_reservation=reservation,
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=settings.port)
