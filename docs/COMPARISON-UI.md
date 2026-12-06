# Data Display, Chart UX & Builder Comparison

An engineering benchmark comparing **Rotameter**'s UI data display, visualization ergonomics, and dashboard/query builders against privacy-first web analytics tools, product analytics suites, and best-in-class BI/observability configurators. Rotameter items are tagged explicitly by SemVer milestone (`0.3.0`–`0.6.0`).

*See [`COMPARISON-FEATURES.md`](./COMPARISON-FEATURES.md) for runtime/storage/privacy architecture, [`COMPARISON-METRICS.md`](./COMPARISON-METRICS.md) for metric coverage and formulas, [`SPEC-UI.md`](./SPEC-UI.md) for Rotameter's UI & Tufte instrument rules, and [`ROADMAP.md`](./ROADMAP.md) for milestone schedules.*

---

## 1. Data Display & Chart UX

### 1A. Privacy & Self-Hosted Web Analytics

| Capability | Rotameter | Plausible CE | Umami | GoatCounter | Matomo | Fathom | Pirsch | Simple Analytics | Swetrix | Rybbit | Cloudflare WA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Hover readout & crosshair** | Hybrid pinned HUD + floating popover (`0.3.0` `RM-43`) | Floating tooltip | Floating tooltip | Hover tooltip | Floating tooltip | Floating tooltip | Floating tooltip | Floating tooltip | Floating tooltip | Floating tooltip | Floating tooltip |
| **Click-to-lock interval** | Click / `Enter` lock + `Esc` unlock (`0.3.0` `RM-43`) | No (range click zoom) | No | No | No | No | No | No | No | No | No |
| **Keyboard scrubbing & a11y** | `←`/`→`/`Home`/`End` + tabular fallback (`0.3.0` `RM-43`) | Partial | Partial | HTML tables | Partial | Partial | Partial | Partial | Partial | Partial | Partial |
| **Tufte data-ink & ref lines** | Horizontal-only grid, AVG/PEAK ref, sparklines (`0.3.0` `RM-43`) | Clean minimal | Clean minimal | Dense tables | Legacy dense UI | Clean minimal | Clean minimal | Clean minimal | Clean minimal | Clean minimal | Minimal cards |
| **Inline KPI sparklines** | SVG sparklines + end dot (`0.3.0` `RM-43`) | No (big numbers) | No | Table mini-bars | Sparklines widget | No | No | No | Mini charts | Trend badges | No |
| **Period-over-period overlay** | Delta + comparison series (`0.3.0`) | Dashed prev period | Previous period | No | Comparison mode | Previous period | Comparison mode | Comparison mode | Comparison mode | Comparison mode | Previous period |
| **Geo choropleth map** | Offline SVG Natural Earth (`0.4.0` `RM-44`) | Interactive world map | World map | Country list | World/region map | World map | World map | World map | World map | Globe / map | World map |
| **Funnels / Flows / Heatmaps** | Funnels, flows, cookieless heatmaps (`0.4.0` `RM-21`) | Funnels (EE/recent) | Journeys, Funnels, Retention | No | Paid plugins | No | Funnels | Funnels | Funnels, Flows | Funnels, Journeys, Replays | No |
| **Live / realtime pulse** | 5m active + 30m pulse HUD (`0.3.0`); freeze-on-interact stream (`0.4.0`) | 5m realtime | 5m + realtime log | Recent log | Real-time widget | Live view | Live visitors | Live view | Live view | Live globe/feed | No |
| **Display density modes** | `compact` / `standard` / `comfortable` (`0.3.0`) | Fixed | Fixed | Compact | Fixed | Fixed | Fixed | Fixed | Fixed | Fixed | Fixed |

### 1B. Product Analytics & Enterprise Suites

