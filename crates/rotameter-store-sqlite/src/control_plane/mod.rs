#![forbid(unsafe_code)]
//! `ControlPlaneStore` implementation for [`SqliteStore`].

mod dashboards;
mod keys;
mod salts;
mod saved_funnels;
mod sites;
mod sync;

use rotameter_core::error::CoreError;
use rotameter_core::id::{DashboardId, FunnelId, KeyId, OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{SaltBytes, SaltWindow};
use rotameter_core::storage::{BoxFuture, ControlPlaneStore, StorageCapabilities};
use rotameter_core::types::{ApiKeyRecord, Org, SaltRotation, SavedDashboard, SavedFunnel, Site};

use crate::store::SqliteStore;

impl ControlPlaneStore for SqliteStore {
    fn capabilities(&self) -> StorageCapabilities {
        self.capabilities_sync()
    }

    fn schema_version(&self) -> BoxFuture<'_, Result<u32, CoreError>> {
        Box::pin(std::future::ready(Self::schema_version(self)))
    }

    fn flush_shutdown(&self) -> BoxFuture<'_, Result<(), CoreError>> {
        Box::pin(std::future::ready(self.checkpoint_truncate()))
    }

    fn ensure_default_org(&self, now_ms: i64) -> BoxFuture<'_, Result<Org, CoreError>> {
        Box::pin(std::future::ready(self.ensure_default_org_sync(now_ms)))
    }

    fn upsert_site<'a>(&'a self, site: &'a Site) -> BoxFuture<'a, Result<Site, CoreError>> {
        Box::pin(std::future::ready(self.upsert_site_sync(site)))
    }

    fn resolve_site<'a>(
        &'a self,
        org_id: OrgId,
        site_ref: &'a SiteRef,
    ) -> BoxFuture<'a, Result<Option<Site>, CoreError>> {
        Box::pin(std::future::ready(self.resolve_site_sync(org_id, site_ref)))
    }

    fn list_sites(&self, org_id: OrgId) -> BoxFuture<'_, Result<Vec<Site>, CoreError>> {
        Box::pin(std::future::ready(self.list_sites_sync(org_id)))
    }

    fn delete_site(&self, site_id: SiteId) -> BoxFuture<'_, Result<bool, CoreError>> {
        Box::pin(std::future::ready(self.delete_site_sync(site_id)))
    }

    fn create_api_key<'a>(
        &'a self,
        record: &'a ApiKeyRecord,
    ) -> BoxFuture<'a, Result<(), CoreError>> {
        Box::pin(std::future::ready(self.create_api_key_sync(record)))
    }

    fn find_active_key_by_hash<'a>(
        &'a self,
        key_hash: &'a [u8; 32],
    ) -> BoxFuture<'a, Result<Option<ApiKeyRecord>, CoreError>> {
        Box::pin(std::future::ready(
            self.find_active_key_by_hash_sync(key_hash),
        ))
    }

    fn list_api_keys(&self, org_id: OrgId) -> BoxFuture<'_, Result<Vec<ApiKeyRecord>, CoreError>> {
        Box::pin(std::future::ready(self.list_api_keys_sync(org_id)))
    }

    fn revoke_api_key(
        &self,
        key_id: KeyId,
        revoked_at_ms: i64,
    ) -> BoxFuture<'_, Result<bool, CoreError>> {
        Box::pin(std::future::ready(
            self.revoke_api_key_sync(key_id, revoked_at_ms),
        ))
    }

    fn get_or_create_salt(
        &self,
        window: SaltWindow,
        candidate: SaltBytes,
        now_ms: i64,
    ) -> BoxFuture<'_, Result<SaltBytes, CoreError>> {
        Box::pin(std::future::ready(
            self.get_or_create_salt_sync(window, candidate, now_ms),
        ))
    }

    fn prune_salts_before(
        &self,
        rotation: SaltRotation,
        min_window_id: i64,
    ) -> BoxFuture<'_, Result<u64, CoreError>> {
        Box::pin(std::future::ready(
            self.prune_salts_before_sync(rotation, min_window_id),
        ))
    }

    fn list_dashboards(
        &self,
        site_id: SiteId,
    ) -> BoxFuture<'_, Result<Vec<SavedDashboard>, CoreError>> {
        Box::pin(std::future::ready(self.list_dashboards_sync(site_id)))
    }

    fn get_dashboard(
        &self,
        site_id: SiteId,
        dashboard_id: DashboardId,
    ) -> BoxFuture<'_, Result<Option<SavedDashboard>, CoreError>> {
        Box::pin(std::future::ready(
            self.get_dashboard_sync(site_id, dashboard_id),
        ))
    }

    fn upsert_dashboard<'a>(
        &'a self,
        dashboard: &'a SavedDashboard,
    ) -> BoxFuture<'a, Result<SavedDashboard, CoreError>> {
        Box::pin(std::future::ready(self.upsert_dashboard_sync(dashboard)))
    }

    fn delete_dashboard(
        &self,
        site_id: SiteId,
        dashboard_id: DashboardId,
    ) -> BoxFuture<'_, Result<bool, CoreError>> {
        Box::pin(std::future::ready(
            self.delete_dashboard_sync(site_id, dashboard_id),
        ))
    }

    fn list_saved_funnels(
        &self,
        site_id: SiteId,
    ) -> BoxFuture<'_, Result<Vec<SavedFunnel>, CoreError>> {
        Box::pin(std::future::ready(self.list_saved_funnels_sync(site_id)))
    }

    fn get_saved_funnel(
        &self,
        site_id: SiteId,
        funnel_id: FunnelId,
    ) -> BoxFuture<'_, Result<Option<SavedFunnel>, CoreError>> {
        Box::pin(std::future::ready(
            self.get_saved_funnel_sync(site_id, funnel_id),
        ))
    }

    fn upsert_saved_funnel<'a>(
        &'a self,
        funnel: &'a SavedFunnel,
    ) -> BoxFuture<'a, Result<SavedFunnel, CoreError>> {
        Box::pin(std::future::ready(self.upsert_saved_funnel_sync(funnel)))
    }

    fn delete_saved_funnel(
        &self,
        site_id: SiteId,
        funnel_id: FunnelId,
    ) -> BoxFuture<'_, Result<bool, CoreError>> {
        Box::pin(std::future::ready(
            self.delete_saved_funnel_sync(site_id, funnel_id),
        ))
    }
}
