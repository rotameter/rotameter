#![forbid(unsafe_code)]
//! Asynchronous saved conversion funnels client endpoints (`/v1/sites/{site}/saved-funnels*`).

use crate::client::{RotameterClient, send_json, send_text};
use crate::error::ClientError;
use crate::headers::endpoint_url;
use crate::types::{
    CreateSavedFunnelRequest, FunnelId, SavedFunnel, SavedFunnelListResponse, SiteRef,
    UpdateSavedFunnelRequest,
};

impl RotameterClient {
    /// Lists saved conversion funnels for `site` (`GET /v1/sites/{site}/saved-funnels`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or site-lookup failure.
    pub async fn list_saved_funnels(
        &self,
        site: &SiteRef,
    ) -> Result<Vec<SavedFunnel>, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "saved-funnels"],
        )?;
        let resp: SavedFunnelListResponse = send_json(self.http.get(url)).await?;
        Ok(resp.funnels)
    }

    /// Fetches a single saved conversion funnel (`GET /v1/sites/{site}/saved-funnels/{funnel_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub async fn get_saved_funnel(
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
        send_json(self.http.get(url)).await
    }

    /// Creates a new saved conversion funnel (`POST /v1/sites/{site}/saved-funnels`, `rm_adm_` required).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or validation failure.
    pub async fn create_saved_funnel(
        &self,
        site: &SiteRef,
        req: &CreateSavedFunnelRequest,
    ) -> Result<SavedFunnel, ClientError> {
        let site_seg = site.to_string();
        let url = endpoint_url(
            &self.config.base_url,
            &["v1", "sites", &site_seg, "saved-funnels"],
        )?;
        send_json(self.http.post(url).json(req)).await
    }

    /// Updates an existing saved conversion funnel (`PUT /v1/sites/{site}/saved-funnels/{funnel_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, not-found, or validation failure.
    pub async fn update_saved_funnel(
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
        send_json(self.http.put(url).json(req)).await
    }

    /// Deletes a saved conversion funnel (`DELETE /v1/sites/{site}/saved-funnels/{funnel_id}`).
    ///
    /// # Errors
    ///
    /// Returns [`ClientError`] on network, auth, or not-found failure.
    pub async fn delete_saved_funnel(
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
        let _ = send_text(self.http.delete(url)).await?;
        Ok(())
    }
}
