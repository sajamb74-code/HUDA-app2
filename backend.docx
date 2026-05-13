"""
Colab Graph Loader — تحميل الرسم البياني من NetworkX pickle
=============================================================
يستخدم ملف 04_directed_graph.pkl
"""

import pickle
import math
from pathlib import Path
from typing import Dict, List, Tuple, Optional, Any
from dataclasses import dataclass, field

# ─────────────────────────────────────────────────────────────────────────────
# مسار ملف الرسم البياني
# ─────────────────────────────────────────────────────────────────────────────
GRAPH_FILE = Path(__file__).parent.parent / "osm_data" / "04_directed_graph.pkl"


@dataclass
class GraphNode:
    """عقدة في الرسم البياني"""
    id: str
    lat: float
    lng: float
    level: str
    poi: bool = False
    poi_type: Optional[str] = None
    name: Optional[str] = None
    osm_id: Optional[int] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class GraphEdge:
    """حافة في الرسم البياني"""
    from_id: str
    to_id: str
    weight: float
    distance: float
    highway: str
    level: str
    oneway: bool
    reverse_oneway: bool
    osm_way_id: Optional[int]
    source: str
    tags: Dict[str, Any]
    via: List[Tuple[float, float]] = field(default_factory=list)  # [lat, lng] intermediate points


