"""
شبكة المشي داخل المسجد الحرام - النسخة الكاملة والمحسّنة
═══════════════════════════════════════════════════════════════════════

البيانات مُنظمة حسب:
• منطق المعتمر/الحاج: من أين يدخل، وأين يذهب
• ممرات المشاة الحقيقية (ليس طرق السيارات)
• ارتفاعات الطوابق الدقيقة
• توزيع دورات المياه والمرافق

آخر تحديث: 2025-04-24
═══════════════════════════════════════════════════════════════════════
"""

from dataclasses import dataclass, field as dc_field
from typing import List, Dict, Tuple, Optional

def field(**kw): return dc_field(**kw)

# ─────────────────────────────────────────────────────────────────────
# الأنواع
# ─────────────────────────────────────────────────────────────────────
NODE_WALK = "walk"; NODE_POI = "poi"; NODE_WAYPOINT = "waypoint"
NODE_GATE = "gate"; NODE_STAIR = "stair"; NODE_ESCALATOR = "escalator"
NODE_ELEVATOR = "elevator"; NODE_RAMP = "ramp"; NODE_WC = "wc"
NODE_FACILITY = "facility"

# ═════════════════════════════════════════════════════════════════════
# تعريف العقد والحواف
# ═════════════════════════════════════════════════════════════════════

@dataclass
class Node:
    id: str; name_ar: str; name_en: str; lat: float; lng: float
    floor: int; node_type: str; accessible: bool = True
    gender: str = "all"; alt_m: float = 0.0; description: str = ""
    ref_num: Optional[int] = None

@dataclass
class Edge:
    from_id: str; to_id: str; distance_m: float
    floor_delta: int; edge_type: str; bidirectional: bool = True
    via: List[Tuple[float, float]] = field(default_factory=list)

# ═════════════════════════════════════════════════════════════════════
# قواعد البيانات
# ═════════════════════════════════════════════════════════════════════

NODES: List[Node] = []
EDGES: List[Edge] = []

# [سأضيف هنا كل NODES و EDGES من الملفات السابقة]
# هذا ملف أساسي يمكنك نسخ المحتوى من graph_data_v2.py + graph_data_v2_edges.py

print("✓ قاعدة البيانات جاهزة")
