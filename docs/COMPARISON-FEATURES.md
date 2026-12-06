# Feature-by-Feature Comparison

An honest engineering comparison between **Rotameter** and established self-hosted and cloud analytics engines. Rotameter capabilities are tagged explicitly by SemVer milestone (**`0.1.0`**, **`0.2.0`**, **`0.3.0`**, **`0.4.0`**, **`0.5.0`**, **`0.6.0`**, **`2.0.0`**) so planned work is never presented as already shipped.

*See [`COMPARISON-METRICS.md`](./COMPARISON-METRICS.md) for the metric-by-metric breakdown and formulas, [`COMPARISON-UI.md`](./COMPARISON-UI.md) for data display, chart UX, and builder benchmarks, [`ROADMAP.md`](./ROADMAP.md) for the milestone map, and [`../PROJECT.md`](../PROJECT.md) for engineering budgets.*

---

## 1. Runtime, Footprint & Operations

### 1A. Privacy & Self-Hosted Web Analytics

| Feature | Rotameter | Plausible CE | Umami | GoatCounter | Matomo | Fathom | Pirsch | Simple Analytics | Swetrix | Rybbit | Cloudflare WA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Stack** | Rust (`axum` + `rusqlite`) (`0.1.0`) | Elixir / Phoenix | Next.js / Node.js | Go | PHP | Go / SaaS | Go / SaaS | Node.js / SaaS | Node / ClickHouse | TypeScript / ClickHouse | CF Edge SaaS |
| **License** | `MIT OR Apache-2.0` (`0.1.0`) | AGPL-3.0 | MIT | MIT / EUPL | GPLv3 | Proprietary SaaS | Proprietary | Proprietary SaaS | AGPL-3.0 | AGPL-3.0 | Proprietary SaaS |
| **Self-hosting** | Full single binary (`0.1.0`) | 3+ containers | App + DB container | Single Go binary | PHP + MySQL | No (SaaS only) | No (SaaS only) | No (SaaS only) | Docker / K8s | Docker / Compose | No (SaaS only) |
| **Min RAM** | **5 MB idle / 14 MB peak** (`< 40 / < 128 MB` cap) | 2–4 GB | ~300–512 MB | ~30–100 MB | 1–2 GB+ | N/A | N/A | N/A | 2 GB+ | 2 GB+ | N/A |
| **Multi-node scale** | SQLite (`0.1.0`); `--role` (`0.2.0`); PG/CH (`0.5.0`); Redis (`0.6.0`); fed (`2.0.0`) | ClickHouse cluster | PG / MySQL | SQLite / PG | MySQL + Redis | Managed | Managed | Managed | ClickHouse | ClickHouse | CF Edge |

### 1B. Product Analytics & Enterprise Suites

| Feature | Rotameter | PostHog (Self-Host) | OpenPanel | Mixpanel | Amplitude | Google Analytics 4 | Adobe Analytics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Stack & license** | Rust (`MIT OR Apache-2.0`) (`0.1.0`) | Python / ClickHouse (`MIT` core) | TS / ClickHouse (`AGPL-3.0`) | Proprietary SaaS | Proprietary SaaS | Proprietary SaaS | Proprietary SaaS |
| **Deployment unit** | Single static binary (`0.1.0`) | 10+ Docker services | Docker Compose (CH + PG + Redis) | Managed SaaS | Managed SaaS | Managed SaaS | Managed SaaS |
| **Minimum RAM** | **5 MB idle / 14 MB peak** (`0.1.0`) | 8–16 GB+ | 2–4 GB+ | N/A | N/A | N/A | N/A |

---

## 2. Storage, Portability & Extensibility

### 2A. Privacy & Self-Hosted Web Analytics

