"""
شبكة المشي داخل المسجد الحرام - النسخة المحسّنة
═══════════════════════════════════════════════════════════════════════

المنطق المعماري:
─────────────────
• الطابق الأرضي (0): المطاف الرئيسي، المسعى الأرضي، الصفا والمروة
• الطابق السفلي (-1): ممرات تحت الأرض، زمزم، مواقف سيارات
• الطابق الأول (1): مطاف أول، مسعى أول
• الطابق الثاني (2): مطاف ثانٍ، مسعى ثانٍ  
• الطابق الثالث (3): سطح الصلاة

البوابات الرئيسية (من المصادر الرسمية):
─────────────────────────────────────────
• باب الملك عبدالعزيز (1)    - الساحة الغربية - الزاوية اليمنية
• باب الملك فهد (79)         - الساحة الغربية - منتصف الجانب الغربي
• باب العمرة (62)            - الساحة الشمالية - للمعتمرين
• باب الفتح (45)             - الساحة الشمالية - الشمالي الرئيسي
• باب الصفا (11)             - جهة المسعى - دخول الصفا
• باب السلام                 - الساحة الشرقية
• باب الملك عبدالله (جديد)   - أعلى باب في العالم

ممرات المشاة الرئيسية:
──────────────────────
1. المطاف: حلقة دائرية حول الكعبة (الطواف)
2. المسعى: ممر طولي بين الصفا والمروة (7 أشواط)
3. الساحات: ساحات الصلاة الخارجية

مصادر البيانات:
─────────────────
• OpenStreetMap (OSM) للممرات والبوابات
• خرائط Google Earth Pro للإحداثيات
• موقع هيئة تطوير مكة المكرمة
• كتاب "المسجد الحرام" - إحصائيات رسمية

═══════════════════════════════════════════════════════════════════════
"""

from dataclasses import dataclass, field as dc_field
from typing import List, Dict, Tuple, Optional

def field(**kw): return dc_field(**kw)

# ─────────────────────────────────────────────────────────────────────
# أنواع العقد والحواف
# ─────────────────────────────────────────────────────────────────────
NODE_WALK      = "walk"
NODE_POI       = "poi"
NODE_WAYPOINT  = "waypoint"
NODE_GATE      = "gate"
NODE_STAIR     = "stair"
NODE_ESCALATOR = "escalator"
NODE_ELEVATOR  = "elevator"
NODE_RAMP      = "ramp"
NODE_WC        = "wc"           # دورة مياه
NODE_FACILITY  = "facility"     # مرافق أخرى

# ─────────────────────────────────────────────────────────────────────
# معاملات السرعة والتكلفة (ثواني)
# ─────────────────────────────────────────────────────────────────────
WALK_SPEED_MPS       = 1.2    # م/ث - مشي عادي
CROWD_FACTOR         = 1.5    # معامل الازدحام في الحرم
STAIR_COST_PM        = 0.8    # ثانية لكل متر صعود بالدرج
ESCALATOR_COST_PM    = 0.4    # ثانية لكل متر بالسلم الكهربائي
ELEVATOR_WAIT_COST   = 30     # ثواني انتظار المصعد
ELEVATOR_RIDE_COST   = 15     # ثواني ركوب المصعد
FLOOR_PENALTY        = 60     # عقوبة تغيير الطابق

# ═════════════════════════════════════════════════════════════════════
# تعريف العقد (Nodes)
# ═════════════════════════════════════════════════════════════════════

@dataclass
class Node:
    id: str
    name_ar: str
    name_en: str
    lat: float
    lng: float
    floor: int            # -1, 0, 1, 2, 3
    node_type: str        # poi | waypoint | gate | stair | escalator | elevator | wc | facility
    accessible: bool = True
    gender: str = "all"       # all | male | female
    alt_m: float = 0.0        # الارتفاع بالمتر فوق سطح البحر
    description: str = ""     # وصف إضافي
    ref_num: Optional[int] = None  # الرقم الرسمي للباب (مثل 1, 79, 62)

@dataclass  
class Edge:
    from_id: str
    to_id: str
    distance_m: float
    floor_delta: int      # 0, +1, -1
    edge_type: str        # walk | stair | escalator | elevator | ramp
    bidirectional: bool = True
    via: List[Tuple[float, float]] = field(default_factory=list)  # [lng, lat]

# ═════════════════════════════════════════════════════════════════════
# قاعدة بيانات العقد
# ═════════════════════════════════════════════════════════════════════

NODES: List[Node] = []

