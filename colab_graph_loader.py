"""
ColaboRouter — محرك التنقل المُحسّن من Google Colab
=====================================================
يستخدم NetworkX graph من ملف pickle مع خوارزمية A*
ويولد خطوات تنقل مفصلة بالعربية.
"""

import networkx as nx
import math
from typing import List, Dict, Optional, Tuple, Any
from dataclasses import dataclass, field
from pathlib import Path

from services.poi_service import get_poi_service, POI, haversine_m, bearing, turn_text
from services.colab_graph_loader import get_graph_loader, GraphNode

# ─────────────────────────────────────────────────────────────────────────────
# أنواع البيانات
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class RouteStep:
    """خطوة في التنقل"""
    instruction: str
    instruction_en: str
    distance_m: float
    duration_s: float
    floor: int
    floor_change: int
    step_type: str  # walk, turn, stair, elevator, escalator, gate, poi, arrive
    icon: str
    lat: float
    lng: float
    nearby_poi: Optional[str] = None


@dataclass
class RouteResult:
    """نتيجة حساب المسار"""
    found: bool
    target: Optional[Dict[str, Any]]
    distance_m: float
    start_snap_m: float
    target_snap_m: float
    path_points: int
    path: List[str]  # معرفات العقد
    steps: List[RouteStep]
    coords: List[Dict[str, Any]]  # [{lat, lng, level}, ...]
    total_time_min: float
    error: Optional[str] = None


# ─────────────────────────────────────────────────────────────────────────────
# مولد تعليمات POIs
# ─────────────────────────────────────────────────────────────────────────────

def safe_level(level_value) -> int:
    """تحويل level إلى int بأمان - يتعامل مع '0', '0;-1', '1', etc."""
    if level_value is None:
        return 0
    
    # إذا كان رقم صحيح
    if isinstance(level_value, int):
        return level_value
    
    # إذا كان رقم عشري
    if isinstance(level_value, float):
        return int(level_value)
    
    # إذا كان نص
    level_str = str(level_value).strip()
    
    # إذا فيه ; (مثل '0;-1')، ناخذ أول قيمة
    if ";" in level_str:
        level_str = level_str.split(";")[0].strip()
    
    # إذا فيه , (مثل '0,-1')، ناخذ أول قيمة
    if "," in level_str:
        level_str = level_str.split(",")[0].strip()
    
    # نحاول التحويل
    try:
        # Handle cases like "0", "1", "-1"
        return int(float(level_str))
    except (ValueError, TypeError):
        return 0


def poi_instruction_text(poi_type: str, name: str) -> str:
    """توليد تعليمات للمرور بجانب POI (للـ POIs القريبة فقط، مش للاستخدام)"""
    if poi_type == "gate":
        return f"ادخل عبر {name}" if name else "ادخل عبر البوابة"
    
    if poi_type == "toilet":
        return f"ستمر بالقرب من {name}" if name else "ستمر بالقرب من دورات المياه"
    
    if poi_type == "zamzam":
        return f"ستمر بالقرب من نقطة زمزم: {name}" if name else "ستمر بالقرب من نقطة زمزم"
    
    if poi_type == "wudu":
        return f"ستمر بالقرب من منطقة وضوء: {name}" if name else "ستمر بالقرب من منطقة وضوء"
    
    if poi_type == "elevator":
        # للـ POI القريب فقط - الاستخدام الفعلي يتم اكتشافه من الـ edge
        return f"ستمر بالقرب من مصعد{name and ' ' + name or ''}"
    
    if poi_type == "stairs":
        # للـ POI القريب فقط - الاستخدام الفعلي يتم اكتشافه من الـ edge
        return f"ستمر بالقرب من درج{name and ' ' + name or ''}"
    
    if poi_type == "maqam_ibrahim":
        return "ستمر بالقرب من مقام إبراهيم"
    
    if poi_type == "kaaba_door":
        return "واصل باتجاه الكعبة"
    
    if poi_type == "security":
        return f"توجد نقطة أمن بالقرب من {name}" if name else "توجد نقطة أمن"
    
    if poi_type == "emergency":
        return f"توجد نقطة طوارئ بالقرب من {name}" if name else "توجد نقطة طوارئ"
    
    if poi_type == "yamani_corner":
        return "ستمر بالقرب من الركن اليماني"
    
    if poi_type == "black_stone":
        return "ستمر بالقرب من الحجر الأسود"
    
    if name:
        return f"مر بالقرب من {name}"
    
    return "استمر في المسار"


