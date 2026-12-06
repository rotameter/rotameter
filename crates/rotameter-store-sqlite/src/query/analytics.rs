#![forbid(unsafe_code)]
//! `SQLite` execution for funnels, user flows, and goal/revenue attribution.

use std::time::Instant;

use rotameter_core::analytics::{
    AttributionResult, AttributionSpec, FlowResult, FlowSpec, FunnelResult, FunnelSpec,
    evaluate_attribution, evaluate_flows, evaluate_funnel,
};
use rotameter_core::error::CoreError;
use rotameter_core::query::Dimension;
use rotameter_core::types::Site;

use crate::query::analytics_read::{
    base_params, read_conversion_rows, read_flow_rows, read_funnel_rows, read_touch_rows,
};
use crate::query::filter_sql::build_filter_plan;
use crate::query::window::{parse_timezone, resolve_window};
use crate::store::SqliteStore;

impl SqliteStore {
    /// Synchronously evaluates a [`FunnelSpec`] against ordered `SQLite` events.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] or [`CoreError::Storage`] on failure.
    pub fn query_funnel_sync(
        &self,
        site: &Site,
        spec: &FunnelSpec,
        now_ms: i64,
    ) -> Result<FunnelResult, CoreError> {
        spec.validate()?;
        let started = Instant::now();
        let tz = parse_timezone(&site.timezone)?;
        let effective = spec.effective_filter();

        self.with_reader(|conn| {
            let (from_ms, to_ms) = resolve_window(conn, site.site_id, &spec.range, tz, now_ms)?;
            let mut params = base_params(site, from_ms, to_ms);
            let mut plan = build_filter_plan(effective.as_ref(), &[], &mut params)?;
            let ev_expr = plan.ensure_dimension(Dimension::EventName);
            let path_expr = plan.ensure_dimension(Dimension::Path);
            let joins = plan.join_sql();
            let where_tail = plan.where_sql();

            let sql = format!(
                "SELECT e.session_id, e.visitor_id, e.ts_ms, e.seq_in_session, {ev_expr}, {path_expr}
                 FROM events e
                 JOIN sessions s ON s.site_id = e.site_id AND s.session_id = e.session_id
                 {joins}
                 WHERE e.site_id = ?1 AND e.ts_ms >= ?2 AND e.ts_ms < ?3 {where_tail}
                 ORDER BY e.ts_ms ASC, e.seq_in_session ASC"
            );
            let rows = read_funnel_rows(conn, &sql, &params)?;
            let (steps, overall_conversion_rate) = evaluate_funnel(spec, &rows)?;
            Ok(FunnelResult {
                site_id: site.site_id,
                slug: site.slug.clone(),
                timezone: site.timezone.clone(),
                window_from_ms: from_ms,
                window_to_ms: to_ms,
                order: spec.order,
                scope: spec.scope,
                steps,
                overall_conversion_rate,
                query_ms: started.elapsed().as_secs_f64() * 1_000.0,
            })
        })
    }

    /// Synchronously evaluates a [`FlowSpec`] against ordered `SQLite` pageviews.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] or [`CoreError::Storage`] on failure.
    pub fn query_flows_sync(
        &self,
        site: &Site,
        spec: &FlowSpec,
        now_ms: i64,
    ) -> Result<FlowResult, CoreError> {
        spec.validate()?;
        let started = Instant::now();
        let tz = parse_timezone(&site.timezone)?;
        let effective = spec.effective_filter();

        self.with_reader(|conn| {
            let (from_ms, to_ms) = resolve_window(conn, site.site_id, &spec.range, tz, now_ms)?;
            let mut params = base_params(site, from_ms, to_ms);
            let mut plan = build_filter_plan(effective.as_ref(), &[], &mut params)?;
            let ev_expr = plan.ensure_dimension(Dimension::EventName);
            let path_expr = plan.ensure_dimension(Dimension::Path);
            let joins = plan.join_sql();
            let where_tail = plan.where_sql();

            let sql = format!(
                "SELECT e.session_id, e.ts_ms, e.seq_in_session, {path_expr}
                 FROM events e
                 JOIN sessions s ON s.site_id = e.site_id AND s.session_id = e.session_id
                 {joins}
                 WHERE e.site_id = ?1 AND e.ts_ms >= ?2 AND e.ts_ms < ?3
                   AND {ev_expr} = 'pageview' {where_tail}
                 ORDER BY e.ts_ms ASC, e.seq_in_session ASC"
            );
            let rows = read_flow_rows(conn, &sql, &params)?;
            let (nodes, links) = evaluate_flows(spec, &rows)?;
            Ok(FlowResult {
                site_id: site.site_id,
                slug: site.slug.clone(),
                timezone: site.timezone.clone(),
                window_from_ms: from_ms,
                window_to_ms: to_ms,
                direction: spec.direction,
                max_steps: spec.max_steps,
                nodes,
                links,
                query_ms: started.elapsed().as_secs_f64() * 1_000.0,
            })
        })
    }

    /// Synchronously evaluates an [`AttributionSpec`] across `SQLite` sessions and conversions.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] or [`CoreError::Storage`] on failure.
    pub fn query_attribution_sync(
        &self,
        site: &Site,
        spec: &AttributionSpec,
        now_ms: i64,
    ) -> Result<AttributionResult, CoreError> {
        spec.validate()?;
        let started = Instant::now();
        let tz = parse_timezone(&site.timezone)?;
        let effective = spec.effective_filter();

        self.with_reader(|conn| {
            let (from_ms, to_ms) = resolve_window(conn, site.site_id, &spec.range, tz, now_ms)?;
            let mut touch_params = base_params(site, from_ms, to_ms);
            let mut plan =
                build_filter_plan(effective.as_ref(), &[spec.dimension], &mut touch_params)?;
            let dim_expr = plan.ensure_dimension(spec.dimension);
            let joins = plan.join_sql();
            let where_tail = plan.where_sql();

            let touch_sql = if plan.needs_events {
                format!(
                    "SELECT DISTINCT s.visitor_id, s.started_at_ms, {dim_expr}
                     FROM events e
                     JOIN sessions s ON s.site_id = e.site_id AND s.session_id = e.session_id
                     {joins}
                     WHERE e.site_id = ?1 AND e.ts_ms >= ?2 AND e.ts_ms < ?3 {where_tail}"
                )
            } else {
                format!(
                    "SELECT s.visitor_id, s.started_at_ms, {dim_expr}
                     FROM sessions s {joins}
                     WHERE s.site_id = ?1 AND s.started_at_ms >= ?2 AND s.started_at_ms < ?3 {where_tail}"
                )
            };
            let touches = read_touch_rows(conn, &touch_sql, &touch_params)?;
            let conversions = read_conversion_rows(conn, site, from_ms, to_ms, spec)?;
            let (total_conversions, total_converting_visitors, total_revenue, rows) =
                evaluate_attribution(spec, &touches, &conversions);

            Ok(AttributionResult {
                site_id: site.site_id,
                slug: site.slug.clone(),
                timezone: site.timezone.clone(),
                window_from_ms: from_ms,
                window_to_ms: to_ms,
                goal_event: spec.goal_event.clone(),
                model: spec.model,
                dimension: spec.dimension,
                total_conversions,
                total_converting_visitors,
                total_revenue,
                rows,
                query_ms: started.elapsed().as_secs_f64() * 1_000.0,
            })
        })
    }
}
