"""
محرك التوجيه — خوارزمية A* للمسجد الحرام
════════════════════════════════════════════════════════════════════
يدعم:
  • مسارات متعددة الطوابق (B1, 0, 1, 2, 3)
  • سلالم / سلالم كهربائية / مصاعد
  • accessibility mode (يتجنب الدرج، يفضل المصاعد والمنحدرات)
  • تقدير الوقت الفعلي مع عامل الازدحام
  • تعليمات تفصيلية (turn-by-turn)
"""

from __future__ import annotations
import heapq, math
from dataclasses import dataclass, field
from typing import List, Dict, Optional, Tuple

from routing.graph_data import (
    Node, Edge, NODES, EDGES, NODE_MAP, ADJACENCY,
    WALK_SPEED_MPS, CROWD_FACTOR, FLOOR_PENALTY,
    NODE_STAIR, NODE_ESCALATOR, NODE_ELEVATOR, NODE_RAMP,
    NODE_POI, NODE_GATE, NODE_WAYPOINT,
)

# ── ثوابت ──────────────────────────────────────────────────────────
R_EARTH   = 6_371_000           # م
FLOOR_H   = 5.0                 # ارتفاع الطابق الواحد بالمتر (الحرم)


# ══════════════════════════════════════════════════════════════════
# حساب المسافة الجغرافية (Haversine)
# ══════════════════════════════════════════════════════════════════
def haversine(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = math.radians
    d_lat = r(lat2 - lat1)
    d_lng = r(lng2 - lng1)
    a = math.sin(d_lat / 2) ** 2 + \
        math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(d_lng / 2) ** 2
    return R_EARTH * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


# ══════════════════════════════════════════════════════════════════
# الـ Heuristic: مسافة هاڤرساين + تكلفة الطوابق
# ══════════════════════════════════════════════════════════════════
def heuristic(a: Node, b: Node, accessible: bool = False) -> float:
    horiz   = haversine(a.lat, a.lng, b.lat, b.lng)
    vert    = abs(a.floor - b.floor) * FLOOR_H
    dist_3d = math.sqrt(horiz ** 2 + vert ** 2)
    time_s  = (dist_3d / WALK_SPEED_MPS) * CROWD_FACTOR
    # عقوبة إضافية على الطوابق في الـ heuristic
    if a.floor != b.floor:
        time_s += abs(a.floor - b.floor) * (FLOOR_PENALTY * 0.5)
    return time_s


# ══════════════════════════════════════════════════════════════════
# فئة العقدة في أثناء البحث
# ══════════════════════════════════════════════════════════════════
@dataclass(order=True)
class SearchNode:
    f: float
    g: float       = field(compare=False)
    node_id: str   = field(compare=False)
    parent: Optional["SearchNode"] = field(compare=False, default=None)
    edge_used: Optional[Edge]      = field(compare=False, default=None)


# ══════════════════════════════════════════════════════════════════
# نتيجة المسار
# ══════════════════════════════════════════════════════════════════
@dataclass
class RouteStep:
    instruction:  str
    instruction_en: str
    distance_m:   float
    duration_s:   float
    floor:        int
    floor_change: int        # 0 = نفس الطابق، +1 صعود، -1 نزول
    step_type:    str        # walk | stair | escalator | elevator | arrive
    icon:         str
    lat:          float
    lng:          float


@dataclass
class RouteResult:
    found:        bool
    nodes:        List[str]          # سلسلة معرفات العقد
    coords:       List[List[float]]  # [[lng, lat], ...]  لـ GeoJSON
    steps:        List[RouteStep]
    total_dist_m: float
    total_time_s: float
    floor_changes: int
    accessible:   bool
    error:        Optional[str] = None


# ══════════════════════════════════════════════════════════════════
# خوارزمية A*
# ══════════════════════════════════════════════════════════════════
def astar(
    start_id:   str,
    end_id:     str,
    accessible: bool = False,     # يتجنب الدرج تماماً
    prefer_elevator: bool = False,
) -> RouteResult:

    if start_id not in NODE_MAP or end_id not in NODE_MAP:
        return RouteResult(False, [], [], [], 0, 0, 0, accessible,
                           error=f"node not found: {start_id} or {end_id}")

    goal = NODE_MAP[end_id]
    open_heap: list[SearchNode] = []
    best_g:   Dict[str, float] = {}

    start_node = SearchNode(
        f=heuristic(NODE_MAP[start_id], goal, accessible),
        g=0.0,
        node_id=start_id,
    )
    heapq.heappush(open_heap, start_node)
    best_g[start_id] = 0.0

    while open_heap:
        current = heapq.heappop(open_heap)

        if current.node_id == end_id:
            return _reconstruct(current, accessible)

        if current.g > best_g.get(current.node_id, math.inf):
            continue

        for neighbor_id, edge in ADJACENCY.get(current.node_id, []):
            # ── حالة وصول ذوي الاحتياجات الخاصة: تجنب الدرج ──────
            if accessible and edge.edge_type == NODE_STAIR:
                continue

            # ── تكلفة الحافة ──────────────────────────────────────
            edge_cost = edge.cost_seconds

            # تفضيل المصعد إذا طُلب
            if prefer_elevator and edge.edge_type == NODE_ELEVATOR:
                edge_cost *= 0.5

            new_g = current.g + edge_cost

            if new_g >= best_g.get(neighbor_id, math.inf):
                continue

            best_g[neighbor_id] = new_g
            h = heuristic(NODE_MAP[neighbor_id], goal, accessible)
            neighbor_node = SearchNode(
                f=new_g + h,
                g=new_g,
                node_id=neighbor_id,
                parent=current,
                edge_used=edge,
            )
            heapq.heappush(open_heap, neighbor_node)

    return RouteResult(False, [], [], [], 0, 0, 0, accessible,
                       error="no_path_found")


# ══════════════════════════════════════════════════════════════════
# إعادة بناء المسار وإنشاء التعليمات
# ══════════════════════════════════════════════════════════════════
def _reconstruct(end_search: SearchNode, accessible: bool) -> RouteResult:
    # تتبع للخلف
    path: List[SearchNode] = []
    cur: Optional[SearchNode] = end_search
    while cur:
        path.append(cur)
        cur = cur.parent
    path.reverse()

    node_ids = [s.node_id for s in path]

    # ── بناء الـ coords الحقيقية باستخدام via points ──────────────
    coords: List[List[float]] = []
    for i, sn in enumerate(path):
        node = NODE_MAP[sn.node_id]
        if i == 0:
            coords.append([node.lng, node.lat])
            continue
        edge = sn.edge_used
        if edge and edge.via:
            # نقاط via محفوظة كـ (lng, lat)
            for (vlng, vlat) in edge.via:
                coords.append([vlng, vlat])
        coords.append([node.lng, node.lat])

    total_dist  = 0.0
    total_time  = 0.0
    floor_changes = 0
    steps: List[RouteStep] = []

    for i in range(1, len(path)):
        prev_sn = path[i - 1]
        curr_sn = path[i]
        edge    = curr_sn.edge_used
        if edge is None:
            continue

        prev_node = NODE_MAP[prev_sn.node_id]
        curr_node = NODE_MAP[curr_sn.node_id]

        total_dist += edge.distance_m
        total_time += edge.cost_seconds
        if edge.floor_delta != 0:
            floor_changes += abs(edge.floor_delta)

        step = _make_step(prev_node, curr_node, edge, i == len(path) - 1)
        # دمج فقط الخطوات القصيرة جداً (أقل من 20م) مع السابقة على نفس الطابق
        if (steps and
                step.step_type == "walk" and
                steps[-1].step_type == "walk" and
                step.floor == steps[-1].floor and
                step.floor_change == 0 and
                step.distance_m < 20):
            last = steps[-1]
            steps[-1] = RouteStep(
                instruction=last.instruction,
                instruction_en=last.instruction_en,
                distance_m=last.distance_m + step.distance_m,
                duration_s=last.duration_s + step.duration_s,
                floor=last.floor,
                floor_change=0,
                step_type="walk",
                icon=last.icon,
                lat=step.lat,
                lng=step.lng,
            )
        else:
            steps.append(step)

    # خطوة الوصول
    if path:
        last_node = NODE_MAP[path[-1].node_id]
        steps.append(RouteStep(
            instruction=f"وصلت إلى {last_node.name_ar}",
            instruction_en=f"Arrived at {last_node.name_en}",
            distance_m=0,
            duration_s=0,
            floor=last_node.floor,
            floor_change=0,
            step_type="arrive",
            icon="flag",
            lat=last_node.lat,
            lng=last_node.lng,
        ))

    return RouteResult(
        found=True,
        nodes=node_ids,
        coords=coords,
        steps=steps,
        total_dist_m=round(total_dist, 1),
        total_time_s=round(total_time, 1),
        floor_changes=floor_changes,
        accessible=accessible,
    )


# ══════════════════════════════════════════════════════════════════
# صياغة خطوة واحدة
# ══════════════════════════════════════════════════════════════════
def _make_step(prev: Node, curr: Node, edge: Edge, is_last: bool) -> RouteStep:
    floor_delta = edge.floor_delta
    floor_label = {
        -1: "الطابق السفلي", 0: "الأرضي",
         1: "الأول", 2: "الثاني", 3: "السطح"
    }
    floor_label_en = {
        -1: "Basement", 0: "Ground Floor",
         1: "1st Floor", 2: "2nd Floor", 3: "Roof"
    }

    if edge.edge_type in (NODE_ESCALATOR, NODE_STAIR, NODE_ELEVATOR):
        direction_ar = "اصعد" if floor_delta > 0 else "انزل"
        direction_en = "Go up" if floor_delta > 0 else "Go down"
        type_ar = {"escalator": "السلم الكهربائي",
                   "stair": "الدرج",
                   "elevator": "المصعد"}[edge.edge_type]
        type_en = {"escalator": "escalator",
                   "stair": "stairs",
                   "elevator": "elevator"}[edge.edge_type]
        icon_map = {"escalator": "trending-up", "stair": "stairs-outline",
                    "elevator": "arrow-up-circle-outline"}
        target_floor_ar = floor_label.get(curr.floor, str(curr.floor))
        target_floor_en = floor_label_en.get(curr.floor, str(curr.floor))
        return RouteStep(
            instruction=f"{direction_ar} عبر {type_ar} إلى {target_floor_ar}",
            instruction_en=f"{direction_en} via {type_en} to {target_floor_en}",
            distance_m=edge.distance_m,
            duration_s=edge.cost_seconds,
            floor=prev.floor,
            floor_change=floor_delta,
            step_type=edge.edge_type,
            icon=icon_map.get(edge.edge_type, "arrow-up"),
            lat=curr.lat,
            lng=curr.lng,
        )

    # مشي عادي — احسب اتجاه البوصلة
    dist_m  = edge.distance_m
    d_lat   = curr.lat - prev.lat
    d_lng   = curr.lng - prev.lng
    bearing = math.degrees(math.atan2(d_lng, d_lat)) % 360

    def compass_ar(b: float) -> str:
        dirs = [
            (22.5,  "شمالاً"),    (67.5,  "شمال شرق"),
            (112.5, "شرقاً"),     (157.5, "جنوب شرق"),
            (202.5, "جنوباً"),    (247.5, "جنوب غرب"),
            (292.5, "غرباً"),     (337.5, "شمال غرب"),
            (360,   "شمالاً"),
        ]
        for limit, label in dirs:
            if b < limit: return label
        return "شمالاً"

    def compass_en(b: float) -> str:
        dirs = [
            (22.5,  "north"),     (67.5,  "northeast"),
            (112.5, "east"),      (157.5, "southeast"),
            (202.5, "south"),     (247.5, "southwest"),
            (292.5, "west"),      (337.5, "northwest"),
            (360,   "north"),
        ]
        for limit, label in dirs:
            if b < limit: return label
        return "north"

    direction_ar = compass_ar(bearing)
    direction_en = compass_en(bearing)

    # صياغة التعليمة — دائماً يذكر اسم النقطة التالية
    if is_last:
        instr_ar = f"سِر {int(dist_m)} متراً {direction_ar} نحو {curr.name_ar} — أنت على وشك الوصول"
        instr_en = f"Walk {int(dist_m)}m {direction_en} toward {curr.name_en} — almost there"
    elif dist_m < 20:
        instr_ar = f"استمر {int(dist_m)} متراً {direction_ar} نحو {curr.name_ar}"
        instr_en = f"Continue {int(dist_m)}m {direction_en} toward {curr.name_en}"
    else:
        instr_ar = f"سِر {int(dist_m)} متراً {direction_ar} نحو {curr.name_ar}"
        instr_en = f"Walk {int(dist_m)}m {direction_en} toward {curr.name_en}"

    return RouteStep(
        instruction=instr_ar,
        instruction_en=instr_en,
        distance_m=dist_m,
        duration_s=edge.cost_seconds,
        floor=prev.floor,
        floor_change=0,
        step_type="walk",
        icon="navigate-outline",
        lat=curr.lat,
        lng=curr.lng,
    )


# ══════════════════════════════════════════════════════════════════
# إيجاد أقرب عقدة لإحداثيات المستخدم (لنقطة البداية)
# MAX_SNAP: أقصى مسافة أفقية للربط بعقدة (متر)
# ══════════════════════════════════════════════════════════════════
MAX_SNAP_M = 600   # إذا كان المستخدم أبعد من 600م عن أي عقدة → لا يوجد مسار

def nearest_node(lat: float, lng: float, floor: int = 0,
                 accessible: bool = False) -> Optional[str]:
    best_id    = None
    best_score = math.inf

    for node in NODES:
        if node.node_type in (NODE_ESCALATOR, NODE_STAIR, NODE_ELEVATOR):
            continue
        if accessible and node.node_type == NODE_STAIR:
            continue

        h_dist = haversine(lat, lng, node.lat, node.lng)

        # تجاهل العقد البعيدة جداً
        if h_dist > MAX_SNAP_M:
            continue

        # عقوبة اختلاف الطابق
        floor_penalty = abs(node.floor - floor) * FLOOR_H * 5
        score = h_dist + floor_penalty

        if score < best_score:
            best_score = score
            best_id    = node.id

    return best_id


# ══════════════════════════════════════════════════════════════════
# واجهة الاستخدام الرئيسية
# ══════════════════════════════════════════════════════════════════
def route(
    from_lat:    float,
    from_lng:    float,
    from_floor:  int,
    to_node_id:  str,
    accessible:  bool = False,
    prefer_elevator: bool = False,
) -> RouteResult:
    """
    احسب مساراً من إحداثيات المستخدم إلى عقدة وجهة.
    يضع إحداثيات المستخدم الفعلية كأول نقطة في الـ coords دائماً.
    """
    from .graph_data import POI_ALIAS
    
    # Resolve alias for destination
    resolved_dest_id = POI_ALIAS.get(to_node_id, to_node_id)
    
    start_id = nearest_node(from_lat, from_lng, from_floor, accessible)
    if not start_id:
        return RouteResult(False, [], [], [], 0, 0, 0, accessible,
                           error="cannot_locate_user")

    dest = NODE_MAP.get(resolved_dest_id)
    if not dest:
        return RouteResult(False, [], [], [], 0, 0, 0, accessible,
                           error="destination_not_found")
    user_coord = [from_lng, from_lat]   # إحداثي المستخدم الفعلي

    # إذا كان المستخدم قريباً جداً من الوجهة (< 15م)
    dist_to_dest = haversine(from_lat, from_lng, dest.lat, dest.lng)
    if dist_to_dest < 15:
        return RouteResult(
            found=True,
            nodes=[start_id],
            coords=[user_coord, [dest.lng, dest.lat]],
            steps=[RouteStep(
                instruction=f"أنت بالقرب من {dest.name_ar}",
                instruction_en=f"You are near {dest.name_en}",
                distance_m=0, duration_s=0,
                floor=dest.floor, floor_change=0,
                step_type="arrive", icon="flag",
                lat=dest.lat, lng=dest.lng,
            )],
            total_dist_m=0,
            total_time_s=0,
            floor_changes=0,
            accessible=accessible,
        )

    result = astar(start_id, resolved_dest_id, accessible, prefer_elevator)

    # ── أضف إحداثيات المستخدم الفعلية كأول نقطة ──────────────────
    # هذا يجعل المسار يبدأ من موقع المستخدم بالضبط
    if result.found and result.coords:
        first = result.coords[0]
        # تجنب تكرار النقطة إذا كانت المستخدم فوق العقدة مباشرة
        if abs(first[0] - from_lng) > 0.000005 or abs(first[1] - from_lat) > 0.000005:
            result.coords.insert(0, user_coord)

    return result


def route_nodes(start_id: str, end_id: str, accessible: bool = False) -> RouteResult:
    """
    حساب مسار بين عقدتين بالمعرف
    """
    from .graph_data import NODE_MAP, POI_ALIAS
    
    # Resolve aliases to actual node IDs
    resolved_start = POI_ALIAS.get(start_id, start_id)
    resolved_end = POI_ALIAS.get(end_id, end_id)
    
    start_node = NODE_MAP.get(resolved_start)
    end_node = NODE_MAP.get(resolved_end)
    
    if not start_node or not end_node:
        return RouteResult(found=False, nodes=[], coords=[], steps=[], total_dist_m=0, total_time_s=0, floor_changes=0, accessible=accessible)
    
    return route(start_node.lat, start_node.lng, start_node.floor, resolved_end, accessible)


# ═══════════════════════════════════════════════════════════════════════════════
# Engine Wrapper Class (for backward compatibility)
# ═══════════════════════════════════════════════════════════════════════════════

class RoutingEngine:
    """Simple wrapper class for routing functions"""
    
    @staticmethod
    def route(from_lat: float, from_lng: float, from_floor: int,
              to_node_id: str, accessible: bool = False) -> RouteResult:
        """Calculate route from current position to a node"""
        return route(from_lat, from_lng, from_floor, to_node_id, accessible)
    
    @staticmethod
    def route_nodes(start_id: str, end_id: str, accessible: bool = False) -> RouteResult:
        """Calculate route between two node IDs"""
        return route_nodes(start_id, end_id, accessible)
    
    @staticmethod
    def find_poi_by_name(name: str) -> Optional[Node]:
        """Find POI by name"""
        return find_poi_by_name(name)

# Create global engine instance for easy import
engine = RoutingEngine()
print("✅ Routing engine initialized")
