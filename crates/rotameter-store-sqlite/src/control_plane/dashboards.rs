#![forbid(unsafe_code)]
//! `SQLite` persistence helpers for saved dashboards (`dashboards` table).

use rotameter_core::error::CoreError;
use rotameter_core::id::{DashboardId, SiteId};
use rotameter_core::types::SavedDashboard;
use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params, types::Type};
use serde_json::Value;

use crate::config::map_sql_err;
use crate::store::SqliteStore;

const DASHBOARD_SELECT: &str = "SELECT dashboard_id, site_id, name, description, spec_json,
                                       created_at_ms, updated_at_ms
                                FROM dashboards";

fn decode_uuid_blob(bytes: &[u8], col: usize) -> rusqlite::Result<[u8; 16]> {
    bytes.try_into().map_err(|_| {
        rusqlite::Error::FromSqlConversionFailure(
            col,
            Type::Blob,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("expected 16-byte BLOB, got {} bytes", bytes.len()),
            )),
        )
    })
}

fn decode_dashboard(row: &Row<'_>) -> rusqlite::Result<SavedDashboard> {
    let raw_dash_id: Vec<u8> = row.get(0)?;
    let raw_site_id: Vec<u8> = row.get(1)?;
    let raw_spec: String = row.get(4)?;
    let spec_json: Value = serde_json::from_str(&raw_spec)
        .map_err(|err| rusqlite::Error::FromSqlConversionFailure(4, Type::Text, Box::new(err)))?;
    Ok(SavedDashboard {
        dashboard_id: DashboardId::from_bytes(decode_uuid_blob(&raw_dash_id, 0)?),
        site_id: SiteId::from_bytes(decode_uuid_blob(&raw_site_id, 1)?),
        name: row.get(2)?,
        description: row.get(3)?,
        spec_json,
        created_at_ms: row.get(5)?,
        updated_at_ms: row.get(6)?,
    })
}

pub(crate) fn list_dashboard_rows(
    conn: &Connection,
    site_id: SiteId,
) -> Result<Vec<SavedDashboard>, CoreError> {
    let sql =
        format!("{DASHBOARD_SELECT} WHERE site_id = ?1 ORDER BY updated_at_ms DESC, name ASC");
    let mut stmt = conn.prepare(&sql).map_err(map_sql_err)?;
    let rows = stmt
        .query_map([site_id.as_bytes().as_slice()], decode_dashboard)
        .map_err(map_sql_err)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(map_sql_err)?);
    }
    Ok(out)
}

pub(crate) fn get_dashboard_row(
    conn: &Connection,
    site_id: SiteId,
    dashboard_id: DashboardId,
) -> Result<Option<SavedDashboard>, CoreError> {
    let sql = format!("{DASHBOARD_SELECT} WHERE site_id = ?1 AND dashboard_id = ?2");
    conn.query_row(
        &sql,
        params![
            site_id.as_bytes().as_slice(),
            dashboard_id.as_bytes().as_slice(),
        ],
        decode_dashboard,
    )
    .optional()
    .map_err(map_sql_err)
}

pub(crate) fn upsert_dashboard_row(
    conn: &mut Connection,
    dashboard: &SavedDashboard,
) -> Result<SavedDashboard, CoreError> {
    dashboard.validate()?;
    let trimmed_name = dashboard.name.trim().to_string();
    let spec_text = serde_json::to_string(&dashboard.spec_json)
        .map_err(|err| CoreError::Storage(err.to_string()))?;

    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(map_sql_err)?;
    tx.execute(
        "INSERT INTO dashboards (
           dashboard_id, site_id, name, description, spec_json, created_at_ms, updated_at_ms
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(dashboard_id) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           spec_json = excluded.spec_json,
           updated_at_ms = excluded.updated_at_ms
         WHERE dashboards.site_id = excluded.site_id",
        params![
            dashboard.dashboard_id.as_bytes().as_slice(),
            dashboard.site_id.as_bytes().as_slice(),
            trimmed_name,
            dashboard.description,
            spec_text,
            dashboard.created_at_ms,
            dashboard.updated_at_ms,
        ],
    )
    .map_err(map_sql_err)?;
    let sql = format!("{DASHBOARD_SELECT} WHERE site_id = ?1 AND dashboard_id = ?2");
    let saved = tx
        .query_row(
            &sql,
            params![
                dashboard.site_id.as_bytes().as_slice(),
                dashboard.dashboard_id.as_bytes().as_slice(),
            ],
            decode_dashboard,
        )
        .optional()
        .map_err(map_sql_err)?
        .ok_or_else(|| {
            CoreError::InvalidQuery("dashboard_id belongs to a different site".to_string())
        })?;
    tx.commit().map_err(map_sql_err)?;
    Ok(saved)
}

pub(crate) fn delete_dashboard_row(
    conn: &mut Connection,
    site_id: SiteId,
    dashboard_id: DashboardId,
) -> Result<bool, CoreError> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(map_sql_err)?;
    let affected = tx
        .execute(
            "DELETE FROM dashboards WHERE site_id = ?1 AND dashboard_id = ?2",
            params![
                site_id.as_bytes().as_slice(),
                dashboard_id.as_bytes().as_slice(),
            ],
        )
        .map_err(map_sql_err)?;
    tx.commit().map_err(map_sql_err)?;
    Ok(affected > 0)
}

impl SqliteStore {
    /// Synchronously lists all saved dashboards owned by `site_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn list_dashboards_sync(&self, site_id: SiteId) -> Result<Vec<SavedDashboard>, CoreError> {
        self.with_reader(|conn| list_dashboard_rows(conn, site_id))
    }

    /// Synchronously fetches a single saved dashboard scoped to `site_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn get_dashboard_sync(
        &self,
        site_id: SiteId,
        dashboard_id: DashboardId,
    ) -> Result<Option<SavedDashboard>, CoreError> {
        self.with_reader(|conn| get_dashboard_row(conn, site_id, dashboard_id))
    }

    /// Synchronously validates and persists a saved dashboard.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] on validation failure or [`CoreError::Storage`] on write failure.
    pub fn upsert_dashboard_sync(
        &self,
        dashboard: &SavedDashboard,
    ) -> Result<SavedDashboard, CoreError> {
        self.with_writer(|state| upsert_dashboard_row(&mut state.conn, dashboard))
    }

    /// Synchronously deletes a saved dashboard scoped to `site_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn delete_dashboard_sync(
        &self,
        site_id: SiteId,
        dashboard_id: DashboardId,
    ) -> Result<bool, CoreError> {
        self.with_writer(|state| delete_dashboard_row(&mut state.conn, site_id, dashboard_id))
    }
}
