---
status: accepted
date: 2026-12-06
decision-makers: Colin Wolff (owner)
---

# Adopt First-Class Schema.org / JSON-LD Enrichment and Ecommerce Analytics

## Context and Problem Statement

Rotameter (`0.1.0`–`0.4.0`) models pageviews, custom events, flat `props_json` (max 10 keys), conversion funnels, and basic goal/revenue attribution. However, content publishers and storefronts already embed rich semantic metadata via Schema.org JSON-LD (`<script type="application/ld+json">`), and modern stores require multi-item order/cart/refund funnels, multi-currency totals, and fraud-resistant server-side purchase reconciliation. Adding both capabilities naively—by stuffing raw JSON-LD blobs onto every `events` row, trusting unauthenticated browser purchases unconditionally, or bloating base `assets/collect.js`—would violate Rotameter's `< 1.5 KB` gzip collector budget, `< 128 MB` peak RSS ceiling on a `1 vCPU / 1 GB RAM` VM, and zero-PII invariants (`ADR-0004`).

## Decision Drivers

* Preserve `assets/collect.js <= 1,536 bytes` gzip and **100% cookieless** visitor tracking (`ADR-0004`, `ADR-0005`).
* Protect SQLite WAL and Arrow storage compactness on a `1 vCPU / 1 GB RAM` VM (`< 40 MB` idle / `< 128 MB` peak RSS).
* Guarantee **zero raw PII** on disk: strip person/customer fields (`email`, `telephone`, `address`, `author.email`, etc.) and hash merchant `order_id` values by default.
* Keep zero-phone-home defaults: any external FX rate synchronization must be strictly opt-in (`off` by default).
* Support clean composable adoption: Content Intelligence and Ecommerce work independently or together (where `Product`/`ItemList` JSON-LD auto-enriches ecommerce tracking).

## Considered Options

* **Hybrid normalized Schema.org + Dedicated Ecommerce (`0.4.x`) + Native Payment Webhooks (`0.5.0`)**
* Flat `props_json` mapping only (no dedicated entity or order/item tables)
* Raw JSON-LD / order blob storage on `events` with query-time JSON extraction
* Pure client-side or pure server-side extraction without dual-path parity

## Decision Outcome

Chosen option: **"Hybrid normalized Schema.org + Dedicated Ecommerce (`0.4.x`) + Native Payment Webhooks (`0.5.0`)"**, because it unlocks semantic content analytics and full multi-item ecommerce without bloating `events` rows, `collect.js`, or single-VM memory.

1. **Dual-Path Schema.org Extraction (`RM-71`, `RM-72`, `0.4.x`):**
   * Ship a separate opt-in `assets/collect-schema.js` extension (leaving base `collect.js <= 1,536 B` gzip untouched) alongside SSR JSON-LD extraction helpers in `integrations/astro-cloudflare` and direct structured `entity` fields on `POST /v1/events` / `/v1/events/batch`.
   * Parse and normalize in `rotameter-core::schema_org` using a **broad allowlisted registry** (Content: `Article`, `BlogPosting`, `NewsArticle`, `WebPage`, `VideoObject`, `Course`, `Recipe`; Catalog: `Product`, `ProductGroup`, `Offer`, `ItemList`; Taxonomy: `BreadcrumbList`; plus `Event`, `SoftwareApplication`, `LocalBusiness`, `FAQPage`/`HowTo`, `JobPosting`), resolving `@graph`/arrays and stripping PII client- and server-side.
   * Store a compact `u64` `SchemaHealthFlags` bitmask on every entity for instant coverage/quality queries, plus an opt-in (`site.schema_audit`) bounded `diagnostics_json` (`<= 512 B` per unique entity) for a full analytics-readiness audit report.
2. **Hybrid Normalized Storage (`RM-71`, `RM-73`, `0.4.x`):**
   * Deduplicate semantic metadata per site into `schema_entities` (keyed by content hash, daily cap `10,000` new entities/day overflowing to `(other)`) referenced via a compact nullable `entity_row_id` integer FK on `events`—zero per-pageview JSON repetition.
   * Store commerce transactions in dedicated `ecommerce_orders`, `ecommerce_order_items`, `rollups_ecommerce_daily`, and `fx_rates` tables across SQLite, DuckDB, and `rotameter-arrow` canonical exchange schemas.
   * Expose entity dimensions (`entity_type`, `entity_id`, `entity_name`, `entity_category`, `entity_brand`, `entity_author`, `entity_availability`, `entity_currency`, `entity_published_month`, `entity_price_bucket`) directly in `POST /v1/query`, plus `GET /v1/sites/{site}/schema/audit` and `/v1/sites/{site}/ecommerce/{overview,products,funnel,orders}`.
