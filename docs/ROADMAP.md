# Rotameter Roadmap

Rotameter follows Rust/Cargo SemVer conventions (`0.x` minor milestones keep single-VM simplicity first while locking in 5-to-10-year seams ahead of `1.0.0`, while the HTTP `/v1/*` API version stays decoupled):

*See [`../PROJECT.md`](../PROJECT.md) for engineering budgets and [`decisions/0008-oltp-olap-split-arrow-and-multinode-seams.md`](./decisions/0008-oltp-olap-split-arrow-and-multinode-seams.md) (`ADR-0008`) for storage, Apache Arrow, and multi-node design.*

---

## Release Progression (`0.1.0` → `1.0.0` → `2.0.0`)

| Version | Milestone | Summary |
| --- | --- | --- |
| **`0.1.0`** *(shipped)* | **Headless Analytics Engine** | All `RM-1` child tickets (`RM-2`..`RM-17`, `RM-23`, `RM-25`, `RM-26`, `RM-27`) plus pre-release polish before live soak |
| **`0.1.x`** | **Live VM Soak Fixes** | Non-breaking bugfixes and tuning on `1 vCPU / 1 GB RAM` |
| **`0.2.0`** *(shipped)* | **Storage Architecture & Arrow Portability** | OLTP/OLAP async trait split, multi-node seams (`SaltProvider` DB persistence, `--role`), `rotameter-arrow` portable Parquet/JSON `backup`/`restore`/`migrate`, opt-in **DuckDB** (`RM-28`) |
| **`0.3.0`** *(shipped)* | **Initial Web UI & Self-Hoster Essentials** | Optional static Web UI (`--ui=on\|off`), simple admin/OIDC/CF Access auth, hybrid HUD/tooltip charts & UI benchmarks (`RM-18`: `RM-37`..`RM-43`), Streamable HTTP `/mcp` & `--allow-admin` (`RM-20`) |
| **`0.4.0`** | **Product Analytics & Web UI v2** | Compound filter AST (`AND`/`OR`/`NOT` + regex), conversion funnels, user flows & SSE streams, goal/revenue & first/last-touch attribution (SQLite + DuckDB parity), saved dashboards & Web UI v2 (`RM-21`: `RM-55`..`RM-59`), SVG Geo choropleth (`RM-44`), public site policy manifest & `astro-cloudflare` hooks (`RM-53`) |
| **`0.5.0`** | **Multi-Node Scale, Tier 2 DBs, Importers, Sinks & Replay** | Shared SQL AST (`PostgreSQL`, `MySQL`/`MariaDB` InnoDB), `ClickHouse`, generic ADBC/Flight SQL (`Pinot`, BI/warehouses) (`RM-22`); webhooks, Arrow/Parquet sinks & WASM/plugin seams (`RM-24`); generic dual-mode analytics importer (`RM-45`) + GA4/Plausible/Matomo/GoatCounter/Umami adapters (`RM-46`..`RM-50`); privacy-first wireframe + timeline session replay (`RM-54`, `ADR-0010`) |
| **`0.6.0`** | **Enterprise Multi-Tenancy, Tags & Tier 3** | Full multi-org RBAC, active-active `SessionStateStore`, Tier 3 adapters on demand (`MongoDB`, CF `D1`/AE, `DataFusion` lakehouse) (`RM-29`), packaged GTM/Zaraz templates (`RM-19`) |
| **`1.0.0`** | **Stable GA Freeze** | Long-term SemVer lock for `/v1/*`, `Storage` traits, Arrow canonical schema v1, migration lineage, and CLI/MCP |
| **`2.0.0`** | **Distributed & Multi-Region Horizon** | Stateless edge collectors → partitioned Arrow IPC stream (Kafka/NATS/R2) → stateful worker federation and v2 evolutions |

---

## `0.1.0` — Headless Engine, SQLite WAL, API, CLI, MCP & TUI (`RM-1`)

