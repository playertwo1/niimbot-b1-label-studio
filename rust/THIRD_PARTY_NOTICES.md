# Third-party notices

Content and code redistributed by the Rust workspace (`label-core`, `label-printer`, `label-store`, `label-assets`, `label-html`, `label-relay`, `label-app`). Full license texts are in the
files named below; this list can be regenerated from `cargo metadata` / `cargo tree` (see below and `docs/R5_RELATORIO.md` / `docs/INTEGRACAO_1.md`).

## Icons

| Set | Used for | License | Text |
| --- | --- | --- | --- |
| Stroke icons in the style of Lucide (https://lucide.dev): 67 identical to upstream Lucide icons and 26 adapted (modified) from Lucide; 7 of the 67 were replaced by upstream icons (`crates/label-assets/scripts/icon-overrides.json`) | `source: "Lucide"` (67) and `"Lucide-adaptado"` (26) | ISC; parts derived from Feather: MIT (Copyright (c) 2013-present Cole Bemis) | `crates/label-assets/licenses/lucide-LICENSE.txt` (upstream `LICENSE`, blob 718bb3f) |
| Material Design Icons by Pictogrammers (`@mdi/js` 7.4.47), 214 paths | `source: "Material"` | Pictogrammers Free License: icons Apache-2.0 | `crates/label-assets/licenses/mdi-LICENSE.txt`; full Apache-2.0 text in `crates/label-assets/licenses/APACHE-2.0.txt` (no NOTICE file exists in the package or upstream repository) |

Apache-2.0 section 4: the license text is included; the icons were modified only by being inlined as 24x24 SVG paths.
The PNG icon library in `frontend/public/icons` has no known license and is NOT redistributed by these crates (name index only).

## Fonts (embedded by `label-core`, `crates/label-core/assets/fonts/`)

Texts: `crates/label-core/assets/fonts/licenses/`; index: `crates/label-core/assets/fonts/manifest.json`.

| Family | License | Copyright |
| --- | --- | --- |
| Anton | OFL | Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont.git) |
| Barlow Condensed | OFL | Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow) |
| Bebas Neue | OFL | Copyright 2019 The Bebas Neue Project Authors (https://github.com/dharmatype/Bebas-Neue) |
| Bodoni Moda | OFL | Copyright 2020 The Bodoni Moda Project Authors (https://github.com/indestructible-type/Bodoni) |
| Caveat | OFL | Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat) |
| Cinzel | OFL | Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel) |
| Comfortaa | OFL | Copyright 2011 The Comfortaa Project Authors (https://github.com/alexeiva/comfortaa), with Reserved Font Name "Comfortaa". |
| Courier Prime | OFL | Copyright 2015 The Courier Prime Project Authors (https://github.com/quoteunquoteapps/CourierPrime). |
| Inter | OFL | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) |
| JetBrains Mono | OFL | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) |
| Lato | OFL | Copyright (c) 2010-2014 by tyPoland Lukasz Dziedzic (team@latofonts.com) with Reserved Font Name "Lato" |
| Lora | OFL | Copyright 2011 The Lora Project Authors (https://github.com/cyrealtype/Lora-Cyrillic), with Reserved Font Name "Lora". |
| Merriweather | OFL | Copyright 2020 The Merriweather Project Authors (https://github.com/EbenSorkin/Merriweather4) with Reserved Font Name "Merriweather". |
| Montserrat | OFL | Copyright 2011 The Montserrat Project Authors (https://github.com/JulietaUla/Montserrat) |
| Open Sans | OFL | Copyright 2020 The Open Sans Project Authors (https://github.com/googlefonts/opensans) |
| Oswald | OFL | Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont) |
| Pacifico | OFL | Copyright 2018 The Pacifico Project Authors (https://github.com/googlefonts/Pacifico) |
| Playfair Display | OFL | Copyright 2017 The Playfair Display Project Authors (https://github.com/clauseggers/Playfair-Display), with Reserved Font Name "Playfair Display" |
| Poppins | OFL | Copyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins) |
| Roboto | OFL | Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic) |
| Roboto Mono | OFL | Copyright 2015 The Roboto Mono Project Authors (https://github.com/googlefonts/robotomono) |
| Share Tech Mono | OFL | Copyright (c) 2012, Carrois Type Design, Ralph du Carrois (www.carrois.com post@carrois.com), with Reserved Font Name \'Share\' |
| Silkscreen | OFL | Copyright 2001 The Silkscreen Project Authors (https://github.com/googlefonts/silkscreen) |
| Space Mono | OFL | Copyright 2016 The Space Mono Project Authors (https://github.com/googlefonts/spacemono) |
| Special Elite | APACHE2 | Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence. http://www.apache.org/licenses/LICENSE-2.0.html |

## Derived Protocol & Application Code (MIT — `label-printer` / R3 & `label-core` / R2)

- `niimbot-label-designer`, Copyright (c) 2025 Albin Winkelmann — https://github.com/albznw/niimbot-label-designer — `crates/label-printer/licenses/niimbot-label-designer-MIT.txt`
- `niimbluelib` (`@mmote/niimbluelib` 0.0.1-alpha.39), Copyright (c) 2024 MultiMote — https://github.com/MultiMote/niimbluelib — `crates/label-printer/licenses/niimbluelib-MIT.txt`

## MPL-2.0, SQLite, and Dual-License Notices

### Mozilla Public License 2.0 (MPL-2.0) — Blitz / Servo / Stylo & `serialport`

`label-html` (R8) depends on Blitz 0.3 (16 unmodified crates licensed under **MPL-2.0**, plus `stylo_taffy` under `MIT OR Apache-2.0 OR MPL-2.0`) and `label-printer` (R3) depends on `serialport` 4.10.1 (**MPL-2.0**, unmodified; see also `crates/label-printer/NOTICES.md`).
Under MPL-2.0 §§ 3.1–3.2, when distributing compiled binaries (Executable Form), recipients must be informed that the Source Code Form of these unmodified crates is available under MPL-2.0 at the upstream repositories / crates.io locations below (full MPL-2.0 text: https://www.mozilla.org/en-US/MPL/2.0/):

| Crate | Version | License | Upstream Source |
| --- | --- | --- | --- |
| app_units | 0.7.8 | MPL-2.0 | https://github.com/servo/app_units |
| cssparser | 0.38.0 | MPL-2.0 | https://github.com/servo/rust-cssparser |
| cssparser-macros | 0.7.1 | MPL-2.0 | https://github.com/servo/rust-cssparser |
| dtoa-short | 0.3.5 | MPL-2.0 | https://github.com/upsuper/dtoa-short |
| option-ext | 0.2.0 | MPL-2.0 | https://github.com/soc/option-ext.git |
| selectors | 0.41.0 | MPL-2.0 | https://github.com/servo/stylo |
| selectors | 0.43.0 | MPL-2.0 | https://github.com/servo/stylo |
| serialport | 4.10.1 | MPL-2.0 | https://github.com/serialport/serialport-rs |
| stylo | 0.24.0 | MPL-2.0 | https://github.com/servo/stylo |
| stylo_atoms | 0.24.0 | MPL-2.0 | https://github.com/servo/stylo |
| stylo_derive | 0.24.0 | MPL-2.0 | https://github.com/servo/stylo |
| stylo_dom | 0.24.0 | MPL-2.0 | https://github.com/servo/stylo |
| stylo_static_prefs | 0.24.0 | MPL-2.0 | https://github.com/servo/stylo |
| stylo_taffy | 0.3.0-beta.5 | MIT OR Apache-2.0 OR MPL-2.0 | https://github.com/dioxuslabs/blitz |
| stylo_traits | 0.24.0 | MPL-2.0 | https://github.com/servo/stylo |
| to_shmem | 0.8.0 | MPL-2.0 | https://github.com/servo/stylo |
| to_shmem_derive | 0.3.0 | MPL-2.0 | https://github.com/servo/stylo |
| uluru | 3.1.0 | MPL-2.0 | https://github.com/servo/uluru |

### SQLite / `rusqlite` (R4)

- `rusqlite` (0.39.0) and `libsqlite3-sys` (0.37.0) are licensed under **MIT**.
- `libsqlite3-sys` with feature `bundled` embeds the SQLite C amalgamation, whose authors have dedicated it to the **Public Domain** (SQLite Blessing: https://www.sqlite.org/copyright.html).

### Dual-Licensed & Special-Condition Crates (R2–R9)

- `btleplug` (0.13.5, R3): `MIT/Apache-2.0/BSD-3-Clause`; notice/copyright retained with BSD-3-Clause/MIT/Apache-2.0 terms.
- `matchit` (0.8.4, R9 via `axum`): `MIT AND BSD-3-Clause` (BSD-3-Clause copyright notice applies alongside MIT).
- `self_cell` (1.3.0): dual-licensed `Apache-2.0 OR GPL-2.0-only`; used under **Apache-2.0**.
- `encoding_rs` (0.8.44): `(Apache-2.0 OR MIT) AND BSD-3-Clause`; BSD-3-Clause applies to the WHATWG tables/notices alongside MIT/Apache-2.0.
- `unicode-ident` (1.0.27): `(MIT OR Apache-2.0) AND Unicode-3.0`; ICU4X crates (`icu_*`, `litemap`, `potential_utf`, `tinystr`, `writeable`, `yoke*`, `zerofrom*`, `zerotrie`, `zerovec*`) are licensed under **Unicode-3.0**.
- `epaint_default_fonts` (0.37.0, R6 via `eframe`/`egui`): `(MIT OR Apache-2.0) AND OFL-1.1 AND Ubuntu-font-1.0` (embeds default UI fonts for egui).
- `clipboard-win` (5.4.3, R6 via `arboard`) and `error-code` (3.4.0): `BSL-1.0` (Boost Software License 1.0).

## Rust Crates (Full Workspace Runtime + Build Graph)

Combined dependency graph of `label-core`, `label-printer`, `label-store`, `label-assets`, `label-html`, `label-relay`, and `label-app` (`429` external normal + build crates on host target; `label-e2e-tests` is `publish = false`). Each crate's license text ships in its crates.io source package. For 43 crates whose crates.io package carries no license file (egui/eframe family, accesskit, anyrender, blitz, stylo/selectors/to_shmem/app_units, taffy, wuff, harfrust, profiling, gl_generator, khronos_api, spirv, clipboard-win, etc.), the installer ships under `licenses/<crate>-<version>/` the license texts fetched from the upstream repository at the commit/tag recorded in each `PROVENANCE.txt` (source: `packaging/third-party-licenses/`). Where upstream publishes no per-crate copyright notice (the MPL-2.0 Servo/Stylo crates and `app_units` ship no LICENSE file upstream; only per-file MPL headers exist) the canonical MPL-2.0 text is shipped and this is stated in `PROVENANCE.txt`. **UNVERIFIED (accepted by owner):** `void` 1.0.2 (MIT per its Cargo.toml) has no license file in its package or at its upstream 1.0.2 tag; only a later upstream commit (`a6e0612`) carries `LICENSE-MIT`, shipped as `LICENSE-MIT.master-NOT-1.0.2` and listed as UNVERIFIED in `licenses/MISSING.txt`. The owner explicitly accepted this dependency with the warning; that text is NOT verified and does not prove the license of version 1.0.2.

### How to Regenerate

```pwsh
# Run inside rust/
cargo tree -p label-core -p label-printer -p label-store -p label-assets -p label-html -p label-relay -p label-app -e normal,build --prefix none --format "{p} | {l}" |
  ForEach-Object { ($_ -replace " \(proc-macro\)", "" -replace " \(\*\)", "").Trim() } |
  Where-Object { $_ -and ($_ -notmatch "\(C:\\") -and ($_ -notmatch "\(path") } | Sort-Object -Unique
```

| Crate | Version | License |
| --- | --- | --- |
| accesskit | 0.25.2 | MIT OR Apache-2.0 |
| accesskit_consumer | 0.39.2 | MIT OR Apache-2.0 |
| accesskit_windows | 0.35.2 | MIT OR Apache-2.0 |
| accesskit_winit | 0.34.2 | Apache-2.0 |
| adler2 | 2.0.1 | 0BSD OR MIT OR Apache-2.0 |
| ahash | 0.8.13 | MIT OR Apache-2.0 |
| aho-corasick | 1.1.5 | Unlicense OR MIT |
| alloc-no-stdlib | 3.0.0 | BSD-3-Clause |
| allocator-api2 | 0.2.21 | MIT OR Apache-2.0 |
| anyrender | 0.15.1 | MIT OR Apache-2.0 |
| anyrender_svg | 0.16.0 | MIT OR Apache-2.0 |
| anyrender_vello_cpu | 0.19.0 | MIT OR Apache-2.0 |
| app_units | 0.7.8 | MPL-2.0 |
| arboard | 3.7.0 | MIT OR Apache-2.0 |
| arrayref | 0.3.9 | BSD-2-Clause |
| arrayvec | 0.7.8 | MIT OR Apache-2.0 |
| ash | 0.38.0+1.3.281 | MIT OR Apache-2.0 |
| async-trait | 0.1.92 | MIT OR Apache-2.0 |
| atomic_refcell | 0.1.14 | Apache-2.0 OR MIT |
| atomic-waker | 1.1.2 | Apache-2.0 OR MIT |
| autocfg | 1.5.1 | Apache-2.0 OR MIT |
| axum | 0.8.9 | MIT |
| axum-core | 0.5.6 | MIT |
| base64 | 0.22.1 | MIT OR Apache-2.0 |
| base64 | 0.23.1 | MIT OR Apache-2.0 |
| bit-set | 0.10.0 | Apache-2.0 OR MIT |
| bit-vec | 0.9.1 | Apache-2.0 OR MIT |
| bitflags | 2.13.2 | MIT OR Apache-2.0 |
| blitz-dom | 0.3.0-beta.5 | MIT OR Apache-2.0 |
| blitz-html | 0.3.0-beta.5 | MIT OR Apache-2.0 |
| blitz-paint | 0.3.0-beta.5 | MIT OR Apache-2.0 |
| blitz-traits | 0.3.0-beta.5 | MIT OR Apache-2.0 |
| block-buffer | 0.10.4 | MIT OR Apache-2.0 |
| brotli-decompressor | 6.4.0 | BSD-3-Clause/MIT |
| btleplug | 0.13.5 | MIT/Apache-2.0/BSD-3-Clause |
| bytemuck | 1.25.2 | Zlib OR Apache-2.0 OR MIT |
| bytemuck_derive | 1.12.1 | Zlib OR Apache-2.0 OR MIT |
| byteorder | 1.5.0 | Unlicense OR MIT |
| byteorder-lite | 0.1.0 | Unlicense OR MIT |
| bytes | 1.12.2 | MIT |
| cc | 1.11.3 | MIT OR Apache-2.0 |
| cfg_aliases | 0.2.2 | MIT |
| cfg-if | 1.0.5 | MIT OR Apache-2.0 |
| chrono | 0.4.45 | MIT OR Apache-2.0 |
| clipboard-win | 5.4.3 | BSL-1.0 |
| codespan-reporting | 0.13.1 | Apache-2.0 |
| color | 0.3.3 | Apache-2.0 OR MIT |
| color_quant | 1.1.0 | MIT |
| core_detect | 1.0.0 | MIT/Apache-2.0 |
| core_maths | 0.1.1 | MIT |
| cosmic-text | 0.19.0 | MIT OR Apache-2.0 |
| cpufeatures | 0.2.17 | MIT OR Apache-2.0 |
| crc32fast | 1.5.6 | MIT OR Apache-2.0 |
| crossbeam-deque | 0.8.8 | MIT OR Apache-2.0 |
| crossbeam-epoch | 0.9.21 | MIT OR Apache-2.0 |
| crossbeam-utils | 0.8.23 | MIT OR Apache-2.0 |
| crypto-common | 0.1.7 | MIT OR Apache-2.0 |
| cssparser | 0.38.0 | MPL-2.0 |
| cssparser-macros | 0.7.1 | MPL-2.0 |
| cursor-icon | 1.2.0 | MIT OR Apache-2.0 OR Zlib |
| darling | 0.20.11 | MIT |
| darling_core | 0.20.11 | MIT |
| darling_macro | 0.20.11 | MIT |
| dashmap | 6.2.1 | MIT |
| data-encoding | 2.11.1 | MIT |
| data-url | 0.3.2 | MIT OR Apache-2.0 |
| debug_timer | 0.1.3 | MIT OR Apache-2.0 |
| derive_more | 2.1.1 | MIT |
| derive_more-impl | 2.1.1 | MIT |
| digest | 0.10.7 | MIT OR Apache-2.0 |
| directories | 6.0.0 | MIT OR Apache-2.0 |
| dirs-sys | 0.5.0 | MIT OR Apache-2.0 |
| displaydoc | 0.2.7 | MIT OR Apache-2.0 |
| document-features | 0.2.12 | MIT OR Apache-2.0 |
| dpi | 0.1.2 | Apache-2.0 AND MIT |
| dtoa | 1.0.11 | MIT OR Apache-2.0 |
| dtoa-short | 0.3.5 | MPL-2.0 |
| ecolor | 0.37.0 | MIT OR Apache-2.0 |
| eframe | 0.37.0 | MIT OR Apache-2.0 |
| ego-tree | 0.11.1 | ISC |
| egui | 0.37.0 | MIT OR Apache-2.0 |
| egui_system_font_provider | 0.37.0 | MIT OR Apache-2.0 |
| egui-wgpu | 0.37.0 | MIT OR Apache-2.0 |
| egui-winit | 0.37.0 | MIT OR Apache-2.0 |
| either | 1.19.0 | MIT OR Apache-2.0 |
| emath | 0.37.0 | MIT OR Apache-2.0 |
| encoding_rs | 0.8.44 | (Apache-2.0 OR MIT) AND BSD-3-Clause |
| epaint | 0.37.0 | MIT OR Apache-2.0 |
| epaint_default_fonts | 0.37.0 | (MIT OR Apache-2.0) AND OFL-1.1 AND Ubuntu-font-1.0 |
| equivalent | 1.0.3 | Apache-2.0 OR MIT |
| error-code | 3.4.0 | BSL-1.0 |
| euclid | 0.22.14 | MIT OR Apache-2.0 |
| fallible-iterator | 0.3.0 | MIT/Apache-2.0 |
| fallible-streaming-iterator | 0.1.9 | MIT/Apache-2.0 |
| fastrand | 2.5.0 | Apache-2.0 OR MIT |
| fdeflate | 0.3.7 | MIT OR Apache-2.0 |
| fearless_simd | 0.4.1 | Apache-2.0 OR MIT |
| fearless_simd | 1.3.0 | Apache-2.0 OR MIT |
| fearless_simd_macros | 0.1.0 | Apache-2.0 OR MIT |
| find-msvc-tools | 0.1.15 | MIT OR Apache-2.0 |
| flate2 | 1.1.11 | MIT OR Apache-2.0 |
| float-cmp | 0.9.0 | MIT |
| fnv | 1.0.7 | Apache-2.0 / MIT |
| foldhash | 0.2.0 | Zlib |
| font-types | 0.11.3 | MIT OR Apache-2.0 |
| font-types | 0.12.7 | MIT OR Apache-2.0 |
| fontdb | 0.23.0 | MIT |
| fontdb | 0.24.0 | MIT |
| fontique | 0.11.1 | Apache-2.0 OR MIT |
| fontique | 0.13.0 | Apache-2.0 OR MIT |
| form_urlencoded | 1.2.3 | MIT OR Apache-2.0 |
| futures | 0.3.34 | MIT OR Apache-2.0 |
| futures-channel | 0.3.34 | MIT OR Apache-2.0 |
| futures-core | 0.3.34 | MIT OR Apache-2.0 |
| futures-executor | 0.3.34 | MIT OR Apache-2.0 |
| futures-io | 0.3.34 | MIT OR Apache-2.0 |
| futures-macro | 0.3.34 | MIT OR Apache-2.0 |
| futures-sink | 0.3.34 | MIT OR Apache-2.0 |
| futures-task | 0.3.34 | MIT OR Apache-2.0 |
| futures-util | 0.3.34 | MIT OR Apache-2.0 |
| generic-array | 0.14.7 | MIT |
| getopts | 0.2.24 | MIT OR Apache-2.0 |
| getrandom | 0.3.4 | MIT OR Apache-2.0 |
| getrandom | 0.4.3 | MIT OR Apache-2.0 |
| gif | 0.14.2 | MIT OR Apache-2.0 |
| gl_generator | 0.14.0 | Apache-2.0 |
| glifo | 0.3.0 | Apache-2.0 OR MIT |
| glifo | 0.5.0 | Apache-2.0 OR MIT |
| glow | 0.17.0 | MIT OR Apache-2.0 OR Zlib |
| glutin_wgl_sys | 0.6.1 | Apache-2.0 |
| gpu-allocator | 0.28.0 | MIT OR Apache-2.0 |
| guillotiere | 0.7.0 | MIT/Apache-2.0 |
| half | 2.7.1 | MIT OR Apache-2.0 |
| harfrust | 0.12.0 | MIT |
| harfrust | 0.15.0 | MIT |
| harfrust | 0.5.2 | MIT |
| hashbrown | 0.14.5 | MIT OR Apache-2.0 |
| hashbrown | 0.16.1 | MIT OR Apache-2.0 |
| hashbrown | 0.17.2 | MIT OR Apache-2.0 |
| hashlink | 0.11.1 | MIT OR Apache-2.0 |
| heck | 0.5.0 | MIT OR Apache-2.0 |
| html-escape | 0.2.15 | MIT |
| html5ever | 0.40.1 | MIT OR Apache-2.0 |
| http | 1.5.0 | MIT OR Apache-2.0 |
| http-body | 1.1.0 | MIT |
| http-body-util | 0.1.5 | MIT |
| httparse | 1.10.1 | MIT OR Apache-2.0 |
| httpdate | 1.0.3 | MIT OR Apache-2.0 |
| hyper | 1.13.0 | MIT |
| hyper-util | 0.1.21 | MIT |
| icu_casemap | 2.3.0 | Unicode-3.0 |
| icu_casemap_data | 2.3.0 | Unicode-3.0 |
| icu_collections | 2.3.0 | Unicode-3.0 |
| icu_locale_core | 2.4.0 | Unicode-3.0 |
| icu_locale_fallback | 2.3.0 | Unicode-3.0 |
| icu_locale_fallback_data | 2.3.0 | Unicode-3.0 |
| icu_normalizer | 2.3.0 | Unicode-3.0 |
| icu_normalizer_data | 2.3.0 | Unicode-3.0 |
| icu_properties | 2.3.0 | Unicode-3.0 |
| icu_properties_data | 2.3.0 | Unicode-3.0 |
| icu_provider | 2.4.0 | Unicode-3.0 |
| icu_segmenter | 2.3.0 | Unicode-3.0 |
| icu_segmenter_data | 2.3.0 | Unicode-3.0 |
| ident_case | 1.0.1 | MIT/Apache-2.0 |
| idna | 1.1.0 | MIT OR Apache-2.0 |
| idna_adapter | 1.2.2 | Apache-2.0 OR MIT |
| image | 0.25.10 | MIT OR Apache-2.0 |
| image_filters_types | 0.1.0 | MIT OR Apache-2.0 |
| image-webp | 0.2.4 | MIT OR Apache-2.0 |
| imagesize | 0.15.0 | MIT |
| indexmap | 2.14.2 | Apache-2.0 OR MIT |
| itertools | 0.14.0 | MIT OR Apache-2.0 |
| itertools | 0.15.0 | MIT OR Apache-2.0 |
| itoa | 1.0.19 | MIT OR Apache-2.0 |
| keyboard-types | 0.8.3 | MIT OR Apache-2.0 |
| khronos_api | 3.1.0 | Apache-2.0 |
| khronos-egl | 6.0.0 | MIT/Apache-2.0 |
| kurbo | 0.13.1 | Apache-2.0 OR MIT |
| libc | 0.2.191 | MIT OR Apache-2.0 |
| libloading | 0.8.9 | ISC |
| libm | 0.2.16 | MIT |
| libsqlite3-sys | 0.37.0 | MIT |
| linebender_resource_handle | 0.1.1 | Apache-2.0 OR MIT |
| litemap | 0.8.3 | Unicode-3.0 |
| litrs | 1.1.0 | MIT OR Apache-2.0 |
| lock_api | 0.4.14 | MIT OR Apache-2.0 |
| log | 0.4.35 | MIT OR Apache-2.0 |
| malloc_size_of_derive | 0.1.3 | MIT OR Apache-2.0 |
| markup5ever | 0.40.0 | MIT OR Apache-2.0 |
| matchit | 0.8.4 | MIT AND BSD-3-Clause |
| memchr | 2.8.3 | Unlicense OR MIT |
| memmap2 | 0.9.12 | MIT OR Apache-2.0 |
| mime | 0.3.18 | MIT OR Apache-2.0 |
| miniz_oxide | 0.8.9 | MIT OR Zlib OR Apache-2.0 |
| miniz_oxide | 0.9.1 | MIT OR Zlib OR Apache-2.0 |
| mio | 1.2.5 | MIT |
| moxcms | 0.8.1 | BSD-3-Clause OR Apache-2.0 |
| multer | 3.1.0 | MIT |
| multiversion_no_op | 1.0.0 | Apache-2.0 OR MIT |
| naga | 30.0.2 | MIT OR Apache-2.0 |
| naga-types | 30.0.2 | MIT OR Apache-2.0 |
| new_debug_unreachable | 1.0.6 | MIT |
| nohash-hasher | 0.2.0 | Apache-2.0 OR MIT |
| num_cpus | 1.17.0 | MIT OR Apache-2.0 |
| num-derive | 0.4.2 | MIT OR Apache-2.0 |
| num-integer | 0.1.47 | MIT OR Apache-2.0 |
| num-traits | 0.2.19 | MIT OR Apache-2.0 |
| once_cell | 1.21.4 | MIT OR Apache-2.0 |
| option-ext | 0.2.0 | MPL-2.0 |
| ordered-float | 5.5.1 | MIT |
| parking_lot | 0.12.5 | MIT OR Apache-2.0 |
| parking_lot_core | 0.9.12 | MIT OR Apache-2.0 |
| parlance | 0.1.1 | Apache-2.0 OR MIT |
| parley | 0.13.0 | Apache-2.0 OR MIT |
| parley_data | 0.13.0 | Apache-2.0 OR MIT |
| parley_emoji | 0.13.0 | MIT |
| parley_engine | 0.13.0 | Apache-2.0 OR MIT |
| peniko | 0.6.1 | Apache-2.0 OR MIT |
| percent-encoding | 2.3.2 | MIT OR Apache-2.0 |
| phf | 0.14.0 | MIT |
| phf_codegen | 0.14.0 | MIT |
| phf_generator | 0.14.0 | MIT |
| phf_macros | 0.14.0 | MIT |
| phf_shared | 0.14.0 | MIT |
| pico-args | 0.5.0 | MIT |
| pin-project-lite | 0.2.18 | Apache-2.0 OR MIT |
| pkg-config | 0.3.34 | MIT OR Apache-2.0 |
| png | 0.18.1 | MIT OR Apache-2.0 |
| poll-promise | 0.3.0 | MIT OR Apache-2.0 |
| pollster | 1.0.3 | MIT OR Apache-2.0 |
| polycool | 0.4.0 | MIT OR Apache-2.0 |
| potential_utf | 0.1.6 | Unicode-3.0 |
| ppv-lite86 | 0.2.21 | MIT OR Apache-2.0 |
| precomputed-hash | 0.1.1 | MIT |
| presser | 0.3.1 | MIT OR Apache-2.0 |
| proc-macro2 | 1.0.107 | MIT OR Apache-2.0 |
| profiling | 1.0.18 | MIT OR Apache-2.0 |
| pxfm | 0.1.30 | BSD-3-Clause OR Apache-2.0 |
| qrcode | 0.14.1 | MIT OR Apache-2.0 |
| quick-error | 2.0.1 | MIT/Apache-2.0 |
| quote | 1.0.47 | MIT OR Apache-2.0 |
| rand | 0.8.8 | MIT OR Apache-2.0 |
| rand | 0.9.5 | MIT OR Apache-2.0 |
| rand_chacha | 0.9.0 | MIT OR Apache-2.0 |
| rand_core | 0.6.4 | MIT OR Apache-2.0 |
| rand_core | 0.9.5 | MIT OR Apache-2.0 |
| range-alloc | 0.1.5 | MIT OR Apache-2.0 |
| rangemap | 1.9.0 | MIT/Apache-2.0 |
| raw-window-handle | 0.6.2 | MIT OR Apache-2.0 OR Zlib |
| rayon | 1.12.0 | MIT OR Apache-2.0 |
| rayon-core | 1.13.0 | MIT OR Apache-2.0 |
| read-fonts | 0.37.0 | MIT OR Apache-2.0 |
| read-fonts | 0.41.0 | MIT OR Apache-2.0 |
| read-fonts | 0.46.0 | MIT OR Apache-2.0 |
| regex | 1.13.2 | MIT OR Apache-2.0 |
| regex-automata | 0.4.19 | MIT OR Apache-2.0 |
| regex-syntax | 0.8.12 | MIT OR Apache-2.0 |
| renderdoc-sys | 1.1.0 | MIT OR Apache-2.0 |
| resvg | 0.50.0 | Apache-2.0 OR MIT |
| rfd | 0.17.2 | MIT |
| rgb | 0.8.53 | MIT |
| roxmltree | 0.21.2 | MIT OR Apache-2.0 |
| rusqlite | 0.39.0 | MIT |
| rustc_version | 0.4.1 | MIT OR Apache-2.0 |
| rustc-hash | 1.1.0 | Apache-2.0/MIT |
| rustc-hash | 2.1.3 | Apache-2.0 OR MIT |
| rustversion | 1.0.23 | MIT OR Apache-2.0 |
| ryu | 1.0.23 | Apache-2.0 OR BSL-1.0 |
| same-file | 1.0.6 | Unlicense/MIT |
| scopeguard | 1.2.0 | MIT OR Apache-2.0 |
| scraper | 0.29.0 | ISC |
| selectors | 0.41.0 | MPL-2.0 |
| selectors | 0.43.0 | MPL-2.0 |
| self_cell | 1.3.0 | Apache-2.0 OR GPL-2.0-only |
| semver | 1.0.28 | MIT OR Apache-2.0 |
| serde | 1.0.229 | MIT OR Apache-2.0 |
| serde_core | 1.0.229 | MIT OR Apache-2.0 |
| serde_derive | 1.0.229 | MIT OR Apache-2.0 |
| serde_json | 1.0.154 | MIT OR Apache-2.0 |
| serde_path_to_error | 0.1.20 | MIT OR Apache-2.0 |
| serde_spanned | 1.1.3 | MIT OR Apache-2.0 |
| serde_urlencoded | 0.7.1 | MIT/Apache-2.0 |
| serialport | 4.10.1 | MPL-2.0 |
| servo_arc | 0.5.0 | MIT OR Apache-2.0 |
| servo_arc | 0.6.0 | MIT OR Apache-2.0 |
| sha1 | 0.10.7 | MIT OR Apache-2.0 |
| sha2 | 0.10.9 | MIT OR Apache-2.0 |
| shlex | 2.0.1 | MIT OR Apache-2.0 |
| simd-adler32 | 0.3.10 | MIT |
| simdutf8 | 0.1.5 | MIT OR Apache-2.0 |
| simplecss | 0.2.2 | Apache-2.0 OR MIT |
| siphasher | 1.0.4 | MIT OR Apache-2.0 |
| skrifa | 0.40.0 | MIT OR Apache-2.0 |
| skrifa | 0.44.0 | MIT OR Apache-2.0 |
| skrifa | 0.49.0 | MIT OR Apache-2.0 |
| slab | 0.4.12 | MIT |
| slotmap | 1.1.1 | Zlib |
| smallbitvec | 2.6.1 | MIT OR Apache-2.0 |
| smallvec | 1.16.6 | MIT OR Apache-2.0 |
| smol_str | 0.2.2 | MIT OR Apache-2.0 |
| smol_str | 0.3.7 | MIT OR Apache-2.0 |
| socket2 | 0.6.5 | MIT OR Apache-2.0 |
| spin | 0.9.9 | MIT |
| spirv | 0.4.0+sdk-1.4.341.0 | Apache-2.0 |
| stable_deref_trait | 1.2.1 | MIT OR Apache-2.0 |
| static_assertions | 1.1.0 | MIT OR Apache-2.0 |
| strict-num | 0.1.1 | MIT |
| string_cache | 0.11.0 | MIT OR Apache-2.0 |
| string_cache_codegen | 0.11.2 | MIT OR Apache-2.0 |
| strum | 0.28.0 | MIT |
| strum_macros | 0.28.0 | MIT |
| stylo | 0.24.0 | MPL-2.0 |
| stylo_atoms | 0.24.0 | MPL-2.0 |
| stylo_derive | 0.24.0 | MPL-2.0 |
| stylo_dom | 0.24.0 | MPL-2.0 |
| stylo_malloc_size_of | 0.24.0 | MIT OR Apache-2.0 |
| stylo_static_prefs | 0.24.0 | MPL-2.0 |
| stylo_taffy | 0.3.0-beta.5 | MIT OR Apache-2.0 OR MPL-2.0 |
| stylo_traits | 0.24.0 | MPL-2.0 |
| svgtypes | 0.16.2 | Apache-2.0 OR MIT |
| swash | 0.2.10 | Apache-2.0 OR MIT |
| syn | 2.0.119 | MIT OR Apache-2.0 |
| syn | 3.0.10 | MIT OR Apache-2.0 |
| sync_wrapper | 1.0.2 | Apache-2.0 |
| synstructure | 0.13.2 | MIT |
| synstructure | 0.14.0 | MIT |
| sys-locale | 0.3.2 | MIT OR Apache-2.0 |
| taffy | 0.16.0 | MIT |
| tendril | 0.5.1 | MIT OR Apache-2.0 |
| thin-vec | 0.2.21 | MIT OR Apache-2.0 |
| thiserror | 2.0.21 | MIT OR Apache-2.0 |
| thiserror-impl | 2.0.21 | MIT OR Apache-2.0 |
| thread_local | 1.1.10 | MIT OR Apache-2.0 |
| tiny-skia | 0.12.0 | BSD-3-Clause |
| tiny-skia-path | 0.12.0 | BSD-3-Clause |
| tinystr | 0.8.5 | Unicode-3.0 |
| tinyvec | 1.13.3 | Zlib OR Apache-2.0 OR MIT |
| to_shmem | 0.8.0 | MPL-2.0 |
| to_shmem_derive | 0.3.0 | MPL-2.0 |
| tokio | 1.54.1 | MIT |
| tokio-macros | 2.7.2 | MIT |
| tokio-stream | 0.1.19 | MIT |
| tokio-tungstenite | 0.29.0 | MIT |
| tokio-util | 0.7.20 | MIT |
| toml | 1.2.3+spec-1.1.0 | MIT OR Apache-2.0 |
| toml_datetime | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 |
| toml_parser | 1.1.7+spec-1.1.0 | MIT OR Apache-2.0 |
| toml_writer | 1.2.0+spec-1.1.0 | MIT OR Apache-2.0 |
| tower | 0.5.3 | MIT |
| tower-http | 0.6.11 | MIT |
| tower-layer | 0.3.3 | MIT |
| tower-service | 0.3.3 | MIT |
| tracing | 0.1.44 | MIT |
| tracing-attributes | 0.1.31 | MIT |
| tracing-core | 0.1.36 | MIT |
| ttf-parser | 0.25.1 | MIT OR Apache-2.0 |
| tungstenite | 0.29.0 | MIT OR Apache-2.0 |
| type-map | 0.5.1 | MIT/Apache-2.0 |
| typenum | 1.20.1 | MIT OR Apache-2.0 |
| uluru | 3.1.0 | MPL-2.0 |
| unicode-bidi | 0.3.18 | MIT OR Apache-2.0 |
| unicode-general-category | 1.1.0 | Apache-2.0 |
| unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 |
| unicode-linebreak | 0.1.5 | Apache-2.0 |
| unicode-properties | 0.1.5 | (MIT OR Apache-2.0) AND Unicode-3.0 |
| unicode-script | 0.5.9 | MIT OR Apache-2.0 |
| unicode-segmentation | 1.13.3 | MIT OR Apache-2.0 |
| unicode-vo | 0.1.0 | MIT/Apache-2.0 |
| unicode-width | 0.2.3 | MIT OR Apache-2.0 |
| url | 2.5.9 | MIT OR Apache-2.0 |
| usvg | 0.50.0 | Apache-2.0 OR MIT |
| utf_types | 1.0.0 | Apache-2.0 OR MIT |
| utf8_iter | 1.1.0 | Apache-2.0 OR MIT |
| uuid | 1.29.3 | Apache-2.0 OR MIT |
| vcpkg | 0.2.15 | MIT/Apache-2.0 |
| vello_common | 0.2.0 | Apache-2.0 OR MIT |
| vello_common | 0.4.0 | Apache-2.0 OR MIT |
| vello_cpu | 0.2.0 | Apache-2.0 OR MIT |
| vello_cpu | 0.4.0 | Apache-2.0 OR MIT |
| version_check | 0.9.5 | MIT/Apache-2.0 |
| void | 1.0.2 | MIT |
| walkdir | 2.5.1 | Unlicense/MIT |
| web_atoms | 0.3.0 | MIT OR Apache-2.0 |
| web-time | 1.1.0 | MIT OR Apache-2.0 |
| webbrowser | 1.2.7 | MIT OR Apache-2.0 |
| weezl | 0.1.12 | MIT OR Apache-2.0 |
| wgpu | 30.0.2 | MIT OR Apache-2.0 |
| wgpu-core | 30.0.2 | MIT OR Apache-2.0 |
| wgpu-core-deps-windows-linux-android | 30.0.2 | MIT OR Apache-2.0 |
| wgpu-hal | 30.0.2 | MIT OR Apache-2.0 |
| wgpu-naga-bridge | 30.0.2 | MIT OR Apache-2.0 |
| wgpu-types | 30.0.2 | MIT OR Apache-2.0 |
| winapi-util | 0.1.11 | Unlicense OR MIT |
| windows | 0.62.2 | MIT OR Apache-2.0 |
| windows_x86_64_msvc | 0.52.6 | MIT OR Apache-2.0 |
| windows-collections | 0.3.2 | MIT OR Apache-2.0 |
| windows-core | 0.62.2 | MIT OR Apache-2.0 |
| windows-future | 0.3.2 | MIT OR Apache-2.0 |
| windows-implement | 0.60.2 | MIT OR Apache-2.0 |
| windows-interface | 0.59.3 | MIT OR Apache-2.0 |
| windows-link | 0.2.1 | MIT OR Apache-2.0 |
| windows-numerics | 0.3.1 | MIT OR Apache-2.0 |
| windows-result | 0.4.1 | MIT OR Apache-2.0 |
| windows-strings | 0.5.1 | MIT OR Apache-2.0 |
| windows-sys | 0.52.0 | MIT OR Apache-2.0 |
| windows-sys | 0.61.2 | MIT OR Apache-2.0 |
| windows-targets | 0.52.6 | MIT OR Apache-2.0 |
| windows-threading | 0.2.1 | MIT OR Apache-2.0 |
| winit | 0.30.13 | Apache-2.0 |
| winnow | 1.0.5 | MIT |
| writeable | 0.6.4 | Unicode-3.0 |
| wuff | 0.2.10 | MIT |
| xml-rs | 0.8.29 | MIT |
| xml5ever | 0.40.0 | MIT OR Apache-2.0 |
| xmlwriter | 0.1.0 | MIT |
| yazi | 0.2.2 | Apache-2.0 OR MIT |
| yoke | 0.8.4 | Unicode-3.0 |
| yoke-derive | 0.8.4 | Unicode-3.0 |
| zeno | 0.3.3 | Apache-2.0 OR MIT |
| zerocopy | 0.8.65 | BSD-2-Clause OR Apache-2.0 OR MIT |
| zerocopy-derive | 0.8.65 | BSD-2-Clause OR Apache-2.0 OR MIT |
| zerofrom | 0.1.8 | Unicode-3.0 |
| zerofrom-derive | 0.1.8 | Unicode-3.0 |
| zerotrie | 0.2.5 | Unicode-3.0 |
| zerovec | 0.11.9 | Unicode-3.0 |
| zerovec-derive | 0.11.7 | Unicode-3.0 |
| zmij | 1.0.23 | MIT |
| zune-core | 0.5.3 | MIT OR Apache-2.0 OR Zlib |
| zune-jpeg | 0.5.15 | MIT OR Apache-2.0 OR Zlib |
