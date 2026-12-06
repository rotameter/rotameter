#![forbid(unsafe_code)]
//! Integration tests for `SQLite` WAL initialization, migrations, and `ControlPlaneStore`.

use rotameter_core::id::{KeyId, OrgId, SiteId, SiteRef};
use rotameter_core::privacy::{SaltWindow, compute_api_key_hash};
use rotameter_core::storage::{IngestEvent, WriteBatch};
use rotameter_core::types::{ApiKeyRecord, EventKind, EventProps, KeyScope, SaltRotation, Site};
use rotameter_store_sqlite::{SqliteConfig, SqliteStore};

fn sample_site(org_id: OrgId, site_id: SiteId, slug: &str) -> Site {
    Site {
        site_id,
        org_id,
        slug: slug.to_string(),
        display_name: "Colin Wolff".to_string(),
        timezone: "America/Los_Angeles".to_string(),
        salt_rotation: SaltRotation::Daily,
        respect_gpc: false,
        respect_dnt: false,
        expose_public_policy: false,
        is_self_site: false,
        allowed_origins: vec!["https://colinwolff.dev".to_string()],
        allowed_query_keys: vec!["range".to_string()],
        raw_retention_days: Some(365),
        created_at_ms: 1_700_000_000_000,
        updated_at_ms: 1_700_000_000_000,
    }
}

#[test]
fn opens_wal_db_verifies_pragmas_and_runs_site_crud() {
    let dir = tempfile::tempdir().unwrap();
    let db_path = dir.path().join("nested").join("rotameter.db");

    let store = SqliteStore::open(&db_path, SqliteConfig::default(), 1_700_000_000_000).unwrap();
    let health = store.health_snapshot().unwrap();
    assert_eq!(health.journal_mode, "wal");
    assert_eq!(health.schema_version, 5);
    assert_eq!(health.cache_size, -16_000);
    assert_eq!(health.mmap_size, 67_108_864);
    assert!(health.integrity_ok);

    let org = store.ensure_default_org_sync(1_700_000_000_000).unwrap();
    assert_eq!(org.slug, "default");
    assert_eq!(
        store
            .ensure_default_org_sync(1_700_000_005_000)
            .unwrap()
            .org_id,
        org.org_id
    );

    let site_id = SiteId::from_uuidv7_parts(1_700_000_000_000, [1; 10]);
    let mut site = sample_site(org.org_id, site_id, "colinwolff.dev");
    store.upsert_site_sync(&site).unwrap();

    site.slug = "blog.colinwolff.dev".to_string();
    site.display_name = "Blog".to_string();
    site.respect_dnt = true;
    site.expose_public_policy = true;
    site.updated_at_ms = 1_700_000_010_000;
    assert_eq!(store.upsert_site_sync(&site).unwrap().site_id, site_id);

    let resolved = store
        .resolve_site_sync(org.org_id, &SiteRef::Id(site_id))
        .unwrap()
        .unwrap();
    assert_eq!(resolved.display_name, "Blog");
    assert!(resolved.respect_dnt);
    assert!(resolved.expose_public_policy);
    assert_eq!(
        store
            .resolve_site_sync(
                org.org_id,
                &SiteRef::Slug("blog.colinwolff.dev".to_string())
            )
            .unwrap()
            .unwrap()
            .site_id,
        site_id
    );
    assert_eq!(store.list_sites_sync(org.org_id).unwrap().len(), 1);

    drop(store);
    let reopened = SqliteStore::open(&db_path, SqliteConfig::default(), 1_700_000_030_000).unwrap();
    assert_eq!(reopened.schema_version().unwrap(), 5);
}

