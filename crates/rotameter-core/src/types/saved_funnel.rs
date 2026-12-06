#![forbid(unsafe_code)]
//! Saved conversion funnel domain model and validation for `@rotameter/plugin-funnels`.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::CoreError;
use crate::id::{FunnelId, SiteId};

/// Maximum character count allowed for a saved funnel name.
pub const MAX_FUNNEL_NAME_CHARS: usize = 120;
/// Maximum character count allowed for a saved funnel description.
pub const MAX_FUNNEL_DESCRIPTION_CHARS: usize = 500;
/// Maximum UTF-8 byte length allowed for serialized funnel specification JSON.
pub const MAX_FUNNEL_SPEC_BYTES: usize = 65_536;

/// Saved site-scoped conversion funnel configuration (`SPEC-API.md`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SavedFunnel {
    /// Immutable saved funnel UID (`fun_...`).
    pub funnel_id: FunnelId,
    /// Owning site UID (`site_...`).
    pub site_id: SiteId,
    /// Human-readable funnel title.
    pub name: String,
    /// Optional concise summary shown in funnel selectors and cards.
    pub description: String,
    /// Declarative funnel steps, ordering, scope, and filter specification JSON object.
    pub spec_json: Value,
    /// Creation timestamp in Unix milliseconds.
    pub created_at_ms: i64,
    /// Last update timestamp in Unix milliseconds.
    pub updated_at_ms: i64,
}

impl SavedFunnel {
    /// Validates funnel metadata and JSON spec size/structure invariants.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] if name, description, or `spec_json`
    /// violates length or structural bounds.
    pub fn validate(&self) -> Result<(), CoreError> {
        let trimmed_name = self.name.trim();
        if trimmed_name.is_empty() {
            return Err(CoreError::InvalidQuery(
                "funnel name must not be empty".to_string(),
            ));
        }
        if trimmed_name.chars().count() > MAX_FUNNEL_NAME_CHARS {
            return Err(CoreError::InvalidQuery(format!(
                "funnel name exceeds {MAX_FUNNEL_NAME_CHARS} characters"
            )));
        }
        if self.description.chars().count() > MAX_FUNNEL_DESCRIPTION_CHARS {
            return Err(CoreError::InvalidQuery(format!(
                "funnel description exceeds {MAX_FUNNEL_DESCRIPTION_CHARS} characters"
            )));
        }
        if !self.spec_json.is_object() {
            return Err(CoreError::InvalidQuery(
                "funnel spec_json must be a JSON object".to_string(),
            ));
        }
        let encoded = serde_json::to_vec(&self.spec_json)
            .map_err(|err| CoreError::InvalidQuery(format!("invalid funnel spec_json: {err}")))?;
        if encoded.len() > MAX_FUNNEL_SPEC_BYTES {
            return Err(CoreError::InvalidQuery(format!(
                "funnel spec_json exceeds {MAX_FUNNEL_SPEC_BYTES} bytes"
            )));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn sample_funnel() -> SavedFunnel {
        SavedFunnel {
            funnel_id: FunnelId::from_uuidv7_parts(1_760_000_000_000, [1; 10]),
            site_id: SiteId::from_uuidv7_parts(1_760_000_000_000, [2; 10]),
            name: "SaaS Signup".to_string(),
            description: "Landing page to signup completion".to_string(),
            spec_json: json!({
                "order": "ordered",
                "scope": "session",
                "steps": [
                    { "label": "Landing", "path_eq": "/" },
                    { "label": "Signup", "event_name": "signup" }
                ]
            }),
            created_at_ms: 1_760_000_000_000,
            updated_at_ms: 1_760_000_000_000,
        }
    }

    #[test]
    fn validates_well_formed_funnel() {
        assert!(sample_funnel().validate().is_ok());
    }

    #[test]
    fn rejects_empty_or_oversized_fields_and_non_object_spec() {
        let mut f = sample_funnel();
        f.name = "   ".to_string();
        assert!(matches!(f.validate(), Err(CoreError::InvalidQuery(_))));

        f.name = "x".repeat(MAX_FUNNEL_NAME_CHARS + 1);
        assert!(matches!(f.validate(), Err(CoreError::InvalidQuery(_))));

        f = sample_funnel();
        f.description = "d".repeat(MAX_FUNNEL_DESCRIPTION_CHARS + 1);
        assert!(matches!(f.validate(), Err(CoreError::InvalidQuery(_))));

        f = sample_funnel();
        f.spec_json = json!([1, 2, 3]);
        assert!(matches!(f.validate(), Err(CoreError::InvalidQuery(_))));

        f = sample_funnel();
        f.spec_json = json!({ "blob": "a".repeat(MAX_FUNNEL_SPEC_BYTES) });
        assert!(matches!(f.validate(), Err(CoreError::InvalidQuery(_))));
    }
}
