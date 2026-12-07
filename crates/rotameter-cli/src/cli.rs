#![forbid(unsafe_code)]
//! Top-level `clap` CLI definition, global options, and `serve` / ops arguments.

use std::path::PathBuf;

use clap::{Args, Parser, Subcommand};

pub use crate::cli_exchange::{
    BackupArgs, BackupFormat, ExchangePlane, MigrateArgs, OutputFmtArg, RestoreArgs,
};
use crate::cli_sub::{ImportArgs, KeyArgs, QueryArgs, RealtimeArgs, SiteArgs};
use crate::cmd_seed::SeedArgs;
use crate::format::OutputFormat;

/// Unified headless Rotameter analytics CLI.
#[derive(Debug, Parser)]
#[command(
    name = "rotameter",
    version,
    about = "Privacy-first headless web analytics engine & operator CLI"
)]
pub struct Cli {
    /// Global endpoint, database, profile, and formatting options.
    #[command(flatten)]
    pub global: GlobalOpts,

    /// Subcommand to execute.
    #[command(subcommand)]
    pub command: Command,
}

/// Global options accepted across all `rotameter` subcommands.
#[derive(Debug, Default, Clone, Args)]
pub struct GlobalOpts {
    /// Remote Rotameter server base URL (`ROTAMETER_URL`).
    #[arg(long, global = true)]
    pub url: Option<String>,
    /// API Bearer token (`ROTAMETER_TOKEN`).
    #[arg(long, global = true)]
    pub token: Option<String>,
    /// Named profile in `~/.config/rotameter/config.toml` (`ROTAMETER_PROFILE`).
    #[arg(long, global = true)]
    pub profile: Option<String>,
    /// Cloudflare Access Service Token client ID (`CF_ACCESS_CLIENT_ID`).
    #[arg(long, global = true)]
    pub access_id: Option<String>,
    /// Cloudflare Access Service Token client secret (`CF_ACCESS_CLIENT_SECRET`).
    #[arg(long, global = true)]
    pub access_secret: Option<String>,
    /// Explicit path to `config.toml` (`ROTAMETER_CONFIG`).
    #[arg(long, global = true)]
    pub config: Option<PathBuf>,
    /// Local `SQLite` database path or control-plane DSN (`ROTAMETER_DB` / `ROTAMETER_CONTROL_DB`).
    #[arg(long, alias = "control-db", global = true)]
    pub db: Option<String>,
    /// Optional analytics data-plane DSN (`ROTAMETER_ANALYTICS_DB`, e.g. `sqlite://...`).
    #[arg(long, global = true)]
    pub analytics_db: Option<String>,
    /// Output format (`table`, `json`, or `csv`).
    #[arg(long, value_enum, default_value_t = OutputFormat::Table)]
    pub format: OutputFormat,
    /// Suppress non-essential headers/status lines.
    #[arg(long, short = 'q', global = true)]
    pub quiet: bool,
}

/// Top-level `rotameter` subcommands.
#[derive(Debug, Subcommand)]
pub enum Command {
    /// Start the HTTP ingest, query, and admin server.
    Serve(Box<ServeArgs>),
    /// Manage tracked sites (`upsert`, `list`, `show`, `purge`, `delete`).
    Site(SiteArgs),
    /// Manage scoped API keys (`create`, `list`, `revoke`).
    Key(KeyArgs),
    /// Run a composable analytics query against `/v1/query`.
    Query(QueryArgs),
    /// Show trailing 5-minute active visitors and 30-minute pulse.
    Realtime(RealtimeArgs),
    /// Backfill historical hits from `JSONL` or Nginx/Caddy CLF logs.
    Import(ImportArgs),
    /// Generate realistic synthetic multi-day and realtime traffic into a local SQLite DB.
    Seed(SeedArgs),
    /// Create a consistent online `SQLite VACUUM INTO` snapshot or portable Parquet bundle.
    Backup(BackupArgs),
    /// Restore a verified portable Arrow/Parquet directory or `.tar.zst` archive.
    Restore(RestoreArgs),
    /// Stream data between storage DSNs in-memory via Arrow or via `--stage-dir`.
    Migrate(MigrateArgs),
    /// Verify local `SQLite` WAL health or remote `/v1/health` readiness.
    Doctor(DoctorArgs),
    /// Prune expired raw events across sites with `raw_retention_days` configured.
    Prune(PruneArgs),
    /// Start the `stdio` Model Context Protocol server.
    Mcp(McpArgs),
    /// Launch the interactive `ratatui` flight-instrument dashboard.
    Tui,
}

/// Options for `rotameter mcp`.
#[derive(Debug, Default, Clone, Copy, Args)]
pub struct McpArgs {
    /// Expose guarded site/key admin tools (`rm_adm_` required on the server).
    #[arg(long)]
    pub allow_admin: bool,
}

