#![forbid(unsafe_code)]
//! Typed `/v1/*` request and response DTOs plus re-exported domain types.

pub mod admin;
pub mod analytics;
pub mod dashboards;
pub mod events;
pub mod query;
pub mod realtime;
pub mod saved_funnels;

pub use admin::{
    CreateKeyRequest, CreatedKeyResponse, DeleteSiteResponse, HealthResponse, KeyMetadataResponse,
    RevokeKeyResponse, SiteResponse, UpsertSiteRequest,
};
pub use analytics::{
    AttributionRequest, AttributionResponse, FlowRequest, FlowResponse, FunnelRequest,
    FunnelResponse,
};
pub use dashboards::{CreateDashboardRequest, DashboardListResponse, UpdateDashboardRequest};
pub use events::{
    BatchEventItem, BatchEventsRequest, BatchEventsResponse, EventAcceptedResponse, EventPayload,
    MAX_BATCH_EVENTS,
};
pub use query::{QueryRequest, QueryResponse, QueryWindow, TimeseriesRow, WireTimeRange};
pub use realtime::{RealtimePulsePoint, RealtimeResponse};
pub use rotameter_core::analytics::{
    AttributionModel, AttributionRow, FlowDirection, FlowLink, FlowNode, FunnelOrder, FunnelScope,
    FunnelStep, FunnelStepResult,
};
pub use rotameter_core::id::{DashboardId, FunnelId, KeyId, OrgId, SiteId, SiteRef};
pub use rotameter_core::query::{
    Dimension, FilterExpr, FilterOp, FilterValue, Granularity, Metric, QueryFilter, QueryFormat,
    QuerySort, RangePreset, SortDir,
};
pub use rotameter_core::storage::{BreakdownRow, KpiSummary, QueryMeta, RealtimePage};
pub use rotameter_core::types::{KeyScope, SaltRotation, SavedDashboard, SavedFunnel};
pub use saved_funnels::{
    CreateSavedFunnelRequest, SavedFunnelListResponse, UpdateSavedFunnelRequest,
};
