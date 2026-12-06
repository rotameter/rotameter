#![forbid(unsafe_code)]
//! Integration tests for `0.4.0` `rotameter seed` enhancements (`RM-63`).

#![cfg(feature = "sqlite")]

use std::error::Error;
use std::process::{Command, Output};
use std::time::{SystemTime, UNIX_EPOCH};

use rotameter_core::analytics::{
    AttributionModel, AttributionSpec, FlowDirection, FlowSpec, FunnelOrder, FunnelScope,
    FunnelSpec, FunnelStep,
};
use rotameter_core::id::SiteRef;
use rotameter_core::query::{
    Dimension, Granularity, Metric, QueryFormat, QuerySpec, RangePreset, TimeRange,
};
use rotameter_core::types::Site;
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};
use serde_json::Value;

fn run_seed(args: &[&str]) -> Result<Output, Box<dyn Error>> {
    Ok(Command::new(env!("CARGO_BIN_EXE_rotameter"))
        .args(args)
        .output()?)
}

fn now_ms() -> i64 {
    let elapsed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX)
}

fn step_path(label: &str, path: &str) -> FunnelStep {
    FunnelStep {
        label: Some(label.to_string()),
        event_name: None,
        path_eq: Some(path.to_string()),
        path_prefix: None,
        path_regex: None,
    }
}

fn assert_geo_and_funnels(
    store: &SqliteStore,
    site: &Site,
    now: i64,
) -> Result<(), Box<dyn Error>> {
    let range = TimeRange::Preset {
        preset: RangePreset::Days30,
    };
    let geo = store.query_sync(
        site,
        &QuerySpec {
            site_id: SiteRef::Id(site.site_id),
            range: range.clone(),
            granularity: Some(Granularity::Day),
            metrics: vec![Metric::Visitors, Metric::Pageviews, Metric::Visits],
            group_by: vec![Dimension::Country],
            filters: Vec::new(),
            filter_expr: None,
            compare_previous: false,
            sort: None,
            limit: 30,
            offset: 0,
            format: QueryFormat::Json,
        },
        now,
    )?;
    assert!(geo.rows.len() >= 10);

    let funnel = store.query_funnel_sync(
        site,
        &FunnelSpec {
            site_id: SiteRef::Id(site.site_id),
            range,
            steps: vec![
                step_path("Home", "/"),
                step_path("Pricing", "/pricing"),
                FunnelStep {
                    label: Some("Signup".to_string()),
                    event_name: Some("signup".to_string()),
                    path_eq: None,
                    path_prefix: None,
                    path_regex: None,
                },
            ],
            order: FunnelOrder::Ordered,
            scope: FunnelScope::Session,
            window_secs: None,
            filters: Vec::new(),
            filter_expr: None,
        },
        now,
    )?;
    assert!(funnel.steps[0].entered > funnel.steps[2].entered && funnel.steps[2].entered > 0);
    Ok(())
}

fn assert_flows_and_attribution(
    store: &SqliteStore,
    site: &Site,
    now: i64,
) -> Result<(), Box<dyn Error>> {
    let range = TimeRange::Preset {
        preset: RangePreset::Days30,
    };
    let flows = store.query_flows_sync(
        site,
        &FlowSpec {
            site_id: SiteRef::Id(site.site_id),
            range: range.clone(),
            direction: FlowDirection::Forward,
            anchor_path: None,
            max_steps: 4,
            top_nodes_per_step: 8,
            filters: Vec::new(),
            filter_expr: None,
        },
        now,
    )?;
    assert!(!flows.nodes.is_empty() && !flows.links.is_empty());

    let attr = store.query_attribution_sync(
        site,
        &AttributionSpec {
            site_id: SiteRef::Id(site.site_id),
            range,
            goal_event: "purchase".to_string(),
            goal_path_prefix: None,
            revenue_prop: Some("revenue".to_string()),
            model: AttributionModel::LastTouch,
            dimension: Dimension::Channel,
            filters: Vec::new(),
            filter_expr: None,
            limit: 20,
        },
        now,
    )?;
    assert!(attr.total_conversions > 0 && attr.total_revenue > 0.0);
    Ok(())
}

#[test]
fn seed_populates_040_funnels_flows_attribution_geo_and_dashboards() -> Result<(), Box<dyn Error>> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("seed040.db");
    let db_str = db.to_string_lossy().into_owned();
    let out = run_seed(&[
        "--db",
        &db_str,
        "--format",
        "json",
        "seed",
        "--site",
        "demo.local",
        "--days",
        "20",
        "--sessions-per-day",
        "60",
        "--expose-public-policy",
        "--seed",
        "77",
    ])?;
    assert!(out.status.success());
    let payload: Value = serde_json::from_slice(&out.stdout)?;
    assert_eq!(payload["dashboards"], 2);

    let now = now_ms();
    let store = SqliteStore::open(&db, SqliteConfig::default(), now)?;
    let org = store.ensure_default_org_sync(now)?;
    let site = store
        .resolve_site_sync(org.org_id, &SiteRef::Slug("demo.local".to_string()))?
        .ok_or("missing seeded site")?;
    assert!(site.expose_public_policy);

    assert_geo_and_funnels(&store, &site, now)?;
    assert_flows_and_attribution(&store, &site, now)?;

    let dashboards = store.list_dashboards_sync(site.site_id)?;
    assert_eq!(dashboards.len(), 2);
    assert!(dashboards.iter().all(|d| {
        d.spec_json["widgets"]
            .as_array()
            .is_some_and(|w| !w.is_empty())
    }));

    let out_reset = run_seed(&[
        "--db",
        &db_str,
        "--format",
        "json",
        "seed",
        "--site",
        "demo.local",
        "--days",
        "20",
        "--sessions-per-day",
        "60",
        "--reset",
        "--seed",
        "77",
    ])?;
    assert!(out_reset.status.success());
    let reset_payload: Value = serde_json::from_slice(&out_reset.stdout)?;
    assert_eq!(reset_payload["sessions"], payload["sessions"]);
    assert_eq!(reset_payload["events"], payload["events"]);
    assert_eq!(reset_payload["dashboards"], 2);
    Ok(())
}
