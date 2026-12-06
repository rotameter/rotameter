#![forbid(unsafe_code)]
//! Tests for `Hour`, `Day`, and `Month` time-series granularities across sessions and historical rollups.

use rotameter_core::id::{OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{MS_PER_HOUR, utc_hour_floor_ms, utc_yyyymmdd};
use rotameter_core::query::{Granularity, Metric, QueryFormat, QuerySpec, TimeRange};
use rotameter_core::storage::{IngestEvent, RollupDelta, SessionUpsert, WriteBatch};
use rotameter_core::types::{
    Channel, DeviceType, EventKind, EventProps, SaltRotation, Site, UtmParams, ViewportClass,
};
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};

fn build_site(org_id: OrgId, site_id: SiteId, ts: i64) -> Site {
    Site {
        site_id,
        org_id,
        slug: "granularity.dev".to_string(),
        display_name: "Granularity".to_string(),
        timezone: "UTC".to_string(),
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

fn push_session_hit(batch: &mut WriteBatch, site_id: SiteId, id_byte: u8, ts_ms: i64) {
    let sess = [id_byte; 16];
    let vis = [id_byte; 16];
    batch.sessions.push(SessionUpsert {
        site_id,
        session_id: sess,
        visitor_id: vis,
        started_at_ms: ts_ms,
        last_event_ms: ts_ms + 5_000,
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
        session_id: sess,
        seq_in_session: 1,
        visitor_id: vis,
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
        total_duration_ms: 5_000,
    });
}

#[test]
fn hour_day_and_month_granularities_work_across_sessions_and_historical_rollups() {
    // 2026-10-15T10:15:00Z, 2026-11-15T11:15:00Z, 2026-11-15T13:15:00Z
    let oct15 = 1_792_059_300_000_i64;
    let nov15_a = 1_794_741_300_000_i64;
    let nov15_b = nov15_a + 2 * MS_PER_HOUR;

    let store = SqliteStore::open_in_memory(SqliteConfig::default(), oct15).unwrap();
    let org = store.ensure_default_org_sync(oct15).unwrap();
    let site_id = SiteId::from_uuidv7_parts(u64::try_from(oct15).unwrap_or(0), [5; 10]);
    let site = build_site(org.org_id, site_id, oct15);
    store.upsert_site_sync(&site).unwrap();

    let mut batch = WriteBatch::default();
    push_session_hit(&mut batch, site_id, 1, oct15);
    push_session_hit(&mut batch, site_id, 2, nov15_a);
    push_session_hit(&mut batch, site_id, 3, nov15_b);
    store.write_batch_sync(&batch).unwrap();

    let base_spec = QuerySpec {
        site_id: SiteRef::Id(site_id),
        range: TimeRange::Explicit {
            from_ms: oct15 - MS_PER_HOUR,
            to_ms: nov15_b + MS_PER_HOUR,
        },
        granularity: Some(Granularity::Hour),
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

    // Unpruned raw sessions: Hour (3), Day (2), Month (2) all return accurate visitors and visits.
    let raw_hourly = store
        .query_sync(&site, &base_spec, nov15_b + MS_PER_HOUR)
        .unwrap();
    assert_eq!(raw_hourly.timeseries.len(), 3);
    assert!(
        raw_hourly
            .timeseries
            .iter()
            .all(|p| p.visitors == 1 && p.visits == 1)
    );

    let raw_monthly = store
        .query_sync(
            &site,
            &QuerySpec {
                granularity: Some(Granularity::Month),
                ..base_spec.clone()
            },
            nov15_b + MS_PER_HOUR,
        )
        .unwrap();
    assert_eq!(raw_monthly.timeseries.len(), 2);
    assert_eq!(raw_monthly.timeseries[0].visitors, 1);
    assert_eq!(raw_monthly.timeseries[0].visits, 1);
    assert_eq!(raw_monthly.timeseries[1].visitors, 2);
    assert_eq!(raw_monthly.timeseries[1].visits, 2);

    // Prune raw October session while keeping rollups_hourly/rollups_daily.
    let pruned = store
        .prune_raw_before(site_id, nov15_a - MS_PER_HOUR)
        .unwrap();
    assert!(pruned >= 1);

    let hourly = store
        .query_sync(&site, &base_spec, nov15_b + MS_PER_HOUR)
        .unwrap();
    assert_eq!(hourly.timeseries.len(), 3);
    assert!(
        hourly
            .timeseries
            .iter()
            .all(|p| p.visits == 1 && p.pageviews == 1)
    );

    let daily = store
        .query_sync(
            &site,
            &QuerySpec {
                granularity: Some(Granularity::Day),
                ..base_spec.clone()
            },
            nov15_b + MS_PER_HOUR,
        )
        .unwrap();
    assert_eq!(daily.timeseries.len(), 2);
    assert_eq!(daily.timeseries[0].visits, 1);
    assert_eq!(daily.timeseries[1].visits, 2);

    let monthly = store
        .query_sync(
            &site,
            &QuerySpec {
                granularity: Some(Granularity::Month),
                ..base_spec
            },
            nov15_b + MS_PER_HOUR,
        )
        .unwrap();
    assert_eq!(monthly.timeseries.len(), 2);
    assert_eq!(monthly.timeseries[0].visits, 1);
    assert_eq!(monthly.timeseries[1].visits, 2);
    assert_eq!(monthly.timeseries[1].visitors, 2);
}
