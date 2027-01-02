from contextlib import asynccontextmanager
import logging
import uuid
from config import get_settings
from controllers import process_user_query
from database import check_database_connection, close_database
from doc_extractor import (
    MAX_FILES,
    MAX_FILE_SIZE_BYTES,
    extract_document,
    validate_upload_metadata,
)
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from models import (
    CLASSIFIER_MODEL_NAME,
    RESEARCH_MODEL_NAME,
    SYNTHESIZER_MODEL_NAME,
)
from redis_client import check_redis_connection, close_redis
from schemas import Query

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
def processQuery(request: Query):
    thread_id = request.thread_id or str(uuid.uuid4())
    return process_user_query(request.query, thread_id)


@app.post("/query-with-docs")
async def processQueryWithDocs(
    query: str = Form(...),
    thread_id: str | None = Form(None),
    files: list[UploadFile] = File(default=[]),
):
    clean_query = query.strip()
    if not clean_query:
        raise HTTPException(
            status_code=400,
            detail="A prompt is required even when documents are attached.",
        )

    if len(files) > MAX_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"You can submit up to {MAX_FILES} documents at once.",
        )

    extracted_docs = []
    for upload in files:
        try:
            validate_upload_metadata(upload.filename or "", upload.size)
            data = await upload.read()
            if len(data) > MAX_FILE_SIZE_BYTES:
                raise ValueError(
                    f"File '{upload.filename}' exceeds the 10MB size limit."
                )
            doc = await extract_document(upload.filename or "", data)
            extracted_docs.append(doc)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        finally:
            await upload.close()

    resolved_thread_id = thread_id or str(uuid.uuid4())
    return process_user_query(
        clean_query,
        resolved_thread_id,
        documents=extracted_docs or None,
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=settings.port)
