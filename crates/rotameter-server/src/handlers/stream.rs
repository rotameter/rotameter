#![forbid(unsafe_code)]
//! Live Server-Sent Events stream (`GET /v1/sites/{site}/stream`).

use std::convert::Infallible;
use std::pin::Pin;
use std::task::{Context, Poll};
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::response::sse::{Event, KeepAlive, Sse};
use futures_core::Stream;
use rotameter_core::id::SiteRef;
use serde::Deserialize;
use serde_json::json;
use tokio::sync::{broadcast::error::RecvError, mpsc};

use crate::auth::require_read_site;
use crate::error::ApiError;
use crate::state::AppState;
use crate::stream_hub::{MAX_BACKFILL_PER_SITE, SseLiveEnvelope};

#[derive(Debug, Default, Deserialize)]
pub(crate) struct StreamQuery {
    #[serde(default)]
    backfill: Option<usize>,
}

pub(crate) struct SseEventStream {
    rx: mpsc::Receiver<Result<Event, Infallible>>,
}

impl Stream for SseEventStream {
    type Item = Result<Event, Infallible>;

    fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        self.rx.poll_recv(cx)
    }
}

fn json_event(name: &str, payload: &impl serde::Serialize) -> Event {
    let data = serde_json::to_string(payload).unwrap_or_else(|_| "{}".to_string());
    Event::default().event(name).data(data)
}

pub(crate) async fn get_site_stream(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(raw_site): Path<String>,
    Query(query): Query<StreamQuery>,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, ApiError> {
    let site_ref = SiteRef::parse(&raw_site).map_err(ApiError::from)?;
    let (_, site) = require_read_site(&state, &headers, &site_ref, false).await?;
    let backfill_limit = query.backfill.unwrap_or(25).min(MAX_BACKFILL_PER_SITE);
    let (backfill, mut rx) = state.stream_hub.subscribe(site.site_id, backfill_limit);

    let (tx, mpsc_rx) = mpsc::channel::<Result<Event, Infallible>>(128);
    let site_id = site.site_id;
    tokio::spawn(async move {
        let ready = json_event("ready", &json!({ "site_id": site_id.to_string() }));
        if tx.send(Ok(ready)).await.is_err() {
            return;
        }
        for item in &backfill {
            let env = SseLiveEnvelope {
                backfill: true,
                event: item,
            };
            if tx.send(Ok(json_event("event", &env))).await.is_err() {
                return;
            }
        }
        loop {
            match rx.recv().await {
                Ok((ev_site_id, item)) => {
                    if ev_site_id != site_id {
                        continue;
                    }
                    let env = SseLiveEnvelope {
                        backfill: false,
                        event: &item,
                    };
                    if tx.send(Ok(json_event("event", &env))).await.is_err() {
                        break;
                    }
                }
                Err(RecvError::Lagged(dropped)) => {
                    let ev = json_event("lagged", &json!({ "dropped": dropped }));
                    if tx.send(Ok(ev)).await.is_err() {
                        break;
                    }
                }
                Err(RecvError::Closed) => break,
            }
        }
    });

    Ok(Sse::new(SseEventStream { rx: mpsc_rx }).keep_alive(
        KeepAlive::new()
            .interval(Duration::from_secs(15))
            .text("keepalive"),
    ))
}
