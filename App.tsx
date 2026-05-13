
# ═════════════════════════════════════════════════════════════════════
# الحواف (Edges) - الاتصالات بين العقد
# ═════════════════════════════════════════════════════════════════════

EDGES: List[Edge] = []

# ─────────────────────────────────────────────────────────────────────
# 1. المطاف - الحلقة الدائرية حول الكعبة (الطابق الأرضي)
# ─────────────────────────────────────────────────────────────────────
MATAF_GROUND_EDGES = [
    # الحلقة الدائرية حول الكعبة (عكس عقارب الساعة)
    Edge("MATAF_N", "MATAF_NE", 15, 0, NODE_WALK),
    Edge("MATAF_NE", "MATAF_E", 15, 0, NODE_WALK),
    Edge("MATAF_E", "MATAF_SE", 15, 0, NODE_WALK),
    Edge("MATAF_SE", "MATAF_S", 15, 0, NODE_WALK),
    Edge("MATAF_S", "MATAF_SW", 15, 0, NODE_WALK),
    Edge("MATAF_SW", "MATAF_W", 15, 0, NODE_WALK),
    Edge("MATAF_W", "MATAF_NW", 15, 0, NODE_WALK),
    Edge("MATAF_NW", "MATAF_N", 15, 0, NODE_WALK),
    
    # الوصل من الكعبة إلى المطاف (شعاعي)
    Edge("KAABA", "MATAF_N", 25, 0, NODE_WALK),
    Edge("KAABA", "MATAF_NE", 25, 0, NODE_WALK),
    Edge("KAABA", "MATAF_E", 25, 0, NODE_WALK),
    Edge("KAABA", "MATAF_SE", 25, 0, NODE_WALK),
    Edge("KAABA", "MATAF_S", 25, 0, NODE_WALK),
    Edge("KAABA", "MATAF_SW", 25, 0, NODE_WALK),
    Edge("KAABA", "MATAF_W", 25, 0, NODE_WALK),
    Edge("KAABA", "MATAF_NW", 25, 0, NODE_WALK),
    
    # حجر إسماعيل
    Edge("HJR_ISMAIL", "MATAF_N", 20, 0, NODE_WALK),
    Edge("HJR_ISMAIL", "MATAF_NE", 20, 0, NODE_WALK),
    Edge("HJR_ISMAIL", "MATAF_NW", 20, 0, NODE_WALK),
]
EDGES.extend(MATAF_GROUND_EDGES)

# ─────────────────────────────────────────────────────────────────────
# 2. المسعى - بين الصفا والمروة
# ─────────────────────────────────────────────────────────────────────
MASAA_EDGES = [
    # الطريق الرئيسي في المسعى (7 أشواط)
    Edge("SAFA_0", "MASAA_PT1", 45, 0, NODE_WALK, via=[(39.826520, 21.424550)]),
    Edge("MASAA_PT1", "MASAA_PT2", 45, 0, NODE_WALK, via=[(39.826530, 21.424800)]),
    Edge("MASAA_PT2", "MASAA_PT3", 40, 0, NODE_WALK, via=[(39.826530, 21.425100)]),
    Edge("MASAA_PT3", "MASAA_PT4", 40, 0, NODE_WALK, via=[(39.826530, 21.425400)]),
    Edge("MASAA_PT4", "MASAA_PT5", 35, 0, NODE_WALK, via=[(39.826530, 21.425650)]),
    Edge("MASAA_PT5", "MARWA_0", 35, 0, NODE_WALK, via=[(39.826525, 21.425850)]),
    
    # العودة (الشواط الثانية)
    Edge("MARWA_0", "MASAA_PT5", 35, 0, NODE_WALK),
    Edge("MASAA_PT5", "MASAA_PT4", 35, 0, NODE_WALK),
    Edge("MASAA_PT4", "MASAA_PT3", 40, 0, NODE_WALK),
    Edge("MASAA_PT3", "MASAA_PT2", 40, 0, NODE_WALK),
    Edge("MASAA_PT2", "MASAA_PT1", 45, 0, NODE_WALK),
    Edge("MASAA_PT1", "SAFA_0", 45, 0, NODE_WALK),
    
    # نقاط البداية والنهاية
    Edge("SAFA_START", "SAFA_0", 10, 0, NODE_WALK),
    Edge("MARWA_END", "MARWA_0", 10, 0, NODE_WALK),
]
EDGES.extend(MASAA_EDGES)

# ─────────────────────────────────────────────────────────────────────
# 3. البوابات الرئيسية والممرات
# ─────────────────────────────────────────────────────────────────────

