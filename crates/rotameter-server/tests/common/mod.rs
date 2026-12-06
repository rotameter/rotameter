#![forbid(unsafe_code)]
//! Shared `SqliteStore`-backed [`ServerStores`] fixture and HTTP test client helpers.

mod http;
mod store_data;

use std::sync::Arc;

#[allow(unused_imports)]
pub(crate) use http::{as_json, in_memory_app, request};
use rotameter_core::error::CoreError;
use rotameter_core::id::{DashboardId, FunnelId, KeyId, OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{SaltBytes, SaltWindow};
use rotameter_core::storage::{BoxFuture, ControlPlaneStore, StorageCapabilities};
use rotameter_core::types::{ApiKeyRecord, Org, SaltRotation, SavedDashboard, SavedFunnel, Site};
use rotameter_store_sqlite::SqliteStore;

pub(crate) struct TestStore(pub(crate) Arc<SqliteStore>);

impl TestStore {
    pub(crate) fn new(sqlite: SqliteStore) -> Arc<Self> {
        Arc::new(Self(Arc::new(sqlite)))
    }
}

pub(crate) async fn run_blocking<T, F>(f: F) -> Result<T, CoreError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, CoreError> + Send + 'static,
{
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|err| CoreError::Storage(format!("blocking storage task failed: {err}")))?
}

impl ControlPlaneStore for TestStore {
    fn capabilities(&self) -> StorageCapabilities {
        self.0.capabilities_sync()
    }
    fn schema_version(&self) -> BoxFuture<'_, Result<u32, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.schema_version()))
    }
    fn flush_shutdown(&self) -> BoxFuture<'_, Result<(), CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.checkpoint_truncate()))
    }
    fn ensure_default_org(&self, n: i64) -> BoxFuture<'_, Result<Org, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.ensure_default_org_sync(n)))
    }
    fn upsert_site<'a>(&'a self, site: &'a Site) -> BoxFuture<'a, Result<Site, CoreError>> {
        let s = Arc::clone(&self.0);
        let site = site.clone();
        Box::pin(run_blocking(move || s.upsert_site_sync(&site)))
    }
    fn resolve_site<'a>(
        &'a self,
        o: OrgId,
        r: &'a SiteRef,
    ) -> BoxFuture<'a, Result<Option<Site>, CoreError>> {
        let s = Arc::clone(&self.0);
        let r = r.clone();
        Box::pin(run_blocking(move || s.resolve_site_sync(o, &r)))
    }
    fn list_sites(&self, o: OrgId) -> BoxFuture<'_, Result<Vec<Site>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.list_sites_sync(o)))
    }
    fn delete_site(&self, id: SiteId) -> BoxFuture<'_, Result<bool, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.delete_site_sync(id)))
    }
    fn create_api_key<'a>(&'a self, r: &'a ApiKeyRecord) -> BoxFuture<'a, Result<(), CoreError>> {
        let s = Arc::clone(&self.0);
        let r = r.clone();
        Box::pin(run_blocking(move || s.create_api_key_sync(&r)))
    }
    fn find_active_key_by_hash<'a>(
        &'a self,
        h: &'a [u8; 32],
    ) -> BoxFuture<'a, Result<Option<ApiKeyRecord>, CoreError>> {
        let s = Arc::clone(&self.0);
        let h = *h;
        Box::pin(run_blocking(move || s.find_active_key_by_hash_sync(&h)))
    }
    fn list_api_keys(&self, o: OrgId) -> BoxFuture<'_, Result<Vec<ApiKeyRecord>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.list_api_keys_sync(o)))
    }
    fn revoke_api_key(&self, id: KeyId, ts: i64) -> BoxFuture<'_, Result<bool, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.revoke_api_key_sync(id, ts)))
    }
    fn get_or_create_salt(
        &self,
        window: SaltWindow,
        candidate: SaltBytes,
        now_ms: i64,
    ) -> BoxFuture<'_, Result<SaltBytes, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.get_or_create_salt_sync(window, candidate, now_ms)
        }))
    }
    fn prune_salts_before(
        &self,
        rotation: SaltRotation,
        min_window_id: i64,
    ) -> BoxFuture<'_, Result<u64, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.prune_salts_before_sync(rotation, min_window_id)
        }))
    }
    fn list_dashboards(
        &self,
        site_id: SiteId,
    ) -> BoxFuture<'_, Result<Vec<SavedDashboard>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.list_dashboards_sync(site_id)))
    }
    fn get_dashboard(
        &self,
        site_id: SiteId,
        dashboard_id: DashboardId,
    ) -> BoxFuture<'_, Result<Option<SavedDashboard>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.get_dashboard_sync(site_id, dashboard_id)
        }))
    }
    fn upsert_dashboard<'a>(
        &'a self,
        dashboard: &'a SavedDashboard,
    ) -> BoxFuture<'a, Result<SavedDashboard, CoreError>> {
        let s = Arc::clone(&self.0);
        let dashboard = dashboard.clone();
        Box::pin(run_blocking(move || s.upsert_dashboard_sync(&dashboard)))
    }
    fn delete_dashboard(
        &self,
        site_id: SiteId,
        dashboard_id: DashboardId,
    ) -> BoxFuture<'_, Result<bool, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.delete_dashboard_sync(site_id, dashboard_id)
        }))
    }
    fn list_saved_funnels(
        &self,
        site_id: SiteId,
    ) -> BoxFuture<'_, Result<Vec<SavedFunnel>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.list_saved_funnels_sync(site_id)))
    }
    fn get_saved_funnel(
        &self,
        site_id: SiteId,
        funnel_id: FunnelId,
    ) -> BoxFuture<'_, Result<Option<SavedFunnel>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.get_saved_funnel_sync(site_id, funnel_id)
        }))
    }
    fn upsert_saved_funnel<'a>(
        &'a self,
        funnel: &'a SavedFunnel,
    ) -> BoxFuture<'a, Result<SavedFunnel, CoreError>> {
        let s = Arc::clone(&self.0);
        let funnel = funnel.clone();
        Box::pin(run_blocking(move || s.upsert_saved_funnel_sync(&funnel)))
    }
    fn delete_saved_funnel(
        &self,
        site_id: SiteId,
        funnel_id: FunnelId,
    ) -> BoxFuture<'_, Result<bool, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.delete_saved_funnel_sync(site_id, funnel_id)
        }))
    }
}
