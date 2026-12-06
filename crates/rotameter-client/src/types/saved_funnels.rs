#![forbid(unsafe_code)]
//! Saved conversion funnel DTOs for `/v1/sites/{site}/saved-funnels*`.

use rotameter_core::types::SavedFunnel;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Request body for `POST /v1/sites/{site}/saved-funnels`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateSavedFunnelRequest {
    /// Human-readable funnel title (`1..=120` chars).
    pub name: String,
    /// Optional concise summary shown in funnel selectors (`<= 500` chars).
    #[serde(default)]
    pub description: String,
    /// Declarative funnel steps, ordering, scope, and filter specification JSON object (`<= 64 KB`).
    pub spec_json: Value,
}

/// Request body for `PUT /v1/sites/{site}/saved-funnels/{funnel_id}`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UpdateSavedFunnelRequest {
    /// Optional replacement title.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Optional replacement description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Optional replacement JSON object specification.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spec_json: Option<Value>,
}

/// Response envelope returned by `GET /v1/sites/{site}/saved-funnels`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedFunnelListResponse {
    /// Saved conversion funnels owned by the requested site.
    pub funnels: Vec<SavedFunnel>,
}
