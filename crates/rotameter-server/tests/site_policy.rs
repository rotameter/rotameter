#![forbid(unsafe_code)]
//! Integration tests for `GET /v1/sites/{site}/policy` auth, caching, and `respect_dnt` ingest.

mod common;

use std::time::Duration;

use axum::body::Body;
use axum::http::header::{AUTHORIZATION, CACHE_CONTROL, ETAG, IF_NONE_MATCH, VARY};
use axum::http::{HeaderMap, Method, Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

use common::{as_json, in_memory_app, request};

async fn raw_get(
    app: &axum::Router,
    uri: &str,
    tok: Option<&str>,
    if_none_match: Option<&str>,
) -> (StatusCode, HeaderMap, Vec<u8>) {
    let mut b = Request::builder().method(Method::GET).uri(uri);
    if let Some(t) = tok {
        b = b.header(AUTHORIZATION, format!("Bearer {t}"));
    }
    if let Some(etag) = if_none_match {
        b = b.header(IF_NONE_MATCH, etag);
    }
    let Ok(req) = b.body(Body::empty()) else {
        std::process::abort();
    };
    let Ok(resp) = app.clone().oneshot(req).await;
    let status = resp.status();
    let headers = resp.headers().clone();
    let Ok(collected) = resp.into_body().collect().await else {
        std::process::abort();
    };
    (status, headers, collected.to_bytes().to_vec())
}

async fn create_site(app: &axum::Router, admin: &str, payload: &Value) -> String {
    let (_, sb) = request(
        app,
        Method::POST,
        "/v1/admin/sites",
        Some(admin),
        &[],
        Some(payload),
    )
    .await;
    as_json(&sb)["site_id"]
        .as_str()
        .unwrap_or_default()
        .to_string()
}

async fn mint_key(app: &axum::Router, admin: &str, scope: &str, site: &str) -> String {
    let payload = json!({ "scope": scope, "site": site, "label": scope });
    let (_, body) = request(
        app,
        Method::POST,
        "/v1/admin/keys",
        Some(admin),
        &[],
        Some(&payload),
    )
    .await;
    as_json(&body)["token"]
        .as_str()
        .unwrap_or_default()
        .to_string()
}

#[tokio::test]
async fn policy_auth_anti_enumeration_and_caching() {
    let admin = "rm_adm_policy_test_token_1234";
    let (state, app) = in_memory_app(admin).await;

    let site_id = create_site(
        &app,
        admin,
        &json!({ "slug": "private.dev", "respect_gpc": true, "respect_dnt": true, "raw_retention_days": 90 }),
    )
    .await;
    let other_id = create_site(&app, admin, &json!({ "slug": "other.dev" })).await;

    let ing = mint_key(&app, admin, "ingest", &site_id).await;
    let rd = mint_key(&app, admin, "read", &site_id).await;
    let foreign_ing = mint_key(&app, admin, "ingest", &other_id).await;
    let foreign_read = mint_key(&app, admin, "read", &other_id).await;

    // Identical 401 for unknown slug and private site prevents slug enumeration.
    let (st_missing, _, b_missing) =
        raw_get(&app, "/v1/sites/missing.dev/policy", None, None).await;
    let (st_priv, _, b_priv) = raw_get(&app, "/v1/sites/private.dev/policy", None, None).await;
    assert_eq!(st_missing, StatusCode::UNAUTHORIZED);
    assert_eq!(st_priv, StatusCode::UNAUTHORIZED);
    assert_eq!(as_json(&b_missing), as_json(&b_priv));

    // Wrong-site rm_ing_ and rm_rd_ are rejected with 403.
    let (st_f_ing, _, _) = raw_get(
        &app,
        "/v1/sites/private.dev/policy",
        Some(&foreign_ing),
        None,
    )
    .await;
    let (st_f_read, _, _) = raw_get(
        &app,
        "/v1/sites/private.dev/policy",
        Some(&foreign_read),
        None,
    )
    .await;
    assert_eq!(st_f_ing, StatusCode::FORBIDDEN);
    assert_eq!(st_f_read, StatusCode::FORBIDDEN);

    for tok in [ing.as_str(), rd.as_str(), admin] {
        let (st, hdrs, body) = raw_get(&app, "/v1/sites/private.dev/policy", Some(tok), None).await;
        assert_eq!(st, StatusCode::OK);
        let parsed: Value = as_json(&body);
        assert_eq!(parsed["site_id"], site_id);
        assert_eq!(parsed["slug"], "private.dev");
        assert_eq!(parsed["cookieless"], true);
        assert_eq!(parsed["stores_raw_ip"], false);
        assert_eq!(parsed["respect_gpc"], true);
        assert_eq!(parsed["respect_dnt"], true);
        assert_eq!(parsed["salt_rotation"], "daily");
        assert_eq!(parsed["raw_retention_days"], 90);
        assert_eq!(
            parsed["features"],
            json!({ "heatmaps": false, "replay": false })
        );
        assert_eq!(
            hdrs.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()),
            Some("private, max-age=60, stale-while-revalidate=300")
        );
        assert!(hdrs.contains_key(VARY));
        let etag = hdrs
            .get(ETAG)
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default()
            .to_string();
        assert_ne!(etag, "");
        let (st_304, hdrs_304, b_304) =
            raw_get(&app, "/v1/sites/private.dev/policy", Some(tok), Some(&etag)).await;
        assert_eq!(st_304, StatusCode::NOT_MODIFIED);
        assert_eq!(b_304, [] as [u8; 0]);
        assert_eq!(
            hdrs_304.get(ETAG).and_then(|v| v.to_str().ok()),
            Some(etag.as_str())
        );
    }

    let (put_st, _) = request(
        &app,
        Method::PUT,
        "/v1/admin/sites/private.dev",
        Some(admin),
        &[],
        Some(&json!({ "expose_public_policy": true })),
    )
    .await;
    assert_eq!(put_st, StatusCode::OK);

    let (st_pub, hdrs_pub, _) = raw_get(&app, "/v1/sites/private.dev/policy", None, None).await;
    assert_eq!(st_pub, StatusCode::OK);
    assert_eq!(
        hdrs_pub.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()),
        Some("public, max-age=60, stale-while-revalidate=300")
    );
    assert!(!hdrs_pub.contains_key(VARY));
    let etag_pub = hdrs_pub
        .get(ETAG)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    assert_ne!(etag_pub, "");
    let (st_pub_304, _, _) =
        raw_get(&app, "/v1/sites/private.dev/policy", None, Some(etag_pub)).await;
    assert_eq!(st_pub_304, StatusCode::NOT_MODIFIED);

    state.ingest.shutdown(Duration::from_secs(2)).await;
}