class ColabGraphLoader:
    """محمل الرسم البياني من Colab"""
    
    def __init__(self):
        self._graph: Optional[Any] = None  # NetworkX DiGraph
        self._nodes: Dict[str, GraphNode] = {}
        self._edges: List[GraphEdge] = []
        self._loaded = False
    
    def load(self):
        """تحميل الرسم البياني من الملف"""
        if self._loaded:
            return
            
        if not GRAPH_FILE.exists():
            print(f"[ColabGraphLoader] Warning: {GRAPH_FILE} not found")
            return
        
        # تحميل pickle
        with open(GRAPH_FILE, "rb") as f:
            self._graph = pickle.load(f)
        
        # تحويل العقد
        for node_id, data in self._graph.nodes(data=True):
            self._nodes[node_id] = GraphNode(
                id=node_id,
                lat=data.get("lat", 0.0),
                lng=data.get("lng", 0.0),
                level=str(data.get("level", "0")),
                poi=data.get("poi", False),
                poi_type=data.get("poi_type"),
                name=data.get("name"),
                osm_id=data.get("osm_id"),
                extra={k: v for k, v in data.items() if k not in [
                    "lat", "lng", "level", "poi", "poi_type", "name", "osm_id"
                ]}
            )
        
        # تحويل الحواف
        for u, v, data in self._graph.edges(data=True):
            # استخراج via points (الإحداثيات الوسطية)
            via_points = []
            if "via" in data and data["via"]:
                # via stored as list of [lat, lng] or [lng, lat]
                via_points = [(p[1], p[0]) if len(p) >= 2 else (p[0], p[1]) for p in data["via"]]
            elif "geometry" in data and data["geometry"]:
                # geometry might be a list of coordinates
                geom = data["geometry"]
                if isinstance(geom, list):
                    via_points = [(p[1], p[0]) if len(p) >= 2 else (p[0], p[1]) for p in geom]
            
            self._edges.append(GraphEdge(
                from_id=u,
                to_id=v,
                weight=data.get("weight", 0.0),
                distance=data.get("distance", 0.0),
                highway=data.get("highway", ""),
                level=data.get("level", "0"),
                oneway=data.get("oneway", False),
                reverse_oneway=data.get("reverse_oneway", False),
                osm_way_id=data.get("osm_way_id"),
                source=data.get("source", "OSM"),
                tags=data.get("tags", {}),
                via=via_points
            ))
        
        self._loaded = True
        print(f"[ColabGraphLoader] Loaded graph:")
        print(f"  - Nodes: {len(self._nodes)}")
        print(f"  - Edges: {len(self._edges)}")
        
        # إحصائيات
        poi_nodes = [n for n in self._nodes.values() if n.poi]
        print(f"  - POI nodes: {len(poi_nodes)}")
    
    @property
    def graph(self):
        """الرسم البياني الأصلي (NetworkX)"""
        return self._graph
    
    def get_node(self, node_id: str) -> Optional[GraphNode]:
        """الحصول على عقدة بالمعرف"""
        return self._nodes.get(node_id)
    
    def get_nodes(self) -> List[GraphNode]:
        """جميع العقد"""
        return list(self._nodes.values())
    
    def get_edges(self) -> List[GraphEdge]:
        """جميع الحواف"""
        return self._edges.copy()
    
    def get_neighbors(self, node_id: str) -> List[str]:
        """الجيران المباشرون لعقدة"""
        if self._graph is None:
            return []
        return list(self._graph.successors(node_id))
    
    def get_edge(self, from_id: str, to_id: str) -> Optional[GraphEdge]:
        """الحصول على حافة محددة"""
        for edge in self._edges:
            if edge.from_id == from_id and edge.to_id == to_id:
                return edge
        return None
    
    def nearest_node(self, lat: float, lng: float, 
                     level: Optional[str] = None,
                     max_m: Optional[float] = None) -> Tuple[Optional[str], float]:
        """أقرب عقدة لنقطة معينة"""
        best_id = None
        best_dist = float('inf')
        
        for node_id, node in self._nodes.items():
            if level is not None and node.level != level:
                continue
            
            dist = haversine_m(lat, lng, node.lat, node.lng)
            if dist < best_dist:
                best_dist = dist
                best_id = node_id
        
        if max_m is not None and best_dist > max_m:
            return None, best_dist
        
        return best_id, best_dist
    
    def nearest_connected_node(self, lat: float, lng: float,
                                level: Optional[str] = None,
                                max_m: Optional[float] = None,
                                min_degree: int = 1) -> Tuple[Optional[str], float]:
        """أقرب عقدة مرتبطة بالشبكة الرئيسية (لها edges وفي largest component)"""
        if self._graph is None:
            return None, float('inf')
        
        import networkx as nx
        
        # Get the largest connected component to ensure reachability
        if self._graph.is_directed():
            largest_cc = max(nx.strongly_connected_components(self._graph), key=len)
        else:
            largest_cc = max(nx.connected_components(self._graph), key=len)
        
        best_id = None
        best_dist = float('inf')
        
        for node_id, node in self._nodes.items():
            if level is not None and node.level != level:
                continue
            
            # Must be in the largest connected component
            if node_id not in largest_cc:
                continue
            
            # Check if node has edges
            degree = self._graph.degree(node_id)
            if degree < min_degree:
                continue
            
            dist = haversine_m(lat, lng, node.lat, node.lng)
            if dist < best_dist:
                best_dist = dist
                best_id = node_id
        
        print(f"[nearest_connected_node] Found: {best_id}, dist: {round(best_dist, 2)}m, max_m: {max_m}, largest_cc_size: {len(largest_cc)}")
        
        if max_m is not None and best_dist > max_m:
            return None, best_dist
        
        return best_id, best_dist
    
    def get_poi_node(self, poi_type: str, osm_id: int, level: str) -> Optional[str]:
        """الحصول على معرف node POI"""
        node_id = f"poi_{poi_type}_{osm_id}_{level}"
        return node_id if node_id in self._nodes else None
    
    def find_poi_nodes(self, poi_type: Optional[str] = None) -> List[GraphNode]:
        """البحث عن عقد POIs"""
        results = []
        for node in self._nodes.values():
            if node.poi:
                if poi_type is None or node.poi_type == poi_type:
                    results.append(node)
        return results


# ─────────────────────────────────────────────────────────────────────────────
# دوال مساعدة
# ─────────────────────────────────────────────────────────────────────────────
def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """حساب المسافة بالأمتار"""
    R = 6_371_000
    
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    
    a = (math.sin(d_phi / 2) ** 2 + 
         math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2)
    
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def bearing(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """حساب الاتجاه بالدرجات"""
    lat1, lat2 = math.radians(lat1), math.radians(lat2)
    dlon = math.radians(lng2 - lng1)
    
    x = math.sin(dlon) * math.cos(lat2)
    y = (math.cos(lat1) * math.sin(lat2) - 
         math.sin(lat1) * math.cos(lat2) * math.cos(dlon))
    
    brng = math.degrees(math.atan2(x, y))
    return (brng + 360) % 360


# ─────────────────────────────────────────────────────────────────────────────
# Singleton instance
# ─────────────────────────────────────────────────────────────────────────────
_graph_loader: Optional[ColabGraphLoader] = None


def get_graph_loader() -> ColabGraphLoader:
    """الحصول على instance واحد"""
    global _graph_loader
    if _graph_loader is None:
        _graph_loader = ColabGraphLoader()
        _graph_loader.load()
    return _graph_loader
