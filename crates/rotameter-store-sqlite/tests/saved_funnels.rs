#![forbid(unsafe_code)]
//! Integration tests for saved funnel CRUD and `ON DELETE CASCADE` in `SqliteStore`.

use rotameter_core::id::{FunnelId, SiteId};
use rotameter_core::types::{SaltRotation, SavedFunnel, Site};
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};
use serde_json::json;

fn sample_site(org_id: rotameter_core::id::OrgId, site_id: SiteId, slug: &str) -> Site {
    Site {
        site_id,
        org_id,
        slug: slug.to_string(),
        display_name: slug.to_string(),
        timezone: "UTC".to_string(),
        salt_rotation: SaltRotation::Daily,
        respect_gpc: false,
        respect_dnt: false,
        expose_public_policy: false,
        is_self_site: false,
        allowed_origins: vec![],
        allowed_query_keys: vec![],
        raw_retention_days: None,
        created_at_ms: 1_700_000_000_000,
        updated_at_ms: 1_700_000_000_000,
    }
}

#[test]
fn saved_funnels_crud_and_site_delete_cascade() {
    let store = SqliteStore::open_in_memory(SqliteConfig::default(), 1_700_000_000_000).unwrap();
    assert_eq!(store.schema_version().unwrap(), 7);
    let org = store.ensure_default_org_sync(1_700_000_000_000).unwrap();
    let site_id = SiteId::from_uuidv7_parts(1_700_000_000_000, [1; 10]);
    store
        .upsert_site_sync(&sample_site(org.org_id, site_id, "funnels.dev"))
        .unwrap();

    let funnel_id = FunnelId::from_uuidv7_parts(1_700_000_000_000, [3; 10]);
    let mut funnel = SavedFunnel {
        funnel_id,
        site_id,
        name: "SaaS Signup".to_string(),
        description: "Landing to signup conversion".to_string(),
        spec_json: json!({
            "order": "ordered",
            "scope": "session",
            "steps": [
                { "label": "Landing", "path_eq": "/" },
                { "label": "Signup", "event_name": "signup" }
            ]
        }),
        created_at_ms: 1_700_000_000_000,
        updated_at_ms: 1_700_000_000_000,
    };

    let created = store.upsert_saved_funnel_sync(&funnel).unwrap();
    assert_eq!(created, funnel);

    let list = store.list_saved_funnels_sync(site_id).unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].funnel_id, funnel_id);

    funnel.name = "SaaS Signup v2".to_string();
    funnel.updated_at_ms = 1_700_000_010_000;
    let updated = store.upsert_saved_funnel_sync(&funnel).unwrap();
    assert_eq!(updated.name, "SaaS Signup v2");
    assert_eq!(updated.created_at_ms, 1_700_000_000_000);

    let fetched = store.get_saved_funnel_sync(site_id, funnel_id).unwrap();
    assert_eq!(
        fetched.as_ref().map(|f| f.name.as_str()),
        Some("SaaS Signup v2")
    );

    assert!(store.delete_site_sync(site_id).unwrap());
    assert_eq!(store.list_saved_funnels_sync(site_id).unwrap().len(), 0);
}
