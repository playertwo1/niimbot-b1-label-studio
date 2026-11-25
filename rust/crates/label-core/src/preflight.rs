use crate::geometry::{get_profile_by_id, prepare_bitmap_for_b1, B1PrepareOptions, Bitmap1Bit};
use crate::model::LabelPrintDirection;
use serde_json::Value;

pub const SMALL_TEXT_WARNING: &str =
    "Texto abaixo de 16 px pode perder legibilidade; aumente a fonte.";
pub const CROP_WARNING: &str =
    "Arte fora da janela útil de 384 pontos será cortada; reposicione.";
pub const FINE_DETAIL_WARNING: &str =
    "Possível traço de 1 ponto no ícone (heurística); confira em 1:1 e engrosse.";
pub const CALIBRATION_WARNING: &str =
    "Perfil 50×30 sem calibração no papel; confira o offset após a grade.";

#[derive(Debug, Clone)]
pub struct PrintPreflightOptions<'a> {
    pub canvas_json: Option<&'a str>,
    pub bitmap: Option<&'a Bitmap1Bit>,
    pub print_direction: LabelPrintDirection,
    pub profile_id: &'a str,
}

#[derive(Debug, Clone, Copy)]
struct Bounds {
    left: usize,
    top: usize,
    right: usize,
    bottom: usize,
}

fn parse_canvas_node_objects(canvas_json: Option<&str>) -> Vec<serde_json::Map<String, Value>> {
    let Some(raw) = canvas_json else {
        return Vec::new();
    };
    if raw.is_empty() {
        return Vec::new();
    }
    let Ok(parsed) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    match parsed {
        Value::Array(arr) => arr
            .into_iter()
            .filter_map(|v| v.as_object().cloned())
            .collect(),
        Value::Object(mut obj) => match obj.remove("nodes") {
            Some(Value::Array(arr)) => arr
                .into_iter()
                .filter_map(|v| v.as_object().cloned())
                .collect(),
            _ => Vec::new(),
        },
        _ => Vec::new(),
    }
}

fn has_black_pixels_in_cropped_area(
    bitmap: &Bitmap1Bit,
    print_direction: LabelPrintDirection,
) -> bool {
    let Ok(prepared) =
        prepare_bitmap_for_b1(bitmap, print_direction, B1PrepareOptions::default())
    else {
        return false;
    };

    let (source_transverse, prepared_transverse) = match print_direction {
        LabelPrintDirection::Top => (bitmap.width, prepared.width),
        LabelPrintDirection::Left => (bitmap.height, prepared.height),
    };
    if source_transverse <= prepared_transverse {
        return false;
    }
    let crop_start = ((source_transverse - prepared_transverse) / 2) as usize;
    let crop_end = crop_start + prepared_transverse as usize;
    let w = bitmap.width as usize;
    let h = bitmap.height as usize;

    if print_direction == LabelPrintDirection::Top {
        for y in 0..h {
            for x in 0..w {
                if (x < crop_start || x >= crop_end) && bitmap.data[y * w + x] < 128 {
                    return true;
                }
            }
        }
    } else {
        for y in 0..h {
            if y < crop_start || y >= crop_end {
                for x in 0..w {
                    if bitmap.data[y * w + x] < 128 {
                        return true;
                    }
                }
            }
        }
    }
    false
}

