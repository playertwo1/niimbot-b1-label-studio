//! Production HTML/CSS-to-1-bit renderer crate for NIIMBOT B1 Label Studio (Phase R8).
//!
//! Implements [`label_core::HtmlRenderer`] using **Blitz 0.3** (`blitz-html`, `blitz-dom` with
//! `floats`, `blitz-paint`, `anyrender_vello_cpu`) completely offline with zero WebView and zero JS.
//!
//! ## Supported CSS Profile
//! - **Layout**: `block`, `inline`, `inline-block`, `flex`, `inline-flex`, `grid`, `flex-wrap`,
//!   `gap`, `position: relative / absolute`, `z-index`, `float: left / right` + `clear`.
//! - **Selectors & values**: CSS3 selectors (`>`, `+`, `~`, `[attr]`, `:nth-child()`, `:not()`),
//!   `::before` / `::after`, `var(--*)`, `calc()`.
//! - **Visuals & typography**: `border` (`solid`/`dashed`), `border-radius`, `box-shadow`,
//!   `text-shadow`, `text-decoration`, `linear-gradient`, 2D `transform` (`rotate`),
//!   `overflow: hidden`, `white-space: nowrap`, `object-fit`.
//! - **Media & fonts**: inline `<svg>`, `<img>` PNG/SVG via `data:` URL, all 25 embedded curated
//!   Google Fonts from `label-core` + host system `Arial`/`Courier New`, and `@font-face`
//!   local/`data:` base64 (TTF/OTF/WOFF/WOFF2).
//!
//! ## Out-of-Profile Features (Non-Blocking Warnings via [`validate_html_profile`])
//! `<table>`, `filter:`, `position: sticky`, `:has()`, `writing-mode`, remote font URLs,
//! `<script>`, external `http(s)/file` resources, and `text-overflow: ellipsis`.

#![forbid(unsafe_code)]

pub mod limits;
pub mod net;
pub mod preprocess;
pub mod profile;
pub mod renderer;

pub use limits::{
    validate_html_and_css_bounds, HtmlLimits, DEFAULT_RENDER_TIMEOUT, MAX_CSS_BRACE_DEPTH,
    MAX_CSS_BYTES, MAX_CSS_PAREN_DEPTH, MAX_CSS_RULES, MAX_DATA_URI_BYTES,
    MAX_DOCUMENT_IMAGE_PIXELS, MAX_ENCODED_IMAGE_BYTES, MAX_FONT_DATA_BYTES, MAX_HTML_BYTES,
    MAX_HTML_DEPTH, MAX_HTML_NODES, MAX_IMAGE_DIM, MAX_IMAGE_PIXELS, MAX_INLINE_SVG_BYTES,
};
pub use net::{path_to_file_url, AssetAccessPolicy, StrictOfflineNetProvider};
pub use preprocess::experimental_preprocess_tables_to_grid;
pub use profile::{
    validate_html_profile, HtmlProfileWarning, HtmlValidationReport, HtmlWarningCode,
    HtmlWarningSeverity, PARTIAL_CSS_FEATURES, SUPPORTED_CSS_FEATURES, UNSUPPORTED_CSS_FEATURES,
};
pub use renderer::{
    escape_css_value, escape_html, in_flight_render_count, substitute_html_variables,
    substitute_html_variables_context_aware, substitute_html_variables_with_mode,
    validate_css_value, BlitzHtmlRenderer, HtmlRenderOptions, HtmlRenderReport,
    VariableSubstitutionMode,
};