| Milestone / Ticket | Scope |
| --- | --- |
| `RM-2` .. `RM-6`, `RM-23` *(Verified)* | Workspace scaffold, `rotameter-core` (TypeID UIDs, normalizers, `HMAC-SHA256`, 30m session LRU, cardinality guard, `Storage`/`SaltProvider` traits), and `rotameter-store-sqlite` WAL writer, daily rollups (`0002_query_rollups`), query engine, realtime, and retention pruner |
| `RM-7` .. `RM-9`, `RM-25` *(Verified)* | `axum` `/v1/*` server, scoped Bearer auth (`rm_ing_`/`rm_rd_`/`rm_adm_`), bounded `16,384`-event MPSC ingest + `SIGTERM` drain, `/v1/query` (JSON + CSV), `/v1/sites/{site}/realtime`, `/v1/collect.js` (`<= 1,536 B` gzip), `/v1/pixel.gif`, per-IP rate limiting, local `self_site` bootstrap, `/v1/events/batch`, and `.mmdb` GeoIP |
| `RM-10`, `RM-11`, `RM-27` *(Verified)* | Automated collector size/DOM harness and first-party Astro + Cloudflare Workers proxy (`@rotameter/astro-cloudflare`) & SSR `trackServerHit()` integration |
| `RM-12` .. `RM-15`, `RM-26` *(Verified)* | Typed `rotameter-client` (`config.toml` + CF Access headers), unified `rotameter` CLI (`serve`, `site`, `key`, `query`, `realtime`, `import`, `seed`, `backup`, `doctor`), read-only `stdio` MCP (`rotameter-mcp`), and interactive `ratatui` TUI (`rotameter-tui`) |
| `RM-16`, `RM-17` *(Verified)* | Multi-arch `musl`/macOS release builds, OCI image, `systemd` unit, Litestream R2 restore drill, and `1M`-event (`p95 < 25 ms`) / `< 40 MB` idle RSS gates |

---

## `0.2.0` — Future-Proof Storage Seams, Arrow Portability & DuckDB (`RM-28`)

- Decouple `ControlPlaneStore` (OLTP) from `AnalyticsDataPlane` (`EventIngestStore` + `AnalyticsQueryStore`, OLAP) with a single-DB default and runtime-agnostic `std::future::Future` traits (zero `tokio` in `rotameter-core`).
- Lock in multi-node seams with zero Redis/Kafka requirement: DB-backed `SaltProvider` in `ControlPlaneStore`, `--role=all|ingest|query`, and raw-append capability flags.
- Add feature-gated `rotameter-arrow` canonical schemas (`events`, `sessions`, `rollups`, `QueryResult`) and dual-layer portable Parquet/JSON `backup`, `restore`, and cross-DB `migrate`.
- Ship opt-in `rotameter-store-duckdb` to validate the OLTP/OLAP split and zero-copy Arrow ingestion while leaving the default SQLite binary untouched (`< 25 MB`, `< 40 MB` idle RSS).

---

## `0.3.0` — Initial Web UI & Self-Hoster Essentials (`RM-18`: `RM-37`..`RM-43`, `RM-20`)

- Optional static Web dashboard UI (`Bun` workspaces under `ui/`, CAD/flight-instrument `tokens.css`, `@base-ui/react`, TanStack Router/Query/Table/Virtual, `uPlot`) embedded behind Cargo feature `ui` + `--ui=on|off` (default `off`) + `--ui-dir <path>` override (`SPEC-UI.md`, `ADR-0009`).
- Covers `0.1.0`–`0.2.0` capabilities via lazy-loaded `@rotameter/plugin-*` modules (`overview`, `breakdowns` + CSV/Parquet export, `realtime`, `admin` sites/keys, single-node `cluster` health/role status), `/v1/capabilities` handshake, and simple admin login / OIDC (`/v1/auth/*` + CF Access; full multi-org RBAC deferred to `0.6.0`).
- Pre-release chart data-display polish (`RM-43`): hybrid pinned HUD readout + floating crosshair tooltip, click-to-lock interval inspection, arrow-key scrubbing, tabular data fallback, Tufte high data-ink refinements (`TimeSeriesChart`, `PulseChart`, `KpiStrip` sparklines/deltas), and codified standards in `docs/SPEC-UI.md` and `AGENTS.md`.
- Industry comparison matrices (`RM-42`): add `docs/COMPARISON-UI.md` (chart display UX, builders/configurators, Grafana/Metabase/Evidence benchmarks) and expand `COMPARISON-FEATURES.md` / `COMPARISON-METRICS.md` across privacy/self-hosted and product-analytics platforms.
- Optional Streamable HTTP `/mcp` server endpoint and opt-in `--allow-admin` MCP tools (`RM-20`).

