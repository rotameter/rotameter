#![forbid(unsafe_code)]
//! Integration tests for cloud/self-host seams: `unix://` bind, trusted-proxy auth, and `--max-sites`.

mod common;

use std::error::Error;
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use http_body_util::BodyExt;
use rotameter_server::{AppState, OperatorAuthConfig, ServerConfig, ServerStores, build_router};
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::common::{TestStore, as_json};

const ADMIN_KEY: &str = "rm_adm_0123456789abcdef0123456789abcdef";

async fn build_app(mut cfg: ServerConfig) -> Result<Router, Box<dyn Error>> {
    let sqlite = SqliteStore::open_in_memory(SqliteConfig::default(), 1_700_000_000_000)?;
    cfg.bootstrap_admin_key = Some(ADMIN_KEY.to_string());
    let store = TestStore::new(sqlite);
    let state = AppState::new(ServerStores::unified(Arc::clone(&store)), &cfg).await?;
    Ok(build_router(state))
}

async fn send(
    app: &Router,
    method: Method,
    uri: &str,
    headers: &[(&str, &str)],
    body: Option<Value>,
) -> Result<(StatusCode, Vec<u8>), Box<dyn Error>> {
    let mut b = Request::builder().method(method).uri(uri);
    for (k, v) in headers {
        b = b.header(*k, *v);
    }
    let req = match body {
        Some(v) => b
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(v.to_string()))?,
        None => b.body(Body::empty())?,
    };
    let resp = app.clone().oneshot(req).await?;
    let status = resp.status();
    let bytes = resp.into_body().collect().await?.to_bytes().to_vec();
    Ok((status, bytes))
}

#[tokio::test]
async fn trusted_proxy_header_auth_and_secret_enforcement() -> Result<(), Box<dyn Error>> {
    let cfg = ServerConfig {
        self_site_enabled: false,
        operator_auth: OperatorAuthConfig {
            trusted_auth_header: Some("X-Remote-User".to_string()),
            trusted_auth_secret: Some("top-secret-proxy-token".to_string()),
            ..OperatorAuthConfig::default()
        },
        ..ServerConfig::default()
    };
    let app = build_app(cfg).await?;

    let (status_cap, cap_bytes) = send(&app, Method::GET, "/v1/capabilities", &[], None).await?;
    assert_eq!(status_cap, StatusCode::OK);
    let cap: Value = serde_json::from_slice(&cap_bytes)?;
    assert!(
        cap["auth_methods"]
            .as_array()
            .is_some_and(|arr| arr.iter().any(|v| v == "trusted_proxy"))
    );

    let (status_no_secret, _) = send(
        &app,
        Method::GET,
        "/v1/auth/me",
        &[("x-remote-user", "alice@rotameter.io")],
        None,
    )
    .await?;
    assert_eq!(status_no_secret, StatusCode::UNAUTHORIZED);

    let (status_bad_secret, _) = send(
        &app,
        Method::GET,
        "/v1/auth/me",
        &[
            ("x-remote-user", "alice@rotameter.io"),
            ("x-rotameter-proxy-secret", "wrong"),
        ],
        None,
    )
    .await?;
    assert_eq!(status_bad_secret, StatusCode::UNAUTHORIZED);

    let (status_ok, ok_bytes) = send(
        &app,
        Method::GET,
        "/v1/auth/me",
        &[
            ("x-remote-user", "alice@rotameter.io"),
            ("x-rotameter-proxy-secret", "top-secret-proxy-token"),
        ],
        None,
    )
    .await?;
    assert_eq!(status_ok, StatusCode::OK);
    let me: Value = serde_json::from_slice(&ok_bytes)?;
    assert_eq!(me["method"], "trusted_proxy");
    assert_eq!(me["subject"], "alice@rotameter.io");
    Ok(())
}

#[tokio::test]
async fn max_sites_enforces_limit_on_create_and_put() -> Result<(), Box<dyn Error>> {
    let cfg = ServerConfig {
        self_site_enabled: true,
        max_sites: Some(1),
        ..ServerConfig::default()
    };
    let app = build_app(cfg).await?;
    let auth_hdr = (
        "authorization",
        "Bearer rm_adm_0123456789abcdef0123456789abcdef",
    );

    let (st1, _) = send(
        &app,
        Method::POST,
        "/v1/admin/sites",
        &[auth_hdr],
        Some(json!({ "slug": "alpha.example" })),
    )
    .await?;
    assert_eq!(st1, StatusCode::CREATED);

    let (st_put_ok, _) = send(
        &app,
        Method::PUT,
        "/v1/admin/sites/alpha.example",
        &[auth_hdr],
        Some(json!({ "display_name": "Alpha Updated" })),
    )
    .await?;
    assert_eq!(st_put_ok, StatusCode::OK);

    let (st2, body2) = send(
        &app,
        Method::POST,
        "/v1/admin/sites",
        &[auth_hdr],
        Some(json!({ "slug": "beta.example" })),
    )
    .await?;
    assert_eq!(st2, StatusCode::FORBIDDEN);
    assert_eq!(as_json(&body2)["error"]["code"], "site_limit_reached");

    let (st_put_2, body_put_2) = send(
        &app,
        Method::PUT,
        "/v1/admin/sites/beta.example",
        &[auth_hdr],
        Some(json!({ "display_name": "Beta" })),
    )
    .await?;
    assert_eq!(st_put_2, StatusCode::FORBIDDEN);
    assert_eq!(as_json(&body_put_2)["error"]["code"], "site_limit_reached");
    Ok(())
}

#[cfg(unix)]
#[tokio::test]
async fn serve_binds_and_serves_unix_socket() -> Result<(), Box<dyn Error>> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let dir = tempfile::tempdir()?;
    let sock_path = dir.path().join("rotameter.sock");
    let sqlite = SqliteStore::open_in_memory(SqliteConfig::default(), 1_700_000_000_000)?;
    let store = TestStore::new(sqlite);
    let cfg = ServerConfig {
        bind_unix: Some(sock_path.clone()),
        self_site_enabled: false,
        ..ServerConfig::default()
    };

    let handle = tokio::spawn(async move {
        let _ = rotameter_server::serve(cfg, ServerStores::unified(store)).await;
    });

    let mut stream = None;
    for _ in 0..50 {
        if let Ok(s) = tokio::net::UnixStream::connect(&sock_path).await {
            stream = Some(s);
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    let mut stream = stream.ok_or("unix socket server did not accept connections in time")?;
    stream
        .write_all(b"GET /v1/health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .await?;
    let mut resp = String::new();
    stream.read_to_string(&mut resp).await?;
    assert!(resp.starts_with("HTTP/1.1 200 OK"));
    assert!(resp.contains("\"status\":\"ok\""));

    handle.abort();
    Ok(())
}
