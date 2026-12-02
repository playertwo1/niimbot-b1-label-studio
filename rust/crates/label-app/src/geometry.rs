//! Canvas node geometry, hit testing, bounding boxes, and visibility/lock metadata.

use label_core::model::CanvasNode;
use label_core::MAX_COORD_ABS;
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Vec2 {
    pub x: f32,
    pub y: f32,
}

impl Vec2 {
    pub const ZERO: Self = Self { x: 0.0, y: 0.0 };

    pub fn new(x: f32, y: f32) -> Self {
        Self { x, y }
    }

    pub fn distance(self, other: Self) -> f32 {
        let dx = self.x - other.x;
        let dy = self.y - other.y;
        (dx * dx + dy * dy).sqrt()
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BBox {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AlignDirection {
    Left,
    CenterH,
    Right,
    Top,
    MiddleV,
    Bottom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DistributeDirection {
    Horizontal,
    Vertical,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AlignDocDirection {
    Left,
    CenterH,
    Right,
    Top,
    MiddleV,
    Bottom,
}

pub fn node_id(node: &CanvasNode) -> &str {
    match node {
        CanvasNode::Text { id, .. }
        | CanvasNode::Rect { id, .. }
        | CanvasNode::Circle { id, .. }
        | CanvasNode::Line { id, .. }
        | CanvasNode::Image { id, .. }
        | CanvasNode::Qr { id, .. }
        | CanvasNode::Barcode { id, .. } => id,
    }
}

pub fn set_node_id(node: &mut CanvasNode, new_id: String) {
    match node {
        CanvasNode::Text { id, .. }
        | CanvasNode::Rect { id, .. }
        | CanvasNode::Circle { id, .. }
        | CanvasNode::Line { id, .. }
        | CanvasNode::Image { id, .. }
        | CanvasNode::Qr { id, .. }
        | CanvasNode::Barcode { id, .. } => *id = new_id,
    }
}

pub fn node_xy(node: &CanvasNode) -> (f64, f64) {
    match node {
        CanvasNode::Text { x, y, .. }
        | CanvasNode::Rect { x, y, .. }
        | CanvasNode::Circle { x, y, .. }
        | CanvasNode::Line { x, y, .. }
        | CanvasNode::Image { x, y, .. }
        | CanvasNode::Qr { x, y, .. }
        | CanvasNode::Barcode { x, y, .. } => (*x, *y),
    }
}

/// Clamps a coordinate to `[-MAX_COORD_ABS, MAX_COORD_ABS]`, mapping non-finite values to `0.0`.
pub fn clamp_coord(v: f64) -> f64 {
    if v.is_finite() {
        v.clamp(-MAX_COORD_ABS, MAX_COORD_ABS)
    } else {
        0.0
    }
}

/// Clamps all coordinates (`x`, `y`, and `Line.points`) of `node` to `label-core::MAX_COORD_ABS`.
pub fn clamp_node_coords(node: &mut CanvasNode) {
    match node {
        CanvasNode::Text { x, y, .. }
        | CanvasNode::Rect { x, y, .. }
        | CanvasNode::Circle { x, y, .. }
        | CanvasNode::Image { x, y, .. }
        | CanvasNode::Qr { x, y, .. }
        | CanvasNode::Barcode { x, y, .. } => {
            *x = clamp_coord(*x);
            *y = clamp_coord(*y);
        }
        CanvasNode::Line { x, y, points, .. } => {
            *x = clamp_coord(*x);
            *y = clamp_coord(*y);
            for pt in points.iter_mut() {
                *pt = clamp_coord(*pt);
            }
        }
    }
}

pub fn set_node_xy(node: &mut CanvasNode, nx: f64, ny: f64) {
    let cx = clamp_coord(nx);
    let cy = clamp_coord(ny);
    match node {
        CanvasNode::Text { x, y, .. }
        | CanvasNode::Rect { x, y, .. }
        | CanvasNode::Circle { x, y, .. }
        | CanvasNode::Line { x, y, .. }
        | CanvasNode::Image { x, y, .. }
        | CanvasNode::Qr { x, y, .. }
        | CanvasNode::Barcode { x, y, .. } => {
            *x = cx;
            *y = cy;
        }
    }
}

pub fn node_rotation(node: &CanvasNode) -> f64 {
    match node {
        CanvasNode::Text { rotation, .. }
        | CanvasNode::Rect { rotation, .. }
        | CanvasNode::Circle { rotation, .. }
        | CanvasNode::Line { rotation, .. }
        | CanvasNode::Image { rotation, .. }
        | CanvasNode::Qr { rotation, .. }
        | CanvasNode::Barcode { rotation, .. } => *rotation,
    }
}

pub fn set_node_rotation(node: &mut CanvasNode, rot: f64) {
    match node {
        CanvasNode::Text { rotation, .. }
        | CanvasNode::Rect { rotation, .. }
        | CanvasNode::Circle { rotation, .. }
        | CanvasNode::Line { rotation, .. }
        | CanvasNode::Image { rotation, .. }
        | CanvasNode::Qr { rotation, .. }
        | CanvasNode::Barcode { rotation, .. } => *rotation = rot,
    }
}

fn node_extra(node: &CanvasNode) -> &std::collections::BTreeMap<String, Value> {
    match node {
        CanvasNode::Text { extra, .. }
        | CanvasNode::Rect { extra, .. }
        | CanvasNode::Circle { extra, .. }
        | CanvasNode::Line { extra, .. }
        | CanvasNode::Image { extra, .. }
        | CanvasNode::Qr { extra, .. }
        | CanvasNode::Barcode { extra, .. } => extra,
    }
}

fn node_extra_mut(node: &mut CanvasNode) -> &mut std::collections::BTreeMap<String, Value> {
    match node {
        CanvasNode::Text { extra, .. }
        | CanvasNode::Rect { extra, .. }
        | CanvasNode::Circle { extra, .. }
        | CanvasNode::Line { extra, .. }
        | CanvasNode::Image { extra, .. }
        | CanvasNode::Qr { extra, .. }
        | CanvasNode::Barcode { extra, .. } => extra,
    }
}

/// Returns `true` unless `extra["visible"]` is explicitly `false`.
pub fn is_node_visible(node: &CanvasNode) -> bool {
    !matches!(node_extra(node).get("visible"), Some(Value::Bool(false)))
}

pub fn set_node_visible(node: &mut CanvasNode, visible: bool) {
    let extra = node_extra_mut(node);
    if visible {
        extra.remove("visible");
    } else {
        extra.insert("visible".to_string(), Value::Bool(false));
    }
}

/// Returns `true` when `extra["locked"]` is explicitly `true`.
pub fn is_node_locked(node: &CanvasNode) -> bool {
    matches!(node_extra(node).get("locked"), Some(Value::Bool(true)))
}

pub fn set_node_locked(node: &mut CanvasNode, locked: bool) {
    let extra = node_extra_mut(node);
    if locked {
        extra.insert("locked".to_string(), Value::Bool(true));
    } else {
        extra.remove("locked");
    }
}

/// Estimates text box height when `height` is not explicitly set.
pub fn estimate_text_height(text: &str, width: f64, font_size: f64, height: Option<f64>) -> f64 {
    if let Some(h) = height {
        if h > 0.0 {
            return h;
        }
    }
    let fs = font_size.max(8.0);
    let w = width.max(16.0);
    let approx_char_w = (fs * 0.55).max(4.0);
    let chars_per_line = (w / approx_char_w).floor().max(1.0) as usize;
    let mut lines = 0usize;
    for raw_line in text.split('\n') {
        let count = raw_line.chars().count().max(1);
        lines += count.div_ceil(chars_per_line);
    }
    (lines.max(1) as f64) * fs * 1.15
}

/// Local box `(min_x, min_y, width, height)` in the node's own unrotated coordinate frame
/// centered on its rotation pivot `(x, y)` (matching `label-core::render`).
pub fn node_local_frame(node: &CanvasNode) -> (f32, f32, f32, f32) {
    match node {
        CanvasNode::Text {
            width,
            height,
            text,
            font_size,
            ..
        } => {
            let h = estimate_text_height(text, *width, *font_size, *height);
            (0.0, 0.0, (*width as f32).max(16.0), (h as f32).max(12.0))
        }
        CanvasNode::Rect { width, height, .. }
        | CanvasNode::Image { width, height, .. }
        | CanvasNode::Qr { width, height, .. }
        | CanvasNode::Barcode { width, height, .. } => {
            (0.0, 0.0, (*width as f32).max(4.0), (*height as f32).max(4.0))
        }
        CanvasNode::Circle {
            radius_x, radius_y, ..
        } => {
            let rx = (*radius_x as f32).max(2.0);
            let ry = (*radius_y as f32).max(2.0);
            (-rx, -ry, rx * 2.0, ry * 2.0)
        }
        CanvasNode::Line { points, .. } => {
            if points.len() < 4 {
                return (0.0, -4.0, 40.0, 8.0);
            }
            let mut min_x = f32::INFINITY;
            let mut max_x = f32::NEG_INFINITY;
            let mut min_y = f32::INFINITY;
            let mut max_y = f32::NEG_INFINITY;
            for pair in points.as_chunks::<2>().0 {
                let px = pair[0] as f32;
                let py = pair[1] as f32;
                min_x = min_x.min(px);
                max_x = max_x.max(px);
                min_y = min_y.min(py);
                max_y = max_y.max(py);
            }
            let pad = 4.0;
            let w = (max_x - min_x).max(8.0);
            let h = (max_y - min_y).max(8.0);
            (
                min_x,
                if max_y - min_y < 4.0 {
                    min_y - pad
                } else {
                    min_y
                },
                w,
                if max_y - min_y < 4.0 { h.max(pad * 2.0) } else { h },
            )
        }
    }
}

pub fn local_to_canvas(node: &CanvasNode, lx: f32, ly: f32) -> Vec2 {
    let (ox, oy) = node_xy(node);
    let rad = (node_rotation(node) as f32).to_radians();
    let (sin, cos) = rad.sin_cos();
    Vec2::new(
        ox as f32 + lx * cos - ly * sin,
        oy as f32 + lx * sin + ly * cos,
    )
}

pub fn canvas_to_local(node: &CanvasNode, p: Vec2) -> Vec2 {
    let (ox, oy) = node_xy(node);
    let rad = -(node_rotation(node) as f32).to_radians();
    let (sin, cos) = rad.sin_cos();
    let dx = p.x - ox as f32;
    let dy = p.y - oy as f32;
    Vec2::new(dx * cos - dy * sin, dx * sin + dy * cos)
}

pub fn node_corners_canvas(node: &CanvasNode) -> [Vec2; 4] {
    let (lx, ly, lw, lh) = node_local_frame(node);
    [
        local_to_canvas(node, lx, ly),
        local_to_canvas(node, lx + lw, ly),
        local_to_canvas(node, lx + lw, ly + lh),
        local_to_canvas(node, lx, ly + lh),
    ]
}

pub fn node_center_canvas(node: &CanvasNode) -> Vec2 {
    let (lx, ly, lw, lh) = node_local_frame(node);
    local_to_canvas(node, lx + lw * 0.5, ly + lh * 0.5)
}

pub fn node_resize_handle_canvas(node: &CanvasNode) -> Vec2 {
    let (lx, ly, lw, lh) = node_local_frame(node);
    local_to_canvas(node, lx + lw, ly + lh)
}

pub fn node_rotate_handle_canvas(node: &CanvasNode) -> Vec2 {
    let (lx, ly, lw, _) = node_local_frame(node);
    local_to_canvas(node, lx + lw * 0.5, ly - 20.0)
}

pub fn node_rotate_stem_base_canvas(node: &CanvasNode) -> Vec2 {
    let (lx, ly, lw, _) = node_local_frame(node);
    local_to_canvas(node, lx + lw * 0.5, ly)
}

pub fn node_contains_canvas(node: &CanvasNode, p: Vec2) -> bool {
    let lp = canvas_to_local(node, p);
    let (lx, ly, lw, lh) = node_local_frame(node);
    let hit_pad = 3.0;
    lp.x >= lx - hit_pad
        && lp.x <= lx + lw + hit_pad
        && lp.y >= ly - hit_pad
        && lp.y <= ly + lh + hit_pad
}

/// Axis-aligned bounding box in canvas coordinates (matching `getNodeBBox` in `LabelCanvas.tsx`).
pub fn get_node_bbox(node: &CanvasNode) -> BBox {
    match node {
        CanvasNode::Text {
            x,
            y,
            width,
            height,
            text,
            font_size,
            ..
        } => BBox {
            x: *x,
            y: *y,
            width: *width,
            height: estimate_text_height(text, *width, *font_size, *height),
        },
        CanvasNode::Rect {
            x,
            y,
            width,
            height,
            ..
        }
        | CanvasNode::Image {
            x,
            y,
            width,
            height,
            ..
        }
        | CanvasNode::Qr {
            x,
            y,
            width,
            height,
            ..
        }
        | CanvasNode::Barcode {
            x,
            y,
            width,
            height,
            ..
        } => BBox {
            x: *x,
            y: *y,
            width: *width,
            height: *height,
        },
        CanvasNode::Circle {
            x,
            y,
            radius_x,
            radius_y,
            ..
        } => BBox {
            x: *x - *radius_x,
            y: *y - *radius_y,
            width: *radius_x * 2.0,
            height: *radius_y * 2.0,
        },
        CanvasNode::Line { x, y, points, .. } => {
            if points.len() < 2 {
                return BBox {
                    x: *x,
                    y: *y,
                    width: 0.0,
                    height: 0.0,
                };
            }
            let mut min_x = f64::INFINITY;
            let mut max_x = f64::NEG_INFINITY;
            let mut min_y = f64::INFINITY;
            let mut max_y = f64::NEG_INFINITY;
            for pair in points.as_chunks::<2>().0 {
                let px = *x + pair[0];
                let py = *y + pair[1];
                min_x = min_x.min(px);
                max_x = max_x.max(px);
                min_y = min_y.min(py);
                max_y = max_y.max(py);
            }
            BBox {
                x: min_x,
                y: min_y,
                width: max_x - min_x,
                height: max_y - min_y,
            }
        }
    }
}

pub fn set_node_bbox_x(node: &mut CanvasNode, new_x: f64) {
    let bbox = get_node_bbox(node);
    let dx = new_x - bbox.x;
    let (x, y) = node_xy(node);
    set_node_xy(node, x + dx, y);
}

pub fn set_node_bbox_y(node: &mut CanvasNode, new_y: f64) {
    let bbox = get_node_bbox(node);
    let dy = new_y - bbox.y;
    let (x, y) = node_xy(node);
    set_node_xy(node, x, y + dy);
}

pub fn node_display_label(node: &CanvasNode) -> String {
    match node {
        CanvasNode::Text { text, .. } => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                "Texto".to_string()
            } else if trimmed.chars().count() > 22 {
                let prefix: String = trimmed.chars().take(22).collect();
                format!("{prefix}…")
            } else {
                trimmed.to_string()
            }
        }
        CanvasNode::Rect { .. } => "Retângulo".to_string(),
        CanvasNode::Circle { .. } => "Elipse".to_string(),
        CanvasNode::Line { .. } => "Linha".to_string(),
        CanvasNode::Image { .. } => "Imagem / Ícone".to_string(),
        CanvasNode::Qr { content, .. } => {
            if content.trim().is_empty() {
                "QR Code".to_string()
            } else {
                let prefix: String = content.trim().chars().take(18).collect();
                format!("QR: {prefix}")
            }
        }
        CanvasNode::Barcode { content, .. } => {
            if content.trim().is_empty() {
                "Código de Barras".to_string()
            } else {
                let prefix: String = content.trim().chars().take(18).collect();
                format!("Cód: {prefix}")
            }
        }
    }
}
