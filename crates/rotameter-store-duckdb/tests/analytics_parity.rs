#![forbid(unsafe_code)]
//! Parity tests verifying identical funnel, flow, and attribution results across `SQLite` & `DuckDB`.

use rotameter_core::analytics::{
    AttributionModel, AttributionSpec, FlowDirection, FlowSpec, FunnelOrder, FunnelScope,
    FunnelSpec, FunnelStep,
};
use rotameter_core::id::{OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{MS_PER_HOUR, utc_yyyymmdd};
use rotameter_core::query::{Dimension, TimeRange};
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
        slug: "example.com".into(),
        display_name: "Example".into(),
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

fn pv(
    site_id: SiteId,
    ts_ms: i64,
    session_id: [u8; 16],
    visitor_id: [u8; 16],
    seq: u32,
    path: &str,
) -> IngestEvent {
    IngestEvent {
        site_id,
        ts_ms,
        session_id,
        seq_in_session: seq,
        visitor_id,
        event_kind: EventKind::Pageview,
        path: path.into(),
        props: EventProps::default(),
    }
}

fn purchase(
    site_id: SiteId,
    ts_ms: i64,
    session_id: [u8; 16],
    visitor_id: [u8; 16],
    seq: u32,
    rev: &str,
) -> IngestEvent {
    let props = EventProps::from_pairs([("revenue", rev)]).unwrap_or_default();
    IngestEvent {
        site_id,
        ts_ms,
        session_id,
        seq_in_session: seq,
        visitor_id,
        event_kind: EventKind::Custom("purchase".into()),
        path: "/checkout".into(),
        props,
    }
}

fn sess(
    site_id: SiteId,
    session_id: [u8; 16],
    visitor_id: [u8; 16],
    ts: i64,
    channel: Channel,
) -> SessionUpsert {
    SessionUpsert {
        site_id,
        session_id,
        visitor_id,
        started_at_ms: ts,
        last_event_ms: ts + 5_000,
        event_count: 2,
        pageview_count: 2,
        entry_path: "/".into(),
        exit_path: "/pricing".into(),
        ref_host: String::new(),
        channel,
        utm: UtmParams::default(),
        country: "US".into(),
        region: "OR".into(),
        browser: "Chrome".into(),
        os: "macOS".into(),
        device_type: DeviceType::Desktop,
        viewport_class: ViewportClass::Lg,
    }
}

#[test]
#[allow(clippy::too_many_lines)]
fn funnel_flow_and_attribution_parity_between_sqlite_and_duckdb() {
    let ts = 1_763_650_000_000_i64;
    let site_id = SiteId::from_uuidv7_parts(u64::try_from(ts).unwrap_or(0), [9; 10]);
    let site = sample_site(site_id, ts);

    let batch = WriteBatch {
        events: vec![
            pv(site_id, ts, [1; 16], [10; 16], 1, "/"),
            pv(site_id, ts + 2_000, [1; 16], [10; 16], 2, "/pricing"),
            pv(site_id, ts + 10_000, [2; 16], [10; 16], 1, "/checkout"),
            purchase(site_id, ts + 12_000, [2; 16], [10; 16], 2, "49.5"),
            pv(site_id, ts + 1_000, [3; 16], [20; 16], 1, "/pricing"),
            pv(site_id, ts + 3_000, [3; 16], [20; 16], 2, "/"),
        ],
        sessions: vec![
            sess(site_id, [1; 16], [10; 16], ts, Channel::OrganicSearch),
            sess(site_id, [2; 16], [10; 16], ts + 10_000, Channel::Direct),
            sess(
                site_id,
                [3; 16],
                [20; 16],
                ts + 1_000,
                Channel::OrganicSocial,
            ),
        ],
        rollups: vec![RollupDelta {
            site_id,
            hour_bucket_ms: ts - ts.rem_euclid(MS_PER_HOUR),
            day_utc: utc_yyyymmdd(ts),
            pageviews: 5,
            events_total: 6,
            bounced_visits: 0,
            visits_started: 3,
            total_duration_ms: 15_000,
        }],
    };

    let sql = SqliteStore::open_in_memory(SqliteConfig::default(), ts).unwrap();
    sql.ensure_default_org_sync(ts).unwrap();
    sql.upsert_site_sync(&site).unwrap();
    sql.write_batch_sync(&batch).unwrap();

    let duck = DuckDbStore::open_in_memory(&DuckDbConfig::default()).unwrap();
    duck.write_batch_sync(&batch).unwrap();

    let range = TimeRange::Explicit {
        from_ms: ts - 1_000,
        to_ms: ts + 60_000,
    };
    let funnel_spec = FunnelSpec {
        site_id: SiteRef::Id(site_id),
        range: range.clone(),
        steps: vec![
            FunnelStep {
                label: Some("Home".into()),
                event_name: Some("pageview".into()),
                path_eq: Some("/".into()),
                path_prefix: None,
                path_regex: None,
            },
            FunnelStep {
                label: Some("Pricing".into()),
                event_name: Some("pageview".into()),
                path_eq: Some("/pricing".into()),
                path_prefix: None,
                path_regex: None,
            },
        ],
        order: FunnelOrder::Ordered,
        scope: FunnelScope::Session,
        window_secs: None,
        filters: vec![],
        filter_expr: None,
    };
    let s_f = sql
        .query_funnel_sync(&site, &funnel_spec, ts + 60_000)
        .unwrap();
    let d_f = duck
        .query_funnel_sync(&site, &funnel_spec, ts + 60_000)
        .unwrap();
    assert_eq!(s_f.steps, d_f.steps);
    assert_eq!(s_f.steps[0].entered, 2);
    assert_eq!(s_f.steps[1].entered, 1);

    let flow_spec = FlowSpec {
        site_id: SiteRef::Id(site_id),
        range: range.clone(),
        direction: FlowDirection::Forward,
        anchor_path: None,
        max_steps: 3,
        top_nodes_per_step: 5,
        filters: vec![],
        filter_expr: None,
    };
    let s_fl = sql
        .query_flows_sync(&site, &flow_spec, ts + 60_000)
        .unwrap();
    let d_fl = duck
        .query_flows_sync(&site, &flow_spec, ts + 60_000)
        .unwrap();
    assert_eq!(s_fl.nodes, d_fl.nodes);
    assert_eq!(s_fl.links, d_fl.links);

    let attr_first = AttributionSpec {
        site_id: SiteRef::Id(site_id),
        range,
        goal_event: "purchase".into(),
        goal_path_prefix: None,
        revenue_prop: Some("revenue".into()),
        model: AttributionModel::FirstTouch,
        dimension: Dimension::Channel,
        filters: vec![],
        filter_expr: None,
        limit: 10,
    };
    let s_a1 = sql
        .query_attribution_sync(&site, &attr_first, ts + 60_000)
        .unwrap();
    let d_a1 = duck
        .query_attribution_sync(&site, &attr_first, ts + 60_000)
        .unwrap();
    assert_eq!(s_a1.rows, d_a1.rows);
    assert_eq!(s_a1.rows[0].key, "Organic Search");
    assert!((s_a1.total_revenue - 49.5).abs() < 1e-6);

    let attr_last = AttributionSpec {
        model: AttributionModel::LastTouch,
        ..attr_first
    };
    let s_a2 = sql
        .query_attribution_sync(&site, &attr_last, ts + 60_000)
        .unwrap();
    let d_a2 = duck
        .query_attribution_sync(&site, &attr_last, ts + 60_000)
        .unwrap();
    assert_eq!(s_a2.rows, d_a2.rows);
    assert_eq!(s_a2.rows[0].key, "Direct");
}
