#![forbid(unsafe_code)]
//! Saved dashboard domain model and validation for `@rotameter/plugin-builder`.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::CoreError;
use crate::id::{DashboardId, SiteId};

/// Maximum character count allowed for a saved dashboard name.
pub const MAX_DASHBOARD_NAME_CHARS: usize = 120;
/// Maximum character count allowed for a saved dashboard description.
pub const MAX_DASHBOARD_DESCRIPTION_CHARS: usize = 500;
/// Maximum UTF-8 byte length allowed for serialized dashboard layout/spec JSON.
pub const MAX_DASHBOARD_SPEC_BYTES: usize = 65_536;

/// Saved site-scoped dashboard layout and widget configuration (`SPEC-API.md`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SavedDashboard {
    /// Immutable saved dashboard UID (`dash_...`).
    pub dashboard_id: DashboardId,
    /// Owning site UID (`site_...`).
    pub site_id: SiteId,
    /// Human-readable dashboard title.
    pub name: String,
    /// Optional concise summary shown in the dashboard switcher.
    pub description: String,
    /// Declarative dashboard panel/query specification JSON object.
    pub spec_json: Value,
    /// Creation timestamp in Unix milliseconds.
    pub created_at_ms: i64,
    /// Last update timestamp in Unix milliseconds.
    pub updated_at_ms: i64,
}

impl SavedDashboard {
    /// Validates dashboard metadata and JSON spec size/structure invariants.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] if name, description, or `spec_json`
    /// violates length or structural bounds.
    pub fn validate(&self) -> Result<(), CoreError> {
        let trimmed_name = self.name.trim();
        if trimmed_name.is_empty() {
            return Err(CoreError::InvalidQuery(
                "dashboard name must not be empty".to_string(),
            ));
        }
        if trimmed_name.chars().count() > MAX_DASHBOARD_NAME_CHARS {
            return Err(CoreError::InvalidQuery(format!(
                "dashboard name exceeds {MAX_DASHBOARD_NAME_CHARS} characters"
            )));
        }
        if self.description.chars().count() > MAX_DASHBOARD_DESCRIPTION_CHARS {
            return Err(CoreError::InvalidQuery(format!(
                "dashboard description exceeds {MAX_DASHBOARD_DESCRIPTION_CHARS} characters"
            )));
        }
        if !self.spec_json.is_object() {
            return Err(CoreError::InvalidQuery(
                "dashboard spec_json must be a JSON object".to_string(),
            ));
        }
        let encoded = serde_json::to_vec(&self.spec_json).map_err(|err| {
            CoreError::InvalidQuery(format!("invalid dashboard spec_json: {err}"))
        })?;
        if encoded.len() > MAX_DASHBOARD_SPEC_BYTES {
            return Err(CoreError::InvalidQuery(format!(
                "dashboard spec_json exceeds {MAX_DASHBOARD_SPEC_BYTES} bytes"
            )));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn sample_dashboard() -> SavedDashboard {
        SavedDashboard {
            dashboard_id: DashboardId::from_uuidv7_parts(1_760_000_000_000, [1; 10]),
            site_id: SiteId::from_uuidv7_parts(1_760_000_000_000, [2; 10]),
            name: "Checkout Overview".to_string(),
            description: "Conversion funnel and revenue breakdown".to_string(),
            spec_json: json!({ "panels": [{ "type": "funnel", "title": "Signup" }] }),
            created_at_ms: 1_760_000_000_000,
            updated_at_ms: 1_760_000_000_000,
        }
    }

    #[test]
    fn validates_well_formed_dashboard() {
        assert!(sample_dashboard().validate().is_ok());
    }

    #[test]
    fn rejects_empty_or_oversized_fields_and_non_object_spec() {
        let mut d = sample_dashboard();
        d.name = "   ".to_string();
        assert!(matches!(d.validate(), Err(CoreError::InvalidQuery(_))));

        d.name = "x".repeat(MAX_DASHBOARD_NAME_CHARS + 1);
        assert!(matches!(d.validate(), Err(CoreError::InvalidQuery(_))));

        d = sample_dashboard();
        d.description = "d".repeat(MAX_DASHBOARD_DESCRIPTION_CHARS + 1);
        assert!(matches!(d.validate(), Err(CoreError::InvalidQuery(_))));

        d = sample_dashboard();
        d.spec_json = json!([1, 2, 3]);
        assert!(matches!(d.validate(), Err(CoreError::InvalidQuery(_))));

        d = sample_dashboard();
        d.spec_json = json!({ "blob": "a".repeat(MAX_DASHBOARD_SPEC_BYTES) });
        assert!(matches!(d.validate(), Err(CoreError::InvalidQuery(_))));
    }
}