def edge_special_instruction(edge_data: Dict[str, Any]) -> Optional[str]:
    """تعليمات خاصة لنوع الحافة"""
    highway = edge_data.get("highway", "")
    source = edge_data.get("source", "")
    tags = edge_data.get("tags", {})
    
    if highway == "steps":
        incline = str(tags.get("incline", "")).lower()
        if incline in ["down", "downward"]:
            return "انزل الدرج"
        elif incline in ["up", "upward"]:
            return "اصعد الدرج"
        return "استخدم الدرج"
    
    if highway == "elevator":
        return "استخدم المصعد"
    
    if source in ["LEVEL_NORMALIZATION", "same_coordinate_level_connector"]:
        return None
    
    return None


# ─────────────────────────────────────────────────────────────────────────────
# مولد خطوات التنقل - مطابق لـ Colab الأصلي
# ─────────────────────────────────────────────────────────────────────────────

def generate_navigation_steps(
    path: List[str],
    graph_loader,
    target_name: str = "الوجهة",
    landmark_radius_m: float = 30
) -> List[RouteStep]:
    """توليد خطوات تنقل مفصلة من مسار - مطابق لـ Colab"""
    
    if len(path) < 2:
        return [RouteStep(
            instruction=f"أنت قريب جدًا من {target_name}.",
            instruction_en=f"You are very close to {target_name}.",
            distance_m=0,
            duration_s=0,
            floor=0,
            floor_change=0,
            step_type="arrive",
            icon="flag",
            lat=0, lng=0
        )]
    
    steps = []
    poi_service = get_poi_service()
    G = graph_loader.graph
    
    # حساب المسافة الإجمالية
    total_distance = 0
    for i in range(len(path) - 1):
        u, v = path[i], path[i + 1]
        edge_data = G.edges[u, v]
        total_distance += edge_data.get("distance", 0)
    
    # خطوة البداية
    steps.append(RouteStep(
        instruction=f"ابدأ من موقعك الحالي واتبع المسار المحدد. المسافة التقريبية {round(total_distance)} متر.",
        instruction_en=f"Start from your current location. Distance: {round(total_distance)}m.",
        distance_m=0,
        duration_s=0,
        floor=0,
        floor_change=0,
        step_type="start",
        icon="navigation",
        lat=G.nodes[path[0]]["lat"],
        lng=G.nodes[path[0]]["lng"]
    ))
    
    seen_landmarks = set()
    last_bearing = None
    accumulated = 0
    
    WALK_SPEED_MPS = 1.2
    CROWD_FACTOR = 1.4
    
    for i in range(len(path) - 1):
        curr_id = path[i]
        next_id = path[i + 1]
        
        curr_data = G.nodes[curr_id]
        nxt_data = G.nodes[next_id]
        edge = G.edges[curr_id, next_id]
        
        seg_dist = edge.get("distance", haversine_m(
            curr_data["lat"], curr_data["lng"],
            nxt_data["lat"], nxt_data["lng"]
        ))
        accumulated += seg_dist
        
        # 1) تعليمات الدرج/المصعد
        special = edge_special_instruction(edge)
        if special:
            if accumulated > 0:
                steps.append(RouteStep(
                    instruction=f"{special} ثم تقدم حوالي {round(seg_dist)} متر.",
                    instruction_en=f"{special} then continue {round(seg_dist)}m.",
                    distance_m=round(seg_dist, 1),
                    duration_s=round((seg_dist / WALK_SPEED_MPS) * CROWD_FACTOR, 1),
                    floor=safe_level(curr_data.get("level", 0)),
                    floor_change=0,
                    step_type="stairs" if "درج" in special else "elevator",
                    icon="stairs" if "درج" in special else "elevator",
                    lat=curr_data["lat"],
                    lng=curr_data["lng"]
                ))
            else:
                steps.append(RouteStep(
                    instruction=f"{special}.",
                    instruction_en=f"{special}.",
                    distance_m=0,
                    duration_s=0,
                    floor=safe_level(curr_data.get("level", 0)),
                    floor_change=0,
                    step_type="stairs" if "درج" in special else "elevator",
                    icon="stairs" if "درج" in special else "elevator",
                    lat=curr_data["lat"],
                    lng=curr_data["lng"]
                ))
            accumulated = 0
        
        # 2) معالم قريبة من هذه النقطة
        # ملاحظة: stairs و elevator مستبعدين لأنهم يتم اكتشافهم من الـ edges فعلياً
        nearby = poi_service.nearest_pois_to_point(
            curr_data["lat"], curr_data["lng"],
            max_m=landmark_radius_m,
            allowed_types={
                "gate", "toilet", "zamzam", "wudu",
                "maqam_ibrahim", "kaaba_door", "security", "emergency",
                "yamani_corner", "black_stone"
            }
        )
        
        # نختار أهم معلم واحد فقط عند كل نقطة - مطابق لـ Colab
        # مع تعديل: POIs اللي لها اسم أولوية أعلى
        priority = {
            "gate": 1,
            "zamzam": 2,
            "wudu": 3,
            "toilet": 4,
            "security": 5,
            "emergency": 5,
            "maqam_ibrahim": 6,
            "kaaba_door": 7,
        }
        
        # رتب حسب الأولوية، وإذا نفس الأولوية فاللي له اسم أولى
        # ملاحظة: POIs اللي لها اسم تفوز حتى لو type أولويته أقل
        def sort_key(poi):
            base_priority = priority.get(poi.poi_type, 99)
            # إذا فيه اسم، نعطي bonus -10 (أولوية أعلى بكثير)
            name_bonus = -10 if poi.name and poi.name.strip() else 0
            return base_priority + name_bonus
        
        nearby = sorted(nearby, key=sort_key)
        
        if nearby:
            item = nearby[0]
            key = (item.poi_type, item.name)
            
            # استبعد gates اللي بلا اسم (غير مفيدة للتوجيه)
            if item.poi_type == "gate" and (not item.name or not item.name.strip()):
                continue
            
            if key not in seen_landmarks:
                seen_landmarks.add(key)
                steps.append(RouteStep(
                    instruction=poi_instruction_text(item.poi_type, item.name) + ".",
                    instruction_en=f"Pass near {item.name_en or item.name}.",
                    distance_m=0,
                    duration_s=0,
                    floor=safe_level(curr_data.get("level", 0)),
                    floor_change=0,
                    step_type="poi",
                    icon="place",
                    lat=item.lat,
                    lng=item.lng,
                    nearby_poi=item.name
                ))
        
        # 3) يمين/يسار - مطابق لـ Colab
        br = bearing(curr_data["lat"], curr_data["lng"],
                    nxt_data["lat"], nxt_data["lng"])
        
        if last_bearing is None:
            last_bearing = br
            continue
        
        turn = turn_text(last_bearing, br)
        
        if turn and accumulated >= 20:
            steps.append(RouteStep(
                instruction=f"بعد حوالي {round(accumulated)} متر، {turn}.",
                instruction_en=f"In {round(accumulated)}m, {turn}.",
                distance_m=round(accumulated, 1),
                duration_s=round((accumulated / WALK_SPEED_MPS) * CROWD_FACTOR, 1),
                floor=safe_level(curr_data.get("level", 0)),
                floor_change=0,
                step_type="turn",
                icon="turn-right" if "يمين" in turn else "turn-left",
                lat=curr_data["lat"],
                lng=curr_data["lng"]
            ))
            accumulated = 0
            last_bearing = br
    
    # إضافة الخطوات النهائية
    final_node = G.nodes[path[-1]]
    
    if accumulated >= 25:
        steps.append(RouteStep(
            instruction=f"استمر للأمام حوالي {round(accumulated)} متر.",
            instruction_en=f"Continue straight for {round(accumulated)}m.",
            distance_m=round(accumulated, 1),
            duration_s=round((accumulated / WALK_SPEED_MPS) * CROWD_FACTOR, 1),
            floor=safe_level(final_node.get("level", 0)),
            floor_change=0,
            step_type="walk",
            icon="arrow-forward",
            lat=final_node["lat"],
            lng=final_node["lng"]
        ))
    
    steps.append(RouteStep(
        instruction=f"تابع إلى {target_name}.",
        instruction_en=f"Continue to {target_name}.",
        distance_m=0,
        duration_s=0,
        floor=safe_level(final_node.get("level", 0)),
        floor_change=0,
        step_type="arrive",
        icon="place",
        lat=final_node["lat"],
        lng=final_node["lng"]
    ))
    
    steps.append(RouteStep(
        instruction=f"وصلت إلى {target_name}.",
        instruction_en=f"You have arrived at {target_name}.",
        distance_m=0,
        duration_s=0,
        floor=safe_level(final_node.get("level", 0)),
        floor_change=0,
        step_type="arrive",
        icon="flag",
        lat=final_node["lat"],
        lng=final_node["lng"]
    ))
    
    # إزالة التكرار المباشر - مطابق لـ Colab
    cleaned = []
    for s in steps:
        if not cleaned or cleaned[-1].instruction != s.instruction:
            cleaned.append(s)
    
    return cleaned


