from datetime import datetime
from typing import Any, Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field


class Query(BaseModel):
    query: str
    thread_id: str | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str | None = None
    avatar_url: str | None = None
    auth_provider: str
    role: str
    created_at: datetime
    last_login_at: datetime | None = None


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    filename: str
    mime_type: str | None = None
    size_bytes: int
    page_count: int | None = None
    ocr_pages: int = 0
    created_at: datetime


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    thread_id: UUID
    role: Literal["user", "assistant", "system"]
    content: str
    report_json: dict[str, Any] | None = None
    classification_json: dict[str, Any] | None = None
    tool_updates_json: list[str] | None = None
    token_count: int = 0
    status: str
    created_at: datetime
    attachments: list[AttachmentOut] = Field(default_factory=list)


class ThreadCreate(BaseModel):
    title: str | None = Field(default=None, max_length=200)


class ThreadUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    is_archived: bool | None = None


class ThreadSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    is_archived: bool
    message_count: int = 0
    created_at: datetime
    updated_at: datetime


class ThreadListOut(BaseModel):
    threads: list[ThreadSummaryOut]
    total: int


class ThreadDetailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    summary: str | None = None
    is_archived: bool
    created_at: datetime
    updated_at: datetime
    messages: list[MessageOut] = Field(default_factory=list)


class DemoMessageImport(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=50_000)
    report_json: dict[str, Any] | None = None
    tool_updates_json: list[str] | None = None


class ImportDemoRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    messages: list[DemoMessageImport] = Field(min_length=1, max_length=20)


class QueryClassification(BaseModel):
    intent: Literal["factual", "research", "comparison", "creative", "conversational"] = Field(
        description="Primary intent of the query."
    )
    complexity: Literal["simple", "moderate", "complex"] = Field(
        description="Estimated complexity."
    )
    needs_tools: bool = Field(
        description="Whether research tools should be used."
    )
    research_directive: str = Field(
        description="Specific task instruction for the research model."
    )
    original_query: str = Field(
        description="Verbatim user query."
    )


class Source(BaseModel):
    title: str = Field(description="Title of the Source")
    url: str = Field(description="Actual Source of the url")
    relevance: str = Field(description="What the Source Supports")


class ResponseFormat(BaseModel):
    answer: str = Field(description="Direct Answer of user's Query")
    key_points: list[str] = Field(description="Points Supporting the Answers")
    sources: list[Source] = Field(description="Sources actually consulted")
    limitations: list[str] = Field(description="Limitations if any, else leave empty")
