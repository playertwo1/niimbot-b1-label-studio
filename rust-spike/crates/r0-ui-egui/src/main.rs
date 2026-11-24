use eframe::egui;
use eframe::egui::epaint::{PathShape, TextShape};
use eframe::egui::{Color32, CornerRadius, FontId, Pos2, Rect, Sense, Stroke, StrokeKind, Vec2};

const CANVAS_W: f32 = 400.0;
const CANVAS_H: f32 = 240.0;
const PX_PER_MM: f32 = 8.0;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum ItemKind {
    Rect,
    Text,
}

#[derive(Clone, Debug)]
struct CanvasItem {
    id: usize,
    kind: ItemKind,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    angle_deg: f32,
    text: String,
    font_size: f32,
}

impl CanvasItem {
    fn center(&self) -> Pos2 {
        Pos2::new(self.x + self.w * 0.5, self.y + self.h * 0.5)
    }

    fn local_to_canvas(&self, lx: f32, ly: f32) -> Pos2 {
        let c = self.center();
        let rad = self.angle_deg.to_radians();
        let (sin, cos) = rad.sin_cos();
        let dx = lx - self.w * 0.5;
        let dy = ly - self.h * 0.5;
        Pos2::new(c.x + dx * cos - dy * sin, c.y + dx * sin + dy * cos)
    }

    fn canvas_to_local(&self, p: Pos2) -> Pos2 {
        let c = self.center();
        let rad = -self.angle_deg.to_radians();
        let (sin, cos) = rad.sin_cos();
        let dx = p.x - c.x;
        let dy = p.y - c.y;
        Pos2::new(
            self.w * 0.5 + dx * cos - dy * sin,
            self.h * 0.5 + dx * sin + dy * cos,
        )
    }

    fn corners_canvas(&self) -> [Pos2; 4] {
        [
            self.local_to_canvas(0.0, 0.0),
            self.local_to_canvas(self.w, 0.0),
            self.local_to_canvas(self.w, self.h),
            self.local_to_canvas(0.0, self.h),
        ]
    }

    fn resize_handle_canvas(&self) -> Pos2 {
        self.local_to_canvas(self.w, self.h)
    }

    fn rotate_handle_canvas(&self) -> Pos2 {
        self.local_to_canvas(self.w * 0.5, -22.0)
    }

    fn contains_canvas(&self, p: Pos2) -> bool {
        let lp = self.canvas_to_local(p);
        lp.x >= 0.0 && lp.x <= self.w && lp.y >= 0.0 && lp.y <= self.h
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum DragMode {
    Move { offset_x: i32, offset_y: i32 },
    Resize,
    Rotate,
}

struct AppState {
    items: Vec<CanvasItem>,
    selected: Option<usize>,
    drag: Option<(usize, DragMode)>,
    drag_start_item: Option<CanvasItem>,
    drag_start_pointer: Pos2,
    zoom: f32,
    inline_edit: bool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            items: vec![
                CanvasItem {
                    id: 1,
                    kind: ItemKind::Rect,
                    x: 28.0,
                    y: 28.0,
                    w: 120.0,
                    h: 64.0,
                    angle_deg: 0.0,
                    text: String::new(),
                    font_size: 16.0,
                },
                CanvasItem {
                    id: 2,
                    kind: ItemKind::Text,
                    x: 56.0,
                    y: 120.0,
                    w: 288.0,
                    h: 60.0,
                    angle_deg: -6.0,
                    text: "Atenção: Café & Maçã".into(),
                    font_size: 24.0,
                },
            ],
            selected: Some(1),
            drag: None,
            drag_start_item: None,
            drag_start_pointer: Pos2::ZERO,
            zoom: 1.5,
            inline_edit: false,
        }
    }
}

