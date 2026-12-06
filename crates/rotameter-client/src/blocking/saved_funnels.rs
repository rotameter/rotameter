#![forbid(unsafe_code)]
//! Blocking saved conversion funnels client endpoints (`/v1/sites/{site}/saved-funnels*`).

use crate::blocking::{BlockingRotameterClient, send_json, send_text};
use crate::error::ClientError;
use crate::headers::endpoint_url;
use crate::types::{
    CreateSavedFunnelRequest, FunnelId, SavedFunnel, SavedFunnelListResponse, SiteRef,
    UpdateSavedFunnelRequest,
};

impl BlockingRotameterClient {
    /// Lists saved conversion funnels for `site` (`GET /v1/sites/{site}/saved-funnels`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or site-lookup failure.
    pub fn list_saved_funnels(&self, site: &SiteRef) -> Result<Vec<SavedFunnel>, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "saved-funnels"],
        )?;
        let resp: SavedFunnelListResponse = send_json(self.http.get(url))?;
        Ok(resp.funnels)
    }

    /// Fetches a single saved conversion funnel (`GET /v1/sites/{site}/saved-funnels/{funnel_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub fn get_saved_funnel(
        &self,
        site: &SiteRef,
        funnel_id: FunnelId,
    ) -> Result<SavedFunnel, ClientError> {
        let site_seg = site.to_string();
        let funnel_seg = funnel_id.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "saved-funnels", &funnel_seg],
        )?;
        send_json(self.http.get(url))
    }

    /// Creates a new saved conversion funnel (`POST /v1/sites/{site}/saved-funnels`, `rm_adm_` required).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or validation failure.
    pub fn create_saved_funnel(
        &self,
        site: &SiteRef,
        req: &CreateSavedFunnelRequest,
    ) -> Result<SavedFunnel, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "saved-funnels"],
        )?;
        send_json(self.http.post(url).json(req))
    }

    /// Updates an existing saved conversion funnel (`PUT /v1/sites/{site}/saved-funnels/{funnel_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, not-found, or validation failure.
    pub fn update_saved_funnel(
        &self,
        site: &SiteRef,
        funnel_id: FunnelId,
        req: &UpdateSavedFunnelRequest,
    ) -> Result<SavedFunnel, ClientError> {
        let site_seg = site.to_string();
        let funnel_seg = funnel_id.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "saved-funnels", &funnel_seg],
        )?;
        send_json(self.http.put(url).json(req))
    }

    /// Deletes a saved conversion funnel (`DELETE /v1/sites/{site}/saved-funnels/{funnel_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub fn delete_saved_funnel(
        &self,
        site: &SiteRef,
        funnel_id: FunnelId,
    ) -> Result<(), ClientError> {
        let site_seg = site.to_string();
        let funnel_seg = funnel_id.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "saved-funnels", &funnel_seg],
        )?;
        let _ = send_text(self.http.delete(url))?;
        Ok(())
    }
}
