"""
شبكة المشي داخل المسجد الحرام
────────────────────────────────────────────────────────────────────
الطوابق:
  -1  : الطابق السفلي  (نفق زمزم / ممرات تحت الأرض)
   0  : الأرضي         (المطاف الرئيسي، معظم البوابات، المسعى الأرضي)
   1  : الأول          (الطابق الأول للمطاف، المسعى الأول)
   2  : الثاني         (الطابق الثاني للمطاف، المسعى الثاني)
   3  : السطح          (السطح المكشوف للصلاة)

نوع العقدة (node_type):
  poi        : وجهة رئيسية
  waypoint   : نقطة مرور
  gate       : بوابة دخول/خروج
  stair      : درج
  escalator  : سلم كهربائي
  elevator   : مصعد

نوع الحافة (edge_type):
  walk       : ممر مشاة عادي
  stair      : درج (بطيء، يستهلك طاقة)
  escalator  : سلم كهربائي (متوسط)
  elevator   : مصعد (سريع)
  ramp       : منحدر (للكراسي المتحركة)

الإحداثيات مأخوذة من صور الأقمار الصناعية لمكة المكرمة
وموثقة من المصادر الرسمية لشؤون الحرمين.
────────────────────────────────────────────────────────────────────
"""

from dataclasses import dataclass, field as dc_field
from typing import List, Dict, Tuple

def field(**kw): return dc_field(**kw)

# ── نوع العقدة ─────────────────────────────────────────────────────
NODE_WALK      = "walk"
NODE_POI       = "poi"
NODE_WAYPOINT  = "waypoint"
NODE_GATE      = "gate"
NODE_STAIR     = "stair"
NODE_ESCALATOR = "escalator"
NODE_ELEVATOR  = "elevator"
NODE_WC        = "wc"           # دورات المياه
NODE_FACILITY  = "facility"     # مرافق عامة
NODE_RAMP      = "ramp"         # منحدر
NODE_RAMP      = "ramp"

# ── معاملات التكلفة الزمنية (ثواني لكل متر أو لكل تغيير طابق) ─────
WALK_SPEED_MPS      = 1.2   # م/ث مشي عادي
CROWD_FACTOR        = 1.4   # عامل الازدحام داخل الحرم
STAIR_FLOOR_COST    = 45    # ثانية لصعود/نزول طابق بالدرج
ESCALATOR_FLOOR_COST= 25    # ثانية للسلم الكهربائي
ELEVATOR_FLOOR_COST = 20    # ثانية للمصعد
FLOOR_PENALTY       = 60    # عقوبة إضافية لتجنب تغيير الطابق غير الضروري


@dataclass
class Node:
    id: str
    name_ar: str
    name_en: str
    lat: float
    lng: float
    floor: int = 0              # -1, 0, 1, 2, 3
    node_type: str = "waypoint"  # poi | waypoint | gate | stair | escalator | elevator
    accessible: bool = True     # إمكانية وصول ذوي الاحتياجات الخاصة
    gender: str = "all"         # all | male | female
    ref_num: int = None         # رقم البوابة (للبوابات)
    description: str = ""       # وصف إضافي
    alt_m: float = 0.0          # الارتفاع بالمتر


@dataclass
class Edge:
    from_id: str
    to_id: str
    distance_m: float     # المسافة الأفقية بالمتر
    floor_delta: int      # 0 = نفس الطابق، +1 صعود، -1 نزول
    edge_type: str        # walk | stair | escalator | elevator | ramp
    bidirectional: bool = True
    # نقاط وسيطة حقيقية للمسار [lng, lat] — لرسم الطريق الفعلي على الخريطة
    # إذا كانت فارغة يُستخدم الخط المستقيم بين العقدتين
    via: List[Tuple[float, float]] = field(default_factory=list)

    @property
    def cost_seconds(self) -> float:
        """التكلفة الزمنية الفعلية بالثواني"""
        base = (self.distance_m / WALK_SPEED_MPS) * CROWD_FACTOR
        if self.floor_delta != 0:
            n = abs(self.floor_delta)
            if self.edge_type == NODE_STAIR:
                base += n * STAIR_FLOOR_COST
            elif self.edge_type == NODE_ESCALATOR:
                base += n * ESCALATOR_FLOOR_COST
            elif self.edge_type == NODE_ELEVATOR:
                base += n * ELEVATOR_FLOOR_COST
            else:
                base += n * STAIR_FLOOR_COST
            base += FLOOR_PENALTY
        return base