#[tokio::test]
async fn respect_dnt_drops_events_only_when_enabled() {
    let admin = "rm_adm_dnt_test_token_1234";
    let (state, app) = in_memory_app(admin).await;

    let id_on = create_site(
        &app,
        admin,
        &json!({ "slug": "dnt-on.dev", "respect_dnt": true }),
    )
    .await;
    let id_off = create_site(
        &app,
        admin,
        &json!({ "slug": "dnt-off.dev", "respect_dnt": false }),
    )
    .await;

    let (st1, b1) = request(
        &app,
        Method::POST,
        "/v1/events",
        None,
        &[("user-agent", "Mozilla/5.0 Chrome/131.0"), ("dnt", "1")],
        Some(&json!({ "site_id": id_on, "url": "https://dnt-on.dev/" })),
    )
    .await;
    assert_eq!(
        (st1, as_json(&b1)["accepted"].as_u64()),
        (StatusCode::ACCEPTED, Some(0))
    );

    let (st2, b2) = request(
        &app,
        Method::POST,
        "/v1/events",
        None,
        &[("user-agent", "Mozilla/5.0 Chrome/131.0"), ("dnt", "1")],
        Some(&json!({ "site_id": id_off, "url": "https://dnt-off.dev/" })),
    )
    .await;
    assert_eq!(
        (st2, as_json(&b2)["accepted"].as_u64()),
        (StatusCode::ACCEPTED, Some(1))
    );

    state.ingest.shutdown(Duration::from_secs(2)).await;
}
