use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Bytes;
use axum::extract::multipart::MultipartRejection;
use axum::extract::ws::{Message, WebSocket};
use axum::extract::{
    ConnectInfo, DefaultBodyLimit, FromRequest, Multipart, Path, Query, Request, State,
    WebSocketUpgrade,
};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use futures_util::{SinkExt, StreamExt};
use serde::de::DeserializeOwned;
use tokio::net::TcpListener;
use tokio::sync::{broadcast, oneshot, Semaphore};
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;

use crate::config::RelayConfig;
use crate::error::{RelayError, Result};
use crate::image_job::{decode_bitmap_b64, image_bytes_to_bitmap};
use crate::messages::{
    BitmapJob, BitmapPrintRequest, QueuedResponse, ReviewJob, StatusResponse, VariablesJob,
};
use crate::queue::ReviewQueue;
use crate::security::{check_token, RateLimiter};

/// Running relay. Drop or [`RelayHandle::shutdown`] to stop listening.
pub struct RelayHandle {
    addr: SocketAddr,
    queue: Arc<ReviewQueue>,
    shutdown: Option<oneshot::Sender<()>>,
    join: Option<tokio::task::JoinHandle<std::io::Result<()>>>,
}

impl RelayHandle {
    /// Bound address (useful when the config asked for port `0`).
    #[must_use]
    pub fn local_addr(&self) -> SocketAddr {
        self.addr
    }

    /// UI review channel. Subscribing counts as a connected terminal.
    #[must_use]
    pub fn subscribe(&self) -> broadcast::Receiver<ReviewJob> {
        self.queue.subscribe_ui()
    }

    #[must_use]
    pub fn terminal_connected(&self) -> bool {
        self.queue.has_consumer()
    }

    #[must_use]
    pub fn queued_len(&self) -> usize {
        self.queue.len()
    }

    /// Stop the listener and discard leftover review jobs oldest-first.
    pub async fn shutdown(mut self) {
        let leftover = self.queue.discard_all_ordered();
        tracing::info!(count = leftover.len(), "descartando fila de revisão");
        if let Some(tx) = self.shutdown.take() {
            let _ = tx.send(());
        }
        if let Some(join) = self.join.take() {
            let _ = tokio::time::timeout(Duration::from_secs(2), join).await;
        }
    }
}

impl Drop for RelayHandle {
    fn drop(&mut self) {
        let _ = self.queue.discard_all_ordered();
        if let Some(tx) = self.shutdown.take() {
            let _ = tx.send(());
        }
    }
}

#[derive(Clone)]
pub(crate) struct AppState {
    pub config: Arc<RelayConfig>,
    pub queue: Arc<ReviewQueue>,
    pub limiter: Arc<RateLimiter>,
    pub decode_sem: Arc<Semaphore>,
}

/// Build the axum router (same paths as `backend/app/main.py`).
pub fn router(state: AppState) -> Router {
    let origins = state.config.cors_origin_list();
    let allow = AllowOrigin::list(
        origins
            .into_iter()
            .filter_map(|o| HeaderValue::from_str(&o).ok()),
    );
    let cors = CorsLayer::new()
        .allow_origin(allow)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers([
            axum::http::header::CONTENT_TYPE,
            axum::http::header::AUTHORIZATION,
            axum::http::header::HeaderName::from_static("x-relay-token"),
        ])
        .allow_credentials(false);

    Router::new()
        .route("/api/status", get(status))
        .route("/api/print/image", post(queue_print_image))
        .route("/api/print", post(queue_print_bitmap))
        .route(
            "/api/{template_id}/print",
            post(queue_print_batch).get(queue_print_single),
        )
        .route("/ws/terminal", get(terminal_ws))
        .layer(DefaultBodyLimit::max(state.config.max_body_bytes))
        .layer(RequestBodyLimitLayer::new(state.config.max_body_bytes))
        .layer(cors)
        .with_state(state)
}