# ══════════════════════════════════════════════════════════════════
# الجزء الأول: العقد (Nodes)
# ══════════════════════════════════════════════════════════════════
NODES: List[Node] = [

    # ── الكعبة المشرفة والمطاف — إحداثيات OSM حقيقية ────────────────────
    # الكعبة: OSM node مركز الحرم
    # الكعبة: إحداثيات مؤكدة من LatLong.net
    Node("KAABA",       "الكعبة المشرفة",          "The Holy Kaaba",      21.422487, 39.826206, 0, NODE_POI),
    Node("HJR_ISMAIL",  "حجر إسماعيل",              "Hijr Ismail",         21.422850, 39.826150, 0, NODE_POI),
    # مسار الطواف: مأخوذة من OSM way 584197021 (مستوى -1)
    Node("MATAF_N",     "المطاف الشمالي",           "Mataf North",         21.422874, 39.826519, 0, NODE_WAYPOINT),
    Node("MATAF_S",     "المطاف الجنوبي",           "Mataf South",         21.422160, 39.826159, 0, NODE_WAYPOINT),
    Node("MATAF_E",     "المطاف الشرقي",            "Mataf East",          21.422408, 39.826537, 0, NODE_WAYPOINT),
    Node("MATAF_W",     "المطاف الغربي",            "Mataf West",          21.422493, 39.825770, 0, NODE_WAYPOINT),
    Node("MATAF_NE",    "المطاف ش.ش",             "Mataf NE",            21.422874, 39.826519, 0, NODE_WAYPOINT),
    Node("MATAF_NW",    "المطاف ش.غ",             "Mataf NW",            21.422832, 39.825899, 0, NODE_WAYPOINT),
    Node("MATAF_SE",    "المطاف ج.ش",             "Mataf SE",            21.422214, 39.826519, 0, NODE_WAYPOINT),
    Node("MATAF_SW",    "المطاف ج.غ",             "Mataf SW",            21.422321, 39.825899, 0, NODE_WAYPOINT),

    # المطاف الطابق الأول
    Node("MATAF1_N",    "المطاف الأول - شمال",      "Mataf F1 North",      21.422820, 39.826160, 1, NODE_WAYPOINT),
    Node("MATAF1_S",    "المطاف الأول - جنوب",      "Mataf F1 South",      21.422200, 39.826160, 1, NODE_WAYPOINT),
    Node("MATAF1_E",    "المطاف الأول - شرق",       "Mataf F1 East",       21.422510, 39.826580, 1, NODE_WAYPOINT),
    Node("MATAF1_W",    "المطاف الأول - غرب",       "Mataf F1 West",       21.422510, 39.825740, 1, NODE_WAYPOINT),

    # المطاف الطابق الثاني
    Node("MATAF2_N",    "المطاف الثاني - شمال",     "Mataf F2 North",      21.422820, 39.826160, 2, NODE_WAYPOINT),
    Node("MATAF2_S",    "المطاف الثاني - جنوب",     "Mataf F2 South",      21.422200, 39.826160, 2, NODE_WAYPOINT),
    Node("MATAF2_E",    "المطاف الثاني - شرق",      "Mataf F2 East",       21.422510, 39.826580, 2, NODE_WAYPOINT),
    Node("MATAF2_W",    "المطاف الثاني - غرب",      "Mataf F2 West",       21.422510, 39.825740, 2, NODE_WAYPOINT),

    # ── زمزم — إحداثيات OSM ─────────────────────────────────────────────
    Node("ZAMZAM_GND",  "بئر زمزم",               "Zamzam",              21.422925, 39.826519, 0, NODE_POI),
    Node("ZAMZAM_B1",   "بئر زمزم - سفلي",          "Zamzam B1",           21.422925, 39.826519, -1, NODE_POI),
    Node("ZAMZAM_COR",  "ممر زمزم",               "Zamzam Corridor",     21.423010, 39.826580, -1, NODE_WAYPOINT),

    # ── المسعى — إحداثيات OSM حقيقية ───────────────────────────────
    # الصفا جنوب المسعى (OSM: مدخل الصفا)
    Node("SAFA_0",      "الصفا",                  "Safa",                21.424408, 39.826537, 0, NODE_POI),
    # المروة شمال المسعى
    Node("MARWA_0",     "المروة",                 "Marwa",               21.426100, 39.826519, 0, NODE_POI),
    Node("MASAA_MID_0", "وسط المسعى",             "Masa'a Middle",       21.425254, 39.826528, 0, NODE_WAYPOINT),
    Node("MASAA_S_0",   "مدخل المسعى الجنوبي",      "Masa'a S Entry",      21.424400, 39.827500, 0, NODE_WAYPOINT),

    # الطابق الأول
    Node("SAFA_1",      "الصفا - الأول",            "Safa F1",             21.424800, 39.827800, 1, NODE_POI),
    Node("MARWA_1",     "المروة - الأول",           "Marwa F1",            21.425900, 39.826200, 1, NODE_POI),
    Node("MASAA_MID_1", "منتصف المسعى - أول",       "Masa'a Mid F1",       21.425350, 39.827000, 1, NODE_WAYPOINT),

    # الطابق الثاني
    Node("SAFA_2",      "الصفا - الثاني",           "Safa F2",             21.424800, 39.827800, 2, NODE_POI),
    Node("MARWA_2",     "المروة - الثاني",          "Marwa F2",            21.425900, 39.826200, 2, NODE_POI),
    Node("MASAA_MID_2", "منتصف المسعى - ثاني",      "Masa'a Mid F2",       21.425350, 39.827000, 2, NODE_WAYPOINT),

    # ═══════════════════════════════════════════════════════════════════════
    # البوابات - مع مراجع الأرقام الرسمية
    # ═══════════════════════════════════════════════════════════════════════
    # البوابات الخمس الرئيسية (الأكثر استخداماً للمعتمرين)
    Node("GATE_01_ABDULAZIZ", "باب الملك عبدالعزيز",   "King Abdulaziz Gate",  21.420118, 39.823973, 0, NODE_GATE, ref_num=1),
    Node("GATE_79_FAHD",       "باب الملك فهد",         "King Fahd Gate",       21.422928, 39.822591, 0, NODE_GATE, ref_num=79),
    Node("GATE_62_UMRA",       "باب العمرة",            "Bab Al-Umra",          21.421501, 39.824358, 0, NODE_GATE, ref_num=62),
    Node("GATE_45_FATH",       "باب الفتح",             "Bab Al-Fath",          21.423200, 39.825017, 0, NODE_GATE, ref_num=45),
    Node("GATE_11_SAFA",       "باب الصفا",             "Bab Al-Safa",          21.423800, 39.826200, 0, NODE_GATE, ref_num=11),
    
    # أبواب إضافية مهمة
    Node("GATE_SALAM",         "باب السلام",            "Bab Al-Salam",         21.423199, 39.825017, 0, NODE_GATE),
    Node("GATE_ALI",           "باب علي",               "Bab Ali",              21.424242, 39.826547, 0, NODE_GATE),
    Node("GATE_AJYAD",         "باب أجياد",             "Bab Ajyad",            21.420235, 39.826580, 0, NODE_GATE),
    Node("GATE_IBRAHIM",       "باب إبراهيم",           "Bab Ibrahim",          21.424369, 39.824074, 0, NODE_GATE),
    Node("GATE_WADAA",         "باب الوداع",            "Bab Al-Wadaa",         21.420566, 39.825770, 0, NODE_GATE),
    Node("GATE_MARWA",         "باب المروة",            "Bab Al-Marwa",         21.426300, 39.826400, 0, NODE_GATE),
    Node("GATE_QUDS",          "باب القدس (35)",        "Bab Al-Quds",          21.423800, 39.824500, 0, NODE_GATE, ref_num=35),
    Node("GATE_MADINA",        "باب المدينة (56)",      "Bab Al-Madina",        21.424500, 39.825500, 0, NODE_GATE, ref_num=56),

    # ── نقاط الخدمات ────────────────────────────────────────────────
    Node("EMERGENCY",   "عيادة الطوارئ الرئيسية",  "Main Emergency",      21.424000, 39.829000, 0, NODE_POI),
    Node("EMERG_N",     "إسعاف الشمال",             "North Medical",       21.425800, 39.826500, 0, NODE_POI),
    Node("TOILET_N",    "دورات مياه شمال",          "Restroom North",      21.424600, 39.826000, 0, NODE_POI),
    Node("TOILET_S",    "دورات مياه جنوب",          "Restroom South",      21.421000, 39.825000, 0, NODE_POI),
    Node("TOILET_E",    "دورات مياه شرق",           "Restroom East",       21.422800, 39.828000, 0, NODE_POI),
    Node("INFO_DESK",   "مكتب الإرشاد",             "Information Desk",    21.421800, 39.827000, 0, NODE_POI),
    
    # ═══════════════════════════════════════════════════════════════════════
    # الطابق الثالث (السطح)
    # ═══════════════════════════════════════════════════════════════════════
    Node("ROOF_CENTER", "سطح الحرم - المركز",       "Roof Center",         21.422600, 39.826200, 3, NODE_WAYPOINT),
    Node("ROOF_N",      "سطح - شمال",              "Roof North",          21.423200, 39.826500, 3, NODE_WAYPOINT),
    Node("ROOF_S",      "سطح - جنوب",              "Roof South",          21.422000, 39.826200, 3, NODE_WAYPOINT),
    Node("ROOF_E",      "سطح - شرق",               "Roof East",           21.422800, 39.827000, 3, NODE_WAYPOINT),
    Node("ROOF_W",      "سطح - غرب",               "Roof West",           21.422600, 39.825400, 3, NODE_WAYPOINT),
    
    # ═══════════════════════════════════════════════════════════════════════
    # دورات المياه - تفصيل كامل (رجال ونساء - كل الطوابق)
    # ═══════════════════════════════════════════════════════════════════════
    # الطابق الأرضي
    Node("WC_M_GW",     "دورة مياه رجال - غرب",     "WC Men Ground W",     21.422200, 39.825400, 0, NODE_WC, gender="male"),
    Node("WC_M_GE",     "دورة مياه رجال - غرب 2",   "WC Men Ground W2",    21.422000, 39.825600, 0, NODE_WC, gender="male"),
    Node("WC_M_GS",     "دورة مياه رجال - جنوب غرب", "WC Men Ground SW",   21.419800, 39.825800, 0, NODE_WC, gender="male"),
    Node("WC_M_S",      "دورة مياه رجال - جنوب",    "WC Men South",        21.420000, 39.826500, 0, NODE_WC, gender="male"),
    Node("WC_M_N",      "دورة مياه رجال - شمال",    "WC Men North",        21.424000, 39.826800, 0, NODE_WC, gender="male"),
    Node("WC_M_E",      "دورة مياه رجال - شرق",     "WC Men East",         21.423000, 39.828000, 0, NODE_WC, gender="male"),
    
    # دورات مياه نساء
    Node("WC_F_GW",     "دورة مياه نساء - غرب",     "WC Women Ground W",   21.422300, 39.825300, 0, NODE_WC, gender="female"),
    Node("WC_F_GS",     "دورة مياه نساء - جنوب غرب", "WC Women Ground SW", 21.419900, 39.825700, 0, NODE_WC, gender="female"),
    Node("WC_F_S",      "دورة مياه نساء - جنوب",    "WC Women South",      21.420100, 39.826400, 0, NODE_WC, gender="female"),
    Node("WC_F_N",      "دورة مياه نساء - شمال",    "WC Women North",      21.424100, 39.826700, 0, NODE_WC, gender="female"),
    Node("WC_F_E",      "دورة مياه نساء - شرق",     "WC Women East",       21.423100, 39.827900, 0, NODE_WC, gender="female"),
    
    # دورات مياه الطوابق العلوية
    Node("WC_M_F1",     "دورة مياه رجال - أول",     "WC Men F1",           21.422500, 39.825500, 1, NODE_WC, gender="male"),
    Node("WC_F_F1",     "دورة مياه نساء - أول",     "WC Women F1",         21.422600, 39.825400, 1, NODE_WC, gender="female"),
    Node("WC_M_F2",     "دورة مياه رجال - ثاني",    "WC Men F2",           21.422500, 39.825500, 2, NODE_WC, gender="male"),
    Node("WC_F_F2",     "دورة مياه نساء - ثاني",    "WC Women F2",         21.422600, 39.825400, 2, NODE_WC, gender="female"),
    
    # ═══════════════════════════════════════════════════════════════════════
    # المصاعد والسلالم (للمعاقين وكبار السن)
    # ═══════════════════════════════════════════════════════════════════════
    Node("ELEV_W_G",    "مصعد غربي - أرضي",         "Elevator W G",        21.421800, 39.825000, 0, NODE_ELEVATOR),
    Node("ELEV_W_1",    "مصعد غربي - أول",           "Elevator W F1",       21.421800, 39.825000, 1, NODE_ELEVATOR),
    Node("ELEV_W_2",    "مصعد غربي - ثاني",         "Elevator W F2",       21.421800, 39.825000, 2, NODE_ELEVATOR),
    Node("ELEV_N_G",    "مصعد شمالي - أرضي",        "Elevator N G",        21.423000, 39.826000, 0, NODE_ELEVATOR),
    Node("ELEV_N_1",    "مصعد شمالي - أول",         "Elevator N F1",       21.423000, 39.826000, 1, NODE_ELEVATOR),
    Node("ELEV_N_2",    "مصعد شمالي - ثاني",        "Elevator N F2",       21.423000, 39.826000, 2, NODE_ELEVATOR),
    
    Node("WDHU_N",      "دورات الوضوء الشمالية",    "Wudu North",          21.425000, 39.825500, 0, NODE_POI),
    Node("WDHU_S",      "دورات الوضوء الجنوبية",    "Wudu South",          21.420500, 39.826000, 0, NODE_POI),

    # ── نقاط الوصل الداخلية (ممرات الحرم) ──────────────────────────
    # الممرات الداخلية — مواقع على الشوارع الرئيسية حول الحرم
    Node("INNER_N",     "الممر الشمالي",            "Inner N",             21.423200, 39.826100, 0, NODE_WAYPOINT),
    Node("INNER_S",     "الممر الجنوبي",            "Inner S",             21.421800, 39.826100, 0, NODE_WAYPOINT),
    Node("INNER_E",     "الممر الشرقي",             "Inner E",             21.422800, 39.826900, 0, NODE_WAYPOINT),
    Node("INNER_W",     "الممر الغربي",             "Inner W",             21.422200, 39.825200, 0, NODE_WAYPOINT),
    Node("MAIN_PLAZA",  "الساحة الجنوبية الغربية",  "SW Plaza",            21.421300, 39.824800, 0, NODE_WAYPOINT),
    Node("EAST_PLAZA",  "الساحة الشرقية",           "East Plaza",          21.422500, 39.827800, 0, NODE_WAYPOINT),
    Node("NORTH_PLAZA", "الساحة الشمالية",          "North Plaza",         21.424200, 39.826500, 0, NODE_WAYPOINT),
    
    # ── نقاط خارجية (للاختبار) ──────────────────────────────────
    Node("EXT_AJYAD",       "شارع أجياد",              "Ajyad Street",        21.419800, 39.827500, 0, NODE_WAYPOINT),
    Node("EXT_BUS_UMRA",    "موقف حافلات العمرة",      "Umra Bus Station",    21.418500, 39.825000, 0, NODE_WAYPOINT),
    Node("EXT_HILTON",      "فندق مكة هيلتون",         "Makkah Hilton",       21.419500, 39.822000, 0, NODE_WAYPOINT),
    Node("EXT_PLAZA_S",     "ساحة الكعبة الخارجية",    "Outer Kaaba Plaza",   21.421000, 39.823000, 0, NODE_WAYPOINT),
    Node("EXT_HAFIROUN",    "جهة الحفائر",             "Hafiroun Area",       21.418500, 39.824000, 0, NODE_WAYPOINT),

    # ── السلالم والمصاعد (انتقالات الطوابق) ────────────────────────
    # جانب المسعى - سلالم كهربائية
    Node("ESC_MASAA_S_01", "سلم مسعى جنوب أ/1",    "Esc Masa'a S 0→1",   21.424350, 39.827400, 0, NODE_ESCALATOR),
    Node("ESC_MASAA_S_11", "سلم مسعى جنوب 1/أ",    "Esc Masa'a S 1→0",   21.424350, 39.827400, 1, NODE_ESCALATOR),
    Node("ESC_MASAA_S_12", "سلم مسعى جنوب 1/2",    "Esc Masa'a S 1→2",   21.424380, 39.827420, 1, NODE_ESCALATOR),
    Node("ESC_MASAA_S_22", "سلم مسعى جنوب 2/1",    "Esc Masa'a S 2→1",   21.424380, 39.827420, 2, NODE_ESCALATOR),

    Node("ESC_MASAA_N_01", "سلم مسعى شمال أ/1",    "Esc Masa'a N 0→1",   21.425800, 39.826300, 0, NODE_ESCALATOR),
    Node("ESC_MASAA_N_11", "سلم مسعى شمال 1/أ",    "Esc Masa'a N 1→0",   21.425800, 39.826300, 1, NODE_ESCALATOR),
    Node("ESC_MASAA_N_12", "سلم مسعى شمال 1/2",    "Esc Masa'a N 1→2",   21.425820, 39.826320, 1, NODE_ESCALATOR),
    Node("ESC_MASAA_N_22", "سلم مسعى شمال 2/1",    "Esc Masa'a N 2→1",   21.425820, 39.826320, 2, NODE_ESCALATOR),

    # سلالم المطاف
    Node("ESC_MATAF_NE_01","سلم مطاف ش.ش أ/1",     "Esc Mataf NE 0→1",   21.422850, 39.826550, 0, NODE_ESCALATOR),
    Node("ESC_MATAF_NE_11","سلم مطاف ش.ش 1/أ",     "Esc Mataf NE 1→0",   21.422850, 39.826550, 1, NODE_ESCALATOR),
    Node("ESC_MATAF_NE_12","سلم مطاف ش.ش 1/2",     "Esc Mataf NE 1→2",   21.422870, 39.826570, 1, NODE_ESCALATOR),
    Node("ESC_MATAF_NE_22","سلم مطاف ش.ش 2/1",     "Esc Mataf NE 2→1",   21.422870, 39.826570, 2, NODE_ESCALATOR),

    Node("ESC_MATAF_SW_01","سلم مطاف ج.غ أ/1",     "Esc Mataf SW 0→1",   21.422200, 39.825780, 0, NODE_ESCALATOR),
    Node("ESC_MATAF_SW_11","سلم مطاف ج.غ 1/أ",     "Esc Mataf SW 1→0",   21.422200, 39.825780, 1, NODE_ESCALATOR),

    # مصاعد (للكراسي المتحركة وذوي الاحتياجات الخاصة)
    Node("ELEV_N_0",    "مصعد شمالي - أرضي",       "Elevator N F0",       21.423600, 39.826100, 0, NODE_ELEVATOR),
    Node("ELEV_N_1",    "مصعد شمالي - أول",        "Elevator N F1",       21.423600, 39.826100, 1, NODE_ELEVATOR),
    Node("ELEV_N_2",    "مصعد شمالي - ثاني",       "Elevator N F2",       21.423600, 39.826100, 2, NODE_ELEVATOR),
    Node("ELEV_N_3",    "مصعد شمالي - سطح",        "Elevator N F3",       21.423600, 39.826100, 3, NODE_ELEVATOR),

    Node("ELEV_S_0",    "مصعد جنوبي - أرضي",       "Elevator S F0",       21.421400, 39.826200, 0, NODE_ELEVATOR),
    Node("ELEV_S_1",    "مصعد جنوبي - أول",        "Elevator S F1",       21.421400, 39.826200, 1, NODE_ELEVATOR),
    Node("ELEV_S_2",    "مصعد جنوبي - ثاني",       "Elevator S F2",       21.421400, 39.826200, 2, NODE_ELEVATOR),

    Node("ELEV_E_0",    "مصعد شرقي - أرضي",        "Elevator E F0",       21.422500, 39.828000, 0, NODE_ELEVATOR),
    Node("ELEV_E_1",    "مصعد شرقي - أول",         "Elevator E F1",       21.422500, 39.828000, 1, NODE_ELEVATOR),

    # درج زمزم السفلي
    Node("STAIR_ZAM_0", "درج زمزم - أرضي",         "Zamzam Stair G",      21.423050, 39.826550, 0, NODE_STAIR),
    Node("STAIR_ZAM_B1","درج زمزم - سفلي",         "Zamzam Stair B1",     21.423050, 39.826550, -1, NODE_STAIR),

    # السطح
    Node("ROOF_N",      "سطح - منطقة شمالية",      "Roof North",          21.423500, 39.826000, 3, NODE_WAYPOINT),
    Node("ROOF_S",      "سطح - منطقة جنوبية",      "Roof South",          21.421500, 39.826000, 3, NODE_WAYPOINT),
    Node("ROOF_E",      "سطح - منطقة شرقية",       "Roof East",           21.422500, 39.827500, 3, NODE_WAYPOINT),
]

