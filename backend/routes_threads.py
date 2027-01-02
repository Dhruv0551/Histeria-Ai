import re
from uuid import UUID

from auth import get_current_user
from database import get_db
from db_models import Message, Thread, User
from fastapi import APIRouter, Depends, HTTPException, Query, status
from schemas import (
    ImportDemoRequest,
    ThreadCreate,
    ThreadDetailOut,
    ThreadListOut,
    ThreadSummaryOut,
    ThreadUpdate,
)
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

router = APIRouter(prefix="/threads", tags=["threads"])


def generate_thread_title(text: str, max_length: int = 72) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return "New Research Run"
    if len(cleaned) <= max_length:
        return cleaned
    trimmed = cleaned[:max_length].rsplit(" ", 1)[0].strip()
    return f"{trimmed or cleaned[:max_length]}…"


async def get_owned_thread(
    db: AsyncSession,
    user: User,
    thread_id: UUID,
    *,
    with_messages: bool = False,
) -> Thread:
    stmt = select(Thread).where(Thread.id == thread_id, Thread.user_id == user.id)
    if with_messages:
        stmt = stmt.options(selectinload(Thread.messages).selectinload(Message.attachments))
    result = await db.execute(stmt)
    thread = result.scalar_one_or_none()
    if thread is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Thread not found.",
        )
    return thread


@router.get("", response_model=ThreadListOut)
async def list_threads(
    q: str | None = Query(default=None, max_length=120),
    include_archived: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    filters = [Thread.user_id == current_user.id]
    if not include_archived:
        filters.append(Thread.is_archived.is_(False))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(Thread.title.ilike(pattern))

    count_stmt = select(func.count(Thread.id)).where(*filters)
    total = (await db.execute(count_stmt)).scalar_one()

    msg_count_subq = (
        select(Message.thread_id, func.count(Message.id).label("message_count"))
        .group_by(Message.thread_id)
        .subquery()
    )

    list_stmt = (
        select(Thread, func.coalesce(msg_count_subq.c.message_count, 0).label("message_count"))
        .outerjoin(msg_count_subq, Thread.id == msg_count_subq.c.thread_id)
        .where(*filters)
        .order_by(Thread.updated_at.desc())
        .offset(offset)
        .limit(limit)
    )
    rows = (await db.execute(list_stmt)).all()

    items = [
        ThreadSummaryOut(
            id=thread.id,
            title=thread.title,
            is_archived=thread.is_archived,
            message_count=int(msg_count),
            created_at=thread.created_at,
            updated_at=thread.updated_at,
        )
        for thread, msg_count in rows
    ]
    return ThreadListOut(threads=items, total=int(total))


@router.post("", response_model=ThreadSummaryOut, status_code=status.HTTP_201_CREATED)
async def create_thread(
    payload: ThreadCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    title = generate_thread_title(payload.title) if payload.title else "New Research Run"
    thread = Thread(user_id=current_user.id, title=title)
    db.add(thread)
    await db.commit()
    await db.refresh(thread)
    return ThreadSummaryOut(
        id=thread.id,
        title=thread.title,
        is_archived=thread.is_archived,
        message_count=0,
        created_at=thread.created_at,
        updated_at=thread.updated_at,
    )


@router.post("/import", response_model=ThreadDetailOut, status_code=status.HTTP_201_CREATED)
async def import_demo_thread(
    payload: ImportDemoRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    first_user_msg = next((m.content for m in payload.messages if m.role == "user"), "")
    title = (
        generate_thread_title(payload.title)
        if payload.title
        else generate_thread_title(first_user_msg or "Imported Demo Run")
    )
    thread = Thread(user_id=current_user.id, title=title)
    db.add(thread)
    await db.flush()

    for item in payload.messages:
        db.add(
            Message(
                thread_id=thread.id,
                role=item.role,
                content=item.content,
                report_json=item.report_json,
                tool_updates_json=item.tool_updates_json,
                status="completed",
            )
        )

    await db.commit()
    return await get_owned_thread(db, current_user, thread.id, with_messages=True)


@router.get("/{thread_id}", response_model=ThreadDetailOut)
async def get_thread(
    thread_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await get_owned_thread(db, current_user, thread_id, with_messages=True)


@router.patch("/{thread_id}", response_model=ThreadSummaryOut)
async def update_thread(
    thread_id: UUID,
    payload: ThreadUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    thread = await get_owned_thread(db, current_user, thread_id)
    if payload.title is not None:
        thread.title = generate_thread_title(payload.title)
    if payload.is_archived is not None:
        thread.is_archived = payload.is_archived

    await db.commit()
    await db.refresh(thread)

    msg_count = (
        await db.execute(select(func.count(Message.id)).where(Message.thread_id == thread.id))
    ).scalar_one()

    return ThreadSummaryOut(
        id=thread.id,
        title=thread.title,
        is_archived=thread.is_archived,
        message_count=int(msg_count),
        created_at=thread.created_at,
        updated_at=thread.updated_at,
    )


@router.delete("/{thread_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_thread(
    thread_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    thread = await get_owned_thread(db, current_user, thread_id)
    await db.delete(thread)
    await db.commit()
