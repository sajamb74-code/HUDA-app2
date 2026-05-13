from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from core.security import decode_token
from core.database import get_conn, is_supabase_mode

bearer = HTTPBearer()


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    conn=Depends(get_conn),
) -> dict:
    payload = decode_token(credentials.credentials)
    if payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token_type")

    if is_supabase_mode():
        res = conn.table("users").select("id, phone, name, user_type, gender, language, nationality, permit_number").eq("id", payload["sub"]).maybe_single().execute()
        user = res.data
    else:
        row = await conn.fetchrow(
            "SELECT id, phone, name, user_type, gender, language, nationality, permit_number FROM users WHERE id=$1",
            payload["sub"],
        )
        user = dict(row) if row else None

    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="user_not_found")
    return user


async def get_current_staff(
    current_user: dict = Depends(get_current_user),
    conn=Depends(get_conn),
) -> dict:
    if is_supabase_mode():
        res = conn.table("staff").select("id, user_id, department, badge_number, full_name, rank, region, is_on_duty, is_active, staff_permissions(permission)").eq("user_id", current_user["id"]).eq("is_active", True).maybe_single().execute()
        if not res or not res.data:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_staff")
        staff = dict(res.data)
        staff["permissions"] = [p["permission"] for p in (staff.pop("staff_permissions", []) or [])]
        staff["staff_id"] = staff["id"]
    else:
        row = await conn.fetchrow(
            "SELECT s.*, array_agg(sp.permission) AS permissions "
            "FROM staff s "
            "LEFT JOIN staff_permissions sp ON sp.staff_id = s.id "
            "WHERE s.user_id=$1 AND s.is_active=true "
            "GROUP BY s.id",
            current_user["id"],
        )
        if not row:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="not_staff")
        staff = dict(row)
        staff["staff_id"] = staff["id"]
    print(f"[get_current_staff] staff_id={staff.get('staff_id')} user_id={current_user.get('id')}")
    return {**staff, "user": current_user}


def require_permission(permission: str):
    async def checker(staff: dict = Depends(get_current_staff)) -> dict:
        perms = staff.get("permissions") or []
        if "full_control" not in perms and permission not in perms:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="insufficient_permissions")
        return staff
    return checker
