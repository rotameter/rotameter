#![forbid(unsafe_code)]
//! `DuckDbStore` query execution and [`AnalyticsQueryStore`] implementation.

mod analytics;
mod analytics_read;
mod breakdown;
mod dim_map;
mod filters;
mod rollup_summary;
pub(crate) mod summary;
mod timeseries;
mod window;

use std::time::Instant;

use rotameter_core::analytics::{
    AttributionResult, AttributionSpec, FlowResult, FlowSpec, FunnelResult, FunnelSpec,
};
use rotameter_core::error::CoreError;
use rotameter_core::id::SiteId;
use rotameter_core::query::{Metric, QuerySpec};
use rotameter_core::storage::{
    AnalyticsQueryStore, BoxFuture, QueryMeta, QueryResult, RealtimeSnapshot,
};
use rotameter_core::types::Site;

use crate::store::DuckDbStore;

impl DuckDbStore {
    /// Synchronously executes a validated [`QuerySpec`] against `DuckDB` OLAP tables.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] or [`CoreError::Storage`] on failure.
    pub fn query_sync(
        &self,
        site: &Site,
        spec: &QuerySpec,
        now_ms: i64,
    ) -> Result<QueryResult, CoreError> {
        spec.validate()?;
        let started = Instant::now();
        let tz = window::parse_timezone(&site.timezone)?;

        let effective = spec.effective_filter();
        let filter = effective.as_ref();

        self.with_conn(|conn| {
            let (from_ms, to_ms) =
                window::resolve_window(conn, site.site_id, &spec.range, tz, now_ms)?;
            let kpi = summary::query_summary(conn, site, from_ms, to_ms, filter)?;

            let previous_summary = if spec.compare_previous {
                let (prev_from, prev_to) = window::previous_window(from_ms, to_ms);
                Some(summary::query_summary(
                    conn, site, prev_from, prev_to, filter,
                )?)
            } else {
                None
            };

            let ts_points = match spec.granularity {
                Some(granularity) => timeseries::query_timeseries(
                    conn,
                    site,
                    from_ms,
                    to_ms,
                    granularity,
                    tz,
                    filter,
                )?,
                None => Vec::new(),
            };

            let primary_metric = spec.metrics.first().copied().unwrap_or(Metric::Visitors);
            let bd = breakdown::query_breakdown(
                conn,
                site,
                from_ms,
                to_ms,
                &spec.group_by,
                filter,
                primary_metric,
                spec.sort.as_ref(),
                spec.limit,
                spec.offset,
            )?;

            Ok(QueryResult {
                site_id: site.site_id,
                slug: site.slug.clone(),
                timezone: site.timezone.clone(),
                window_from_ms: from_ms,
                window_to_ms: to_ms,
                summary: kpi,
                previous_summary,
                timeseries: ts_points,
                rows: bd.rows,
                meta: QueryMeta {
                    total_rows: bd.total_rows,
                    query_ms: started.elapsed().as_secs_f64() * 1_000.0,
                    truncated_by_cardinality_cap: bd.truncated_by_cardinality_cap,
                    watermark_ts: None,
                    partial_nodes: None,
                    served_by_node: None,
                },
            })
        })
    }
}

impl AnalyticsQueryStore for DuckDbStore {
    fn query<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a QuerySpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<QueryResult, CoreError>> {
        Box::pin(std::future::ready(self.query_sync(site, spec, now_ms)))
    }

    fn query_funnel<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a FunnelSpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<FunnelResult, CoreError>> {
        Box::pin(std::future::ready(
            self.query_funnel_sync(site, spec, now_ms),
        ))
    }

    fn query_flows<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a FlowSpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<FlowResult, CoreError>> {
        Box::pin(std::future::ready(
            self.query_flows_sync(site, spec, now_ms),
        ))
    }

    fn query_attribution<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a AttributionSpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<AttributionResult, CoreError>> {
        Box::pin(std::future::ready(
            self.query_attribution_sync(site, spec, now_ms),
        ))
    }

    fn realtime<'a>(
        &'a self,
        site: &'a Site,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<RealtimeSnapshot, CoreError>> {
        Box::pin(std::future::ready(self.realtime_sync(site, now_ms)))
    }

    fn purge_before(
        &self,
        site_id: SiteId,
        before_ms: i64,
    ) -> BoxFuture<'_, Result<u64, CoreError>> {
        Box::pin(std::future::ready(
            self.purge_before_sync(site_id, before_ms),
        ))
    }
}
