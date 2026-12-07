# HTTP API & Collection Contract (`/v1`)

Rotameter exposes a clean-sheet, strongly typed JSON HTTP API under `/v1/*`. No legacy compatibility shims for Plausible, GoatCounter, Matomo, or GA4 exist.

*Related specs: [`SPEC-ARCHITECTURE.md`](./SPEC-ARCHITECTURE.md) · [`SPEC-PRIVACY.md`](./SPEC-PRIVACY.md) · [`SPEC-INTERFACES.md`](./SPEC-INTERFACES.md)*

---

## 1. Conventions & Error Envelope

- **Base prefix:** `/v1/*`
- **Identifiers (`ADR-0007`):** Organization, site, and API key entities use immutable TypeID-style prefixed UUIDv7 UIDs (`org_<26-char base32>`, `site_<26-char base32>`, `key_<26-char base32>`). Sites pair an immutable `site_id` with an org-unique `slug` (e.g., `"example.com"`) and mutable `display_name`; query/admin paths accept `site_id` or `slug` within the authenticated org.
- **Field naming:** `snake_case` everywhere in JSON request/response bodies.
- **Timestamps:** RFC 3339 UTC strings (`"2026-11-20T19:00:00Z"`) with explicit `timezone` field when reporting local-date buckets.
- **Uniform Error Envelope:** Every `4xx` / `5xx` API response returns:
  ```json
  {
    "error": {
      "code": "invalid_query_range",
      "message": "The 'from' timestamp must precede 'to'.",
      "details": { "field": "from" }
    }
  }
  ```

---

## 2. Authentication & Rate Limiting

### Scoped Hashed API Keys
Keys are randomly generated (`32` bytes), prefixed by role (`rm_ing_...`, `rm_rd_...`, `rm_adm_...`), shown **once** at creation, and stored exclusively as `SHA-256` hashes in `api_keys`:

| Scope | Prefix | Permitted Operations |
| --- | --- | --- |
| `ingest` | `rm_ing_` | `POST /v1/events`, `POST /v1/events/batch` for the bound `site_id` (required for server-to-server batching; optional for browser `collect.js` / `pixel.gif` matching `allowed_origins`). |
| `read` | `rm_rd_` | `POST /v1/query`, `GET /v1/sites/{site}/realtime` for the bound `site_id` (used by external dashboards, TUI, MCP). |
| `admin` | `rm_adm_` | Full read + `/v1/admin/sites/*`, `/v1/admin/keys/*` across sites (used by CLI, OpenTofu, setup scripts). |

- **Public browser ingest guardrails:** Unauthenticated `POST /v1/events`, `GET /v1/pixel.gif`, and `GET /v1/collect.js` must match a registered `site_id` and (when configured) `Origin`/`Referer` host in `allowed_origins`, subject to a per-IP in-memory token bucket (e.g., `60 req/min`, burst `20`).

---

## 3. Collection Endpoints

### 3.1 `GET /v1/collect.js` (`<= 1.5 KB` gzip)
Serves the immutable/cacheable (`Cache-Control: public, max-age=86400`) first-party browser tracker:
- Zero cookies; aborts immediately if `localStorage.getItem("rotameter_ignore") === "true"`.
- Reads configuration from script attributes (`data-site`, `data-endpoint`, optional `data-outbound`, `data-downloads`, `data-not-found`, `data-spa`).
- Auto-tracks initial `pageview`, optional SPA history transitions (`pushState` / `popstate`), outbound link clicks (`outbound_click`), file downloads (`file_download`), and `404` pages (`not_found`).
- Exposes a tiny imperative global:
  ```js
  window.rotameter("signup_clicked", { props: { plan: "pro" } });
  ```
- Transports via `navigator.sendBeacon` with `fetch(..., { keepalive: true })` fallback.

### 3.2 `GET /v1/pixel.gif` (Zero-JS Fallback)
Returns a `43`-byte transparent `1×1` GIF with `Cache-Control: no-store, max-age=0`, `X-Content-Type-Options: nosniff`:
- Query params: `?site=<site_id>&path=<encoded_path>&ref=<encoded_ref>&event=<optional_name>`.
- Ideal for RSS feeds, strict no-JS environments, `<img>` `<noscript>` fallbacks, and static assets.

### 3.3 `POST /v1/events`
Single-event ingest returning **`202 Accepted`** (empty body or `{"accepted": 1}`), validated and enqueued without blocking on disk:

