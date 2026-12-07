#![forbid(unsafe_code)]
//! Tracing setup, `TcpListener` lifecycle, and graceful `SIGTERM`/`SIGINT` drain.

use std::time::Duration;

use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

use crate::config::{ServerConfig, ServerError};
use crate::handlers::build_router;
use crate::state::{AppState, ServerStores};

/// Initializes `RUST_LOG`-configurable structured tracing subscriber for CLI/server runs.
pub fn init_tracing() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .try_init();
}

/// Starts the HTTP server on `config.bind_unix` (if set) or `config.bind_addr` and blocks until
/// `SIGINT` or `SIGTERM`, draining queued batches and checkpointing WAL storage before returning.
///
/// # Errors
///
/// Returns [`ServerError`] if initialization, socket binding, serving, or WAL checkpoint fails.
pub async fn serve(config: ServerConfig, stores: ServerStores) -> Result<(), ServerError> {
    let state = AppState::new(stores.clone(), &config).await?;
    let router = build_router(state.clone());

    if let Some(ref sock_path) = config.bind_unix {
        serve_unix(sock_path, router).await?;
    } else {
        let listener = TcpListener::bind(config.bind_addr)
            .await
            .map_err(|err| ServerError::new(format!("cannot bind {}: {err}", config.bind_addr)))?;
        tracing::info!(bind = %config.bind_addr, "rotameter HTTP server listening");

        axum::serve(listener, router)
            .with_graceful_shutdown(shutdown_signal())
            .await
            .map_err(|err| ServerError::new(format!("HTTP server error: {err}")))?;
    }

    let drain_timeout = Duration::from_secs(config.shutdown_timeout_secs.max(1));
    state.ingest.shutdown(drain_timeout).await;
    stores
        .analytics
        .flush_shutdown()
        .await
        .map_err(|err| ServerError::new(format!("analytics shutdown flush failed: {err}")))?;
    stores
        .control
        .flush_shutdown()
        .await
        .map_err(|err| ServerError::new(format!("control-plane shutdown flush failed: {err}")))?;
    tracing::info!("rotameter server drained and stopped cleanly");
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut sigterm) => {
                let _ = sigterm.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
}

#[cfg(unix)]
async fn serve_unix(sock_path: &std::path::Path, router: axum::Router) -> Result<(), ServerError> {
    if let Some(parent) = sock_path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent).map_err(|err| {
            ServerError::new(format!(
                "cannot create socket directory {}: {err}",
                parent.display()
            ))
        })?;
    }
    if sock_path.exists() {
        std::fs::remove_file(sock_path).map_err(|err| {
            ServerError::new(format!(
                "cannot remove stale socket {}: {err}",
                sock_path.display()
            ))
        })?;
    }
    let listener = tokio::net::UnixListener::bind(sock_path).map_err(|err| {
        ServerError::new(format!("cannot bind unix://{}: {err}", sock_path.display()))
    })?;
    tracing::info!(unix_socket = %sock_path.display(), "rotameter HTTP server listening");
    let res = axum::serve(listener, router)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .map_err(|err| ServerError::new(format!("HTTP server error: {err}")));
    let _ = std::fs::remove_file(sock_path);
    res
}

#[cfg(not(unix))]
async fn serve_unix(
    _sock_path: &std::path::Path,
    _router: axum::Router,
) -> Result<(), ServerError> {
    Err(ServerError::new(
        "unix:// bind sockets are only supported on Unix platforms",
    ))
}
