#![forbid(unsafe_code)]
//! Goal, revenue, and first-touch / last-touch attribution within the active salt window.

use serde::{Deserialize, Serialize};

use crate::error::CoreError;
use crate::id::{SiteId, SiteRef};
use crate::query::{
    Dimension, FilterExpr, QueryFilter, TimeRange, combine_filters, validate_filters,
};

/// Maximum attribution rows returned by a single request.
pub const MAX_ATTRIBUTION_LIMIT: u32 = 100;

/// Attribution credit model across sessions belonging to the converting visitor.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AttributionModel {
    /// Credit the visitor's earliest observed touchpoint before or at conversion.
    FirstTouch,
    /// Credit the visitor's most recent touchpoint at or before conversion (default).
    #[default]
    LastTouch,
}

/// Request specification for goal/revenue and multi-touch attribution queries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttributionSpec {
    /// Target site identifier (`site_...` or `slug`).
    pub site_id: SiteRef,
    /// Query time range.
    pub range: TimeRange,
    /// Target conversion event name (e.g., `"signup_clicked"` or `"pageview"`).
    pub goal_event: String,
    /// Optional normalized path prefix filter applied to conversion events.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub goal_path_prefix: Option<String>,
    /// Optional `props_json` key holding numeric revenue per conversion event.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revenue_prop: Option<String>,
    /// First-touch or last-touch attribution model.
    #[serde(default)]
    pub model: AttributionModel,
    /// Session-level attribution dimension (`channel`, `source`, `utm_*`, `entry_page`, `country`).
    #[serde(default = "default_attr_dim")]
    pub dimension: Dimension,
    /// Flat dimension filters applied to candidate touchpoint sessions.
    #[serde(default)]
    pub filters: Vec<QueryFilter>,
    /// Optional recursive boolean filter AST combined with `filters` via `AND`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_expr: Option<FilterExpr>,
    /// Maximum attribution rows returned (`1..=100`, default `20`).
    #[serde(default = "default_attr_limit")]
    pub limit: u32,
}

const fn default_attr_dim() -> Dimension {
    Dimension::Channel
}

const fn default_attr_limit() -> u32 {
    20
}

impl AttributionSpec {
    /// Validates goal name, attribution dimension, limit, explicit time range, and filters.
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
        if self.goal_event.trim().is_empty() {
            return Err(CoreError::InvalidQuery(
                "`goal_event` cannot be empty".to_string(),
            ));
        }
        if !matches!(
            self.dimension,
            Dimension::Channel
                | Dimension::Source
                | Dimension::Referrer
                | Dimension::UtmSource
                | Dimension::UtmMedium
                | Dimension::UtmCampaign
                | Dimension::EntryPage
                | Dimension::Country
        ) {
            return Err(CoreError::InvalidQuery(
                "attribution `dimension` must be a session attribution dimension".to_string(),
            ));
        }
        if self.limit == 0 || self.limit > MAX_ATTRIBUTION_LIMIT {
            return Err(CoreError::InvalidQuery(format!(
                "`limit` must be within 1..={MAX_ATTRIBUTION_LIMIT}"
            )));
        }
        validate_filters(&self.filters, self.filter_expr.as_ref())
    }

    /// Combines flat `filters` and optional `filter_expr` into a single [`FilterExpr`].
    pub fn effective_filter(&self) -> Option<FilterExpr> {
        combine_filters(&self.filters, self.filter_expr.as_ref())
    }
}

/// Single attributed dimension row returned inside [`AttributionResult`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AttributionRow {
    /// Dimension value (e.g., `"Organic Search"` or `"hn"`).
    pub key: String,
    /// Total attributed goal conversion events.
    pub conversions: u64,
    /// Distinct converting visitors attributed to this key.
    pub converting_visitors: u64,
    /// Fraction of total conversions (`0.0..=1.0`).
    pub conversion_share: f64,
    /// Summed revenue extracted from `revenue_prop` (`0.0` if unset).
    pub revenue: f64,
    /// Fraction of total attributed revenue (`0.0..=1.0`).
    pub revenue_share: f64,
}

/// Full response returned by `AnalyticsQueryStore::query_attribution`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AttributionResult {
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
    /// Goal event name queried.
    pub goal_event: String,
    /// Attribution model evaluated.
    pub model: AttributionModel,
    /// Dimension attributed across.
    pub dimension: Dimension,
    /// Total matched conversion events.
    pub total_conversions: u64,
    /// Total distinct converting visitors.
    pub total_converting_visitors: u64,
    /// Total attributed revenue across all conversions.
    pub total_revenue: f64,
    /// Ranked attribution rows.
    pub rows: Vec<AttributionRow>,
    /// Server-side query latency in milliseconds.
    pub query_ms: f64,
}

/// Session touchpoint row projected from storage for attribution evaluation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionTouchRow {
    /// Visitor identifier (`16` bytes).
    pub visitor_id: [u8; 16],
    /// Session start timestamp in Unix milliseconds.
    pub started_at_ms: i64,
    /// Dimension value for this touchpoint session.
    pub dim_value: String,
}

/// Conversion event row projected from storage for attribution evaluation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConversionEventRow {
    /// Visitor identifier (`16` bytes).
    pub visitor_id: [u8; 16],
    /// Conversion event timestamp in Unix milliseconds.
    pub ts_ms: i64,
    /// Optional event properties JSON string.
    pub props_json: Option<String>,
}