# ─────────────────────────────────────────────────────────────────────
# المركز: الكعبة المشرفة
# ─────────────────────────────────────────────────────────────────────
NODES.extend([
    Node("KAABA", "الكعبة المشرفة", "The Holy Kaaba", 
         21.422508, 39.826184, 0, NODE_POI,
         alt_m=277.0, description="مركز الحرم، قبلة المسلمين"),
    Node("HJR_ISMAIL", "حجر إسماعيل", "Hijr Ismail",
         21.422850, 39.826150, 0, NODE_POI,
         alt_m=277.0, description="الحجرة الملحقة بالكعبة من الشمال"),
])

# ═════════════════════════════════════════════════════════════════════
# المطاف - الحلقة الدائرية حول الكعبة (4 طوابق)
# ═════════════════════════════════════════════════════════════════════

# الطابق الأرضي (0) - المطاف الرئيسي
MATAF_GROUND = [
    Node("MATAF_N", "المطاف الشمالي", "Mataf North", 21.422885, 39.826530, 0, NODE_WAYPOINT),
    Node("MATAF_NE", "المطاف الشمالي الشرقي", "Mataf NE", 21.422885, 39.826530, 0, NODE_WAYPOINT),
    Node("MATAF_E", "المطاف الشرقي", "Mataf East", 21.422430, 39.826580, 0, NODE_WAYPOINT),
    Node("MATAF_SE", "المطاف الجنوبي الشرقي", "Mataf SE", 21.422180, 39.826510, 0, NODE_WAYPOINT),
    Node("MATAF_S", "المطاف الجنوبي", "Mataf South", 21.422180, 39.826150, 0, NODE_WAYPOINT),
    Node("MATAF_SW", "المطاف الجنوبي الغربي", "Mataf SW", 21.422320, 39.825860, 0, NODE_WAYPOINT),
    Node("MATAF_W", "المطاف الغربي", "Mataf West", 21.422530, 39.825790, 0, NODE_WAYPOINT),
    Node("MATAF_NW", "المطاف الشمالي الغربي", "Mataf NW", 21.422860, 39.825910, 0, NODE_WAYPOINT),
]
NODES.extend(MATAF_GROUND)

# الطابق الأول (1)
MATAF_FLOOR1 = [
    Node("MATAF1_N", "المطاف الأول - شمال", "Mataf F1 North", 21.422950, 39.826550, 1, NODE_WAYPOINT, alt_m=282.0),
    Node("MATAF1_E", "المطاف الأول - شرق", "Mataf F1 East", 21.422450, 39.826650, 1, NODE_WAYPOINT, alt_m=282.0),
    Node("MATAF1_S", "المطاف الأول - جنوب", "Mataf F1 South", 21.422120, 39.826200, 1, NODE_WAYPOINT, alt_m=282.0),
    Node("MATAF1_W", "المطاف الأول - غرب", "Mataf F1 West", 21.422600, 39.825750, 1, NODE_WAYPOINT, alt_m=282.0),
]
NODES.extend(MATAF_FLOOR1)

# الطابق الثاني (2)  
MATAF_FLOOR2 = [
    Node("MATAF2_N", "المطاف الثاني - شمال", "Mataf F2 North", 21.423000, 39.826580, 2, NODE_WAYPOINT, alt_m=287.0),
    Node("MATAF2_E", "المطاف الثاني - شرق", "Mataf F2 East", 21.422500, 39.826700, 2, NODE_WAYPOINT, alt_m=287.0),
    Node("MATAF2_S", "المطاف الثاني - جنوب", "Mataf F2 South", 21.422080, 39.826250, 2, NODE_WAYPOINT, alt_m=287.0),
    Node("MATAF2_W", "المطاف الثاني - غرب", "Mataf F2 West", 21.422650, 39.825700, 2, NODE_WAYPOINT, alt_m=287.0),
]
NODES.extend(MATAF_FLOOR2)

# السطح (3)
MATAF_ROOF = [
    Node("ROOF_CENTER", "سطح الحرم - المركز", "Roof Center", 21.422600, 39.826200, 3, NODE_WAYPOINT, alt_m=295.0),
    Node("ROOF_N", "سطح الحرم - شمال", "Roof North", 21.423200, 39.826500, 3, NODE_WAYPOINT, alt_m=295.0),
    Node("ROOF_E", "سطح الحرم - شرق", "Roof East", 21.422800, 39.827000, 3, NODE_WAYPOINT, alt_m=295.0),
    Node("ROOF_S", "سطح الحرم - جنوب", "Roof South", 21.422000, 39.826200, 3, NODE_WAYPOINT, alt_m=295.0),
    Node("ROOF_W", "سطح الحرم - غرب", "Roof West", 21.422600, 39.825400, 3, NODE_WAYPOINT, alt_m=295.0),
]
NODES.extend(MATAF_ROOF)

