//! Negatives: huge body, width>384, no token in LAN mode, invalid JSON.

mod common;

use base64::Engine;
use common::{client, http_url, image_png_gray, png_ihdr_only, spawn_relay, test_config};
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
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpStream;

    let mut cfg = test_config();
    cfg.max_body_bytes = 1024;
    // `spawn_relay` binds 127.0.0.1:0 (ephemeral port) avoiding parallel test contention.
    let handle = spawn_relay(cfg).await;
    let _rx = handle.subscribe();
    let addr = handle.local_addr();

    // Send oversized 64 KiB body over raw TCP so early 413 + socket close/RST while flushing
    // remaining body chunks on Windows loopback never discards the server's 413 response.
    let mut stream = TcpStream::connect(addr).await.expect("connect");
    let header = format!(
        "POST /api/x/print HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\nContent-Length: 65536\r\nConnection: close\r\n\r\n"
    );
    stream
        .write_all(header.as_bytes())
        .await
        .expect("write header");

    let chunk = [b'x'; 4096];
    for _ in 0..16 {
        match stream.write_all(&chunk).await {
            Ok(()) => {}
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::ConnectionReset
                        | std::io::ErrorKind::ConnectionAborted
                        | std::io::ErrorKind::BrokenPipe
                ) =>
            {
                break;
            }
            Err(e) => panic!("unexpected write error: {e}"),
        }
    }

    let mut response = Vec::new();
    let mut buf = [0u8; 4096];
    loop {
        match stream.read(&mut buf).await {
            Ok(0) => break,
            Ok(n) => response.extend_from_slice(&buf[..n]),
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::ConnectionReset | std::io::ErrorKind::ConnectionAborted
                ) && !response.is_empty() =>
            {
                break;
            }
            Err(e) => panic!("unexpected read error: {e}"),
        }
    }

    let head = String::from_utf8_lossy(&response);
    assert!(
        head.starts_with("HTTP/1.1 413"),
        "expected HTTP 413 Payload Too Large, got: {head:?}"
    );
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
    assert_eq!(
        res.status(),
        401,
        "?token= is off by default (browser history / proxy logs)"
    );
    handle.shutdown().await;
}

#[tokio::test]
async fn query_token_works_only_when_explicitly_enabled() {
    let mut cfg = test_config();
    cfg.allow_lan = true;
    cfg.token = Some("segredo-teste".into());
    cfg.allow_token_query = true;
    let handle = spawn_relay(cfg).await;
    let _rx = handle.subscribe();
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
async fn decompression_bomb_png_is_400_in_milliseconds() {
    let handle = spawn_relay(test_config()).await;
    let _rx = handle.subscribe();
    let png = png_ihdr_only(20_000, 20_000);
    assert!(png.len() < 128);
    let form = reqwest::multipart::Form::new().part(
        "file",
        reqwest::multipart::Part::bytes(png)
            .file_name("bomb.png")
            .mime_str("image/png")
            .expect("mime"),
    );
    let start = std::time::Instant::now();
    let res = client()
        .post(http_url(handle.local_addr(), "/api/print/image"))
        .multipart(form)
        .send()
        .await
        .expect("http");
    let elapsed = start.elapsed();
    assert_eq!(res.status(), 400);
    let v: serde_json::Value = res.json().await.expect("json");
    let detail = v["detail"].as_str().unwrap_or("");
    assert!(
        detail.contains("4096") || detail.contains("dimens"),
        "got {detail}"
    );
    assert!(elapsed.as_millis() < 500, "bomb reject took {elapsed:?}");
    handle.shutdown().await;
}

#[tokio::test]
async fn ten_parallel_bomb_posts_all_400() {
    let handle = spawn_relay(test_config()).await;
    let _rx = handle.subscribe();
    let url = http_url(handle.local_addr(), "/api/print/image");
    let png = png_ihdr_only(20_000, 20_000);
    let start = std::time::Instant::now();
    let mut tasks = Vec::new();
    for _ in 0..10 {
        let url = url.clone();
        let png = png.clone();
        tasks.push(tokio::spawn(async move {
            let form = reqwest::multipart::Form::new().part(
                "file",
                reqwest::multipart::Part::bytes(png)
                    .file_name("bomb.png")
                    .mime_str("image/png")
                    .expect("mime"),
            );
            client()
                .post(url)
                .multipart(form)
                .send()
                .await
                .expect("http")
                .status()
        }));
    }
    let statuses = futures_util::future::join_all(tasks).await;
    let elapsed = start.elapsed();
    for s in statuses {
        assert_eq!(s.expect("join"), reqwest::StatusCode::BAD_REQUEST);
    }
    assert!(
        elapsed.as_millis() < 2_000,
        "10 parallel bombs took {elapsed:?}"
    );
    handle.shutdown().await;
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
