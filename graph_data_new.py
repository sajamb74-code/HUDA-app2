import asyncpg
from core.database import is_supabase_mode
from datetime import datetime, timezone, timedelta


async def create(conn, user_id: str, data: dict) -> dict:
    if is_supabase_mode():
        res = conn.table("emergency_requests").insert({
            "user_id": user_id, "type": data["type"],
            "lat": data.get("lat"), "lng": data.get("lng"),
            "floor": data.get("floor", 0),
            "description": data.get("description") or data.get("notes"),
            "media_url": data.get("media_url"),
        }).execute()
        return res.data[0]
    row = await conn.fetchrow(
        """
        INSERT INTO emergency_requests (user_id, type, lat, lng, floor, description, media_url)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *
        """,
        user_id, data["type"], data.get("lat"), data.get("lng"),
        data.get("floor", 0), data.get("description") or data.get("notes"), data.get("media_url"),
    )
    return dict(row)


async def get_active(conn) -> list[dict]:
    if is_supabase_mode():
        res = conn.table("emergency_requests").select("*, users(name, phone)").not_.in_("status", ["resolved", "false_alarm"]).order("created_at", desc=True).execute()
        results = []
        for r in (res.data or []):
            user = r.pop("users", {}) or {}
            r["user_name"] = user.get("name")
            r["user_phone"] = user.get("phone")
            results.append(r)
        return results
    rows = await conn.fetch(
        """
        SELECT er.*, u.name AS user_name, u.phone AS user_phone
        FROM emergency_requests er
        JOIN users u ON u.id = er.user_id
        WHERE er.status NOT IN ('resolved','false_alarm')
        ORDER BY er.created_at DESC
        """,
    )
    return [dict(r) for r in rows]


async def get_by_id(conn, req_id: str) -> dict | None:
    if is_supabase_mode():
        res = conn.table("emergency_requests").select("*").eq("id", req_id).maybe_single().execute()
        return res.data
    row = await conn.fetchrow("SELECT * FROM emergency_requests WHERE id=$1", req_id)
    return dict(row) if row else None


async def update_status(conn, req_id: str, staff_id: str, new_status: str, notes: str | None) -> dict:
    if is_supabase_mode():
        update_data = {"status": new_status, "assigned_staff": staff_id, "response_notes": notes}
        if new_status in ("resolved", "false_alarm"):
            update_data["resolved_at"] = datetime.now(timezone.utc).isoformat()
        res = conn.table("emergency_requests").update(update_data).eq("id", req_id).execute()
        return res.data[0]
    row = await conn.fetchrow(
        """
        UPDATE emergency_requests
        SET status=$2, assigned_staff=$3, response_notes=$4,
            assigned_at=CASE WHEN assigned_at IS NULL THEN NOW() ELSE assigned_at END,
            resolved_at=CASE WHEN $2 IN ('resolved','false_alarm') THEN NOW() ELSE NULL END
        WHERE id=$1 RETURNING *
        """,
        req_id, new_status, staff_id, notes,
    )
    return dict(row)


async def get_all(conn, limit: int = 100, offset: int = 0) -> list[dict]:
    """Get all emergency requests with user info, ordered by newest first"""
    if is_supabase_mode():
        res = conn.table("emergency_requests").select(
            "*, users(name, phone)"
        ).order("created_at", desc=True).limit(limit).execute()
        results = []
        for r in (res.data or []):
            user = r.pop("users", {}) or {}
            r["user_name"] = user.get("name")
            r["user_phone"] = user.get("phone")
            results.append(r)
        return results
    rows = await conn.fetch(
        """
        SELECT er.*, u.name AS user_name, u.phone AS user_phone
        FROM emergency_requests er
        JOIN users u ON u.id = er.user_id
        ORDER BY er.created_at DESC
        LIMIT $1 OFFSET $2
        """,
        limit, offset,
    )
    return [dict(r) for r in rows]


