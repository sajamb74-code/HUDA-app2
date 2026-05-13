from fastapi import APIRouter, Depends
from core.database import get_conn, is_supabase_mode

router = APIRouter(prefix="/home", tags=["home"])


@router.get("/crowd")
async def get_crowd(conn=Depends(get_conn)):
    try:
        if is_supabase_mode():
            res = conn.table("crowd_status").select("zone, zone_ar, pct, updated_at").order("id").execute()
            return {"data": res.data or []}
        rows = await conn.fetch(
            "SELECT zone, zone_ar, pct, updated_at FROM crowd_status ORDER BY id"
        )
        return {
            "data": [
                {
                    "zone":       r["zone"],
                    "zone_ar":    r["zone_ar"],
                    "pct":        r["pct"],
                    "updated_at": r["updated_at"].isoformat() if r["updated_at"] else None,
                }
                for r in rows
            ]
        }
    except Exception as e:
        return {"data": [], "error": str(e)}


@router.put("/crowd/{zone}")
async def update_crowd(zone: str, pct: int, conn=Depends(get_conn)):
    if is_supabase_mode():
        conn.table("crowd_status").update({"pct": pct}).eq("zone", zone).execute()
    else:
        await conn.execute(
            "UPDATE crowd_status SET pct=$1, updated_at=NOW() WHERE zone=$2",
            pct, zone,
        )
    return {"ok": True}
