"""
نقطة نهاية التوجيه من Google Colab — POST /api/v1/colab-routing/route
=====================================================================
يستخدم NetworkX graph و A* algorithm مع خطوات تنقل مفصلة بالعربية.
"""

import math
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any, Union
from routing.colaborouter import calculate_route, calculate_route_to_coords, RouteResult, RouteStep, get_poi_service

router = APIRouter(prefix="/routing", tags=["routing"])


# ─────────────────────────────────────────────────────────────────────────────
# نماذج البيانات
# ─────────────────────────────────────────────────────────────────────────────

class RouteRequest(BaseModel):
    # New format (Colab)
    from_lat: float = Field(..., description="خط العرض للمستخدم")
    from_lng: float = Field(..., description="خط الطول للمستخدم")
    poi_type: Optional[str] = Field(None, description="نوع الـ POI (gate, black_stone, zamzam, ...)")
    name_contains: Optional[str] = Field(None, description="بحث بالاسم (اختياري)")
    user_level: Optional[str] = Field("0", description="طابق المستخدم (0, -1, 1, ...)")
    max_start_snap_m: float = Field(100, description="أقصى مسافة للربط بالبداية")
    max_target_snap_m: float = Field(500, description="أقصى مسافة للربط بالهدف (500م للفنادق البعيدة)")
    avoid_stairs: bool = Field(False, description="تجنب الدرج")
    
    # Routing to arbitrary coordinates (any lat/lng, even without POI)
    target_lat: Optional[float] = Field(None, description="خط العرض للهدف (لأي إحداثيات)")
    target_lng: Optional[float] = Field(None, description="خط الطول للهدف (لأي إحداثيات)")
    target_name: Optional[str] = Field("الوجهة", description="اسم الوجهة (اختياري)")
    target_level: Optional[str] = Field(None, description="طابق الهدف (اختياري)")
    
    # Old format (backward compatibility)
    from_floor: Optional[int] = Field(None, description="[قديم] طابق المستخدم")
    to_node_id: Optional[str] = Field(None, description="[قديم] معرف العقدة")
    to_poi_name: Optional[str] = Field(None, description="[قديم] اسم الـ POI بالعربي")
    accessible: Optional[bool] = Field(None, description="[قديم] وضع ذوي الاحتياجات الخاصة")
    prefer_elevator: Optional[bool] = Field(None, description="[قديم] تفضيل المصاعد")


class StepOut(BaseModel):
    instruction: str
    instruction_en: str
    distance_m: float
    duration_s: float
    floor: int
    floor_change: int
    step_type: str
    icon: str
    lat: float
    lng: float
    nearby_poi: Optional[str] = None


class TargetOut(BaseModel):
    osm_type: str
    osm_id: Union[int, str]  # int for POIs, str (e.g., "custom") for arbitrary coordinates
    type: str
    name: str
    name_ar: str
    name_en: str
    lat: float
    lng: float
    level: str


class RouteOut(BaseModel):
    # New format
    found: bool
    target: Optional[TargetOut] = None
    distance_m: float
    start_snap_m: float = 0
    target_snap_m: float = 0
    path_points: int
    path: List[str]
    steps: List[StepOut]
    coords: List[Dict[str, Any]]
    total_time_min: float
    error: Optional[str] = None
    
    # Old format (backward compatibility)
    nodes: List[str] = []  # Same as path
    total_dist_m: float = 0  # Same as distance_m
    total_time_s: float = 0  # total_time_min * 60
    floor_changes: int = 0
    accessible: bool = False


# ─────────────────────────────────────────────────────────────────────────────
# نقاط النهاية
# ─────────────────────────────────────────────────────────────────────────────

# Mapping from old node_id/poi_name to poi_type
NODE_TO_POI_MAPPING = {
    "black_stone": "black_stone",
    "yamani_corner": "yamani_corner",
    "maqam_ibrahim": "maqam_ibrahim",
    "kaaba": "kaaba",
    "zamzam": "zamzam",
    "safa": "safa",
    "marwa": "marwa",
    "gate": "gate",
    "toilet": "toilet",
    "elevator": "elevator",
    "stairs": "stairs",
    "wudu": "wudu",
}


