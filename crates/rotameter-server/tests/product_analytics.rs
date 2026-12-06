#![forbid(unsafe_code)]
//! Integration tests for `/v1/sites/{site}/{funnels,flows,attribution}`.

mod common;

use std::time::Duration;

use axum::http::{Method, StatusCode};
use serde_json::json;

use common::{as_json, in_memory_app, request};

#[tokio::test]
#[allow(clippy::too_many_lines)]
async fn funnels_flows_and_attribution_endpoints_work_end_to_end() {
    let admin = "rm_adm_analytics_test_token_1234";
    let (state, app) = in_memory_app(admin).await;

    let (_, sb) = request(
        &app,
        Method::POST,
        "/v1/admin/sites",
        Some(admin),
        &[],
        Some(&json!({ "slug": "shop.dev" })),
    )
    .await;
    let site_id = as_json(&sb)["site_id"]
        .as_str()
        .unwrap_or_default()
        .to_string();

    let (_, kb) = request(
        &app,
        Method::POST,
        "/v1/admin/keys",
        Some(admin),
        &[],
        Some(&json!({ "scope": "read", "site": site_id, "label": "rd" })),
    )
    .await;
    let rd = as_json(&kb)["token"]
        .as_str()
        .unwrap_or_default()
        .to_string();

    let (_, ikb) = request(
        &app,
        Method::POST,
        "/v1/admin/keys",
        Some(admin),
        &[],
        Some(&json!({ "scope": "ingest", "site": site_id, "label": "ing" })),
    )
    .await;
    let ing = as_json(&ikb)["token"]
        .as_str()
        .unwrap_or_default()
        .to_string();

    let (batch_st, _) = request(
        &app,
        Method::POST,
        "/v1/events/batch",
        Some(&ing),
        &[],
        Some(&json!({
            "events": [
                { "site_id": site_id, "url": "https://shop.dev/", "referrer": "https://google.com/", "visitor_hint": "v1", "user_agent": "Mozilla/5.0 Chrome/131.0" },
                { "site_id": site_id, "url": "https://shop.dev/pricing", "visitor_hint": "v1", "user_agent": "Mozilla/5.0 Chrome/131.0" },
                { "site_id": site_id, "event": "purchase", "url": "https://shop.dev/checkout", "visitor_hint": "v1", "user_agent": "Mozilla/5.0 Chrome/131.0", "props": { "revenue": 99.0 } },
                { "site_id": site_id, "url": "https://shop.dev/", "visitor_hint": "v2", "user_agent": "Mozilla/5.0 Chrome/131.0" }
            ]
        })),
    )
    .await;
    assert_eq!(batch_st, StatusCode::ACCEPTED);
    state.ingest.flush_now().await;

    let (unauth_st, _) = request(
        &app,
        Method::POST,
        "/v1/sites/shop.dev/funnels",
        None,
        &[],
        Some(&json!({
            "range": { "preset": "24h" },
            "steps": [{ "path_eq": "/" }, { "path_eq": "/pricing" }]
        })),
    )
    .await;
    assert_eq!(unauth_st, StatusCode::UNAUTHORIZED);

    let (fst, fb) = request(
        &app,
        Method::POST,
        "/v1/sites/shop.dev/funnels",
        Some(&rd),
        &[],
        Some(&json!({
            "range": { "preset": "24h" },
            "steps": [
                { "label": "Home", "event_name": "pageview", "path_eq": "/" },
                { "label": "Pricing", "event_name": "pageview", "path_eq": "/pricing" },
                { "label": "Buy", "event_name": "purchase" }
            ]
        })),
    )
    .await;
    assert_eq!(fst, StatusCode::OK);
    let fjson = as_json(&fb);
    assert_eq!(fjson["steps"][0]["entered"].as_u64(), Some(2));
    assert_eq!(fjson["steps"][1]["entered"].as_u64(), Some(1));
    assert_eq!(fjson["steps"][2]["entered"].as_u64(), Some(1));

    let (fl_st, fl_b) = request(
        &app,
        Method::POST,
        "/v1/sites/shop.dev/flows",
        Some(&rd),
        &[],
        Some(&json!({ "range": { "preset": "24h" }, "max_steps": 3 })),
    )
    .await;
    assert_eq!(fl_st, StatusCode::OK);
    assert_ne!(as_json(&fl_b)["nodes"].as_array().map_or(0, Vec::len), 0);

    let (at_st, at_b) = request(
        &app,
        Method::POST,
        "/v1/sites/shop.dev/attribution",
        Some(&rd),
        &[],
        Some(&json!({
            "range": { "preset": "24h" },
            "goal_event": "purchase",
            "revenue_prop": "revenue",
            "model": "first_touch",
            "dimension": "channel"
        })),
    )
    .await;
    assert_eq!(at_st, StatusCode::OK);
    let ajson = as_json(&at_b);
    assert_eq!(ajson["total_conversions"].as_u64(), Some(1));
    assert!((ajson["total_revenue"].as_f64().unwrap_or(0.0) - 99.0).abs() < 1e-6);

    let (bad_st, _) = request(
        &app,
        Method::POST,
        "/v1/sites/shop.dev/funnels",
        Some(&rd),
        &[],
        Some(&json!({ "range": { "preset": "24h" }, "steps": [{ "path_eq": "/" }] })),
    )
    .await;
    assert_eq!(bad_st, StatusCode::BAD_REQUEST);

    state.ingest.shutdown(Duration::from_secs(2)).await;
}