| Capability | Rotameter | PostHog | OpenPanel | Mixpanel | Amplitude | GA4 | Adobe Analytics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Hover readout & crosshair** | Hybrid pinned HUD + floating popover (`0.3.0` `RM-43`) | Floating tooltip | Floating tooltip | Floating tooltip | Floating tooltip | Floating tooltip | Floating popover |
| **Click-to-lock / pin point** | Built-in lock (`0.3.0` `RM-43`) | Click to inspect persons | No | Click to view users | Microscope inspect | No | Pin breakdown |
| **Keyboard scrubbing & tabular fallback** | Full keyboard + `ChartHost` table toggle (`0.3.0`) | Chart / Table view | Limited | Table view | Data table below | Table below | Freeform table |
| **Inline KPI sparklines & Tufte ref lines** | Built-in (`0.3.0` `RM-43`) | Bold number / area cards | Minimal cards | KPI cards | KPI cards | Summary cards | Summary numbers |
| **Geo choropleth map** | Offline SVG Natural Earth (`0.4.0` `RM-44`) | World map | World map | World map | World map | Geo map | Map visualization |
| **Funnels / Flows / Cohorts** | Ordered/unordered funnels, flows, cohorts (`0.4.0`) | Full suite | Funnels & flows | Full suite | Full suite | Explorations | Fallout & Flow |
| **Heatmaps & session replay** | Cookieless heatmaps (`0.4.0`); zero-text wireframe + timeline replay (`0.5.0` `RM-54`) | Heatmaps + replay | No | Session replay | Session replay | No | Activity Map |
| **Live event stream UX** | Freeze-on-interact stream (`0.4.0`) | Live events table | Live feed | Live view | Event stream | DebugView / Realtime | Live Stream |

---

## 2. Dashboard, Query Builders & Configurators

### 2A. Privacy & Self-Hosted Web Analytics

| Configurator Capability | Rotameter | Plausible CE | Umami | GoatCounter | Matomo | Fathom | Pirsch | Simple Analytics | Swetrix | Rybbit | Cloudflare WA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **URL-synced analytical state** | Full schema-validated URL params (`0.3.0`) | Yes | Partial | Yes | Partial | Yes | Yes | Yes | Yes | Yes | Partial |
| **Compound filter AST (`AND`/`OR`/`NOT`)** | Flat filters (`0.3.0`); AST + regex (`0.4.0`) | Partial (`OR` arrays) | Basic | Text filter | Segments UI | Basic | Basic | Filters | Basic | Filters | Basic |
| **Custom dashboard / panel builder** | `@rotameter/plugin-builder` (`0.4.0`) | Fixed layout | Reports builder | Fixed layout | Custom widgets | Fixed layout | Fixed layout | Mini-dashboards | Custom dashboards | Fixed layout | Fixed layout |
| **Custom metrics / formula builder** | Planned (`0.4.0` builder) | Calculated goals | Goals | No | Custom reports (paid) | Events | Conversion goals | Goals | Custom events | Goals | No |
| **Saved views & shareable links** | URL params (`0.3.0`); saved views (`0.4.0`) | Shared links | Share URL | Public view | Scheduled reports | Shared links | Public dashboards | Public links | Public dashboards | Share links | No |
| **Runtime visualization / plugin SDK** | Tier 1 SDK (`0.3.0`); Tier 2 runtime + iframe (`0.5.0`) | No | No | No | PHP plugins | No | No | No | No | No | No |
| **Portable export (`CSV` / `Parquet` / `Arrow`)** | CSV (`0.1.0`); Parquet (`0.3.0` UI) | CSV | CSV / JSON | CSV | CSV / JSON / XML | CSV | CSV | CSV / JSON | CSV | CSV | No |

### 2B. Product Analytics & Enterprise Builders

