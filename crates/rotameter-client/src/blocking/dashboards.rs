#![forbid(unsafe_code)]
//! Blocking saved dashboards client endpoints (`/v1/sites/{site}/dashboards*`).

use crate::blocking::{BlockingRotameterClient, send_json, send_text};
use crate::error::ClientError;
use crate::headers::endpoint_url;
use crate::types::{
    CreateDashboardRequest, DashboardId, DashboardListResponse, SavedDashboard, SiteRef,
    UpdateDashboardRequest,
};

impl BlockingRotameterClient {
    /// Lists saved dashboards for `site` (`GET /v1/sites/{site}/dashboards`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or site-lookup failure.
    pub fn list_dashboards(&self, site: &SiteRef) -> Result<Vec<SavedDashboard>, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "dashboards"],
        )?;
        let resp: DashboardListResponse = send_json(self.http.get(url))?;
        Ok(resp.dashboards)
    }

    /// Fetches a single saved dashboard (`GET /v1/sites/{site}/dashboards/{dashboard_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub fn get_dashboard(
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
        send_json(self.http.get(url))
    }

    /// Creates a new saved dashboard (`POST /v1/sites/{site}/dashboards`, `rm_adm_` required).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or validation failure.
    pub fn create_dashboard(
        &self,
        site: &SiteRef,
        req: &CreateDashboardRequest,
    ) -> Result<SavedDashboard, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "dashboards"],
        )?;
        send_json(self.http.post(url).json(req))
    }

    /// Updates an existing saved dashboard (`PUT /v1/sites/{site}/dashboards/{dashboard_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, not-found, or validation failure.
    pub fn update_dashboard(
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
        send_json(self.http.put(url).json(req))
    }

    /// Deletes a saved dashboard (`DELETE /v1/sites/{site}/dashboards/{dashboard_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub fn delete_dashboard(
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
        let _ = send_text(self.http.delete(url))?;
        Ok(())
    }
}