GATE_EDGES = [
    # ═════════════════════════════════════════════════════════════════
    # باب الملك عبدالعزيز (1) - الزاوية اليمنية - الساحة الغربية
    # ═════════════════════════════════════════════════════════════════
    Edge("GATE_01_ABDULAZIZ", "ENTR_AZIZ", 30, 0, NODE_WALK,
         via=[(39.824150, 21.420300), (39.824300, 21.420500)]),
    Edge("ENTR_AZIZ", "PLAZA_WEST", 40, 0, NODE_WALK,
         via=[(39.824500, 21.420800), (39.824800, 21.421100)]),
    Edge("PLAZA_WEST", "PASSAGE_W", 50, 0, NODE_WALK,
         via=[(39.825000, 21.421500), (39.825200, 21.421800)]),
    Edge("PASSAGE_W", "MATAF_W", 60, 0, NODE_WALK,
         via=[(39.825400, 21.422100), (39.825600, 21.422300)]),
    
    # ═════════════════════════════════════════════════════════════════
    # باب الملك فهد (79) - الساحة الغربية - وسط الجانب الغربي
    # ═════════════════════════════════════════════════════════════════
    Edge("GATE_79_FAHD", "ENTR_FAHD", 40, 0, NODE_WALK,
         via=[(39.822800, 21.423200), (39.823100, 21.423300)]),
    Edge("ENTR_FAHD", "PLAZA_WEST", 50, 0, NODE_WALK,
         via=[(39.823500, 21.423100), (39.823800, 21.422900)]),
    # من Plaza West إلى Mataf (نفس المسار السابق)
    
    # ═════════════════════════════════════════════════════════════════
    # باب العمرة (62) - الساحة الشمالية - للمعتمرين
    # ═════════════════════════════════════════════════════════════════
    Edge("GATE_62_UMRA", "ENTR_UMRA", 25, 0, NODE_WALK,
         via=[(39.824600, 21.421700)]),
    Edge("ENTR_UMRA", "PLAZA_NORTH", 35, 0, NODE_WALK,
         via=[(39.825000, 21.422100), (39.825300, 21.422500)]),
    Edge("PLAZA_NORTH", "PASSAGE_N", 45, 0, NODE_WALK,
         via=[(39.825700, 21.422900), (39.826000, 21.423200)]),
    Edge("PASSAGE_N", "MATAF_NW", 40, 0, NODE_WALK,
         via=[(39.826300, 21.423500)]),
    Edge("MATAF_NW", "MATAF_N", 15, 0, NODE_WALK),
    
    # ═════════════════════════════════════════════════════════════════
    # باب الصفا (11) - جهة المسعى
    # ═════════════════════════════════════════════════════════════════
    Edge("GATE_11_SAFA", "SAFA_START", 20, 0, NODE_WALK,
         via=[(39.826300, 21.424300)]),
    
    # ═════════════════════════════════════════════════════════════════
    # باب السلام - الساحة الشرقية
    # ═════════════════════════════════════════════════════════════════
    Edge("GATE_SALAM", "PLAZA_EAST", 50, 0, NODE_WALK,
         via=[(39.825500, 21.423200), (39.826000, 21.423500)]),
    Edge("PLAZA_EAST", "PASSAGE_E", 40, 0, NODE_WALK,
         via=[(39.826500, 21.424000)]),
    Edge("PASSAGE_E", "MATAF_E", 50, 0, NODE_WALK,
         via=[(39.826800, 21.424500)]),
    
    # ═════════════════════════════════════════════════════════════════
    # باب أجياد - الساحة الجنوبية الشرقية
    # ═════════════════════════════════════════════════════════════════
    Edge("GATE_AJYAD", "PLAZA_SOUTH", 60, 0, NODE_WALK,
         via=[(39.826000, 21.421000), (39.826200, 21.421500)]),
    Edge("PLAZA_SOUTH", "MATAF_S", 50, 0, NODE_WALK,
         via=[(39.826300, 21.421900), (39.826350, 21.422200)]),
]
EDGES.extend(GATE_EDGES)

