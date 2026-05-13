"""
POI Service — تحميل واستعلام نقاط الاهتمام من Colab
=====================================================
يستخدم ملف 03_clean_pois.json
"""

import json
import math
from pathlib import Path
from typing import List, Dict, Optional, Any
from dataclasses import dataclass

# ─────────────────────────────────────────────────────────────────────────────
# مسار ملف POIs
# ─────────────────────────────────────────────────────────────────────────────
POIS_FILE = Path(__file__).parent.parent / "osm_data" / "03_clean_pois.json"

# ─────────────────────────────────────────────────────────────────────────────
# أنواع POIs المعروفة
# ─────────────────────────────────────────────────────────────────────────────
POI_TYPES = {
    "gate": "بوابة",
    "stairs": "درج",
    "toilet": "دورات مياه",
    "elevator": "مصعد",
    "safa": "الصفا",
    "marwa": "المروة",
    "wudu": "وضوء",
    "zamzam": "زمزم",
    "wheelchair_service": "خدمة كراسي متحركة",
    "kaaba": "الكعبة",
    "emergency": "طوارئ",
    "mataf": "المطاف",
    "security": "أمن",
    "escalator": "سلم كهربائي",
    "prayer_area": "مصلى",
    "yamani_corner": "الركن اليماني",
    "black_stone": "الحجر الأسود",
    "kaaba_door": "باب الكعبة",
    "lost_found": "مفقودات",
    "masaa": "المسعى",
    "maqam_ibrahim": "مقام إبراهيم",
    "hijr_ismail": "حجر إسماعيل",
    "guidepost": "دليل",
    "golf_cart": "عربة جولف",
}


@dataclass
class POI:
    """نقطة اهتمام"""
    osm_type: str
    osm_id: int
    poi_type: str
    name: str
    name_ar: str
    name_en: str
    lat: float
    lng: float
    level: str
    access: str
    foot: str
    wheelchair: str
    valid_for_navigation: bool
    tags: Dict[str, Any]


