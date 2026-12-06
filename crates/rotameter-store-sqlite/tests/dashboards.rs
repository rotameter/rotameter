#![forbid(unsafe_code)]
//! Integration tests for saved dashboard CRUD and `ON DELETE CASCADE` in `SqliteStore`.

use rotameter_core::id::{DashboardId, SiteId};
use rotameter_core::types::{SaltRotation, SavedDashboard, Site};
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
fn saved_dashboards_crud_and_site_delete_cascade() {
    let store = SqliteStore::open_in_memory(SqliteConfig::default(), 1_700_000_000_000).unwrap();
    assert_eq!(store.schema_version().unwrap(), 7);
    let org = store.ensure_default_org_sync(1_700_000_000_000).unwrap();
    let site_id = SiteId::from_uuidv7_parts(1_700_000_000_000, [1; 10]);
    store
        .upsert_site_sync(&sample_site(org.org_id, site_id, "dash.dev"))
        .unwrap();

    let dash_id = DashboardId::from_uuidv7_parts(1_700_000_000_000, [2; 10]);
    let mut dash = SavedDashboard {
        dashboard_id: dash_id,
        site_id,
        name: "Product KPIs".to_string(),
        description: "Core funnel and geo summary".to_string(),
        spec_json: json!({ "panels": [{ "type": "timeseries", "metric": "visits" }] }),
        created_at_ms: 1_700_000_000_000,
        updated_at_ms: 1_700_000_000_000,
    };

    let created = store.upsert_dashboard_sync(&dash).unwrap();
    assert_eq!(created, dash);

    let list = store.list_dashboards_sync(site_id).unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].dashboard_id, dash_id);

    dash.name = "Product KPIs v2".to_string();
    dash.updated_at_ms = 1_700_000_010_000;
    let updated = store.upsert_dashboard_sync(&dash).unwrap();
    assert_eq!(updated.name, "Product KPIs v2");
    assert_eq!(updated.created_at_ms, 1_700_000_000_000);

    let fetched = store.get_dashboard_sync(site_id, dash_id).unwrap();
    assert_eq!(
        fetched.as_ref().map(|d| d.name.as_str()),
        Some("Product KPIs v2")
    );

    assert!(store.delete_site_sync(site_id).unwrap());
    assert_eq!(store.list_dashboards_sync(site_id).unwrap().len(), 0);
}
