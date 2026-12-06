#![forbid(unsafe_code)]
//! HTTP handlers for `/v1/sites/{site}/dashboards*` saved dashboards CRUD (`0.4.0`).

use axum::Json;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use rotameter_core::id::{DashboardId, SiteRef};
use rotameter_core::types::SavedDashboard;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::auth::{require_admin, require_read_site};
use crate::error::ApiError;
use crate::state::{AppState, fill_random, now_ms};

#[derive(Debug, Serialize)]
pub(crate) struct DashboardListResponse {
    dashboards: Vec<SavedDashboard>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateDashboardRequest {
    name: String,
    #[serde(default)]
    description: String,
    #[serde(default = "default_spec_object")]
    spec_json: Value,
}

#[derive(Debug, Deserialize)]
pub(crate) struct UpdateDashboardRequest {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    spec_json: Option<Value>,
}

fn default_spec_object() -> Value {
    Value::Object(serde_json::Map::new())
}

async fn resolve_admin_site(
    state: &AppState,
    headers: &HeaderMap,
    raw_site: &str,
    is_mutating: bool,
) -> Result<rotameter_core::types::Site, ApiError> {
    let auth = require_admin(state, headers, is_mutating).await?;
    let site_ref = SiteRef::parse(raw_site).map_err(ApiError::from)?;
    state
        .control_plane
        .resolve_site(auth.org_id, &site_ref)
        .await
        .map_err(ApiError::from)?
        .ok_or_else(|| ApiError::not_found("site_not_found", "unknown site identifier"))
}

pub(crate) async fn list_dashboards(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(raw_site): Path<String>,
) -> Result<Json<DashboardListResponse>, ApiError> {
    let site_ref = SiteRef::parse(&raw_site).map_err(ApiError::from)?;
    let (_, site) = require_read_site(&state, &headers, &site_ref, false).await?;
    let dashboards = state
        .control_plane
        .list_dashboards(site.site_id)
        .await
        .map_err(ApiError::from)?;
    Ok(Json(DashboardListResponse { dashboards }))
}

pub(crate) async fn create_dashboard(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(raw_site): Path<String>,
    Json(req): Json<CreateDashboardRequest>,
) -> Result<(StatusCode, Json<SavedDashboard>), ApiError> {
    let site = resolve_admin_site(&state, &headers, &raw_site, true).await?;
    let now = now_ms();
    let ts = u64::try_from(now.max(0)).unwrap_or(0);
    let dashboard_id =
        DashboardId::from_uuidv7_parts(ts, fill_random::<10>().map_err(ApiError::from)?);
    let dashboard = SavedDashboard {
        dashboard_id,
        site_id: site.site_id,
        name: req.name,
        description: req.description,
        spec_json: req.spec_json,
        created_at_ms: now,
        updated_at_ms: now,
    };
    dashboard.validate().map_err(ApiError::from)?;
    let saved = state
        .control_plane
        .upsert_dashboard(&dashboard)
        .await
        .map_err(ApiError::from)?;
    Ok((StatusCode::CREATED, Json(saved)))
}

pub(crate) async fn get_dashboard(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((raw_site, raw_dash)): Path<(String, String)>,
) -> Result<Json<SavedDashboard>, ApiError> {
    let site_ref = SiteRef::parse(&raw_site).map_err(ApiError::from)?;
    let (_, site) = require_read_site(&state, &headers, &site_ref, false).await?;
    let dash_id: DashboardId = raw_dash.parse().map_err(ApiError::from)?;
    let dashboard = state
        .control_plane
        .get_dashboard(site.site_id, dash_id)
        .await
        .map_err(ApiError::from)?
        .ok_or_else(|| {
            ApiError::not_found("dashboard_not_found", "unknown dashboard identifier")
        })?;
    Ok(Json(dashboard))
}

pub(crate) async fn put_dashboard(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((raw_site, raw_dash)): Path<(String, String)>,
    Json(req): Json<UpdateDashboardRequest>,
) -> Result<Json<SavedDashboard>, ApiError> {
    let site = resolve_admin_site(&state, &headers, &raw_site, true).await?;
    let dash_id: DashboardId = raw_dash.parse().map_err(ApiError::from)?;
    let existing = state
        .control_plane
        .get_dashboard(site.site_id, dash_id)
        .await
        .map_err(ApiError::from)?
        .ok_or_else(|| {
            ApiError::not_found("dashboard_not_found", "unknown dashboard identifier")
        })?;
    let updated = SavedDashboard {
        dashboard_id: existing.dashboard_id,
        site_id: existing.site_id,
        name: req.name.unwrap_or(existing.name),
        description: req.description.unwrap_or(existing.description),
        spec_json: req.spec_json.unwrap_or(existing.spec_json),
        created_at_ms: existing.created_at_ms,
        updated_at_ms: now_ms(),
    };
    updated.validate().map_err(ApiError::from)?;
    let saved = state
        .control_plane
        .upsert_dashboard(&updated)
        .await
        .map_err(ApiError::from)?;
    Ok(Json(saved))
}

pub(crate) async fn delete_dashboard(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((raw_site, raw_dash)): Path<(String, String)>,
) -> Result<StatusCode, ApiError> {
    let site = resolve_admin_site(&state, &headers, &raw_site, true).await?;
    let dash_id: DashboardId = raw_dash.parse().map_err(ApiError::from)?;
    let deleted = state
        .control_plane
        .delete_dashboard(site.site_id, dash_id)
        .await
        .map_err(ApiError::from)?;
    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(ApiError::not_found(
            "dashboard_not_found",
            "unknown dashboard identifier",
        ))
    }
}
