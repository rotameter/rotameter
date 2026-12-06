---
status: accepted
date: 2026-12-05
decision-makers: Colin Wolff (owner)
---

# Adopt Privacy-First Wireframe + Timeline Session Replay and Public Site Policy Manifest

## Context and Problem Statement

Rotameter previously treated DOM session replay as out of scope because traditional `rrweb`-style full DOM capture conflicts with two core invariants: zero raw PII on disk (`ADR-0004`) and unattended durability on a `1 vCPU / 1 GB RAM` VM (`< 40 MB` idle RSS, `< 128 MB` peak RSS, SQLite WAL). At the same time, session replay is the primary remaining feature gap compared to product-analytics peers, and real-world deployments (e.g., staging vs. production sites showing GPC/DNT status on a `/analytics` transparency page) revealed that frontends currently lack a safe, cacheable way to read non-sensitive per-site privacy settings managed in Rotameter Admin without exposing an `rm_adm_` key.

## Decision Drivers

* Preserve **zero PII by construction** — never read visitor text nodes, input values, or user media from the DOM, and never rely on fragile CSS blocklists to prevent leaks.
* Keep base `assets/collect.js <= 1,536 bytes` gzip and 100% cookieless; replay must be a separate opt-in module (`assets/collect-replay.js`).
* Protect the `1 vCPU / 1 GB RAM` SQLite WAL hot path (`< 128 MB` peak RSS) from replay payload bloat or storage pressure.
* Avoid giving implicit legal advice via hardcoded regional auto-record matrices while giving operators safe defaults, transparent consent controls, and optional self-managed geo overrides.
* Enable static and SSR frontends (including `integrations/astro-cloudflare`) to reflect admin-managed privacy and feature settings automatically without redeploying.

## Considered Options

* **Hybrid Wireframe (Layer 1) + Event-Stream Timeline (Layer 3) replay (`0.5.0`) + Public Site Policy Manifest (`0.4.0`)**
* Traditional masked full-DOM replay (`rrweb` / allowlist-only DOM mutation capture)
* Event-stream session timeline only (no visual playback)
* Keeping session replay permanently out of scope

## Decision Outcome

Chosen option: **"Hybrid Wireframe (Layer 1) + Event-Stream Timeline (Layer 3) replay (`0.5.0`) + Public Site Policy Manifest (`0.4.0`)"**, because it achieves meaningful product-analytics parity without compromising zero-PII guarantees, collector weight, or single-VM durability, while solving admin-to-frontend privacy transparency in `0.4.0`.

1. **Two-Layer Hybrid Replay (`RM-54`, `0.5.0`):**
   * **Layer 3 — Universal Event-Stream Timeline:** Built directly atop ordered `events(site_id, session_id, seq_in_session, ts_ms)` (pageviews, scroll milestones, clicked selectors/labels, rage/dead clicks, JS errors, goals, engaged time). Works for 100% of sessions with zero DOM capture.
   * **Layer 1 — Opt-In Wireframe / Structural Visual Track:** Shipped in a separate `assets/collect-replay.js` module (~3–5 KB gzip; base `collect.js` unchanged). Records only layout geometry (`tag`, `role`, `[x, y, w, h]`, optional `data-rm-label`) and interaction frames (scroll, clicks, focus boxes without keystrokes, throttled pointer) bound to Rotameter's ephemeral daily-salted `session_id`. Text nodes, input values, and user media URLs are never read. Playback renders a clean semantic wireframe (or overlays interactions onto an optional operator-captured static reference snapshot of the public URL) synced to the Layer 3 timeline inside a lazy-loaded `@rotameter/plugin-replays` UI module (`0 KB` initial bundle cost).
2. **Safe-by-Default Operator-Configured Consent & Customizable Widget (`RM-54`, `0.5.0`):**
   * Replay is **off** by default per site. When enabled, consent defaults to `explicit` (dormant until granted) or `on-demand` (local-only 60s browser RAM ring buffer — zero network egress until the visitor explicitly clicks *"Share anonymous session"*), with an explicit operator-chosen `disclosure` (opt-out) mode where legally permitted.
   * Always exposes a headless JS API (`window.rotameter.replay.start()` / `stop()`) for sites with an existing CMP, plus an optional zero-dependency Shadow DOM WCAG 2.2 AA widget supporting both `toast` (default corner pill) and `banner` (compact bar) layouts (`data-replay-prompt="toast|banner|none"`), automatic light/dark theming (`prefers-color-scheme` with `data-replay-theme="auto|light|dark"` override), semantic CSS custom properties (`--rm-bg`, `--rm-fg`, `--rm-muted`, `--rm-border`, `--rm-accent`, `--rm-radius`, `--rm-font`, `--rm-z-index`), and `::part(...)` styling hooks. Preference state defaults to `sessionStorage` and always respects `GPC` / `DNT` and `localStorage.rotameter_ignore`.
   * No hardcoded legal-region auto-record defaults; operators may optionally configure their own `disabled_regions` or `strict_consent_regions` lists leveraging Rotameter's existing server-side GeoIP.
