import asyncpg
import random
import string
from core.database import is_supabase_mode


def _gen_code() -> str:
    return "".join(random.choices(string.digits, k=6))


async def create(conn, name: str, owner_id: str) -> dict:
    if is_supabase_mode():
        code = _gen_code()
        res = conn.table("groups").insert({"name": name, "code": code, "owner_id": owner_id}).execute()
        group = res.data[0]
        conn.table("group_members").insert({"group_id": group["id"], "user_id": owner_id, "role": "owner"}).execute()
        return group
    for _ in range(10):
        code = _gen_code()
        exists = await conn.fetchval("SELECT 1 FROM groups WHERE code=$1", code)
        if not exists:
            break
    row = await conn.fetchrow(
        "INSERT INTO groups (name, code, owner_id) VALUES ($1,$2,$3) RETURNING *",
        name, code, owner_id,
    )
    await conn.execute(
        "INSERT INTO group_members (group_id, user_id, role) VALUES ($1,$2,'owner')",
        str(row["id"]), owner_id,
    )
    return dict(row)


async def get_by_code(conn, code: str) -> dict | None:
    if is_supabase_mode():
        res = conn.table("groups").select("*").eq("code", code).eq("is_active", True).maybe_single().execute()
        return res.data if res else None
    row = await conn.fetchrow("SELECT * FROM groups WHERE code=$1 AND is_active=true", code)
    return dict(row) if row else None


async def get_by_id(conn, group_id: str) -> dict | None:
    if is_supabase_mode():
        res = conn.table("groups").select("*").eq("id", group_id).eq("is_active", True).maybe_single().execute()
        return res.data if res else None
    row = await conn.fetchrow("SELECT * FROM groups WHERE id=$1 AND is_active=true", group_id)
    return dict(row) if row else None


async def is_member(conn, group_id: str, user_id: str) -> bool:
    if is_supabase_mode():
        res = conn.table("group_members").select("id").eq("group_id", group_id).eq("user_id", user_id).eq("is_active", True).maybe_single().execute()
        return (res is not None) and (res.data is not None)
    return bool(await conn.fetchval(
        "SELECT 1 FROM group_members WHERE group_id=$1 AND user_id=$2 AND is_active=true",
        group_id, user_id,
    ))


async def join(conn, group_id: str, user_id: str) -> None:
    if is_supabase_mode():
        conn.table("group_members").upsert(
            {"group_id": group_id, "user_id": user_id, "role": "member", "is_active": True},
            on_conflict="group_id,user_id"
        ).execute()
        return
    await conn.execute(
        """
        INSERT INTO group_members (group_id, user_id, role)
        VALUES ($1,$2,'member')
        ON CONFLICT (group_id, user_id) DO UPDATE SET is_active=true
        """,
        group_id, user_id,
    )


async def leave(conn, group_id: str, user_id: str) -> None:
    if is_supabase_mode():
        conn.table("group_members").update({"is_active": False}).eq("group_id", group_id).eq("user_id", user_id).execute()
        return
    await conn.execute(
        "UPDATE group_members SET is_active=false WHERE group_id=$1 AND user_id=$2",
        group_id, user_id,
    )


async def get_members_with_location(conn, group_id: str) -> list[dict]:
    if is_supabase_mode():
        res = conn.table("group_members").select("user_id, role, users(id, name, phone)").eq("group_id", group_id).eq("is_active", True).execute()
        members = []
        for m in (res.data or []):
            user = m.get("users", {}) or {}
            loc = {}
            try:
                loc_res = conn.table("user_locations").select("lat, lng, floor, recorded_at").eq("user_id", m["user_id"]).order("recorded_at", desc=True).limit(1).maybe_single().execute()
                if loc_res and loc_res.data:
                    loc = loc_res.data
            except Exception:
                pass
            members.append({
                "user_id": m["user_id"],
                "name": user.get("name"),
                "phone": user.get("phone"),
                "role": m["role"],
                "lat": loc.get("lat"),
                "lng": loc.get("lng"),
                "floor": loc.get("floor"),
                "last_updated": loc.get("recorded_at"),
            })
        return members
    rows = await conn.fetch(
        """
        SELECT u.id AS user_id, u.name, u.phone, gm.role,
               ul.lat, ul.lng, ul.floor, ul.recorded_at as last_updated
        FROM group_members gm
        JOIN users u ON u.id = gm.user_id
        LEFT JOIN LATERAL (
            SELECT lat, lng, floor, recorded_at FROM user_locations
            WHERE user_id = u.id ORDER BY recorded_at DESC LIMIT 1
        ) ul ON true
        WHERE gm.group_id=$1 AND gm.is_active=true
        """,
        group_id,
    )
    return [dict(r) for r in rows]