---

## `0.4.0` — Product Analytics & Web UI v2 (`RM-21`: `RM-55`..`RM-59`, `RM-44`, `RM-53`, `RM-63`)

- **Compound Filter & Query Engine (`RM-55`, `RM-56`):** Recursive boolean filter AST (`AND`/`OR`/`NOT` + bounded regex), multi-step conversion funnels (ordered & unordered with drop-off), page-transition user flows, and revenue/goal + first-touch/last-touch attribution (within the active salt window), with full parity across `rotameter-store-sqlite` and `rotameter-store-duckdb`.
- **SSE Streams & Saved Dashboards (`RM-57`):** Bounded `broadcast` ingest tap + Server-Sent Events `GET /v1/sites/{site}/stream` (with initial recent-events backfill) and `ControlPlaneStore` saved dashboards CRUD (`/v1/sites/{site}/dashboards`).
- **Web UI v2 Plugins (`RM-58`, `RM-59`):** Lazy-loaded `@rotameter/plugin-funnels` (owned SVG funnel + attribution), `@rotameter/plugin-streams` (freeze-on-interact SSE live stream + owned SVG Sankey user flows), and `@rotameter/plugin-builder` (saved dashboards + URL query builder consuming `@rotameter/plugin-sdk` visualizations; zero ECharts/WebGL; `SPEC-UI.md`).
- **Web UI v2 Polish, IA Overhaul & Multi-Funnels (`RM-65`..`RM-70`):** Saved conversion funnels CRUD (`/v1/sites/{site}/saved-funnels*` + `seed`, `RM-65`), Hybrid Lifecycle + Dashboards IA with collapsible icon-rail sidebar, two-tier header, custom `from`/`to` range, and `Cmd+K` (`RM-66`), Visual Boolean Filter AST pill bar + popover builder (`RM-67`), contextual Acquisition/Engagement/Audience/Live Reports (`RM-68`), first-class Dashboard Viewer + split-pane Studio (`RM-69`), and Saved Multi-Funnel comparison + dimension breakdown (`RM-70`).
- **Offline SVG World Geo Map (`RM-44`):** Self-contained, lazy-loaded SVG world choropleth using bundled Natural Earth TopoJSON (zero external tile requests), `tokens.css` quantized sequential scale, click-to-filter country sync in `@rotameter/plugin-breakdowns`, and reusable `viz_type` registration in `@rotameter/plugin-sdk`.
- **Public Site Policy Manifest (`RM-53`, `ADR-0010`):** Cacheable `GET /v1/sites/{site}/policy` (`ETag` + `Cache-Control`, `respect_dnt`, opt-in `expose_public_policy`), plus `fetchSitePolicy` / `handleSitePolicyProxy` helpers in `integrations/astro-cloudflare`.
- **Pre-Release Seed Enhancement (`RM-63`):** Expand `rotameter seed` (`rotameter-cli`) at the end of `0.4.0` to synthesize funnel journeys, page flows, goals/revenue, broad geo diversity (`RM-44`), public policy flags, and sample saved dashboards.
- **Deferred (`0.4.x` / `0.5.0+`):** Click/scroll heatmaps + engaged-time collector module (`RM-60`) and retention cohorts (`RM-61`) move to `0.4.x`; Google Search Console sync (`RM-62`) moves to `0.5.0+`.
- **Schema.org Enrichment & First-Class Ecommerce (`0.4.x`, `ADR-0011`):** Broad allowlisted JSON-LD registry (`rotameter-core::schema_org`), deduplicated `schema_entities` FK on `events`, `SchemaHealthFlags` + opt-in audit, entity dimensions on `POST /v1/query`, `assets/collect-schema.js`, Astro/CF SSR helper, and `@rotameter/plugin-content` (`RM-71`, `RM-72`); dedicated `ecommerce_orders`/`items`/`rollups`/`fx_rates` across SQLite/DuckDB/Arrow, `order_id_hash` + `store_raw_order_id` opt-in, multi-currency/opt-in FX, hybrid S2S purchase reconciliation, `assets/collect-ecommerce.js`, `/v1/sites/{site}/ecommerce/*`, `@rotameter/plugin-ecommerce`, `seed`, CLI, and MCP (`RM-73`, `RM-74`).

