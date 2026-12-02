//! Same cases as `backend/tests/test_print_image.py`.

mod common;

use base64::Engine;
use common::{client, http_url, python_pixels_png, spawn_relay, test_config};
use label_relay::QueuedResponse;

#[tokio::test]
async fn sends_one_byte_per_pixel_in_row_major_order() {
    let handle = spawn_relay(test_config()).await;
    let mut rx = handle.subscribe();
    let png = python_pixels_png();
    let form = reqwest::multipart::Form::new().part(
        "file",
        reqwest::multipart::Part::bytes(png)
            .file_name("pixels.png")
            .mime_str("image/png")
            .expect("mime"),
    );
    let res = client()
        .post(http_url(handle.local_addr(), "/api/print/image"))
        .multipart(form)
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 202);
    let body: QueuedResponse = res.json().await.expect("json");
    assert_eq!(body, QueuedResponse { queued: 1 });

    let job = tokio::time::timeout(std::time::Duration::from_secs(2), rx.recv())
        .await
        .expect("timeout")
        .expect("job");
    match job {
        label_relay::ReviewJob::Bitmap(b) => {
            assert_eq!(b.width, 3);
            assert_eq!(b.height, 2);
            let payload = base64::engine::general_purpose::STANDARD
                .decode(b.bitmap_b64.as_bytes())
                .expect("b64");
            assert_eq!(payload.len(), (b.width * b.height) as usize);
            assert_eq!(payload, vec![0, 255, 0, 255, 255, 0]);
            assert!(payload.iter().all(|p| *p == 0 || *p == 255));
        }
        other => panic!("unexpected job {other:?}"),
    }
    handle.shutdown().await;
}

#[tokio::test]
async fn returns_503_when_terminal_is_disconnected() {
    let handle = spawn_relay(test_config()).await;
    let png = python_pixels_png();
    let form = reqwest::multipart::Form::new().part(
        "file",
        reqwest::multipart::Part::bytes(png)
            .file_name("pixels.png")
            .mime_str("image/png")
            .expect("mime"),
    );
    let res = client()
        .post(http_url(handle.local_addr(), "/api/print/image"))
        .multipart(form)
        .send()
        .await
        .expect("http");
    assert_eq!(res.status(), 503);
    let v: serde_json::Value = res.json().await.expect("json");
    assert_eq!(v["detail"], "No terminal connected");
    handle.shutdown().await;
}