```json
{
  "site_id": "site_01jb8x9k2m0000000000000000",
  "event": "pageview",
  "url": "https://example.com/projects/rotameter?utm_source=hn",
  "referrer": "https://news.ycombinator.com/",
  "viewport_width": 1440,
  "props": {
    "section": "projects"
  }
}
```

### 3.4 `POST /v1/events/batch`
Server-side / log-importer batch ingest (requires `rm_ing_` or `rm_adm_` Bearer token), accepting up to **`500` events** per request (`202 Accepted` with `{ "accepted": N, "rejected": M }`). Each item supports explicit `ts` (RFC 3339), optional `visitor_hint`, optional `user_agent` (for browser/OS/bot classification), optional `country` (ISO-3166-1 alpha-2), and optional ephemeral `ip` (hashed with the rotating daily salt + UA and immediately discarded—never persisted raw).

### 3.5 Streaming Proxy Log Receivers (Apache, Nginx, Caddy)
`rotameter import` streams access logs incrementally without writing raw IPs to disk (`--batch-size`, `--flush-interval`, `--max-queue`, `--no-proxy-filter`, `caddy-json` / `clf` / `jsonl` presets) and drains cleanly on `SIGTERM`:

- **Apache (`CustomLog` piped stdin):**
  ```apache
  LogFormat "%h %l %u %t \"%r\" %>s %b \"%{Referer}i\" \"%{User-Agent}i\"" rotameter_combined
  CustomLog "|/usr/local/bin/rotameter --url https://analytics.example.com --token rm_ing_... import example.com --stdin" rotameter_combined
  ```
- **Nginx (`syslog` Unix datagram socket, zero disk log):**
  ```nginx
  access_log syslog:server=unix:/run/rotameter-nginx.sock,nohostname combined;
  # Run: rotameter --url https://analytics.example.com --token rm_ing_... import example.com --unix-socket /run/rotameter-nginx.sock
  ```
- **Caddy (`net unix//` stream JSON socket, zero disk log):**
  ```caddyfile
  log {
    output net unix//run/rotameter-caddy.sock
    format json
  }
  # Run: rotameter --url https://analytics.example.com --token rm_ing_... import example.com --unix-socket /run/rotameter-caddy.sock --input-format caddy-json
  ```

---

## 4. First-Class Astro & Cloudflare Workers Integration (`integrations/astro-cloudflare/`)

Designed specifically for static/hybrid Astro sites deployed on Cloudflare Workers (such as `example.com`) where Rotameter sits privately behind a Cloudflare Tunnel + Access Service Token:

1. **First-Party Worker Proxy Routes** (`src/pages/api/r.js.ts` + `src/pages/api/e.ts`):
   - `GET /api/r.js`: proxies and edge-caches `/v1/collect.js` from `ROTAMETER_URL` using `CF-Access-Client-Id` / `CF-Access-Client-Secret`, keeping the browser strictly `'self'`-only under strict CSP. Returns a harmless `200` empty comment if the origin is temporarily unreachable.
   - `POST /api/e`: validates origin (`example.com` only — silently drops `*.workers.dev` previews and `localhost` with `204`), immediately returns `202` to the browser, and forwards the payload inside **`ctx.waitUntil()`** with `CF-Connecting-IP`, `CF-IPCountry`, `CF-Region-Code`, `User-Agent`, and Access Service Token headers.
2. **Pure Server-Side SSR Helper** (`trackServerHit(request, env, ctx, opts)`):
   - Zero client JavaScript required for on-demand Astro routes (`/status`, `/analytics`, `/rss.xml`, `404.astro`).
   - Enqueues a `pageview` or `not_found` event asynchronously inside `ctx.waitUntil()` with a short timeout (`1500 ms`), never blocking SSR page latency and never throwing if the analytics VM restarts.

---

## 5. Query & Telemetry Endpoints

### 5.1 `POST /v1/query` (Requires `rm_rd_` or `rm_adm_`)
Single composable query endpoint powering dashboards, CLI, MCP, and TUI.

**Request:**
```json
{
  "site_id": "site_01jb8x9k2m0000000000000000",
  "range": { "preset": "30d" },
  "granularity": "day",
  "metrics": ["visitors", "pageviews", "visits", "views_per_visit", "bounce_rate", "avg_visit_duration_ms"],
  "group_by": ["path"],
  "filters": [
    { "dimension": "country", "op": "eq", "value": "US" },
    { "dimension": "path", "op": "prefix", "value": "/projects/" }
  ],
  "compare_previous": true,
  "sort": { "by": "visitors", "dir": "desc" },
  "limit": 20,
  "offset": 0,
  "format": "json"
}
```
- `range`: `{ "preset": "24h" | "7d" | "30d" | "12m" | "all" }` or `{ "from": "...", "to": "..." }`.
- `granularity`: `"hour" | "day" | "month" | null`.
- `filters[].op`: `"eq" | "neq" | "in" | "contains" | "prefix"` (`0.1.0`) plus `"regex"` (`0.4.0`, bounded `<= 256 B` pattern / `64 KB` compiled DFA).
- `filter_expr` (`0.4.0`): Optional recursive boolean AST (`{ "and": [...] }`, `{ "or": [...] }`, `{ "not": ... }`, or leaf `{ "dimension", "op", "value" }`, max depth `8`, max nodes `64`), combined with `filters` via `AND`.
- `format`: `"json"` (default) or `"csv"` (`text/csv`).