async def get_stats(conn) -> dict:
    """Get emergency statistics for the dashboard"""
    if is_supabase_mode():
        # Total counts by status
        all_res = conn.table("emergency_requests").select("id, status, type, created_at").execute()
        all_data = all_res.data or []

        now = datetime.now(timezone.utc)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()

        # Count by status
        status_counts = {}
        type_counts = {}
        today_count = 0
        total_response_time = 0
        resolved_count = 0

        for r in all_data:
            s = r.get("status", "pending")
            t = r.get("type", "other")
            status_counts[s] = status_counts.get(s, 0) + 1
            type_counts[t] = type_counts.get(t, 0) + 1
            if r.get("created_at", "") >= today_start:
                today_count += 1

        # Get resolved requests with timing for avg response
        resolved_res = conn.table("emergency_requests").select(
            "created_at, assigned_at, resolved_at"
        ).not_.is_("resolved_at", "null").limit(50).execute()
        for r in (resolved_res.data or []):
            if r.get("created_at") and r.get("resolved_at"):
                try:
                    created = datetime.fromisoformat(r["created_at"].replace("Z", "+00:00"))
                    resolved = datetime.fromisoformat(r["resolved_at"].replace("Z", "+00:00"))
                    total_response_time += (resolved - created).total_seconds()
                    resolved_count += 1
                except:
                    pass

        avg_response_min = round(total_response_time / max(resolved_count, 1) / 60, 1)

        return {
            "total": len(all_data),
            "today": today_count,
            "by_status": status_counts,
            "by_type": type_counts,
            "pending": status_counts.get("pending", 0),
            "in_progress": status_counts.get("in_progress", 0) + status_counts.get("dispatched", 0) + status_counts.get("en_route", 0) + status_counts.get("on_scene", 0),
            "resolved": status_counts.get("resolved", 0),
            "false_alarm": status_counts.get("false_alarm", 0),
            "avg_response_min": avg_response_min,
        }
    # asyncpg mode
    row = await conn.fetchrow("""
        SELECT
            COUNT(*) AS total,
            COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE) AS today,
            COUNT(*) FILTER (WHERE status = 'pending') AS pending,
            COUNT(*) FILTER (WHERE status IN ('in_progress','dispatched','en_route','on_scene','assigned')) AS in_progress,
            COUNT(*) FILTER (WHERE status = 'resolved') AS resolved,
            COUNT(*) FILTER (WHERE status = 'false_alarm') AS false_alarm,
            COALESCE(AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 60) FILTER (WHERE resolved_at IS NOT NULL), 0) AS avg_response_min
        FROM emergency_requests
    """)
    stats = dict(row)
    # Type breakdown
    type_rows = await conn.fetch("SELECT type, COUNT(*) AS cnt FROM emergency_requests GROUP BY type")
    stats["by_type"] = {r["type"]: r["cnt"] for r in type_rows}
    # Status breakdown
    status_rows = await conn.fetch("SELECT status, COUNT(*) AS cnt FROM emergency_requests GROUP BY status")
    stats["by_status"] = {r["status"]: r["cnt"] for r in status_rows}
    return stats


async def get_tracked_pilgrims(conn) -> list[dict]:
    """Get pilgrims with their latest known locations for live tracking"""
    if is_supabase_mode():
        # Get users who have recent locations (last 2 hours)
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        res = conn.table("user_locations").select(
            "user_id, lat, lng, floor, recorded_at, users(name, phone, user_type, gender)"
        ).gte("recorded_at", cutoff).order("recorded_at", desc=True).limit(200).execute()

        # Deduplicate by user_id (keep latest)
        seen = set()
        pilgrims = []
        for r in (res.data or []):
            uid = r.get("user_id")
            if uid in seen:
                continue
            seen.add(uid)
            user = r.pop("users", {}) or {}
            pilgrims.append({
                "user_id": uid,
                "name": user.get("name"),
                "phone": user.get("phone"),
                "user_type": user.get("user_type"),
                "gender": user.get("gender"),
                "lat": r.get("lat"),
                "lng": r.get("lng"),
                "floor": r.get("floor", 0),
                "last_seen": r.get("recorded_at"),
            })
        return pilgrims
    rows = await conn.fetch("""
        SELECT DISTINCT ON (ul.user_id)
            ul.user_id, u.name, u.phone, u.user_type, u.gender,
            ul.lat, ul.lng, ul.floor, ul.recorded_at AS last_seen
        FROM user_locations ul
        JOIN users u ON u.id = ul.user_id
        WHERE ul.recorded_at >= NOW() - INTERVAL '2 hours'
        ORDER BY ul.user_id, ul.recorded_at DESC
        LIMIT 200
    """)
    return [dict(r) for r in rows]
