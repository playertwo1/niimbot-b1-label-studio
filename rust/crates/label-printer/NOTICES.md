# Third-party notices — `label-printer`

## Derived code (MIT)

The B1 packet sequence and print flow follow these MIT projects. Their full license texts are in `licenses/`; the copyright notices must stay with copies of this crate.

- `niimbluelib` (`@mmote/niimbluelib` 0.0.1-alpha.39), Copyright (c) 2024 MultiMote — https://github.com/MultiMote/niimbluelib — `licenses/niimbluelib-MIT.txt`
- `niimbot-label-designer`, Copyright (c) 2025 Albin Winkelmann — https://github.com/albznw/niimbot-label-designer — `licenses/niimbot-label-designer-MIT.txt`

## MPL-2.0 dependency

`serialport` 4.10.1 is licensed under MPL-2.0. It is used unmodified. Its source code is available at https://github.com/serialport/serialport-rs and on crates.io (https://crates.io/crates/serialport/4.10.1). Distributing a binary that links it requires making that source available under MPL-2.0 (https://www.mozilla.org/MPL/2.0/).

## Other direct dependencies (versions from `Cargo.lock`)

| Crate | Version | License (cargo metadata) |
|---|---|---|
| `btleplug` | 0.13.5 | MIT/Apache-2.0/BSD-3-Clause |
| `tokio` | 1.54.1 | MIT |
| `async-trait` | 0.1.92 | MIT OR Apache-2.0 |
| `futures-util` | 0.3.34 | MIT OR Apache-2.0 |
| `thiserror` | 2.0.21 | MIT OR Apache-2.0 |
| `uuid` | 1.29.3 | Apache-2.0 OR MIT |
| `windows-sys` (Windows only) | 0.52.0 | MIT OR Apache-2.0 |
| `hex`, `image`, `serde`, `serde_json` (dev only) | 0.4.3, 0.25.10, 1.0.229, 1.0.154 | MIT OR Apache-2.0 |

Transitive licenses: `cargo tree -p label-printer -e normal -f "{p} | {l}"`. The consolidated project notice (`rust/THIRD_PARTY_NOTICES.md`) is kept elsewhere.
