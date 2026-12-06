#![forbid(unsafe_code)]
//! Synchronous control-plane helpers on [`SqliteStore`].

use rotameter_core::error::CoreError;
use rotameter_core::id::{KeyId, OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{SaltBytes, SaltWindow};
use rotameter_core::storage::StorageCapabilities;
use rotameter_core::types::{ApiKeyRecord, Org, SaltRotation, Site};

use super::{keys, salts, sites};
use crate::store::SqliteStore;

impl SqliteStore {
    /// Returns the `SQLite` backend's declared [`StorageCapabilities`].
    pub const fn capabilities_sync(&self) -> StorageCapabilities {
        StorageCapabilities {
            supports_raw_event_log: true,
            supports_arbitrary_distinct_visitors: true,
            supports_multi_node_concurrent_writes: false,
            supports_sql_funnels: true,
            supports_raw_append_only: false,
            supports_control_plane: true,
            supports_analytics_data_plane: true,
        }
    }

    /// Synchronously ensures the local default organization exists and returns it.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn ensure_default_org_sync(&self, now_ms: i64) -> Result<Org, CoreError> {
        self.with_writer(|state| sites::ensure_default_org_row(&state.conn, now_ms))
    }

    /// Synchronously creates or updates a site idempotently.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on constraint or persistence failure.
    pub fn upsert_site_sync(&self, site: &Site) -> Result<Site, CoreError> {
        self.with_writer(|state| sites::upsert_site_row(&mut state.conn, site))
    }

    /// Synchronously resolves a site by immutable UID or org-unique slug.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn resolve_site_sync(
        &self,
        org_id: OrgId,
        site_ref: &SiteRef,
    ) -> Result<Option<Site>, CoreError> {
        self.with_reader(|conn| sites::resolve_site_row(conn, org_id, site_ref))
    }

    /// Synchronously lists all sites owned by `org_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn list_sites_sync(&self, org_id: OrgId) -> Result<Vec<Site>, CoreError> {
        self.with_reader(|conn| sites::list_site_rows(conn, org_id))
    }

    /// Synchronously deletes a site and cascades its associated rows.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn delete_site_sync(&self, site_id: SiteId) -> Result<bool, CoreError> {
        self.with_writer(|state| {
            sites::delete_site_cascade(&mut state.conn, &mut state.interner, site_id)
        })
    }

    /// Synchronously persists metadata and `SHA-256` hash for a newly minted API key.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn create_api_key_sync(&self, record: &ApiKeyRecord) -> Result<(), CoreError> {
        self.with_writer(|state| keys::insert_api_key(&state.conn, record))
    }

    /// Synchronously looks up an active (non-revoked) API key record by `SHA-256` token digest.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn find_active_key_by_hash_sync(
        &self,
        key_hash: &[u8; 32],
    ) -> Result<Option<ApiKeyRecord>, CoreError> {
        self.with_reader(|conn| keys::query_active_key_by_hash(conn, key_hash))
    }

    /// Synchronously lists non-sensitive metadata for API keys owned by `org_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn list_api_keys_sync(&self, org_id: OrgId) -> Result<Vec<ApiKeyRecord>, CoreError> {
        self.with_reader(|conn| keys::query_api_keys(conn, org_id))
    }

    /// Synchronously revokes an API key at `revoked_at_ms`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn revoke_api_key_sync(
        &self,
        key_id: KeyId,
        revoked_at_ms: i64,
    ) -> Result<bool, CoreError> {
        self.with_writer(|state| keys::mark_key_revoked(&state.conn, key_id, revoked_at_ms))
    }

    /// Synchronously retrieves or creates the rotating salt for `window`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn get_or_create_salt_sync(
        &self,
        window: SaltWindow,
        candidate: SaltBytes,
        now_ms: i64,
    ) -> Result<SaltBytes, CoreError> {
        self.with_writer(|state| {
            salts::get_or_create_salt_row(&state.conn, window, candidate, now_ms)
        })
    }

    /// Synchronously deletes persisted salt windows older than `min_window_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn prune_salts_before_sync(
        &self,
        rotation: SaltRotation,
        min_window_id: i64,
    ) -> Result<u64, CoreError> {
        self.with_writer(|state| {
            salts::prune_salts_before_rows(&state.conn, rotation, min_window_id)
        })
    }
}