---

## `0.5.0` — Multi-Node Scale, Tier 2 DBs, Importers, Plugins, Sinks & Replay (`RM-22`, `RM-24`, `RM-45`..`RM-50`, `RM-54`, `RM-75`)

- **Shared SQL AST (`rotameter-store-sql` via `sea-query` + `sqlx`):** Multi-node **PostgreSQL** (monthly partitions + `COPY`) and **MySQL / MariaDB (InnoDB)** with per-dialect fast paths; expands `@rotameter/plugin-cluster` with multinode roster and replication lag readouts (`topology === "cluster"`).
- **Columnar & Warehouse Adapters:** **ClickHouse** (`FORMAT ArrowStream` + `AggregatingMergeTree`) and generic **ADBC / Arrow Flight SQL** (Apache Pinot, Snowflake, BigQuery, Trino, BI tools).
- **Dual-Granularity Extensibility:** Lightweight hot-path webhooks (`BeforeIngest`/`AfterFlush`, `site.config.updated`, Slack/Discord/`ntfy`, optional WASM), batched Arrow IPC/Parquet sinks (S3/R2/Iceberg), out-of-process Arrow Flight/ADBC storage plugins, and Tier 2 third-party runtime UI plugin loader + iframe sandbox (`SPEC-UI.md`).
- **Native Payment Webhooks (`RM-75`, `ADR-0011`):** Feature-gated HMAC-verified `/v1/webhooks/stripe` and `/v1/webhooks/shopify` receivers aligned with `RM-24`, mapping paid orders, refunds, and settlement FX directly into the authoritative S2S `ecommerce_orders` pipeline.
- **Generic Analytics Importer (`rotameter-import`, `RM-45`):** `AnalyticsImporter` trait emitting `ImportRecord::RawEvent` or `ImportRecord::AggregatedRollup` with idempotent `import_batch_id` provenance (`--dry-run`, resume, rollback) via `rotameter import --provider <name>` and the `0.5.0` plugin seam, shipping offline file/export adapters for Plausible (`RM-46`), GoatCounter (`RM-47`), Umami (`RM-48`), Matomo (`RM-49`), and GA4 CSV/BigQuery (`RM-50`).
- **Privacy-First Session Replay (`RM-54`, `ADR-0010`):** Hybrid Layer 3 event-stream timeline + opt-in Layer 1 zero-text wireframe/structural replay (`assets/collect-replay.js`, preserving base `collect.js <= 1,536 bytes` gzip), safe-by-default consent modes (`explicit` / `on-demand` local 60s ring buffer / opt-in `disclosure`), optional Shadow DOM WCAG 2.2 AA `toast`/`banner` widget with auto light/dark theming and `--rm-*` CSS custom properties, isolated zstd chunk storage with short TTL + disk cap + backpressure, lazy `@rotameter/plugin-replays` UI, and `astro-cloudflare` replay proxies.

---

## `0.6.0` — Enterprise Multi-Tenancy, Tag Managers & Tier 3 / Lakehouse (`RM-19`, `RM-29`)

- Full multi-organization RBAC across API and Web UI, plus optional Redis/Valkey `SessionStateStore` for active-active multi-node ingest without sticky routing.
- On-demand Tier 3 dedicated adapters (**MongoDB**, Cloudflare **D1/Analytics Engine**, optional **DataFusion** S3/Iceberg lakehouse query engine).
- Packaged Google Tag Manager (Web `.tpl` + sGTM) and Cloudflare Zaraz Managed Component templates (`RM-19`).

---

## `1.0.0` & `2.0.0` — GA Freeze & Distributed Horizon

- **`1.0.0` — Stable GA Freeze:** Lock SemVer backward compatibility across `/v1/*`, `Storage` traits, Arrow canonical schema v1, migration lineage, and CLI/MCP interfaces after production soak.
- **`2.0.0` — Distributed & Multi-Region Horizon:** Rung 4 stateless edge collectors → partitioned Arrow IPC streams (Kafka/NATS/R2) → stateful sessionizer worker federation and next-generation protocol evolutions.