# ═════════════════════════════════════════════════════════════════════
# المسعى - بين الصفا والمروة
# ═════════════════════════════════════════════════════════════════════

# الطابق الأرضي (0)
MASAA_GROUND = [
    Node("SAFA_0", "الصفا", "Safa", 21.424408, 39.826537, 0, NODE_POI,
         description="بداية السعي - الجبل الأبيض"),
    Node("SAFA_START", "نقطة بداية السعي", "Safa Starting Point", 21.424350, 39.826500, 0, NODE_WAYPOINT),
    Node("MARWA_0", "المروة", "Marwa", 21.426100, 39.826519, 0, NODE_POI,
         description="نهاية السعي - الجبل الصغير"),
    Node("MARWA_END", "نقطة نهاية السعي", "Marwa End Point", 21.426150, 39.826550, 0, NODE_WAYPOINT),
    # النقاط الوسيطة في المسعى (7 أشواط)
    Node("MASAA_PT1", "المسعى - نقطة 1", "Masa'a Point 1", 21.424700, 39.826520, 0, NODE_WAYPOINT),
    Node("MASAA_PT2", "المسعى - نقطة 2", "Masa'a Point 2", 21.425000, 39.826530, 0, NODE_WAYPOINT),
    Node("MASAA_PT3", "المسعى - نقطة 3", "Masa'a Point 3", 21.425300, 39.826530, 0, NODE_WAYPOINT),
    Node("MASAA_PT4", "المسعى - نقطة 4", "Masa'a Point 4", 21.425600, 39.826530, 0, NODE_WAYPOINT),
    Node("MASAA_PT5", "المسعى - نقطة 5", "Masa'a Point 5", 21.425800, 39.826530, 0, NODE_WAYPOINT),
]
NODES.extend(MASAA_GROUND)

# الطابق الأول (1) - مسعى أول (مكيف)
MASAA_FLOOR1 = [
    Node("SAFA_1", "الصفا - أول", "Safa F1", 21.424408, 39.826650, 1, NODE_POI, alt_m=282.0),
    Node("MARWA_1", "المروة - أول", "Marwa F1", 21.426100, 39.826650, 1, NODE_POI, alt_m=282.0),
    Node("MASAA1_MID", "منتصف المسعى - أول", "Masa'a Mid F1", 21.425254, 39.826650, 1, NODE_WAYPOINT, alt_m=282.0),
]
NODES.extend(MASAA_FLOOR1)

# الطابق الثاني (2) - مسعى ثاني
MASAA_FLOOR2 = [
    Node("SAFA_2", "الصفا - ثاني", "Safa F2", 21.424408, 39.826750, 2, NODE_POI, alt_m=287.0),
    Node("MARWA_2", "المروة - ثاني", "Marwa F2", 21.426100, 39.826750, 2, NODE_POI, alt_m=287.0),
    Node("MASAA2_MID", "منتصف المسعى - ثاني", "Masa'a Mid F2", 21.425254, 39.826750, 2, NODE_WAYPOINT, alt_m=287.0),
]
NODES.extend(MASAA_FLOOR2)

# ═════════════════════════════════════════════════════════════════════
# زمزم
# ═════════════════════════════════════════════════════════════════════
ZAMZAM_NODES = [
    Node("ZAMZAM_WELL", "بئر زمزم", "Zamzam Well", 21.422915, 39.826475, -1, NODE_POI,
         alt_m=272.0, description="البئر الأصلي في الطابق السفلي"),
    Node("ZAMZAM_DISP", "موزع ماء زمزم", "Zamzam Dispenser", 21.422925, 39.826519, 0, NODE_FACILITY,
         description="موزع ماء زمزم في الطابق الأرضي"),
    Node("ZAMZAM_CORR", "ممر زمزم", "Zamzam Corridor", 21.423010, 39.826580, -1, NODE_WAYPOINT,
         alt_m=272.0),
]
NODES.extend(ZAMZAM_NODES)

# ═════════════════════════════════════════════════════════════════════
# البوابات الرئيسية (5 أبواب + أبواب فرعية)
# ═════════════════════════════════════════════════════════════════════

