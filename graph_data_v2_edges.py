import asyncpg
from core.database import is_supabase_mode


async def get_all(conn, gender: str | None = None) -> list[dict]:
    if is_supabase_mode():
        q = conn.table("pois").select("*").eq("is_active", True)
        if gender and gender != "all":
            q = q.or_(f"gender.eq.all,gender.eq.{gender}")
        res = q.order("category").execute()
        return res.data or []
    if gender and gender != "all":
        rows = await conn.fetch(
            "SELECT * FROM pois WHERE is_active=true AND (gender='all' OR gender=$1) ORDER BY category",
            gender,
        )
    else:
        rows = await conn.fetch("SELECT * FROM pois WHERE is_active=true ORDER BY category")
    return [dict(r) for r in rows]


async def get_by_id(conn, poi_id: str) -> dict | None:
    if is_supabase_mode():
        res = conn.table("pois").select("*").eq("id", poi_id).eq("is_active", True).maybe_single().execute()
        return res.data
    row = await conn.fetchrow("SELECT * FROM pois WHERE id=$1 AND is_active=true", poi_id)
    return dict(row) if row else None


async def search(conn, query: str) -> list[dict]:
    if is_supabase_mode():
        res = conn.table("pois").select("*").eq("is_active", True).or_(f"name_ar.ilike.%{query}%,name_en.ilike.%{query}%").execute()
        return res.data or []
    rows = await conn.fetch(
        "SELECT * FROM pois WHERE is_active=true AND (name_ar ILIKE $1 OR name_en ILIKE $1)",
        f"%{query}%",
    )
    return [dict(r) for r in rows]


async def create(conn, data: dict, added_by: str) -> dict:
    if is_supabase_mode():
        res = conn.table("pois").insert({
            "name_ar": data["name_ar"], "name_en": data.get("name_en"),
            "category": data["category"], "lat": data["lat"], "lng": data["lng"],
            "floor": data.get("floor", 0), "gender": data.get("gender", "all"),
            "icon": data.get("icon"), "color": data.get("color", "#1B5E3B"),
            "added_by": added_by,
        }).execute()
        return res.data[0]
    row = await conn.fetchrow(
        """
        INSERT INTO pois (name_ar, name_en, category, lat, lng, floor, gender, icon, color, added_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *
        """,
        data["name_ar"], data.get("name_en"), data["category"],
        data["lat"], data["lng"], data.get("floor", 0),
        data.get("gender", "all"), data.get("icon"), data.get("color", "#1B5E3B"),
        added_by,
    )
    return dict(row)


async def update(conn, poi_id: str, fields: dict) -> dict:
    if is_supabase_mode():
        res = conn.table("pois").update(fields).eq("id", poi_id).execute()
        return res.data[0]
    set_parts = [f"{k}=${i+2}" for i, k in enumerate(fields.keys())]
    row = await conn.fetchrow(
        f"UPDATE pois SET {', '.join(set_parts)} WHERE id=$1 RETURNING *",
        poi_id, *fields.values(),
    )
    return dict(row)


async def delete(conn, poi_id: str) -> None:
    if is_supabase_mode():
        conn.table("pois").update({"is_active": False}).eq("id", poi_id).execute()
        return
    await conn.execute("UPDATE pois SET is_active=false WHERE id=$1", poi_id)
