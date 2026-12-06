#![forbid(unsafe_code)]
//! `EventIngestStore`, `AnalyticsQueryStore`, and `AnalyticsDataPlane` impls for [`TestStore`].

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

use super::{TestStore, run_blocking};

impl EventIngestStore for TestStore {
    fn lookup_active_session(
        &self,
        site_id: SiteId,
        v: VisitorId,
        m: i64,
    ) -> BoxFuture<'_, Result<Option<SessionSnapshot>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.lookup_active_session_sync(site_id, v, m)
        }))
    }
    fn write_batch<'a>(&'a self, b: &'a WriteBatch) -> BoxFuture<'a, Result<(), CoreError>> {
        let s = Arc::clone(&self.0);
        let b = b.clone();
        Box::pin(run_blocking(move || s.write_batch_sync(&b)))
    }
}

impl AnalyticsQueryStore for TestStore {
    fn query<'a>(
        &'a self,
        site: &'a Site,
        q: &'a QuerySpec,
        n: i64,
    ) -> BoxFuture<'a, Result<QueryResult, CoreError>> {
        let s = Arc::clone(&self.0);
        let site = site.clone();
        let q = q.clone();
        Box::pin(run_blocking(move || s.query_sync(&site, &q, n)))
    }
    fn query_funnel<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a FunnelSpec,
        n: i64,
    ) -> BoxFuture<'a, Result<FunnelResult, CoreError>> {
        let s = Arc::clone(&self.0);
        let site = site.clone();
        let spec = spec.clone();
        Box::pin(run_blocking(move || s.query_funnel_sync(&site, &spec, n)))
    }
    fn query_flows<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a FlowSpec,
        n: i64,
    ) -> BoxFuture<'a, Result<FlowResult, CoreError>> {
        let s = Arc::clone(&self.0);
        let site = site.clone();
        let spec = spec.clone();
        Box::pin(run_blocking(move || s.query_flows_sync(&site, &spec, n)))
    }
    fn query_attribution<'a>(
        &'a self,
        site: &'a Site,
        spec: &'a AttributionSpec,
        n: i64,
    ) -> BoxFuture<'a, Result<AttributionResult, CoreError>> {
        let s = Arc::clone(&self.0);
        let site = site.clone();
        let spec = spec.clone();
        Box::pin(run_blocking(move || {
            s.query_attribution_sync(&site, &spec, n)
        }))
    }
    fn realtime<'a>(
        &'a self,
        site: &'a Site,
        n: i64,
    ) -> BoxFuture<'a, Result<RealtimeSnapshot, CoreError>> {
        let s = Arc::clone(&self.0);
        let site = site.clone();
        Box::pin(run_blocking(move || s.realtime_sync(&site, n)))
    }
    fn purge_before(&self, site_id: SiteId, b: i64) -> BoxFuture<'_, Result<u64, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.purge_before_sync(site_id, b)))
    }
}

impl AnalyticsDataPlane for TestStore {
    fn data_plane_capabilities(&self) -> StorageCapabilities {
        self.0.capabilities_sync()
    }
    fn flush_shutdown(&self) -> BoxFuture<'_, Result<(), CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.checkpoint_truncate()))
    }
}
