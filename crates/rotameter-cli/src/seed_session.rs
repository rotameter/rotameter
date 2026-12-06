#![forbid(unsafe_code)]
//! Single-session event sequence, funnel journeys, goal/revenue props, and rollup delta synthesis.

use rotameter_core::privacy::{utc_hour_floor_ms, utc_yyyymmdd};
use rotameter_core::storage::{IngestEvent, RollupDelta, SessionUpsert, WriteBatch};
use rotameter_core::types::{EventKind, EventProps, Site, UtmParams};

use crate::seed_catalog::{CLIENTS, GEOS, PATHS, REVENUE_PLANS, SOURCES};
use crate::seed_gen::SeedStats;
use crate::seed_rng::SeedRng;

struct PlannedEvent {
    path: String,
    kind: EventKind,
    props: EventProps,
}

pub(crate) fn emit_session(
    site: &Site,
    visitor_id: [u8; 16],
    started_at_ms: i64,
    rng: &mut SeedRng,
    batch: &mut WriteBatch,
    stats: &mut SeedStats,
) {
    let max_last_ms = started_at_ms.saturating_add(180_000);
    emit_capped_session(
        site,
        visitor_id,
        started_at_ms,
        max_last_ms,
        rng,
        batch,
        stats,
    );
}

pub(crate) fn emit_capped_session(
    site: &Site,
    visitor_id: [u8; 16],
    started_at_ms: i64,
    max_ts_ms: i64,
    rng: &mut SeedRng,
    batch: &mut WriteBatch,
    stats: &mut SeedStats,
) {
    let session_id = rng.next_bytes16();
    let planned = if rng.range_usize(100) < 38 {
        plan_funnel_journey(rng)
    } else {
        plan_organic_journey(rng)
    };
    let event_count = u32::try_from(planned.len()).unwrap_or(1);
    let entry_path = planned
        .first()
        .map_or_else(|| "/".to_string(), |e| e.path.clone());
    let exit_path = planned
        .last()
        .map_or_else(|| entry_path.clone(), |e| e.path.clone());
    let mut ts = started_at_ms;
    let mut pageviews = 0_u32;

    for (idx, item) in planned.into_iter().enumerate() {
        let seq = u32::try_from(idx.saturating_add(1)).unwrap_or(u32::MAX);
        if item.kind == EventKind::Pageview {
            pageviews += 1;
        }
        batch.events.push(IngestEvent {
            site_id: site.site_id,
            ts_ms: ts,
            session_id,
            seq_in_session: seq,
            visitor_id,
            event_kind: item.kind,
            path: item.path,
            props: item.props,
        });
        ts = ts
            .saturating_add(rng.range_i64(4_000, 45_000))
            .min(max_ts_ms);
    }

    let last_event_ms = batch.events.last().map_or(started_at_ms, |e| e.ts_ms);
    let (ref_host, channel, us, um, uc) = *rng.pick(SOURCES);
    let (country, region) = *rng.pick(GEOS);
    let (browser, os, device_type, viewport_class) = *rng.pick(CLIENTS);
    batch.sessions.push(SessionUpsert {
        site_id: site.site_id,
        session_id,
        visitor_id,
        started_at_ms,
        last_event_ms,
        event_count,
        pageview_count: pageviews,
        entry_path,
        exit_path,
        ref_host: ref_host.to_string(),
        channel,
        utm: UtmParams {
            source: us.map(ToString::to_string),
            medium: um.map(ToString::to_string),
            campaign: uc.map(ToString::to_string),
            content: None,
            term: None,
        },
        country: country.to_string(),
        region: region.to_string(),
        browser: browser.to_string(),
        os: os.to_string(),
        device_type,
        viewport_class,
    });
    batch.rollups.push(RollupDelta {
        site_id: site.site_id,
        hour_bucket_ms: utc_hour_floor_ms(started_at_ms),
        day_utc: utc_yyyymmdd(started_at_ms),
        pageviews: i64::from(pageviews),
        events_total: i64::from(event_count),
        bounced_visits: i64::from(event_count <= 1),
        visits_started: 1,
        total_duration_ms: last_event_ms.saturating_sub(started_at_ms),
    });
    stats.sessions += 1;
    stats.events += u64::from(event_count);
}

fn plan_funnel_journey(rng: &mut SeedRng) -> Vec<PlannedEvent> {
    if rng.range_usize(100) < 55 {
        plan_commercial_funnel(rng)
    } else {
        plan_docs_funnel(rng)
    }
}

fn plan_commercial_funnel(rng: &mut SeedRng) -> Vec<PlannedEvent> {
    let mut events = vec![pv("/")];
    if rng.range_usize(100) < 65 {
        events.push(pv("/pricing"));
        if rng.range_usize(100) < 48 {
            events.push(pv("/checkout"));
            if rng.range_usize(100) < 55 {
                let (plan, revenue) = *rng.pick(REVENUE_PLANS);
                let props = EventProps::from_pairs([
                    ("plan", plan),
                    ("revenue", revenue),
                    ("currency", "USD"),
                ])
                .unwrap_or_default();
                events.push(PlannedEvent {
                    path: "/checkout".to_string(),
                    kind: EventKind::Custom("purchase".to_string()),
                    props,
                });
            }
        }
    }
    events
}

fn plan_docs_funnel(rng: &mut SeedRng) -> Vec<PlannedEvent> {
    let entry = if rng.range_usize(100) < 55 {
        "/"
    } else {
        "/docs/getting-started"
    };
    let mut events = vec![pv(entry)];
    if rng.range_usize(100) < 60 {
        events.push(pv("/docs/api-reference"));
        if rng.range_usize(100) < 50 {
            events.push(pv("/pricing"));
            if rng.range_usize(100) < 45 {
                let props = EventProps::from_pairs([("plan", "starter"), ("source_flow", "docs")])
                    .unwrap_or_default();
                events.push(PlannedEvent {
                    path: "/pricing".to_string(),
                    kind: EventKind::Custom("signup".to_string()),
                    props,
                });
            }
        }
    }
    events
}

fn plan_organic_journey(rng: &mut SeedRng) -> Vec<PlannedEvent> {
    let roll = rng.range_usize(100);
    let event_count: usize = if roll < 44 {
        1
    } else if roll < 76 {
        2
    } else if roll < 92 {
        3
    } else {
        4
    };
    let entry_path = (*rng.pick(PATHS)).to_string();
    let mut events = Vec::with_capacity(event_count);
    for seq in 1..=event_count {
        let path = if seq == 1 {
            entry_path.clone()
        } else {
            (*rng.pick(PATHS)).to_string()
        };
        let seq_u32 = u32::try_from(seq).unwrap_or(u32::MAX);
        events.push(PlannedEvent {
            kind: pick_event_kind(seq_u32, &path, rng),
            path,
            props: EventProps::default(),
        });
    }
    events
}

fn pv(path: &str) -> PlannedEvent {
    PlannedEvent {
        path: path.to_string(),
        kind: EventKind::Pageview,
        props: EventProps::default(),
    }
}

fn pick_event_kind(seq: u32, path: &str, rng: &mut SeedRng) -> EventKind {
    if path == "/404" {
        EventKind::NotFound
    } else if seq > 1 && rng.range_usize(100) < 12 {
        EventKind::OutboundClick
    } else if seq > 2 && rng.range_usize(100) < 10 {
        EventKind::Custom("signup_click".to_string())
    } else {
        EventKind::Pageview
    }
}
