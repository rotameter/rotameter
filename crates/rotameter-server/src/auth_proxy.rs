#![forbid(unsafe_code)]
//! Reverse-proxy operator authentication (`CF Access` JWT/email and generic trusted headers).

use axum::http::HeaderMap;
use serde_json::Value;

use crate::auth_codec::{ct_eq, decode_jwt_payload};
use crate::error::ApiError;
use crate::state::AppState;

const PROXY_SECRET_HEADER: &str = "x-rotameter-proxy-secret";

/// Extracts an authenticated operator subject from Cloudflare Access headers/JWT.
pub(crate) fn extract_cf_access_subject(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<Option<String>, ApiError> {
    let email = headers
        .get("cf-access-authenticated-user-email")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);
    let jwt = headers
        .get("cf-access-jwt-assertion")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty());

    if let Some(token) = jwt {
        let claims = decode_jwt_payload(token)?;
        if let Some(expected_aud) = state.operator_auth.cf_access_aud.as_deref() {
            let aud_ok = match claims.get("aud") {
                Some(Value::String(s)) => s == expected_aud,
                Some(Value::Array(arr)) => arr.iter().any(|v| v.as_str() == Some(expected_aud)),
                _ => false,
            };
            if !aud_ok {
                return Err(ApiError::unauthorized("CF Access JWT audience mismatch"));
            }
        }
        if let Some(expected_iss) = state.operator_auth.cf_access_team_domain.as_deref() {
            let iss = claims
                .get("iss")
                .and_then(Value::as_str)
                .unwrap_or_default();
            if iss.trim_end_matches('/') != expected_iss.trim_end_matches('/') {
                return Err(ApiError::unauthorized("CF Access JWT issuer mismatch"));
            }
        }
        let claim_str = |k: &str| {
            claims
                .get(k)
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
        };
        let jwt_sub = claim_str("email")
            .or_else(|| claim_str("sub"))
            .map(ToString::to_string);
        return Ok(email.or(jwt_sub));
    }
    if state.operator_auth.cf_access_aud.is_some()
        || state.operator_auth.cf_access_team_domain.is_some()
    {
        return Ok(None);
    }
    Ok(email)
}

/// Extracts an authenticated operator subject from a configured trusted proxy header.
///
/// When `trusted_auth_secret` is configured, the request must also include a matching
/// `X-Rotameter-Proxy-Secret` header verified in constant time.
pub(crate) fn extract_trusted_proxy_subject(
    state: &AppState,
    headers: &HeaderMap,
) -> Option<String> {
    let header_name = state.operator_auth.trusted_auth_header.as_deref()?;
    if let Some(expected_secret) = state.operator_auth.trusted_auth_secret.as_deref() {
        let provided = headers.get(PROXY_SECRET_HEADER)?.to_str().ok()?.trim();
        if !ct_eq(provided.as_bytes(), expected_secret.as_bytes()) {
            return None;
        }
    }
    headers
        .get(header_name)
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
}
