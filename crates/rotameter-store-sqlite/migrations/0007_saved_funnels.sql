-- 0007_saved_funnels.sql: persistent site-scoped saved conversion funnels (@rotameter/plugin-funnels).

CREATE TABLE IF NOT EXISTS saved_funnels (
    funnel_id     BLOB(16) PRIMARY KEY,
    site_id       BLOB(16) NOT NULL REFERENCES sites(site_id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    description   TEXT NOT NULL DEFAULT '',
    spec_json     TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_funnels_site_updated
    ON saved_funnels (site_id, updated_at_ms DESC);
