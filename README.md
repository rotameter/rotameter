<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/brand/logo-light.svg">
    <img alt="Rotameter" src="./assets/brand/logo-light.svg" width="56" height="56">
  </picture>

  <h1>Rotameter</h1>
  <p><strong>A single-binary, privacy-first, headless web analytics engine in Rust.</strong></p>
  <p><code>MIT OR Apache-2.0</code> · Rust edition <code>2024</code> (MSRV <code>1.100</code>) · Latest release: <code>v0.3.1</code></p>
</div>

Rotameter is engineered for unattended durability on a **`1 vCPU / 1 GB RAM`** VM with zero cookies, zero persisted raw IPs, zero ClickHouse/PostgreSQL dependencies, and a clean-sheet `/v1/*` contract backed by bundled SQLite WAL + daily rollups.

---

## Verified Budgets & Benchmarks

Measured on release builds via [`scripts/run-release-gates.sh`](./scripts/run-release-gates.sh):

| Metric | Budget | Measured (`0.1.0` pre-release) |
| --- | --- | --- |
| **Idle RSS** | `< 40 MB` | **`5 MB`** (`5,684 KiB`) |
| **Peak RSS** (5k burst + query) | `< 128 MB` | **`14 MB`** (`14,640 KiB`) |
| **Collector [`assets/collect.js`](./assets/collect.js)** | `<= 1,536 B` gzip | **`735 B`** gzip (`1,385 B` raw) |
| **Web UI bundle (`--features ui`)** | `<= 250 KB` gzip init / `<= 1.5 MB` dist | **`102.6 KB`** gzip init (`105,038 B`) / **`979 KB`** dist (`1,002,841 B`) |
| **`30d` query SLA (`1M` events / `250k` sessions)** | `p95 < 25 ms` | **`p50 = 2.30 ms`, `p95 = 5.36 ms`, `p99 = 7.98 ms`** |
| **Memory & runtime safety** | `#![forbid(unsafe_code)]` | Enforced workspace-wide, zero non-test `unwrap`/`expect`/`panic!` |

---

## Key Capabilities (`0.3.0`)

- **Headless `/v1/*` engine:** Scoped SHA-256 Bearer tokens (`rm_ing_`, `rm_rd_`, `rm_adm_`), bounded `16,384`-event MPSC ingest ring buffer, graceful `SIGTERM` drain, `/v1/query` (`JSON` & `RFC 4180` CSV), `/v1/sites/{site}/realtime`, idempotent `/v1/admin/*`, zero-downtime `POST /v1/admin/backup`, and per-IP rate limiting.
- **Optional embedded Web UI (`--features ui`, `--ui=on|off`, `--ui-dir`):** Static zero-Node-runtime Bun-workspace dashboard (`@rotameter/ui`, `@rotameter/plugin-sdk`, lazy-loaded `overview`, `breakdowns`, `realtime`, `admin`, and `cluster` plugins), Drafting Vellum & Avionics Night CAD/flight-instrument themes, WCAG 2.2 AA contrast, hybrid pinned HUD + `1px` crosshair popover charts (`click` to lock, `←`/`→` scrub, inline KPI sparklines), virtualized breakdowns with CSV/Parquet export, `/v1/capabilities` handshake (with optional local `self_site` dogfooding), and `/v1/auth/*` operator auth (local admin credentials, OIDC + PKCE, `HttpOnly` session cookies with CSRF protection, and Cloudflare Access passthrough while keeping visitor collection strictly cookieless).
- **Privacy & session accuracy:** Cookieless `HMAC-SHA256` rotating salt (`daily` with 30m midnight UTC grace carryover, opt-in `weekly`/`monthly`, DB-backed via `--salt-store=db|memory`), 30m sliding session metrics (visits, bounce rate, visit duration, entry/exit), compiled-in bot filter, `CF-IPCountry` header + optional `.mmdb` GeoIP, URL/UTM normalization, cardinality caps into `(other)`, and local-only `self_site` initialization (never phones home).
- **Multi-path collection & streaming logs:** Sub-kilobyte `GET /v1/collect.js`, zero-JS `1x1` `/v1/pixel.gif`, `POST /v1/events/batch`, streaming proxy log receivers (`rotameter import --stdin`, `--unix-socket`, `--follow`, `caddy-json`/`clf`/`jsonl`), and first-party **Astro + Cloudflare Workers** proxy & SSR helper ([`@rotameter/astro-cloudflare`](./integrations/astro-cloudflare/README.md)).
- **OLTP/OLAP storage split, Arrow portability & DuckDB:** Runtime-agnostic `ControlPlaneStore` / `AnalyticsDataPlane` split (`--control-db`, `--analytics-db`, `--role=all|ingest|query`), bundled SQLite WAL + rollups, feature-gated `rotameter-arrow` canonical Parquet/JSON `.tar.zst` `backup`/`restore`/`migrate`, and opt-in DuckDB OLAP (`--features duckdb`, `Dockerfile.duckdb`, VM-safe `256MB` / `1`-thread defaults).
- **Operator interfaces:** Unified `rotameter` CLI (plus `rotameter seed` demo generator), `stdio` MCP server (`rotameter mcp` with opt-in `--allow-admin`), Streamable HTTP `/mcp` (`--enable-mcp-http` + `--mcp-allow-admin`), and interactive `ratatui` flight-instrument TUI (`rotameter tui`).

