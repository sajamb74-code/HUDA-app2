-- ═══════════════════════════════════════════════════════════
--  HUDA — قاعدة بيانات النظام الكامل
--  شغّل هذا الملف في pgAdmin أو Supabase SQL Editor
-- ═══════════════════════════════════════════════════════════

-- تفعيل UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ═══════════════════════════════
--  1. المستخدمون
-- ═══════════════════════════════
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone           TEXT UNIQUE NOT NULL,
    name            TEXT,
    nationality     TEXT,
    language        TEXT NOT NULL DEFAULT 'ar',
    user_type       TEXT NOT NULL DEFAULT 'visitor'
                    CHECK (user_type IN ('hajj','umrah','visitor')),
    permit_number   TEXT,
    gender          TEXT CHECK (gender IN ('male','female')),
    hotel_lat       DOUBLE PRECISION,
    hotel_lng       DOUBLE PRECISION,
    hotel_name      TEXT,
    avatar_url      TEXT,
    push_token      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ═══════════════════════════════
--  2. مواقع المستخدمين الفعلية
-- ═══════════════════════════════
CREATE TABLE user_locations (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lat             DOUBLE PRECISION NOT NULL,
    lng             DOUBLE PRECISION NOT NULL,
    altitude        DOUBLE PRECISION,
    floor           INT NOT NULL DEFAULT 0,
    heading         DOUBLE PRECISION,
    accuracy        DOUBLE PRECISION,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_user_locations_user ON user_locations(user_id, recorded_at DESC);

-- ═══════════════════════════════
--  3. نقاط الاهتمام (POIs)
-- ═══════════════════════════════
CREATE TABLE pois (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name_ar         TEXT NOT NULL,
    name_en         TEXT,
    category        TEXT NOT NULL,
    lat             DOUBLE PRECISION NOT NULL,
    lng             DOUBLE PRECISION NOT NULL,
    floor           INT NOT NULL DEFAULT 0,
    gender          TEXT NOT NULL DEFAULT 'all'
                    CHECK (gender IN ('all','male','female')),
    icon            TEXT,
    color           TEXT DEFAULT '#1B5E3B',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    added_by        UUID REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_pois_category ON pois(category, is_active);

-- ═══════════════════════════════
--  4. شبكة المسارات — النقاط
-- ═══════════════════════════════
CREATE TABLE routing_nodes (
    id              TEXT PRIMARY KEY,
    lat             DOUBLE PRECISION NOT NULL,
    lng             DOUBLE PRECISION NOT NULL,
    floor           INT NOT NULL DEFAULT 0,
    node_type       TEXT NOT NULL DEFAULT 'path'
                    CHECK (node_type IN ('path','stairs','elevator','gate','area')),
    gender          TEXT NOT NULL DEFAULT 'all'
                    CHECK (gender IN ('all','male','female')),
    is_blocked      BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_routing_nodes_floor ON routing_nodes(floor, is_blocked);

-- ═══════════════════════════════
--  5. شبكة المسارات — الروابط
-- ═══════════════════════════════
CREATE TABLE routing_edges (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    from_node       TEXT NOT NULL REFERENCES routing_nodes(id),
    to_node         TEXT NOT NULL REFERENCES routing_nodes(id),
    distance        DOUBLE PRECISION NOT NULL,
    is_bidirectional BOOLEAN NOT NULL DEFAULT TRUE,
    is_blocked      BOOLEAN NOT NULL DEFAULT FALSE,
    blocked_reason  TEXT
);

-- ═══════════════════════════════
--  6. جلسات العبادة (طواف/سعي/جمرات)
-- ═══════════════════════════════
CREATE TABLE ritual_sessions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type            TEXT NOT NULL CHECK (type IN ('tawaf','sai','jamarat')),
    status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','completed','cancelled')),
    laps_done       INT NOT NULL DEFAULT 0,
    total_laps      INT NOT NULL DEFAULT 7,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at    TIMESTAMPTZ,
    notes           TEXT
);

-- ═══════════════════════════════
--  7. المجموعات
-- ═══════════════════════════════
CREATE TABLE groups (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name            TEXT NOT NULL,
    code            TEXT UNIQUE NOT NULL,
    owner_id        UUID NOT NULL REFERENCES users(id),
    max_members     INT NOT NULL DEFAULT 20,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE group_members (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id        UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            TEXT NOT NULL DEFAULT 'member'
                    CHECK (role IN ('owner','admin','member')),
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE(group_id, user_id)
);
CREATE INDEX idx_group_members_group ON group_members(group_id, is_active);

-- ═══════════════════════════════
--  8. رسائل المجموعات
-- ═══════════════════════════════
CREATE TABLE group_messages (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id        UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    sender_id       UUID NOT NULL REFERENCES users(id),
    content         TEXT NOT NULL,
    type            TEXT NOT NULL DEFAULT 'text'
                    CHECK (type IN ('text','location','alert')),
    sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_group_messages_group ON group_messages(group_id, sent_at DESC);

-- ═══════════════════════════════
--  9. موظفو الجهات الرسمية
-- ═══════════════════════════════
CREATE TABLE staff (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    department      TEXT NOT NULL
                    CHECK (department IN ('admin','security','emergency','maintenance','guidance')),
    badge_number    TEXT UNIQUE NOT NULL,
    full_name       TEXT NOT NULL,
    rank            TEXT,
    region          TEXT,
    is_on_duty      BOOLEAN NOT NULL DEFAULT FALSE,
    shift_start     TIME,
    shift_end       TIME,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

-- ═══════════════════════════════
--  10. صلاحيات الموظفين
-- ═══════════════════════════════
CREATE TABLE staff_permissions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    staff_id        UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    permission      TEXT NOT NULL CHECK (permission IN (
                        'view_all_users','view_locations','manage_pois',
                        'draw_zones','block_routes','handle_emergency',
                        'send_alerts','manage_staff','view_reports','full_control'
                    )),
    granted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(staff_id, permission)
);

-- ═══════════════════════════════
--  11. طلبات الطوارئ
-- ═══════════════════════════════
CREATE TABLE emergency_requests (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES users(id),
    type            TEXT NOT NULL CHECK (type IN (
                        'medical','security','lost_person',
                        'lost_child','fire','crowd','other'
                    )),
    lat             DOUBLE PRECISION NOT NULL,
    lng             DOUBLE PRECISION NOT NULL,
    floor           INT NOT NULL DEFAULT 0,
    description     TEXT,
    media_url       TEXT,
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
                        'pending','assigned','en_route',
                        'on_scene','resolved','false_alarm'
                    )),
    assigned_staff  UUID REFERENCES staff(id),
    assigned_at     TIMESTAMPTZ,
    resolved_at     TIMESTAMPTZ,
    response_notes  TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ═══════════════════════════════
--  12. التنبيهات الأمنية
-- ═══════════════════════════════
CREATE TABLE security_alerts (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    issued_by       UUID NOT NULL REFERENCES staff(id),
    type            TEXT NOT NULL CHECK (type IN (
                        'route_closed','area_restricted',
                        'crowd_warning','general_announcement'
                    )),
    title_ar        TEXT NOT NULL,
    title_en        TEXT,
    message_ar      TEXT NOT NULL,
    message_en      TEXT,
    target          TEXT NOT NULL DEFAULT 'all'
                    CHECK (target IN ('all','group','region')),
    target_id       UUID,
    lat             DOUBLE PRECISION,
    lng             DOUBLE PRECISION,
    radius_m        DOUBLE PRECISION,
    valid_until     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

-- ═══════════════════════════════
--  13. بلاغات الصيانة
-- ═══════════════════════════════
CREATE TABLE maintenance_reports (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reported_by     UUID NOT NULL REFERENCES users(id),
    category        TEXT NOT NULL CHECK (category IN (
                        'route_blocked','facility_broken','escalator_down',
                        'elevator_down','cleaning','construction'
                    )),
    lat             DOUBLE PRECISION NOT NULL,
    lng             DOUBLE PRECISION NOT NULL,
    floor           INT NOT NULL DEFAULT 0,
    description     TEXT,
    estimated_end   TIMESTAMPTZ,
    status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','resolved')),
    handled_by      UUID REFERENCES staff(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ═══════════════════════════════
--  14. المناطق المرسومة (الأدمن)
-- ═══════════════════════════════
CREATE TABLE admin_zones (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name_ar         TEXT NOT NULL,
    name_en         TEXT,
    type            TEXT NOT NULL CHECK (type IN (
                        'male_only','female_only','vip','restricted',
                        'prayer_area','emergency_exit','first_aid'
                    )),
    polygon         JSONB NOT NULL,
    floor           INT NOT NULL DEFAULT 0,
    color           TEXT DEFAULT '#FF0000',
    drawn_by        UUID NOT NULL REFERENCES staff(id),
    valid_from      TIMESTAMPTZ DEFAULT NOW(),
    valid_until     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

-- ═══════════════════════════════
--  15. التقارير الإدارية
-- ═══════════════════════════════
CREATE TABLE admin_reports (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    generated_by    UUID NOT NULL REFERENCES staff(id),
    type            TEXT NOT NULL CHECK (type IN (
                        'daily_visitors','emergency_summary',
                        'tawaf_stats','crowd_heatmap','route_usage'
                    )),
    data            JSONB NOT NULL DEFAULT '{}',
    period_from     TIMESTAMPTZ,
    period_to       TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ═══════════════════════════════
--  16. الأذكار والأدعية
-- ═══════════════════════════════
CREATE TABLE azkar (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    text_ar         TEXT NOT NULL,
    text_en         TEXT,
    occasion        TEXT NOT NULL CHECK (occasion IN (
                        'tawaf','sai','jamarat','general',
                        'morning','evening','entry','exit'
                    )),
    lap_number      INT,
    audio_url       TEXT,
    repeat_count    INT NOT NULL DEFAULT 1,
    order_index     INT NOT NULL DEFAULT 0
);

-- ═══════════════════════════════
--  دالة تحديث updated_at تلقائياً
-- ═══════════════════════════════
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ═══════════════════════════════
--  بيانات أولية — أذكار الطواف
-- ═══════════════════════════════
INSERT INTO azkar (text_ar, text_en, occasion, lap_number, repeat_count, order_index) VALUES
('بِسْمِ اللهِ وَاللهُ أَكْبَرُ', 'In the name of Allah, Allah is the Greatest', 'tawaf', 1, 1, 1),
('اللَّهُمَّ إِيمَانًا بِكَ وَتَصْدِيقًا بِكِتَابِكَ وَوَفَاءً بِعَهْدِكَ وَاتِّبَاعًا لِسُنَّةِ نَبِيِّكَ مُحَمَّدٍ ﷺ', NULL, 'tawaf', 1, 1, 2),
('سُبْحَانَ اللهِ وَالْحَمْدُ للهِ وَلَا إِلَهَ إِلَّا اللهُ وَاللهُ أَكْبَرُ', NULL, 'tawaf', NULL, 1, 3),
('رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', NULL, 'tawaf', NULL, 1, 4);

INSERT INTO azkar (text_ar, text_en, occasion, lap_number, repeat_count, order_index) VALUES
('إِنَّ الصَّفَا وَالْمَرْوَةَ مِنْ شَعَائِرِ اللهِ', NULL, 'sai', 1, 1, 1),
('اللهُ أَكْبَرُ اللهُ أَكْبَرُ اللهُ أَكْبَرُ وَلِلَّهِ الْحَمْدُ', NULL, 'sai', NULL, 3, 2);

-- ═══════════════════════════════════════════════════════════
--  ✅ انتهى — قاعدة البيانات جاهزة
--  شغّلها في pgAdmin: Query Tool → الصق → F5
--  أو في Supabase: SQL Editor → Run
-- ═══════════════════════════════════════════════════════════