def resolve_poi_type(body: RouteRequest) -> tuple[str, Optional[str]]:
    """Convert old/new format to poi_type and name_contains"""
    # New format
    if body.poi_type:
        return body.poi_type, body.name_contains
    
    # Old format: to_node_id
    if body.to_node_id:
        # Try to extract poi_type from node_id
        node_id = body.to_node_id.lower()
        for key, poi_type in NODE_TO_POI_MAPPING.items():
            if key in node_id:
                return poi_type, body.to_poi_name
        # Default to gate if unknown
        return "gate", body.to_poi_name or body.to_node_id
    
    # Old format: to_poi_name
    if body.to_poi_name:
        name = body.to_poi_name.lower()
        if "حجر" in name or "black" in name:
            return "black_stone", None
        elif "ركن" in name or "yamani" in name:
            return "yamani_corner", None
        elif "مقام" in name or "ibrahim" in name:
            return "maqam_ibrahim", None
        elif "زمزم" in name or "zamzam" in name:
            return "zamzam", None
        elif "بوابة" in name or "gate" in name or "باب" in name:
            return "gate", body.to_poi_name
        else:
            return "gate", body.to_poi_name
    
    # Default
    return "black_stone", None


@router.post("/route", response_model=RouteOut, summary="حساب مسار إلى POI")
async def colab_route(body: RouteRequest):
    """
    حساب مسار من موقع المستخدم إلى نقطة اهتمام (POI) باستخدام خوارزمية A*
    من Google Colab مع خطوات تنقل مفصلة بالعربية.
    
    يدعم صيغتين:
    - الصيغة الجديدة: poi_type, name_contains, user_level
    - الصيغة القديمة: to_node_id, to_poi_name, from_floor, accessible
    
    أنواع POIs المتاحة:
    - gate: أبواب الحرم
    - black_stone: الحجر الأسود
    - yamani_corner: الركن اليماني
    - zamzam: نقاط زمزم
    - wudu: أماكن الوضوء
    - toilet: دورات المياه
    - elevator: مصاعد
    - stairs: درج
    - maqam_ibrahيم: مقام إبراهيم
    - etc...
    """
    # Resolve level from old or new format
    user_level = body.user_level
    if body.from_floor is not None:
        user_level = str(body.from_floor)
    
    # Resolve avoid_stairs from old format
    avoid_stairs = body.avoid_stairs
    if body.accessible is not None:
        avoid_stairs = body.accessible
    
    # If target_lat and target_lng are provided, route to arbitrary coordinates
    if body.target_lat is not None and body.target_lng is not None:
        result = calculate_route_to_coords(
            user_lat=body.from_lat,
            user_lng=body.from_lng,
            target_lat=body.target_lat,
            target_lng=body.target_lng,
            target_name=body.target_name,
            target_level=body.target_level,
            user_level=user_level,
            max_start_snap_m=body.max_start_snap_m,
            max_target_snap_m=body.max_target_snap_m,
            avoid_stairs=avoid_stairs
        )
    else:
        # Traditional POI-based routing
        poi_type, name_contains = resolve_poi_type(body)
        
        result = calculate_route(
            user_lat=body.from_lat,
            user_lng=body.from_lng,
            poi_type=poi_type,
            name_contains=name_contains,
            user_level=user_level,
            max_start_snap_m=body.max_start_snap_m,
            max_target_snap_m=body.max_target_snap_m,
            avoid_stairs=avoid_stairs
        )
    
    print(f"[colab_route] Result: found={result.found}, error={result.error}, start_snap={result.start_snap_m}m, target_snap={result.target_snap_m}m")
    
    if not result.found:
        raise HTTPException(status_code=404, detail=result.error or "Route not found")
    
    # Calculate floor changes
    floor_changes = sum(1 for s in result.steps if s.floor_change != 0)
    
    return RouteOut(
        found=result.found,
        target=TargetOut(**result.target) if result.target else None,
        distance_m=result.distance_m,
        start_snap_m=result.start_snap_m,
        target_snap_m=result.target_snap_m,
        path_points=result.path_points,
        path=result.path,
        steps=[StepOut(**s.__dict__) for s in result.steps],
        coords=result.coords,
        total_time_min=result.total_time_min,
        error=result.error,
        # Backward compatible fields
        nodes=result.path,
        total_dist_m=result.distance_m,
        total_time_s=round(result.total_time_min * 60),
        floor_changes=floor_changes,
        accessible=avoid_stairs
    )


