"""
Routing API Endpoints
====================
نقاط النهاية لحساب المسارات الداخلية في الحرم
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Tuple
from backend.routing.engine import route, route_nodes
from backend.routing.graph_data import POI_ALIAS, NODE_MAP

router = APIRouter(prefix="/routing", tags=["routing"])

# ═══════════════════════════════════════════════════════════════════════════════
# Models
# ═══════════════════════════════════════════════════════════════════════════════

class RouteRequest(BaseModel):
    from_lat: float
    from_lng: float
    from_floor: int = 0
    to_node_id: str
    accessible: bool = False
    prefer_elevator: bool = False


class RouteStep(BaseModel):
    instruction: str
    distance_m: float
    time_s: float
    floor: int
    floor_change: int
    step_type: str
    icon: str
    lat: float
    lng: float


class RouteResponse(BaseModel):
    found: bool
    nodes: List[str]
    coords: List[Tuple[float, float]]  # [lng, lat] for GeoJSON compatibility
    steps: List[RouteStep]
    total_dist_m: float
    total_time_s: float
    floor_changes: int
    accessible: bool
    error: Optional[str] = None


class NodeInfo(BaseModel):
    id: str
    name_ar: str
    name_en: str
    lat: float
    lng: float
    floor: int
    node_type: str


# ═══════════════════════════════════════════════════════════════════════════════
# Endpoints
# ═══════════════════════════════════════════════════════════════════════════════

@router.post("/route", response_model=RouteResponse)
async def calculate_route(request: RouteRequest):
    """
    حساب مسار من إحداثيات المستخدم إلى وجهة معينة
    
    - يستخدم أقرب node للموقع
    - يدعم aliases مثل "KAABA", "SAFA", "الكعبة"
    - يعيد إحداثيات دقيقة مع via points
    """
    # Validate destination
    dest_id = POI_ALIAS.get(request.to_node_id, request.to_node_id)
    if dest_id not in NODE_MAP:
        raise HTTPException(status_code=404, detail=f"Destination not found: {request.to_node_id}")
    
    # Calculate route
    result = route(
        from_lat=request.from_lat,
        from_lng=request.from_lng,
        from_floor=request.from_floor,
        to_node_id=request.to_node_id,
        accessible=request.accessible,
        prefer_elevator=request.prefer_elevator,
    )
    
    return RouteResponse(
        found=result.found,
        nodes=result.nodes,
        coords=result.coords,
        steps=[
            RouteStep(
                instruction=step.instruction,
                distance_m=step.distance_m,
                time_s=step.time_s,
                floor=step.floor,
                floor_change=step.floor_change,
                step_type=step.step_type,
                icon=step.icon,
                lat=step.lat,
                lng=step.lng,
            )
            for step in result.steps
        ],
        total_dist_m=result.total_dist_m,
        total_time_s=result.total_time_s,
        floor_changes=result.floor_changes,
        accessible=result.accessible,
        error=result.error,
    )


@router.post("/route-nodes", response_model=RouteResponse)
async def calculate_route_between_nodes(
    from_node_id: str,
    to_node_id: str,
    accessible: bool = False,
):
    """
    حساب مسار بين two node IDs مباشرة
    """
    # Validate nodes
    from_id = POI_ALIAS.get(from_node_id, from_node_id)
    to_id = POI_ALIAS.get(to_node_id, to_node_id)
    
    if from_id not in NODE_MAP:
        raise HTTPException(status_code=404, detail=f"Start node not found: {from_node_id}")
    if to_id not in NODE_MAP:
        raise HTTPException(status_code=404, detail=f"Destination not found: {to_node_id}")
    
    result = route_nodes(from_node_id, to_node_id, accessible)
    
    return RouteResponse(
        found=result.found,
        nodes=result.nodes,
        coords=result.coords,
        steps=[
            RouteStep(
                instruction=step.instruction,
                distance_m=step.distance_m,
                time_s=step.time_s,
                floor=step.floor,
                floor_change=step.floor_change,
                step_type=step.step_type,
                icon=step.icon,
                lat=step.lat,
                lng=step.lng,
            )
            for step in result.steps
        ],
        total_dist_m=result.total_dist_m,
        total_time_s=result.total_time_s,
        floor_changes=result.floor_changes,
        accessible=result.accessible,
        error=result.error,
    )


@router.get("/nodes", response_model=List[NodeInfo])
async def get_all_nodes(
    floor: Optional[int] = None,
    node_type: Optional[str] = None,
):
    """
    الحصول على جميع الـ nodes المتاحة للملاحة
    
    - Optional: filter by floor
    - Optional: filter by node_type (poi, gate, waypoint, etc.)
    """
    from backend.routing.graph_data import NODES
    
    filtered = NODES
    
    if floor is not None:
        filtered = [n for n in filtered if n.floor == floor]
    
    if node_type:
        filtered = [n for n in filtered if n.node_type == node_type]
    
    return [
        NodeInfo(
            id=node.id,
            name_ar=node.name_ar,
            name_en=node.name_en,
            lat=node.lat,
            lng=node.lng,
            floor=node.floor,
            node_type=node.node_type,
        )
        for node in filtered
    ]


@router.get("/destinations")
async def get_popular_destinations():
    """
    الحصول على الوجهات الشائعة للملاحة
    """
    destinations = [
        {"id": "KAABA", "name_ar": "الكعبة المشرفة", "name_en": "The Holy Kaaba", "floor": 0},
        {"id": "SAFA", "name_ar": "الصفا", "name_en": "Safa", "floor": 0},
        {"id": "MARWA", "name_ar": "المروة", "name_en": "Marwa", "floor": 0},
        {"id": "GATE_01_ABDULAZIZ", "name_ar": "باب الملك عبدالعزيز", "name_en": "King Abdulaziz Gate", "floor": 0},
        {"id": "GATE_79_FAHD", "name_ar": "باب الملك فهد", "name_en": "King Fahd Gate", "floor": 0},
        {"id": "MATAF_N", "name_ar": "المطاف - شمال", "name_en": "Mataf - North", "floor": 0},
    ]
    return destinations


@router.get("/nearest-node")
async def find_nearest_node(
    lat: float,
    lng: float,
    floor: int = 0,
    accessible: bool = False,
):
    """
    العثور على أقرب node للإحداثيات المحددة
    """
    from backend.routing.engine import nearest_node
    from backend.routing.graph_data import NODE_MAP
    
    node_id = nearest_node(lat, lng, floor, accessible)
    
    if not node_id:
        raise HTTPException(status_code=404, detail="No nearby node found")
    
    node = NODE_MAP.get(node_id)
    if not node:
        raise HTTPException(status_code=404, detail="Node not found in map")
    
    return {
        "node_id": node_id,
        "name_ar": node.name_ar,
        "name_en": node.name_en,
        "lat": node.lat,
        "lng": node.lng,
        "floor": node.floor,
        "distance_m": None,  # TODO: calculate actual distance
    }
