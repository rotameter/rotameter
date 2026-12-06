#![forbid(unsafe_code)]
//! Multi-step conversion funnel specifications and result models.

use serde::{Deserialize, Serialize};

use crate::error::CoreError;
use crate::id::{SiteId, SiteRef};
use crate::query::{
    FilterExpr, QueryFilter, TimeRange, combine_filters, compile_bounded_regex, validate_filters,
};

/// Minimum number of steps in a funnel query.
pub const MIN_FUNNEL_STEPS: usize = 2;
/// Maximum number of steps in a funnel query.
pub const MAX_FUNNEL_STEPS: usize = 12;

/// Whether funnel steps must occur in sequence or in any order.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FunnelOrder {
    /// Steps must be matched sequentially (`step[0]` before `step[1]` ...).
    #[default]
    Ordered,
    /// Steps may be matched in any sequence within the scope/window.
    Unordered,
}

/// Entity boundary across which funnel steps are evaluated.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FunnelScope {
    /// Evaluate steps within each 30-minute sliding session (default).
    #[default]
    Session,
    /// Evaluate steps across sessions belonging to the same `visitor_id` within the active salt window.
    Visitor,
}

/// Single step matcher inside a [`FunnelSpec`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FunnelStep {
    /// Optional human-readable step label (defaults to event/path summary).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// Optional exact `event_name` match (e.g., `"pageview"` or `"signup_clicked"`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub event_name: Option<String>,
    /// Optional exact normalized path match.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path_eq: Option<String>,
    /// Optional normalized path prefix match.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path_prefix: Option<String>,
    /// Optional bounded regex match against normalized path.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path_regex: Option<String>,
}

impl FunnelStep {
    /// Returns the display label for this step at `index`.
    pub fn display_label(&self, index: usize) -> String {
        if let Some(label) = self
            .label
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            return label.to_string();
        }
        if let Some(p) = &self.path_eq {
            return p.clone();
        }
        if let Some(p) = &self.path_prefix {
            return format!("{p}*");
        }
        if let Some(r) = &self.path_regex {
            return r.clone();
        }
        if let Some(ev) = &self.event_name {
            return ev.clone();
        }
        format!("Step {}", index + 1)
    }

    /// Validates that at least one matcher is present and any regex compiles cleanly.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] if no matcher is provided or regex compilation fails.
    pub fn validate(&self, index: usize) -> Result<(), CoreError> {
        let has_matcher = self.event_name.is_some()
            || self.path_eq.is_some()
            || self.path_prefix.is_some()
            || self.path_regex.is_some();
        if !has_matcher {
            return Err(CoreError::InvalidQuery(format!(
                "funnel step {} requires at least one matcher",
                index + 1
            )));
        }
        if let Some(pattern) = &self.path_regex {
            compile_bounded_regex(pattern)?;
        }
        Ok(())
    }
}

/// Request specification for multi-step conversion funnel evaluation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FunnelSpec {
    /// Target site identifier (`site_...` or `slug`).
    pub site_id: SiteRef,
    /// Query time range.
    pub range: TimeRange,
    /// Ordered list of funnel steps (`2..=12`).
    pub steps: Vec<FunnelStep>,
    /// Ordered vs unordered matching strategy.
    #[serde(default)]
    pub order: FunnelOrder,
    /// Session vs visitor-window evaluation boundary.
    #[serde(default)]
    pub scope: FunnelScope,
    /// Optional completion time budget in seconds from first matched step.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub window_secs: Option<u64>,
    /// Flat dimension filters applied before evaluation.
    #[serde(default)]
    pub filters: Vec<QueryFilter>,
    /// Optional recursive boolean filter AST combined with `filters` via `AND`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_expr: Option<FilterExpr>,
}

impl FunnelSpec {
    /// Validates step count, matchers, explicit time range, and filters.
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
        if !(MIN_FUNNEL_STEPS..=MAX_FUNNEL_STEPS).contains(&self.steps.len()) {
            return Err(CoreError::InvalidQuery(format!(
                "funnel requires between {MIN_FUNNEL_STEPS} and {MAX_FUNNEL_STEPS} steps"
            )));
        }
        if matches!(self.window_secs, Some(0)) {
            return Err(CoreError::InvalidQuery(
                "`window_secs` must be greater than zero when provided".to_string(),
            ));
        }
        for (idx, step) in self.steps.iter().enumerate() {
            step.validate(idx)?;
        }
        validate_filters(&self.filters, self.filter_expr.as_ref())
    }

    /// Combines flat `filters` and optional `filter_expr` into a single [`FilterExpr`].
    pub fn effective_filter(&self) -> Option<FilterExpr> {
        combine_filters(&self.filters, self.filter_expr.as_ref())
    }
}

/// Per-step conversion and drop-off metrics returned by funnel evaluation.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FunnelStepResult {
    /// Zero-based step index.
    pub index: usize,
    /// Display label for the step.
    pub label: String,
    /// Count of sessions/visitors reaching this step.
    pub entered: u64,
    /// Fraction of step-0 entrants reaching this step (`0.0..=1.0`).
    pub conversion_rate: f64,
    /// Fraction of previous-step entrants reaching this step (`1.0` for step 0).
    pub step_conversion_rate: f64,
    /// Entrants dropped between the previous step and this step (`0` for step 0).
    pub drop_off: u64,
    /// Fraction dropped from the previous step (`0.0` for step 0).
    pub drop_off_rate: f64,
    /// Median transition latency in milliseconds from the previous step (`None` for step 0 or empty).
    pub median_time_from_prev_ms: Option<u64>,
}

/// Full response returned by `AnalyticsQueryStore::query_funnel`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FunnelResult {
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
    /// Matching order evaluated.
    pub order: FunnelOrder,
    /// Scope boundary evaluated.
    pub scope: FunnelScope,
    /// Per-step conversion metrics.
    pub steps: Vec<FunnelStepResult>,
    /// Overall end-to-end conversion rate (`last_step / first_step`).
    pub overall_conversion_rate: f64,
    /// Server-side query latency in milliseconds.
    pub query_ms: f64,
}

/// Minimal ordered event projection read by storage backends for funnel evaluation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FunnelEventRow {
    /// Session identifier (`16` bytes).
    pub session_id: [u8; 16],
    /// Visitor identifier (`16` bytes).
    pub visitor_id: [u8; 16],
    /// Event timestamp in Unix milliseconds.
    pub ts_ms: i64,
    /// Monotonic per-session sequence counter.
    pub seq_in_session: u32,
    /// Interned event name.
    pub event_name: String,
    /// Normalized path.
    pub path: String,
}