GATE_NODES = [
    # البوابات الخمس الرئيسية
    Node("GATE_01_ABDULAZIZ", "باب الملك عبدالعزيز", "King Abdulaziz Gate", 
         21.420118, 39.823973, 0, NODE_GATE,
         ref_num=1, description="الباب 1 - الساحة الغربية - الزاوية اليمنية"),
    
    Node("GATE_79_FAHD", "باب الملك فهد", "King Fahd Gate",
         21.422928, 39.822591, 0, NODE_GATE, 
         ref_num=79, description="الباب 79 - الساحة الغربية - الباب الرئيسي للعمرة"),
    
    Node("GATE_62_UMRA", "باب العمرة", "Bab Al-Umra",
         21.421501, 39.824358, 0, NODE_GATE,
         ref_num=62, description="الباب 62 - الساحة الشمالية - مخصص للمعتمرين"),
    
    Node("GATE_45_FATH", "باب الفتح", "Bab Al-Fath",
         21.423200, 39.825017, 0, NODE_GATE,
         ref_num=45, description="الباب 45 - الساحة الشمالية"),
    
    Node("GATE_11_SAFA", "باب الصفا", "Bab Al-Safa",
         21.423800, 39.826200, 0, NODE_GATE,
         ref_num=11, description="الباب 11 - جهة المسعى - دخول الصفا"),
    
    # أبواب أخرى مهمة
    Node("GATE_SALAM", "باب السلام", "Bab Al-Salam",
         21.423199, 39.825017, 0, NODE_GATE,
         description="الساحة الشرقية - باب السلام"),
    
    Node("GATE_ALI", "باب علي", "Bab Ali",
         21.424242, 39.826547, 0, NODE_GATE,
         description="الساحة الشمالية الشرقية"),
    
    Node("GATE_AJYAD", "باب أجياد", "Bab Ajyad",
         21.420235, 39.826580, 0, NODE_GATE,
         description="الساحة الجنوبية الشرقية - جسر أجياد"),
    
    Node("GATE_IBRAHIM", "باب إبراهيم", "Bab Ibrahim",
         21.424369, 39.824074, 0, NODE_GATE,
         description="الزاوية الشمالية الغربية"),
    
    Node("GATE_WADAA", "باب الوداع", "Bab Al-Wadaa",
         21.420566, 39.825770, 0, NODE_GATE,
         description="الساحة الجنوبية الغربية - للخروج"),
    
    Node("GATE_MARWA", "باب المروة", "Bab Al-Marwa",
         21.426300, 39.826400, 0, NODE_GATE,
         description="الساحة الشمالية - دخول المروة"),
    
    Node("GATE_QUDS", "باب القدس", "Bab Al-Quds",
         21.423800, 39.824500, 0, NODE_GATE,
         ref_num=35, description="الباب 35 - الساحة الشمالية"),
    
    Node("GATE_MADINA", "باب المدينة", "Bab Al-Madina",
         21.424500, 39.825500, 0, NODE_GATE,
         ref_num=56, description="الباب 56 - الساحة الشمالية"),
    
    # باب الملك عبدالله (جديد - التوسعة)
    Node("GATE_ABDULLAH", "باب الملك عبدالله", "King Abdullah Gate",
         21.422500, 39.825800, 0, NODE_GATE,
         description="أعلى باب في العالم - التوسعة السعودية الثالثة"),
]
NODES.extend(GATE_NODES)

# ═════════════════════════════════════════════════════════════════════
# دورات المياه (التوزيع الحقيقي في الحرم)
# ═════════════════════════════════════════════════════════════════════