# ─────────────────────────────────────────────────────────────────────────────
# حساب المسار
# ─────────────────────────────────────────────────────────────────────────────

def calculate_route(
    user_lat: float,
    user_lng: float,
    poi_type: str,
    name_contains: Optional[str] = None,
    user_level: Optional[str] = None,
    max_start_snap_m: float = 100,
    max_target_snap_m: float = 50,
    avoid_stairs: bool = False
) -> RouteResult:
    """حساب مسار من موقع المستخدم إلى POI"""
    
    poi_service = get_poi_service()
    graph_loader = get_graph_loader()
    
    # نسخة من الرسم البياني
    G = graph_loader.graph.copy()
    
    if G is None:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=0, target_snap_m=0,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error="Graph not loaded"
        )
    
    # إزالة الدرج إذا طُلب تجنبها
    if avoid_stairs:
        remove_edges = [
            (u, v) for u, v, data in G.edges(data=True)
            if data.get("highway") in ["steps", "stairs"]
        ]
        G.remove_edges_from(remove_edges)
    
    # إيجاد الهدف
    candidates = poi_service.find_poi_candidates(poi_type, name_contains)
    if not candidates:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=0, target_snap_m=0,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error=f"No POI found: type={poi_type}, name={name_contains}"
        )
    
    # أقرب POI للمستخدم
    target_poi = min(candidates, key=lambda p: haversine_m(user_lat, user_lng, p.lat, p.lng))
    
    # أقرب node للبداية
    start_node, start_snap = graph_loader.nearest_node(
        user_lat, user_lng, level=user_level, max_m=max_start_snap_m
    )
    
    if start_node is None:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=0,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error=f"Start snap too far: {round(start_snap, 2)}m"
        )
    
    # تحديد node الهدف
    target_level = str(target_poi.level).strip() if target_poi.level else "0"
    target_node = graph_loader.get_poi_node(target_poi.poi_type, target_poi.osm_id, target_level)
    target_snap = 0
    
    if target_node is None:
        target_node, target_snap = graph_loader.nearest_node(
            target_poi.lat, target_poi.lng, level=target_level, max_m=max_target_snap_m
        )
    
    if target_node is None:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=target_snap,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error=f"Target snap too far: {round(target_snap, 2)}m"
        )
    
    # حساب المسار بـ A*
    try:
        path = nx.astar_path(
            G,
            start_node,
            target_node,
            heuristic=lambda a, b: haversine_m(
                G.nodes[a]["lat"], G.nodes[a]["lng"],
                G.nodes[b]["lat"], G.nodes[b]["lng"]
            ),
            weight="weight"
        )
    except nx.NetworkXNoPath:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=target_snap,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error="No path found between start and target"
        )
    
    # حساب المسافة الإجمالية
    distance = 0
    for i in range(len(path) - 1):
        distance += G.edges[path[i], path[i + 1]].get("distance", 0)
    
    # إحداثيات المسار - مع via points للدقة
    coords = []
    for i, node_id in enumerate(path):
        node_data = G.nodes[node_id]
        
        # أضف node
        coords.append({
            "lat": node_data["lat"],
            "lng": node_data["lng"],
            "level": node_data.get("level", "0")
        })
        
        # إذا فيه edge تالي، أضف via points منه أو اعمل interpolation
        if i < len(path) - 1:
            next_id = path[i + 1]
            next_data = G.nodes[next_id]
            edge_data = G.edges[node_id, next_id]
            
            # استخراج via points من الـ edge (إن وجدت)
            via_added = False
            if "via" in edge_data and edge_data["via"]:
                via_list = edge_data["via"]
                for via_point in via_list:
                    if len(via_point) >= 2:
                        coords.append({
                            "lat": via_point[0],
                            "lng": via_point[1],
                            "level": node_data.get("level", "0")
                        })
                        via_added = True
            
            # إذا ما فيه via points، اعمل interpolation للمسارات الطويلة
            if not via_added:
                dist = edge_data.get("distance", 0)
                # للمسارات الطويلة (>20م)، نضيف نقطة وسطية
                if dist > 20:
                    mid_lat = (node_data["lat"] + next_data["lat"]) / 2
                    mid_lng = (node_data["lng"] + next_data["lng"]) / 2
                    coords.append({
                        "lat": mid_lat,
                        "lng": mid_lng,
                        "level": node_data.get("level", "0")
                    })
    
    # توليد خطوات التنقل
    target_name = target_poi.name_ar or target_poi.name or target_poi.name_en or "الوجهة"
    steps = generate_navigation_steps(path, graph_loader, target_name)
    
    # حساب الوقت الإجمالي
    WALK_SPEED_MPS = 1.2
    CROWD_FACTOR = 1.4
    total_time_min = (distance / WALK_SPEED_MPS) * CROWD_FACTOR / 60
    
    return RouteResult(
        found=True,
        target={
            "osm_type": target_poi.osm_type,
            "osm_id": target_poi.osm_id,
            "type": target_poi.poi_type,
            "name": target_poi.name,
            "name_ar": target_poi.name_ar,
            "name_en": target_poi.name_en,
            "lat": target_poi.lat,
            "lng": target_poi.lng,
            "level": target_poi.level
        },
        distance_m=round(distance, 2),
        start_snap_m=round(start_snap, 2),
        target_snap_m=round(target_snap, 2),
        path_points=len(path),
        path=path,
        steps=steps,
        coords=coords,
        total_time_min=round(total_time_min, 1)
    )


