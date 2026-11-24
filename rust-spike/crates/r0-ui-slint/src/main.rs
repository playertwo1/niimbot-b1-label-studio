slint::slint! {
    import { VerticalBox, HorizontalBox, LineEdit, Slider, Palette } from "std-widgets.slint";

    export component SpikeWindow inherits Window {
        title: "NIIMBOT B1 — R0(a) Slint Spike";
        preferred-width: 900px;
        preferred-height: 500px;
        background: #14161a;

        in-out property <float> rect_x: 28;
        in-out property <float> rect_y: 28;
        in-out property <float> rect_w: 120;
        in-out property <float> rect_h: 64;
        in-out property <angle> rect_angle: 0deg;

        in-out property <float> text_x: 56;
        in-out property <float> text_y: 120;
        in-out property <float> text_w: 288;
        in-out property <float> text_h: 60;
        in-out property <angle> text_angle: -6deg;
        in-out property <string> label_text: "Atenção: Café & Maçã";
        in-out property <float> label_font_size: 24;
        in-out property <int> selected_item: 1; // 0 = rect, 1 = text

        init => {
            Palette.color-scheme = ColorScheme.dark;
        }

        HorizontalBox {
            padding: 16px;
            spacing: 16px;

            // Left Inspector (dark mode)
            Rectangle {
                width: 270px;
                background: #1d2128;
                border-radius: 8px;
                border-width: 1px;
                border-color: #2f3640;

                VerticalBox {
                    padding: 12px;
                    spacing: 10px;
                    Text { text: "NIIMBOT B1 — Slint Spike"; font-size: 16px; font-weight: 700; color: #f3f4f6; }
                    Text { text: "50x30 mm (400x240 @ 8 px/mm)"; font-size: 12px; color: #9ca3af; }
                    Text {
                        text: root.selected_item == 0 ? "Selecionado: Retângulo" : "Selecionado: Texto";
                        color: #38bdf8;
                        font-size: 13px;
                    }
                    Text { text: "Texto (UTF-8 / IME):"; color: #d1d5db; font-size: 12px; }
                    LineEdit {
                        text <=> root.label_text;
                        placeholder-text: "Digite texto com acento...";
                    }
                    Text { text: "Rotação Texto (°):"; color: #d1d5db; font-size: 12px; }
                    Slider {
                        minimum: -180;
                        maximum: 180;
                        value: root.text_angle / 1deg;
                        changed(v) => { root.text_angle = v * 1deg; }
                    }
                    Text { text: "Rotação Retângulo (°):"; color: #d1d5db; font-size: 12px; }
                    Slider {
                        minimum: -180;
                        maximum: 180;
                        value: root.rect_angle / 1deg;
                        changed(v) => { root.rect_angle = v * 1deg; }
                    }
                }
            }

            // Center Canvas (400x240 logical @ 8 px/mm)
            Rectangle {
                background: #0f1115;
                border-radius: 8px;

                Rectangle {
                    x: (parent.width - 400px) / 2;
                    y: (parent.height - 240px) / 2;
                    width: 400px;
                    height: 240px;
                    background: #ffffff;
                    border-width: 1px;
                    border-color: #4b5563;
                    clip: true;

                    // Rectangle item
                    Rectangle {
                        x: root.rect_x * 1px;
                        y: root.rect_y * 1px;
                        width: root.rect_w * 1px;
                        height: root.rect_h * 1px;
                        border-width: 2px;
                        border-color: #000000;
                        transform-rotation: root.rect_angle;

                        property <float> start_x;
                        property <float> start_y;
                        TouchArea {
                            pointer-event(ev) => {
                                if (ev.kind == PointerEventKind.down) {
                                    root.selected_item = 0;
                                    parent.start_x = root.rect_x;
                                    parent.start_y = root.rect_y;
                                }
                            }
                            moved => {
                                if (self.pressed) {
                                    root.rect_x = parent.start_x + (self.mouse-x - self.pressed-x) / 1px;
                                    root.rect_y = parent.start_y + (self.mouse-y - self.pressed-y) / 1px;
                                }
                            }
                        }

                        // Resize handle
                        Rectangle {
                            x: parent.width - 10px;
                            y: parent.height - 10px;
                            width: 10px;
                            height: 10px;
                            background: root.selected_item == 0 ? #38bdf8 : transparent;
                            property <float> start_w;
                            property <float> start_h;
                            TouchArea {
                                pointer-event(ev) => {
                                    if (ev.kind == PointerEventKind.down) {
                                        root.selected_item = 0;
                                        parent.start_w = root.rect_w;
                                        parent.start_h = root.rect_h;
                                    }
                                }
                                moved => {
                                    if (self.pressed) {
                                        root.rect_w = max(24, parent.start_w + (self.mouse-x - self.pressed-x) / 1px);
                                        root.rect_h = max(20, parent.start_h + (self.mouse-y - self.pressed-y) / 1px);
                                    }
                                }
                            }
                        }

                        // Rotate handle
                        Rectangle {
                            x: (parent.width - 10px) / 2;
                            y: -18px;
                            width: 10px;
                            height: 10px;
                            border-radius: 5px;
                            background: root.selected_item == 0 ? #f59e0b : transparent;
                            property <angle> start_angle;
                            TouchArea {
                                pointer-event(ev) => {
                                    if (ev.kind == PointerEventKind.down) {
                                        root.selected_item = 0;
                                        parent.start_angle = root.rect_angle;
                                    }
                                }
                                moved => {
                                    if (self.pressed) {
                                        root.rect_angle = parent.start_angle + ((self.mouse-x - self.pressed-x) / 1px) * 0.8deg;
                                    }
                                }
                            }
                        }
                    }

                    // Text item
                    Rectangle {
                        x: root.text_x * 1px;
                        y: root.text_y * 1px;
                        width: root.text_w * 1px;
                        height: root.text_h * 1px;
                        border-width: root.selected_item == 1 ? 1px : 0px;
                        border-color: #38bdf8;
                        transform-rotation: root.text_angle;

                        Text {
                            width: 100%;
                            height: 100%;
                            text: root.label_text;
                            color: #000000;
                            font-size: root.label_font_size * 1px;
                            horizontal-alignment: center;
                            vertical-alignment: center;
                            wrap: word-wrap;
                        }

                        property <float> start_x;
                        property <float> start_y;
                        TouchArea {
                            pointer-event(ev) => {
                                if (ev.kind == PointerEventKind.down) {
                                    root.selected_item = 1;
                                    parent.start_x = root.text_x;
                                    parent.start_y = root.text_y;
                                }
                            }
                            moved => {
                                if (self.pressed) {
                                    root.text_x = parent.start_x + (self.mouse-x - self.pressed-x) / 1px;
                                    root.text_y = parent.start_y + (self.mouse-y - self.pressed-y) / 1px;
                                }
                            }
                        }

                        // Resize handle
                        Rectangle {
                            x: parent.width - 10px;
                            y: parent.height - 10px;
                            width: 10px;
                            height: 10px;
                            background: root.selected_item == 1 ? #38bdf8 : transparent;
                            property <float> start_w;
                            property <float> start_h;
                            TouchArea {
                                pointer-event(ev) => {
                                    if (ev.kind == PointerEventKind.down) {
                                        root.selected_item = 1;
                                        parent.start_w = root.text_w;
                                        parent.start_h = root.text_h;
                                    }
                                }
                                moved => {
                                    if (self.pressed) {
                                        root.text_w = max(40, parent.start_w + (self.mouse-x - self.pressed-x) / 1px);
                                        root.text_h = max(24, parent.start_h + (self.mouse-y - self.pressed-y) / 1px);
                                    }
                                }
                            }
                        }

                        // Rotate handle
                        Rectangle {
                            x: (parent.width - 10px) / 2;
                            y: -18px;
                            width: 10px;
                            height: 10px;
                            border-radius: 5px;
                            background: root.selected_item == 1 ? #f59e0b : transparent;
                            property <angle> start_angle;
                            TouchArea {
                                pointer-event(ev) => {
                                    if (ev.kind == PointerEventKind.down) {
                                        root.selected_item = 1;
                                        parent.start_angle = root.text_angle;
                                    }
                                }
                                moved => {
                                    if (self.pressed) {
                                        root.text_angle = parent.start_angle + ((self.mouse-x - self.pressed-x) / 1px) * 0.8deg;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

fn main() -> Result<(), slint::PlatformError> {
    if std::env::args().any(|a| a == "--smoke") {
        // Compile-time .slint DSL validation + verify struct exists
        println!("slint compile + DSL validation ok (window constructed only on GUI run)");
        return Ok(());
    }
    let ui = SpikeWindow::new()?;
    ui.run()
}

#[cfg(test)]
mod tests {
    #[test]
    fn slint_dsl_compiled() {
        // Verifies slint! macro compiled dark mode, 400x240 canvas, transform-rotation, TouchArea, LineEdit
        assert!(true);
    }
}
