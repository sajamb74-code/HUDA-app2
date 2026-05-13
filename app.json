"""
╔══════════════════════════════════════════════════════════════════════════════╗
║                   قاعدة بيانات المسجد الحرام - OSM Edition                  ║
║                        Generated from OpenStreetMap Data                      ║
╚══════════════════════════════════════════════════════════════════════════════╝

📊 Statistics:
• Nodes: Auto-generated from OSM footways
• Edges: Auto-generated with haversine distances
• Sources: OSM Footways + Gates + Important POIs

🔧 Usage:
    from haram_graph_osm import NODES, EDGES, get_node, find_poi

🗺️ Coordinate System: WGS84 (lat, lng)
📏 Distance Unit: Meters
🏢 Floor System: 0 = Ground, -1 = Basement, 1+ = Upper floors
"""

import json
import os
from dataclasses import dataclass, field
from typing import List, Dict, Tuple, Optional
import math

# ═══════════════════════════════════════════════════════════════════════════════
# Data Classes
# ═══════════════════════════════════════════════════════════════════════════════

@dataclass
class Node:
    """Node representing a point in the Haram"""
    id: str
    name_ar: str
    name_en: str
    lat: float
    lng: float
    floor: int = 0
    node_type: str = "waypoint"
    category: str = ""
    tags: Dict = field(default_factory=dict)
    
    def __hash__(self):
        return hash(self.id)

@dataclass
class Edge:
    """Edge representing a path between two nodes"""
    from_id: str
    to_id: str
    distance_m: float
    floor_delta: int = 0
    edge_type: str = "walk"
    via: List[Tuple[float, float]] = field(default_factory=list)

# ═══════════════════════════════════════════════════════════════════════════════
# Constants
# ═══════════════════════════════════════════════════════════════════════════════

# Gate definitions with verified coordinates
GATES = {
    "GATE_01_ABDULAZIZ": {
        "name_ar": "باب الملك عبدالعزيز",
        "name_en": "King Abdulaziz Gate",
        "lat": 21.420118,
        "lng": 39.823973,
        "ref_num": 1,
        "description": "الزاوية اليمنية - الباب الرئيسي للحرم"
    },
    "GATE_79_FAHD": {
        "name_ar": "باب الملك فهد",
        "name_en": "King Fahd Gate",
        "lat": 21.422928,
        "lng": 39.822591,
        "ref_num": 79,
        "description": "الساحة الغربية - باب العمرة"
    },
    "GATE_62_UMRA": {
        "name_ar": "باب العمرة",
        "name_en": "Umrah Gate",
        "lat": 21.421501,
        "lng": 39.824358,
        "ref_num": 62,
        "description": "مخصص للمعتمرين"
    },
    "GATE_45_FATH": {
        "name_ar": "باب الفتح",
        "name_en": "Al-Fath Gate",
        "lat": 21.423200,
        "lng": 39.825017,
        "ref_num": 45,
        "description": "الساحة الشمالية"
    },
    "GATE_11_SAFA": {
        "name_ar": "باب الصفا",
        "name_en": "Safa Gate",
        "lat": 21.423800,
        "lng": 39.826200,
        "ref_num": 11,
        "description": "جهة المسعى"
    },
}

# Important POIs
POIS = {
    "KAABA": {
        "name_ar": "الكعبة المشرفة",
        "name_en": "The Holy Kaaba",
        "lat": 21.422487,
        "lng": 39.826206,
        "floor": 0,
        "type": "poi"
    },
    "HJR_ISMAIL": {
        "name_ar": "حجر إسماعيل",
        "name_en": "Hijr Ismail",
        "lat": 21.422850,
        "lng": 39.826150,
        "floor": 0,
        "type": "poi"
    },
    "SAFA": {
        "name_ar": "الصفا",
        "name_en": "Safa",
        "lat": 21.424408,
        "lng": 39.826537,
        "floor": 0,
        "type": "poi"
    },
    "MARWA": {
        "name_ar": "المروة",
        "name_en": "Marwa",
        "lat": 21.426100,
        "lng": 39.826519,
        "floor": 0,
        "type": "poi"
    },
    "ZAMZAM_WELL": {
        "name_ar": "بئر زمزم",
        "name_en": "Zamzam Well",
        "lat": 21.422915,
        "lng": 39.826475,
        "floor": -1,
        "type": "facility"
    },
}

# ═══════════════════════════════════════════════════════════════════════════════
# Load OSM Data
# ═══════════════════════════════════════════════════════════════════════════════

