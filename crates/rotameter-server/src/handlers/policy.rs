#![forbid(unsafe_code)]
//! Cacheable read-only site privacy and feature manifest (`GET /v1/sites/{site}/policy`).

use std::fmt::Write;

use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, ETAG, IF_NONE_MATCH, VARY};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::Response;
use hmac_sha256::Hash;
use rotameter_core::id::SiteRef;
use rotameter_core::types::{KeyScope, Site, SitePolicy};

use crate::auth::extract_operator_auth;
use crate::error::ApiError;
use crate::state::AppState;

const PUBLIC_CACHE_CONTROL: &str = "public, max-age=60, stale-while-revalidate=300";
const PRIVATE_CACHE_CONTROL: &str = "private, max-age=60, stale-while-revalidate=300";

pub(crate) async fn get_site_policy(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(raw_site): Path<String>,
) -> Result<Response, ApiError> {
    let site_ref = SiteRef::parse(&raw_site).map_err(ApiError::from)?;
    let ident = extract_operator_auth(&state, &headers, false).await?;

    let site = if let Some(ident) = ident {
        let site = state
            .control_plane
            .resolve_site(ident.auth.org_id, &site_ref)
            .await
            .map_err(ApiError::from)?
            .ok_or_else(|| ApiError::not_found("site_not_found", "unknown site identifier"))?;
        if matches!(ident.auth.scope, KeyScope::Ingest | KeyScope::Read)
            && ident.auth.site_id != Some(site.site_id)
        {
            return Err(ApiError::forbidden(
                "site_scope_mismatch",
                "key is not scoped to the requested site",
            ));
        }
        site
    } else {
        let candidate = state
            .control_plane
            .resolve_site(state.default_org_id, &site_ref)
            .await
            .map_err(ApiError::from)?;
        // Return an identical 401 for unknown slugs and private sites to prevent slug enumeration.
        match candidate {
            Some(site) if site.expose_public_policy => site,
            _ => {
                return Err(ApiError::unauthorized(
                    "authentication required or public site policy disabled",
                ));
            }
        }
    };

    build_policy_response(&site, &headers)
}

fn build_policy_response(site: &Site, headers: &HeaderMap) -> Result<Response, ApiError> {
    let policy = SitePolicy::from_site(site);
    let body = serde_json::to_vec(&policy)
        .map_err(|err| ApiError::internal(format!("failed to serialize site policy: {err}")))?;
    let etag = compute_etag(&body);
    let cache_control = if site.expose_public_policy {
        PUBLIC_CACHE_CONTROL
    } else {
        PRIVATE_CACHE_CONTROL
    };

    let status = if matches_if_none_match(headers, &etag) {
        StatusCode::NOT_MODIFIED
    } else {
        StatusCode::OK
    };

    let mut builder = Response::builder()
        .status(status)
        .header(ETAG, etag)
        .header(CACHE_CONTROL, cache_control);

    if !site.expose_public_policy {
        builder = builder.header(VARY, HeaderValue::from_static("Authorization, Cookie"));
    }

    if status == StatusCode::NOT_MODIFIED {
        builder
            .body(Body::empty())
            .map_err(|err| ApiError::internal(format!("failed to build response: {err}")))
    } else {
        builder
            .header(CONTENT_TYPE, HeaderValue::from_static("application/json"))
            .body(Body::from(body))
            .map_err(|err| ApiError::internal(format!("failed to build response: {err}")))
    }
}

fn compute_etag(body: &[u8]) -> String {
    let digest = Hash::hash(body);
    let mut hex = String::with_capacity(18);
    hex.push('"');
    for byte in &digest[..8] {
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex.push('"');
    hex
}

fn matches_if_none_match(headers: &HeaderMap, etag: &str) -> bool {
    let Some(raw) = headers.get(IF_NONE_MATCH).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let trimmed = raw.trim();
    if trimmed == "*" {
        return true;
    }
    trimmed.split(',').any(|candidate| {
        let normalized = candidate
            .trim()
            .strip_prefix("W/")
            .unwrap_or(candidate.trim());
        normalized == etag
    })
}
