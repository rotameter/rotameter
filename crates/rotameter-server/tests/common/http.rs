#![forbid(unsafe_code)]
//! HTTP integration test harness helpers for `rotameter-server`.

use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use http_body_util::BodyExt;
use rotameter_server::{AppState, ServerConfig, ServerStores, build_router};
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};
use serde_json::Value;
use tower::ServiceExt;

use crate::common::TestStore;

#[allow(dead_code)]
pub(crate) async fn in_memory_app(bootstrap_admin_key: &str) -> (AppState, Router) {
    let Ok(sqlite) = SqliteStore::open_in_memory(SqliteConfig::default(), 1_700_000_000_000) else {
        std::process::abort()
    };
    let store = TestStore::new(sqlite);
    let Ok(state) = AppState::new(
        ServerStores::unified(store),
        &ServerConfig {
            bootstrap_admin_key: Some(bootstrap_admin_key.to_string()),
            ..ServerConfig::default()
        },
    )
    .await
    else {
        std::process::abort()
    };
    let app = build_router(state.clone());
    (state, app)
}

#[allow(dead_code)]
pub(crate) async fn request(
    app: &Router,
    method: Method,
    uri: &str,
    tok: Option<&str>,
    extra: &[(&str, &str)],
    body: Option<&Value>,
) -> (StatusCode, Vec<u8>) {
    let mut b = Request::builder().method(method).uri(uri);
    if let Some(t) = tok {
        b = b.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    for (k, v) in extra {
        b = b.header(*k, *v);
    }
    let built = match body {
        Some(j) => b
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(j.to_string())),
        None => b.body(Body::empty()),
    };
    let Ok(req) = built else {
        std::process::abort()
    };
    let Ok(resp) = app.clone().oneshot(req).await;
    let status = resp.status();
    let Ok(bytes) = resp.into_body().collect().await else {
        std::process::abort()
    };
    (status, bytes.to_bytes().to_vec())
}

#[allow(dead_code)]
pub(crate) fn as_json(bytes: &[u8]) -> Value {
    serde_json::from_slice(bytes).unwrap_or(Value::Null)
}