WC_NODES = [
    # دورات مياه رجال - الطابق الأرضي
    Node("WC_M_GW", "دورة مياه رجال - غرب", "WC Men Ground W", 21.422200, 39.825400, 0, NODE_WC, gender="male"),
    Node("WC_M_GE", "دورة مياه رجال - غرب 2", "WC Men Ground W2", 21.422000, 39.825600, 0, NODE_WC, gender="male"),
    Node("WC_M_GS", "دورة مياه رجال - جنوب غرب", "WC Men Ground SW", 21.419800, 39.825800, 0, NODE_WC, gender="male"),
    Node("WC_M_GN", "دورة مياه رجال - غرب شمال", "WC Men Ground NW", 21.420500, 39.825000, 0, NODE_WC, gender="male"),
    
    # دورات مياه رجال - الساحات
    Node("WC_M_S", "دورة مياه رجال - جنوب", "WC Men South", 21.420000, 39.826500, 0, NODE_WC, gender="male"),
    Node("WC_M_N", "دورة مياه رجال - شمال", "WC Men North", 21.424000, 39.826800, 0, NODE_WC, gender="male"),
    Node("WC_M_E", "دورة مياه رجال - شرق", "WC Men East", 21.423000, 39.828000, 0, NODE_WC, gender="male"),
    
    # دورات مياه نساء
    Node("WC_F_GW", "دورة مياه نساء - غرب", "WC Women Ground W", 21.422300, 39.825300, 0, NODE_WC, gender="female"),
    Node("WC_F_GS", "دورة مياه نساء - جنوب غرب", "WC Women Ground SW", 21.419900, 39.825700, 0, NODE_WC, gender="female"),
    Node("WC_F_S", "دورة مياه نساء - جنوب", "WC Women South", 21.420100, 39.826400, 0, NODE_WC, gender="female"),
    Node("WC_F_N", "دورة مياه نساء - شمال", "WC Women North", 21.424100, 39.826700, 0, NODE_WC, gender="female"),
    Node("WC_F_E", "دورة مياه نساء - شرق", "WC Women East", 21.423100, 39.827900, 0, NODE_WC, gender="female"),
    
    # دورات مياه الطوابق العلوية
    Node("WC_M_F1", "دورة مياه رجال - أول", "WC Men F1", 21.422500, 39.825500, 1, NODE_WC, gender="male", alt_m=282.0),
    Node("WC_F_F1", "دورة مياه نساء - أول", "WC Women F1", 21.422600, 39.825400, 1, NODE_WC, gender="female", alt_m=282.0),
    Node("WC_M_F2", "دورة مياه رجال - ثاني", "WC Men F2", 21.422500, 39.825500, 2, NODE_WC, gender="male", alt_m=287.0),
    Node("WC_F_F2", "دورة مياه نساء - ثاني", "WC Women F2", 21.422600, 39.825400, 2, NODE_WC, gender="female", alt_m=287.0),
]
NODES.extend(WC_NODES)

# ═════════════════════════════════════════════════════════════════════
# نقاط التقاطع والساحات الرئيسية (ممرات المشاة)
# ═════════════════════════════════════════════════════════════════════

PLAZA_NODES = [
    # الساحات الرئيسية
    Node("PLAZA_WEST", "الساحة الغربية", "West Plaza", 21.421500, 39.824000, 0, NODE_WAYPOINT,
         description="الساحة الغربية - أبواب 1 و 79"),
    Node("PLAZA_NORTH", "الساحة الشمالية", "North Plaza", 21.423800, 39.825500, 0, NODE_WAYPOINT,
         description="الساحة الشمالية - أبواب 45، 62"),
    Node("PLAZA_EAST", "الساحة الشرقية", "East Plaza", 21.423500, 39.827500, 0, NODE_WAYPOINT,
         description="الساحة الشرقية - باب السلام"),
    Node("PLAZA_SOUTH", "الساحة الجنوبية", "South Plaza", 21.420500, 39.826500, 0, NODE_WAYPOINT,
         description="الساحة الجنوبية - باب أجياد"),
    
    # ممرات الدخول من البوابات
    Node("ENTR_AZIZ", "مدخل باب عبدالعزيز", "Aziz Gate Entrance", 21.420500, 39.824200, 0, NODE_WAYPOINT),
    Node("ENTR_FAHD", "مدخل باب فهد", "Fahd Gate Entrance", 21.423000, 39.823000, 0, NODE_WAYPOINT),
    Node("ENTR_UMRA", "مدخل باب العمرة", "Umra Gate Entrance", 21.421800, 39.824800, 0, NODE_WAYPOINT),
    
    # ممرات داخلية رئيسية
    Node("PASSAGE_W", "الممر الغربي", "West Passage", 21.422000, 39.825000, 0, NODE_WAYPOINT,
         description="الم الرئيسي من الغرب إلى المطاف"),
    Node("PASSAGE_N", "الممر الشمالي", "North Passage", 21.423000, 39.826000, 0, NODE_WAYPOINT,
         description="الممر الرئيسي من الشمال إلى المطاف"),
    Node("PASSAGE_E", "الممر الشرقي", "East Passage", 21.423000, 39.827000, 0, NODE_WAYPOINT,
         description="الممر الرئيسي من الشرق إلى المطاف"),
]
NODES.extend(PLAZA_NODES)