# ─────────────────────────────────────────────────────────────────────
# 4. الروابط بين الساحات
# ─────────────────────────────────────────────────────────────────────
PLAZA_CONNECTIONS = [
    # ربط الساحات ببعضها
    Edge("PLAZA_WEST", "PLAZA_NORTH", 100, 0, NODE_WALK,
         via=[(39.825500, 21.422000), (39.826000, 21.422500)]),
    Edge("PLAZA_NORTH", "PLAZA_EAST", 90, 0, NODE_WALK,
         via=[(39.826800, 21.423500), (39.827000, 21.424500)]),
    Edge("PLAZA_EAST", "PLAZA_SOUTH", 120, 0, NODE_WALK,
         via=[(39.826500, 21.425000), (39.425500, 21.424500)]),  # هذا يحتاج تصحيح
    Edge("PLAZA_SOUTH", "PLAZA_WEST", 110, 0, NODE_WALK,
         via=[(39.825000, 21.421000), (39.824500, 21.420500)]),
]
EDGES.extend(PLAZA_CONNECTIONS)

# ─────────────────────────────────────────────────────────────────────
# 5. روابط إلى المسعى من المطاف
# ─────────────────────────────────────────────────────────────────────
MATAF_MASAA_LINKS = [
    # من المطاف إلى المسعى
    Edge("MATAF_NE", "SAFA_START", 80, 0, NODE_WALK,
         via=[(39.826600, 21.423000), (39.826550, 21.423500), (39.826520, 21.424000)]),
    Edge("MATAF_E", "MASAA_PT1", 60, 0, NODE_WALK,
         via=[(39.826550, 21.423800)]),
]
EDGES.extend(MATAF_MASAA_LINKS)

# ─────────────────────────────────────────────────────────────────────
# 6. الطوابق العلوية - انتقالات
# ─────────────────────────────────────────────────────────────────────
FLOOR_TRANSITIONS = [
    # ═════════════════════════════════════════════════════════════════
    # سلالم كهربائية - الطابق الأرضي إلى الأول
    # ═════════════════════════════════════════════════════════════════
    # سلم شمال شرق المطاف
    Edge("MATAF_NE", "MATAF1_NE", 8, 1, NODE_ESCALATOR),
    Edge("MATAF1_NE", "MATAF1_N", 10, 0, NODE_WALK),
    Edge("MATAF1_NE", "MATAF1_E", 10, 0, NODE_WALK),
    
    # سلم جنوب غرب المطاف
    Edge("MATAF_SW", "MATAF1_SW", 8, 1, NODE_ESCALATOR),
    Edge("MATAF1_SW", "MATAF1_S", 10, 0, NODE_WALK),
    Edge("MATAF1_SW", "MATAF1_W", 10, 0, NODE_WALK),
    
    # ═════════════════════════════════════════════════════════════════
    # مصاعد - للمعاقين وكبار السن
    # ═════════════════════════════════════════════════════════════════
    Edge("PASSAGE_W", "ELEV_W_G", 15, 0, NODE_WALK),
    Edge("ELEV_W_G", "ELEV_W_1", 5, 1, NODE_ELEVATOR),
    Edge("ELEV_W_1", "MATAF1_W", 20, 0, NODE_WALK),
    
    Edge("PASSAGE_N", "ELEV_N_G", 15, 0, NODE_WALK),
    Edge("ELEV_N_G", "ELEV_N_1", 5, 1, NODE_ELEVATOR),
    Edge("ELEV_N_1", "MATAF1_N", 20, 0, NODE_WALK),
    
    # ═════════════════════════════════════════════════════════════════
    # الطابق الأول إلى الثاني
    # ═════════════════════════════════════════════════════════════════
    Edge("MATAF1_NE", "MATAF2_NE", 8, 1, NODE_ESCALATOR),
    Edge("MATAF2_NE", "MATAF2_N", 10, 0, NODE_WALK),
    Edge("MATAF2_NE", "MATAF2_E", 10, 0, NODE_WALK),
    
    Edge("MATAF1_SW", "MATAF2_SW", 8, 1, NODE_ESCALATOR),
    Edge("MATAF2_SW", "MATAF2_S", 10, 0, NODE_WALK),
    Edge("MATAF2_SW", "MATAF2_W", 10, 0, NODE_WALK),
    
    # ═════════════════════════════════════════════════════════════════
    # إلى السطح
    # ═════════════════════════════════════════════════════════════════
    Edge("MATAF2_NE", "ROOF_N", 15, 1, NODE_ESCALATOR),
    Edge("MATAF2_SW", "ROOF_S", 15, 1, NODE_ESCALATOR),
    Edge("MATAF2_N", "ROOF_N", 10, 0, NODE_WALK),
    Edge("MATAF2_S", "ROOF_S", 10, 0, NODE_WALK),
]
EDGES.extend(FLOOR_TRANSITIONS)