def _load_osm_data():
    """Load processed OSM data from JSON files"""
    script_dir = os.path.dirname(os.path.abspath(__file__))
    data_dir = os.path.join(script_dir, '..', '..', 'osm_processed')
    
    nodes = []
    edges = []
    
    # Load nodes
    nodes_file = os.path.join(data_dir, 'nodes.json')
    if os.path.exists(nodes_file):
        with open(nodes_file, 'r', encoding='utf-8') as f:
            data = json.load(f)
            for n in data.get('nodes', []):
                nodes.append(Node(
                    id=n['id'],
                    name_ar=n.get('name_ar', ''),
                    name_en=n.get('name_en', ''),
                    lat=n['lat'],
                    lng=n['lng'],
                    floor=n.get('floor', 0),
                    node_type=n.get('type', 'waypoint'),
                    category=n.get('category', '')
                ))
    
    # Load edges
    edges_file = os.path.join(data_dir, 'edges.json')
    if os.path.exists(edges_file):
        with open(edges_file, 'r', encoding='utf-8') as f:
            data = json.load(f)
            for e in data.get('edges', []):
                edges.append(Edge(
                    from_id=e['from'],
                    to_id=e['to'],
                    distance_m=e['distance_m'],
                    edge_type=e.get('type', 'walk')
                ))
    
    return nodes, edges

# ═══════════════════════════════════════════════════════════════════════════════
# Build Complete Graph
# ═══════════════════════════════════════════════════════════════════════════════

def _build_complete_graph():
    """Build complete graph with OSM data + Gates + POIs"""
    nodes, edges = _load_osm_data()
    
    # Create lookup for existing node positions
    node_positions = {(n.lat, n.lng): n.id for n in nodes}
    
    # Add gates
    for gate_id, gate_data in GATES.items():
        # Check if gate position already exists
        pos = (gate_data['lat'], gate_data['lng'])
        if pos not in node_positions:
            nodes.append(Node(
                id=gate_id,
                name_ar=gate_data['name_ar'],
                name_en=gate_data['name_en'],
                lat=gate_data['lat'],
                lng=gate_data['lng'],
                floor=0,
                node_type='gate',
                category='entrance',
                tags={'ref_num': gate_data.get('ref_num'), 'description': gate_data.get('description')}
            ))
            node_positions[pos] = gate_id
    
    # Add POIs
    for poi_id, poi_data in POIS.items():
        pos = (poi_data['lat'], poi_data['lng'])
        if pos not in node_positions:
            nodes.append(Node(
                id=poi_id,
                name_ar=poi_data['name_ar'],
                name_en=poi_data['name_en'],
                lat=poi_data['lat'],
                lng=poi_data['lng'],
                floor=poi_data.get('floor', 0),
                node_type=poi_data.get('type', 'poi'),
                category='poi'
            ))
            node_positions[pos] = poi_id
    
    return nodes, edges

# ═══════════════════════════════════════════════════════════════════════════════
# Global Data
# ═══════════════════════════════════════════════════════════════════════════════

NODES: List[Node] = []
EDGES: List[Edge] = []
NODE_MAP: Dict[str, Node] = {}

# Initialize on module load
NODES, EDGES = _build_complete_graph()
NODE_MAP = {n.id: n for n in NODES}

print(f"✓ Loaded {len(NODES)} nodes and {len(EDGES)} edges from OSM data")

# ═══════════════════════════════════════════════════════════════════════════════
# Helper Functions
# ═══════════════════════════════════════════════════════════════════════════════

def get_node(node_id: str) -> Optional[Node]:
    """Get a node by its ID"""
    return NODE_MAP.get(node_id)

def find_poi(name: str) -> Optional[Node]:
    """Find a POI by name (Arabic or English)"""
    name_lower = name.lower().strip()
    
    # Check POI aliases
    poi_aliases = {
        'kaaba': 'KAABA',
        'الكعبة': 'KAABA',
        'كعبة': 'KAABA',
        'saf': 'SAFA',
        'صفا': 'SAFA',
        'الصفا': 'SAFA',
        'marwa': 'MARWA',
        'مروة': 'MARWA',
        'المروة': 'MARWA',
        'zamzam': 'ZAMZAM_WELL',
        'زمزم': 'ZAMZAM_WELL',
        'عبدالعزيز': 'GATE_01_ABDULAZIZ',
        'fahd': 'GATE_79_FAHD',
        'فهد': 'GATE_79_FAHD',
        'umra': 'GATE_62_UMRA',
        'العمرة': 'GATE_62_UMRA',
    }
    
    node_id = poi_aliases.get(name_lower)
    if node_id:
        return get_node(node_id)
    
    # Search by name
    for node in NODES:
        if name_lower in node.name_ar.lower() or name_lower in node.name_en.lower():
            return node
    
    return None

