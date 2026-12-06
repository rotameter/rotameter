#![forbid(unsafe_code)]
//! HTTP handlers for `POST /v1/sites/{site}/{funnels,flows,attribution}` (`rm_rd_` / `rm_adm_`).

use axum::Json;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use rotameter_core::id::SiteRef;

use crate::auth::require_read_site;
use crate::error::ApiError;
use crate::handlers::analytics_wire::{
    WireAttributionRequest, WireAttributionResponse, WireFlowRequest, WireFlowResponse,
    WireFunnelRequest, WireFunnelResponse,
};
use crate::state::{AppState, now_ms};

pub(crate) async fn post_funnels(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(raw_site): Path<String>,
    Json(req): Json<WireFunnelRequest>,
) -> Result<Json<WireFunnelResponse>, ApiError> {
    let site_ref = SiteRef::parse(&raw_site).map_err(ApiError::from)?;
    let (_, site) = require_read_site(&state, &headers, &site_ref, false).await?;
    let spec = req.into_core(site_ref)?;
    spec.validate().map_err(ApiError::from)?;
    let result = state
        .analytics
        .query_funnel(&site, &spec, now_ms())
        .await
        .map_err(ApiError::from)?;
    Ok(Json(WireFunnelResponse::from(result)))
}

pub(crate) async fn post_flows(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(raw_site): Path<String>,
    Json(req): Json<WireFlowRequest>,
) -> Result<Json<WireFlowResponse>, ApiError> {
    let site_ref = SiteRef::parse(&raw_site).map_err(ApiError::from)?;
    let (_, site) = require_read_site(&state, &headers, &site_ref, false).await?;
    let spec = req.into_core(site_ref)?;
    spec.validate().map_err(ApiError::from)?;
    let result = state
        .analytics
        .query_flows(&site, &spec, now_ms())
        .await
        .map_err(ApiError::from)?;
    Ok(Json(WireFlowResponse::from(result)))
}

pub(crate) async fn post_attribution(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(raw_site): Path<String>,
    Json(req): Json<WireAttributionRequest>,
) -> Result<Json<WireAttributionResponse>, ApiError> {
    let site_ref = SiteRef::parse(&raw_site).map_err(ApiError::from)?;
    let (_, site) = require_read_site(&state, &headers, &site_ref, false).await?;
    let spec = req.into_core(site_ref)?;
    spec.validate().map_err(ApiError::from)?;
    let result = state
        .analytics
        .query_attribution(&site, &spec, now_ms())
        .await
        .map_err(ApiError::from)?;
    Ok(Json(WireAttributionResponse::from(result)))
}