**Response (`200 OK`):**
```json
{
  "site_id": "site_01jb8x9k2m0000000000000000",
  "slug": "example.com",
  "timezone": "America/Los_Angeles",
  "window": { "from": "2026-10-22T07:00:00Z", "to": "2026-11-21T07:00:00Z" },
  "summary": {
    "visitors": 1842,
    "pageviews": 4190,
    "visits": 2110,
    "views_per_visit": 1.99,
    "bounce_rate": 0.482,
    "avg_visit_duration_ms": 94200
  },
  "previous_summary": {
    "visitors": 1510,
    "pageviews": 3300,
    "visits": 1705,
    "views_per_visit": 1.94,
    "bounce_rate": 0.510,
    "avg_visit_duration_ms": 88100
  },
  "timeseries": [
    { "bucket": "2026-11-20T08:00:00Z", "visitors": 84, "pageviews": 190, "visits": 92 }
  ],
  "rows": [
    { "key": { "path": "/projects/rotameter" }, "visitors": 412, "pageviews": 780, "visits": 450, "bounce_rate": 0.34 }
  ],
  "meta": { "total_rows": 47, "query_ms": 4.2, "truncated_by_cardinality_cap": false }
}
```

### 5.2 `GET /v1/sites/{site}/realtime` (Requires `rm_rd_` or `rm_adm_`)
`{site}` accepts either `site_id` (`site_...`) or `slug` within the authenticated org. Returns active visitors in the last `5 minutes`, current top active pages, and minute-by-minute pulse over the last `30 minutes`.

### 5.3 `GET /v1/health` (Unauthenticated, non-sensitive)
Returns service liveness, storage readiness, schema version, queue depth (`%` full), and uptime—zero secrets, zero site metrics.

---

## 6. Idempotent Admin Endpoints (`0.1.0+`, Requires `rm_adm_`)

Designed for CLI scripts and future OpenTofu / IaC providers (`rm_adm_` keys are scoped to an `org_id`; single-tenant self-hosted deployments bind to the seeded `default` org):
- `POST /v1/admin/sites` — Creates a site with `slug`, `display_name`, and settings, returning the generated immutable `site_id` (`site_...`).
- `PUT /v1/admin/sites/{site}` — Idempotently creates or updates site settings (`slug`, `display_name`, `timezone`, `salt_rotation`, `respect_gpc`, `respect_dnt`, `expose_public_policy`, `allowed_origins`, `allowed_query_keys`, `raw_retention_days`) matched by `site_id` or `slug`.
- `GET /v1/admin/sites` & `GET /v1/admin/sites/{site}` — List/inspect site configuration (including `site_id`, `org_id`, `slug`, `display_name`).
- `DELETE /v1/admin/sites/{site}` — Deletes site and cascades data (`?confirm=true`).
- `POST /v1/admin/keys` — Mints a scoped key (`ingest | read | admin`), returning plaintext token once + `key_id` + `key_prefix`.
- `GET /v1/admin/keys` & `DELETE /v1/admin/keys/{key_id}` — List metadata and revoke keys.

### 6.1 Preconfigured Self-Site Bootstrap (`self_site`)
On first boot / fresh DB initialization, `rotameter serve` idempotently seeds the local `default` org and a preconfigured local site (`is_self_site = 1`) so operators can smoke-test `0.1.0+` ingest/queries immediately and let the `0.3.0+` Web UI dogfood itself locally:
- **Site slug & identifier:** Generates a persistent immutable `site_id` (`site_...`) with `display_name = "Self (Local)"` and `slug` derived from `--public-url` host (e.g., `analytics.example.com`) when set, defaulting otherwise to `_self`, overrideable via `--self-site-id` / `ROTAMETER_SELF_SITE_ID` / `[server] self_site_id`.
- **Three-way disable switch (precedence `CLI flag > env var > config`):** `--no-self-site` (or `--self-site=false`), `ROTAMETER_SELF_SITE=false`, or `[server] self_site = false` skips creating/enabling the self-site and omits any self-tracking in `0.3.0+` UI responses.
- **Loop guard:** Internal `/v1/query`, `/v1/sites/*/realtime`, `/v1/admin/*`, and `/v1/health` requests against the self-site never synthesize self-referential ingest events.

