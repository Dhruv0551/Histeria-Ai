import json
import logging
import uuid
from datetime import datetime, timezone
from config import get_settings
from context_budget import (
    FINDINGS_MAX_TOKENS,
    TokenTracker,
    build_history_window,
    maybe_update_thread_summary,
    truncate_to_token_budget,
)
from database import get_session_factory
from db_models import Message, Thread, UsageEvent
from doc_extractor import format_documents_context
from fastapi import Request
from fastapi.responses import StreamingResponse
from langchain.agents import create_agent
from langchain.messages import HumanMessage, SystemMessage
from langgraph.checkpoint.memory import InMemorySaver
from models import (
    CLASSIFIER_MODEL_NAME,
    RESEARCH_MODEL_NAME,
    SYNTHESIZER_MODEL_NAME,
    classifier_model,
    groq_model,
    research_model,
)
from prompts import (
    CLASSIFIER_PROMPT,
    DIRECT_ANSWER_PROMPT,
    DOCUMENT_RESEARCH_PROMPT,
    FORMATTER_PROMPT,
    RESEARCH_AGENT_PROMPT,
)
from pydantic import ValidationError
from rate_limiter import RateLimitReservation
from schemas import QueryClassification, ResponseFormat
from sqlalchemy import update
from tools import Tools, get_search_calls_used, reset_search_budget

logger = logging.getLogger(__name__)

checkpointer = InMemorySaver()

research_agent = create_agent(
    model=research_model,
    system_prompt=RESEARCH_AGENT_PROMPT,
    tools=Tools,
    checkpointer=checkpointer,
)

doc_research_agent = create_agent(
    model=research_model,
    system_prompt=DOCUMENT_RESEARCH_PROMPT,
    tools=Tools,
    checkpointer=checkpointer,
)

synthesizer = groq_model.bind(response_format={"type": "json_object"})
classifier = classifier_model.bind(response_format={"type": "json_object"})

_RECURSION_LIMITS = {
    "simple": 25,
    "moderate": 50,
    "complex": 100,
}


