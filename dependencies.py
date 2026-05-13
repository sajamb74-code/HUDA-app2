"""
نقطة نهاية التوجيه — POST /api/v1/routing/route
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Optional
from routing import engine
from routing.graph_data import NODE_MAP, POI_ALIAS

router = APIRouter(prefix="/routing", tags=["routing"])


class RouteRequest(BaseModel):
    from_lat:        float = Field(..., description="خط العرض للمستخدم")
    from_lng:        float = Field(..., description="خط الطول للمستخدم")
    from_floor:      int   = Field(0,   description="طابق المستخدم الحالي")
    to_node_id:      Optional[str]   = Field(None, description="معرف العقدة (من graph_data)")
    to_poi_name:     Optional[str]   = Field(None, description="اسم الـ POI بالعربي")
    accessible:      bool  = Field(False, description="وضع ذوي الاحتياجات الخاصة")
    prefer_elevator: bool  = Field(False, description="تفضيل المصاعد")


class StepOut(BaseModel):
    instruction:    str
    instruction_en: str
    distance_m:     float
    duration_s:     float
    floor:          int
    floor_change:   int
    step_type:      str
    icon:           str
    lat:            float
    lng:            float


class WaypointOut(BaseModel):
    node_id:  str
    name_ar:  str
    name_en:  str
    lat:      float
    lng:      float
    floor:    int


class RouteOut(BaseModel):
    found:          bool
    coords:         list[list[float]]
    steps:          list[StepOut]
    waypoints:      list[WaypointOut] = []
    total_dist_m:   float
    total_time_min: float
    floor_changes:  int
    accessible:     bool
    error:          Optional[str] = None


@router.post("/route", response_model=RouteOut)
async def calculate_route(body: RouteRequest):
    # تحديد عقدة الوجهة
    to_id = body.to_node_id

    if not to_id and body.to_poi_name:
        # بحث بالاسم العربي أولاً في الـ alias
        to_id = POI_ALIAS.get(body.to_poi_name)
        if not to_id:
            # بحث في NODE_MAP مباشرة
            for nid, node in NODE_MAP.items():
                if node.name_ar == body.to_poi_name:
                    to_id = nid
                    break

    if not to_id:
        raise HTTPException(400, detail="to_node_id أو to_poi_name مطلوب وصحيح")

    if to_id not in NODE_MAP:
        raise HTTPException(404, detail=f"العقدة '{to_id}' غير موجودة في الشبكة")

    result = engine.route(
        from_lat=body.from_lat,
        from_lng=body.from_lng,
        from_floor=body.from_floor,
        to_node_id=to_id,
        accessible=body.accessible,
        prefer_elevator=body.prefer_elevator,
    )

    # بناء waypoints من عقد المسار
    waypoints = []
    for nid in result.nodes:
        if nid in NODE_MAP:
            n = NODE_MAP[nid]
            waypoints.append(WaypointOut(
                node_id=nid, name_ar=n.name_ar, name_en=n.name_en,
                lat=n.lat, lng=n.lng, floor=n.floor,
            ))

    return RouteOut(
        found=result.found,
        coords=result.coords,
        steps=[StepOut(**s.__dict__) for s in result.steps],
        waypoints=waypoints,
        total_dist_m=result.total_dist_m,
        total_time_min=round(result.total_time_s / 60, 1),
        floor_changes=result.floor_changes,
        accessible=result.accessible,
        error=result.error,
    )


@router.get("/nodes", summary="قائمة عقد الشبكة")
async def list_nodes(floor: Optional[int] = None, node_type: Optional[str] = None):
    nodes = list(NODE_MAP.values())
    if floor is not None:
        nodes = [n for n in nodes if n.floor == floor]
    if node_type:
        nodes = [n for n in nodes if n.node_type == node_type]
    return {
        "count": len(nodes),
        "data": [
            {
                "id": n.id, "name_ar": n.name_ar, "name_en": n.name_en,
                "lat": n.lat, "lng": n.lng, "floor": n.floor,
                "node_type": n.node_type, "accessible": n.accessible,
            }
            for n in nodes
        ],
    }


@router.get("/pois/mapped", summary="POIs مع node IDs")
async def mapped_pois():
    return {
        "data": [
            {"poi_name": name, "node_id": nid, "node": NODE_MAP[nid].__dict__}
            for name, nid in POI_ALIAS.items()
            if nid in NODE_MAP
        ]
    }
