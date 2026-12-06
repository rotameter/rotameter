#![forbid(unsafe_code)]
//! Axum `/v1/*` route registration for ingest, query, admin, collection, and health.

pub(crate) mod admin_backup;
pub(crate) mod admin_keys;
pub(crate) mod admin_sites;
pub(crate) mod admin_wire;
pub(crate) mod analytics;
pub(crate) mod analytics_wire;
pub(crate) mod auth;
pub(crate) mod auth_oidc;
pub(crate) mod batch_wire;
pub(crate) mod capabilities;
pub(crate) mod collect;
pub(crate) mod dashboards;
pub(crate) mod events;
pub(crate) mod events_batch;
pub(crate) mod headers;
pub(crate) mod health;
pub(crate) mod mcp;
pub(crate) mod mcp_admin;
pub(crate) mod mcp_parse;
pub(crate) mod mcp_schema;
pub(crate) mod mcp_tools;
pub(crate) mod policy;
pub(crate) mod query;
pub(crate) mod query_wire;
pub(crate) mod saved_funnels;
pub(crate) mod stream;

use axum::Router;
use axum::routing::{delete, get, post};

use crate::auth_config::UiMode;
use crate::state::AppState;
use crate::ui_assets::serve_ui_fallback;

/// Builds the `/v1/*` HTTP [`Router`] filtered by `state.role`.
pub fn build_router(state: AppState) -> Router {
    let mut router = Router::new()
        .route("/v1/health", get(health::get_health))
        .route("/v1/capabilities", get(capabilities::get_capabilities))
        .route("/v1/sites/{site}/policy", get(policy::get_site_policy));
    if state.role.allows_ingest() {
        router = router
            .route("/v1/collect.js", get(collect::get_collect_js))
            .route("/v1/pixel.gif", get(collect::get_pixel_gif))
            .route("/v1/events", post(events::post_event))
            .route("/v1/events/batch", post(events_batch::post_events_batch));
    }
    if state.role.allows_query() {
        if state.mcp_http_enabled {
            router = router.route(
                "/mcp",
                post(mcp::post_mcp)
                    .get(mcp::get_mcp)
                    .delete(mcp::delete_mcp),
            );
        }
        router = router
            .route("/v1/auth/login", post(auth::post_login))
            .route("/v1/auth/logout", post(auth::post_logout))
            .route("/v1/auth/me", get(auth::get_me))
            .route("/v1/auth/oidc/start", get(auth_oidc::get_oidc_start))
            .route("/v1/auth/oidc/callback", get(auth_oidc::get_oidc_callback))
            .route("/v1/query", post(query::post_query))
            .route("/v1/sites/{site}/realtime", get(query::get_realtime))
            .route("/v1/sites/{site}/stream", get(stream::get_site_stream))
            .route(
                "/v1/sites/{site}/dashboards",
                get(dashboards::list_dashboards).post(dashboards::create_dashboard),
            )
            .route(
                "/v1/sites/{site}/dashboards/{dashboard_id}",
                get(dashboards::get_dashboard)
                    .put(dashboards::put_dashboard)
                    .delete(dashboards::delete_dashboard),
            )
            .route(
                "/v1/sites/{site}/saved-funnels",
                get(saved_funnels::list_saved_funnels).post(saved_funnels::create_saved_funnel),
            )
            .route(
                "/v1/sites/{site}/saved-funnels/{funnel_id}",
                get(saved_funnels::get_saved_funnel)
                    .put(saved_funnels::put_saved_funnel)
                    .delete(saved_funnels::delete_saved_funnel),
            )
            .route("/v1/sites/{site}/funnels", post(analytics::post_funnels))
            .route("/v1/sites/{site}/flows", post(analytics::post_flows))
            .route(
                "/v1/sites/{site}/attribution",
                post(analytics::post_attribution),
            )
            .route(
                "/v1/admin/sites",
                post(admin_sites::create_site).get(admin_sites::list_sites),
            )
            .route(
                "/v1/admin/sites/{site}",
                get(admin_sites::get_site)
                    .put(admin_sites::put_site)
                    .delete(admin_sites::delete_site),
            )
            .route(
                "/v1/admin/keys",
                post(admin_keys::create_key).get(admin_keys::list_keys),
            )
            .route("/v1/admin/keys/{key_id}", delete(admin_keys::revoke_key))
            .route("/v1/admin/backup", post(admin_backup::post_backup));
    }
    if state.ui.mode == UiMode::On {
        router = router.fallback(serve_ui_fallback);
    }
    router.with_state(state)
}
