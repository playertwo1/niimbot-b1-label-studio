//! Each FastAPI route, same status / JSON / WebSocket fields.

mod common;

use std::collections::HashMap;
use std::time::Duration;

use base64::Engine;
use common::{client, http_url, spawn_relay, test_config, ws_url};
use futures_util::{SinkExt, StreamExt};
use label_relay::{QueuedResponse, ReviewJob, StatusResponse};
use tokio_tungstenite::tungstenite::Message;

#[tokio::test]
async fn status_reports_terminal() {
    let handle = spawn_relay(test_config()).await;
    let res = client()
        .get(http_url(handle.local_addr(), "/api/status"))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 200);
    let body: StatusResponse = res.json().await.expect("json");
    assert!(!body.terminal_connected);
    let _rx = handle.subscribe();
    let body: StatusResponse = client()
        .get(http_url(handle.local_addr(), "/api/status"))
        .send()
        .await
        .expect("http")
        .json()
        .await
        .expect("json");
    assert!(body.terminal_connected);
    handle.shutdown().await;
}

#[tokio::test]
async fn post_template_print_queues_variables() {
    let handle = spawn_relay(test_config()).await;
    let mut rx = handle.subscribe();
    let rows = serde_json::json!([{"sku": "A1", "qty": "2"}]);
    let res = client()
        .post(http_url(handle.local_addr(), "/api/caixa/print"))
        .json(&rows)
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 202);
    let body: QueuedResponse = res.json().await.expect("json");
    assert_eq!(body.queued, 1);
    let job = rx.recv().await.expect("job");
    match job {
        ReviewJob::Variables(v) => {
            assert_eq!(v.template_id, "caixa");
            assert_eq!(v.rows[0].get("sku").map(String::as_str), Some("A1"));
        }
        other => panic!("{other:?}"),
    }
    handle.shutdown().await;
}

#[tokio::test]
async fn get_template_print_uses_query_as_row() {
    let handle = spawn_relay(test_config()).await;
    let mut rx = handle.subscribe();
    let res = client()
        .get(http_url(
            handle.local_addr(),
            "/api/caixa/print?sku=B2&lote=9",
        ))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 202);
    let body: QueuedResponse = res.json().await.expect("json");
    assert_eq!(body.queued, 1);
    let job = rx.recv().await.expect("job");
    match job {
        ReviewJob::Variables(v) => {
            let mut expect = HashMap::new();
            expect.insert("sku".into(), "B2".into());
            expect.insert("lote".into(), "9".into());
            assert_eq!(v.rows, vec![expect]);
        }
        other => panic!("{other:?}"),
    }
    handle.shutdown().await;
}

#[tokio::test]
async fn post_print_bitmap_matches_ws_shape() {
    let handle = spawn_relay(test_config()).await;
    let mut rx = handle.subscribe();
    let pixels = [0u8, 255, 0, 255];
    let b64 = base64::engine::general_purpose::STANDARD.encode(pixels);
    let res = client()
        .post(http_url(handle.local_addr(), "/api/print"))
        .json(&serde_json::json!({
            "bitmap_b64": b64,
            "width": 2,
            "height": 2,
            "density": 3
        }))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 202);
    let body: QueuedResponse = res.json().await.expect("json");
    assert_eq!(body.queued, 1);
    let job = rx.recv().await.expect("job");
    let text = serde_json::to_value(&job).expect("ser");
    assert_eq!(text["type"], "queue:bitmap");
    assert_eq!(text["width"], 2);
    assert_eq!(text["height"], 2);
    assert_eq!(text["density"], 3);
    assert_eq!(text["bitmap_b64"], b64);
    handle.shutdown().await;
}

#[tokio::test]
async fn websocket_receives_queue_variables_and_reconnects() {
    let handle = spawn_relay(test_config()).await;
    let addr = handle.local_addr();
    let (ws, _) = tokio_tungstenite::connect_async(ws_url(addr))
        .await
        .expect("ws1");
    let (mut sink, mut stream) = ws.split();

    let res = client()
        .post(http_url(addr, "/api/t1/print"))
        .json(&serde_json::json!([{"a": "1"}]))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 202);

    let msg = tokio::time::timeout(Duration::from_secs(2), stream.next())
        .await
        .expect("timeout")
        .expect("item")
        .expect("msg");
    let Message::Text(text) = msg else {
        panic!("not text");
    };
    let v: serde_json::Value = serde_json::from_str(&text).expect("json");
    assert_eq!(v["type"], "queue:variables");
    assert_eq!(v["template_id"], "t1");
    assert_eq!(v["rows"][0]["a"], "1");
    sink.close().await.ok();

    let (ws2, _) = tokio_tungstenite::connect_async(ws_url(addr))
        .await
        .expect("ws2");
    let (mut sink2, mut stream2) = ws2.split();
    let res = client()
        .post(http_url(addr, "/api/t2/print"))
        .json(&serde_json::json!([{"b": "2"}]))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 202);
    let msg = tokio::time::timeout(Duration::from_secs(2), stream2.next())
        .await
        .expect("timeout")
        .expect("item")
        .expect("msg");
    let Message::Text(text) = msg else {
        panic!("not text");
    };
    let v: serde_json::Value = serde_json::from_str(&text).expect("json");
    assert_eq!(v["template_id"], "t2");
    sink2.close().await.ok();
    handle.shutdown().await;
}

#[tokio::test]
async fn template_print_503_without_consumer() {
    let handle = spawn_relay(test_config()).await;
    let res = client()
        .post(http_url(handle.local_addr(), "/api/x/print"))
        .json(&serde_json::json!([{"k": "v"}]))
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 503);
    handle.shutdown().await;
}