# Icon and color mapping for POIs (defined before use)
POI_ICONS = {
    "gate": "🚪", "stairs": "🪜", "elevator": "🛗", "escalator": "⬆️",
    "toilet": "🚻", "wudu": "💧", "zamzam": "🚰", "kaaba": "🕋",
    "safa": "⛰️", "marwa": "⛰️", "black_stone": "⚫", "yamani_corner": "🔲",
    "maqam_ibrahim": "🪨", "mataf": "🔄", "masaa": "🏃", "emergency": "🚨",
    "security": "👮", "wheelchair_service": "♿", "lost_found": "🔍",
    "prayer_area": "🧎", "guidepost": "🪧", "golf_cart": "🛺", "hijr_ismail": "🕋",
    "kaaba_door": "🚪",
}

POI_COLORS = {
    "gate": "#3B82F6", "stairs": "#F59E0B", "elevator": "#10B981",
    "toilet": "#06B6D4", "wudu": "#3B82F6", "zamzam": "#3B82F6",
    "kaaba": "#1B5E3B", "emergency": "#EF4444",
}

POI_CATEGORIES = {
    "gate": "بوابات", "stairs": "خدمات", "elevator": "خدمات",
    "toilet": "خدمات", "wudu": "خدمات", "zamzam": "خدمات",
    "kaaba": "عبادة", "safa": "عبادة", "marwa": "عبادة",
    "black_stone": "عبادة", "yamani_corner": "عبادة", "maqam_ibrahim": "عبادة",
    "mataf": "عبادة", "masaa": "عبادة", "emergency": "طوارئ",
    "security": "طوارئ", "wheelchair_service": "خدمات",
}


@router.get("/pois", summary="جميع POIs من ملف JSON")
async def get_all_pois():
    """الحصول على جميع نقاط الاهتمام من ملف 03_clean_pois.json"""
    poi_service = get_poi_service()
    pois = poi_service.get_all()
    
    return {
        "data": [
            {
                "id": f"{p.osm_type}_{p.osm_id}",
                "node_id": p.osm_id,
                "osm_type": p.osm_type,
                "osm_id": p.osm_id,
                "type": p.poi_type,
                "name": p.name or p.name_ar or p.name_en,
                "name_ar": p.name_ar,
                "name_en": p.name_en,
                "lat": p.lat,
                "lng": p.lng,
                "level": p.level,
                "icon": POI_ICONS.get(p.poi_type, "📍"),
                "color": POI_COLORS.get(p.poi_type, "#1B5E3B"),
                "category": POI_CATEGORIES.get(p.poi_type, "خدمات"),
            }
            for p in pois 
            if p.valid_for_navigation 
            and (p.name or p.name_ar or p.name_en)  # إخفاء POIs بدون اسم
        ]
    }


@router.get("/pois/types", summary="أنواع POIs المتاحة")
async def poi_types():
    """الحصول على قائمة بأنواع POIs المتاحة"""
    poi_service = get_poi_service()
    from collections import Counter
    type_counts = Counter(p.poi_type for p in poi_service.get_all())
    
    type_names = {
        "gate": ("بوابة", "Gate"),
        "stairs": ("درج", "Stairs"),
        "toilet": ("دورات مياه", "Toilet"),
        "elevator": ("مصعد", "Elevator"),
        "safa": ("الصفا", "Safa"),
        "marwa": ("المروة", "Marwa"),
        "wudu": ("وضوء", "Wudu"),
        "zamzam": ("زمزم", "Zamzam"),
        "wheelchair_service": ("خدمة كراسي متحركة", "Wheelchair Service"),
        "kaaba": ("الكعبة", "Kaaba"),
        "emergency": ("طوارئ", "Emergency"),
        "mataf": ("المطاف", "Mataf"),
        "security": ("أمن", "Security"),
        "escalator": ("سلم كهربائي", "Escalator"),
        "yamani_corner": ("الركن اليماني", "Yamani Corner"),
        "black_stone": ("الحجر الأسود", "Black Stone"),
        "maqam_ibrahim": ("مقام إبراهيم", "Maqam Ibrahim"),
        "masaa": ("المسعى", "Masaa"),
        "prayer_area": ("مصلى", "Prayer Area"),
        "kaaba_door": ("باب الكعبة", "Kaaba Door"),
        "hijr_ismail": ("حجر إسماعيل", "Hijr Ismail"),
        "lost_found": ("مفقودات", "Lost & Found"),
        "guidepost": ("دليل", "Guidepost"),
        "golf_cart": ("عربة جولف", "Golf Cart"),
    }
    
    return {
        "data": [
            {"type": t, "name_ar": names[0], "name_en": names[1], "count": type_counts.get(t, 0)}
            for t, names in type_names.items()
        ]
    }