impl AppState {
    fn handle_pointer(&mut self, pos: Pos2, pressed: bool, down: bool, double_clicked: bool) {
        if double_clicked {
            for (idx, it) in self.items.iter().enumerate().rev() {
                if it.kind == ItemKind::Text && it.contains_canvas(pos) {
                    self.selected = Some(idx);
                    self.inline_edit = true;
                    return;
                }
            }
        }

        if pressed {
            // Check handles of selected item first
            if let Some(sel) = self.selected {
                if let Some(it) = self.items.get(sel) {
                    if pos.distance(it.rotate_handle_canvas()) <= 10.0 {
                        self.drag = Some((sel, DragMode::Rotate));
                        self.drag_start_item = Some(it.clone());
                        self.drag_start_pointer = pos;
                        return;
                    }
                    if pos.distance(it.resize_handle_canvas()) <= 10.0 {
                        self.drag = Some((sel, DragMode::Resize));
                        self.drag_start_item = Some(it.clone());
                        self.drag_start_pointer = pos;
                        return;
                    }
                }
            }
            // Hit test items top-to-bottom
            self.selected = None;
            self.inline_edit = false;
            for (idx, it) in self.items.iter().enumerate().rev() {
                if it.contains_canvas(pos) {
                    self.selected = Some(idx);
                    self.drag = Some((
                        idx,
                        DragMode::Move {
                            offset_x: (pos.x - it.x).round() as i32,
                            offset_y: (pos.y - it.y).round() as i32,
                        },
                    ));
                    self.drag_start_item = Some(it.clone());
                    self.drag_start_pointer = pos;
                    break;
                }
            }
        } else if down {
            if let (Some((idx, mode)), Some(start_it)) = (self.drag, &self.drag_start_item) {
                if let Some(it) = self.items.get_mut(idx) {
                    match mode {
                        DragMode::Move { .. } => {
                            let delta = pos - self.drag_start_pointer;
                            it.x = (start_it.x + delta.x).clamp(-50.0, CANVAS_W);
                            it.y = (start_it.y + delta.y).clamp(-50.0, CANVAS_H);
                        }
                        DragMode::Resize => {
                            let local = start_it.canvas_to_local(pos);
                            it.w = local.x.max(24.0);
                            it.h = local.y.max(20.0);
                        }
                        DragMode::Rotate => {
                            let c = start_it.center();
                            let angle = (pos.y - c.y).atan2(pos.x - c.x).to_degrees() + 90.0;
                            it.angle_deg = angle;
                        }
                    }
                }
            }
        } else {
            self.drag = None;
            self.drag_start_item = None;
        }
    }
}

struct EguiSpikeApp {
    state: AppState,
}

impl Default for EguiSpikeApp {
    fn default() -> Self {
        Self {
            state: AppState::default(),
        }
    }
}

impl eframe::App for EguiSpikeApp {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        ctx.set_visuals(egui::Visuals::dark());

        egui::Panel::left("inspector").default_size(260.0).show_inside(ui, |ui| {
            ui.heading("NIIMBOT B1 — egui Spike");
            ui.label("50x30 mm (400x240 px @ 8 px/mm)");
            ui.add(egui::Slider::new(&mut self.state.zoom, 0.75..=2.5).text("Zoom"));
            ui.separator();

            if let Some(sel) = self.state.selected {
                if let Some(it) = self.state.items.get_mut(sel) {
                    ui.label(format!("Item #{} ({:?})", it.id, it.kind));
                    ui.horizontal(|ui| {
                        ui.label("X:");
                        ui.add(egui::DragValue::new(&mut it.x).speed(1.0));
                        ui.label("Y:");
                        ui.add(egui::DragValue::new(&mut it.y).speed(1.0));
                    });
                    ui.horizontal(|ui| {
                        ui.label("W:");
                        ui.add(egui::DragValue::new(&mut it.w).range(20.0..=400.0));
                        ui.label("H:");
                        ui.add(egui::DragValue::new(&mut it.h).range(16.0..=240.0));
                    });
                    ui.add(egui::Slider::new(&mut it.angle_deg, -180.0..=180.0).text("Rotação (°)"));
                    if it.kind == ItemKind::Text {
                        ui.label("Texto (UTF-8 / IME):");
                        ui.text_edit_multiline(&mut it.text);
                        ui.add(egui::Slider::new(&mut it.font_size, 10.0..=48.0).text("Fonte"));
                    }
                }
            } else {
                ui.label("Clique em um item no canvas.");
            }
        });