3. **Isolated Storage & Backpressure (`RM-54`, `0.5.0`):**
   * Replay zstd-compressed chunks live outside the hot SQLite WAL path (separate local chunk directory or object store) with mandatory short TTL (e.g., 7–30 days), hard disk cap, configurable sampling rate, and drop-on-backpressure so core analytics ingestion and `< 128 MB` peak RSS are never degraded.
4. **Public Site Policy Manifest & `astro-cloudflare` Hooks (`RM-53`, `0.4.0`):**
   * Add `GET /v1/sites/{site}/policy` (`ETag` + `Cache-Control: public, max-age=60, stale-while-revalidate=300`) returning strictly non-sensitive privacy and feature flags (`cookieless`, `stores_raw_ip`, `respect_gpc`, `respect_dnt`, `salt_rotation`, `raw_retention_days`, `features.heatmaps`, `features.replay`).
   * Authorized via `rm_ing_` / `rm_rd_` / `rm_adm_` by default to prevent site-slug enumeration, with a per-site `expose_public_policy: bool` toggle for unauthenticated static-site access.
   * Extend `integrations/astro-cloudflare` with `fetchSitePolicy` and `handleSitePolicyProxy` in `0.4.0` (so `/analytics` transparency pages stay in sync with Admin changes without redeploys), followed by replay script/chunk proxy helpers and `site.config.updated` webhook cache invalidation (`RM-24`) in `0.5.0`.

### Consequences

* Good, because Rotameter gains visual session replay parity while preserving zero-PII-by-construction, cookieless ephemeral sessions, and `collect.js <= 1,536 bytes` gzip.
* Good, because sessions without visual replay (declined or unsampled) degrade gracefully into the Layer 3 event timeline in the exact same UI view.
* Good, because `GET /v1/sites/{site}/policy` solves admin-to-frontend privacy transparency in `0.4.0` and cleanly drives `0.5.0` replay policy without duplicating config endpoints.
* Bad, because wireframe replay has lower pixel fidelity than full DOM recording unless the operator supplies a static reference snapshot of the public page.

### Confirmation

* `RM-53` (`0.4.0`) verifies `GET /v1/sites/{site}/policy` auth (`rm_ing_`/`rm_rd_` + `expose_public_policy` bool), caching headers, and `integrations/astro-cloudflare` policy helpers.
* `RM-54` (`0.5.0`) verifies zero-text wireframe frame serialization, `collect.js <= 1,536 bytes` invariance, Shadow DOM widget (`toast`/`banner`, light/dark, `--rm-*` CSS vars, WCAG 2.2 AA), isolated zstd chunk TTL/cap/backpressure under `< 128 MB` peak RSS, `@rotameter/plugin-replays`, and `astro-cloudflare` replay proxies.

## Pros and Cons of the Options

### Hybrid Wireframe + Event-Stream Timeline + Site Policy Manifest

* Good, zero PII by construction, ~2–10 KB compressed sessions, graceful timeline fallback, and operator-controlled consent/branding.
* Bad, requires maintaining a separate opt-in collector module and isolated chunk storage lifecycle.

### Traditional Masked Full-DOM Replay (`rrweb` / Allowlist DOM)

* Good, highest pixel-for-pixel visual fidelity.
* Bad, 15–50 KB collector overhead, 500 KB–5 MB per session, high SQLite/VM pressure, and a single misconfigured unmask attribute leaks PII.

### Event-Stream Timeline Only

* Good, zero extra collector or storage cost.
* Bad, lacks visual spatial playback of layout, scrolling, and rage/dead clicks.

### Permanently Out of Scope

* Good, zero implementation or compliance surface.
* Bad, leaves a prominent feature gap against PostHog, Rybbit, Mixpanel, and Amplitude.

## More Information

* Storypole: `RM-53` (`0.4.0`), `RM-54` (`0.5.0`, blocked by `RM-21` and `RM-53`, related to `RM-24`).
* Specs: [`../ROADMAP.md`](../ROADMAP.md), [`../COMPARISON-FEATURES.md`](../COMPARISON-FEATURES.md), [`../COMPARISON-UI.md`](../COMPARISON-UI.md), [`../SPEC-PRIVACY.md`](../SPEC-PRIVACY.md), [`../SPEC-API.md`](../SPEC-API.md), [`../SPEC-UI.md`](../SPEC-UI.md).
