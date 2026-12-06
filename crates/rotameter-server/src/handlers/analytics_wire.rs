#![forbid(unsafe_code)]
//! Wire JSON request/response DTOs for `/v1/sites/{site}/{funnels,flows,attribution}`.

use rotameter_core::analytics::{
    AttributionModel, AttributionResult, AttributionRow, AttributionSpec, FlowDirection, FlowLink,
    FlowNode, FlowResult, FlowSpec, FunnelOrder, FunnelResult, FunnelScope, FunnelSpec, FunnelStep,
    FunnelStepResult,
};
use rotameter_core::id::{SiteId, SiteRef};
use rotameter_core::query::{Dimension, FilterExpr, QueryFilter};
use serde::{Deserialize, Serialize};

use crate::error::ApiError;
use crate::handlers::query_wire::{WireTimeRange, WireWindow};
use crate::state::format_rfc3339;

#[derive(Deserialize)]
pub(crate) struct WireFunnelRequest {
    range: WireTimeRange,
    steps: Vec<FunnelStep>,
    #[serde(default)]
    order: FunnelOrder,
    #[serde(default)]
    scope: FunnelScope,
    window_secs: Option<u64>,
    #[serde(default)]
    filters: Vec<QueryFilter>,
    filter_expr: Option<FilterExpr>,
}

impl WireFunnelRequest {
    pub(crate) fn into_core(self, site_id: SiteRef) -> Result<FunnelSpec, ApiError> {
        Ok(FunnelSpec {
            site_id,
            range: super::query_wire::WireQueryRequest::range_to_core(self.range)?,
            steps: self.steps,
            order: self.order,
            scope: self.scope,
            window_secs: self.window_secs,
            filters: self.filters,
            filter_expr: self.filter_expr,
        })
    }
}

#[derive(Serialize)]
pub(crate) struct WireFunnelResponse {
    site_id: SiteId,
    slug: String,
    timezone: String,
    window: WireWindow,
    order: FunnelOrder,
    scope: FunnelScope,
    steps: Vec<FunnelStepResult>,
    overall_conversion_rate: f64,
    query_ms: f64,
}

impl From<FunnelResult> for WireFunnelResponse {
    fn from(r: FunnelResult) -> Self {
        Self {
            site_id: r.site_id,
            slug: r.slug,
            timezone: r.timezone,
            window: WireWindow {
                from: format_rfc3339(r.window_from_ms),
                to: format_rfc3339(r.window_to_ms),
            },
            order: r.order,
            scope: r.scope,
            steps: r.steps,
            overall_conversion_rate: r.overall_conversion_rate,
            query_ms: r.query_ms,
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct WireFlowRequest {
    range: WireTimeRange,
    #[serde(default)]
    direction: FlowDirection,
    anchor_path: Option<String>,
    #[serde(default = "default_flow_steps")]
    max_steps: u8,
    #[serde(default = "default_top_nodes")]
    top_nodes_per_step: u16,
    #[serde(default)]
    filters: Vec<QueryFilter>,
    filter_expr: Option<FilterExpr>,
}

const fn default_flow_steps() -> u8 {
    4
}
const fn default_top_nodes() -> u16 {
    8
}

impl WireFlowRequest {
    pub(crate) fn into_core(self, site_id: SiteRef) -> Result<FlowSpec, ApiError> {
        Ok(FlowSpec {
            site_id,
            range: super::query_wire::WireQueryRequest::range_to_core(self.range)?,
            direction: self.direction,
            anchor_path: self.anchor_path,
            max_steps: self.max_steps,
            top_nodes_per_step: self.top_nodes_per_step,
            filters: self.filters,
            filter_expr: self.filter_expr,
        })
    }
}

#[derive(Serialize)]
pub(crate) struct WireFlowResponse {
    site_id: SiteId,
    slug: String,
    timezone: String,
    window: WireWindow,
    direction: FlowDirection,
    max_steps: u8,
    nodes: Vec<FlowNode>,
    links: Vec<FlowLink>,
    query_ms: f64,
}

impl From<FlowResult> for WireFlowResponse {
    fn from(r: FlowResult) -> Self {
        Self {
            site_id: r.site_id,
            slug: r.slug,
            timezone: r.timezone,
            window: WireWindow {
                from: format_rfc3339(r.window_from_ms),
                to: format_rfc3339(r.window_to_ms),
            },
            direction: r.direction,
            max_steps: r.max_steps,
            nodes: r.nodes,
            links: r.links,
            query_ms: r.query_ms,
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct WireAttributionRequest {
    range: WireTimeRange,
    goal_event: String,
    goal_path_prefix: Option<String>,
    revenue_prop: Option<String>,
    #[serde(default)]
    model: AttributionModel,
    #[serde(default = "default_attr_dim")]
    dimension: Dimension,
    #[serde(default)]
    filters: Vec<QueryFilter>,
    filter_expr: Option<FilterExpr>,
    #[serde(default = "default_attr_limit")]
    limit: u32,
}

const fn default_attr_dim() -> Dimension {
    Dimension::Channel
}
const fn default_attr_limit() -> u32 {
    20
}

impl WireAttributionRequest {
    pub(crate) fn into_core(self, site_id: SiteRef) -> Result<AttributionSpec, ApiError> {
        Ok(AttributionSpec {
            site_id,
            range: super::query_wire::WireQueryRequest::range_to_core(self.range)?,
            goal_event: self.goal_event,
            goal_path_prefix: self.goal_path_prefix,
            revenue_prop: self.revenue_prop,
            model: self.model,
            dimension: self.dimension,
            filters: self.filters,
            filter_expr: self.filter_expr,
            limit: self.limit,
        })
    }
}

#[derive(Serialize)]
pub(crate) struct WireAttributionResponse {
    site_id: SiteId,
    slug: String,
    timezone: String,
    window: WireWindow,
    goal_event: String,
    model: AttributionModel,
    dimension: Dimension,
    total_conversions: u64,
    total_converting_visitors: u64,
    total_revenue: f64,
    rows: Vec<AttributionRow>,
    query_ms: f64,
}

impl From<AttributionResult> for WireAttributionResponse {
    fn from(r: AttributionResult) -> Self {
        Self {
            site_id: r.site_id,
            slug: r.slug,
            timezone: r.timezone,
            window: WireWindow {
                from: format_rfc3339(r.window_from_ms),
                to: format_rfc3339(r.window_to_ms),
            },
            goal_event: r.goal_event,
            model: r.model,
            dimension: r.dimension,
            total_conversions: r.total_conversions,
            total_converting_visitors: r.total_converting_visitors,
            total_revenue: r.total_revenue,
            rows: r.rows,
            query_ms: r.query_ms,
        }
    }
}
