# Metric-by-Metric Comparison & Definitions

Every metric tracked or planned across **Rotameter (`0.1.0` / `0.4.0`)** compared against privacy-first web analytics tools and product/enterprise analytics suites, followed by exact mathematical definitions implemented in `0.1.0+`.

*See [`COMPARISON-FEATURES.md`](./COMPARISON-FEATURES.md) for runtime, privacy, and interface comparisons, [`COMPARISON-UI.md`](./COMPARISON-UI.md) for chart display UX and builder comparisons, and [`ROADMAP.md`](./ROADMAP.md) for milestone timelines.*

---

## 1. Metric Coverage Matrix

### 1A. Privacy & Self-Hosted Web Analytics

| Metric | Rotameter | Plausible CE | Umami | GoatCounter | Matomo | Fathom | Pirsch | Simple Analytics | Swetrix | Rybbit | Cloudflare WA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Pageviews** | `0.1.0` | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| **Unique Visitors** | `0.1.0` (`daily`/`weekly`/`monthly` salt) | Yes (daily) | Yes (salt) | Yes (8h hash) | Yes | Yes (daily) | Yes (daily) | Yes | Yes | Yes | Yes (edge) |
| **Visits / Sessions (30m)** | `0.1.0` | Yes | Yes | No | Yes | Yes | Yes | No | Yes | Yes | Yes |
| **Views/Visit, Bounce & Avg Duration** | `0.1.0` | Yes | Yes | No | Yes | Yes | Yes | Time on page | Yes | Yes | No |
| **Engaged / Active Time** | `0.4.0` (`RM-21`) | No | No | No | Heartbeat | No | No | Scroll/time | No | Yes | No |
| **Live / Realtime Visitors** | `0.1.0` (5m window) | 5m | 5m | Recent log | Realtime | Live | Live | Live | Live | Live | No |
| **Top / Entry / Exit / 404 Pages** | `0.1.0` | Yes | Yes | Top + custom | Yes | Top + 404 | Yes | Top pages | Yes | Yes | Top pages |
| **Scroll Depth & Click Heatmaps** | `0.4.0` (`RM-21`) | Optional | Custom | No | Plugin | No | No | Scroll | No | No | No |
| **Referrers, Channels & UTMs** | `0.1.0` | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Referrers |
| **Multi-day Attribution & GSC** | `0.4.0` (`RM-21`) | GSC only | Session | No | Multi-day + paid GSC | Session | Session | Session | Session | Session | No |
| **Geo (Country / Region / City)** | `0.1.0` | Yes | Yes | Country/Region | Yes | Country | Yes | Country | Yes | Yes | Country |
| **Browser / OS / Device / Viewport / Lang** | `0.1.0` | No Lang | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Browser/OS/Device |
| **Custom Events & KV Props** | `0.1.0` | Yes | Yes | Path prefix | Yes | Events | Yes | Events + metadata | Yes | Yes | No |
| **Auto Outbound / Downloads** | `0.1.0` (`collect.js`) | Extension | Manual | Manual | Built-in | Manual | Manual | Extension | Extension | Built-in | No |
| **Funnels, Flows, Cohorts & Revenue** | `0.4.0` (`RM-21`) | Funnels + Revenue | Funnels / Journeys / Retention / Rev | No | Paid plugins | Events | Funnels | Funnels | Funnels / Flows | Funnels / Journeys | No |

### 1B. Product Analytics & Enterprise Suites

| Metric | Rotameter | PostHog | OpenPanel | Mixpanel | Amplitude | GA4 | Adobe Analytics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pageviews, Visitors & Sessions** | `0.1.0` (cookieless) | Yes (cookie/ID) | Yes | Yes | Yes | Yes | Yes |
| **Bounce Rate & Avg Duration** | `0.1.0` | Yes | Yes | Custom | Custom | Engaged Sessions | Bounce Rate |
| **Engaged / Active Time** | `0.4.0` (`RM-21`) | Heartbeat | No | Custom | Custom | Native `user_engagement` | Time Spent |
| **Entry / Exit / 404 Pages** | `0.1.0` | Insights | Basic | Flows | Flows | Landing / Exit | Entries / Exits |
| **Scroll Depth & Click Heatmaps** | `0.4.0` (`RM-21`) | Heatmaps | No | Custom | Custom | `90%` scroll | Activity Map |
| **Multi-day Attribution & GSC** | `0.4.0` (within salt window) | Attribution | UTMs | Attribution | Attribution | Data-driven + GSC | Marketing Channels |
| **Geo / Tech / Viewport / Lang** | `0.1.0` | Yes | Yes | Yes | Yes | Yes | Yes |
| **Custom Events & KV Props** | `0.1.0` | Yes | Yes | Yes | Yes | Event Params | eVars / props |
| **Funnels, Flows & Cohorts** | `0.4.0` (`RM-21`) | Full suite | Funnels & flows | Full suite | Full suite | Explorations | Fallout & Flow |
| **Revenue / Ecommerce** | `0.4.0` (`RM-21`) | Revenue analytics | Revenue | Revenue | Revenue | Ecommerce | Orders / Revenue |
| **Core Web Vitals (RUM)** | Out of scope (use `/status` or RUM) | Web Vitals | No | No | No | Separate CrUX | Plugin |

