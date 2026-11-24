use btleplug::api::{Central, Manager as _, Peripheral as _, ScanFilter};
use btleplug::platform::Manager;
use r0_parity::load_1bit_png;
use r0_printer::{
    build_b1_print_packets, crop_center_1bit, encode_bitmap_1bit, stream_sha256_hex,
    PacketGoldenDoc, PrintDirection, NIIMBOT_BLE_SERVICE_UUID,
};
use serialport::SerialPortType;
use std::path::PathBuf;
use std::time::Duration;
use uuid::Uuid;

fn verify_golden(golden_dir: &PathBuf) -> Result<(), String> {
    let json_bytes = std::fs::read(golden_dir.join("b1_packets_golden.json"))
        .map_err(|e| format!("read b1_packets_golden.json: {e}"))?;
    let doc: PacketGoldenDoc =
        serde_json::from_slice(&json_bytes).map_err(|e| format!("parse json: {e}"))?;

    for case in &doc.cases {
        let (raw_bm, raw_w, raw_h) = load_1bit_png(&golden_dir.join(&case.png_file))
            .map_err(|e| format!("load png: {e}"))?;
        let bm = if case.cropped_center {
            crop_center_1bit(&raw_bm, raw_w as usize, raw_h as usize, case.width, case.height)
        } else {
            raw_bm
        };
        let dir = PrintDirection::from_str_name(&case.print_direction)?;
        let encoded = encode_bitmap_1bit(&bm, case.width, case.height, dir)?;
        let packets = build_b1_print_packets(
            &encoded,
            case.density,
            case.label_type,
            case.quantity,
            case.printhead_pixels,
        );
        let (total_bytes, sha) = stream_sha256_hex(&packets);
        let exact = packets.len() == case.packet_count
            && encoded.rows_data.len() == case.rows_data_count
            && total_bytes == case.total_wire_bytes
            && sha == case.wire_stream_sha256
            && packets
                .iter()
                .zip(case.packets_hex.iter())
                .all(|(p, h)| hex::encode(p.to_bytes()) == *h);
        println!(
            "[GOLDEN] {:<28} dir={:<4} q={} d={} lt={} rowsData={:<3} packets={:<3} bytes={:<5} sha256={} exact={}",
            case.id,
            case.print_direction,
            case.quantity,
            case.density,
            case.label_type,
            encoded.rows_data.len(),
            packets.len(),
            total_bytes,
            &sha[..16],
            exact
        );
        if !exact {
            return Err(format!("Byte mismatch on {}", case.id));
        }
    }
    Ok(())
}

fn enumerate_serial_ports() {
    println!("\n=== R0(c) SERIAL PORTS (ENUMERATION ONLY — NO OPEN/PRINT) ===");
    match serialport::available_ports() {
        Ok(ports) => {
            println!("Found {} serial port(s):", ports.len());
            for p in ports {
                match p.port_type {
                    SerialPortType::UsbPort(info) => {
                        println!(
                            "  - {} [USB vid={:04x} pid={:04x} mfg={:?} prod={:?}]",
                            p.port_name, info.vid, info.pid, info.manufacturer, info.product
                        );
                    }
                    SerialPortType::BluetoothPort => {
                        println!("  - {} [Bluetooth SPP]", p.port_name);
                    }
                    SerialPortType::PciPort => {
                        println!("  - {} [PCI]", p.port_name);
                    }
                    SerialPortType::Unknown => {
                        println!("  - {} [Unknown]", p.port_name);
                    }
                }
            }
        }
        Err(e) => {
            println!("serialport::available_ports() error: {e}");
        }
    }
}

async fn enumerate_ble() {
    println!("\n=== R0(c) BLE ADAPTERS & PASSIVE SCAN (NO CONNECT / NO PRINT) ===");
    let manager = match Manager::new().await {
        Ok(m) => m,
        Err(e) => {
            println!("btleplug Manager::new error: {e}");
            return;
        }
    };
    let adapters = match manager.adapters().await {
        Ok(a) => a,
        Err(e) => {
            println!("btleplug adapters() error: {e}");
            return;
        }
    };
    println!("Found {} BLE adapter(s)", adapters.len());
    let target_uuid = Uuid::parse_str(NIIMBOT_BLE_SERVICE_UUID).unwrap();

    for (idx, adapter) in adapters.into_iter().enumerate() {
        let info = adapter.adapter_info().await.unwrap_or_else(|_| "unknown".into());
        println!("  Adapter #{idx}: {info}");
        if let Err(e) = adapter.start_scan(ScanFilter::default()).await {
            println!("    start_scan failed: {e}");
            continue;
        }
        tokio::time::sleep(Duration::from_millis(2000)).await;
        let _ = adapter.stop_scan().await;
        match adapter.peripherals().await {
            Ok(peripherals) => {
                let mut niimbot_count = 0usize;
                for p in &peripherals {
                    if let Ok(Some(props)) = p.properties().await {
                        let name = props.local_name.unwrap_or_default();
                        let has_svc = props.services.iter().any(|u| *u == target_uuid);
                        let is_niim = has_svc
                            || name.starts_with("B1")
                            || name.to_ascii_uppercase().contains("NIIMBOT");
                        if is_niim {
                            niimbot_count += 1;
                            println!(
                                "    [NIIMBOT-like peripheral detected: svc_match={has_svc} rssi={:?} (not connecting)]",
                                props.rssi
                            );
                        }
                    }
                }
                println!(
                    "    Passive scan saw {} total BLE peripheral(s), {} NIIMBOT-like (names/MACs redacted, zero connections made)",
                    peripherals.len(),
                    niimbot_count
                );
            }
            Err(e) => println!("    peripherals() error: {e}"),
        }
    }
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    let golden_dir = PathBuf::from(
        args.iter()
            .skip(1)
            .find(|a| !a.starts_with('-'))
            .cloned()
            .unwrap_or_else(|| "golden".into()),
    );

    if let Err(e) = verify_golden(&golden_dir) {
        eprintln!("Golden verification failed: {e}");
        std::process::exit(1);
    }

    if args.iter().any(|a| a == "--enumerate") {
        enumerate_serial_ports();
        enumerate_ble().await;
    } else {
        println!("\nRun with --enumerate to test safe serial/BLE enumeration without connecting.");
    }
}