@router.get("/pois/nearest", summary="أقرب POI بنوع معين")
async def get_nearest_poi(
    lat: float = Query(..., description="خط العرض للمستخدم"),
    lng: float = Query(..., description="خط الطول للمستخدم"),
    poi_type: str = Query(..., description="نوع الـ POI (toilet, stairs, elevator, emergency, ...)"),
    gender: Optional[str] = Query(None, description="الجنس (male/female) - للخدمات مثل دورات المياه"),
    level: Optional[str] = Query(None, description="الطابق (اختياري)"),
    max_distance_m: float = Query(1000, description="أقصى مسافة للبحث بالمتر")
):
    """
    البحث عن أقرب POI بنوع معين.
    
    مثال: أقرب دورة مياه للذكور/الإناث
    """
    poi_service = get_poi_service()
    pois = poi_service.get_all()
    
    # Filter by type and valid navigation
    matching_pois = [
        p for p in pois 
        if p.valid_for_navigation 
        and p.poi_type == poi_type
        and (p.name or p.name_ar or p.name_en)  # must have a name
        and (level is None or p.level == level)
    ]
    
    if not matching_pois:
        raise HTTPException(status_code=404, detail=f"No POIs found for type: {poi_type}")
    
    # For toilets, filter by gender if specified
    if poi_type == "toilet" and gender:
        gender_filter = gender.lower()
        filtered = []
        for p in matching_pois:
            name = (p.name or "").lower()
            name_ar = (p.name_ar or "").lower()
            name_en = (p.name_en or "").lower()
            
            # Check for gender indicators in name
            is_male = any(word in name + name_ar + name_en for word in ["رجال", "men", "male", "ذكور", "رجالي"])
            is_female = any(word in name + name_ar + name_en for word in ["نساء", "women", "female", "إناث", "نسائي", " Ladies"])
            
            if gender_filter == "male" and (is_male or not is_female):
                filtered.append(p)
            elif gender_filter == "female" and (is_female or not is_male):
                filtered.append(p)
            elif not is_male and not is_female:  # Unisex toilets
                filtered.append(p)
        
        if filtered:
            matching_pois = filtered
    
    # Calculate distances and find nearest
    def haversine_m(lat1, lng1, lat2, lng2):
        R = 6371000
        phi1, phi2 = math.radians(lat1), math.radians(lat2)
        dphi = math.radians(lat2 - lat1)
        dlng = math.radians(lng2 - lng1)
        a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlng/2)**2
        return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
    
    nearest = None
    min_dist = float('inf')
    
    for p in matching_pois:
        dist = haversine_m(lat, lng, p.lat, p.lng)
        if dist < min_dist and dist <= max_distance_m:
            min_dist = dist
            nearest = p
    
    if nearest is None:
        raise HTTPException(status_code=404, detail=f"No {poi_type} found within {max_distance_m}m")
    
    return {
        "found": True,
        "distance_m": round(min_dist, 2),
        "poi": {
            "id": f"{nearest.osm_type}_{nearest.osm_id}",
            "node_id": nearest.osm_id,
            "type": nearest.poi_type,
            "name": nearest.name or nearest.name_ar or nearest.name_en,
            "name_ar": nearest.name_ar,
            "name_en": nearest.name_en,
            "lat": nearest.lat,
            "lng": nearest.lng,
            "level": nearest.level,
            "icon": POI_ICONS.get(nearest.poi_type, "📍"),
            "color": POI_COLORS.get(nearest.poi_type, "#1B5E3B"),
        }
    }
