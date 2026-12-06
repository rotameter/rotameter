#![forbid(unsafe_code)]
//! Deterministic sample saved conversion funnels generator for `rotameter seed` (`0.4.0`).

use rotameter_core::id::FunnelId;
use rotameter_core::types::{SavedFunnel, Site};
use rotameter_store_sqlite::SqliteStore;
use serde_json::json;

use crate::exit::CliError;
use crate::seed_rng::SeedRng;

pub(crate) fn seed_sample_funnels(
    store: &SqliteStore,
    site: &Site,
    now_ms: i64,
    seed: u64,
    reset: bool,
) -> Result<u64, CliError> {
    let existing = store.list_saved_funnels_sync(site.site_id)?;
    if reset {
        for funnel in existing {
            store.delete_saved_funnel_sync(site.site_id, funnel.funnel_id)?;
        }
    } else if !existing.is_empty() {
        return Ok(u64::try_from(existing.len()).unwrap_or(0));
    }

    let mut rng = SeedRng::new(seed ^ 0xF099_E101);
    let ts = u64::try_from(now_ms.max(0)).unwrap_or(0);
    let specs = [
        (
            "SaaS Pricing to Purchase",
            "Primary visitor checkout journey from landing page through pricing and purchase.",
            json!({
                "version": 1,
                "order": "ordered",
                "scope": "session",
                "steps": [
                    { "label": "Landing", "event_name": "pageview", "path_eq": "/" },
                    { "label": "Pricing", "event_name": "pageview", "path_eq": "/pricing" },
                    { "label": "Purchase", "event_name": "purchase" }
                ]
            }),
        ),
        (
            "Docs to Signup",
            "Developer documentation onboarding funnel ending in account signup.",
            json!({
                "version": 1,
                "order": "ordered",
                "scope": "visitor",
                "steps": [
                    { "label": "Docs Entry", "event_name": "pageview", "path_prefix": "/docs" },
                    { "label": "Pricing", "event_name": "pageview", "path_prefix": "/pricing" },
                    { "label": "Signup", "event_name": "signup" }
                ]
            }),
        ),
    ];

    for (name, description, spec_json) in specs {
        let mut rand_bytes = [0_u8; 10];
        let raw = rng.next_bytes16();
        rand_bytes.copy_from_slice(&raw[..10]);
        let funnel = SavedFunnel {
            funnel_id: FunnelId::from_uuidv7_parts(ts, rand_bytes),
            site_id: site.site_id,
            name: name.to_string(),
            description: description.to_string(),
            spec_json,
            created_at_ms: now_ms,
            updated_at_ms: now_ms,
        };
        store.upsert_saved_funnel_sync(&funnel)?;
    }

    Ok(2)
}