# ─────────────────────────────────────────────────────────────────────
# 7. روابط إلى دورات المياه
# ─────────────────────────────────────────────────────────────────────
WC_EDGES = [
    # دورات مياه غرب (قريبة من المطاف)
    Edge("MATAF_W", "WC_M_GW", 30, 0, NODE_WALK),
    Edge("MATAF_W", "WC_F_GW", 35, 0, NODE_WALK),
    Edge("MATAF_SW", "WC_M_GS", 40, 0, NODE_WALK),
    Edge("MATAF_SW", "WC_F_GS", 45, 0, NODE_WALK),
    
    # دورات مياه الساحات
    Edge("PLAZA_WEST", "WC_M_GN", 50, 0, NODE_WALK),
    Edge("PLAZA_SOUTH", "WC_M_S", 40, 0, NODE_WALK),
    Edge("PLAZA_SOUTH", "WC_F_S", 45, 0, NODE_WALK),
    Edge("PLAZA_NORTH", "WC_M_N", 60, 0, NODE_WALK),
    Edge("PLAZA_NORTH", "WC_F_N", 65, 0, NODE_WALK),
    Edge("PLAZA_EAST", "WC_M_E", 50, 0, NODE_WALK),
    Edge("PLAZA_EAST", "WC_F_E", 55, 0, NODE_WALK),
    
    # دورات مياه الطوابق العلوية
    Edge("MATAF1_W", "WC_M_F1", 25, 0, NODE_WALK),
    Edge("MATAF1_W", "WC_F_F1", 30, 0, NODE_WALK),
    Edge("MATAF2_W", "WC_M_F2", 25, 0, NODE_WALK),
    Edge("MATAF2_W", "WC_F_F2", 30, 0, NODE_WALK),
]
EDGES.extend(WC_EDGES)

# ─────────────────────────────────────────────────────────────────────
# 8. زمزم
# ─────────────────────────────────────────────────────────────────────
ZAMZAM_EDGES = [
    Edge("ZAMZAM_WELL", "ZAMZAM_DISP", 8, 1, NODE_WALK),
    Edge("ZAMZAM_DISP", "MATAF_NE", 50, 0, NODE_WALK,
         via=[(39.826550, 21.423000)]),
    Edge("ZAMZAM_CORR", "ZAMZAM_WELL", 15, -1, NODE_WALK),
]
EDGES.extend(ZAMZAM_EDGES)

print(f"✓ تم تحميل {len(EDGES)} حافة (Edge) في قاعدة البيانات")

# ═════════════════════════════════════════════════════════════════════
# قواميس البحث (Aliases)
# ═════════════════════════════════════════════════════════════════════

