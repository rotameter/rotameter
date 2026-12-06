#![forbid(unsafe_code)]
//! Deterministic sample saved dashboards generator for `rotameter seed` (`0.4.0`).

use rotameter_core::id::DashboardId;
use rotameter_core::types::{SavedDashboard, Site};
use rotameter_store_sqlite::SqliteStore;
use serde_json::json;

use crate::exit::CliError;
use crate::seed_rng::SeedRng;

pub(crate) fn seed_sample_dashboards(
    store: &SqliteStore,
    site: &Site,
    now_ms: i64,
    seed: u64,
    reset: bool,
) -> Result<u64, CliError> {
    let existing = store.list_dashboards_sync(site.site_id)?;
    if reset {
        for dash in existing {
            store.delete_dashboard_sync(site.site_id, dash.dashboard_id)?;
        }
    } else if !existing.is_empty() {
        return Ok(u64::try_from(existing.len()).unwrap_or(0));
    }

    let mut rng = SeedRng::new(seed ^ 0xD454_B0A2);
    let ts = u64::try_from(now_ms.max(0)).unwrap_or(0);
    let specs = [
        (
            "Executive Overview",
            "Traffic trajectory, top entry pages, and global visitor choropleth.",
            json!({
                "version": 1,
                "default_range": "30d",
                "default_interval": "day",
                "widgets": [
                    { "id": "w_ts_1", "title": "Traffic Trajectory", "viz_type": "timeseries", "metric": "visitors" },
                    { "id": "w_path_2", "title": "Top Entry Pages", "viz_type": "breakdown", "metric": "visitors", "dimension": "path", "limit": 8 },
                    { "id": "w_geo_3", "title": "Global Geography", "viz_type": "geo_choropleth", "metric": "visitors", "limit": 120 }
                ]
            }),
        ),
        (
            "Growth & Conversion",
            "Multi-step signup funnel, forward user flows, and acquisition channels.",
            json!({
                "version": 1,
                "default_range": "30d",
                "default_interval": "day",
                "widgets": [
                    {
                        "id": "w_funnel_1",
                        "title": "Docs to Signup Funnel",
                        "viz_type": "funnel",
                        "steps": [
                            { "label": "Landing", "path_eq": "/" },
                            { "label": "Pricing", "path_prefix": "/pricing" },
                            { "label": "Signup", "event_name": "signup" }
                        ]
                    },
                    { "id": "w_flows_2", "title": "Forward Page Transitions", "viz_type": "flows", "direction": "forward", "limit": 6 },
                    { "id": "w_channel_3", "title": "Acquisition Channels", "viz_type": "breakdown", "metric": "visits", "dimension": "channel", "limit": 8 }
                ]
            }),
        ),
    ];

    for (name, description, spec_json) in specs {
        let mut rand_bytes = [0_u8; 10];
        let raw = rng.next_bytes16();
        rand_bytes.copy_from_slice(&raw[..10]);
        let dashboard = SavedDashboard {
            dashboard_id: DashboardId::from_uuidv7_parts(ts, rand_bytes),
            site_id: site.site_id,
            name: name.to_string(),
            description: description.to_string(),
            spec_json,
            created_at_ms: now_ms,
            updated_at_ms: now_ms,
        };
        store.upsert_dashboard_sync(&dashboard)?;
    }

    Ok(2)
}