---

## 7. Web UI Capability & Admin Auth Endpoints (`0.3.0`)

See [`SPEC-UI.md`](./SPEC-UI.md) and [`ADR-0009`](./decisions/0009-web-ui-architecture-and-design-system.md) for the full Web UI contract. All fields strictly follow `/v1/*` and `snake_case`.

- **`GET /v1/capabilities`:** Unauthenticated/boot capability handshake returning:
  ```json
  {
    "topology": "single",
    "node_role": "all",
    "features": { "ui": true, "arrow_export": false, "oidc": false, "streams": true },
    "auth_methods": ["session", "bearer", "cf_access"],
    "endpoints": { "query": "/v1", "stream": "/v1" }
  }
  ```
  When `node_role === "ingest"`, the UI gates query routes and renders the Node Role Telemetry view.
- **Query Cluster Metadata (`POST /v1/query` `meta`):** Extends `meta` (`total_rows`, `query_ms`, `truncated_by_cardinality_cap`) with optional cluster fields `watermark_ts`, `partial_nodes`, and `served_by_node`.
- **Operator Auth (`/v1/auth/*`):** `POST /v1/auth/login`, `POST /v1/auth/logout`, `GET /v1/auth/me`, `GET /v1/auth/oidc/start`, and `GET /v1/auth/oidc/callback` issue `HttpOnly; SameSite=Lax; Secure` operator session cookies with CSRF protection, alongside optional Cloudflare Access header/JWT trust and Bearer token passthrough. Visitor collection (`collect.js`, `pixel.gif`, `/v1/events`) remains **100% cookieless**.

---

## 8. Site Policy Manifest (`0.4.0`, `RM-53`, `ADR-0010`)

- **`GET /v1/sites/{site}/policy`:** Cacheable read-only manifest (`ETag` + `If-None-Match` `304`, `Cache-Control: public|private, max-age=60, stale-while-revalidate=300`) returning non-sensitive privacy and feature flags (`site_id`, `slug`, `cookieless`, `stores_raw_ip`, `respect_gpc`, `respect_dnt`, `salt_rotation`, `raw_retention_days`, `features: { heatmaps, replay }`).
- **Anti-enumeration auth:** Requires `rm_ing_`, `rm_rd_`, `rm_adm_`, or an operator session by default (`401` for both unknown slugs and private sites when unauthenticated); setting `expose_public_policy: true` permits unauthenticated CDN/static-site reads.
- **`integrations/astro-cloudflare`:** `fetchSitePolicy(env, opts)` and `handleSitePolicyProxy(request, env, opts)` sync frontend transparency pages with Admin settings without redeploying.

---

## 9. Product Analytics Endpoints (`0.4.0`, `RM-56`, Requires `rm_rd_` or `rm_adm_`)

- **`POST /v1/sites/{site}/funnels`:** Evaluates `2..=12` conversion steps (`order`: `"ordered" | "unordered"`, `scope`: `"session" | "visitor"`, optional `window_secs`, `filters` / `filter_expr`) returning per-step `entered`, `conversion_rate`, `step_conversion_rate`, `drop_off`, `drop_off_rate`, and `median_time_from_prev_ms`.
- **`POST /v1/sites/{site}/flows`:** Evaluates page-transition DAGs (`direction`: `"forward" | "backward"`, optional `anchor_path`, `max_steps` `2..=6`, `top_nodes_per_step` `1..=20`) returning `nodes` (`id`, `step`, `label`, `sessions`) and `links` (`source`, `target`, `step`, `sessions`, `pct_of_source`).
- **`POST /v1/sites/{site}/attribution`:** Attributes `goal_event` conversions and optional numeric `revenue_prop` across session dimensions (`channel`, `source`, `referrer`, `utm_*`, `entry_page`, `country`) using `first_touch` or `last_touch` within the active salt window.

---

## 10. Live SSE Streams, Saved Dashboards & Saved Funnels (`0.4.0`, `RM-57`, `RM-65`)

