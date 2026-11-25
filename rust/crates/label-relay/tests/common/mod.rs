#![allow(dead_code)]

use std::net::SocketAddr;
use std::time::Duration;

use label_relay::{start, RelayConfig, RelayHandle};

pub fn test_config() -> RelayConfig {
    RelayConfig {
        rate_limit_per_minute: 10_000,
        max_queue: 16,
        max_body_bytes: 64 * 1024,
        ..RelayConfig::loopback(0)
    }
}

pub async fn spawn_relay(mut cfg: RelayConfig) -> RelayHandle {
    cfg.enabled = true;
    cfg.bind = "127.0.0.1:0".parse().expect("bind");
    let handle = start(cfg).await.expect("start relay");
    wait_status(handle.local_addr()).await;
    handle
}

pub fn http_url(addr: SocketAddr, path: &str) -> String {
    format!("http://{addr}{path}")
}

pub fn ws_url(addr: SocketAddr) -> String {
    format!("ws://{addr}/ws/terminal")
}

pub fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(5))
        .build()
        .expect("client")
}

pub async fn wait_status(addr: SocketAddr) {
    let c = client();
    let url = http_url(addr, "/api/status");
    for _ in 0..50 {
        if c.get(&url).send().await.is_ok() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("relay did not become ready at {addr}");
}

pub fn python_pixels_png() -> Vec<u8> {
    label_relay_png()
}

fn label_relay_png() -> Vec<u8> {
    // 3×2 L: (0, 255, 0) / (255, 255, 0) — same as backend/tests/test_print_image.py
    image_png_gray(3, 2, &[0, 255, 0, 255, 255, 0])
}

/// Minimal PNG whose IHDR claims `width`×`height` (no pixel buffer).
pub fn png_ihdr_only(width: u32, height: u32) -> Vec<u8> {
    fn crc32(data: &[u8]) -> u32 {
        let mut crc = 0xFFFF_FFFFu32;
        for &b in data {
            crc ^= u32::from(b);
            for _ in 0..8 {
                let mask = if crc & 1 == 0 { 0 } else { 0xEDB8_8320 };
                crc = (crc >> 1) ^ mask;
            }
        }
        !crc
    }
    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut body = Vec::with_capacity(4 + data.len());
        body.extend_from_slice(kind);
        body.extend_from_slice(data);
        let crc = crc32(&body);
        let mut out = Vec::with_capacity(12 + data.len());
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        out.extend_from_slice(&body);
        out.extend_from_slice(&crc.to_be_bytes());
        out
    }
    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.extend_from_slice(&[8, 0, 0, 0, 0]);
    let mut png = vec![137, 80, 78, 71, 13, 10, 26, 10];
    png.extend(chunk(b"IHDR", &ihdr));
    png.extend(chunk(b"IEND", &[]));
    png
}

pub fn image_png_gray(width: u32, height: u32, pixels: &[u8]) -> Vec<u8> {
    use image::{DynamicImage, ImageFormat};
    use std::io::Cursor;
    let img = image::GrayImage::from_raw(width, height, pixels.to_vec()).expect("gray");
    let mut buf = Cursor::new(Vec::new());
    DynamicImage::ImageLuma8(img)
        .write_to(&mut buf, ImageFormat::Png)
        .expect("png");
    buf.into_inner()
}
