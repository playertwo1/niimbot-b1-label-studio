use crate::error::{LabelError, Result};
use cosmic_text::{fontdb::Source, FontSystem, SwashCache};
use std::path::PathBuf;
use std::sync::Arc;

/// License kind for embedded curated project fonts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmbeddedFontLicense {
    Ofl11,
    Apache20,
}

impl EmbeddedFontLicense {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Ofl11 => "SIL Open Font License 1.1 (OFL-1.1)",
            Self::Apache20 => "Apache License 2.0 (Apache-2.0)",
        }
    }
}

/// Metadata for an embedded curated font family redistributed inside `label-core`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EmbeddedFontMeta {
    pub family: &'static str,
    pub license: EmbeddedFontLicense,
    pub license_file: &'static str,
    pub file_names: &'static [&'static str],
}

/// Origin of a font family resolved during rendering or text measurement.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FontSourceKind {
    /// Embedded curated Google Font (OFL-1.1 / Apache-2.0), independent of host OS.
    EmbeddedCurated,
    /// Host OS system font (e.g. Windows `Arial`, `Courier New`, `Consolas`, `Segoe UI`).
    System,
    /// Requested font was missing; deterministically mapped to an available fallback font.
    DeterministicFallback,
}

/// Policy when a requested font family is not installed in the active [`FontStore`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum MissingFontBehavior {
    /// Use deterministic fallback (`Courier New` / `JetBrains Mono` / `Lora` / `Inter`) and record a warning.
    #[default]
    DeterministicFallback,
    /// Fail immediately with [`LabelError::MissingFont`].
    Error,
}

/// Detailed resolution outcome for a requested font family.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FontResolutionReport {
    pub requested_family: String,
    pub resolved_family: String,
    pub source_kind: FontSourceKind,
    pub warning: Option<String>,
}

/// Windows system font families intentionally NOT embedded due to proprietary licensing.
/// On Windows (primary target), these load directly from `C:\Windows\Fonts`.
pub const SYSTEM_PROPRIETARY_FAMILIES: &[&str] = &[
    "Arial",
    "Courier New",
    "Consolas",
    "Segoe UI",
    "Segoe UI Symbol",
    "Tahoma",
    "Times New Roman",
    "Cambria",
];

static FONT_ANTON_400: &[u8] = include_bytes!("../assets/fonts/Anton-400.ttf");
static FONT_BARLOW_CONDENSED_400: &[u8] = include_bytes!("../assets/fonts/BarlowCondensed-400.ttf");
static FONT_BARLOW_CONDENSED_700: &[u8] = include_bytes!("../assets/fonts/BarlowCondensed-700.ttf");
static FONT_BEBAS_NEUE_400: &[u8] = include_bytes!("../assets/fonts/BebasNeue-400.ttf");
static FONT_BODONI_MODA_400: &[u8] = include_bytes!("../assets/fonts/BodoniModa-400.ttf");
static FONT_BODONI_MODA_700: &[u8] = include_bytes!("../assets/fonts/BodoniModa-700.ttf");
static FONT_BODONI_MODA_700_ITALIC: &[u8] =
    include_bytes!("../assets/fonts/BodoniModa-700Italic.ttf");
static FONT_CAVEAT_400: &[u8] = include_bytes!("../assets/fonts/Caveat-400.ttf");
static FONT_CAVEAT_700: &[u8] = include_bytes!("../assets/fonts/Caveat-700.ttf");
static FONT_CINZEL_400: &[u8] = include_bytes!("../assets/fonts/Cinzel-400.ttf");
static FONT_CINZEL_700: &[u8] = include_bytes!("../assets/fonts/Cinzel-700.ttf");
static FONT_COMFORTAA_400: &[u8] = include_bytes!("../assets/fonts/Comfortaa-400.ttf");
static FONT_COMFORTAA_700: &[u8] = include_bytes!("../assets/fonts/Comfortaa-700.ttf");
static FONT_COURIER_PRIME_400: &[u8] = include_bytes!("../assets/fonts/CourierPrime-400.ttf");
static FONT_COURIER_PRIME_700: &[u8] = include_bytes!("../assets/fonts/CourierPrime-700.ttf");
static FONT_COURIER_PRIME_700_ITALIC: &[u8] =
    include_bytes!("../assets/fonts/CourierPrime-700Italic.ttf");