# البحث بالاسم العربي أو الإنجليزي
POI_ALIAS: Dict[str, str] = {
    # الكعبة والمطاف
    "الكعبة": "KAABA",
    "الكعبة المشرفة": "KAABA",
    "kaaba": "KAABA",
    "الحجر الاسود": "HJR_ISMAIL",
    "حجر إسماعيل": "HJR_ISMAIL",
    
    # المطاف
    "المطاف": "MATAF_N",
    "طواف": "MATAF_N",
    
    # المسعى
    "المسعى": "SAFA_0",
    "الصفا": "SAFA_0",
    "المروة": "MARWA_0",
    "safa": "SAFA_0",
    "marwa": "MARWA_0",
    "sai": "SAFA_0",
    
    # زمزم
    "زمزم": "ZAMZAM_DISP",
    "بئر زمزم": "ZAMZAM_WELL",
    "زمزم دسبنسر": "ZAMZAM_DISP",
    
    # البوابات الخمس الرئيسية
    "باب الملك عبدالعزيز": "GATE_01_ABDULAZIZ",
    "باب 1": "GATE_01_ABDULAZIZ",
    "باب عبدالعزيز": "GATE_01_ABDULAZIZ",
    "gate 1": "GATE_01_ABDULAZIZ",
    "bab abdulaziz": "GATE_01_ABDULAZIZ",
    
    "باب الملك فهد": "GATE_79_FAHD",
    "باب 79": "GATE_79_FAHD",
    "باب فهد": "GATE_79_FAHD",
    "gate 79": "GATE_79_FAHD",
    "bab fahd": "GATE_79_FAHD",
    "bab fahad": "GATE_79_FAHD",
    
    "باب العمرة": "GATE_62_UMRA",
    "باب 62": "GATE_62_UMRA",
    "باب العمرة للمعتمرين": "GATE_62_UMRA",
    "gate 62": "GATE_62_UMRA",
    "bab umra": "GATE_62_UMRA",
    "bab al umra": "GATE_62_UMRA",
    
    "باب الفتح": "GATE_45_FATH",
    "باب 45": "GATE_45_FATH",
    "gate 45": "GATE_45_FATH",
    "bab fath": "GATE_45_FATH",
    
    "باب الصفا": "GATE_11_SAFA",
    "باب 11": "GATE_11_SAFA",
    "باب صفا": "GATE_11_SAFA",
    "gate 11": "GATE_11_SAFA",
    "bab safa": "GATE_11_SAFA",
    
    # أبواب أخرى
    "باب السلام": "GATE_SALAM",
    "bab salam": "GATE_SALAM",
    
    "باب علي": "GATE_ALI",
    "باب علي بن ابي طالب": "GATE_ALI",
    "bab ali": "GATE_ALI",
    
    "باب أجياد": "GATE_AJYAD",
    "باب اجياد": "GATE_AJYAD",
    "bab ajyad": "GATE_AJYAD",
    "bab ajwad": "GATE_AJYAD",
    
    "باب إبراهيم": "GATE_IBRAHIM",
    "باب ابراهيم": "GATE_IBRAHIM",
    "bab ibrahim": "GATE_IBRAHIM",
    
    "باب الوداع": "GATE_WADAA",
    "bab wadaa": "GATE_WADAA",
    "bab al wadaa": "GATE_WADAA",
    
    "باب المروة": "GATE_MARWA",
    "bab marwa": "GATE_MARWA",
    
    "باب القدس": "GATE_QUDS",
    "باب 35": "GATE_QUDS",
    "gate 35": "GATE_QUDS",
    "bab quds": "GATE_QUDS",
    "bab al quds": "GATE_QUDS",
    
    "باب المدينة": "GATE_MADINA",
    "باب 56": "GATE_MADINA",
    "gate 56": "GATE_MADINA",
    "bab madina": "GATE_MADINA",
    "bab al madina": "GATE_MADINA",
    
    "باب الملك عبدالله": "GATE_ABDULLAH",
    "bab abdullah": "GATE_ABDULLAH",
    "king abdullah gate": "GATE_ABDULLAH",
    
    # دورات المياه
    "دورة مياه": "WC_M_GW",
    "دورة مياه رجال": "WC_M_GW",
    "دورة مياه نساء": "WC_F_GW",
    "wc": "WC_M_GW",
    "toilet": "WC_M_GW",
    "bathroom": "WC_M_GW",
    "restroom": "WC_M_GW",
}

# ─────────────────────────────────────────────────────────────────────
# دوال مساعدة
# ─────────────────────────────────────────────────────────────────────

def get_node_by_id(node_id: str) -> Optional[Node]:
    """الحصول على عقدة بواسطة المعرف"""
    for node in NODES:
        if node.id == node_id:
            return node
    return None

def get_node_by_name(name: str) -> Optional[Node]:
    """البحث عن عقدة بالاسم (عربي أو إنجليزي أو alias)"""
    # البحث في aliases أولاً
    name_lower = name.lower().strip()
    if name_lower in POI_ALIAS:
        node_id = POI_ALIAS[name_lower]
        return get_node_by_id(node_id)
    
    # البحث المباشر
    for node in NODES:
        if node.name_ar == name or node.name_en.lower() == name_lower:
            return node
    return None

def get_poi_id_by_name(name: str) -> Optional[str]:
    """الحصول على معرف POI من الاسم"""
    name_lower = name.lower().strip()
    return POI_ALIAS.get(name_lower)

def build_adjacency() -> Dict[str, List[Tuple[str, Edge]]]:
    """بناء مصفوفة التجاور للرسم البياني"""
    adj: Dict[str, List[Tuple[str, Edge]]] = {}
    for node in NODES:
        adj[node.id] = []
    
    for edge in EDGES:
        if edge.from_id in adj and edge.to_id in adj:
            adj[edge.from_id].append((edge.to_id, edge))
            if edge.bidirectional:
                # إنشاء حافة عكسية
                reverse_edge = Edge(
                    from_id=edge.to_id,
                    to_id=edge.from_id,
                    distance_m=edge.distance_m,
                    floor_delta=-edge.floor_delta,  # عكس اتجاه الطابق
                    edge_type=edge.edge_type,
                    bidirectional=False,  # الحافة العكسية لا تحتاج للانعكاس
                    via=list(reversed(edge.via)) if edge.via else []
                )
                adj[edge.to_id].append((edge.from_id, reverse_edge))
    
    return adj

# بناء مصفوفة التجاور عند الاستيراد
ADJACENCY = build_adjacency()

print(f"✓ تم بناء مصفوفة التجاور: {len(ADJACENCY)} عقدة")
print(f"✓ جاهز للاستخدام في خوارزمية الملاحة")