/// Options for `rotameter serve`.
#[derive(Debug, Default, Clone, Args)]
pub struct ServeArgs {
    /// Socket address to bind (`ROTAMETER_BIND`, default `127.0.0.1:8000`).
    #[arg(long)]
    pub bind: Option<String>,
    /// Plaintext `rm_adm_...` admin token seeded idempotently on boot.
    #[arg(long)]
    pub bootstrap_admin_key: Option<String>,
    /// Public URL whose host seeds the default `self_site` slug.
    #[arg(long)]
    pub public_url: Option<String>,
    /// Disable local `self_site` first-boot initialization.
    #[arg(long)]
    pub no_self_site: bool,
    /// Explicitly enable or disable local `self_site` (`--self-site=false`).
    #[arg(long, num_args = 0..=1, default_missing_value = "true", value_parser = clap::value_parser!(bool))]
    pub self_site: Option<bool>,
    /// Override the local `self_site` UID (`site_...`) or slug.
    #[arg(long)]
    pub self_site_id: Option<String>,
    /// `GeoIP` mode (`header` or `mmdb`).
    #[arg(long)]
    pub geoip: Option<String>,
    /// Path to `MaxMind` `.mmdb` database when `--geoip mmdb` is used.
    #[arg(long)]
    pub mmdb_path: Option<PathBuf>,
    /// Trust `CF-*` headers on unauthenticated sockets (`true` or `false`).
    #[arg(long, num_args = 0..=1, default_missing_value = "true", value_parser = clap::value_parser!(bool))]
    pub trusted_proxy: Option<bool>,
    /// Endpoint role served by this node (`all`, `ingest`, or `query`).
    #[arg(long)]
    pub role: Option<String>,
    /// Rotating visitor salt store (`db` or `memory`).
    #[arg(long)]
    pub salt_store: Option<String>,
    /// `DuckDB` `memory_limit` when `--analytics-db duckdb://...` is active (`ROTAMETER_DUCKDB_MEMORY_LIMIT`, default `256MB`).
    #[arg(long)]
    pub duckdb_memory_limit: Option<String>,
    /// `DuckDB` worker thread cap when `--analytics-db duckdb://...` is active (`ROTAMETER_DUCKDB_THREADS`, default `1`).
    #[arg(long)]
    pub duckdb_threads: Option<u32>,
    /// Enable the Streamable HTTP `/mcp` endpoint (`ROTAMETER_ENABLE_MCP_HTTP`, default `false`).
    #[arg(long, num_args = 0..=1, default_missing_value = "true", value_parser = clap::value_parser!(bool))]
    pub enable_mcp_http: Option<bool>,
    /// Expose guarded admin tools on HTTP `/mcp` for `rm_adm_` tokens (`ROTAMETER_MCP_ALLOW_ADMIN`, default `false`).
    #[arg(long, num_args = 0..=1, default_missing_value = "true", value_parser = clap::value_parser!(bool))]
    pub mcp_allow_admin: Option<bool>,
    /// Enable or disable the static Web UI (`on` or `off`; `ROTAMETER_UI`, default `off`).
    #[arg(long)]
    pub ui: Option<String>,
    /// Serve static Web UI assets from a local directory (`ROTAMETER_UI_DIR`).
    #[arg(long)]
    pub ui_dir: Option<PathBuf>,
    /// Local Web UI admin username (`ROTAMETER_ADMIN_USERNAME`, default `admin`).
    #[arg(long)]
    pub admin_username: Option<String>,
    /// Local Web UI admin password (`ROTAMETER_ADMIN_PASSWORD`).
    #[arg(long)]
    pub admin_password: Option<String>,
    /// Pre-hashed local Web UI admin password (`sha256$<salt>$<hex>`; `ROTAMETER_ADMIN_PASSWORD_HASH`).
    #[arg(long)]
    pub admin_password_hash: Option<String>,
    /// Trusted reverse-proxy operator auth header (e.g., `X-Remote-User`; `ROTAMETER_AUTH_TRUSTED_HEADER`).
    #[arg(long)]
    pub auth_trusted_header: Option<String>,
    /// Shared secret required in `X-Rotameter-Proxy-Secret` when `--auth-trusted-header` is active (`ROTAMETER_AUTH_TRUSTED_SECRET`).
    #[arg(long)]
    pub auth_trusted_secret: Option<String>,
    /// Maximum number of non-`self_site` sites allowed via admin endpoints (`ROTAMETER_MAX_SITES`).
    #[arg(long)]
    pub max_sites: Option<usize>,
}

/// Options for `rotameter prune`.
#[derive(Debug, Default, Clone, Args)]
pub struct PruneArgs {
    /// Output format override (`table`, `json`, or `csv`).
    #[command(flatten)]
    pub output: OutputFmtArg,
}

/// Options for `rotameter doctor`.
#[derive(Debug, Default, Clone, Args)]
pub struct DoctorArgs {
    /// Force remote `/v1/health` verification.
    #[arg(long)]
    pub remote: bool,
    /// Force local `SQLite` WAL verification.
    #[arg(long)]
    pub local: bool,
    /// Output format override (`table`, `json`, or `csv`).
    #[command(flatten)]
    pub output: OutputFmtArg,
}