---

## Quickstart

Build the unified `rotameter` binary from source (or install directly from crates.io via `cargo install rotameter-cli --features ui`, which bundles prebuilt static UI assets via `rotameter-ui` without requiring Bun locally) and audition locally with synthetic traffic (`rotameter seed`):

```bash
cargo build --release --bin rotameter
export PATH="$PWD/target/release:$PATH"

# 1. Seed 30 days of realistic synthetic curves + live visitors into /tmp/demo.db
rotameter --db /tmp/demo.db seed --site demo.local --days 30 --sessions-per-day 240 --realtime-visitors 18

# 2. Mint a read-only token or boot the daemon with an admin bootstrap key
export ROTAMETER_URL=http://127.0.0.1:8000
export ROTAMETER_TOKEN=rm_adm_dev_local_bootstrap
rotameter --db /tmp/demo.db serve --bind 127.0.0.1:8000 --bootstrap-admin-key "$ROTAMETER_TOKEN" &

# 3. Query from CLI, launch the interactive TUI, or connect an MCP client
rotameter query demo.local --range 30d --group-by path --compare
rotameter tui
rotameter mcp   # newline-delimited JSON-RPC 2.0 over stdio

# Optional: build with the embedded Web UI and serve it at http://127.0.0.1:8000
# (cd ui && bun install --frozen-lockfile && bun run build)
# cargo build --release --bin rotameter --features ui
# rotameter --db /tmp/demo.db serve --bind 127.0.0.1:8000 --ui=on --admin-password dev-password
```

---

## Flight-Instrument Web UI (`--ui=on`)

Release binaries and `cargo install rotameter-cli --features ui` embed the optional static Web UI via `rotameter-ui` (disabled at runtime until `--ui=on` or `--ui-dir <path>` is passed) with zero Node/Bun runtime required when serving.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/screenshots/dashboard-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./assets/screenshots/dashboard-light.png">
    <img alt="Rotameter Web UI Overview Dashboard" src="./assets/screenshots/dashboard-light.png" width="880">
  </picture>
</p>

### Enabling & Highlights

```bash
# Serve the embedded Web UI on http://127.0.0.1:8000 (or override assets with --ui-dir ui/dist)
rotameter --db /tmp/demo.db serve --bind 127.0.0.1:8000 --ui=on --admin-password dev-password
```

- **Themes & density:** `Drafting Vellum` (light) and `Avionics Night` (dark) CAD/flight-instrument palettes meeting WCAG 2.2 AA contrast, with `Compact`, `Standard`, and `Comfortable` spacing densities.
- **Interactive charts:** Hybrid pinned HUD readout + crisp `1px` crosshair popover (`click` to lock interval inspection, `←`/`→` keyboard scrubbing), inline KPI sparklines, `AVG`/`PEAK` annotations, and accessible tabular fallback.
- **Lazy-loaded views:** Overview telemetry, virtualized Breakdowns (Pages, Referrers, UTM, Tech/Geo with click-to-filter pills and CSV/Parquet export), 5m/30m Realtime pulse, site/key Admin, and single-node Cluster/role health.
- **Cookieless tracking + operator auth:** Visitor collection (`collect.js`, `pixel.gif`, `/v1/events`) stays 100% cookieless while `/v1/auth/*` supports local admin login, OIDC + PKCE (`HttpOnly` CSRF-protected session cookies), and Cloudflare Access passthrough.

---

## Flight-Instrument TUI (`rotameter tui`)

