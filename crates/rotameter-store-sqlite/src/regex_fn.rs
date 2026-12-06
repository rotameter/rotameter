#![forbid(unsafe_code)]
//! Bounded `REGEXP` scalar function registration for `SQLite` connections.

use std::cell::RefCell;

use regex::Regex;
use rotameter_core::error::CoreError;
use rotameter_core::query::compile_bounded_regex;
use rusqlite::Connection;
use rusqlite::functions::FunctionFlags;

use crate::config::map_sql_err;

thread_local! {
    static REGEX_CACHE: RefCell<Option<(String, Regex)>> = const { RefCell::new(None) };
}

/// Registers the deterministic UTF-8 `regexp(pattern, text)` scalar function on `conn`.
///
/// # Errors
///
/// Returns [`CoreError::Storage`] if `SQLite` refuses to register the scalar function.
pub(crate) fn register_regexp(conn: &Connection) -> Result<(), CoreError> {
    conn.create_scalar_function(
        "regexp",
        2,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |ctx| {
            let pattern = ctx.get_raw(0).as_str().map_err(|e| {
                rusqlite::Error::UserFunctionError(Box::new(std::io::Error::new(
                    std::io::ErrorKind::InvalidInput,
                    format!("regexp pattern must be text: {e}"),
                )))
            })?;
            let text = ctx.get_raw(1).as_str().map_err(|e| {
                rusqlite::Error::UserFunctionError(Box::new(std::io::Error::new(
                    std::io::ErrorKind::InvalidInput,
                    format!("regexp target must be text: {e}"),
                )))
            })?;
            REGEX_CACHE.with(|cell| {
                let mut cache = cell.borrow_mut();
                let needs_compile = cache.as_ref().is_none_or(|(cached, _)| cached != pattern);
                if needs_compile {
                    let compiled = compile_bounded_regex(pattern).map_err(|err| {
                        rusqlite::Error::UserFunctionError(Box::new(std::io::Error::new(
                            std::io::ErrorKind::InvalidInput,
                            err.to_string(),
                        )))
                    })?;
                    *cache = Some((pattern.to_string(), compiled));
                }
                Ok(cache.as_ref().is_some_and(|(_, re)| re.is_match(text)))
            })
        },
    )
    .map_err(map_sql_err)
}