- **`GET /v1/sites/{site}/stream` (`rm_rd_` or `rm_adm_`):** Server-Sent Events stream (`features.streams: true` when `role=all`) delivering `event: ready`, optional trailing backfill replay (`?backfill=0..=50`, default `25`, `"backfill": true`), real-time privacy-safe events (`"backfill": false`, zero raw IP/visitor/session IDs) tapped from committed ingest batches, `event: lagged`, and `15s` keepalives.
- **Saved Dashboards CRUD (`/v1/sites/{site}/dashboards*`):**
  - `GET /v1/sites/{site}/dashboards` & `GET /v1/sites/{site}/dashboards/{dashboard_id}` (`rm_rd_` or `rm_adm_`) — list or fetch site-scoped saved dashboard specifications (`dash_...`).
  - `POST /v1/sites/{site}/dashboards`, `PUT /v1/sites/{site}/dashboards/{dashboard_id}`, & `DELETE /v1/sites/{site}/dashboards/{dashboard_id}` (`rm_adm_` + CSRF for cookie sessions) — create (`201`), update (`200`), or delete (`204`) validated dashboard layouts (`name <= 120` chars, `description <= 500` chars, `spec_json` object `<= 64 KB`).
- **Saved Funnels CRUD (`/v1/sites/{site}/saved-funnels*`, `RM-65`):**
  - `GET /v1/sites/{site}/saved-funnels` & `GET /v1/sites/{site}/saved-funnels/{funnel_id}` (`rm_rd_` or `rm_adm_`) — list or fetch site-scoped saved conversion funnel definitions (`fun_...`).
  - `POST /v1/sites/{site}/saved-funnels`, `PUT /v1/sites/{site}/saved-funnels/{funnel_id}`, & `DELETE /v1/sites/{site}/saved-funnels/{funnel_id}` (`rm_adm_` + CSRF for cookie sessions) — create (`201`), update (`200`), or delete (`204`) validated funnel definitions (`name <= 120` chars, `description <= 500` chars, `spec_json` object `<= 64 KB`). Ad-hoc evaluation remains on `POST /v1/sites/{site}/funnels`.

---

## 11. Schema.org Enrichment & First-Class Ecommerce (`0.4.x`–`0.5.0`, `ADR-0011`)

- **Opt-In Extensions (preserving `collect.js <= 1,536 B` gzip):**
  - `GET /v1/collect-schema.js`: Extracts allowlisted JSON-LD (`@graph` + arrays) on pageview/SPA transitions, strips PII client-side, attaches canonical `entity` to `POST /v1/events`, and optionally auto-infers `product_view` / `product_list_view` (`data-auto-product-view`). SSR parity via `integrations/astro-cloudflare`.
  - `GET /v1/collect-ecommerce.js`: Exposes typed `window.rotameter.ecommerce.*` helpers plus declarative `data-rm-action` attributes inheriting page `Product` JSON-LD for canonical lifecycle events (`product_list_view`, `product_view`, `search`, `add_to_cart`, `remove_from_cart`, `cart_view`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `coupon_applied`, `purchase`, `refund`).
- **Schema.org Query Dimensions & Audit (`RM-71`):**
  - `POST /v1/query` adds `entity_type`, `entity_id`, `entity_name`, `entity_category`, `entity_brand`, `entity_author`, `entity_availability`, `entity_currency`, `entity_published_month`, and `entity_price_bucket`.
  - `GET /v1/sites/{site}/schema/audit` (`rm_rd_` / `rm_adm_`): Returns site JSON-LD coverage ratio, top uncovered paths, `SchemaHealthFlags` breakdown, and opt-in (`site.schema_audit`) readiness diagnostics.
- **Ecommerce Endpoints & Hybrid Trust (`RM-73`, `0.4.x`):**
  - `POST /v1/sites/{site}/ecommerce/{overview,products,funnel,orders}` (`rm_rd_` / `rm_adm_`) and `POST /v1/sites/{site}/attribution` (`source: "ecommerce"`): Report GMV, refunds, net revenue, AOV, conversion rate, cart abandonment, line-item performance, and per-currency or FX-normalized totals (`i64` minor units + `ISO-4217`).
  - Site setting `ecommerce_purchase_trust` (`"hybrid"` default vs `"authenticated_only"`): S2S `rm_ing_` `purchase`/`refund` calls deterministically upgrade/deduplicate browser orders via `order_id_hash` while preserving browser session attribution (or computing S2S attribution via ephemeral `ip+ua` or explicit `utm`/`referrer` context).
- **Native Payment Webhooks (`RM-75`, `0.5.0`):** Feature-gated HMAC-verified `POST /v1/webhooks/stripe` and `POST /v1/webhooks/shopify` receivers aligned with `RM-24`, ingesting authoritative paid orders, refunds, and payout settlement FX.
