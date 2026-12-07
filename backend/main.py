from contextlib import asynccontextmanager
import logging
import os
import uuid
from controllers import process_user_query
from doc_extractor import (
    MAX_FILES,
    MAX_FILE_SIZE_BYTES,
    extract_document,
    validate_upload_metadata,
)
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from models import (
    CLASSIFIER_MODEL_NAME,
    RESEARCH_MODEL_NAME,
    SYNTHESIZER_MODEL_NAME,
)
from schemas import Query

logger = logging.getLogger("histeria-backend")


@asynccontextmanager
async def lifespan(app: FastAPI):
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    tavily_key = os.getenv("TAVILY_API_KEY", "").strip()

    missing = []
    if not groq_key or groq_key == "MISSING_GROQ_API_KEY":
        missing.append("GROQ_API_KEY")
    if not tavily_key:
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
            f"[BOOT] Environment ready. Models: Classifier={CLASSIFIER_MODEL_NAME}, Research={RESEARCH_MODEL_NAME}, Synthesizer={SYNTHESIZER_MODEL_NAME}"
        )
    yield


app = FastAPI(lifespan=lifespan)

raw_origins = os.getenv("ALLOWED_ORIGINS", "")
allowed_origins = [
    "https://histeria-ai.vercel.app",
    "https://histeria-ai.onrender.com",
    "http://localhost:5173",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
]
if raw_origins.strip():
    for item in raw_origins.split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned and cleaned not in allowed_origins:
            allowed_origins.append(cleaned)

# Support origins both with and without trailing slash
cors_origins = list({origin.rstrip("/") for origin in allowed_origins} | {f"{origin.rstrip('/')}/" for origin in allowed_origins})

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.api_route("/", methods=["GET", "HEAD"])
def default():
    groq_configured = bool(
        os.getenv("GROQ_API_KEY")
        and os.getenv("GROQ_API_KEY") != "MISSING_GROQ_API_KEY"
    )
    tavily_configured = bool(os.getenv("TAVILY_API_KEY"))
    return {
        "service": "Histeria-AI Backend",
        "status": "ok" if groq_configured else "degraded",
        "env": {
            "groq_configured": groq_configured,
            "tavily_configured": tavily_configured,
        },
        "models": {
            "classifier": CLASSIFIER_MODEL_NAME,
            "research": RESEARCH_MODEL_NAME,
            "synthesizer": SYNTHESIZER_MODEL_NAME,
        },
    }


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
    port = int(os.getenv("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