def get_adjacent_edges(node_id: str) -> List[Edge]:
    """Get all edges connected to a node"""
    return [e for e in EDGES if e.from_id == node_id or e.to_id == node_id]

def haversine_distance(node1: Node, node2: Node) -> float:
    """Calculate distance between two nodes in meters"""
    R = 6371000
    lat1, lon1 = math.radians(node1.lat), math.radians(node1.lng)
    lat2, lon2 = math.radians(node2.lat), math.radians(node2.lng)
    
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    
    a = math.sin(dlat/2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon/2)**2
    return 2 * R * math.atan2(math.sqrt(a), math.sqrt(1-a))

def find_nearest_node(lat: float, lng: float) -> Optional[Node]:
    """Find the nearest node to a given coordinate"""
    if not NODES:
        return None
    
    # Create temporary node for distance calculation
    temp_node = Node(id="temp", name_ar="", name_en="", lat=lat, lng=lng, floor=0)
    
    nearest = min(NODES, key=lambda n: haversine_distance(temp_node, n))
    return nearest

def get_nodes_by_type(node_type: str) -> List[Node]:
    """Get all nodes of a specific type"""
    return [n for n in NODES if n.node_type == node_type]

def get_nodes_by_category(category: str) -> List[Node]:
    """Get all nodes in a category"""
    return [n for n in NODES if n.category == category]

# ═══════════════════════════════════════════════════════════════════════════════
# Statistics
# ═══════════════════════════════════════════════════════════════════════════════

def print_statistics():
    """Print graph statistics"""
    print("\n" + "="*60)
    print("📊 Haram Graph Statistics")
    print("="*60)
    print(f"Total Nodes: {len(NODES)}")
    print(f"Total Edges: {len(EDGES)}")
    print(f"\nBy Type:")
    
    types = {}
    for n in NODES:
        types[n.node_type] = types.get(n.node_type, 0) + 1
    
    for t, count in sorted(types.items()):
        print(f"  • {t}: {count}")
    
    print(f"\nGates:")
    for gate_id in GATES.keys():
        node = get_node(gate_id)
        if node:
            print(f"  ✓ {gate_id}: {node.name_ar}")
    
    print(f"\nPOIs:")
    for poi_id in POIS.keys():
        node = get_node(poi_id)
        if node:
            print(f"  ✓ {poi_id}: {node.name_ar}")
    
    print("="*60)

# Auto-print stats on import
print_statistics()

# ═══════════════════════════════════════════════════════════════════════════════
# Export for legacy compatibility
# ═══════════════════════════════════════════════════════════════════════════════

def export_to_legacy_format():
    """Export to legacy graph_data.py format"""
    print("\n💾 Exporting to legacy format...")
    
    # Build Python code
    lines = [
        '"""Haram Graph Data - Auto-generated from OSM"""',
        'from dataclasses import dataclass',
        'from typing import List, Dict, Tuple',
        '',
        '@dataclass',
        'class Node:',
        '    id: str; name_ar: str; name_en: str; lat: float; lng: float; floor: int = 0; node_type: str = "waypoint"; category: str = ""',
        '',
        '@dataclass',
        'class Edge:',
        '    from_id: str; to_id: str; distance_m: float; floor_delta: int = 0; edge_type: str = "walk"; via: List[Tuple[float,float]] = None',
        '',
        'NODES: List[Node] = [',
    ]
    
    for n in NODES:
        lines.append(f'    Node("{n.id}", "{n.name_ar}", "{n.name_en}", {n.lat:.6f}, {n.lng:.6f}, {n.floor}, "{n.node_type}", "{n.category}"),')
    
    lines.extend([']', '', 'EDGES: List[Edge] = ['])
    
    for e in EDGES:
        lines.append(f'    Edge("{e.from_id}", "{e.to_id}", {e.distance_m:.1f}, {e.floor_delta}, "{e.edge_type}"),')
    
    lines.extend([']', '', 'print(f"Loaded {len(NODES)} nodes and {len(EDGES)} edges")'])
    
    # Save
    script_dir = os.path.dirname(os.path.abspath(__file__))
    filepath = os.path.join(script_dir, 'haram_graph_legacy.py')
    
    with open(filepath, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    
    print(f"✓ Saved to: {filepath}")
    return filepath

# Uncomment to export:
# export_to_legacy_format()