---

## 2. Exact Rotameter `0.1.0+` Mathematical Definitions

All core metrics are derived cleanly from the canonical `sessions` and `events` tables so API, CLI, MCP, TUI, and Web UI always agree to the decimal.

### 2.1 Visitor (`visitor_id`)
$$\text{visitor\_id} = \text{HMAC-SHA256}(\text{salt}_{\text{window}}, \text{site\_id} \,\|\, \text{client\_ip} \,\|\, \text{user\_agent})[0..16]$$
- **`visitors`** over range $[T_0, T_1)$: `COUNT(DISTINCT visitor_id)` across events/sessions in $[T_0, T_1)$.
- **Multi-day caveat under `daily` salt:** Because $\text{salt}_{\text{window}}$ rotates at `00:00 UTC` (with a 30-minute active-session grace carryover; see [`SPEC-PRIVACY.md`](./SPEC-PRIVACY.md)), a human visiting on Monday and again on Wednesday receives two distinct `visitor_id` hashes and counts as `2` in a 7-day `visitors` query—matching Plausible's strict cookieless privacy model. Sites needing multi-day uniqueness within a single week or month can opt into `salt_rotation = "weekly"` or `"monthly"`.

### 2.2 Session (`session_id`)
- A session groups sequential non-bot events sharing `(site_id, visitor_id)` separated by **$\le 30\text{ minutes}$** (`1,800,000 ms`) of inactivity, regardless of midnight UTC rollover (via the active-session cache and 30-minute grace check).
- **`visits` (sessions)**: `COUNT(DISTINCT session_id)` whose `started_at` falls in $[T_0, T_1)$.

### 2.3 Pageviews & Views per Visit
- **`pageviews`**: `COUNT(*)` of events in $[T_0, T_1)$ where `event_name = 'pageview'`. (Custom events such as `outbound_click`, `file_download`, `not_found`, and app-defined events do **not** inflate `pageviews`.)
- **`views_per_visit`**:
  $$\text{views\_per\_visit} = \frac{\text{pageviews}}{\max(\text{visits}, 1)} \quad (\text{returns } 0.0 \text{ when } \text{visits} = 0)$$

### 2.4 Bounce Rate
- A session is a **bounce** when its total **interaction event count** is `1` (i.e., `event_count == 1` — a visitor loaded one page and triggered zero subsequent pageviews or tracked custom events before the 30-minute session timeout).
- **`bounce_rate`** (returned as fraction `[0.0, 1.0]` in API JSON; formatted as `%` in CLI/TUI):
  $$\text{bounce\_rate} = \frac{\text{bounced\_visits}}{\text{visits}}$$

### 2.5 Visit Duration (`visit_duration_ms`)
- For each session $s$: $\text{duration}(s) = \text{last\_event\_at}(s) - \text{started\_at}(s)$.
- Single-event bounced sessions therefore have $\text{duration}(s) = 0\text{ ms}$ (identical to Plausible CE; no inflated fake timeout padding).
- **`avg_visit_duration_ms`**: arithmetic mean across all sessions starting in $[T_0, T_1)$ (and **`avg_engaged_visit_duration_ms`** excluding `0 ms` single-hit sessions is optionally inspectable in query extensions, never mixed into the primary `avg_visit_duration_ms`).

### 2.6 Entry Page & Exit Page
- **`entry_page`**: `path` of the first `pageview` event (`seq_in_session = min`) in a session.
- **`exit_page`**: `path` of the last `pageview` event (`seq_in_session = max`) in a session.

### 2.7 Realtime Visitors (`realtime_visitors`)
- `COUNT(DISTINCT visitor_id)` with at least one non-bot event in `[now - 300_000 ms, now]`.

### 2.8 Special Built-In Events (`not_found`, `outbound_click`, `file_download`)
- **`not_found`**: Emitted when `collect.js` runs with `data-not-found` / `rotameter('not_found')` or when Astro/CF Workers SSR emits a `404` status hit. Stored with `event_name = 'not_found'` and normalized `path`, so 404 tracking works cleanly without corrupting valid `pageviews`.
- **`outbound_click`**: Emitted on external `<a href>` click with `props = { "url": "...", "host": "..." }`.
- **`file_download`**: Emitted on matching asset extensions (`.pdf`, `.zip`, `.tar.gz`, `.csv`, `.bin`, etc.) with `props = { "url": "...", "ext": "..." }`.