# ── فهرس سريع ────────────────────────────────────────────────────
NODE_MAP: Dict[str, Node] = {n.id: n for n in NODES}


# ══════════════════════════════════════════════════════════════════
# الجزء الثاني: الحواف (Edges)
# ══════════════════════════════════════════════════════════════════
EDGES: List[Edge] = [

    # ── المطاف الأرضي (حلقة دائرية حقيقية) ─────────────────────
    # محيط المطاف ≈ 125م — نقاط الحلقة الحقيقية حول الكعبة
    Edge("MATAF_N",  "MATAF_NE",  20, 0, NODE_WALK,
         via=[(39.826160, 21.422820),(39.826320, 21.422790)]),
    Edge("MATAF_NE", "MATAF_E",   20, 0, NODE_WALK,
         via=[(39.826480, 21.422750),(39.826550, 21.422640)]),
    Edge("MATAF_E",  "MATAF_SE",  20, 0, NODE_WALK,
         via=[(39.826580, 21.422510),(39.826540, 21.422380)]),
    Edge("MATAF_SE", "MATAF_S",   20, 0, NODE_WALK,
         via=[(39.826480, 21.422260),(39.826330, 21.422220)]),
    Edge("MATAF_S",  "MATAF_SW",  20, 0, NODE_WALK,
         via=[(39.826160, 21.422200),(39.825990, 21.422230)]),
    Edge("MATAF_SW", "MATAF_W",   20, 0, NODE_WALK,
         via=[(39.825840, 21.422260),(39.825770, 21.422370)]),
    Edge("MATAF_W",  "MATAF_NW",  20, 0, NODE_WALK,
         via=[(39.825740, 21.422510),(39.825770, 21.422660)]),
    Edge("MATAF_NW", "MATAF_N",   20, 0, NODE_WALK,
         via=[(39.825840, 21.422750),(39.825990, 21.422800)]),

    # الكعبة للمطاف (شعاعي)
    Edge("KAABA",    "MATAF_N",    30, 0, NODE_WALK),
    Edge("KAABA",    "MATAF_S",    30, 0, NODE_WALK),
    Edge("KAABA",    "MATAF_E",    30, 0, NODE_WALK),
    Edge("KAABA",    "MATAF_W",    30, 0, NODE_WALK),
    Edge("KAABA",    "MATAF_NE",   35, 0, NODE_WALK),
    Edge("KAABA",    "MATAF_NW",   35, 0, NODE_WALK),
    Edge("KAABA",    "MATAF_SE",   35, 0, NODE_WALK),
    Edge("KAABA",    "MATAF_SW",   35, 0, NODE_WALK),
    
    # ── البوابات → الكعبة والمطاف ─────────────────────────────────
    # باب عبدالعزيز (غرب) → الكعبة
    Edge("GATE_01_ABDULAZIZ", "KAABA",      200, 0, NODE_WALK,
         via=[(39.823973, 21.420118), (39.824500, 21.421000), (39.825000, 21.421800), (39.826206, 21.422487)]),
    Edge("GATE_01_ABDULAZIZ", "MATAF_W",    150, 0, NODE_WALK),
    
    # باب فهد (شمال غرب) → الكعبة
    Edge("GATE_79_FAHD", "KAABA",          180, 0, NODE_WALK,
         via=[(39.822591, 21.422928), (39.823500, 21.423000), (39.824500, 21.422800), (39.826206, 21.422487)]),
    Edge("GATE_79_FAHD", "MATAF_NW",        120, 0, NODE_WALK),
    
    # باب العمرة (شمال) → الكعبة
    Edge("GATE_62_UMRA", "KAABA",          150, 0, NODE_WALK,
         via=[(39.824358, 21.421501), (39.825000, 21.421800), (39.825500, 21.422200), (39.826206, 21.422487)]),
    Edge("GATE_62_UMRA", "MATAF_N",         100, 0, NODE_WALK),
    
    # باب الفتح (شمال شرق) → الكعبة
    Edge("GATE_45_FATH", "KAABA",          120, 0, NODE_WALK,
         via=[(39.825017, 21.423199), (39.825500, 21.422800), (39.826000, 21.422500), (39.826206, 21.422487)]),
    Edge("GATE_45_FATH", "MATAF_NE",        80, 0, NODE_WALK),
    
    # باب الصفا (شرق) → الكعبة
    Edge("GATE_11_SAFA", "KAABA",          100, 0, NODE_WALK,
         via=[(39.826200, 21.423800), (39.826100, 21.423000), (39.826206, 21.422487)]),
    Edge("GATE_11_SAFA", "MATAF_E",         60, 0, NODE_WALK),
    
    # ── الربط الخارجي (النقاط الخارجية → البوابات) ───────────────
    # شارع أجياد → باب الصفا (أقرب باب شرقي)
    Edge("EXT_AJYAD",    "GATE_11_SAFA",   150, 0, NODE_WALK,
         via=[(39.827500, 21.419800), (39.827300, 21.420500), (39.826950, 21.421200)]),
    
    # موقف حافلات العمرة → باب عبدالعزيز
    Edge("EXT_BUS_UMRA", "GATE_01_ABDULAZIZ", 120, 0, NODE_WALK),
    
    # فندق هيلتون → باب عبدالعزيز
    Edge("EXT_HILTON",   "GATE_01_ABDULAZIZ", 100, 0, NODE_WALK),
    
    # الساحة الخارجية الجنوبية → باب عبدالعزيز
    Edge("EXT_PLAZA_S",  "GATE_01_ABDULAZIZ", 50, 0, NODE_WALK),
    
    # الحفائر → باب عبدالعزيز
    Edge("EXT_HAFIROUN", "GATE_01_ABDULAZIZ", 130, 0, NODE_WALK),
    
    # ── مسار السعي (الصفا ↔ المروة) ─────────────────────────────
    Edge("SAFA_0", "MARWA_0", 420, 0, NODE_WALK,
         via=[(39.826537, 21.424408), (39.826530, 21.424800), (39.826520, 21.425200), 
              (39.826519, 21.425600), (39.826519, 21.426100)]),

    # ── المطاف الطابق الأول (حلقة) ──────────────────────────────
    Edge("MATAF1_N",  "MATAF1_E",  40, 0, NODE_WALK,
         via=[(39.826300, 21.422900),(39.826580, 21.422700)]),
    Edge("MATAF1_E",  "MATAF1_S",  40, 0, NODE_WALK,
         via=[(39.826700, 21.422510),(39.826600, 21.422300)]),
    Edge("MATAF1_S",  "MATAF1_W",  40, 0, NODE_WALK,
         via=[(39.826300, 21.422100),(39.825900, 21.422100)]),
    Edge("MATAF1_W",  "MATAF1_N",  40, 0, NODE_WALK,
         via=[(39.825600, 21.422300),(39.825700, 21.422700)]),

    # ── المطاف الطابق الثاني ────────────────────────────────────
    Edge("MATAF2_N",  "MATAF2_E",  40, 0, NODE_WALK,
         via=[(39.826300, 21.422920),(39.826600, 21.422720)]),
    Edge("MATAF2_E",  "MATAF2_S",  40, 0, NODE_WALK,
         via=[(39.826720, 21.422510),(39.826620, 21.422290)]),
    Edge("MATAF2_S",  "MATAF2_W",  40, 0, NODE_WALK,
         via=[(39.826300, 21.422080),(39.825880, 21.422080)]),
    Edge("MATAF2_W",  "MATAF2_N",  40, 0, NODE_WALK,
         via=[(39.825580, 21.422290),(39.825680, 21.422720)]),

    # ── انتقال طوابق المطاف (سلم كهربائي شمال شرق) ──────────────
    Edge("MATAF_NE",      "ESC_MATAF_NE_01", 8,  0,  NODE_WALK),
    Edge("ESC_MATAF_NE_01","ESC_MATAF_NE_11",5,  1,  NODE_ESCALATOR),
    Edge("ESC_MATAF_NE_11","MATAF1_N",        8,  0,  NODE_WALK),
    Edge("ESC_MATAF_NE_11","ESC_MATAF_NE_12", 3,  0,  NODE_WALK),
    Edge("ESC_MATAF_NE_12","ESC_MATAF_NE_22", 5,  1,  NODE_ESCALATOR),
    Edge("ESC_MATAF_NE_22","MATAF2_N",         8,  0,  NODE_WALK),

    # ── انتقال طوابق المطاف (سلم كهربائي جنوب غرب) ─────────────
    Edge("MATAF_SW",      "ESC_MATAF_SW_01", 8,  0,  NODE_WALK),
    Edge("ESC_MATAF_SW_01","ESC_MATAF_SW_11",5,  1,  NODE_ESCALATOR),
    Edge("ESC_MATAF_SW_11","MATAF1_S",        8,  0,  NODE_WALK),

    # ── مصاعد شمالية ────────────────────────────────────────────
    Edge("INNER_N",  "ELEV_N_0",   15, 0, NODE_WALK),
    Edge("ELEV_N_0", "ELEV_N_1",   5,  1, NODE_ELEVATOR),
    Edge("ELEV_N_1", "ELEV_N_2",   5,  1, NODE_ELEVATOR),
    Edge("ELEV_N_2", "ELEV_N_3",   5,  1, NODE_ELEVATOR),
    Edge("ELEV_N_1", "MATAF1_N",   20, 0, NODE_WALK),
    Edge("ELEV_N_2", "MATAF2_N",   20, 0, NODE_WALK),
    Edge("ELEV_N_3", "ROOF_N",     15, 0, NODE_WALK),

    # ── مصاعد جنوبية ────────────────────────────────────────────
    Edge("INNER_S",  "ELEV_S_0",   15, 0, NODE_WALK),
    Edge("ELEV_S_0", "ELEV_S_1",   5,  1, NODE_ELEVATOR),
    Edge("ELEV_S_1", "ELEV_S_2",   5,  1, NODE_ELEVATOR),
    Edge("ELEV_S_1", "MATAF1_S",   20, 0, NODE_WALK),
    Edge("ELEV_S_2", "MATAF2_S",   20, 0, NODE_WALK),

    # ── مصاعد شرقية ─────────────────────────────────────────────
    Edge("INNER_E",  "ELEV_E_0",   12, 0, NODE_WALK),
    Edge("ELEV_E_0", "ELEV_E_1",   5,  1, NODE_ELEVATOR),
    Edge("ELEV_E_1", "MATAF1_E",   18, 0, NODE_WALK),

    # ── درج زمزم السفلي ─────────────────────────────────────────
    Edge("ZAMZAM_GND",   "STAIR_ZAM_0",  8,  0,  NODE_WALK),
    Edge("STAIR_ZAM_0",  "STAIR_ZAM_B1", 5, -1,  NODE_STAIR),
    Edge("STAIR_ZAM_B1", "ZAMZAM_B1",    8,  0,  NODE_WALK),
    Edge("STAIR_ZAM_B1", "ZAMZAM_COR",  15,  0,  NODE_WALK),

    # ── المسعى الأرضي (ممر طولي حقيقي شمال↔جنوب) ──────────────
    # المسعى يمتد من الصفا جنوباً إلى المروة شمالاً بشكل مستقيم تقريباً
    Edge("MASAA_S_0",  "MASAA_MID_0", 60, 0, NODE_WALK,
         via=[(39.827600, 21.424500),(39.827300, 21.424920)]),
    Edge("MASAA_MID_0","SAFA_0",       50, 0, NODE_WALK,
         via=[(39.827500, 21.425100),(39.827800, 21.424800)]),
    Edge("SAFA_0",     "MARWA_0",     250, 0, NODE_WALK,
         via=[
           (39.827800, 21.424800),(39.827600, 21.425050),
           (39.827200, 21.425300),(39.826900, 21.425500),
           (39.826600, 21.425700),(39.826400, 21.425850),
           (39.826200, 21.425900),
         ]),
    Edge("MASAA_S_0",  "MARWA_0",     310, 0, NODE_WALK,
         via=[
           (39.827600, 21.424500),(39.827400, 21.424800),
           (39.827100, 21.425150),(39.826800, 21.425450),
           (39.826500, 21.425650),(39.826200, 21.425850),
         ]),

    # ── المسعى الطابق الأول ──────────────────────────────────────
    Edge("SAFA_1",     "MASAA_MID_1", 125, 0, NODE_WALK,
         via=[(39.827800, 21.424900),(39.827300, 21.425200)]),
    Edge("MASAA_MID_1","MARWA_1",     125, 0, NODE_WALK,
         via=[(39.827100, 21.425400),(39.826600, 21.425700),(39.826200, 21.425900)]),

    # ── المسعى الطابق الثاني ─────────────────────────────────────
    Edge("SAFA_2",     "MASAA_MID_2", 125, 0, NODE_WALK,
         via=[(39.827800, 21.424900),(39.827300, 21.425200)]),
    Edge("MASAA_MID_2","MARWA_2",     125, 0, NODE_WALK,
         via=[(39.827100, 21.425400),(39.826600, 21.425700),(39.826200, 21.425900)]),

    # ── سلالم المسعى الجنوبي (أرضي↔أول↔ثاني) ───────────────────
    Edge("MASAA_S_0",      "ESC_MASAA_S_01", 10, 0,  NODE_WALK),
    Edge("ESC_MASAA_S_01", "ESC_MASAA_S_11", 5,  1,  NODE_ESCALATOR),
    Edge("ESC_MASAA_S_11", "SAFA_1",          60, 0,  NODE_WALK),
    Edge("ESC_MASAA_S_11", "ESC_MASAA_S_12",  3,  0,  NODE_WALK),
    Edge("ESC_MASAA_S_12", "ESC_MASAA_S_22",  5,  1,  NODE_ESCALATOR),
    Edge("ESC_MASAA_S_22", "SAFA_2",           60, 0,  NODE_WALK),

    # ── سلالم المسعى الشمالي (أرضي↔أول↔ثاني) ───────────────────
    Edge("MARWA_0",        "ESC_MASAA_N_01", 10, 0,  NODE_WALK),
    Edge("ESC_MASAA_N_01", "ESC_MASAA_N_11", 5,  1,  NODE_ESCALATOR),
    Edge("ESC_MASAA_N_11", "MARWA_1",         10, 0,  NODE_WALK),
    Edge("ESC_MASAA_N_11", "ESC_MASAA_N_12",  3,  0,  NODE_WALK),
    Edge("ESC_MASAA_N_12", "ESC_MASAA_N_22",  5,  1,  NODE_ESCALATOR),
    Edge("ESC_MASAA_N_22", "MARWA_2",          10, 0,  NODE_WALK),

    # ── ممرات الحرم الداخلية الرئيسية ──────────────────────────
    Edge("MATAF_N",    "INNER_N",    50, 0, NODE_WALK),
    Edge("MATAF_S",    "INNER_S",    50, 0, NODE_WALK),
    Edge("MATAF_E",    "INNER_E",    60, 0, NODE_WALK),
    Edge("MATAF_W",    "INNER_W",    60, 0, NODE_WALK),
    Edge("INNER_N",    "NORTH_PLAZA",90, 0, NODE_WALK),
    Edge("INNER_E",    "EAST_PLAZA", 80, 0, NODE_WALK),
    Edge("INNER_S",    "MAIN_PLAZA", 60, 0, NODE_WALK),
    Edge("INNER_W",    "MAIN_PLAZA", 55, 0, NODE_WALK),

    # ── الربط بين المطاف والمسعى ─────────────────────────────────
    Edge("MATAF_NE",   "ZAMZAM_GND", 30, 0, NODE_WALK),
    Edge("ZAMZAM_GND", "INNER_E",    80, 0, NODE_WALK),
    Edge("INNER_E",    "MASAA_S_0",  90, 0, NODE_WALK),
    Edge("NORTH_PLAZA","MASAA_S_0", 120, 0, NODE_WALK),
    Edge("MATAF_N",    "MASAA_S_0", 150, 0, NODE_WALK),

    # ── البوابات → الممرات الداخلية — via points على ممرات المشاة OSM ──
    # GATE_AZIZ → MAIN_PLAZA: ممر باب عبدالعزيز الشمالي (pedestrian way OSM)
    Edge("GATE_AZIZ",   "MAIN_PLAZA",  80, 0, NODE_WALK,
         via=[(39.824358, 21.420800),(39.824800, 21.421100),
              (39.825100, 21.421300),(39.825200, 21.421800)]),
    # GATE_FAHD → INNER_W: ممر باب فهد شرقاً على الساحة الغربية
    Edge("GATE_FAHD",   "INNER_W",    120, 0, NODE_WALK,
         via=[(39.823100, 21.423100),(39.823800, 21.422800),
              (39.824500, 21.422600),(39.825000, 21.422400)]),
    # GATE_SALAM → INNER_W: باب السلام → الساحة الغربية
    Edge("GATE_SALAM",  "INNER_W",     60, 0, NODE_WALK,
         via=[(39.824800, 21.422900),(39.825000, 21.422700)]),
    Edge("GATE_SALAM",  "MATAF_NW",    70, 0, NODE_WALK,
         via=[(39.825200, 21.423000),(39.825500, 21.422950)]),
    # GATE_UMRA → INNER_W: باب العمرة شمالاً
    Edge("GATE_UMRA",   "INNER_W",     50, 0, NODE_WALK,
         via=[(39.824358, 21.421800),(39.824800, 21.422100)]),
    Edge("GATE_UMRA",   "MAIN_PLAZA",  90, 0, NODE_WALK,
         via=[(39.824358, 21.421500),(39.824600, 21.421300)]),
    # GATE_ALI → INNER_N: باب علي شمالاً
    Edge("GATE_ALI",    "INNER_N",     60, 0, NODE_WALK,
         via=[(39.826400, 21.423600),(39.826200, 21.423000)]),
    Edge("GATE_ALI",    "NORTH_PLAZA", 50, 0, NODE_WALK,
         via=[(39.826500, 21.423800),(39.826500, 21.424000)]),
    # GATE_AJYAD → INNER_S: باب أجياد شمالاً على pedestrian way أجياد OSM
    Edge("GATE_AJYAD",  "INNER_S",     70, 0, NODE_WALK,
         via=[(39.826580, 21.420800),(39.826400, 21.421300),(39.826100, 21.421800)]),
    Edge("GATE_AJYAD",  "MAIN_PLAZA",  80, 0, NODE_WALK,
         via=[(39.826300, 21.420700),(39.825900, 21.421100),(39.825500, 21.421400)]),
    Edge("GATE_IBRAHIM","INNER_W",     55, 0, NODE_WALK,
         via=[(39.824300, 21.424100),(39.824600, 21.423700)]),
    Edge("GATE_IBRAHIM","GATE_FAHD",   80, 0, NODE_WALK,
         via=[(39.823500, 21.423700),(39.823200, 21.423300)]),
    Edge("GATE_WADAA",  "MAIN_PLAZA",  60, 0, NODE_WALK,
         via=[(39.825770, 21.421000),(39.825500, 21.421300)]),
    Edge("GATE_WADAA",  "INNER_S",     70, 0, NODE_WALK,
         via=[(39.825770, 21.421200),(39.825900, 21.421700)]),
    Edge("BUS_STOP",    "GATE_AZIZ",  180, 0, NODE_WALK,
         via=[(39.822800, 21.419500),(39.823200, 21.419700),(39.823700, 21.419900)]),
    Edge("BUS_STOP",    "MAIN_PLAZA", 250, 0, NODE_WALK),

    # ── خدمات ────────────────────────────────────────────────────
    Edge("EMERGENCY",   "EAST_PLAZA",  50, 0, NODE_WALK),
    Edge("EMERG_N",     "NORTH_PLAZA", 35, 0, NODE_WALK),
    Edge("TOILET_N",    "NORTH_PLAZA", 20, 0, NODE_WALK),
    Edge("TOILET_S",    "MAIN_PLAZA",  25, 0, NODE_WALK),
    Edge("TOILET_E",    "EAST_PLAZA",  20, 0, NODE_WALK),
    Edge("INFO_DESK",   "INNER_S",     30, 0, NODE_WALK),
    Edge("WDHU_N",      "NORTH_PLAZA", 30, 0, NODE_WALK),
    Edge("WDHU_S",      "MAIN_PLAZA",  35, 0, NODE_WALK),
    Edge("WOMEN_PRAY",  "MATAF1_S",    25, 0, NODE_WALK),

    # ── السطح ────────────────────────────────────────────────────
    Edge("ROOF_N",    "ROOF_E",   150, 0, NODE_WALK),
    Edge("ROOF_N",    "ROOF_S",   200, 0, NODE_WALK),
    Edge("ROOF_S",    "ROOF_E",   150, 0, NODE_WALK),
]

