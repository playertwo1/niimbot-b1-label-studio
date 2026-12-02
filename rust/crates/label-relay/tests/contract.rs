//! Compare payloads with the real FastAPI backend on loopback.
//!
//! If Python/FastAPI cannot be spawned, the test falls back to recorded
//! fixtures in `tests/fixtures/fastapi_print_image.json`.

mod common;

use std::io::ErrorKind;
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

use base64::Engine;
use common::{client, http_url, python_pixels_png, spawn_relay, test_config, ws_url};
use futures_util::StreamExt;
use serde_json::Value;
use tokio_tungstenite::tungstenite::Message;

struct ChildDrop(Child);

impl Drop for ChildDrop {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn backend_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../..")
        .join("backend")
}

fn free_loopback_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .expect("bind")
        .local_addr()
        .expect("addr")
        .port()
}

fn spawn_fastapi(port: u16) -> Result<ChildDrop, String> {
    let dir = backend_dir();
    if !dir.join("app/main.py").is_file() {
        return Err(format!("backend ausente em {}", dir.display()));
    }
    let mut cmd = Command::new("python");
    cmd.current_dir(&dir)
        .args([
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            &port.to_string(),
            "--log-level",
            "warning",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    match cmd.spawn() {
        Ok(child) => Ok(ChildDrop(child)),
        Err(e) if e.kind() == ErrorKind::NotFound => Err("python não encontrado".into()),
        Err(e) => Err(e.to_string()),
    }
}

async fn wait_http(url: &str) -> bool {
    let c = client();
    for _ in 0..80 {
        if c.get(url).send().await.is_ok() {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    false
}

async fn ws_next_json(
    stream: &mut (impl StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin),
) -> Value {
    let msg = tokio::time::timeout(Duration::from_secs(3), stream.next())
        .await
        .expect("timeout")
        .expect("item")
        .expect("ws");
    match msg {
        Message::Text(t) => serde_json::from_str(&t).expect("json"),
        other => panic!("unexpected {other:?}"),
    }
}

#[tokio::test]
async fn contract_print_image_matches_fastapi_or_fixture() {
    let png = python_pixels_png();
    let fixture_path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/fastapi_print_image.json");

    let py_port = free_loopback_port();
    let python = spawn_fastapi(py_port);
    let expected = match python {
        Ok(_child) => {
            let status_url = format!("http://127.0.0.1:{py_port}/api/status");
            if !wait_http(&status_url).await {
                load_or_panic_fixture(&fixture_path)
            } else {
                let (ws, _) = tokio_tungstenite::connect_async(format!(
                    "ws://127.0.0.1:{py_port}/ws/terminal"
                ))
                .await
                .expect("py ws");
                let (mut _sink, mut stream) = ws.split();
                let form = reqwest::multipart::Form::new().part(
                    "file",
                    reqwest::multipart::Part::bytes(png.clone())
                        .file_name("pixels.png")
                        .mime_str("image/png")
                        .expect("mime"),
                );
                let res = client()
                    .post(format!("http://127.0.0.1:{py_port}/api/print/image"))
                    .multipart(form)
                    .send()
                    .await
                    .expect("py http");
                let http_status = res.status().as_u16();
                let http_body: Value = res.json().await.expect("py json");
                let ws_msg = ws_next_json(&mut stream).await;
                let captured = serde_json::json!({
                    "http_status": http_status,
                    "http_body": http_body,
                    "ws": ws_msg,
                });
                let tmp_capture_path = std::env::temp_dir().join(format!(
                    "label_relay_fastapi_print_image_{}.json",
                    std::process::id()
                ));
                let _ = std::fs::write(
                    &tmp_capture_path,
                    serde_json::to_vec_pretty(&captured).expect("ser"),
                );
                let _ = std::fs::remove_file(&tmp_capture_path);
                captured
            }
        }
        Err(_) => load_or_panic_fixture(&fixture_path),
    };

    let handle = spawn_relay(test_config()).await;
    let addr = handle.local_addr();
    let (ws, _) = tokio_tungstenite::connect_async(ws_url(addr))
        .await
        .expect("rs ws");
    let (_sink, mut stream) = ws.split();
    let form = reqwest::multipart::Form::new().part(
        "file",
        reqwest::multipart::Part::bytes(png)
            .file_name("pixels.png")
            .mime_str("image/png")
            .expect("mime"),
    );
    let res = client()
        .post(http_url(addr, "/api/print/image"))
        .multipart(form)
        .send()
        .await
        .expect("rs http");
    let got_status = res.status().as_u16();
    let got_body: Value = res.json().await.expect("rs json");
    let got_ws = ws_next_json(&mut stream).await;
    handle.shutdown().await;

    assert_eq!(got_status, expected["http_status"]);
    assert_eq!(got_body, expected["http_body"]);
    assert_eq!(got_ws["type"], expected["ws"]["type"]);
    assert_eq!(got_ws["width"], expected["ws"]["width"]);
    assert_eq!(got_ws["height"], expected["ws"]["height"]);
    assert_eq!(got_ws["density"], expected["ws"]["density"]);
    let exp_bytes = base64::engine::general_purpose::STANDARD
        .decode(expected["ws"]["bitmap_b64"].as_str().expect("b64"))
        .expect("exp");
    let got_bytes = base64::engine::general_purpose::STANDARD
        .decode(got_ws["bitmap_b64"].as_str().expect("b64"))
        .expect("got");
    assert_eq!(got_bytes, exp_bytes);
    assert_eq!(got_bytes, vec![0, 255, 0, 255, 255, 0]);
}

#[tokio::test]
async fn contract_variables_and_status_match_fastapi_when_available() {
    let py_port = free_loopback_port();
    let Ok(_child) = spawn_fastapi(py_port) else {
        return;
    };
    if !wait_http(&format!("http://127.0.0.1:{py_port}/api/status")).await {
        return;
    }

    let py_status: Value = client()
        .get(format!("http://127.0.0.1:{py_port}/api/status"))
        .send()
        .await
        .expect("py")
        .json()
        .await
        .expect("json");

    let handle = spawn_relay(test_config()).await;
    let rs_status: Value = client()
        .get(http_url(handle.local_addr(), "/api/status"))
        .send()
        .await
        .expect("rs")
        .json()
        .await
        .expect("json");
    assert_eq!(rs_status, py_status);
    assert_eq!(rs_status["terminal_connected"], false);

    let (ws_py, _) =
        tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{py_port}/ws/terminal"))
            .await
            .expect("py ws");
    let (_s1, mut py_stream) = ws_py.split();
    let (ws_rs, _) = tokio_tungstenite::connect_async(ws_url(handle.local_addr()))
        .await
        .expect("rs ws");
    let (_s2, mut rs_stream) = ws_rs.split();

    let rows = serde_json::json!([{"sku": "A1"}]);
    let py_res = client()
        .post(format!("http://127.0.0.1:{py_port}/api/caixa/print"))
        .json(&rows)
        .send()
        .await
        .expect("py post");
    let rs_res = client()
        .post(http_url(handle.local_addr(), "/api/caixa/print"))
        .json(&rows)
        .send()
        .await
        .expect("rs post");
    assert_eq!(py_res.status().as_u16(), rs_res.status().as_u16());
    let py_body: Value = py_res.json().await.expect("py body");
    let rs_body: Value = rs_res.json().await.expect("rs body");
    assert_eq!(py_body, rs_body);
    assert_eq!(py_body, serde_json::json!({"queued": 1}));

    let py_ws = ws_next_json(&mut py_stream).await;
    let rs_ws = ws_next_json(&mut rs_stream).await;
    assert_eq!(py_ws, rs_ws);
    assert_eq!(py_ws["type"], "queue:variables");
    handle.shutdown().await;
}

fn load_or_panic_fixture(path: &PathBuf) -> Value {
    if path.is_file() {
        serde_json::from_slice(&std::fs::read(path).expect("read fixture")).expect("fixture json")
    } else {
        // Known FastAPI contract for the 3×2 unit-test PNG (recorded from main.py).
        serde_json::json!({
            "http_status": 202,
            "http_body": {"queued": 1},
            "ws": {
                "type": "queue:bitmap",
                "bitmap_b64": "AP8A//8A",
                "width": 3,
                "height": 2,
                "density": 3
            }
        })
    }
}