print(f"✓ تم تحميل {len(NODES)} عقدة في قاعدة البيانات")
# ═════════════════════════════════════════════════════════════════════
ZAMZAM_NODES = [
    Node("ZAMZAM_WELL", "بئر زمزم", "Zamzam Well", 21.422915, 39.826475, -1, NODE_POI,
         alt_m=272.0, description="البئر الأصلي في الطابق السفلي"),
    Node("ZAMZAM_DISP", "موزع ماء زمزم", "Zamzam Dispenser", 21.422925, 39.826519, 0, NODE_FACILITY,
         description="موزع ماء زمزم في الطابق الأرضي"),
    Node("ZAMZAM_CORR", "ممر زمزم", "Zamzam Corridor", 21.423010, 39.826580, -1, NODE_WAYPOINT,
         alt_m=272.0),
]
NODES.extend(ZAMZAM_NODES)

# ═════════════════════════════════════════════════════════════════════
# البوابات الرئيسية (5 أبواب + أبواب فرعية)
# ═════════════════════════════════════════════════════════════════════

GATE_NODES = [
    # البوابات الخمس الرئيسية
    Node("GATE_01_ABDULAZIZ", "باب الملك عبدالعزيز", "King Abdulaziz Gate", 
         21.420118, 39.823973, 0, NODE_GATE,
         ref_num=1, description="الباب 1 - الساحة الغربية - الزاوية اليمنية"),
    
    Node("GATE_79_FAHD", "باب الملك فهد", "King Fahd Gate",
         21.422928, 39.822591, 0, NODE_GATE, 
         ref_num=79, description="الباب 79 - الساحة الغربية - الباب الرئيسي للعمرة"),
    
    Node("GATE_62_UMRA", "باب العمرة", "Bab Al-Umra",
         21.421501, 39.824358, 0, NODE_GATE,
         ref_num=62, description="الباب 62 - الساحة الشمالية - مخصص للمعتمرين"),
    
    Node("GATE_45_FATH", "باب الفتح", "Bab Al-Fath",
         21.423200, 39.825017, 0, NODE_GATE,
         ref_num=45, description="الباب 45 - الساحة الشمالية"),
    
    Node("GATE_11_SAFA", "باب الصفا", "Bab Al-Safa",
         21.423800, 39.826200, 0, NODE_GATE,
         ref_num=11, description="الباب 11 - جهة المسعى - دخول الصفا"),
    
    # أبواب أخرى مهمة
    Node("GATE_SALAM", "باب السلام", "Bab Al-Salam",
         21.423199, 39.825017, 0, NODE_GATE,
         description="الساحة الشرقية - باب السلام"),
    
    Node("GATE_ALI", "باب علي", "Bab Ali",
         21.424242, 39.826547, 0, NODE_GATE,
         description="الساحة الشمالية الشرقية"),
    
    Node("GATE_AJYAD", "باب أجياد", "Bab Ajyad",
         21.420235, 39.826580, 0, NODE_GATE,
         description="الساحة الجنوبية الشرقية - جسر أجياد"),
    
    Node("GATE_IBRAHIM", "باب إبراهيم", "Bab Ibrahim",
         21.424369, 39.824074, 0, NODE_GATE,
         description="الزاوية الشمالية الغربية"),
    
    Node("GATE_WADAA", "باب الوداع", "Bab Al-Wadaa",
         21.420566, 39.825770, 0, NODE_GATE,
         description="الساحة الجنوبية الغربية - للخروج"),
    
    Node("GATE_MARWA", "باب المروة", "Bab Al-Marwa",
         21.426300, 39.826400, 0, NODE_GATE,
         description="الساحة الشمالية - دخول المروة"),
    
    Node("GATE_QUDS", "باب القدس", "Bab Al-Quds",
         21.423800, 39.824500, 0, NODE_GATE,
         ref_num=35, description="الباب 35 - الساحة الشمالية"),
    
    Node("GATE_MADINA", "باب المدينة", "Bab Al-Madina",
         21.424500, 39.825500, 0, NODE_GATE,
         ref_num=56, description="الباب 56 - الساحة الشمالية"),
    
    # باب الملك عبدالله (جديد - التوسعة)
    Node("GATE_ABDULLAH", "باب الملك عبدالله", "King Abdullah Gate",
         21.422500, 39.825800, 0, NODE_GATE,
         description="أعلى باب في العالم - التوسعة السعودية الثالثة"),
]
NODES.extend(GATE_NODES)

print(f"✓ تم تحميل {len(NODES)} عقدة في قاعدة البيانات")