# ─────────────────────────────────────────────────────────────────────────────
# حساب المسار لأي إحداثيات (حتى لو ما فيها POI)
# ─────────────────────────────────────────────────────────────────────────────

def calculate_route_to_coords(
    user_lat: float,
    user_lng: float,
    target_lat: float,
    target_lng: float,
    target_name: str = "الوجهة",
    target_level: Optional[str] = None,
    user_level: Optional[str] = None,
    max_start_snap_m: float = 100,
    max_target_snap_m: float = 5000,  # 5000m for very far destinations like hotels outside Haram
    avoid_stairs: bool = False
) -> RouteResult:
    """حساب مسار من موقع المستخدم إلى أي إحداثيات (حتى بدون POI)
    
    نستخدم خوارزمية A* مع heuristic مبني على Haversine distance"""
    
    # Debug logging
    print(f"[calculate_route_to_coords] Target: ({target_lat}, {target_lng}), max_snap: {max_target_snap_m}m")
    
    graph_loader = get_graph_loader()
    
    G = graph_loader.graph.copy()
    
    if G is None:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=0, target_snap_m=0,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error="Graph not loaded"
        )
    
    if avoid_stairs:
        remove_edges = [
            (u, v) for u, v, data in G.edges(data=True)
            if data.get("highway") in ["steps", "stairs"]
        ]
        G.remove_edges_from(remove_edges)
    
    # For start, use nearest_connected_node to ensure it's on the graph network
    start_node, start_snap = graph_loader.nearest_connected_node(
        user_lat, user_lng, level=user_level, max_m=max_start_snap_m
    )
    
    if start_node is None:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=0,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error=f"Start snap too far: {round(start_snap, 2)}m"
        )
    
    target_level_clean = str(target_level).strip() if target_level else user_level or "0"
    
    # For target, use nearest_connected_node to ensure it's on the graph network (not standalone POI)
    target_node, target_snap = graph_loader.nearest_connected_node(
        target_lat, target_lng, level=target_level_clean, max_m=max_target_snap_m
    )
    
    print(f"[calculate_route_to_coords] Start node: {start_node} (snap: {round(start_snap, 2)}m)")
    print(f"[calculate_route_to_coords] Target node (connected): {target_node} (snap: {round(target_snap, 2)}m)")
    
    if target_node is None:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=target_snap,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error=f"Target snap too far: {round(target_snap, 2)}m (max allowed: {max_target_snap_m}m)"
        )
    
    # Check if both nodes are in the graph
    if start_node not in G:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=target_snap,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error=f"Start node {start_node} not in graph"
        )
    if target_node not in G:
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=target_snap,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error=f"Target node {target_node} not in graph"
        )
    
    try:
        path = nx.astar_path(
            G,
            start_node,
            target_node,
            heuristic=lambda a, b: haversine_m(
                G.nodes[a]["lat"], G.nodes[a]["lng"],
                G.nodes[b]["lat"], G.nodes[b]["lng"]
            ),
            weight="weight"
        )
    except nx.NetworkXNoPath as e:
        print(f"[calculate_route_to_coords] No path: {e}")
        return RouteResult(
            found=False, target=None, distance_m=0, start_snap_m=start_snap, target_snap_m=target_snap,
            path_points=0, path=[], steps=[], coords=[], total_time_min=0,
            error="No path found between start and target"
        )
    
    distance = 0
    for i in range(len(path) - 1):
        distance += G.edges[path[i], path[i + 1]].get("distance", 0)
    
    coords = []
    for i, node_id in enumerate(path):
        node_data = G.nodes[node_id]
        coords.append({
            "lat": node_data["lat"],
            "lng": node_data["lng"],
            "level": node_data.get("level", "0")
        })
        
        if i < len(path) - 1:
            next_id = path[i + 1]
            next_data = G.nodes[next_id]
            edge_data = G.edges[node_id, next_id]
            
            via_added = False
            if "via" in edge_data and edge_data["via"]:
                via_list = edge_data["via"]
                for via_point in via_list:
                    if len(via_point) >= 2:
                        coords.append({
                            "lat": via_point[0],
                            "lng": via_point[1],
                            "level": node_data.get("level", "0")
                        })
                        via_added = True
            
            if not via_added:
                dist = edge_data.get("distance", 0)
                if dist > 20:
                    mid_lat = (node_data["lat"] + next_data["lat"]) / 2
                    mid_lng = (node_data["lng"] + next_data["lng"]) / 2
                    coords.append({
                        "lat": mid_lat,
                        "lng": mid_lng,
                        "level": node_data.get("level", "0")
                    })
    
    steps = generate_navigation_steps(path, graph_loader, target_name)
    
    WALK_SPEED_MPS = 1.2
    CROWD_FACTOR = 1.4
    total_time_min = (distance / WALK_SPEED_MPS) * CROWD_FACTOR / 60
    
    return RouteResult(
        found=True,
        target={
            "osm_type": "custom",
            "osm_id": "custom",
            "type": "destination",
            "name": target_name,
            "name_ar": target_name,
            "name_en": target_name,
            "lat": target_lat,
            "lng": target_lng,
            "level": target_level_clean
        },
        distance_m=round(distance, 2),
        start_snap_m=round(start_snap, 2),
        target_snap_m=round(target_snap, 2),
        path_points=len(path),
        path=path,
        steps=steps,
        coords=coords,
        total_time_min=round(total_time_min, 1)
    )


# ─────────────────────────────────────────────────────────────────────────────
# API للاستخدام في FastAPI
# ─────────────────────────────────────────────────────────────────────────────

def get_colab_router():
    """الحصول على router جاهز للاستخدام"""
    get_poi_service()
    get_graph_loader()
    return calculate_route, calculate_route_to_coords
