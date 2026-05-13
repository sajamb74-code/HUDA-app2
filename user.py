CREATE TABLE IF NOT EXISTS pois (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_ar     VARCHAR(200) NOT NULL UNIQUE,
    name_en     VARCHAR(200),
    category    VARCHAR(100) NOT NULL DEFAULT 'خدمات',
    lat         DOUBLE PRECISION NOT NULL,
    lng         DOUBLE PRECISION NOT NULL,
    floor       INTEGER NOT NULL DEFAULT 0,
    gender      VARCHAR(10) NOT NULL DEFAULT 'all' CHECK (gender IN ('all','male','female')),
    icon        VARCHAR(20) DEFAULT '📍',
    color       VARCHAR(20) DEFAULT '#1B5E3B',
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    added_by    UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO pois (name_ar, name_en, category, lat, lng, icon, color) VALUES
    ('الكعبة المشرفة',       'Kaaba',                 'عبادة',   21.42251, 39.82616, '🕋', '#C9A227'),
    ('بئر زمزم',             'Zamzam Well',           'خدمات',   21.42300, 39.82650, '💧', '#38bdf8'),
    ('الصفا والمروة',        'Safa and Marwa',        'عبادة',   21.42460, 39.82780, '🚶', '#a78bfa'),
    ('باب الملك عبدالعزيز', 'King Abdulaziz Gate',   'بوابات',  21.42010, 39.82440, '🚪', '#f97316'),
    ('باب الملك فهد',              'King Fahd Gate',        'بوابات',  21.42350, 39.82350, '🚪', '#f97316'),
    ('عيادة الطوارئ',        'Emergency Clinic',      'طوارئ',   21.42400, 39.82900, '🏥', '#ef4444'),
    ('دورات المياه',         'Restrooms',             'خدمات',   21.42100, 39.82500, '🚻', '#6b7280'),
    ('مكتب الإرشاد',         'Information Desk',      'خدمات',   21.42180, 39.82700, '📋', '#22c55e'),
    ('مصلى النساء',          'Women Prayer Area',     'عبادة',   21.42200, 39.82600, '🙏', '#ec4899'),
    ('موقف الحافلات',        'Bus Stop',              'خدمات',   21.41900, 39.82200, '🚌', '#0ea5e9')
ON CONFLICT DO NOTHING;
