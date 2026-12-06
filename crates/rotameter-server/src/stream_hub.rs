#![forbid(unsafe_code)]
//! Bounded live event broadcast hub and per-site recent backfill ring buffer.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::sync::{Arc, Mutex};

use rotameter_core::id::SiteId;
use rotameter_core::types::{Channel, DeviceType, EventKind, EventProps};
use serde::Serialize;
use tokio::sync::broadcast;

/// Bounded broadcast channel capacity across all live SSE subscribers.
pub(crate) const STREAM_BROADCAST_CAPACITY: usize = 512;
/// Maximum number of recent privacy-safe events retained per site for SSE backfill.
pub(crate) const MAX_BACKFILL_PER_SITE: usize = 50;

/// Privacy-safe live event emitted on `GET /v1/sites/{site}/stream` (zero raw PII).
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub(crate) struct LiveStreamEvent {
    pub(crate) ts_ms: i64,
    pub(crate) site_id: String,
    pub(crate) event_kind: String,
    pub(crate) path: String,
    pub(crate) country: String,
    pub(crate) region: String,
    pub(crate) channel: String,
    pub(crate) device_type: String,
    pub(crate) browser: String,
    pub(crate) os: String,
    pub(crate) ref_host: String,
    pub(crate) props: BTreeMap<String, String>,
}

/// Wire wrapper distinguishing backfill replay items from real-time arrivals.
#[derive(Debug, Clone, Serialize)]
pub(crate) struct SseLiveEnvelope<'a> {
    pub(crate) backfill: bool,
    #[serde(flatten)]
    pub(crate) event: &'a LiveStreamEvent,
}

impl LiveStreamEvent {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn from_capped(
        site_id: SiteId,
        ts_ms: i64,
        event_kind: &EventKind,
        path: String,
        country: String,
        region: String,
        channel: Channel,
        device_type: DeviceType,
        browser: String,
        os: String,
        ref_host: String,
        props: &EventProps,
    ) -> Self {
        Self {
            ts_ms,
            site_id: site_id.to_string(),
            event_kind: event_kind.as_str().to_string(),
            path,
            country,
            region,
            channel: channel.as_str().to_string(),
            device_type: device_type_label(device_type).to_string(),
            browser,
            os,
            ref_host,
            props: props.as_map().clone(),
        }
    }
}

const fn device_type_label(dt: DeviceType) -> &'static str {
    match dt {
        DeviceType::Unknown => "unknown",
        DeviceType::Desktop => "desktop",
        DeviceType::Mobile => "mobile",
        DeviceType::Tablet => "tablet",
    }
}

/// Bounded broadcast hub tapping committed ingest batches for SSE listeners.
#[derive(Clone)]
pub(crate) struct StreamHub {
    tx: broadcast::Sender<(SiteId, LiveStreamEvent)>,
    recent: Arc<Mutex<HashMap<SiteId, VecDeque<LiveStreamEvent>>>>,
}

impl Default for StreamHub {
    fn default() -> Self {
        Self::new()
    }
}

impl StreamHub {
    pub(crate) fn new() -> Self {
        let (tx, _rx) = broadcast::channel(STREAM_BROADCAST_CAPACITY);
        Self {
            tx,
            recent: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub(crate) fn publish(&self, site_id: SiteId, event: LiveStreamEvent) {
        if let Ok(mut guard) = self.recent.lock() {
            let queue = guard
                .entry(site_id)
                .or_insert_with(|| VecDeque::with_capacity(MAX_BACKFILL_PER_SITE));
            if queue.len() >= MAX_BACKFILL_PER_SITE {
                queue.pop_front();
            }
            queue.push_back(event.clone());
        }
        let _ = self.tx.send((site_id, event));
    }

    pub(crate) fn subscribe(
        &self,
        site_id: SiteId,
        backfill_limit: usize,
    ) -> (
        Vec<LiveStreamEvent>,
        broadcast::Receiver<(SiteId, LiveStreamEvent)>,
    ) {
        // Subscribe before snapshotting backfill so events arriving concurrently are not missed.
        let rx = self.tx.subscribe();
        let cap = backfill_limit.min(MAX_BACKFILL_PER_SITE);
        let backfill = if cap == 0 {
            Vec::new()
        } else if let Ok(guard) = self.recent.lock() {
            guard.get(&site_id).map_or_else(Vec::new, |q| {
                let skip = q.len().saturating_sub(cap);
                q.iter().skip(skip).cloned().collect()
            })
        } else {
            Vec::new()
        };
        (backfill, rx)
    }
}
