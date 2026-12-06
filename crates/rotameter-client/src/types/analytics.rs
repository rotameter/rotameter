#![forbid(unsafe_code)]
//! Wire DTOs for `/v1/sites/{site}/{funnels,flows,attribution}` client calls.

use rotameter_core::analytics::{
    AttributionModel, AttributionRow, FlowDirection, FlowLink, FlowNode, FunnelOrder, FunnelScope,
    FunnelStep, FunnelStepResult,
};
use rotameter_core::id::SiteId;
use rotameter_core::query::{Dimension, FilterExpr, QueryFilter};
use serde::{Deserialize, Serialize};

use crate::types::query::{QueryWindow, WireTimeRange};

/// Request payload sent to `POST /v1/sites/{site}/funnels`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FunnelRequest {
    /// Query time range.
    pub range: WireTimeRange,
    /// Ordered list of funnel step matchers (`2..=12`).
    pub steps: Vec<FunnelStep>,
    /// Ordered vs unordered matching strategy.
    #[serde(default)]
    pub order: FunnelOrder,
    /// Session vs visitor-window evaluation boundary.
    #[serde(default)]
    pub scope: FunnelScope,
    /// Optional completion window budget in seconds from first step.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub window_secs: Option<u64>,
    /// Flat dimension filters applied before evaluation.
    #[serde(default)]
    pub filters: Vec<QueryFilter>,
    /// Optional recursive boolean filter AST.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_expr: Option<FilterExpr>,
}

/// Typed `JSON` response returned by `POST /v1/sites/{site}/funnels`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FunnelResponse {
    /// Immutable site UID.
    pub site_id: SiteId,
    /// Org-unique site slug.
    pub slug: String,
    /// Site display timezone.
    pub timezone: String,
    /// Effective query time bounds.
    pub window: QueryWindow,
    /// Evaluated matching order.
    pub order: FunnelOrder,
    /// Evaluated scope boundary.
    pub scope: FunnelScope,
    /// Per-step conversion metrics.
    pub steps: Vec<FunnelStepResult>,
    /// End-to-end conversion rate (`last / first`).
    pub overall_conversion_rate: f64,
    /// Server-side query latency in milliseconds.
    pub query_ms: f64,
}

/// Request payload sent to `POST /v1/sites/{site}/flows`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FlowRequest {
    /// Query time range.
    pub range: WireTimeRange,
    /// Traversal direction (`forward` or `backward`).
    #[serde(default)]
    pub direction: FlowDirection,
    /// Optional anchor path.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub anchor_path: Option<String>,
    /// Step column count (`2..=6`).
    #[serde(default = "default_flow_steps")]
    pub max_steps: u8,
    /// Maximum nodes per column (`1..=20`).
    #[serde(default = "default_top_nodes")]
    pub top_nodes_per_step: u16,
    /// Flat dimension filters applied before evaluation.
    #[serde(default)]
    pub filters: Vec<QueryFilter>,
    /// Optional recursive boolean filter AST.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_expr: Option<FilterExpr>,
}

const fn default_flow_steps() -> u8 {
    4
}
const fn default_top_nodes() -> u16 {
    8
}

/// Typed `JSON` response returned by `POST /v1/sites/{site}/flows`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FlowResponse {
    /// Immutable site UID.
    pub site_id: SiteId,
    /// Org-unique site slug.
    pub slug: String,
    /// Site display timezone.
    pub timezone: String,
    /// Effective query time bounds.
    pub window: QueryWindow,
    /// Evaluated direction.
    pub direction: FlowDirection,
    /// Step column count.
    pub max_steps: u8,
    /// DAG nodes.
    pub nodes: Vec<FlowNode>,
    /// DAG links.
    pub links: Vec<FlowLink>,
    /// Server-side query latency in milliseconds.
    pub query_ms: f64,
}

/// Request payload sent to `POST /v1/sites/{site}/attribution`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttributionRequest {
    /// Query time range.
    pub range: WireTimeRange,
    /// Conversion event name.
    pub goal_event: String,
    /// Optional path prefix filter on conversion events.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub goal_path_prefix: Option<String>,
    /// Optional `props` key holding numeric revenue per conversion.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revenue_prop: Option<String>,
    /// Attribution model (`first_touch` or `last_touch`).
    #[serde(default)]
    pub model: AttributionModel,
    /// Session attribution dimension (`channel`, `source`, `utm_*`, `entry_page`, `country`).
    #[serde(default = "default_attr_dim")]
    pub dimension: Dimension,
    /// Flat filters applied to candidate touchpoint sessions.
    #[serde(default)]
    pub filters: Vec<QueryFilter>,
    /// Optional recursive boolean filter AST.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_expr: Option<FilterExpr>,
    /// Maximum ranked rows (`1..=100`).
    #[serde(default = "default_attr_limit")]
    pub limit: u32,
}

const fn default_attr_dim() -> Dimension {
    Dimension::Channel
}
const fn default_attr_limit() -> u32 {
    20
}

/// Typed `JSON` response returned by `POST /v1/sites/{site}/attribution`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AttributionResponse {
    /// Immutable site UID.
    pub site_id: SiteId,
    /// Org-unique site slug.
    pub slug: String,
    /// Site display timezone.
    pub timezone: String,
    /// Effective query time bounds.
    pub window: QueryWindow,
    /// Goal event queried.
    pub goal_event: String,
    /// Evaluated attribution model.
    pub model: AttributionModel,
    /// Attributed dimension.
    pub dimension: Dimension,
    /// Total matched conversion events.
    pub total_conversions: u64,
    /// Total distinct converting visitors.
    pub total_converting_visitors: u64,
    /// Total attributed revenue.
    pub total_revenue: f64,
    /// Ranked attribution rows.
    pub rows: Vec<AttributionRow>,
    /// Server-side query latency in milliseconds.
    pub query_ms: f64,
}
