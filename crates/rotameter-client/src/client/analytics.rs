#![forbid(unsafe_code)]
//! Asynchronous product-analytics client endpoints (`funnels`, `flows`, `attribution`).

use crate::client::{RotameterClient, send_json};
use crate::error::ClientError;
use crate::headers::endpoint_url;
use crate::types::{
    AttributionRequest, AttributionResponse, FlowRequest, FlowResponse, FunnelRequest,
    FunnelResponse, SiteRef,
};

impl RotameterClient {
    /// Evaluates a multi-step conversion funnel (`POST /v1/sites/{site}/funnels`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or validation failure.
    pub async fn query_funnel(
        &self,
        site: &SiteRef,
        req: &FunnelRequest,
    ) -> Result<FunnelResponse, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "funnels"],
        )?;
        send_json(self.http.post(url).json(req)).await
    }

    /// Evaluates page-transition user flows (`POST /v1/sites/{site}/flows`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or validation failure.
    pub async fn query_flows(
        &self,
        site: &SiteRef,
        req: &FlowRequest,
    ) -> Result<FlowResponse, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(&self.config.base_url, &["v1", "sites", &site_seg, "flows"])?;
        send_json(self.http.post(url).json(req)).await
    }

    /// Evaluates goal/revenue and first/last-touch attribution (`POST /v1/sites/{site}/attribution`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or validation failure.
    pub async fn query_attribution(
        &self,
        site: &SiteRef,
        req: &AttributionRequest,
    ) -> Result<AttributionResponse, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "attribution"],
        )?;
        send_json(self.http.post(url).json(req)).await
    }
}