| Configurator Capability | Rotameter | PostHog | OpenPanel | Mixpanel | Amplitude | GA4 | Adobe Analytics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Query builder paradigm** | Typed AST + `POST /v1/query` + `@rotameter/plugin-builder` (`0.4.0`) | Visual insights + HogQL SQL | Visual chart builder | Visual Lexicon builder | Visual chart builder | Explorations drag-drop | Analysis Workspace |
| **Freeform multi-panel layout** | Grid/panel builder (`0.4.0`) | Drag-and-drop grid | Grid dashboards | Boards | Notebooks & dashboards | Reports / Looker Studio | Workspace panels |
| **SQL / programmatic query mode** | `POST /v1/query` JSON (`0.1.0`); DuckDB/SQL/ADBC (`0.2.0`/`0.5.0`) | HogQL | API | JQL (deprecated) | SQL (Snowflake) | BigQuery SQL | Report Builder |
| **Custom formulas & ratios** | Planned (`0.4.0` builder) | HogQL expressions | Basic | Formula builder | Formula metrics | Calculated metrics | Calculated metrics |
| **Reusable visualization SDK** | `@rotameter/plugin-sdk` `viz_type` (`0.3.0`–`0.5.0`) | Internal React | Internal | Internal | Internal | Looker Community Viz | Internal |
| **Alerting & scheduled digests** | Webhooks (`BeforeIngest`/`AfterFlush`) & digests (`0.5.0`) | Subscriptions & webhooks | Webhooks / Slack | Alerts | Alerts & monitors | Custom Insights | Alerts |

### 2C. BI & Observability Configurator Benchmarks

Best-in-class tools outside pure web analytics set the UX bar for Rotameter's `0.3.0` HUD/chart precision and `0.4.0`–`0.5.0` builder & query layers:

| Benchmark Pattern | Rotameter Target | Grafana | Metabase | Evidence / Observable |
| --- | --- | --- | --- | --- |
| **Crosshair & multi-series readout** | Pinned HUD + floating popover + click-to-lock (`0.3.0` `RM-43`) | Shared crosshair + pinned/hover tooltip | Hover tooltip + click drill-through | Tufte direct labels + crisp crosshair |
| **Visual + code query duality** | Visual `@rotameter/plugin-builder` (`0.4.0`) + typed `POST /v1/query` / Arrow/SQL (`0.5.0`) | Visual builder ↔ PromQL/SQL toggle | Notebook query builder ↔ Native SQL | SQL markdown ↔ reactive plots |
| **Zero-clutter typography & grids** | `tokens.css` CAD hairline + tabular nums + horizontal-only gridlines (`0.3.0`) | Dense panel chrome | Friendly rounded cards | Editorial Tufte minimalism |
| **Plugin & custom viz ecosystem** | `@rotameter/plugin-sdk` (`0.3.0`) → third-party runtime + iframe (`0.5.0`) | Panel & datasource plugins | Static built-in viz types | Component library / Plot |
| **Hardware footprint for self-hosting** | `< 40 MB` idle RSS / `< 128 MB` peak (`0.1.0`+) | ~150–400 MB+ (+ TSDB) | ~512 MB–2 GB (JVM) | Static build or Node server |

---

## 3. Industry Bar & Rotameter Targets (`0.3.0` → `0.5.0`)

1. **Close the `0.3.0` hover & Tufte gap immediately (`RM-43`):** Most web analytics tools rely solely on floating tooltips that occlude lines and lack keyboard scrubbing. Rotameter's hybrid pinned HUD + `1px` crosshair popover + click-to-lock + inline KPI sparklines surpasses Plausible, Umami, and GoatCounter while keeping initial UI load `<= 250 KB` gzip.
2. **Deliver cookieless product analytics + offline Geo in `0.4.0` (`RM-21`, `RM-44`):** Match PostHog/Umami/Plausible on funnels, flows, retention, and country choropleths—without external map tile requests, cookies, or multi-gigabyte JVM/ClickHouse footprints.
3. **Combine builder ergonomics with open Arrow/SQL seams in `0.5.0` (`RM-22`, `RM-24`, `RM-45`):** Pair `@rotameter/plugin-builder` with DuckDB/Postgres/ClickHouse/Flight SQL and dual-mode importers (`GA4`, `Plausible`, `Matomo`, `GoatCounter`, `Umami`) so operators never outgrow their analytics engine.