static FONT_INTER_400: &[u8] = include_bytes!("../assets/fonts/Inter-400.ttf");
static FONT_INTER_700: &[u8] = include_bytes!("../assets/fonts/Inter-700.ttf");
static FONT_JETBRAINS_MONO_400: &[u8] = include_bytes!("../assets/fonts/JetBrainsMono-400.ttf");
static FONT_JETBRAINS_MONO_700: &[u8] = include_bytes!("../assets/fonts/JetBrainsMono-700.ttf");
static FONT_LATO_400: &[u8] = include_bytes!("../assets/fonts/Lato-400.ttf");
static FONT_LATO_700: &[u8] = include_bytes!("../assets/fonts/Lato-700.ttf");
static FONT_LORA_400: &[u8] = include_bytes!("../assets/fonts/Lora-400.ttf");
static FONT_LORA_700: &[u8] = include_bytes!("../assets/fonts/Lora-700.ttf");
static FONT_LORA_700_ITALIC: &[u8] = include_bytes!("../assets/fonts/Lora-700Italic.ttf");
static FONT_MERRIWEATHER_400: &[u8] = include_bytes!("../assets/fonts/Merriweather-400.ttf");
static FONT_MERRIWEATHER_700: &[u8] = include_bytes!("../assets/fonts/Merriweather-700.ttf");
static FONT_MONTSERRAT_400: &[u8] = include_bytes!("../assets/fonts/Montserrat-400.ttf");
static FONT_MONTSERRAT_700: &[u8] = include_bytes!("../assets/fonts/Montserrat-700.ttf");
static FONT_OPEN_SANS_400: &[u8] = include_bytes!("../assets/fonts/OpenSans-400.ttf");
static FONT_OPEN_SANS_700: &[u8] = include_bytes!("../assets/fonts/OpenSans-700.ttf");
static FONT_OSWALD_400: &[u8] = include_bytes!("../assets/fonts/Oswald-400.ttf");
static FONT_OSWALD_700: &[u8] = include_bytes!("../assets/fonts/Oswald-700.ttf");
static FONT_PACIFICO_400: &[u8] = include_bytes!("../assets/fonts/Pacifico-400.ttf");
static FONT_PLAYFAIR_DISPLAY_400: &[u8] = include_bytes!("../assets/fonts/PlayfairDisplay-400.ttf");
static FONT_PLAYFAIR_DISPLAY_700: &[u8] = include_bytes!("../assets/fonts/PlayfairDisplay-700.ttf");
static FONT_PLAYFAIR_DISPLAY_700_ITALIC: &[u8] =
    include_bytes!("../assets/fonts/PlayfairDisplay-700Italic.ttf");
static FONT_POPPINS_400: &[u8] = include_bytes!("../assets/fonts/Poppins-400.ttf");
static FONT_POPPINS_700: &[u8] = include_bytes!("../assets/fonts/Poppins-700.ttf");
static FONT_ROBOTO_400: &[u8] = include_bytes!("../assets/fonts/Roboto-400.ttf");
static FONT_ROBOTO_700: &[u8] = include_bytes!("../assets/fonts/Roboto-700.ttf");
static FONT_ROBOTO_MONO_400: &[u8] = include_bytes!("../assets/fonts/RobotoMono-400.ttf");
static FONT_ROBOTO_MONO_700: &[u8] = include_bytes!("../assets/fonts/RobotoMono-700.ttf");
static FONT_SHARE_TECH_MONO_400: &[u8] = include_bytes!("../assets/fonts/ShareTechMono-400.ttf");
static FONT_SILKSCREEN_400: &[u8] = include_bytes!("../assets/fonts/Silkscreen-400.ttf");
static FONT_SILKSCREEN_700: &[u8] = include_bytes!("../assets/fonts/Silkscreen-700.ttf");
static FONT_SPACE_MONO_400: &[u8] = include_bytes!("../assets/fonts/SpaceMono-400.ttf");
static FONT_SPACE_MONO_700: &[u8] = include_bytes!("../assets/fonts/SpaceMono-700.ttf");
static FONT_SPECIAL_ELITE_400: &[u8] = include_bytes!("../assets/fonts/SpecialElite-400.ttf");