/// Start listening. Refuses to run when disabled or when LAN is requested
/// without a token. Binds only the address in [`RelayConfig::bind`].
pub async fn start(config: RelayConfig) -> Result<RelayHandle> {
    config.validate()?;
    let listener = TcpListener::bind(config.bind)
        .await
        .map_err(|source| RelayError::Bind {
            addr: config.bind,
            source,
        })?;
    let addr = listener.local_addr()?;
    tracing::info!(%addr, "label-relay escutando (só revisão, nunca imprime)");
    let queue = Arc::new(ReviewQueue::new(config.max_queue));
    let decode_permits = config.max_decode_in_flight.max(1);
    let state = AppState {
        limiter: Arc::new(RateLimiter::new(config.rate_limit_per_minute)),
        queue: Arc::clone(&queue),
        decode_sem: Arc::new(Semaphore::new(decode_permits)),
        config: Arc::new(config),
    };
    let app = router(state).into_make_service_with_connect_info::<SocketAddr>();
    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
    let join = tokio::spawn(async move {
        axum::serve(listener, app)
            .with_graceful_shutdown(async {
                let _ = shutdown_rx.await;
            })
            .await
    });
    Ok(RelayHandle {
        addr,
        queue,
        shutdown: Some(shutdown_tx),
        join: Some(join),
    })
}

fn gate(
    state: &AppState,
    addr: SocketAddr,
    headers: &HeaderMap,
    query: &HashMap<String, String>,
) -> Result<()> {
    state.limiter.check(addr.ip())?;
    let required = state.config.token_required() || state.config.token.is_some();
    check_token(
        required,
        state.config.token.as_deref(),
        headers,
        query,
        state.config.allow_token_query,
    )
}