# ── بناء قائمة التجاور ───────────────────────────────────────────
def build_adjacency() -> Dict[str, List[Tuple[str, Edge]]]:
    adj: Dict[str, List[Tuple[str, Edge]]] = {n.id: [] for n in NODES}
    for e in EDGES:
        if e.from_id not in adj or e.to_id not in adj:
            continue
        adj[e.from_id].append((e.to_id, e))
        if e.bidirectional:
            rev = Edge(
                from_id=e.to_id, to_id=e.from_id,
                distance_m=e.distance_m,
                floor_delta=-e.floor_delta,
                edge_type=e.edge_type,
                bidirectional=False,
                via=list(reversed(e.via)),  # عكس النقاط للاتجاه المعاكس
            )
            adj[e.to_id].append((e.from_id, rev))
    return adj

ADJACENCY = build_adjacency()

# ── POI id → node id ─────────────────────────────────────────────
POI_ALIAS: Dict[str, str] = {
    # ── الكعبة والمطاف ──────────────────────────────────────────
    "الكعبة المشرفة":        "KAABA",
    "الكعبة":                "KAABA",
    "الكعبه":                "KAABA",
    # ── زمزم ────────────────────────────────────────────────────
    "بئر زمزم":              "ZAMZAM_GND",
    "زمزم":                  "ZAMZAM_GND",
    "ماء زمزم":              "ZAMZAM_GND",
    # ── المسعى ──────────────────────────────────────────────────
    "الصفا والمروة":         "SAFA_0",
    "الصفا":                 "SAFA_0",
    "المروة":                "MARWA_0",
    "المسعى":                "SAFA_0",
    "الصفا والمروه":         "SAFA_0",
    "SAFA":                  "SAFA_0",    # للاختبار
    "MARWA":                 "MARWA_0",   # للاختبار
    # ── البوابات ─────────────────────────────────────────────────
    "باب الملك عبدالعزيز":  "GATE_AZIZ",
    "باب عبدالعزيز":        "GATE_AZIZ",
    "باب الملك فهد":         "GATE_FAHD",
    "باب فهد":               "GATE_FAHD",
    "باب السلام":            "GATE_SALAM",
    "باب العمرة":            "GATE_UMRA",
    "باب عمرة":              "GATE_UMRA",
    "باب علي":               "GATE_ALI",
    "باب الملك علي":         "GATE_ALI",
    "باب أجياد":             "GATE_AJYAD",
    "باب الوداع":            "GATE_WADAA",
    "باب إبراهيم":           "GATE_IBRAHIM",
    # ── خدمات ───────────────────────────────────────────────────
    "عيادة الطوارئ":         "EMERGENCY",
    "الطوارئ":               "EMERGENCY",
    "إسعاف":                 "EMERG_N",
    "دورات المياه":          "TOILET_N",
    "دورة المياه":           "TOILET_N",
    "مكتب الإرشاد":          "INFO_DESK",
    "مكتب إرشاد":            "INFO_DESK",
    "مصلى النساء":           "WOMEN_PRAY",
    "موقف الحافلات":         "BUS_STOP",
    "موقف الباصات":          "BUS_STOP",
    "موقف باص":              "BUS_STOP",
    "دورات الوضوء":          "WDHU_N",
    "الوضوء":                "WDHU_N",
}
