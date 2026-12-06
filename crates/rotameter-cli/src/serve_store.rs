#![forbid(unsafe_code)]
//! Async `tokio::task::spawn_blocking` adapter bridging [`SqliteStore`] into
//! `rotameter-core` [`ControlPlaneStore`] and [`AnalyticsDataPlane`] traits.

use std::path::Path;
use std::sync::Arc;

use rotameter_core::error::CoreError;
use rotameter_core::id::{DashboardId, FunnelId, KeyId, OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{SaltBytes, SaltWindow};
use rotameter_core::storage::{BoxFuture, ControlPlaneStore, StorageCapabilities};
use rotameter_core::types::{ApiKeyRecord, Org, SaltRotation, SavedDashboard, SavedFunnel, Site};
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};

/// Thread-safe async wrapper around [`SqliteStore`] executing `SQLite` I/O on Tokio's
/// blocking thread pool without adding a `tokio` dependency to `rotameter-store-sqlite`.
#[derive(Clone)]
pub struct SqliteServerStore(Arc<SqliteStore>);

impl SqliteServerStore {
    /// Opens a file-backed `SQLite` WAL store at `path` for server mode.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] if opening or migrating the database fails.
    pub fn open(path: impl AsRef<Path>, now_ms: i64) -> Result<Self, CoreError> {
        Ok(Self(Arc::new(SqliteStore::open(
            path,
            SqliteConfig::default(),
            now_ms,
        )?)))
    }

    /// Opens an isolated in-memory `SQLite` store (useful for integration testing).
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] if initialization fails.
    pub fn open_in_memory(now_ms: i64) -> Result<Self, CoreError> {
        Ok(Self(Arc::new(SqliteStore::open_in_memory(
            SqliteConfig::default(),
            now_ms,
        )?)))
    }

    /// Returns the underlying `Arc<SqliteStore>` handle.
    pub fn inner(&self) -> Arc<SqliteStore> {
        Arc::clone(&self.0)
    }

    pub(crate) fn inner_ref(&self) -> &Arc<SqliteStore> {
        &self.0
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

impl ControlPlaneStore for SqliteServerStore {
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

    fn ensure_default_org(&self, now_ms: i64) -> BoxFuture<'_, Result<Org, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.ensure_default_org_sync(now_ms)))
    }

    fn upsert_site<'a>(&'a self, site: &'a Site) -> BoxFuture<'a, Result<Site, CoreError>> {
        let s = Arc::clone(&self.0);
        let site = site.clone();
        Box::pin(run_blocking(move || s.upsert_site_sync(&site)))
    }

    fn resolve_site<'a>(
        &'a self,
        org_id: OrgId,
        site_ref: &'a SiteRef,
    ) -> BoxFuture<'a, Result<Option<Site>, CoreError>> {
        let s = Arc::clone(&self.0);
        let site_ref = site_ref.clone();
        Box::pin(run_blocking(move || s.resolve_site_sync(org_id, &site_ref)))
    }

    fn list_sites(&self, org_id: OrgId) -> BoxFuture<'_, Result<Vec<Site>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.list_sites_sync(org_id)))
    }

    fn delete_site(&self, site_id: SiteId) -> BoxFuture<'_, Result<bool, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.delete_site_sync(site_id)))
    }

    fn create_api_key<'a>(
        &'a self,
        record: &'a ApiKeyRecord,
    ) -> BoxFuture<'a, Result<(), CoreError>> {
        let s = Arc::clone(&self.0);
        let record = record.clone();
        Box::pin(run_blocking(move || s.create_api_key_sync(&record)))
    }

    fn find_active_key_by_hash<'a>(
        &'a self,
        key_hash: &'a [u8; 32],
    ) -> BoxFuture<'a, Result<Option<ApiKeyRecord>, CoreError>> {
        let s = Arc::clone(&self.0);
        let key_hash = *key_hash;
        Box::pin(run_blocking(move || {
            s.find_active_key_by_hash_sync(&key_hash)
        }))
    }

    fn list_api_keys(&self, org_id: OrgId) -> BoxFuture<'_, Result<Vec<ApiKeyRecord>, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || s.list_api_keys_sync(org_id)))
    }

    fn revoke_api_key(
        &self,
        key_id: KeyId,
        revoked_at_ms: i64,
    ) -> BoxFuture<'_, Result<bool, CoreError>> {
        let s = Arc::clone(&self.0);
        Box::pin(run_blocking(move || {
            s.revoke_api_key_sync(key_id, revoked_at_ms)
        }))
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
