#![forbid(unsafe_code)]
//! Product analytics models and pure evaluators (funnels, user flows, and attribution).

pub mod attribution;
pub mod attribution_eval;
pub mod flows;
pub mod flows_eval;
pub mod funnel;
pub mod funnel_eval;

pub use attribution::{
    AttributionModel, AttributionResult, AttributionRow, AttributionSpec, ConversionEventRow,
    MAX_ATTRIBUTION_LIMIT, SessionTouchRow,
};
pub use attribution_eval::evaluate_attribution;
pub use flows::{
    FlowDirection, FlowEventRow, FlowLink, FlowNode, FlowResult, FlowSpec, MAX_FLOW_STEPS,
    MAX_TOP_NODES_PER_STEP, MIN_FLOW_STEPS,
};
pub use flows_eval::evaluate_flows;
pub use funnel::{
    FunnelEventRow, FunnelOrder, FunnelResult, FunnelScope, FunnelSpec, FunnelStep,
    FunnelStepResult, MAX_FUNNEL_STEPS, MIN_FUNNEL_STEPS,
};
pub use funnel_eval::evaluate_funnel;
