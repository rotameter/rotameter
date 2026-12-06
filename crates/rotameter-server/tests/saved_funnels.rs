#![forbid(unsafe_code)]
//! Integration tests for `/v1/sites/{site}/saved-funnels*` CRUD and RBAC.

mod common;

use axum::http::{Method, StatusCode};
use common::{as_json, in_memory_app, request};
use serde_json::json;

async fn setup_site_and_read_key(app: &axum::Router, admin: &str) -> String {
    let (site_st, site_b) = request(
        app,
        Method::POST,
        "/v1/admin/sites",
        Some(admin),
        &[],
        Some(&json!({ "slug": "funnels.dev", "display_name": "Funnels Dev" })),
    )
    .await;
    assert_eq!(site_st, StatusCode::CREATED);
    let site_id = as_json(&site_b)["site_id"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    assert_ne!(site_id, "");

    let (rk_st, rk_b) = request(
        app,
        Method::POST,
        "/v1/admin/keys",
        Some(admin),
        &[],
        Some(&json!({ "site_id": site_id, "scope": "read", "label": "reader" })),
    )
    .await;
    assert_eq!(rk_st, StatusCode::CREATED);
    let token = as_json(&rk_b)["token"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    assert_ne!(token, "");
    token
}

#[tokio::test]
async fn saved_funnels_crud_and_rbac_flow() {
    let admin = "rm_adm_saved_funnels_test";
    let (_state, app) = in_memory_app(admin).await;
    let read_key = setup_site_and_read_key(&app, admin).await;

    // Read-only key cannot mutate saved funnels.
    let (ro_create, _) = request(
        &app,
        Method::POST,
        "/v1/sites/funnels.dev/saved-funnels",
        Some(&read_key),
        &[],
        Some(&json!({ "name": "Blocked", "spec_json": {} })),
    )
    .await;
    assert_eq!(ro_create, StatusCode::FORBIDDEN);

    let (c_st, c_b) = request(
        &app,
        Method::POST,
        "/v1/sites/funnels.dev/saved-funnels",
        Some(admin),
        &[],
        Some(&json!({
            "name": "SaaS Pricing to Purchase",
            "description": "Core revenue conversion funnel",
            "spec_json": {
                "order": "ordered",
                "scope": "session",
                "steps": [
                    { "label": "Landing", "event_name": "pageview", "path_eq": "/" },
                    { "label": "Pricing", "event_name": "pageview", "path_eq": "/pricing" },
                    { "label": "Purchase", "event_name": "purchase" }
                ]
            }
        })),
    )
    .await;
    assert_eq!(c_st, StatusCode::CREATED);
    let created = as_json(&c_b);
    let funnel_id = created["funnel_id"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    assert!(funnel_id.starts_with("fun_"), "{funnel_id}");
    let created_at = created["created_at_ms"].as_i64().unwrap_or_default();

    let (l_st, l_b) = request(
        &app,
        Method::GET,
        "/v1/sites/funnels.dev/saved-funnels",
        Some(&read_key),
        &[],
        None,
    )
    .await;
    assert_eq!(l_st, StatusCode::OK);
    assert_eq!(as_json(&l_b)["funnels"].as_array().map(Vec::len), Some(1));

    let (u_st, u_b) = request(
        &app,
        Method::PUT,
        &format!("/v1/sites/funnels.dev/saved-funnels/{funnel_id}"),
        Some(admin),
        &[],
        Some(&json!({ "name": "Updated Checkout Funnel" })),
    )
    .await;
    assert_eq!(u_st, StatusCode::OK);
    let updated = as_json(&u_b);
    assert_eq!(updated["name"], json!("Updated Checkout Funnel"));
    assert_eq!(updated["created_at_ms"].as_i64(), Some(created_at));

    let (d_st, _) = request(
        &app,
        Method::DELETE,
        &format!("/v1/sites/funnels.dev/saved-funnels/{funnel_id}"),
        Some(admin),
        &[],
        None,
    )
    .await;
    assert_eq!(d_st, StatusCode::NO_CONTENT);

    let (missing_st, _) = request(
        &app,
        Method::GET,
        &format!("/v1/sites/funnels.dev/saved-funnels/{funnel_id}"),
        Some(&read_key),
        &[],
        None,
    )
    .await;
    assert_eq!(missing_st, StatusCode::NOT_FOUND);
}
