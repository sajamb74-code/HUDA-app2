from fastapi import APIRouter, Depends, HTTPException, status
from core.database import get_conn
from core.security import create_access_token, create_refresh_token, decode_token
from core.redis import client as redis_client
from core.config import settings
from models.user import SendOtpRequest, VerifyOtpRequest, TokenResponse, RefreshRequest
from repositories import user_repo
import asyncpg
import random
import string
import time

router = APIRouter(prefix="/auth", tags=["auth"])

# In-memory OTP store — used when Redis is unavailable
_otp_store: dict[str, tuple[str, float]] = {}
_attempts_store: dict[str, int] = {}


def _gen_otp() -> str:
    return "".join(random.choices(string.digits, k=settings.OTP_LENGTH))


def _otp_key(phone: str) -> str:
    return f"otp:{phone}"


def _attempts_key(phone: str) -> str:
    return f"otp_attempts:{phone}"


async def _store_otp(phone: str, otp: str) -> None:
    r = redis_client()
    if r:
        await r.setex(_otp_key(phone), settings.OTP_EXPIRE_MINUTES * 60, otp)
        await r.incr(_attempts_key(phone))
        await r.expire(_attempts_key(phone), 3600)
    else:
        _otp_store[phone] = (otp, time.time() + settings.OTP_EXPIRE_MINUTES * 60)
        _attempts_store[phone] = _attempts_store.get(phone, 0) + 1


async def _get_attempts(phone: str) -> int:
    r = redis_client()
    if r:
        val = await r.get(_attempts_key(phone))
        return int(val) if val else 0
    return _attempts_store.get(phone, 0)


async def _get_otp(phone: str) -> str | None:
    r = redis_client()
    if r:
        return await r.get(_otp_key(phone))
    entry = _otp_store.get(phone)
    if not entry:
        return None
    otp, expires = entry
    if time.time() > expires:
        del _otp_store[phone]
        return None
    return otp


async def _clear_otp(phone: str) -> None:
    r = redis_client()
    if r:
        await r.delete(_otp_key(phone))
        await r.delete(_attempts_key(phone))
    else:
        _otp_store.pop(phone, None)
        _attempts_store.pop(phone, None)


@router.post("/send-otp")
async def send_otp(body: SendOtpRequest):
    attempts = await _get_attempts(body.phone)
    if attempts >= 5:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="too_many_attempts")

    otp = _gen_otp()
    await _store_otp(body.phone, otp)

    return {
        "success": True,
        "message": "otp_sent",
        "expires_in": settings.OTP_EXPIRE_MINUTES * 60,
        "dev_otp": otp if settings.APP_DEBUG else None,
    }


@router.post("/verify-otp", response_model=TokenResponse)
async def verify_otp(
    body: VerifyOtpRequest,
    conn=Depends(get_conn),
):
    print(f"[verify-otp] phone={body.phone}, otp={body.otp}")

    stored = await _get_otp(body.phone)
    print(f"[verify-otp] stored OTP: {stored}")
    if not stored or stored != body.otp:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="invalid_otp")
    await _clear_otp(body.phone)

    print(f"[verify-otp] OTP check passed, looking up user...")
    user = await user_repo.get_by_phone(conn, body.phone)
    is_new = user is None
    print(f"[verify-otp] user found: {user is not None}, is_new: {is_new}")
    if is_new:
        user = await user_repo.create(conn, body.phone, body.language, body.user_type)

    fields: dict = {}
    if body.name:
        fields["name"] = body.name
    if body.gender:
        fields["gender"] = body.gender
    if body.user_type:
        fields["user_type"] = body.user_type
    if fields:
        user = await user_repo.update_profile(conn, str(user["id"]), fields)

    uid = str(user["id"])
    return TokenResponse(
        access_token=create_access_token(uid, {"is_new": is_new}),
        refresh_token=create_refresh_token(uid),
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(body: RefreshRequest):
    payload = decode_token(body.refresh_token)
    if payload.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token_type")
    uid = payload["sub"]
    return TokenResponse(
        access_token=create_access_token(uid),
        refresh_token=create_refresh_token(uid),
    )