async fn status(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Result<Json<StatusResponse>> {
    gate(&state, addr, &headers, &query)?;
    Ok(Json(StatusResponse {
        terminal_connected: state.queue.has_consumer(),
    }))
}

async fn queue_print_batch(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Path(template_id): Path<String>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    request: Request,
) -> Result<(StatusCode, Json<QueuedResponse>)> {
    gate(&state, addr, &headers, &query)?;
    let rows: Vec<HashMap<String, String>> = parse_json_body(request).await?;
    let job = ReviewJob::Variables(VariablesJob { template_id, rows });
    let queued = state.queue.enqueue(job).await?;
    Ok((StatusCode::ACCEPTED, Json(QueuedResponse { queued })))
}

async fn queue_print_single(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Path(template_id): Path<String>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Result<(StatusCode, Json<QueuedResponse>)> {
    gate(&state, addr, &headers, &query)?;
    let mut variables = query.clone();
    variables.remove("token");
    let job = ReviewJob::Variables(VariablesJob {
        template_id,
        rows: vec![variables],
    });
    let queued = state.queue.enqueue(job).await?;
    Ok((StatusCode::ACCEPTED, Json(QueuedResponse { queued })))
}

async fn queue_print_bitmap(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    request: Request,
) -> Result<(StatusCode, Json<QueuedResponse>)> {
    gate(&state, addr, &headers, &query)?;
    let body: BitmapPrintRequest = parse_json_body(request).await?;
    decode_bitmap_b64(
        &body.bitmap_b64,
        body.width,
        body.height,
        state.config.max_width,
        state.config.max_height,
    )?;
    let job = ReviewJob::Bitmap(BitmapJob {
        bitmap_b64: body.bitmap_b64,
        width: body.width,
        height: body.height,
        density: body.density,
    });
    let queued = state.queue.enqueue(job).await?;
    Ok((StatusCode::ACCEPTED, Json(QueuedResponse { queued })))
}

#[derive(serde::Deserialize, Default)]
struct ImageParams {
    width: Option<u32>,
    height: Option<u32>,
    density: Option<i32>,
}

async fn queue_print_image(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    Query(params): Query<ImageParams>,
    multipart: std::result::Result<Multipart, MultipartRejection>,
) -> Result<(StatusCode, Json<QueuedResponse>)> {
    gate(&state, addr, &headers, &query)?;
    let mut multipart = multipart.map_err(|_| RelayError::BadRequest("multipart inválido"))?;
    let mut file_bytes: Option<Bytes> = None;
    let mut form_width = params.width;
    let mut form_height = params.height;
    let mut form_density = params.density;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| RelayError::BadRequest("multipart inválido"))?
    {
        let name = field.name().unwrap_or("").to_owned();
        let data = field.bytes().await.map_err(|_| RelayError::BodyTooLarge)?;
        if data.len() > state.config.max_body_bytes {
            return Err(RelayError::BodyTooLarge);
        }
        match name.as_str() {
            "file" => file_bytes = Some(data),
            "width" => {
                form_width = Some(
                    std::str::from_utf8(&data)
                        .ok()
                        .and_then(|s| s.parse().ok())
                        .ok_or(RelayError::BadRequest("width inválido"))?,
                );
            }
            "height" => {
                form_height = Some(
                    std::str::from_utf8(&data)
                        .ok()
                        .and_then(|s| s.parse().ok())
                        .ok_or(RelayError::BadRequest("height inválido"))?,
                );
            }
            "density" => {
                form_density = Some(
                    std::str::from_utf8(&data)
                        .ok()
                        .and_then(|s| s.parse().ok())
                        .ok_or(RelayError::BadRequest("density inválido"))?,
                );
            }
            _ => {}
        }
    }
    let data = file_bytes.ok_or(RelayError::BadRequest("campo file ausente"))?;
    let density = form_density.unwrap_or(3);
    let max_width = state.config.max_width;
    let max_height = state.config.max_height;
    let permit = state
        .decode_sem
        .clone()
        .acquire_owned()
        .await
        .map_err(|_| RelayError::BadRequest("decode indisponível"))?;
    let bitmap = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        image_bytes_to_bitmap(
            &data,
            form_width,
            form_height,
            density,
            max_width,
            max_height,
        )
    })
    .await
    .map_err(|_| RelayError::BadRequest("falha ao decodificar imagem"))??;
    let job = ReviewJob::Bitmap(bitmap);
    let queued = state.queue.enqueue(job).await?;
    Ok((StatusCode::ACCEPTED, Json(QueuedResponse { queued })))
}

async fn terminal_ws(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    ws: WebSocketUpgrade,
) -> Response {
    if let Err(e) = gate(&state, addr, &headers, &query) {
        return e.into_response();
    }
    ws.on_upgrade(move |socket| handle_terminal(socket, state))
}

async fn handle_terminal(socket: WebSocket, state: AppState) {
    let (mut sink, mut stream) = socket.split();
    let (gen, mut rx) = state.queue.connect_terminal();
    loop {
        tokio::select! {
            incoming = stream.next() => {
                match incoming {
                    None => break,
                    Some(Err(_)) => break,
                    Some(Ok(Message::Close(_))) => break,
                    Some(Ok(Message::Ping(p))) => {
                        if sink.send(Message::Pong(p)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Text(_))) | Some(Ok(Message::Binary(_))) | Some(Ok(Message::Pong(_))) => {}
                }
            }
            job = rx.recv() => {
                match job {
                    None => break,
                    Some(text) => {
                        if sink.send(Message::Text(text.into())).await.is_err() {
                            break;
                        }
                    }
                }
            }
        }
    }
    state.queue.disconnect_terminal(gen);
}

async fn parse_json_body<T: DeserializeOwned>(request: Request) -> Result<T> {
    let bytes = Bytes::from_request(request, &())
        .await
        .map_err(|_| RelayError::InvalidJson)?;
    serde_json::from_slice(&bytes).map_err(|_| RelayError::InvalidJson)
}