async def add_message(conn, group_id: str, sender_id: str, content: str, msg_type: str) -> dict:
    if is_supabase_mode():
        res = conn.table("group_messages").insert({"group_id": group_id, "sender_id": sender_id, "content": content, "type": msg_type}).execute()
        return res.data[0]
    row = await conn.fetchrow(
        "INSERT INTO group_messages (group_id, sender_id, content, type) VALUES ($1,$2,$3,$4) RETURNING *",
        group_id, sender_id, content, msg_type,
    )
    return dict(row)


async def get_messages(conn, group_id: str, limit: int = 50, offset: int = 0) -> list[dict]:
    if is_supabase_mode():
        res = conn.table("group_messages").select("*, users(name)").eq("group_id", group_id).eq("is_deleted", False).order("sent_at", desc=True).limit(limit).execute()
        results = []
        for r in (res.data or []):
            r["sender_name"] = (r.pop("users", {}) or {}).get("name")
            results.append(r)
        return results
    rows = await conn.fetch(
        """
        SELECT gm.*, u.name AS sender_name FROM group_messages gm
        JOIN users u ON u.id = gm.sender_id
        WHERE gm.group_id=$1 AND gm.is_deleted=false
        ORDER BY gm.sent_at DESC LIMIT $2 OFFSET $3
        """,
        group_id, limit, offset,
    )
    return [dict(r) for r in rows]


async def get_user_groups(conn, user_id: str) -> list[dict]:
    """Get all groups for a user with creator info"""
    if is_supabase_mode():
        res = conn.table("group_members").select("group_id, groups(id, name, code, owner_id, max_members)").eq("user_id", user_id).eq("is_active", True).execute()
        groups = []
        for m in (res.data or []):
            g = m.get("groups", {}) or {}
            if g:
                count_res = conn.table("group_members").select("id", count="exact").eq("group_id", g["id"]).eq("is_active", True).execute()
                g["created_by"] = g.pop("owner_id", None)
                g["member_count"] = count_res.count or 0
                groups.append(g)
        return groups
    rows = await conn.fetch(
        """
        SELECT g.id, g.name, g.code, g.owner_id as created_by, g.max_members,
               COUNT(gm2.id) AS member_count
        FROM groups g
        JOIN group_members gm ON gm.group_id = g.id AND gm.user_id=$1 AND gm.is_active=true
        JOIN group_members gm2 ON gm2.group_id = g.id AND gm2.is_active=true
        WHERE g.is_active=true
        GROUP BY g.id, g.name, g.code, g.owner_id, g.max_members
        """,
        user_id,
    )
    return [dict(r) for r in rows]


# ============================================================================
# ALERTS SYSTEM
# ============================================================================

async def add_alert(conn, group_id: str, sender_id: str, sender_name: str, alert_type: str, message: str | None = None) -> dict:
    """Add alert to group and create notifications for all members"""
    if is_supabase_mode():
        res = conn.table("group_alerts").insert({"group_id": group_id, "sender_id": sender_id, "sender_name": sender_name, "type": alert_type, "message": message}).execute()
        return res.data[0] if res.data else {}
    row = await conn.fetchrow(
        """
        INSERT INTO group_alerts (group_id, sender_id, sender_name, type, message)
        VALUES ($1, $2, $3, $4, $5) RETURNING *
        """,
        group_id, sender_id, sender_name, alert_type, message
    )
    return dict(row) if row else {}


async def get_alerts_for_user(conn, group_id: str, user_id: str, limit: int = 50) -> list[dict]:
    """Get alerts for a specific user in a group"""
    if is_supabase_mode():
        res = conn.table("group_alerts").select("*").eq("group_id", group_id).eq("is_active", True).order("created_at", desc=True).limit(limit).execute()
        alerts = []
        for a in (res.data or []):
            try:
                ack_res = conn.table("group_alert_views").select("alert_id").eq("alert_id", a["id"]).eq("user_id", user_id).maybe_single().execute()
                a["acknowledged"] = ack_res is not None and ack_res.data is not None
            except Exception:
                a["acknowledged"] = False
            alerts.append(a)
        return alerts
    rows = await conn.fetch(
        """
        SELECT ga.*,
               CASE WHEN gav.user_id IS NOT NULL THEN true ELSE false END as acknowledged
        FROM group_alerts ga
        LEFT JOIN group_alert_views gav ON gav.alert_id = ga.id AND gav.user_id = $3
        WHERE ga.group_id = $1 AND ga.is_active = true
        ORDER BY ga.created_at DESC
        LIMIT $2
        """,
        group_id, limit, user_id
    )
    return [dict(r) for r in rows]


