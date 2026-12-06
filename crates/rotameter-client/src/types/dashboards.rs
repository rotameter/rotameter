#![forbid(unsafe_code)]
//! Saved dashboard DTOs for `/v1/sites/{site}/dashboards*`.

use rotameter_core::types::SavedDashboard;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Request body for `POST /v1/sites/{site}/dashboards`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateDashboardRequest {
    /// Human-readable dashboard title (`1..=120` chars).
    pub name: String,
    /// Optional concise summary shown in the dashboard switcher (`<= 500` chars).
    #[serde(default)]
    pub description: String,
    /// Declarative dashboard panel/query specification JSON object (`<= 64 KB`).
    pub spec_json: Value,
}

/// Request body for `PUT /v1/sites/{site}/dashboards/{dashboard_id}`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UpdateDashboardRequest {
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

/// Response envelope returned by `GET /v1/sites/{site}/dashboards`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardListResponse {
    /// Saved dashboards owned by the requested site.
    pub dashboards: Vec<SavedDashboard>,
}
