CREATE TABLE IF NOT EXISTS crowd_status (
    id         SERIAL PRIMARY KEY,
    zone       VARCHAR(100) NOT NULL UNIQUE,
    zone_ar    VARCHAR(100) NOT NULL,
    pct        INTEGER NOT NULL DEFAULT 0 CHECK (pct BETWEEN 0 AND 100),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO crowd_status (zone, zone_ar, pct) VALUES
    ('tawaf',   'المطاف',   70),
    ('masaa',   'المسعى',   55),
    ('gates',   'البوابات', 35)
ON CONFLICT (zone) DO NOTHING;
