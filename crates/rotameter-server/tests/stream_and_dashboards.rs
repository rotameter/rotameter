#![forbid(unsafe_code)]
//! Integration tests for `/v1/capabilities`, `GET /v1/sites/{site}/stream`, and dashboards CRUD.

mod common;

use std::time::Duration;

use axum::body::Body;
use axum::http::header::AUTHORIZATION;
use axum::http::{Method, Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::json;
use tower::ServiceExt;

use common::{as_json, in_memory_app, request};

async fn next_sse_chunk(body: &mut Body) -> Option<String> {
    let frame = tokio::time::timeout(Duration::from_secs(2), body.frame())
        .await
        .ok()??
        .ok()?;
    let bytes = frame.into_data().ok()?;
    Some(String::from_utf8_lossy(&bytes).to_string())
}

#[tokio::test]
#[allow(clippy::too_many_lines, clippy::unwrap_used)]
async fn sse_live_stream_and_saved_dashboards_work_end_to_end() {
    let admin = "rm_adm_stream_dash_test_token_123";
    let (state, app) = in_memory_app(admin).await;

    let (cap_st, cap_b) = request(&app, Method::GET, "/v1/capabilities", None, &[], None).await;
    assert_eq!(cap_st, StatusCode::OK);
    assert_eq!(as_json(&cap_b)["features"]["streams"], json!(true));

    let (site_st, site_b) = request(
        &app,
        Method::POST,
        "/v1/admin/sites",
        Some(admin),
        &[],
        Some(&json!({ "slug": "stream.dev" })),
    )
    .await;
    assert_eq!(site_st, StatusCode::CREATED);
    let site_id = as_json(&site_b)["site_id"]
        .as_str()
        .unwrap_or_default()
        .to_string();

    let (ing_st, ing_b) = request(
        &app,
        Method::POST,
        "/v1/admin/keys",
        Some(admin),
        &[],
        Some(&json!({ "scope": "ingest", "site_id": site_id, "label": "ingest" })),
    )
    .await;
    assert_eq!(ing_st, StatusCode::CREATED);
    let ingest_key = as_json(&ing_b)["token"]
        .as_str()
        .unwrap_or_default()
        .to_string();

    let (rd_st, rd_b) = request(
        &app,
        Method::POST,
        "/v1/admin/keys",
        Some(admin),
        &[],
        Some(&json!({ "scope": "read", "site_id": site_id, "label": "read" })),
    )
    .await;
    assert_eq!(rd_st, StatusCode::CREATED);
    let read_key = as_json(&rd_b)["token"]
        .as_str()
        .unwrap_or_default()
        .to_string();

    // Unauthenticated SSE request must fail.
    let (unauth_st, _) = request(
        &app,
        Method::GET,
        "/v1/sites/stream.dev/stream",
        None,
        &[],
        None,
    )
    .await;
    assert_eq!(unauth_st, StatusCode::UNAUTHORIZED);

    // Seed one committed event into the recent backfill ring buffer before connecting SSE.
    let (ev1_st, _) = request(
        &app,
        Method::POST,
        "/v1/events",
        Some(&ingest_key),
        &[("user-agent", "Mozilla/5.0 Chrome/131.0")],
        Some(&json!({
            "site_id": site_id,
            "url": "https://stream.dev/pricing",
            "event": "pageview"
        })),
    )
    .await;
    assert_eq!(ev1_st, StatusCode::ACCEPTED);
    state.ingest.flush_now().await;

    let sse_req = Request::builder()
        .method(Method::GET)
        .uri("/v1/sites/stream.dev/stream?backfill=10")
        .header(AUTHORIZATION, format!("Bearer {read_key}"))
        .body(Body::empty())
        .unwrap();
    let sse_resp = app.clone().oneshot(sse_req).await.unwrap();
    assert_eq!(sse_resp.status(), StatusCode::OK);
    let mut body = sse_resp.into_body();

    let ready_frame = next_sse_chunk(&mut body).await.unwrap_or_default();
    assert!(ready_frame.contains("event: ready"), "{ready_frame}");

    let backfill_frame = next_sse_chunk(&mut body).await.unwrap_or_default();
    assert!(backfill_frame.contains("event: event"), "{backfill_frame}");
    assert!(
        backfill_frame.contains("\"backfill\":true"),
        "{backfill_frame}"
    );
    assert!(backfill_frame.contains("\"/pricing\""), "{backfill_frame}");
    assert!(!backfill_frame.contains("visitor_id"));
    assert!(!backfill_frame.contains("session_id"));

    // Emit a live event after subscribing and verify it arrives without backfill flag.
    let (ev2_st, _) = request(
        &app,
        Method::POST,
        "/v1/events",
        Some(&ingest_key),
        &[("user-agent", "Mozilla/5.0 Chrome/131.0")],
        Some(&json!({
            "site_id": site_id,
            "url": "https://stream.dev/checkout",
            "event": "purchase",
            "props": { "plan": "pro" }
        })),
    )
    .await;
    assert_eq!(ev2_st, StatusCode::ACCEPTED);
    state.ingest.flush_now().await;

    let live_frame = next_sse_chunk(&mut body).await.unwrap_or_default();
    assert!(live_frame.contains("\"backfill\":false"), "{live_frame}");
    assert!(live_frame.contains("\"purchase\""), "{live_frame}");
    assert!(live_frame.contains("\"plan\":\"pro\""), "{live_frame}");
    drop(body);

    // Saved dashboards CRUD & RBAC.
    let (ro_create, _) = request(
        &app,
        Method::POST,
        "/v1/sites/stream.dev/dashboards",
        Some(&read_key),
        &[],
        Some(&json!({ "name": "Blocked", "spec_json": {} })),
    )
    .await;
    assert_eq!(ro_create, StatusCode::FORBIDDEN);

    let (c_st, c_b) = request(
        &app,
        Method::POST,
        "/v1/sites/stream.dev/dashboards",
        Some(admin),
        &[],
        Some(&json!({
            "name": "Executive Funnels",
            "description": "Primary conversion KPIs",
            "spec_json": { "panels": [{ "type": "funnel" }] }
        })),
    )
    .await;
    assert_eq!(c_st, StatusCode::CREATED);
    let created = as_json(&c_b);
    let dash_id = created["dashboard_id"].as_str().unwrap().to_string();
    let created_at = created["created_at_ms"].as_i64().unwrap();

    let (l_st, l_b) = request(
        &app,
        Method::GET,
        "/v1/sites/stream.dev/dashboards",
        Some(&read_key),
        &[],
        None,
    )
    .await;
    assert_eq!(l_st, StatusCode::OK);
    assert_eq!(
        as_json(&l_b)["dashboards"].as_array().map(Vec::len),
        Some(1)
    );

    let (u_st, u_b) = request(
        &app,
        Method::PUT,
        &format!("/v1/sites/stream.dev/dashboards/{dash_id}"),
        Some(admin),
        &[],
        Some(&json!({ "name": "Updated Funnels" })),
    )
    .await;
    assert_eq!(u_st, StatusCode::OK);
    let updated = as_json(&u_b);
    assert_eq!(updated["name"], json!("Updated Funnels"));
    assert_eq!(updated["created_at_ms"].as_i64(), Some(created_at));

    let (d_st, _) = request(
        &app,
        Method::DELETE,
        &format!("/v1/sites/stream.dev/dashboards/{dash_id}"),
        Some(admin),
        &[],
        None,
    )
    .await;
    assert_eq!(d_st, StatusCode::NO_CONTENT);

    let (missing_st, _) = request(
        &app,
        Method::GET,
        &format!("/v1/sites/stream.dev/dashboards/{dash_id}"),
        Some(&read_key),
        &[],
        None,
    )
    .await;
    assert_eq!(missing_st, StatusCode::NOT_FOUND);
}
