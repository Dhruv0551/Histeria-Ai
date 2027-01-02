import logging
import math
import uuid
from dataclasses import dataclass
from typing import Any

from database import get_session_factory
from db_models import Thread
from sqlalchemy import update

logger = logging.getLogger(__name__)

# Calibrated char-to-token approximation (no external tokenizer download needed).
# Slightly conservative (~3.7 chars/token) so hard provider limits aren't tripped.
_CHARS_PER_TOKEN = 3.7

HISTORY_MAX_TOKENS = 1600
HISTORY_RECENT_MESSAGES = 6
SUMMARY_TRIGGER_COUNT = 8
FINDINGS_MAX_TOKENS = 2200
DOC_CONTEXT_MAX_TOKENS = 6000


def estimate_tokens(text: str | None) -> int:
    if not text:
        return 0
    return max(1, math.ceil(len(text) / _CHARS_PER_TOKEN))


def truncate_to_token_budget(
    text: str,
    max_tokens: int,
    *,
    mode: str = "head_tail",
    marker: str = "\n\n[... truncated for context budget ...]\n\n",
) -> tuple[str, bool]:
    if not text or max_tokens <= 0:
        return "", bool(text)
    max_chars = max(64, int(max_tokens * _CHARS_PER_TOKEN))
    if len(text) <= max_chars:
        return text, False

    if mode == "head":
        return text[:max_chars].rstrip() + "\n[... truncated ...]", True
    if mode == "tail":
        return "[... truncated ...]\n" + text[-max_chars:].lstrip(), True

    usable = max(32, max_chars - len(marker))
    head_len = int(usable * 0.4)
    tail_len = usable - head_len
    return f"{text[:head_len].rstrip()}{marker}{text[-tail_len:].lstrip()}", True


def extract_response_usage(response: Any) -> tuple[int, int, int]:
    """Extract (prompt_tokens, completion_tokens, total_tokens) from a LangChain message."""
    if response is None:
        return 0, 0, 0

    meta = getattr(response, "usage_metadata", None)
    if isinstance(meta, dict):
        inp = int(meta.get("input_tokens") or 0)
        out = int(meta.get("output_tokens") or 0)
        total = int(meta.get("total_tokens") or (inp + out))
        if total > 0:
            return inp, out, total

    resp_meta = getattr(response, "response_metadata", None)
    if isinstance(resp_meta, dict):
        token_usage = resp_meta.get("token_usage") or resp_meta.get("usage") or {}
        if isinstance(token_usage, dict):
            inp = int(token_usage.get("prompt_tokens") or token_usage.get("input_tokens") or 0)
            out = int(token_usage.get("completion_tokens") or token_usage.get("output_tokens") or 0)
            total = int(token_usage.get("total_tokens") or (inp + out))
            if total > 0:
                return inp, out, total

    return 0, 0, 0


@dataclass
class TokenTracker:
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    search_calls: int = 0
    history_truncated: bool = False

    def record_response(self, response: Any, fallback_input: str = "", fallback_output: str = "") -> None:
        inp, out, total = extract_response_usage(response)
        if total == 0:
            inp = estimate_tokens(fallback_input)
            out = estimate_tokens(fallback_output)
            total = inp + out
        self.prompt_tokens += inp
        self.completion_tokens += out
        self.total_tokens += total

    def to_dict(self) -> dict:
        return {
            "prompt_tokens": self.prompt_tokens,
            "completion_tokens": self.completion_tokens,
            "total_tokens": self.total_tokens,
            "search_calls": self.search_calls,
            "history_truncated": self.history_truncated,
        }


def build_history_window(
    history: list[dict] | None,
    summary: str | None = None,
    *,
    max_tokens: int = HISTORY_MAX_TOKENS,
    max_recent: int = HISTORY_RECENT_MESSAGES,
) -> tuple[str, bool, bool]:
    """
    Build a token-bounded conversation history block.
    Returns (formatted_context, was_truncated, should_refresh_summary).
    """
    clean_history = [
        {
            "role": str(msg.get("role") or "").upper(),
            "content": str(msg.get("content") or "").strip(),
        }
        for msg in (history or [])
        if str(msg.get("role") or "").lower() in {"user", "assistant"}
        and str(msg.get("content") or "").strip()
    ]

    blocks: list[str] = []
    remaining_tokens = max_tokens
    truncated = False

    if summary and summary.strip():
        summary_budget = min(450, max_tokens // 3)
        bounded_summary, was_cut = truncate_to_token_budget(
            summary.strip(), summary_budget, mode="head"
        )
        truncated = truncated or was_cut
        blocks.append(f"[Earlier Conversation Summary]\n{bounded_summary}")
        remaining_tokens -= estimate_tokens(bounded_summary)

    recent = clean_history[-max_recent:]
    if len(clean_history) > max_recent:
        truncated = True

    selected_turns: list[str] = []
    per_turn_cap = max(180, remaining_tokens // 2)
    for msg in reversed(recent):
        content, was_cut = truncate_to_token_budget(msg["content"], per_turn_cap, mode="head")
        turn_text = f"{msg['role']}: {content}"
        cost = estimate_tokens(turn_text)
        if selected_turns and cost > remaining_tokens:
            truncated = True
            break
        if cost <= remaining_tokens or not selected_turns:
            selected_turns.append(turn_text)
            remaining_tokens -= cost
            truncated = truncated or was_cut

    selected_turns.reverse()
    if selected_turns:
        blocks.append("[Recent Conversation History]\n" + "\n\n".join(selected_turns))

    should_summarize = len(clean_history) >= SUMMARY_TRIGGER_COUNT
    return "\n\n".join(blocks), truncated, should_summarize


async def maybe_update_thread_summary(
    *,
    thread_db_id: uuid.UUID,
    history: list[dict],
    existing_summary: str | None,
    summary_message_count: int,
    summarizer_model: Any,
) -> None:
    """Condense older thread turns into a compact rolling summary stored on Thread."""
    cutoff = max(0, len(history) - HISTORY_RECENT_MESSAGES)
    if cutoff <= summary_message_count or cutoff < 2:
        return

    older_turns = history[summary_message_count:cutoff]
    if not older_turns:
        return

    transcript_lines = []
    for msg in older_turns:
        role = str(msg.get("role") or "").upper()
        content = str(msg.get("content") or "").strip()
        if role in {"USER", "ASSISTANT"} and content:
            clipped, _ = truncate_to_token_budget(content, 260, mode="head")
            transcript_lines.append(f"{role}: {clipped}")

    if not transcript_lines:
        return

    raw_batch = "\n\n".join(transcript_lines)
    raw_batch, _ = truncate_to_token_budget(raw_batch, 1400, mode="head_tail")

    prompt = (
        "Update this concise rolling summary of a research conversation in <= 160 words. "
        "Preserve key topics, user goals, decisions, entities, and important conclusions. "
        "Return plain text only.\n\n"
        f"Existing summary:\n{existing_summary or 'None'}\n\n"
        f"New turns to fold in:\n{raw_batch}"
    )

    try:
        from langchain.messages import HumanMessage

        response = await summarizer_model.ainvoke([HumanMessage(content=prompt)])
        new_summary = str(getattr(response, "content", "") or "").strip()
        if not new_summary:
            return
        new_summary, _ = truncate_to_token_budget(new_summary, 320, mode="head")
        factory = get_session_factory()
        async with factory() as db:
            await db.execute(
                update(Thread)
                .where(Thread.id == thread_db_id)
                .values(summary=new_summary, summary_message_count=cutoff)
            )
            await db.commit()
    except Exception as exc:
        logger.warning("Failed to update rolling thread summary: %s", exc)
