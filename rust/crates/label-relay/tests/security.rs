//! Negatives: huge body, width>384, no token in LAN mode, invalid JSON.

mod common;

use base64::Engine;
use common::{client, http_url, image_png_gray, spawn_relay, test_config};
use label_relay::{RelayConfig, RelayError, MAX_PRINT_WIDTH};

#[tokio::test]
async fn width_over_384_rejected() {
    let handle = spawn_relay(test_config()).await;
    let _rx = handle.subscribe();
    let w = MAX_PRINT_WIDTH + 1;
    let pixels = vec![255u8; w as usize];
    let png = image_png_gray(w, 1, &pixels);
    let form = reqwest::multipart::Form::new().part(
        "file",
        reqwest::multipart::Part::bytes(png)
            .file_name("wide.png")
            .mime_str("image/png")
            .expect("mime"),
    );
    let res = client()
        .post(http_url(handle.local_addr(), "/api/print/image"))
        .multipart(form)
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 400);
    handle.shutdown().await;
}

#[tokio::test]
async fn bitmap_width_over_384_rejected() {
    let handle = spawn_relay(test_config()).await;
    let _rx = handle.subscribe();
    let w = MAX_PRINT_WIDTH + 1;
    let b64 = base64::engine::general_purpose::STANDARD.encode(vec![0u8; w as usize]);
    let res = client()
        .post(http_url(handle.local_addr(), "/api/print"))
        .json(&serde_json::json!({
            "bitmap_b64": b64,
            "width": w,
            "height": 1
        }))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 400);
    handle.shutdown().await;
}

#[tokio::test]
async fn invalid_json_is_422() {
    let handle = spawn_relay(test_config()).await;
    let _rx = handle.subscribe();
    let res = client()
        .post(http_url(handle.local_addr(), "/api/print"))
        .header("content-type", "application/json")
        .body("{not json")
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 422);
    let v: serde_json::Value = res.json().await.expect("json");
    assert_eq!(v["detail"], "JSON inválido");
    handle.shutdown().await;
}

#[tokio::test]
async fn huge_body_is_413() {
    let mut cfg = test_config();
    cfg.max_body_bytes = 1024;
    let handle = spawn_relay(cfg).await;
    let _rx = handle.subscribe();
    let blob = vec![b'x'; 64 * 1024];
    let res = client()
        .post(http_url(handle.local_addr(), "/api/x/print"))
        .header("content-type", "application/json")
        .body(blob)
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 413);
    handle.shutdown().await;
}

#[tokio::test]
async fn lan_mode_requires_token_on_each_request() {
    let mut cfg = test_config();
    cfg.allow_lan = true;
    cfg.token = Some("segredo-teste".into());
    let handle = spawn_relay(cfg).await;
    let _rx = handle.subscribe();
    let res = client()
        .get(http_url(handle.local_addr(), "/api/status"))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 401);

    let res = client()
        .get(http_url(handle.local_addr(), "/api/status"))
        .header("x-relay-token", "segredo-teste")
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 200);

    let res = client()
        .get(http_url(
            handle.local_addr(),
            "/api/status?token=segredo-teste",
        ))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 200);
    handle.shutdown().await;
}

#[test]
fn lan_bind_without_token_fails_closed() {
    let cfg = RelayConfig {
        enabled: true,
        bind: "0.0.0.0:8000".parse().expect("addr"),
        allow_lan: true,
        token: None,
        ..RelayConfig::default()
    };
    assert!(matches!(cfg.validate(), Err(RelayError::LanRequiresToken)));
}

#[tokio::test]
async fn cors_is_not_star() {
    let handle = spawn_relay(test_config()).await;
    let res = client()
        .request(
            reqwest::Method::OPTIONS,
            http_url(handle.local_addr(), "/api/status"),
        )
        .header("origin", "http://evil.example")
        .header("access-control-request-method", "GET")
        .send()
        .await
        .expect("http");
    let acao = res.headers().get("access-control-allow-origin");
    assert!(
        acao.is_none() || acao.is_some_and(|v| v != "*"),
        "CORS must not reflect unknown origins as *"
    );
    let res = client()
        .get(http_url(handle.local_addr(), "/api/status"))
        .header("origin", "http://127.0.0.1:5173")
        .send()
        .await
        .expect("http");
    assert_eq!(
        res.headers()
            .get("access-control-allow-origin")
            .and_then(|v| v.to_str().ok()),
        Some("http://127.0.0.1:5173")
    );
    handle.shutdown().await;
}