static EMBEDDED_FONT_BLOBS: &[&[u8]] = &[
    FONT_ANTON_400,
    FONT_BARLOW_CONDENSED_400,
    FONT_BARLOW_CONDENSED_700,
    FONT_BEBAS_NEUE_400,
    FONT_BODONI_MODA_400,
    FONT_BODONI_MODA_700,
    FONT_BODONI_MODA_700_ITALIC,
    FONT_CAVEAT_400,
    FONT_CAVEAT_700,
    FONT_CINZEL_400,
    FONT_CINZEL_700,
    FONT_COMFORTAA_400,
    FONT_COMFORTAA_700,
    FONT_COURIER_PRIME_400,
    FONT_COURIER_PRIME_700,
    FONT_COURIER_PRIME_700_ITALIC,
    FONT_INTER_400,
    FONT_INTER_700,
    FONT_JETBRAINS_MONO_400,
    FONT_JETBRAINS_MONO_700,
    FONT_LATO_400,
    FONT_LATO_700,
    FONT_LORA_400,
    FONT_LORA_700,
    FONT_LORA_700_ITALIC,
    FONT_MERRIWEATHER_400,
    FONT_MERRIWEATHER_700,
    FONT_MONTSERRAT_400,
    FONT_MONTSERRAT_700,
    FONT_OPEN_SANS_400,
    FONT_OPEN_SANS_700,
    FONT_OSWALD_400,
    FONT_OSWALD_700,
    FONT_PACIFICO_400,
    FONT_PLAYFAIR_DISPLAY_400,
    FONT_PLAYFAIR_DISPLAY_700,
    FONT_PLAYFAIR_DISPLAY_700_ITALIC,
    FONT_POPPINS_400,
    FONT_POPPINS_700,
    FONT_ROBOTO_400,
    FONT_ROBOTO_700,
    FONT_ROBOTO_MONO_400,
    FONT_ROBOTO_MONO_700,
    FONT_SHARE_TECH_MONO_400,
    FONT_SILKSCREEN_400,
    FONT_SILKSCREEN_700,
    FONT_SPACE_MONO_400,
    FONT_SPACE_MONO_700,
    FONT_SPECIAL_ELITE_400,
];

