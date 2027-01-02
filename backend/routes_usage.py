from auth import get_optional_user
from db_models import User
from fastapi import APIRouter, Depends, Request, Response
from rate_limiter import (
    attach_demo_cookie,
    get_client_ip,
    get_usage_snapshot,
    resolve_demo_identity,
)

router = APIRouter(tags=["usage"])


@router.get("/usage")
async def get_usage(
    request: Request,
    response: Response,
    current_user: User | None = Depends(get_optional_user),
):
    demo_id = None
    if current_user is None:
        demo_id, signed_cookie = resolve_demo_identity(request)
        attach_demo_cookie(response, signed_cookie)

    return await get_usage_snapshot(
        user_id=current_user.id if current_user else None,
        demo_id=demo_id,
        ip_address=get_client_ip(request),
    )