`rotameter tui` renders a real-time `ratatui` flight-instrument dashboard backed by `/v1/query` and `/v1/sites/{site}/realtime` with non-blocking `30s` background polling:

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ ROTAMETER // example.com    [1:24H] [2:7D] [*3:30D*] [4:12M] [5:ALL]          ● 18 LIVE  │
├──────────────────────────────┬───────────────────────────────────────────────────────────┤
│ VISITORS       1,842    +22% │  █                                                        │
│ PAGEVIEWS      4,190    +27% │  █ ▆       ▇   ▅                                          │
│ VISITS         2,110    +24% │  █ █ ▄ ▂ ▅ █ ▆ █ ▄ █ ▇ ▃ ▆ █ ▅ ▇ ▄ ▆ █ ▃ ▅ ▇ ▓            │
│ VIEWS/VISIT     1.99     +2% │  2026.10.24 ───────────────────────────▶ TODAY (11.22)    │
│ BOUNCE RATE    48.2%     -3% │  CURSOR: 2026.11.14 · 112 VISITORS · 248 VIEWS            │
│ AVG DURATION  01m34s     +7% │  ACTIVE FILTER: [country=US] (Esc to clear)               │
├──────────────────────────────┴───────────────────────────────────────────────────────────┤
│ BREAKDOWN [Tab]: *PAGES* | SOURCES | GEO | TECH | EVENTS                                 │
│ ITEM                                                       SHARE            VISITORS     │
│ > /projects/rotameter                                      22.4%                 412     │
│   /blog/sqlite-wal-analytics                               16.1%                 297     │
│   /                                                        14.8%                 273     │
└──────────────────────────────────────────────────────────────────────────────────────────┘
 [s] site  [1-5] range  [←/→] scrub bar  [Tab] panel  [Enter] filter  [Esc] clear  [?] help
```

### Launching & Keybindings

- **Launch against a live server or local demo DB:**
  ```bash
  # Direct flags or environment variables (ROTAMETER_URL / ROTAMETER_TOKEN)
  rotameter --url http://127.0.0.1:8000 --token rm_rd_... tui

  # Or save defaults in ~/.config/rotameter/config.toml and run:
  rotameter tui
  ```
- **Navigate & drill down:**
  - `1`–`5`: switch time window (`24H`, `7D`, `30D`, `12M`, `ALL`)
  - `←`/`→` (`h`/`l`): scrub horizontally across chart bars and roll the `CURSOR:` headline readout (`TODAY` bar highlighted in cyan)
  - `↑`/`↓` (`j`/`k`) + `Enter`: push the selected row (`PAGES`, `SOURCES`, `GEO`, `TECH`, `EVENTS`) as an active filter; `Esc` pops it
  - `Tab` / `Shift+Tab`: cycle breakdown panels · `s`: open site switcher · `r`: manual refresh · `?`: help · `q`: quit

---

## CLI Commands

| Command | Mode | Summary |
| --- | --- | --- |
| `rotameter serve` | Local DB | Run the HTTP ingest/query/admin daemon (`--bind`, `--control-db`, `--analytics-db`, `--role`, `--salt-store`, `--duckdb-memory-limit`, `--duckdb-threads`, `--ui`, `--ui-dir`, `--enable-mcp-http`, `--mcp-allow-admin`, `--public-url`, `--no-self-site`, `--geoip`, `--trusted-proxy`) |
| `rotameter site` | Local or Remote | `upsert`, `list`, `show`, `purge`, `delete` |
| `rotameter key` | Local or Remote | `create`, `list`, `revoke` (`ingest`, `read`, `admin` scopes) |
| `rotameter query` | Remote API | Query summary, timeseries, and breakdowns (`--range`, `--group-by`, `--filter`, `--compare`, `--format table\|json\|csv`) |
| `rotameter realtime` | Remote API | Stream 5-minute active visitors and 30-minute pulse (`--watch`) |
| `rotameter import` | Local or Remote | Backfill or stream Apache/Nginx/Caddy logs (`--stdin`, `--unix-socket`, `--follow`, `--input-format clf\|jsonl\|caddy-json`, `--dry-run`) |
| `rotameter seed` | Local DB | Generate repeatable multi-day diurnal traffic & live visitors (`--site`, `--days`, `--sessions-per-day`, `--realtime-visitors`, `--seed`, `--reset`) |
| `rotameter backup` | Local DB | Online SQLite `VACUUM INTO` snapshot or `--format portable` Arrow/Parquet `.tar.zst` bundle (`--features arrow`) |
| `rotameter restore` | Local DB | Restore a verified portable Arrow/Parquet directory or `.tar.zst` archive (`--plane all\|control\|analytics`) |
| `rotameter migrate` | Local DB | Stream data between storage DSNs (`sqlite://`, `duckdb://`) in-memory via Arrow or via `--stage-dir` |
| `rotameter doctor` | Local or Remote | Verify local WAL health/pragmas or remote `/v1/health` + Cloudflare Access auth |
| `rotameter mcp` | Remote API (`stdio`) | Start `stdio` MCP server (`7` read-only tools by default; opt-in `--allow-admin` for `5` guarded admin tools) |
| `rotameter tui` | Remote API | Launch interactive `ratatui` dashboard (`s`, `1`–`5`, `←`/`→`, `Tab`, `Enter`/`Esc`, `?`, `q`) |

