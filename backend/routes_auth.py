from auth import get_current_user
from config import get_settings
from db_models import User
from fastapi import APIRouter, Depends
from schemas import UserOut

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config")
def get_auth_config():
    settings = get_settings()
    return {
        "supabase_configured": settings.supabase_configured,
        "providers": ["email", "google", "github"],
        "demo_daily_limit": settings.demo_daily_limit,
        "user_daily_limit": settings.user_daily_limit,
        "user_doc_daily_limit": settings.user_doc_daily_limit,
    }


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user