| Feature | Rotameter | Plausible CE | Umami | GoatCounter | Matomo | Fathom | Pirsch | Simple Analytics | Swetrix | Rybbit | Cloudflare WA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Embedded zero-ops DB** | SQLite WAL (`0.1.0`); opt-in DuckDB (`0.2.0`) | No (PG + CH) | No (PG / MySQL) | SQLite / PG | No (MySQL) | Managed | Managed | Managed | No (CH + Redis) | No (PG + CH) | Managed |
| **Pluggable storage** | Traits (`0.1.0`); DuckDB (`0.2.0`); PG/MySQL/CH/ADBC (`0.5.0`); Tier 3 (`0.6.0`) | Fixed PG + CH | Prisma (PG/MySQL) | SQLite / PG | Fixed MySQL | Managed | Managed | Managed | Fixed CH | Fixed PG + CH | Managed |
| **Open-format backup/migrate** | Arrow/Parquet + JSON `.tar.zst` (`0.2.0`) | Volume / CH snap | DB dump | SQLite dump | DB dump | CSV export | API / CSV | CSV / JSON | DB snap | DB snap | No |
| **Raw ordered event log** | Yes (`events` + rollups) (`0.1.0`) | Yes (CH) | Yes (session/event) | No (rollups) | Yes | Aggregated | Aggregated | Yes | Yes (CH) | Yes (CH) | Aggregated |
| **Cardinality bomb guard** | Path/prop caps + `(other)` (`0.1.0`) | CH limits | Minimal | Basic | Table growth risk | Managed | Managed | Managed | CH limits | CH limits | Sampled |
| **Webhooks & plugins** | Webhooks, WASM, Flight/ADBC (`0.5.0`) | No | No | No | PHP plugins | No | Webhooks | Webhooks | Webhooks | Webhooks | No |
| **Analytics platform importer** | `rotameter-import`: GA4, Plausible, Matomo, GoatCounter, Umami (`0.5.0` `RM-45`..`RM-50`) | GA / CSV import | Limited | Log import | GA importer | GA importer | GA / CSV | GA importer | No | No | No |

### 2B. Product Analytics & Enterprise Suites

| Feature | Rotameter | PostHog | OpenPanel | Mixpanel | Amplitude | GA4 | Adobe Analytics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Open-format export** | Arrow/Parquet `.tar.zst` (`0.2.0`); Arrow sinks (`0.5.0`) | Batch S3/Parquet/BigQuery | CSV / API | Warehouse export | Warehouse export | BigQuery export | Data Feeds |
| **Extensible plugins/webhooks** | `BeforeIngest`/`AfterFlush`, WASM, Flight/ADBC (`0.5.0`) | Hog apps & CDP | Webhooks | Webhooks / CDP | Destinations | Tagging / Pub/Sub | Data Connectors |
| **Platform migration importer** | Dual-mode `rotameter-import` (`0.5.0` `RM-45`) | Batch/Hog ingestion | SDK / API | SDK / warehouse | Warehouse sync | GA3 migration | Custom ingestion |

---

## 3. Privacy, Collection & Interfaces

### 3A. Privacy & Collection (All Tiers)

| Feature | Rotameter | Plausible CE | Umami | GoatCounter | Matomo | Fathom | Pirsch | Simple Analytics | Swetrix | Rybbit | PostHog / Mixpanel / GA4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Cookieless by default** | Yes (`0.1.0`) | Yes | Yes | Yes | Optional | Yes | Yes | Yes | Yes | Yes | No (cookies/local IDs) |
| **Zero raw IP on disk** | Yes — `HMAC-SHA256` (`0.1.0`) | Daily salt hash | Hash only | 8h hash | Truncation opt | Daily hash | Daily hash | Zero IP | Hash/anon | Hash/anon | Optional scrubbing |
| **JS tracker size (gzip)** | `735 B` (`<= 1.5 KB` cap) (`0.1.0`) | `< 1 KB` | ~2 KB | ~3.5 KB | ~22 KB+ | ~2 KB | ~1.5 KB | ~3 KB | ~3 KB | ~3 KB | ~35–50 KB+ |
| **1×1 zero-JS pixel** | `/v1/pixel.gif` (`0.1.0`) | No | No | `/count` | `matomo.php` | No | No | `noscript` | No | No | Measurement Protocol / API |
| **Server log streaming** | `rotameter import` (`0.1.0` + `0.2.0` `--stdin`/`--unix-socket`/`--follow`) | No | No | `import` | Python script | No | No | No | No | No | No |
| **Local GeoIP (no ext API)** | `CF-IPCountry` or `.mmdb` (`0.1.0`) | `.mmdb` | `.mmdb` | `.mmdb` | `.mmdb` | Edge | `.mmdb` | Edge | `.mmdb` | `.mmdb` | Edge / GeoIP |

