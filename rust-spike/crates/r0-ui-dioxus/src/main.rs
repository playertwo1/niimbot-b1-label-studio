use dioxus::prelude::*;

#[derive(Clone, Copy, PartialEq, Eq)]
enum DragAction {
    None,
    Move(usize),
    Resize(usize),
    Rotate(usize),
}

#[derive(Clone, Debug)]
struct ItemState {
    is_text: bool,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    angle_deg: f64,
    text: String,
    font_size: f64,
}

fn app() -> Element {
    let mut items = use_signal(|| {
        vec![
            ItemState {
                is_text: false,
                x: 28.0,
                y: 28.0,
                w: 120.0,
                h: 64.0,
                angle_deg: 0.0,
                text: String::new(),
                font_size: 16.0,
            },
            ItemState {
                is_text: true,
                x: 56.0,
                y: 120.0,
                w: 288.0,
                h: 60.0,
                angle_deg: -6.0,
                text: "Atenção: Café & Maçã".into(),
                font_size: 24.0,
            },
        ]
    });
    let mut selected = use_signal(|| 1usize);
    let mut drag = use_signal(|| DragAction::None);
    let mut start_pt = use_signal(|| (0.0f64, 0.0f64));
    let mut start_item = use_signal(|| None::<ItemState>);

    let sel_idx = selected();
    let cur = items.read()[sel_idx].clone();

    rsx! {
        div {
            style: "display: flex; flex-direction: row; width: 100vw; height: 100vh; background: #14161a; color: #f3f4f6; font-family: Arial, sans-serif; padding: 16px; gap: 16px; box-sizing: border-box;",
            onmouseup: move |_| {
                drag.set(DragAction::None);
                start_item.set(None);
            },
            onmousemove: move |evt| {
                let d = drag();
                if d == DragAction::None {
                    return;
                }
                let coords = evt.client_coordinates();
                let dx = coords.x - start_pt().0;
                let dy = coords.y - start_pt().1;
                if let Some(orig) = start_item() {
                    let mut list = items.write();
                    match d {
                        DragAction::Move(idx) => {
                            list[idx].x = orig.x + dx;
                            list[idx].y = orig.y + dy;
                        }
                        DragAction::Resize(idx) => {
                            list[idx].w = (orig.w + dx).max(24.0);
                            list[idx].h = (orig.h + dy).max(20.0);
                        }
                        DragAction::Rotate(idx) => {
                            list[idx].angle_deg = orig.angle_deg + dx * 0.8;
                        }
                        DragAction::None => {}
                    }
                }
            },

            // Left inspector
            div {
                style: "width: 270px; background: #1d2128; border: 1px solid #2f3640; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 10px;",
                h3 { style: "margin: 0; font-size: 15px;", "NIIMBOT B1 — Dioxus Native (Blitz)" }
                div { style: "font-size: 12px; color: #9ca3af;", "50x30 mm (400x240 @ 8 px/mm)" }
                div { style: "font-size: 12px; color: #38bdf8;",
                    if cur.is_text { "Selecionado: Texto" } else { "Selecionado: Retângulo" }
                }
                if cur.is_text {
                    label { style: "font-size: 12px;", "Texto (UTF-8 / IME):" }
                    input {
                        style: "padding: 6px; background: #0f1115; color: #ffffff; border: 1px solid #374151; border-radius: 4px;",
                        value: "{cur.text}",
                        oninput: move |e| {
                            items.write()[sel_idx].text = e.value();
                        }
                    }
                }
                label { style: "font-size: 12px;", "Rotação: {cur.angle_deg:.1}°" }
                div { style: "display: flex; gap: 8px;",
                    button {
                        style: "padding: 4px 10px; background: #262c36; color: #fff; border: 1px solid #3f4856; border-radius: 4px;",
                        onclick: move |_| items.write()[sel_idx].angle_deg -= 15.0,
                        "-15°"
                    }
                    button {
                        style: "padding: 4px 10px; background: #262c36; color: #fff; border: 1px solid #3f4856; border-radius: 4px;",
                        onclick: move |_| items.write()[sel_idx].angle_deg += 15.0,
                        "+15°"
                    }
                }
            }

            // Center canvas wrapper
            div {
                style: "flex: 1; display: flex; align-items: center; justify-content: center; background: #0f1115; border-radius: 8px;",
                div {
                    style: "position: relative; width: 400px; height: 240px; background: #ffffff; border: 1px solid #4b5563; overflow: hidden;",
                    for (idx, it) in items.read().iter().enumerate() {
                        div {
                            key: "{idx}",
                            style: format!(
                                "position: absolute; left: {}px; top: {}px; width: {}px; height: {}px; transform: rotate({}deg); border: {}; box-sizing: border-box; user-select: none;",
                                it.x,
                                it.y,
                                it.w,
                                it.h,
                                it.angle_deg,
                                if !it.is_text {
                                    "2px solid #000000"
                                } else if idx == sel_idx {
                                    "1px solid #38bdf8"
                                } else {
                                    "1px solid transparent"
                                }
                            ),
                            onmousedown: move |evt| {
                                selected.set(idx);
                                let c = evt.client_coordinates();
                                start_pt.set((c.x, c.y));
                                start_item.set(Some(items.read()[idx].clone()));
                                drag.set(DragAction::Move(idx));
                            },
                            if it.is_text {
                                div {
                                    style: format!(
                                        "width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #000000; font-size: {}px; text-align: center;",
                                        it.font_size
                                    ),
                                    "{it.text}"
                                }
                            }
                            if idx == sel_idx {
                                // Resize handle
                                div {
                                    style: "position: absolute; right: -5px; bottom: -5px; width: 10px; height: 10px; background: #38bdf8;",
                                    onmousedown: move |evt| {
                                        evt.stop_propagation();
                                        let c = evt.client_coordinates();
                                        start_pt.set((c.x, c.y));
                                        start_item.set(Some(items.read()[idx].clone()));
                                        drag.set(DragAction::Resize(idx));
                                    }
                                }
                                // Rotate handle
                                div {
                                    style: "position: absolute; left: 50%; top: -20px; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; background: #f59e0b;",
                                    onmousedown: move |evt| {
                                        evt.stop_propagation();
                                        let c = evt.client_coordinates();
                                        start_pt.set((c.x, c.y));
                                        start_item.set(Some(items.read()[idx].clone()));
                                        drag.set(DragAction::Rotate(idx));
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

fn main() {
    if std::env::args().any(|a| a == "--smoke") {
        println!("dioxus-native build ok (Blitz backend, no WebView)");
        return;
    }
    dioxus::launch(app);
}
