#![forbid(unsafe_code)]
//! Page-transition user flow DAG specification and pure evaluator.

use serde::{Deserialize, Serialize};

use crate::error::CoreError;
use crate::id::{SiteId, SiteRef};
use crate::query::{FilterExpr, QueryFilter, TimeRange, combine_filters, validate_filters};

/// Minimum number of flow columns.
pub const MIN_FLOW_STEPS: u8 = 2;
/// Maximum number of flow columns.
pub const MAX_FLOW_STEPS: u8 = 6;
/// Maximum distinct nodes rendered per flow column before folding into `(other)`.
pub const MAX_TOP_NODES_PER_STEP: u16 = 20;

/// Direction of path traversal relative to `anchor_path` (or entry/exit page).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FlowDirection {
    /// Forward transitions starting from entry or `anchor_path` (default).
    #[default]
    Forward,
    /// Backward transitions leading into exit or `anchor_path`.
    Backward,
}

/// Request specification for page-transition user flow evaluation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FlowSpec {
    /// Target site identifier (`site_...` or `slug`).
    pub site_id: SiteRef,
    /// Query time range.
    pub range: TimeRange,
    /// Traversal direction (`forward` or `backward`).
    #[serde(default)]
    pub direction: FlowDirection,
    /// Optional anchor path to start (`forward`) or terminate (`backward`) flows on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub anchor_path: Option<String>,
    /// Number of step columns (`2..=6`, default `4`).
    #[serde(default = "default_max_steps")]
    pub max_steps: u8,
    /// Top paths kept per column before folding into `(other)` (`1..=20`, default `8`).
    #[serde(default = "default_top_nodes")]
    pub top_nodes_per_step: u16,
    /// Flat dimension filters applied before evaluation.
    #[serde(default)]
    pub filters: Vec<QueryFilter>,
    /// Optional recursive boolean filter AST combined with `filters` via `AND`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_expr: Option<FilterExpr>,
}

const fn default_max_steps() -> u8 {
    4
}

const fn default_top_nodes() -> u16 {
    8
}

impl FlowSpec {
    /// Validates `max_steps`, `top_nodes_per_step`, explicit time range, and filters.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] if any constraint fails.
    pub fn validate(&self) -> Result<(), CoreError> {
        if let TimeRange::Explicit { from_ms, to_ms } = self.range
            && from_ms >= to_ms
        {
            return Err(CoreError::InvalidQuery(
                "`from_ms` must be strictly less than `to_ms`".to_string(),
            ));
        }
        if !(MIN_FLOW_STEPS..=MAX_FLOW_STEPS).contains(&self.max_steps) {
            return Err(CoreError::InvalidQuery(format!(
                "`max_steps` must be within {MIN_FLOW_STEPS}..={MAX_FLOW_STEPS}"
            )));
        }
        if self.top_nodes_per_step == 0 || self.top_nodes_per_step > MAX_TOP_NODES_PER_STEP {
            return Err(CoreError::InvalidQuery(format!(
                "`top_nodes_per_step` must be within 1..={MAX_TOP_NODES_PER_STEP}"
            )));
        }
        validate_filters(&self.filters, self.filter_expr.as_ref())
    }

    /// Combines flat `filters` and optional `filter_expr` into a single [`FilterExpr`].
    pub fn effective_filter(&self) -> Option<FilterExpr> {
        combine_filters(&self.filters, self.filter_expr.as_ref())
    }
}

/// Single step-scoped node in a [`FlowResult`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FlowNode {
    /// Unique node ID (`"{step}:{label}"`).
    pub id: String,
    /// Zero-based step column index.
    pub step: u8,
    /// Path label (or `(exit)` / `(other)`).
    pub label: String,
    /// Distinct sessions passing through this node at `step`.
    pub sessions: u64,
}

/// Directed transition link between consecutive columns in a [`FlowResult`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FlowLink {
    /// Source node ID (`"{step}:{label}"`).
    pub source: String,
    /// Target node ID (`"{step+1}:{label}"`).
    pub target: String,
    /// Source column step index.
    pub step: u8,
    /// Distinct sessions taking this transition.
    pub sessions: u64,
    /// Share of `source` node's sessions taking this link (`0.0..=1.0`).
    pub pct_of_source: f64,
}

/// Full response returned by `AnalyticsQueryStore::query_flows`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FlowResult {
    /// Target site UID.
    pub site_id: SiteId,
    /// Org-unique site slug.
    pub slug: String,
    /// Site display timezone.
    pub timezone: String,
    /// Inclusive query start in Unix milliseconds.
    pub window_from_ms: i64,
    /// Exclusive query end in Unix milliseconds.
    pub window_to_ms: i64,
    /// Evaluated direction.
    pub direction: FlowDirection,
    /// Maximum step columns evaluated.
    pub max_steps: u8,
    /// Flow DAG nodes.
    pub nodes: Vec<FlowNode>,
    /// Flow DAG links.
    pub links: Vec<FlowLink>,
    /// Server-side query latency in milliseconds.
    pub query_ms: f64,
}

/// Minimal ordered pageview row read by storage backends for flow evaluation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FlowEventRow {
    /// Session identifier (`16` bytes).
    pub session_id: [u8; 16],
    /// Event timestamp in Unix milliseconds.
    pub ts_ms: i64,
    /// Monotonic per-session sequence counter.
    pub seq_in_session: u32,
    /// Normalized pageview path.
    pub path: String,
}