### 3B. Interfaces & Product Analytics

| Feature | Rotameter | Plausible CE | Umami | GoatCounter | Matomo | Fathom / Pirsch / Simple | Swetrix / Rybbit | PostHog / OpenPanel | Mixpanel / Amplitude / GA4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Typed Query API** | `POST /v1/query` + CSV (`0.1.0`) | Stats API v2 | REST API | `/api/v0/stats` | Reporting API | REST APIs | REST APIs | HogQL / Query API | Query / Data APIs |
| **First-class CLI & TUI** | CLI + `ratatui` TUI (`0.1.0`) | Mix tasks | DB scripts | Server CLI | PHP `console` | None | None | CLI (PostHog) | `gcloud` / APIs |
| **Built-in MCP server** | `stdio` (`0.1.0`); `/mcp` (`0.3.0` `RM-20`) | None | Community | None | None | None | None | Official / community | GA4 MCP |
| **Web Dashboard UI** | Static `--ui=on\|off` (`0.3.0` `RM-18`) | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| **Auth / OIDC / Multi-org RBAC** | Scoped keys (`0.1.0`); OIDC/CF (`0.3.0`); RBAC (`0.6.0`) | Teams/roles | Teams/roles | Basic | Granular RBAC | Teams | Teams | Org RBAC | Enterprise IAM |
| **Funnels / Flows / Cohorts** | Funnels, flows, cohorts (`0.4.0` `RM-21`) | Funnels | Journeys / Funnels / Retention | No | Paid plugins | Basic goals | Funnels / Flows | Full suite | Full suite |
| **Heatmaps (cookieless)** | Opt-in module (`0.4.0` `RM-21`) | No | No | No | Paid plugin | No | No | PostHog (with replay) | No |
| **Session Replay** | Zero-text wireframe + timeline (`0.5.0` `RM-54`, `ADR-0010`) | No | No | No | Paid plugin | No | Rybbit (DOM) | PostHog (DOM) | Mixpanel / Amplitude (DOM) |

---

## 4. Candid Positioning

**Where Rotameter wins (`0.1.0`–`0.2.0` shipped, `0.3.0` in progress):**
- **Plausible/Umami-caliber session metrics and structured querying** on a **\$0 `1 vCPU / 1 GB` VM** (`5 MB` idle / `14 MB` peak RSS) without ClickHouse or PostgreSQL operational weight.
- **Headless, inspectable instrument** built for static/edge sites (Astro + CF Workers), streaming proxy logs, CLI scripts, AI agents (`rotameter mcp` / `/mcp`), and terminal operators (`rotameter tui`), paired with an optional `< 250 KB` gzip Web UI (`0.3.0`).
- **Clean-sheet event stream + Arrow/Parquet exchange on day 1** so adding Web UI (`0.3.0`), funnels/heatmaps/Geo map (`0.4.0`), DuckDB/Postgres/ClickHouse (`0.2.0`/`0.5.0`), or platform importers (`0.5.0`) never forces a rewrite.

**When another tool is the better fit:**
- Need **multi-step funnels, cohorts, or heatmaps in production today**? Use **PostHog**, **OpenPanel**, **Umami**, or **Mixpanel** until Rotameter `0.4.0`.
- Need **pixel-exact full DOM session replays**? Rotameter `0.5.0` (`RM-54`) ships opt-in zero-text wireframe + event-timeline replay (never capturing visitor text/inputs); if you need full `rrweb` DOM mutation recording, use **PostHog** or **Rybbit**.
