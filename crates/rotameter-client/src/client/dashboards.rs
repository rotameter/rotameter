#![forbid(unsafe_code)]
//! Asynchronous saved dashboards client endpoints (`/v1/sites/{site}/dashboards*`).

use crate::client::{RotameterClient, send_json, send_text};
use crate::error::ClientError;
use crate::headers::endpoint_url;
use crate::types::{
    CreateDashboardRequest, DashboardId, DashboardListResponse, SavedDashboard, SiteRef,
    UpdateDashboardRequest,
};

impl RotameterClient {
    /// Lists saved dashboards for `site` (`GET /v1/sites/{site}/dashboards`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or site-lookup failure.
    pub async fn list_dashboards(
        &self,
        site: &SiteRef,
    ) -> Result<Vec<SavedDashboard>, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "dashboards"],
        )?;
        let resp: DashboardListResponse = send_json(self.http.get(url)).await?;
        Ok(resp.dashboards)
    }

    /// Fetches a single saved dashboard (`GET /v1/sites/{site}/dashboards/{dashboard_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub async fn get_dashboard(
        &self,
        site: &SiteRef,
        dashboard_id: DashboardId,
    ) -> Result<SavedDashboard, ClientError> {
        let site_seg = site.to_string();
        let dash_seg = dashboard_id.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "dashboards", &dash_seg],
        )?;
        send_json(self.http.get(url)).await
    }

    /// Creates a new saved dashboard (`POST /v1/sites/{site}/dashboards`, `rm_adm_` required).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or validation failure.
    pub async fn create_dashboard(
        &self,
        site: &SiteRef,
        req: &CreateDashboardRequest,
    ) -> Result<SavedDashboard, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "dashboards"],
        )?;
        send_json(self.http.post(url).json(req)).await
    }

    /// Updates an existing saved dashboard (`PUT /v1/sites/{site}/dashboards/{dashboard_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, not-found, or validation failure.
    pub async fn update_dashboard(
        &self,
        site: &SiteRef,
        dashboard_id: DashboardId,
        req: &UpdateDashboardRequest,
    ) -> Result<SavedDashboard, ClientError> {
        let site_seg = site.to_string();
        let dash_seg = dashboard_id.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "dashboards", &dash_seg],
        )?;
        send_json(self.http.put(url).json(req)).await
    }

    /// Deletes a saved dashboard (`DELETE /v1/sites/{site}/dashboards/{dashboard_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub async fn delete_dashboard(
        &self,
        site: &SiteRef,
        dashboard_id: DashboardId,
    ) -> Result<(), ClientError> {
        let site_seg = site.to_string();
        let dash_seg = dashboard_id.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "dashboards", &dash_seg],
        )?;
        let _ = send_text(self.http.delete(url)).await?;
        Ok(())
    }
}
