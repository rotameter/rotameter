#![forbid(unsafe_code)]
//! `AnalyticsQueryStore` and `AnalyticsDataPlane` async wrappers for [`SqliteServerStore`].

use std::sync::Arc;

use rotameter_core::analytics::{
    AttributionResult, AttributionSpec, FlowResult, FlowSpec, FunnelResult, FunnelSpec,
};
use rotameter_core::error::CoreError;
use rotameter_core::id::SiteId;
use rotameter_core::privacy::VisitorId;
use rotameter_core::query::QuerySpec;
use rotameter_core::session::SessionSnapshot;
use rotameter_core::storage::{
    AnalyticsDataPlane, AnalyticsQueryStore, BoxFuture, EventIngestStore, QueryResult,
    RealtimeSnapshot, StorageCapabilities, WriteBatch,
};
use rotameter_core::types::Site;

use crate::serve_store::{SqliteServerStore, run_blocking};

impl EventIngestStore for SqliteServerStore {
    fn lookup_active_session(
        &self,
        site_id: SiteId,
        visitor_id: VisitorId,
        min_last_event_ms: i64,
    ) -> BoxFuture<'_, Result<Option<SessionSnapshot>, CoreError>> {
        let s = Arc::clone(self.inner_ref());
        Box::pin(run_blocking(move || {
            s.lookup_active_session_sync(site_id, visitor_id, min_last_event_ms)
        }))
    }

    fn write_batch<'a>(&'a self, batch: &'a WriteBatch) -> BoxFuture<'a, Result<(), CoreError>> {
        let s = Arc::clone(self.inner_ref());
        let batch = batch.clone();
        Box::pin(run_blocking(move || s.write_batch_sync(&batch)))
    }
}

impl AnalyticsQueryStore for SqliteServerStore {
    fn query<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a QuerySpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<QueryResult, CoreError>> {
        let s = Arc::clone(self.inner_ref());
        let site = site.clone();
        let spec = spec.clone();
        Box::pin(run_blocking(move || s.query_sync(&site, &spec, now_ms)))
    }

    fn query_funnel<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a FunnelSpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<FunnelResult, CoreError>> {
        let s = Arc::clone(self.inner_ref());
        let site = site.clone();
        let spec = spec.clone();
        Box::pin(run_blocking(move || {
            s.query_funnel_sync(&site, &spec, now_ms)
        }))
    }

    fn query_flows<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a FlowSpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<FlowResult, CoreError>> {
        let s = Arc::clone(self.inner_ref());
        let site = site.clone();
        let spec = spec.clone();
        Box::pin(run_blocking(move || {
            s.query_flows_sync(&site, &spec, now_ms)
        }))
    }

    fn query_attribution<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a AttributionSpec,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<AttributionResult, CoreError>> {
        let s = Arc::clone(self.inner_ref());
        let site = site.clone();
        let spec = spec.clone();
        Box::pin(run_blocking(move || {
            s.query_attribution_sync(&site, &spec, now_ms)
        }))
    }

    fn realtime<'a>(
        &'a self,
        site: &'a Site,
        now_ms: i64,
    ) -> BoxFuture<'a, Result<RealtimeSnapshot, CoreError>> {
        let s = Arc::clone(self.inner_ref());
        let site = site.clone();
        Box::pin(run_blocking(move || s.realtime_sync(&site, now_ms)))
    }

    fn purge_before(
        &self,
        site_id: SiteId,
        before_ms: i64,
    ) -> BoxFuture<'_, Result<u64, CoreError>> {
        let s = Arc::clone(self.inner_ref());
        Box::pin(run_blocking(move || {
            s.purge_before_sync(site_id, before_ms)
        }))
    }
}

impl AnalyticsDataPlane for SqliteServerStore {
    fn data_plane_capabilities(&self) -> StorageCapabilities {
        self.inner_ref().capabilities_sync()
    }

    fn flush_shutdown(&self) -> BoxFuture<'_, Result<(), CoreError>> {
        let s = Arc::clone(self.inner_ref());
        Box::pin(run_blocking(move || s.checkpoint_truncate()))
    }
}
