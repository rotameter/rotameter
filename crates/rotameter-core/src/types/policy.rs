#![forbid(unsafe_code)]
//! Non-sensitive public site privacy and feature policy manifest types (`ADR-0010`).

use serde::{Deserialize, Serialize};

use crate::id::SiteId;
use crate::types::{SaltRotation, Site};

/// Optional privacy-safe feature flags exposed in [`SitePolicy`].
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SitePolicyFeatures {
    /// Whether opt-in click/scroll heatmaps are enabled for this site (`false` in `0.4.0`).
    pub heatmaps: bool,
    /// Whether opt-in wireframe session replay is enabled for this site (`false` in `0.4.0`).
    pub replay: bool,
}

/// Cacheable read-only site privacy and feature manifest (`GET /v1/sites/{site}/policy`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[allow(clippy::struct_excessive_bools)]
pub struct SitePolicy {
    /// Immutable site UID.
    pub site_id: SiteId,
    /// Org-unique site slug.
    pub slug: String,
    /// Whether visitor tracking is strictly cookieless (always `true`).
    pub cookieless: bool,
    /// Whether raw visitor IP addresses are ever persisted (always `false`).
    pub stores_raw_ip: bool,
    /// Whether `Sec-GPC: 1` requests are dropped at ingest.
    pub respect_gpc: bool,
    /// Whether `DNT: 1` requests are dropped at ingest.
    pub respect_dnt: bool,
    /// Visitor salt rotation cadence.
    pub salt_rotation: SaltRotation,
    /// Optional raw event/session retention window in days (`None` = retain indefinitely).
    pub raw_retention_days: Option<u32>,
    /// Optional tracking feature flags.
    pub features: SitePolicyFeatures,
}

impl SitePolicy {
    /// Derives a non-sensitive [`SitePolicy`] manifest from a [`Site`] record.
    pub fn from_site(site: &Site) -> Self {
        Self {
            site_id: site.site_id,
            slug: site.slug.clone(),
            cookieless: true,
            stores_raw_ip: false,
            respect_gpc: site.respect_gpc,
            respect_dnt: site.respect_dnt,
            salt_rotation: site.salt_rotation,
            raw_retention_days: site.raw_retention_days,
            features: SitePolicyFeatures::default(),
        }
    }
}