class POIService:
    """خدمة نقاط الاهتمام"""
    
    def __init__(self):
        self._pois: List[POI] = []
        self._by_type: Dict[str, List[POI]] = {}
        self._loaded = False
    
    def load(self):
        """تحميل POIs من الملف"""
        if self._loaded:
            return
            
        if not POIS_FILE.exists():
            print(f"[POIService] Warning: {POIS_FILE} not found")
            return
            
        with open(POIS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        
        for item in data:
            poi = POI(
                osm_type=item.get("osm_type", ""),
                osm_id=item.get("osm_id", 0),
                poi_type=item.get("type", "other"),
                name=item.get("name", ""),
                name_ar=item.get("name_ar", ""),
                name_en=item.get("name_en", ""),
                lat=item.get("lat", 0.0),
                lng=item.get("lng", 0.0),
                level=item.get("level", "0"),
                access=item.get("access", ""),
                foot=item.get("foot", ""),
                wheelchair=item.get("wheelchair", ""),
                valid_for_navigation=item.get("valid_for_navigation", True),
                tags=item.get("tags", {}),
            )
            self._pois.append(poi)
            
            # فهرسة حسب النوع
            if poi.poi_type not in self._by_type:
                self._by_type[poi.poi_type] = []
            self._by_type[poi.poi_type].append(poi)
        
        self._loaded = True
        print(f"[POIService] Loaded {len(self._pois)} POIs")
        
        # طباعة إحصائيات
        for poi_type, pois in self._by_type.items():
            print(f"  - {poi_type}: {len(pois)}")
    
    def get_all(self) -> List[POI]:
        """جميع POIs"""
        return self._pois.copy()
    
    def get_by_type(self, poi_type: str) -> List[POI]:
        """POIs حسب النوع"""
        return self._by_type.get(poi_type, []).copy()
    
    def get_by_types(self, types: List[str]) -> List[POI]:
        """POIs حسب أنواع متعددة"""
        result = []
        for t in types:
            result.extend(self._by_type.get(t, []))
        return result
    
    def find_by_name(self, name_query: str) -> List[POI]:
        """البحث بالاسم (عربي/إنجليزي)"""
        query = name_query.lower()
        results = []
        for poi in self._pois:
            if (query in poi.name.lower() or 
                query in poi.name_ar.lower() or 
                query in poi.name_en.lower()):
                results.append(poi)
        return results
    
    def nearest_to_point(self, lat: float, lng: float, 
                         poi_type: Optional[str] = None,
                         max_distance_m: float = float('inf')) -> Optional[POI]:
        """أقرب POI لنقطة معينة"""
        candidates = self._pois if poi_type is None else self._by_type.get(poi_type, [])
        
        best = None
        best_dist = float('inf')
        
        for poi in candidates:
            if not poi.valid_for_navigation:
                continue
            dist = haversine_m(lat, lng, poi.lat, poi.lng)
            if dist < best_dist and dist <= max_distance_m:
                best_dist = dist
                best = poi
        
        return best
    
    def nearest_pois_to_point(self, lat: float, lng: float,
                             max_m: float = 50,
                             allowed_types: Optional[set] = None) -> List[POI]:
        """جميع POIs القريبة من نقطة"""
        results = []
        for poi in self._pois:
            if not poi.valid_for_navigation:
                continue
            if allowed_types and poi.poi_type not in allowed_types:
                continue
            dist = haversine_m(lat, lng, poi.lat, poi.lng)
            if dist <= max_m:
                results.append(poi)
        return results
    
    def find_poi_candidates(self, poi_type: str, 
                           name_contains: Optional[str] = None) -> List[POI]:
        """البحث عن POIs حسب النوع واسم اختياري"""
        candidates = self._by_type.get(poi_type, [])
        
        if not name_contains:
            return candidates.copy()
        
        results = []
        query = name_contains.lower()
        for poi in candidates:
            merged = f"{poi.name} {poi.name_ar} {poi.name_en}".lower()
            if query in merged:
                results.append(poi)
        return results
    
    def get_poi_node_id(self, poi: POI) -> str:
        """توليد معرف node للـ POI"""
        level = str(poi.level).strip() if poi.level else "0"
        return f"poi_{poi.poi_type}_{poi.osm_id}_{level}"


# ─────────────────────────────────────────────────────────────────────────────
# دوال مساعدة
# ─────────────────────────────────────────────────────────────────────────────
def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """حساب المسافة بالأمتار بين نقطتين"""
    R = 6_371_000  # نصف قطر الأرض بالمتر
    
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    
    a = (math.sin(d_phi / 2) ** 2 + 
         math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2)
    
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def bearing(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """حساب الاتجاه بالدرجات (0-360)"""
    lat1, lat2 = math.radians(lat1), math.radians(lat2)
    dlon = math.radians(lng2 - lng1)
    
    x = math.sin(dlon) * math.cos(lat2)
    y = (math.cos(lat1) * math.sin(lat2) - 
         math.sin(lat1) * math.cos(lat2) * math.cos(dlon))
    
    brng = math.degrees(math.atan2(x, y))
    return (brng + 360) % 360


def turn_text(prev_bearing: float, new_bearing: float) -> Optional[str]:
    """تحديد نص الانعطاف من الاتجاه السابق والجديد"""
    diff = (new_bearing - prev_bearing + 540) % 360 - 180
    
    if abs(diff) < 25:
        return None
    
    if diff > 0:  # يمين
        if diff < 70:
            return "اتجه يمينًا قليلًا"
        if diff < 140:
            return "انعطف يمينًا"
        return "انعطف يمينًا بحدة"
    
    # يسار
    if abs(diff) < 70:
        return "اتجه يسارًا قليلًا"
    if abs(diff) < 140:
        return "انعطف يسارًا"
    return "انعطف يسارًا بحدة"


# ─────────────────────────────────────────────────────────────────────────────
# Singleton instance
# ─────────────────────────────────────────────────────────────────────────────
_poi_service: Optional[POIService] = None


def get_poi_service() -> POIService:
    """الحصول على instance واحد من الخدمة"""
    global _poi_service
    if _poi_service is None:
        _poi_service = POIService()
        _poi_service.load()
    return _poi_service
