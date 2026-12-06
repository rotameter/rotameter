#![forbid(unsafe_code)]
//! `DuckDB` row readers for funnels, flows, and attribution conversions.

use duckdb::{Connection, params_from_iter, types::Value};
use rotameter_core::analytics::{
    AttributionSpec, ConversionEventRow, FlowEventRow, FunnelEventRow, SessionTouchRow,
};
use rotameter_core::error::CoreError;
use rotameter_core::types::Site;

use crate::store::map_duck_err;

pub(crate) fn base_params(site: &Site, from_ms: i64, to_ms: i64) -> Vec<Value> {
    vec![
        Value::Blob(site.site_id.as_bytes().to_vec()),
        Value::BigInt(from_ms),
        Value::BigInt(to_ms),
    ]
}

fn blob16(raw: Vec<u8>) -> Result<[u8; 16], CoreError> {
    raw.try_into()
        .map_err(|_| CoreError::Storage("expected 16-byte identifier blob".to_string()))
}

pub(crate) fn read_funnel_rows(
    conn: &Connection,
    sql: &str,
    params: &[Value],
) -> Result<Vec<FunnelEventRow>, CoreError> {
    let mut stmt = conn.prepare(sql).map_err(map_duck_err)?;
    let mut cursor = stmt
        .query(params_from_iter(params.iter()))
        .map_err(map_duck_err)?;
    let mut out = Vec::new();
    while let Some(row) = cursor.next().map_err(map_duck_err)? {
        out.push(FunnelEventRow {
            session_id: blob16(row.get(0).map_err(map_duck_err)?)?,
            visitor_id: blob16(row.get(1).map_err(map_duck_err)?)?,
            ts_ms: row.get(2).map_err(map_duck_err)?,
            seq_in_session: row.get(3).map_err(map_duck_err)?,
            event_name: row.get(4).map_err(map_duck_err)?,
            path: row.get(5).map_err(map_duck_err)?,
        });
    }
    Ok(out)
}

pub(crate) fn read_flow_rows(
    conn: &Connection,
    sql: &str,
    params: &[Value],
) -> Result<Vec<FlowEventRow>, CoreError> {
    let mut stmt = conn.prepare(sql).map_err(map_duck_err)?;
    let mut cursor = stmt
        .query(params_from_iter(params.iter()))
        .map_err(map_duck_err)?;
    let mut out = Vec::new();
    while let Some(row) = cursor.next().map_err(map_duck_err)? {
        out.push(FlowEventRow {
            session_id: blob16(row.get(0).map_err(map_duck_err)?)?,
            ts_ms: row.get(1).map_err(map_duck_err)?,
            seq_in_session: row.get(2).map_err(map_duck_err)?,
            path: row.get(3).map_err(map_duck_err)?,
        });
    }
    Ok(out)
}

pub(crate) fn read_touch_rows(
    conn: &Connection,
    sql: &str,
    params: &[Value],
) -> Result<Vec<SessionTouchRow>, CoreError> {
    let mut stmt = conn.prepare(sql).map_err(map_duck_err)?;
    let mut cursor = stmt
        .query(params_from_iter(params.iter()))
        .map_err(map_duck_err)?;
    let mut out = Vec::new();
    while let Some(row) = cursor.next().map_err(map_duck_err)? {
        out.push(SessionTouchRow {
            visitor_id: blob16(row.get(0).map_err(map_duck_err)?)?,
            started_at_ms: row.get(1).map_err(map_duck_err)?,
            dim_value: row.get(2).map_err(map_duck_err)?,
        });
    }
    Ok(out)
}

pub(crate) fn read_conversion_rows(
    conn: &Connection,
    site: &Site,
    from_ms: i64,
    to_ms: i64,
    spec: &AttributionSpec,
) -> Result<Vec<ConversionEventRow>, CoreError> {
    let mut params = base_params(site, from_ms, to_ms);
    params.push(Value::Text(spec.goal_event.trim().to_string()));
    let path_clause = if let Some(prefix) = &spec.goal_path_prefix {
        params.push(Value::Text(format!("{}%", escape_like(prefix))));
        " AND e.path LIKE ?5 ESCAPE '\\'"
    } else {
        ""
    };
    let sql = format!(
        "SELECT e.visitor_id, e.ts_ms, e.props_json
         FROM events e
         WHERE e.site_id = ?1 AND e.ts_ms >= ?2 AND e.ts_ms < ?3
           AND e.event_kind = ?4 {path_clause}
         ORDER BY e.ts_ms ASC, e.seq_in_session ASC"
    );
    let mut stmt = conn.prepare(&sql).map_err(map_duck_err)?;
    let mut cursor = stmt
        .query(params_from_iter(params.iter()))
        .map_err(map_duck_err)?;
    let mut out = Vec::new();
    while let Some(row) = cursor.next().map_err(map_duck_err)? {
        out.push(ConversionEventRow {
            visitor_id: blob16(row.get(0).map_err(map_duck_err)?)?,
            ts_ms: row.get(1).map_err(map_duck_err)?,
            props_json: row.get(2).map_err(map_duck_err)?,
        });
    }
    Ok(out)
}

fn escape_like(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        if matches!(ch, '\\' | '%' | '_') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}