/// All 25 redistributable Google Fonts from the editor's curated catalog (`font-families.ts` + `index.html`).
pub const EMBEDDED_CURATED_FONTS: &[EmbeddedFontMeta] = &[
    EmbeddedFontMeta {
        family: "Anton",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/anton-OFL.txt",
        file_names: &["Anton-400.ttf"],
    },
    EmbeddedFontMeta {
        family: "Barlow Condensed",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/barlowcondensed-OFL.txt",
        file_names: &["BarlowCondensed-400.ttf", "BarlowCondensed-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Bebas Neue",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/bebasneue-OFL.txt",
        file_names: &["BebasNeue-400.ttf"],
    },
    EmbeddedFontMeta {
        family: "Bodoni Moda",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/bodonimoda-OFL.txt",
        file_names: &[
            "BodoniModa-400.ttf",
            "BodoniModa-700.ttf",
            "BodoniModa-700Italic.ttf",
        ],
    },
    EmbeddedFontMeta {
        family: "Caveat",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/caveat-OFL.txt",
        file_names: &["Caveat-400.ttf", "Caveat-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Cinzel",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/cinzel-OFL.txt",
        file_names: &["Cinzel-400.ttf", "Cinzel-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Comfortaa",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/comfortaa-OFL.txt",
        file_names: &["Comfortaa-400.ttf", "Comfortaa-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Courier Prime",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/courierprime-OFL.txt",
        file_names: &[
            "CourierPrime-400.ttf",
            "CourierPrime-700.ttf",
            "CourierPrime-700Italic.ttf",
        ],
    },
    EmbeddedFontMeta {
        family: "Inter",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/inter-OFL.txt",
        file_names: &["Inter-400.ttf", "Inter-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "JetBrains Mono",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/jetbrainsmono-OFL.txt",
        file_names: &["JetBrainsMono-400.ttf", "JetBrainsMono-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Lato",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/lato-OFL.txt",
        file_names: &["Lato-400.ttf", "Lato-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Lora",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/lora-OFL.txt",
        file_names: &["Lora-400.ttf", "Lora-700.ttf", "Lora-700Italic.ttf"],
    },
    EmbeddedFontMeta {
        family: "Merriweather",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/merriweather-OFL.txt",
        file_names: &["Merriweather-400.ttf", "Merriweather-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Montserrat",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/montserrat-OFL.txt",
        file_names: &["Montserrat-400.ttf", "Montserrat-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Open Sans",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/opensans-OFL.txt",
        file_names: &["OpenSans-400.ttf", "OpenSans-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Oswald",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/oswald-OFL.txt",
        file_names: &["Oswald-400.ttf", "Oswald-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Pacifico",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/pacifico-OFL.txt",
        file_names: &["Pacifico-400.ttf"],
    },
    EmbeddedFontMeta {
        family: "Playfair Display",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/playfairdisplay-OFL.txt",
        file_names: &[
            "PlayfairDisplay-400.ttf",
            "PlayfairDisplay-700.ttf",
            "PlayfairDisplay-700Italic.ttf",
        ],
    },
    EmbeddedFontMeta {
        family: "Poppins",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/poppins-OFL.txt",
        file_names: &["Poppins-400.ttf", "Poppins-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Roboto",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/roboto-OFL.txt",
        file_names: &["Roboto-400.ttf", "Roboto-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Roboto Mono",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/robotomono-OFL.txt",
        file_names: &["RobotoMono-400.ttf", "RobotoMono-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Share Tech Mono",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/sharetechmono-OFL.txt",
        file_names: &["ShareTechMono-400.ttf"],
    },
    EmbeddedFontMeta {
        family: "Silkscreen",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/silkscreen-OFL.txt",
        file_names: &["Silkscreen-400.ttf", "Silkscreen-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Space Mono",
        license: EmbeddedFontLicense::Ofl11,
        license_file: "licenses/spacemono-OFL.txt",
        file_names: &["SpaceMono-400.ttf", "SpaceMono-700.ttf"],
    },
    EmbeddedFontMeta {
        family: "Special Elite",
        license: EmbeddedFontLicense::Apache20,
        license_file: "licenses/specialelite-LICENSE.txt",
        file_names: &["SpecialElite-400.ttf"],
    },
];

/// Resolves a CSS font-family stack into its canonical primary family name.
pub fn resolve_family_name(family: &str) -> &str {
    let primary = family
        .split(',')
        .next()
        .unwrap_or("Arial")
        .trim()
        .trim_matches(|c| c == '\'' || c == '"');
    match primary.to_ascii_lowercase().as_str() {
        "arial" | "helvetica" | "sans-serif" | "system-ui" | "" => "Arial",
        "monospace" | "consolas" => "Consolas",
        "courier" | "courier new" => "Courier New",
        "times" | "times new roman" | "serif" => "Times New Roman",
        "tahoma" => "Tahoma",
        "segoe ui" => "Segoe UI",
        _ => {
            for meta in EMBEDDED_CURATED_FONTS {
                if meta.family.eq_ignore_ascii_case(primary) {
                    return meta.family;
                }
            }
            primary
        }
    }
}

/// Checks whether `family` belongs to the embedded curated catalog.
pub fn find_embedded_font_meta(family: &str) -> Option<&'static EmbeddedFontMeta> {
    let canonical = resolve_family_name(family);
    EMBEDDED_CURATED_FONTS
        .iter()
        .find(|m| m.family.eq_ignore_ascii_case(canonical))
}

fn load_embedded_fonts_into_db(db: &mut cosmic_text::fontdb::Database) {
    for &bytes in EMBEDDED_FONT_BLOBS {
        db.load_font_source(Source::Binary(Arc::new(bytes)));
    }
}

fn load_windows_and_os_fonts_into_db(db: &mut cosmic_text::fontdb::Database) {
    let candidate_dirs = [
        PathBuf::from(r"C:\Windows\Fonts"),
        PathBuf::from("/usr/share/fonts"),
        PathBuf::from("/Library/Fonts"),
    ];
    // Note: load cambria.ttc BEFORE seguisym.ttf when available so DirectWrite fallback order
    // for symbols like U+2393 (⎓) and U+229D (⊝) matches Windows Edge.
    let ordered_files = [
        "arial.ttf",
        "arialbd.ttf",
        "ariali.ttf",
        "arialbi.ttf",
        "cour.ttf",
        "courbd.ttf",
        "couri.ttf",
        "courbi.ttf",
        "segoeui.ttf",
        "segoeuib.ttf",
        "segoeuii.ttf",
        "segoeuiz.ttf",
        "cambria.ttc",
        "seguisym.ttf",
        "tahoma.ttf",
        "tahomabd.ttf",
        "consola.ttf",
        "consolab.ttf",
        "times.ttf",
        "timesbd.ttf",
        "timesi.ttf",
        "timesbi.ttf",
    ];

    let mut loaded_any = false;
    for dir in &candidate_dirs {
        if !dir.exists() {
            continue;
        }
        for file in &ordered_files {
            let p = dir.join(file);
            if p.exists() {
                if let Ok(bytes) = std::fs::read(&p) {
                    db.load_font_data(bytes);
                    loaded_any = true;
                }
            }
        }
    }
    if !loaded_any {
        db.load_system_fonts();
    }
}

struct FontBackend {
    font_system: FontSystem,
    swash_cache: SwashCache,
}

impl FontBackend {
    fn empty() -> Self {
        let db = cosmic_text::fontdb::Database::new();
        Self {
            font_system: FontSystem::new_with_locale_and_db("pt-BR".to_string(), db),
            swash_cache: SwashCache::new(),
        }
    }

    fn embedded() -> Self {
        let mut db = cosmic_text::fontdb::Database::new();
        load_embedded_fonts_into_db(&mut db);
        Self {
            font_system: FontSystem::new_with_locale_and_db("pt-BR".to_string(), db),
            swash_cache: SwashCache::new(),
        }
    }

    fn system() -> Self {
        let mut db = cosmic_text::fontdb::Database::new();
        load_windows_and_os_fonts_into_db(&mut db);
        Self {
            font_system: FontSystem::new_with_locale_and_db("pt-BR".to_string(), db),
            swash_cache: SwashCache::new(),
        }
    }

    fn has_family(&self, family: &str) -> bool {
        self.font_system
            .db()
            .faces()
            .any(|f| f.families.iter().any(|(name, _)| name.eq_ignore_ascii_case(family)))
    }
}

/// Self-contained local font store backed by `cosmic-text` (`no network`).
///
/// Combines two isolated backends:
/// - **Embedded curated backend (25 Google Fonts, 49 TTFs, OFL-1.1 / Apache-2.0)**: independent of
///   the host OS and never mixed with system symbol fallbacks.
/// - **Windows/OS system backend** (`Arial`, `Courier New`, `Consolas`, `Segoe UI`, `Cambria`,
///   `Segoe UI Symbol`, etc.) when present on the OS, with explicit deterministic fallback and
///   warning/error reporting when unavailable.
pub struct FontStore {
    system: Option<FontBackend>,
    embedded: Option<FontBackend>,
}

impl Default for FontStore {
    fn default() -> Self {
        Self::from_system_fonts()
    }
}

impl FontStore {
    /// Creates an empty font store. Add fonts via [`FontStore::add_font_bytes`].
    pub fn empty() -> Self {
        Self {
            system: Some(FontBackend::empty()),
            embedded: None,
        }
    }

    /// Loads ONLY the 25 embedded curated Google Fonts (`49` TTFs, OFL-1.1 / Apache-2.0).
    /// Produces 100% machine-independent rendering for curated fonts and deterministic fallbacks.
    pub fn embedded_only() -> Self {
        Self {
            system: None,
            embedded: Some(FontBackend::embedded()),
        }
    }

    /// Loads ONLY host OS system fonts (no embedded Google Fonts).
    pub fn system_only() -> Self {
        Self {
            system: Some(FontBackend::system()),
            embedded: None,
        }
    }

    /// Loads Windows/OS system fonts (`Arial`, `Courier New`, `Segoe UI`, `Cambria`,
    /// `Segoe UI Symbol`, `Tahoma`, `Consolas`, `Times New Roman`) PLUS all 25 embedded curated
    /// Google Fonts (`49` TTFs) in isolated backends so fallback glyphs do not interfere.
    pub fn from_system_fonts() -> Self {
        Self {
            system: Some(FontBackend::system()),
            embedded: Some(FontBackend::embedded()),
        }
    }

    pub fn add_font_bytes(&mut self, bytes: Vec<u8>) {
        let backend = self.system.get_or_insert_with(FontBackend::empty);
        backend.font_system.db_mut().load_font_data(bytes);
    }

    pub fn font_system_mut(&mut self) -> &mut FontSystem {
        if let Some(ref mut sys) = self.system {
            return &mut sys.font_system;
        }
        if let Some(ref mut emb) = self.embedded {
            return &mut emb.font_system;
        }
        &mut self.system.get_or_insert_with(FontBackend::empty).font_system
    }

    pub(crate) fn split_mut_for_family(
        &mut self,
        resolved_family: &str,
    ) -> (&mut FontSystem, &mut SwashCache) {
        let use_embedded = self
            .embedded
            .as_ref()
            .is_some_and(|b| find_embedded_font_meta(resolved_family).is_some() && b.has_family(resolved_family));
        if use_embedded {
            if let Some(ref mut emb) = self.embedded {
                return (&mut emb.font_system, &mut emb.swash_cache);
            }
        }
        let use_system = self
            .system
            .as_ref()
            .is_some_and(|b| b.has_family(resolved_family));
        if use_system {
            if let Some(ref mut sys) = self.system {
                return (&mut sys.font_system, &mut sys.swash_cache);
            }
        }
        if let Some(ref mut emb) = self.embedded {
            return (&mut emb.font_system, &mut emb.swash_cache);
        }
        let sys = self.system.get_or_insert_with(FontBackend::empty);
        (&mut sys.font_system, &mut sys.swash_cache)
    }

    pub(crate) fn font_system_for_family_mut(&mut self, resolved_family: &str) -> &mut FontSystem {
        self.split_mut_for_family(resolved_family).0
    }

    /// Returns `true` if a font face with the given family name is loaded in this store.
    pub fn has_family(&self, family: &str) -> bool {
        self.embedded
            .as_ref()
            .is_some_and(|b| b.has_family(family))
            || self.system.as_ref().is_some_and(|b| b.has_family(family))
    }

    fn source_kind_for_loaded_family(&self, canonical: &str) -> Option<FontSourceKind> {
        if find_embedded_font_meta(canonical).is_some()
            && self
                .embedded
                .as_ref()
                .is_some_and(|b| b.has_family(canonical))
        {
            return Some(FontSourceKind::EmbeddedCurated);
        }
        if self.system.as_ref().is_some_and(|b| b.has_family(canonical)) {
            return Some(FontSourceKind::System);
        }
        if self
            .embedded
            .as_ref()
            .is_some_and(|b| b.has_family(canonical))
        {
            return Some(FontSourceKind::EmbeddedCurated);
        }
        None
    }

    /// Resolves `family` to a concrete loaded family name, classifying whether it came from
    /// embedded curated assets, host OS system fonts, or a deterministic fallback.
    pub fn resolve_font_status(&self, family: &str) -> FontResolutionReport {
        let canonical = resolve_family_name(family);
        if let Some(source_kind) = self.source_kind_for_loaded_family(canonical) {
            return FontResolutionReport {
                requested_family: family.to_string(),
                resolved_family: canonical.to_string(),
                source_kind,
                warning: None,
            };
        }

        // Check secondary CSS fallbacks in comma-separated list first (e.g. "'Missing', 'Roboto', sans-serif")
        for candidate_raw in family.split(',').skip(1) {
            let cand = resolve_family_name(candidate_raw);
            if self.has_family(cand) {
                return FontResolutionReport {
                    requested_family: family.to_string(),
                    resolved_family: cand.to_string(),
                    source_kind: FontSourceKind::DeterministicFallback,
                    warning: Some(format!(
                        "Fonte '{canonical}' ausente no sistema; fallback determinístico para '{cand}'."
                    )),
                };
            }
        }

        // Ordered deterministic fallback chain depending on family class
        let lower = family.to_ascii_lowercase();
        let candidates: &[&str] = if canonical == "Consolas"
            || canonical == "Courier New"
            || lower.contains("mono")
            || lower.contains("courier")
        {
            &[
                "Courier New",
                "Courier Prime",
                "JetBrains Mono",
                "Roboto Mono",
                "Inter",
            ]
        } else if canonical == "Times New Roman" || lower.contains("serif") || lower.contains("georgia")
        {
            &["Times New Roman", "Lora", "Merriweather", "Inter"]
        } else if lower.contains("cursive") {
            &["Caveat", "Pacifico", "Inter"]
        } else {
            &["Arial", "Inter", "Roboto"]
        };

        for &fb in candidates {
            if self.has_family(fb) {
                return FontResolutionReport {
                    requested_family: family.to_string(),
                    resolved_family: fb.to_string(),
                    source_kind: FontSourceKind::DeterministicFallback,
                    warning: Some(format!(
                        "Fonte '{canonical}' ausente no sistema/repositório; fallback determinístico para '{fb}'."
                    )),
                };
            }
        }

        // Absolute last resort: first loaded family in DB (deterministic order) or canonical itself
        let first_loaded = self
            .system
            .as_ref()
            .and_then(|b| b.font_system.db().faces().next())
            .or_else(|| {
                self.embedded
                    .as_ref()
                    .and_then(|b| b.font_system.db().faces().next())
            })
            .and_then(|f| f.families.first().map(|(n, _)| n.clone()));
        let fallback_name = first_loaded.unwrap_or_else(|| canonical.to_string());
        FontResolutionReport {
            requested_family: family.to_string(),
            resolved_family: fallback_name.clone(),
            source_kind: FontSourceKind::DeterministicFallback,
            warning: Some(format!(
                "Fonte '{canonical}' ausente e nenhuma fonte padrão disponível; usando '{fallback_name}'."
            )),
        }
    }

    /// Resolves `family` enforcing `behavior`, returning [`LabelError::MissingFont`] when
    /// `behavior == MissingFontBehavior::Error` and the requested primary font is absent.
    pub fn resolve_font_checked(
        &self,
        family: &str,
        behavior: MissingFontBehavior,
    ) -> Result<FontResolutionReport> {
        let report = self.resolve_font_status(family);
        if behavior == MissingFontBehavior::Error
            && report.source_kind == FontSourceKind::DeterministicFallback
        {
            let msg = report.warning.unwrap_or_else(|| {
                format!("Fonte '{}' indisponível.", resolve_family_name(family))
            });
            return Err(LabelError::MissingFont(msg));
        }
        Ok(report)
    }
}