---

## Deployment, Integrations & Brand Assets

- **Production deployment:** Multi-arch `musl`/macOS release workflow, distroless `Dockerfile` + `Dockerfile.duckdb`, hardened `systemd` unit (`MemoryMax=256M`), Litestream → R2 replication, and verified restore drill — see [`infra/README.md`](./infra/README.md).
- **Astro & Cloudflare Workers:** Zero-dependency edge proxy (`/api/r.js`, `/api/e` via `waitUntil()`), bundled CSP-safe beacon (`@rotameter/astro-cloudflare/beacon`), and SSR `trackServerHit()` helper — see [`integrations/astro-cloudflare/README.md`](./integrations/astro-cloudflare/README.md).
- **Brand & favicons:** SVG symbol sprite ([`assets/brand/icons-sprite.svg`](./assets/brand/icons-sprite.svg)), standalone icons ([`assets/brand/icons/`](./assets/brand/icons)), adaptive light/dark favicon ([`assets/brand/favicon.svg`](./assets/brand/favicon.svg)), multi-size [`favicon.ico`](./assets/brand/favicon.ico), Apple/PWA PNGs (`16`, `32`, `180`, `192`, `512`), and [`site.webmanifest`](./assets/brand/site.webmanifest).

---

## Documentation & Roadmap

SemVer progression: **`0.1.0`** *(headless engine)* → **`0.2.0`** *(OLTP/OLAP storage split, Arrow portability, DuckDB)* → **`0.3.0`** *(initial Web UI, simple admin/OIDC, HTTP `/mcp`)* → **`0.4.0`** *(funnels, flows, cohorts, heatmaps, Web UI v2)* → **`0.5.0`** *(multi-node Tier 2 DBs, webhooks, Arrow sinks)* → **`0.6.0`** *(enterprise RBAC, GTM/Zaraz, Tier 3/lakehouse)* → **`1.0.0`** *(stable GA freeze)* → **`2.0.0`** *(distributed stream federation)*.

- [`PROJECT.md`](./PROJECT.md) — Scope, engineering budgets, and phased boundaries
- [`docs/ROADMAP.md`](./docs/ROADMAP.md) — SemVer roadmap and Storypole ticket map
- [`docs/SPEC-ARCHITECTURE.md`](./docs/SPEC-ARCHITECTURE.md) — Crate DAG, `Storage` traits, ring buffer, SQLite WAL + rollup schema
- [`docs/SPEC-PRIVACY.md`](./docs/SPEC-PRIVACY.md) — Salt rotation, sessions, bots, GeoIP, cardinality protection
- [`docs/SPEC-API.md`](./docs/SPEC-API.md) — `/v1/*` HTTP contract and Astro/Cloudflare SSR integration
- [`docs/SPEC-INTERFACES.md`](./docs/SPEC-INTERFACES.md) — CLI, MCP tools, and TUI specification
- [`docs/SPEC-UI.md`](./docs/SPEC-UI.md) — Web UI (`0.3.0+`) architecture, CSS tokens, WCAG 2.2 AA, and plugin SDK
- [`docs/SPEC-OPERATIONS.md`](./docs/SPEC-OPERATIONS.md) — Multi-arch builds, `systemd`, Litestream R2 backups, release gates
- [`docs/COMPARISON-FEATURES.md`](./docs/COMPARISON-FEATURES.md), [`docs/COMPARISON-METRICS.md`](./docs/COMPARISON-METRICS.md) & [`docs/COMPARISON-UI.md`](./docs/COMPARISON-UI.md) — Feature, metric, and UI/builder comparisons
- [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`AGENTS.md`](./AGENTS.md), and [`CHANGELOG.md`](./CHANGELOG.md)

## License

Dual-licensed under **MIT** ([`LICENSE-MIT`](./LICENSE-MIT)) or **Apache-2.0** ([`LICENSE-APACHE`](./LICENSE-APACHE)) (`MIT OR Apache-2.0`).

## Trademark & Brand Assets

The **Rotameter** name, `rotameter.io`, and the logos/icons in [`assets/brand/`](./assets/brand/) are trademarks of **Colin Wolff** and are **not** licensed under MIT or Apache-2.0. See [`docs/TRADEMARK.md`](./docs/TRADEMARK.md) for permitted nominative/self-hosting use and restrictions on commercial hosted offerings. The official managed cloud is [rotameter.io](https://rotameter.io), and anyone remains free to self-host the open-source engine and migrate data to or from it at any time.
