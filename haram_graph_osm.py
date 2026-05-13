import asyncpg
from core.database import is_supabase_mode


async def get_by_phone(conn, phone: str) -> dict | None:
    if is_supabase_mode():
        res = conn.table("users").select("*").eq("phone", phone).maybe_single().execute()
        return res.data if res else None
    row = await conn.fetchrow("SELECT * FROM users WHERE phone=$1", phone)
    return dict(row) if row else None


async def get_by_id(conn, user_id: str) -> dict | None:
    if is_supabase_mode():
        res = conn.table("users").select("*").eq("id", user_id).maybe_single().execute()
        return res.data if res else None
    row = await conn.fetchrow("SELECT * FROM users WHERE id=$1", user_id)
    return dict(row) if row else None


async def get_staff_info(conn, user_id: str) -> dict | None:
    """Check if user is staff and return staff details with permissions"""
    if is_supabase_mode():
        res = conn.table("staff").select(
            "id, department, badge_number, full_name, rank, region, is_on_duty, is_active, staff_permissions(permission)"
        ).eq("user_id", user_id).eq("is_active", True).maybe_single().execute()
        if not res or not res.data:
            return None
        staff = res.data
        staff["permissions"] = [p["permission"] for p in (staff.pop("staff_permissions", []) or [])]
        return staff
    row = await conn.fetchrow(
        """
        SELECT s.id, s.department, s.badge_number, s.full_name, s.rank,
               s.region, s.is_on_duty, s.is_active,
               array_agg(sp.permission) FILTER (WHERE sp.permission IS NOT NULL) AS permissions
        FROM staff s
        LEFT JOIN staff_permissions sp ON sp.staff_id = s.id
        WHERE s.user_id = $1 AND s.is_active = true
        GROUP BY s.id
        """,
        user_id,
    )
    if not row:
        return None
    return dict(row)


async def create(conn, phone: str, language: str, user_type: str) -> dict:
    if is_supabase_mode():
        res = conn.table("users").insert({"phone": phone, "language": language, "user_type": user_type}).execute()
        return res.data[0]
    row = await conn.fetchrow(
        "INSERT INTO users (phone, language, user_type) VALUES ($1,$2,$3) RETURNING *",
        phone, language, user_type,
    )
    return dict(row)


async def update_profile(conn, user_id: str, fields: dict) -> dict:
    if is_supabase_mode():
        res = conn.table("users").update(fields).eq("id", user_id).execute()
        return res.data[0]
    set_parts = [f"{k}=${i+2}" for i, k in enumerate(fields.keys())]
    values = list(fields.values())
    row = await conn.fetchrow(
        f"UPDATE users SET {', '.join(set_parts)}, updated_at=NOW() WHERE id=$1 RETURNING *",
        user_id, *values,
    )
    return dict(row)


async def upsert_location(conn, user_id: str, data: dict) -> None:
    if is_supabase_mode():
        conn.table("user_locations").insert({
            "user_id": user_id,
            "lat": data["lat"],
            "lng": data["lng"],
            "altitude": data.get("altitude"),
            "floor": data.get("floor", 0),
            "heading": data.get("heading"),
            "accuracy": data.get("accuracy"),
        }).execute()
        return
    await conn.execute(
        """
        INSERT INTO user_locations (user_id, lat, lng, altitude, floor, heading, accuracy)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
        """,
        user_id, data["lat"], data["lng"],
        data.get("altitude"), data.get("floor", 0),
        data.get("heading"), data.get("accuracy"),
    )


async def get_latest_location(conn, user_id: str) -> dict | None:
    if is_supabase_mode():
        res = conn.table("user_locations").select("*").eq("user_id", user_id).order("recorded_at", desc=True).limit(1).maybe_single().execute()
        return res.data if res else None
    row = await conn.fetchrow(
        "SELECT * FROM user_locations WHERE user_id=$1 ORDER BY recorded_at DESC LIMIT 1",
        user_id,
    )
    return dict(row) if row else None


# ============================================================================
# Push Notification Tokens
# ============================================================================

async def save_push_token(conn, user_id: str, push_token: str, device_type: str = "unknown") -> bool:
    """Save or update user's push notification token"""
    try:
        if is_supabase_mode():
            conn.table("user_devices").upsert({
                "user_id": user_id,
                "push_token": push_token,
                "device_type": device_type,
                "is_active": True,
            }).execute()
            return True
        await conn.execute(
            """
            INSERT INTO user_devices (user_id, push_token, device_type, is_active, updated_at)
            VALUES ($1, $2, $3, true, NOW())
            ON CONFLICT (user_id, push_token) DO UPDATE SET
                device_type = EXCLUDED.device_type,
                is_active = true,
                updated_at = NOW()
            """,
            user_id, push_token, device_type
        )
        return True
    except Exception as e:
        print(f"Error saving push token: {e}")
        return False


async def get_user_push_tokens(conn, user_id: str) -> list[str]:
    """Get all active push tokens for a user"""
    if is_supabase_mode():
        res = conn.table("user_devices").select("push_token").eq("user_id", user_id).eq("is_active", True).execute()
        return [r["push_token"] for r in (res.data or [])]
    rows = await conn.fetch(
        """
        SELECT push_token FROM user_devices
        WHERE user_id = $1 AND is_active = true
        ORDER BY updated_at DESC
        """,
        user_id
    )
    return [r["push_token"] for r in rows]


async def remove_push_token(conn, user_id: str, push_token: str) -> bool:
    """Mark a push token as inactive (e.g., on logout)"""
    try:
        if is_supabase_mode():
            conn.table("user_devices").update({"is_active": False}).eq("user_id", user_id).eq("push_token", push_token).execute()
            return True
        await conn.execute(
            """
            UPDATE user_devices
            SET is_active = false, updated_at = NOW()
            WHERE user_id = $1 AND push_token = $2
            """,
            user_id, push_token
        )
        return True
    except Exception as e:
        print(f"Error removing push token: {e}")
        return False
