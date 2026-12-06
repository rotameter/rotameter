#![forbid(unsafe_code)]
//! Parity tests verifying identical `Hour`, `Day`, and `Month` buckets across `SQLite` & `DuckDB`.

use rotameter_core::id::{OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{MS_PER_HOUR, utc_hour_floor_ms, utc_yyyymmdd};
use rotameter_core::query::{Granularity, Metric, QueryFormat, QuerySpec, TimeRange};
use rotameter_core::storage::{IngestEvent, RollupDelta, SessionUpsert, WriteBatch};
use rotameter_core::types::{
    Channel, DeviceType, EventKind, EventProps, SaltRotation, Site, UtmParams, ViewportClass,
};
use rotameter_store_duckdb::{DuckDbConfig, DuckDbStore};
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};

fn sample_site(site_id: SiteId, ts: i64) -> Site {
    Site {
        site_id,
        org_id: OrgId::from_uuidv7_parts(u64::try_from(ts).unwrap_or(0), [1; 10]),
        slug: "parity-ts.dev".into(),
        display_name: "Parity".into(),
        timezone: "UTC".into(),
        salt_rotation: SaltRotation::Daily,
        respect_gpc: false,
        respect_dnt: false,
        expose_public_policy: false,
        is_self_site: false,
        allowed_origins: vec![],
        allowed_query_keys: vec![],
        raw_retention_days: None,
        created_at_ms: ts,
        updated_at_ms: ts,
    }
}

fn push_hit(batch: &mut WriteBatch, site_id: SiteId, tag: u8, ts_ms: i64) {
    batch.sessions.push(SessionUpsert {
        site_id,
        session_id: [tag; 16],
        visitor_id: [tag; 16],
        started_at_ms: ts_ms,
        last_event_ms: ts_ms + 3_000,
        event_count: 1,
        pageview_count: 1,
        entry_path: "/".into(),
        exit_path: "/".into(),
        ref_host: String::new(),
        channel: Channel::Direct,
        utm: UtmParams::default(),
        country: "US".into(),
        region: "OR".into(),
        browser: "Chrome".into(),
        os: "macOS".into(),
        device_type: DeviceType::Desktop,
        viewport_class: ViewportClass::Lg,
    });
    batch.events.push(IngestEvent {
        site_id,
        ts_ms,
        session_id: [tag; 16],
        seq_in_session: 1,
        visitor_id: [tag; 16],
        event_kind: EventKind::Pageview,
        path: "/".into(),
        props: EventProps::default(),
    });
    batch.rollups.push(RollupDelta {
        site_id,
        hour_bucket_ms: utc_hour_floor_ms(ts_ms),
        day_utc: utc_yyyymmdd(ts_ms),
        pageviews: 1,
        events_total: 1,
        bounced_visits: 1,
        visits_started: 1,
        total_duration_ms: 3_000,
    });
}

#[test]
fn hour_day_and_month_timeseries_match_between_sqlite_and_duckdb() {
    let oct15 = 1_792_059_300_000_i64;
    let nov15_a = 1_794_741_300_000_i64;
    let nov15_b = nov15_a + 2 * MS_PER_HOUR;
    let site_id = SiteId::from_uuidv7_parts(u64::try_from(oct15).unwrap_or(0), [8; 10]);
    let site = sample_site(site_id, oct15);

    let mut batch = WriteBatch::default();
    push_hit(&mut batch, site_id, 1, oct15);
    push_hit(&mut batch, site_id, 2, nov15_a);
    push_hit(&mut batch, site_id, 3, nov15_b);

    let sql = SqliteStore::open_in_memory(SqliteConfig::default(), oct15).unwrap();
    sql.ensure_default_org_sync(oct15).unwrap();
    sql.upsert_site_sync(&site).unwrap();
    sql.write_batch_sync(&batch).unwrap();

    let duck = DuckDbStore::open_in_memory(&DuckDbConfig::default()).unwrap();
    duck.write_batch_sync(&batch).unwrap();

    for gran in [Granularity::Hour, Granularity::Day, Granularity::Month] {
        let spec = QuerySpec {
            site_id: SiteRef::Id(site_id),
            range: TimeRange::Explicit {
                from_ms: oct15 - MS_PER_HOUR,
                to_ms: nov15_b + MS_PER_HOUR,
            },
            granularity: Some(gran),
            metrics: vec![Metric::Visitors, Metric::Pageviews, Metric::Visits],
            group_by: vec![],
            filters: vec![],
            filter_expr: None,
            compare_previous: false,
            sort: None,
            limit: 50,
            offset: 0,
            format: QueryFormat::Json,
        };
        let s_res = sql.query_sync(&site, &spec, nov15_b + MS_PER_HOUR).unwrap();
        let d_res = duck
            .query_sync(&site, &spec, nov15_b + MS_PER_HOUR)
            .unwrap();
        assert_eq!(s_res.timeseries, d_res.timeseries);
    }
}