fn get_image_bounds(
    node: &serde_json::Map<String, Value>,
    canvas_width: u32,
    canvas_height: u32,
) -> Option<Bounds> {
    let x = node.get("x").and_then(Value::as_f64)?;
    let y = node.get("y").and_then(Value::as_f64)?;
    let width = node.get("width").and_then(Value::as_f64)?;
    let height = node.get("height").and_then(Value::as_f64)?;
    let rotation = match node.get("rotation") {
        None => 0.0,
        Some(v) => v.as_f64()?,
    };
    if ![x, y, width, height, rotation]
        .iter()
        .all(|v| v.is_finite())
        || width <= 0.0
        || height <= 0.0
    {
        return None;
    }

    let rad = rotation * std::f64::consts::PI / 180.0;
    let cos = rad.cos();
    let sin = rad.sin();
    let local_corners = [(0.0, 0.0), (width, 0.0), (width, height), (0.0, height)];
    let mut min_x = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_y = f64::NEG_INFINITY;

    for (lx, ly) in local_corners {
        let gx = x + lx * cos - ly * sin;
        let gy = y + lx * sin + ly * cos;
        min_x = min_x.min(gx);
        max_x = max_x.max(gx);
        min_y = min_y.min(gy);
        max_y = max_y.max(gy);
    }

    let left = min_x.floor().max(0.0) as isize;
    let top = min_y.floor().max(0.0) as isize;
    let right = (max_x.ceil() as isize - 1).min(canvas_width as isize - 1);
    let bottom = (max_y.ceil() as isize - 1).min(canvas_height as isize - 1);

    if left <= right && top <= bottom {
        Some(Bounds {
            left: left as usize,
            top: top as usize,
            right: right as usize,
            bottom: bottom as usize,
        })
    } else {
        None
    }
}

fn has_likely_one_dot_stroke(bitmap: &Bitmap1Bit, bounds: Bounds) -> bool {
    let w = bitmap.width as usize;
    let is_black = |x: isize, y: isize| -> bool {
        x >= bounds.left as isize
            && x <= bounds.right as isize
            && y >= bounds.top as isize
            && y <= bounds.bottom as isize
            && bitmap.data[(y as usize) * w + (x as usize)] < 128
    };

    const DIRECTIONS: [(isize, isize, isize, isize); 4] = [
        (1, 0, 0, 1),
        (0, 1, 1, 0),
        (1, 1, 1, -1),
        (-1, 1, 1, 1),
    ];

    for (dx, dy, px, py) in DIRECTIONS {
        for y in bounds.top..=bounds.bottom {
            for x in bounds.left..=bounds.right {
                let xi = x as isize;
                let yi = y as isize;
                if !is_black(xi, yi) || is_black(xi - dx, yi - dy) {
                    continue;
                }

                let mut run = Vec::new();
                let mut rx = xi;
                let mut ry = yi;
                while is_black(rx, ry) {
                    run.push((rx, ry));
                    rx += dx;
                    ry += dy;
                }
                if run.len() < 5 {
                    continue;
                }
                let remains_one_dot = run
                    .iter()
                    .all(|&(cx, cy)| !is_black(cx + px, cy + py) && !is_black(cx - px, cy - py));
                if remains_one_dot {
                    return true;
                }
            }
        }
    }
    false
}

/// Evaluates print preflight warnings matching `frontend/src/lib/print-preflight.ts`.
pub fn get_print_preflight_warnings(options: &PrintPreflightOptions<'_>) -> Vec<&'static str> {
    let mut warnings = Vec::new();
    let nodes = parse_canvas_node_objects(options.canvas_json);

    if let Some(bitmap) = options.bitmap {
        if has_black_pixels_in_cropped_area(bitmap, options.print_direction) {
            warnings.push(CROP_WARNING);
        }
    }

    if nodes.iter().any(|node| {
        node.get("type").and_then(Value::as_str) == Some("text")
            && node
                .get("fontSize")
                .and_then(Value::as_f64)
                .is_some_and(|fs| fs.is_finite() && fs < 16.0)
    }) {
        warnings.push(SMALL_TEXT_WARNING);
    }

    if let Some(bitmap) = options.bitmap {
        if nodes.iter().any(|node| {
            let is_img = node.get("type").and_then(Value::as_str) == Some("image");
            let is_icon = node
                .get("compositionIcon")
                .and_then(Value::as_bool)
                == Some(true)
                || node.get("iconGeneration").is_some_and(Value::is_object)
                || node.get("b1Preparation").is_some_and(Value::is_object);
            if !is_img || !is_icon {
                return false;
            }
            get_image_bounds(node, bitmap.width, bitmap.height)
                .is_some_and(|bounds| has_likely_one_dot_stroke(bitmap, bounds))
        }) {
            warnings.push(FINE_DETAIL_WARNING);
        }
    }

    let profile = get_profile_by_id(options.profile_id);
    if options.profile_id == "simple-50x30" && profile.calibration.is_none() {
        warnings.push(CALIBRATION_WARNING);
    }

    warnings
}