#[test]
fn api_keys_and_site_deletion_cascade_cleanly() {
    let store = SqliteStore::open_in_memory(SqliteConfig::default(), 1_700_000_000_000).unwrap();
    let org = store.ensure_default_org_sync(1_700_000_000_000).unwrap();
    let site_id = SiteId::from_uuidv7_parts(1_700_000_000_000, [1; 10]);
    store
        .upsert_site_sync(&sample_site(org.org_id, site_id, "colinwolff.dev"))
        .unwrap();

    let hash = compute_api_key_hash("rm_rd_secret_token");
    let key = ApiKeyRecord {
        key_id: KeyId::from_uuidv7_parts(1_700_000_000_000, [2; 10]),
        org_id: org.org_id,
        key_prefix: "rm_rd_secret".to_string(),
        key_hash: hash,
        scope: KeyScope::Read,
        site_id: Some(site_id),
        label: "cli".to_string(),
        created_at_ms: 1_700_000_000_000,
        last_used_ms: None,
        revoked_at_ms: None,
    };
    store.create_api_key_sync(&key).unwrap();
    assert_eq!(
        store
            .find_active_key_by_hash_sync(&hash)
            .unwrap()
            .unwrap()
            .key_id,
        key.key_id
    );
    assert!(
        store
            .revoke_api_key_sync(key.key_id, 1_700_000_020_000)
            .unwrap()
    );
    assert!(store.find_active_key_by_hash_sync(&hash).unwrap().is_none());
    assert_eq!(store.list_api_keys_sync(org.org_id).unwrap().len(), 1);

    store
        .write_batch_sync(&WriteBatch {
            events: vec![IngestEvent {
                site_id,
                ts_ms: 1_700_000_000_000,
                session_id: [3; 16],
                seq_in_session: 1,
                visitor_id: [4; 16],
                event_kind: EventKind::Pageview,
                path: "/".to_string(),
                props: EventProps::default(),
            }],
            sessions: Vec::new(),
            rollups: Vec::new(),
        })
        .unwrap();
    assert!(store.delete_site_sync(site_id).unwrap());
    assert_eq!(store.list_sites_sync(org.org_id).unwrap().len(), 0);
    assert_eq!(store.list_api_keys_sync(org.org_id).unwrap().len(), 0);
}

#[test]
fn rotating_salts_are_atomic_persistent_and_pruned() {
    let dir = tempfile::tempdir().unwrap();
    let db_path = dir.path().join("salts.db");

    let store = SqliteStore::open(&db_path, SqliteConfig::default(), 1_700_000_000_000).unwrap();
    let w1 = SaltWindow {
        rotation: SaltRotation::Daily,
        window_id: 19_675,
        start_ms: 19_675 * 86_400_000,
    };
    let w2 = SaltWindow {
        rotation: SaltRotation::Daily,
        window_id: 19_676,
        start_ms: 19_676 * 86_400_000,
    };

    let first = store
        .get_or_create_salt_sync(w1, [0xAA; 32], 1_700_000_000_000)
        .unwrap();
    assert_eq!(first, [0xAA; 32]);
    // Second writer proposing a different candidate observes the winning salt.
    let second = store
        .get_or_create_salt_sync(w1, [0xBB; 32], 1_700_000_001_000)
        .unwrap();
    assert_eq!(second, [0xAA; 32]);

    store
        .get_or_create_salt_sync(w2, [0xCC; 32], 1_700_086_400_000)
        .unwrap();
    assert_eq!(
        store
            .prune_salts_before_sync(SaltRotation::Daily, 19_676)
            .unwrap(),
        1
    );

    drop(store);
    let reopened = SqliteStore::open(&db_path, SqliteConfig::default(), 1_700_086_405_000).unwrap();
    let survived = reopened
        .get_or_create_salt_sync(w2, [0xDD; 32], 1_700_086_405_000)
        .unwrap();
    assert_eq!(survived, [0xCC; 32]);
    // Pruned w1 can no longer reuse old salt [0xAA; 32] if queried again.
    let recreated = reopened
        .get_or_create_salt_sync(w1, [0xEE; 32], 1_700_086_405_000)
        .unwrap();
    assert_eq!(recreated, [0xEE; 32]);
}
