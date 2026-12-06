#![forbid(unsafe_code)]
//! `SQLite` persistence helpers for saved conversion funnels (`saved_funnels` table).

use rotameter_core::error::CoreError;
use rotameter_core::id::{FunnelId, SiteId};
use rotameter_core::types::SavedFunnel;
use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params, types::Type};
use serde_json::Value;

use crate::config::map_sql_err;
use crate::store::SqliteStore;

const FUNNEL_SELECT: &str = "SELECT funnel_id, site_id, name, description, spec_json,
                                    created_at_ms, updated_at_ms
                             FROM saved_funnels";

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

fn decode_saved_funnel(row: &Row<'_>) -> rusqlite::Result<SavedFunnel> {
    let raw_funnel_id: Vec<u8> = row.get(0)?;
    let raw_site_id: Vec<u8> = row.get(1)?;
    let raw_spec: String = row.get(4)?;
    let spec_json: Value = serde_json::from_str(&raw_spec)
        .map_err(|err| rusqlite::Error::FromSqlConversionFailure(4, Type::Text, Box::new(err)))?;
    Ok(SavedFunnel {
        funnel_id: FunnelId::from_bytes(decode_uuid_blob(&raw_funnel_id, 0)?),
        site_id: SiteId::from_bytes(decode_uuid_blob(&raw_site_id, 1)?),
        name: row.get(2)?,
        description: row.get(3)?,
        spec_json,
        created_at_ms: row.get(5)?,
        updated_at_ms: row.get(6)?,
    })
}

pub(crate) fn list_saved_funnel_rows(
    conn: &Connection,
    site_id: SiteId,
) -> Result<Vec<SavedFunnel>, CoreError> {
    let sql = format!("{FUNNEL_SELECT} WHERE site_id = ?1 ORDER BY updated_at_ms DESC, name ASC");
    let mut stmt = conn.prepare(&sql).map_err(map_sql_err)?;
    let rows = stmt
        .query_map([site_id.as_bytes().as_slice()], decode_saved_funnel)
        .map_err(map_sql_err)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(map_sql_err)?);
    }
    Ok(out)
}

pub(crate) fn get_saved_funnel_row(
    conn: &Connection,
    site_id: SiteId,
    funnel_id: FunnelId,
) -> Result<Option<SavedFunnel>, CoreError> {
    let sql = format!("{FUNNEL_SELECT} WHERE site_id = ?1 AND funnel_id = ?2");
    conn.query_row(
        &sql,
        params![
            site_id.as_bytes().as_slice(),
            funnel_id.as_bytes().as_slice(),
        ],
        decode_saved_funnel,
    )
    .optional()
    .map_err(map_sql_err)
}

pub(crate) fn upsert_saved_funnel_row(
    conn: &mut Connection,
    funnel: &SavedFunnel,
) -> Result<SavedFunnel, CoreError> {
    funnel.validate()?;
    let trimmed_name = funnel.name.trim().to_string();
    let spec_text = serde_json::to_string(&funnel.spec_json)
        .map_err(|err| CoreError::Storage(err.to_string()))?;

    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(map_sql_err)?;
    tx.execute(
        "INSERT INTO saved_funnels (
           funnel_id, site_id, name, description, spec_json, created_at_ms, updated_at_ms
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(funnel_id) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           spec_json = excluded.spec_json,
           updated_at_ms = excluded.updated_at_ms
         WHERE saved_funnels.site_id = excluded.site_id",
        params![
            funnel.funnel_id.as_bytes().as_slice(),
            funnel.site_id.as_bytes().as_slice(),
            trimmed_name,
            funnel.description,
            spec_text,
            funnel.created_at_ms,
            funnel.updated_at_ms,
        ],
    )
    .map_err(map_sql_err)?;
    let sql = format!("{FUNNEL_SELECT} WHERE site_id = ?1 AND funnel_id = ?2");
    let saved = tx
        .query_row(
            &sql,
            params![
                funnel.site_id.as_bytes().as_slice(),
                funnel.funnel_id.as_bytes().as_slice(),
            ],
            decode_saved_funnel,
        )
        .optional()
        .map_err(map_sql_err)?
        .ok_or_else(|| {
            CoreError::InvalidQuery("funnel_id belongs to a different site".to_string())
        })?;
    tx.commit().map_err(map_sql_err)?;
    Ok(saved)
}

pub(crate) fn delete_saved_funnel_row(
    conn: &mut Connection,
    site_id: SiteId,
    funnel_id: FunnelId,
) -> Result<bool, CoreError> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(map_sql_err)?;
    let affected = tx
        .execute(
            "DELETE FROM saved_funnels WHERE site_id = ?1 AND funnel_id = ?2",
            params![
                site_id.as_bytes().as_slice(),
                funnel_id.as_bytes().as_slice(),
            ],
        )
        .map_err(map_sql_err)?;
    tx.commit().map_err(map_sql_err)?;
    Ok(affected > 0)
}

impl SqliteStore {
    /// Synchronously lists all saved conversion funnels owned by `site_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn list_saved_funnels_sync(&self, site_id: SiteId) -> Result<Vec<SavedFunnel>, CoreError> {
        self.with_reader(|conn| list_saved_funnel_rows(conn, site_id))
    }

    /// Synchronously fetches a single saved conversion funnel scoped to `site_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn get_saved_funnel_sync(
        &self,
        site_id: SiteId,
        funnel_id: FunnelId,
    ) -> Result<Option<SavedFunnel>, CoreError> {
        self.with_reader(|conn| get_saved_funnel_row(conn, site_id, funnel_id))
    }

    /// Synchronously validates and persists a saved conversion funnel.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] on validation failure or [`CoreError::Storage`] on write failure.
    pub fn upsert_saved_funnel_sync(&self, funnel: &SavedFunnel) -> Result<SavedFunnel, CoreError> {
        self.with_writer(|state| upsert_saved_funnel_row(&mut state.conn, funnel))
    }

    /// Synchronously deletes a saved conversion funnel scoped to `site_id`.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::Storage`] on persistence failure.
    pub fn delete_saved_funnel_sync(
        &self,
        site_id: SiteId,
        funnel_id: FunnelId,
    ) -> Result<bool, CoreError> {
        self.with_writer(|state| delete_saved_funnel_row(&mut state.conn, site_id, funnel_id))
    }
}