def content_to_text(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                text = block.get("text", "")
                if text:
                    parts.append(text)
        return "\n".join(parts)
    if content is None:
        return ""
    if isinstance(content, (dict, list)):
        return json.dumps(content, ensure_ascii=False, default=str)
    return str(content)


def extract_findings(messages) -> str:
    ai_parts = []
    tool_parts = []
    for message in messages:
        msg_type = getattr(message, "type", "")
        content = content_to_text(getattr(message, "content", "")).strip()
        if not content:
            continue
        if msg_type == "ai":
            ai_parts.append(f"ASSISTANT:\n{content}")
        elif msg_type == "tool":
            tool_parts.append(f"TOOL RESULT:\n{content}")

    parts = []
    if tool_parts:
        parts.extend(tool_parts[-4:])
    if ai_parts:
        parts.extend(ai_parts)

    joined = "\n\n".join(parts)
    bounded, _ = truncate_to_token_budget(joined, FINDINGS_MAX_TOKENS, mode="head_tail")
    return bounded


def build_research_transcript(messages) -> str:
    transcript = []
    role_names = {
        "human": "USER",
        "ai": "ASSISTANT",
        "tool": "TOOL RESULT",
    }
    for message in messages:
        role = role_names.get(getattr(message, "type", ""), "MESSAGE")
        content = content_to_text(getattr(message, "content", ""))
        if content.strip():
            transcript.append(f"{role}:\n{content}")
    return "\n\n".join(transcript)


def sse_event(event_type: str, content=None) -> str:
    payload = {"type": event_type}
    if content is not None:
        payload["content"] = content
    return f"data: {json.dumps(payload, ensure_ascii=False, default=str)}\n\n"


def format_report_markdown(report: ResponseFormat) -> str:
    parts = []
    if report.answer:
        parts.append(report.answer)
    if report.key_points:
        parts.append("### Key Points\n" + "\n".join(f"- {pt}" for pt in report.key_points))
    if report.sources:
        parts.append(
            "### Sources\n"
            + "\n".join(
                f"- [{s.title or s.url}]({s.url})" + (f": {s.relevance}" if s.relevance else "")
                for s in report.sources
            )
        )
    if report.limitations:
        parts.append("### Limitations\n" + "\n".join(f"- {lim}" for lim in report.limitations))
    return "\n\n".join(parts).strip()


def format_conversation_history(
    history: list[dict] | None,
    summary: str | None = None,
    max_messages: int = 6,
    max_chars: int = 4000,
) -> str:
    blocks: list[str] = []
    if summary and summary.strip():
        blocks.append(f"[Earlier Conversation Summary]\n{summary.strip()}")

    recent = (history or [])[-max_messages:]
    turns: list[str] = []
    for msg in recent:
        role = str(msg.get("role") or "").upper()
        content = str(msg.get("content") or "").strip()
        if not content or role not in {"USER", "ASSISTANT"}:
            continue
        if len(content) > 1200:
            content = content[:1200].rstrip() + " [...]"
        turns.append(f"{role}: {content}")

    if turns:
        joined_turns = "\n\n".join(turns)
        if len(joined_turns) > max_chars:
            joined_turns = joined_turns[-max_chars:]
        blocks.append(f"[Recent Conversation History]\n{joined_turns}")

    return "\n\n".join(blocks)


async def persist_assistant_outcome(
    *,
    user_id: uuid.UUID | None,
    thread_db_id: uuid.UUID | None,
    is_demo: bool,
    endpoint: str,
    content: str,
    status: str,
    report_json: dict | None = None,
    classification_json: dict | None = None,
    tool_updates: list[str] | None = None,
    doc_count: int = 0,
    ocr_pages: int = 0,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    total_tokens: int = 0,
    search_calls: int = 0,
    subject_key: str | None = None,
) -> None:
    if thread_db_id is None and user_id is None:
        return
    try:
        session_factory = get_session_factory()
        async with session_factory() as db:
            if thread_db_id is not None:
                db.add(
                    Message(
                        thread_id=thread_db_id,
                        role="assistant",
                        content=content,
                        report_json=report_json,
                        classification_json=classification_json,
                        tool_updates_json=tool_updates or [],
                        token_count=total_tokens,
                        status=status,
                    )
                )
                await db.execute(
                    update(Thread)
                    .where(Thread.id == thread_db_id)
                    .values(updated_at=datetime.now(timezone.utc))
                )

            resolved_subject = subject_key or (f"user:{user_id}" if user_id else "demo:anonymous")
            db.add(
                UsageEvent(
                    user_id=user_id,
                    thread_id=thread_db_id,
                    subject_key=resolved_subject,
                    is_demo=is_demo,
                    endpoint=endpoint,
                    model=RESEARCH_MODEL_NAME,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=total_tokens,
                    search_calls=search_calls,
                    doc_count=doc_count,
                    ocr_pages=ocr_pages,
                    status="completed" if status == "completed" else ("refunded" if status == "aborted" else "failed"),
                )
            )
            await db.commit()
    except Exception as db_exc:
        logger.warning("Failed to persist assistant outcome: %s", db_exc)


async def classify_query(
    query: str,
    history_context: str = "",
    tracker: TokenTracker | None = None,
) -> QueryClassification:
    user_prompt = f"{history_context}\n\n[Current Query]\n{query}" if history_context else query
    response = await classifier.ainvoke(
        [
            SystemMessage(content=CLASSIFIER_PROMPT),
            HumanMessage(content=user_prompt),
        ]
    )
    raw = content_to_text(response.content)
    if tracker is not None:
        tracker.record_response(response, fallback_input=user_prompt, fallback_output=raw)
    try:
        data = json.loads(raw)
        data.setdefault("original_query", query)
        return QueryClassification.model_validate(data)
    except (json.JSONDecodeError, ValidationError):
        return QueryClassification(
            intent="research",
            complexity="moderate",
            needs_tools=True,
            research_directive=f"Research and answer: {query}",
            original_query=query,
        )


async def run_research_agent(
    classification: QueryClassification,
    thread_id: str,
    documents: list[dict] | None = None,
    history_context: str = "",
):
    research_thread_id = f"{thread_id}_{uuid.uuid4().hex[:8]}"
    recursion_limit = _RECURSION_LIMITS.get(classification.complexity, 50)
    config = {
        "configurable": {"thread_id": research_thread_id},
        "recursion_limit": recursion_limit,
    }

    history_block = f"{history_context}\n\n" if history_context else ""
    if documents:
        docs_context = format_documents_context(documents)
        directive_message = (
            f"{history_block}"
            f"[Research Directive]\n{classification.research_directive}\n\n"
            f"[Original Query]\n{classification.original_query}\n\n"
            f"[Submitted Documents]\n{docs_context}"
        )
        agent = doc_research_agent
    else:
        directive_message = (
            f"{history_block}"
            f"[Research Directive]\n{classification.research_directive}\n\n"
            f"[Original Query]\n{classification.original_query}"
        )
        agent = research_agent

    status_events = []
    try:
        async for mode, chunk in agent.astream(
            {"messages": [HumanMessage(content=directive_message)]},
            config=config,
            stream_mode=["updates"],
        ):
            if mode != "updates":
                continue
            for node in chunk:
                if node == "model":
                    status = "Researching…"
                elif node == "tools":
                    status = "Using research tools…"
                else:
                    status = f"Processing: {node}"
                status_events.append(sse_event("status", status))
    except Exception as e:
        err_str = str(e).lower()
        if "graphrecursionerror" in type(e).__name__.lower() or "recursion" in err_str:
            logger.warning("Research agent hit recursion limit — recovering partial findings.")
            status_events.append(sse_event("status", "Recursion limit reached — recovering findings…"))
        elif any(k in err_str for k in ("rate_limit", "429", "token", "context_length", "too large")):
            logger.warning("Research agent hit token/rate limit — recovering partial findings: %s", e)
            status_events.append(sse_event("status", "Token limit exceeded — synthesizing available findings…"))
        else:
            logger.warning("Research agent encountered exception (%s) — attempting recovery: %s", type(e).__name__, e)
            status_events.append(sse_event("status", "Recovering findings…"))

    try:
        final_state = await agent.aget_state(config)
        all_messages = final_state.values.get("messages", []) if final_state else []
    except Exception as state_err:
        logger.warning("Could not read agent state: %s", state_err)
        all_messages = []

    findings = extract_findings(all_messages)
    return findings, status_events


def parse_json_safely(raw: str) -> dict:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        lines = cleaned.split("\n")
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(cleaned[start : end + 1])
            except json.JSONDecodeError:
                pass
        raise


async def synthesize_response(
    original_query: str,
    research_transcript: str,
    tracker: TokenTracker | None = None,
) -> ResponseFormat:
    synthesis_input = (
        f"[ORIGINAL USER QUERY]\n{original_query}\n\n"
        f"[RESEARCH FINDINGS]\n{research_transcript}"
    )
    try:
        response = await synthesizer.ainvoke(
            [
                SystemMessage(content=FORMATTER_PROMPT),
                HumanMessage(content=synthesis_input),
            ]
        )
        raw = content_to_text(response.content)
        if tracker is not None:
            tracker.record_response(response, fallback_input=synthesis_input, fallback_output=raw)
        data = parse_json_safely(raw)
        return ResponseFormat.model_validate(data)
    except Exception as exc:
        logger.warning("Synthesizer failed or output tokens exceeded (%s), falling back to structured extraction: %s", type(exc).__name__, exc)
        clean_text = research_transcript.strip()
        for prefix in ("ASSISTANT:\n", "ASSISTANT:", "TOOL RESULT:\n", "TOOL RESULT:"):
            clean_text = clean_text.replace(prefix, "")
        clean_text = clean_text.strip()
        return ResponseFormat(
            answer=clean_text if clean_text else "Direct answer processed from knowledge base.",
            key_points=[],
            sources=[],
            limitations=["Direct response formatting applied following token limit recovery."]
        )


def format_error_message(exc: Exception) -> str:
    chain = []
    current = exc
    while current and len(chain) < 5:
        chain.append(current)
        current = current.__cause__ or current.__context__

    full_str = " | ".join(str(e) for e in chain)
    all_types = " | ".join(type(e).__name__ for e in chain)

    if not get_settings().groq_configured:
        return (
            "Configuration Error: GROQ_API_KEY is missing or empty in backend/.env.\n\n"
            "Please create or edit 'backend/.env' with your Groq API key:\n"
            "  GROQ_API_KEY=gsk_your_key_here\n\n"
            "You can generate a free key at https://console.groq.com/keys"
        )

    if (
        "NotFoundError" in all_types
        or "model_not_found" in full_str
        or "does not exist or you do not have access" in full_str
    ):
        return (
            "Groq Model Error (404 Not Found): The requested model does not exist or your Groq account does not have access to it.\n\n"
            f"API Details: {exc}\n\n"
            "Recommended Fix:\n"
            "Update 'GROQ_MODEL' in backend/.env to a supported model. For example:\n"
            "• GROQ_MODEL=openai/gpt-oss-120b (High-capability reasoning)\n"
            "• GROQ_MODEL=openai/gpt-oss-20b (Fast & lightweight)\n\n"
            "Check currently active models at https://console.groq.com/docs/models"
        )

    if (
        "AuthenticationError" in all_types
        or "invalid_api_key" in full_str
        or "Error code: 401" in full_str
    ):
        return (
            "Groq Authentication Failed (401 Unauthorized): The GROQ_API_KEY in backend/.env is invalid or expired.\n\n"
            "Fix:\n"
            "Generate a new API key at https://console.groq.com/keys and update GROQ_API_KEY in backend/.env."
        )

    if (
        "RateLimitError" in all_types
        or "rate_limit_exceeded" in full_str
        or "Error code: 429" in full_str
    ):
        return (
            "Groq Rate Limit Exceeded (429): You have hit the requests or tokens per minute limit.\n\n"
            "Fix:\n"
            "1. Wait 30-60 seconds before submitting another query.\n"
            "2. Or configure a lighter model in backend/.env: GROQ_MODEL=openai/gpt-oss-20b"
        )

    if (
        "APIConnectionError" in all_types
        or "ConnectError" in all_types
        or "getaddrinfo failed" in full_str
    ):
        return (
            "Network Connection Error: Could not connect to the Groq API server.\n\n"
            "Please check your internet connection and network/proxy settings."
        )

    if "tavily" in full_str.lower():
        return (
            f"Tavily Web Search Error: {exc}\n\n"
            "Fix: Verify your TAVILY_API_KEY in backend/.env. Obtain a key at https://tavily.com"
        )

    if "JSONDecodeError" in all_types or "ValidationError" in all_types:
        return (
            f"Response Formatting Error: Failed to generate a valid structured report.\n\n"
            f"Details: {exc}"
        )

    return f"Execution Error ({type(exc).__name__}): {exc}"


async def _is_client_disconnected(request: Request | None) -> bool:
    if request is None:
        return False
    try:
        return await request.is_disconnected()
    except Exception:
        return False


async def stream_user_query(
    query: str,
    thread_id: str,
    documents: list[dict] | None = None,
    *,
    history: list[dict] | None = None,
    thread_summary: str | None = None,
    summary_message_count: int = 0,
    user_id: uuid.UUID | None = None,
    thread_db_id: uuid.UUID | None = None,
    thread_title: str | None = None,
    is_demo: bool = True,
    endpoint: str = "/query",
    doc_count: int = 0,
    ocr_pages: int = 0,
    request: Request | None = None,
    rate_reservation: RateLimitReservation | None = None,
):
    settings = get_settings()
    classification_data: dict | None = None
    tool_updates: list[str] = []
    tracker = TokenTracker()
    completed = False

    search_limit = settings.demo_max_search_calls if is_demo else settings.user_max_search_calls
    reset_search_budget(search_limit)

    def _emit_status(text: str) -> str:
        if text not in tool_updates:
            tool_updates.append(text)
        return sse_event("status", text)

    try:
        if thread_db_id is not None:
            yield sse_event(
                "thread",
                {"id": str(thread_db_id), "title": thread_title or "New Research Run"},
            )

        if not settings.groq_configured:
            err_msg = (
                "Configuration Error: GROQ_API_KEY is not configured in backend/.env.\n\n"
                "To fix this:\n"
                "1. Open 'backend/.env'\n"
                "2. Add your Groq API key: GROQ_API_KEY=gsk_...\n"
                "3. Restart the backend server."
            )
            if rate_reservation is not None:
                await rate_reservation.refund()
            await persist_assistant_outcome(
                user_id=user_id,
                thread_db_id=thread_db_id,
                is_demo=is_demo,
                endpoint=endpoint,
                content=err_msg,
                status="error",
                tool_updates=tool_updates,
                doc_count=doc_count,
                ocr_pages=ocr_pages,
                subject_key=rate_reservation.subject_key if rate_reservation else None,
            )
            yield sse_event("error", err_msg)
            yield sse_event("done")
            return

        history_context, history_truncated, should_summarize = build_history_window(
            history, summary=thread_summary
        )
        tracker.history_truncated = history_truncated

        if documents:
            yield _emit_status(f"Analyzing {len(documents)} submitted document(s)…")

        yield _emit_status("Classifying query…")
        classification = await classify_query(query, history_context=history_context, tracker=tracker)
        if is_demo and classification.complexity == "complex":
            classification = classification.model_copy(update={"complexity": "moderate"})

        classification_data = {
            "intent": classification.intent,
            "complexity": classification.complexity,
            "needs_tools": True if documents else classification.needs_tools,
        }
        yield sse_event("classification", classification_data)

        if await _is_client_disconnected(request):
            logger.info("Client disconnected before research stage — cancelling run.")
            return

        yield _emit_status("Starting research…")

        if documents or classification.needs_tools:
            research_transcript, research_events = await run_research_agent(
                classification,
                thread_id,
                documents=documents,
                history_context=history_context,
            )
            for event in research_events:
                try:
                    parsed = json.loads(event.removeprefix("data: ").strip())
                    if parsed.get("type") == "status" and parsed.get("content") not in tool_updates:
                        tool_updates.append(parsed["content"])
                except Exception:
                    pass
                yield event
        else:
            yield _emit_status("Generating direct response…")
            direct_prompt = (
                f"{history_context}\n\n[Current Query]\n{classification.original_query}"
                if history_context
                else classification.original_query
            )
            response = await research_model.ainvoke(
                [
                    SystemMessage(content=DIRECT_ANSWER_PROMPT),
                    HumanMessage(content=direct_prompt),
                ]
            )
            research_transcript = content_to_text(response.content)
            tracker.record_response(response, fallback_input=direct_prompt, fallback_output=research_transcript)
            yield _emit_status("Direct response generated")

        tracker.search_calls = get_search_calls_used()

        if await _is_client_disconnected(request):
            logger.info("Client disconnected before synthesis — cancelling run.")
            return

        if not research_transcript.strip():
            logger.warning("Research returned empty transcript — falling back to direct model knowledge.")
            yield _emit_status("Tokens/context limit reached — generating direct response…")
            fallback_model = classifier_model if classifier_model else research_model
            fallback_prompt = (
                f"{history_context}\n\nPlease answer this inquiry clearly and thoroughly:\n{query}"
                if history_context
                else f"Please answer this inquiry clearly and thoroughly:\n{query}"
            )
            response = await fallback_model.ainvoke(
                [
                    SystemMessage(content=DIRECT_ANSWER_PROMPT),
                    HumanMessage(content=fallback_prompt),
                ]
            )
            research_transcript = content_to_text(response.content)
            tracker.record_response(response, fallback_input=fallback_prompt, fallback_output=research_transcript)

        if not research_transcript.strip():
            raise ValueError("Research returned no findings even after fallback.")

        yield _emit_status("Synthesizing final report…")
        report = await synthesize_response(
            original_query=classification.original_query,
            research_transcript=research_transcript,
            tracker=tracker,
        )
        report_dict = report.model_dump(mode="json")

        # Best-effort accounting for the agent loop if no usage metadata was captured
        if tracker.total_tokens == 0:
            tracker.prompt_tokens = len(research_transcript) // 4
            tracker.completion_tokens = len(json.dumps(report_dict)) // 4
            tracker.total_tokens = tracker.prompt_tokens + tracker.completion_tokens

        if rate_reservation is not None:
            await rate_reservation.record_tokens(tracker.total_tokens)

        await persist_assistant_outcome(
            user_id=user_id,
            thread_db_id=thread_db_id,
            is_demo=is_demo,
            endpoint=endpoint,
            content=format_report_markdown(report),
            status="completed",
            report_json=report_dict,
            classification_json=classification_data,
            tool_updates=tool_updates,
            doc_count=doc_count,
            ocr_pages=ocr_pages,
            prompt_tokens=tracker.prompt_tokens,
            completion_tokens=tracker.completion_tokens,
            total_tokens=tracker.total_tokens,
            search_calls=tracker.search_calls,
            subject_key=rate_reservation.subject_key if rate_reservation else None,
        )

        if should_summarize and thread_db_id is not None and history:
            await maybe_update_thread_summary(
                thread_db_id=thread_db_id,
                history=history,
                existing_summary=thread_summary,
                summary_message_count=summary_message_count,
                summarizer_model=classifier_model,
            )

        completed = True
        yield sse_event("result", report_dict)
        yield sse_event(
            "usage",
            {
                **tracker.to_dict(),
                "search_limit": search_limit,
                "remaining_today": rate_reservation.remaining_today if rate_reservation else None,
                "daily_limit": rate_reservation.daily_limit if rate_reservation else None,
                "reset_at": rate_reservation.reset_at if rate_reservation else None,
                "is_demo": is_demo,
            },
        )
        yield sse_event("done")

    except Exception as exc:
        logger.exception("Failed to process query: %s", query)
        friendly_error = format_error_message(exc)
        if not completed and rate_reservation is not None:
            await rate_reservation.refund()
        await persist_assistant_outcome(
            user_id=user_id,
            thread_db_id=thread_db_id,
            is_demo=is_demo,
            endpoint=endpoint,
            content=friendly_error,
            status="error",
            classification_json=classification_data,
            tool_updates=tool_updates,
            doc_count=doc_count,
            ocr_pages=ocr_pages,
            prompt_tokens=tracker.prompt_tokens,
            completion_tokens=tracker.completion_tokens,
            total_tokens=tracker.total_tokens,
            search_calls=get_search_calls_used(),
            subject_key=rate_reservation.subject_key if rate_reservation else None,
        )
        yield sse_event("error", friendly_error)
        yield sse_event("done")
    finally:
        if rate_reservation is not None:
            await rate_reservation.release()


def process_user_query(
    query: str,
    thread_id: str,
    documents: list[dict] | None = None,
    **kwargs,
):
    return StreamingResponse(
        stream_user_query(query, thread_id, documents=documents, **kwargs),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