3. **Zero-PII Order Identity, Multi-Currency & FX (`RM-73`, `0.4.x`):**
   * Key orders by `order_id_hash = SHA-256(site_id || 0x00 || order_id)` for idempotent deduplication and refund matching; add an opt-in per-site `store_raw_order_id = false` setting for merchants needing raw IDs in exports.
   * Store all monetary amounts as `i64` minor units + `ISO-4217` currency. Support per-currency breakdowns alongside optional site-currency normalization via ingest-time settlement/FX fields, operator-configured rates, or opt-in scheduled/CLI ECB sync (`rotameter fx sync`, disabled by default).
4. **Hybrid Purchase Trust, Composable Extensions & Payment Webhooks (`RM-73`..`RM-75`):**
   * Ship `assets/collect-ecommerce.js` (typed `window.rotameter.ecommerce.*` API + declarative `data-rm-action` attributes inheriting page `Product` JSON-LD) and allow `collect-schema.js` to auto-infer `product_view` / `product_list_view` (`data-auto-product-view`).
   * Support per-site `ecommerce_purchase_trust` (`hybrid` default vs. `authenticated_only` requiring `rm_ing_` for `purchase`/`refund`); authoritative S2S calls upgrade/deduplicate browser orders via `order_id_hash` while preserving browser session attribution and supporting S2S attribution via ephemeral `ip+ua` or explicit `utm`/referrer context.
   * Deliver lazy-loaded `@rotameter/plugin-content` and `@rotameter/plugin-ecommerce` (`0 KB` initial bundle cost when unused), matching CLI (`rotameter ecommerce`, `rotameter fx`) and read-only MCP tools in `0.4.x`, followed by native HMAC-verified `/v1/webhooks/stripe` and `/v1/webhooks/shopify` receivers in `0.5.0` aligned with `RM-24`.

### Consequences

* Good, because `events` gains semantic content and catalog context via a single integer FK while keeping raw storage and `collect.js` within `0.1.0` budgets.
* Good, because S2S/webhook purchase reconciliation eliminates ad-blocker revenue gaps and reload duplicates without cookies or customer PII.
* Good, because Content Intelligence (`@rotameter/plugin-content`) and Ecommerce (`@rotameter/plugin-ecommerce`) stay independently toggleable yet compose seamlessly when both are active.
* Bad, because adding `schema_entities`, `ecommerce_*`, and `fx_rates` expands the SQLite/DuckDB/Arrow schema and requires maintaining parity across storage adapters.

### Confirmation

* `RM-71`, `RM-72` (`0.4.x`): Verify `rotameter-core::schema_org` normalization/PII stripping, `schema_entities` deduplication + `10k/day` cap, `SchemaHealthFlags` + audit endpoint, `collect.js <= 1,536 B` invariance, `collect-schema.js`, Astro SSR helper, `@rotameter/plugin-content`, and CLI/MCP parity.
* `RM-73`, `RM-74` (`0.4.x`): Verify `ecommerce_orders`/`items`/`rollups`/`fx_rates` parity across SQLite/DuckDB/Arrow, `order_id_hash` deduplication + `store_raw_order_id` opt-in, hybrid S2S upgrade, `collect-ecommerce.js`, `@rotameter/plugin-ecommerce`, `seed`, CLI, and MCP tools.
* `RM-75` (`0.5.0`): Verify HMAC-verified `/v1/webhooks/stripe` & `/v1/webhooks/shopify` ingestion and `RM-24` webhook/plugin seam compliance.

## Pros and Cons of the Options

### Hybrid Normalized Schema.org + Dedicated Ecommerce + Native Webhooks
* Good, compact storage, strong anti-spoofing, zero-cookie attribution, and clean separation of `0.4.x` core from `0.5.0` provider webhooks.
* Bad, introduces new schema tables and two opt-in collector scripts (`collect-schema.js`, `collect-ecommerce.js`).

### Flat `props_json` Mapping Only
* Good, zero schema migration.
* Bad, cannot model multi-item order baskets, refunds, or multi-currency line items cleanly, and repeats entity strings on every pageview.

### Raw JSON-LD / Order Blobs on `events`
* Good, accepts arbitrary payloads without a registry.
* Bad, violates cardinality/disk budgets, leaks accidental JSON-LD PII (`email`, `address`), and slows `POST /v1/query` scans.

## More Information

* Storypole: `RM-71`, `RM-72`, `RM-73`, `RM-74` (`0.4.x`); `RM-75` (`0.5.0`, blocked by `RM-73` and `RM-24`).
* Specs: [`../ROADMAP.md`](../ROADMAP.md), [`../SPEC-ARCHITECTURE.md`](../SPEC-ARCHITECTURE.md), [`../SPEC-PRIVACY.md`](../SPEC-PRIVACY.md), [`../SPEC-API.md`](../SPEC-API.md), [`../SPEC-UI.md`](../SPEC-UI.md), [`../SPEC-INTERFACES.md`](../SPEC-INTERFACES.md).