async def acknowledge_alert(conn, alert_id: str, user_id: str) -> None:
    """Mark alert as acknowledged by user (triggers haptic on device)"""
    if is_supabase_mode():
        conn.table("group_alert_views").upsert({"alert_id": alert_id, "user_id": user_id}).execute()
        return
    await conn.execute(
        """
        INSERT INTO group_alert_views (alert_id, user_id, acknowledged_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (alert_id, user_id) DO NOTHING
        """,
        alert_id, user_id
    )


# ============================================================================
# LOCATION TRACKING & SHARING
# ============================================================================

async def update_user_location(conn, user_id: str, group_id: str, lat: float, lng: float, floor: int = 0, accuracy: float | None = None, heading: float | None = None) -> dict:
    """Update user location in user_locations table"""
    if is_supabase_mode():
        conn.table("user_locations").insert({"user_id": user_id, "lat": lat, "lng": lng, "altitude": 0, "floor": floor, "heading": heading, "accuracy": accuracy}).execute()
        conn.table("group_member_locations").upsert({"group_id": group_id, "user_id": user_id, "lat": lat, "lng": lng, "floor": floor, "accuracy": accuracy, "heading": heading}).execute()
        return {"user_id": user_id, "group_id": group_id, "lat": lat, "lng": lng, "floor": floor}
    await conn.execute(
        """
        INSERT INTO user_locations (user_id, lat, lng, altitude, floor, heading, accuracy)
        VALUES ($1, $2, $3, 0, $4, $5, $6)
        """,
        user_id, lat, lng, floor, heading, accuracy
    )
    await conn.execute(
        """
        INSERT INTO group_member_locations (group_id, user_id, lat, lng, floor, accuracy, heading)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (group_id, user_id) DO UPDATE SET
            lat = EXCLUDED.lat, lng = EXCLUDED.lng, floor = EXCLUDED.floor,
            accuracy = EXCLUDED.accuracy, heading = EXCLUDED.heading, updated_at = NOW()
        """,
        group_id, user_id, lat, lng, floor, accuracy, heading
    )
    return {"user_id": user_id, "group_id": group_id, "lat": lat, "lng": lng, "floor": floor}


async def get_location_sharing_settings(conn, group_id: str) -> dict[str, dict]:
    """Get location sharing settings for all members in a group"""
    if is_supabase_mode():
        res = conn.table("group_location_sharing").select("user_id, share_with_all, share_with").eq("group_id", group_id).execute()
        return {r["user_id"]: r for r in (res.data or [])}
    rows = await conn.fetch(
        """
        SELECT user_id, share_with_all, share_with
        FROM group_location_sharing WHERE group_id = $1
        """,
        group_id
    )
    return {str(r["user_id"]): dict(r) for r in rows}


async def get_user_sharing_settings(conn, group_id: str, user_id: str) -> dict:
    """Get location sharing settings for a specific user"""
    if is_supabase_mode():
        res = conn.table("group_location_sharing").select("*").eq("group_id", group_id).eq("user_id", user_id).maybe_single().execute()
        if res and res.data:
            return res.data
        return {"user_id": user_id, "share_with_all": False, "share_with": []}
    row = await conn.fetchrow(
        """
        SELECT user_id, share_with_all, share_with
        FROM group_location_sharing WHERE group_id = $1 AND user_id = $2
        """,
        group_id, user_id
    )
    if row:
        return dict(row)
    return {"user_id": user_id, "share_with_all": False, "share_with": []}


async def update_location_sharing(conn, group_id: str, user_id: str, share_with_all: bool, share_with: list[str]) -> None:
    """Update location sharing preferences for a user"""
    if is_supabase_mode():
        conn.table("group_location_sharing").upsert({"group_id": group_id, "user_id": user_id, "share_with_all": share_with_all, "share_with": share_with}).execute()
        return
    await conn.execute(
        """
        INSERT INTO group_location_sharing (group_id, user_id, share_with_all, share_with)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (group_id, user_id) DO UPDATE SET
            share_with_all = EXCLUDED.share_with_all,
            share_with = EXCLUDED.share_with, updated_at = NOW()
        """,
        group_id, user_id, share_with_all, share_with
    )