        egui::CentralPanel::default().show_inside(ui, |ui| {
            let z = self.state.zoom;
            let desired = Vec2::new(CANVAS_W * z, CANVAS_H * z);
            let (resp, painter) = ui.allocate_painter(desired, Sense::click_and_drag());
            let origin = resp.rect.min;

            let to_screen = |p: Pos2| Pos2::new(origin.x + p.x * z, origin.y + p.y * z);
            let to_canvas = |p: Pos2| Pos2::new((p.x - origin.x) / z, (p.y - origin.y) / z);

            // White label sheet + 1mm (8px) grid
            painter.rect_filled(resp.rect, CornerRadius::same(4), Color32::WHITE);
            let grid_stroke = Stroke::new(1.0, Color32::from_gray(236));
            let mut gx = PX_PER_MM;
            while gx < CANVAS_W {
                painter.line_segment(
                    [to_screen(Pos2::new(gx, 0.0)), to_screen(Pos2::new(gx, CANVAS_H))],
                    grid_stroke,
                );
                gx += PX_PER_MM;
            }
            let mut gy = PX_PER_MM;
            while gy < CANVAS_H {
                painter.line_segment(
                    [to_screen(Pos2::new(0.0, gy)), to_screen(Pos2::new(CANVAS_W, gy))],
                    grid_stroke,
                );
                gy += PX_PER_MM;
            }

            // Pointer handling
            if let Some(p) = resp.interact_pointer_pos() {
                let cp = to_canvas(p);
                self.state.handle_pointer(
                    cp,
                    resp.drag_started() || resp.clicked(),
                    resp.dragged(),
                    resp.double_clicked(),
                );
            } else if !ui.input(|i| i.pointer.any_down()) {
                self.state.drag = None;
            }

            // Draw items
            for (idx, it) in self.state.items.iter().enumerate() {
                let corners: Vec<Pos2> = it.corners_canvas().into_iter().map(to_screen).collect();
                match it.kind {
                    ItemKind::Rect => {
                        painter.add(PathShape::closed_line(
                            corners.clone(),
                            Stroke::new(2.0 * z, Color32::BLACK),
                        ));
                    }
                    ItemKind::Text => {
                        let galley = painter.layout(
                            it.text.clone(),
                            FontId::proportional(it.font_size * z),
                            Color32::BLACK,
                            it.w * z,
                        );
                        let tl = to_screen(it.local_to_canvas(0.0, 0.0));
                        let mut ts = TextShape::new(tl, galley, Color32::BLACK);
                        ts.angle = it.angle_deg.to_radians();
                        painter.add(ts);
                    }
                }

                if self.state.selected == Some(idx) {
                    painter.add(PathShape::closed_line(
                        corners,
                        Stroke::new(1.5, Color32::from_rgb(56, 189, 248)),
                    ));
                    let rh = to_screen(it.resize_handle_canvas());
                    painter.rect_filled(
                        Rect::from_center_size(rh, Vec2::splat(10.0)),
                        CornerRadius::same(2),
                        Color32::from_rgb(56, 189, 248),
                    );
                    let roth = to_screen(it.rotate_handle_canvas());
                    let top_mid = to_screen(it.local_to_canvas(it.w * 0.5, 0.0));
                    painter.line_segment(
                        [top_mid, roth],
                        Stroke::new(1.5, Color32::from_rgb(245, 158, 11)),
                    );
                    painter.circle_filled(roth, 6.0, Color32::from_rgb(245, 158, 11));
                }
            }

            // Inline overlay editor on double click
            if self.state.inline_edit {
                if let Some(sel) = self.state.selected {
                    if let Some(it) = self.state.items.get_mut(sel) {
                        if it.kind == ItemKind::Text {
                            let tl = to_screen(Pos2::new(it.x, it.y));
                            let area_rect = Rect::from_min_size(tl, Vec2::new(it.w * z, it.h * z));
                            ui.scope_builder(egui::UiBuilder::new().max_rect(area_rect), |ui| {
                                ui.add(egui::TextEdit::multiline(&mut it.text));
                            });
                        }
                    }
                }
            }

            painter.rect_stroke(
                resp.rect,
                CornerRadius::same(4),
                Stroke::new(1.5, Color32::from_rgb(75, 85, 99)),
                StrokeKind::Outside,
            );
        });
    }
}

fn main() -> eframe::Result<()> {
    if std::env::args().any(|a| a == "--smoke") {
        let ctx = egui::Context::default();
        ctx.set_visuals(egui::Visuals::dark());
        let mut state = AppState::default();
        let _ = ctx.run_ui(egui::RawInput::default(), |ui| {
            ui.label(&state.items[1].text);
        });
        state.handle_pointer(Pos2::new(150.0, 140.0), true, false, false);
        println!("egui smoke ok: items={}, selected={:?}", state.items.len(), state.selected);
        return Ok(());
    }

    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([920.0, 520.0])
            .with_title("NIIMBOT B1 — R0(a) egui Spike"),
        ..Default::default()
    };
    eframe::run_native(
        "r0-ui-egui",
        options,
        Box::new(|_cc| Ok(Box::new(EguiSpikeApp::default()))),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drag_resize_rotate_and_accented_text_state() {
        let mut state = AppState::default();
        assert_eq!(state.items[1].text, "Atenção: Café & Maçã");

        // Hit-test text item and move
        state.handle_pointer(Pos2::new(160.0, 150.0), true, false, false);
        assert_eq!(state.selected, Some(1));
        state.handle_pointer(Pos2::new(180.0, 165.0), false, true, false);
        assert!((state.items[1].x - 76.0).abs() < 1e-3);
        assert!((state.items[1].y - 135.0).abs() < 1e-3);
        state.handle_pointer(Pos2::new(180.0, 165.0), false, false, false);

        // Resize via handle
        let rh = state.items[1].resize_handle_canvas();
        state.handle_pointer(rh, true, false, false);
        state.handle_pointer(Pos2::new(rh.x + 20.0, rh.y + 10.0), false, true, false);
        assert!(state.items[1].w > 288.0);
        state.handle_pointer(rh, false, false, false);

        // Rotate via handle
        let roth = state.items[1].rotate_handle_canvas();
        state.handle_pointer(roth, true, false, false);
        let c = state.items[1].center();
        state.handle_pointer(Pos2::new(c.x + 40.0, c.y), false, true, false);
        assert!((state.items[1].angle_deg - 90.0).abs() < 1.0);
    }
}
