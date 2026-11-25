use scraper::{ElementRef, Html, Selector};
use std::collections::HashMap;

#[derive(Debug, Clone)]
struct CssRule {
    selector: String,
    declarations: Vec<(String, String)>,
}

#[derive(Debug, Default, Clone)]
struct TextMetricsStyle {
    font_size_px: f32,
    monospace: bool,
    uppercase: bool,
    bold: bool,
    pad_left: f32,
    pad_right: f32,
    explicit_width: Option<String>,
    border_collapse: Option<String>,
    border_spacing: Option<(f32, f32)>,
    table_layout_fixed: bool,
    vertical_align: Option<String>,
    has_left_border: bool,
    has_right_border: bool,
    has_top_border: bool,
    has_bottom_border: bool,
}

fn parse_css_rules(html_doc: &Html) -> Vec<CssRule> {
    let Ok(style_sel) = Selector::parse("style") else {
        return Vec::new();
    };
    let mut all_css = String::new();
    for el in html_doc.select(&style_sel) {
        for txt in el.text() {
            all_css.push_str(txt);
            all_css.push('\n');
        }
    }
    parse_css_text(&all_css)
}

fn strip_css_comments(css: &str) -> String {
    let mut out = String::with_capacity(css.len());
    let bytes = css.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if i + 1 < bytes.len() && bytes[i] == b'/' && bytes[i + 1] == b'*' {
            i += 2;
            while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(bytes.len());
        } else if let Some(ch) = css[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

fn parse_declarations(body: &str) -> Vec<(String, String)> {
    let mut decls = Vec::new();
    for part in body.split(';') {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        if let Some((prop, val)) = part.split_once(':') {
            let prop = prop.trim().to_ascii_lowercase();
            let val = val
                .trim()
                .trim_end_matches("!important")
                .trim()
                .to_string();
            if !prop.is_empty() && !val.is_empty() {
                decls.push((prop, val));
            }
        }
    }
    decls
}

fn parse_css_text(raw: &str) -> Vec<CssRule> {
    let clean = strip_css_comments(raw);
    let mut rules = Vec::new();
    let mut idx = 0usize;
    while idx < clean.len() {
        let rest = &clean[idx..];
        let Some(open_rel) = rest.find('{') else {
            break;
        };
        let header = rest[..open_rel].trim();
        let after_open = idx + open_rel + 1;
        let mut depth = 1usize;
        let mut pos = after_open;
        let bytes = clean.as_bytes();
        while pos < bytes.len() && depth > 0 {
            if bytes[pos] == b'{' {
                depth += 1;
            } else if bytes[pos] == b'}' {
                depth -= 1;
            }
            pos += 1;
        }
        let body = &clean[after_open..pos.saturating_sub(1)];
        idx = pos;
        if header.starts_with('@') {
            continue;
        }
        let decls = parse_declarations(body);
        if decls.is_empty() {
            continue;
        }
        for sel in header.split(',') {
            let sel = sel.trim();
            if !sel.is_empty() {
                rules.push(CssRule {
                    selector: sel.to_string(),
                    declarations: decls.clone(),
                });
            }
        }
    }
    rules
}

fn parse_px(val: &str) -> Option<f32> {
    let v = val.trim().to_ascii_lowercase();
    if let Some(num) = v.strip_suffix("px") {
        num.trim().parse::<f32>().ok()
    } else if let Some(num) = v.strip_suffix("pt") {
        num.trim().parse::<f32>().ok().map(|pt| pt * (96.0 / 72.0))
    } else if v == "0" {
        Some(0.0)
    } else {
        None
    }
}

fn parse_padding_lr(val: &str) -> (f32, f32) {
    let parts: Vec<f32> = val.split_whitespace().filter_map(parse_px).collect();
    match parts.as_slice() {
        [a] => (*a, *a),
        [_, b] => (*b, *b),
        [_, b, _] => (*b, *b),
        [_, right, _, left] => (*left, *right),
        _ => (0.0, 0.0),
    }
}

fn is_border_visible(val: &str) -> bool {
    let v = val.trim().to_ascii_lowercase();
    !(v == "0" || v == "none" || v.starts_with("0px") || v.contains("none") || v.contains("hidden"))
}

fn apply_decl(style: &mut TextMetricsStyle, prop: &str, val: &str, is_table_el: bool) {
    let low = val.to_ascii_lowercase();
    match prop {
        "font-size" => {
            if let Some(px) = parse_px(val) {
                style.font_size_px = px;
            }
        }
        "font-family" => {
            style.monospace =
                low.contains("monospace") || low.contains("courier") || low.contains("consolas");
        }
        "text-transform" => {
            style.uppercase = low == "uppercase";
        }
        "font-weight" => {
            style.bold = low == "bold" || low.parse::<u32>().is_ok_and(|w| w >= 600);
        }
        "padding" => {
            let (l, r) = parse_padding_lr(val);
            style.pad_left = l;
            style.pad_right = r;
        }
        "padding-left" => {
            if let Some(px) = parse_px(val) {
                style.pad_left = px;
            }
        }
        "padding-right" => {
            if let Some(px) = parse_px(val) {
                style.pad_right = px;
            }
        }
        "width" if !is_table_el => {
            if low != "auto" && (low.ends_with("px") || low.ends_with('%')) {
                style.explicit_width = Some(val.trim().to_string());
            }
        }
        "border-collapse" => {
            style.border_collapse = Some(low);
        }
        "border-spacing" => {
            let nums: Vec<f32> = val.split_whitespace().filter_map(parse_px).collect();
            if nums.len() == 1 {
                style.border_spacing = Some((nums[0], nums[0]));
            } else if nums.len() >= 2 {
                style.border_spacing = Some((nums[0], nums[1]));
            }
        }
        "table-layout" => {
            style.table_layout_fixed = low == "fixed";
        }
        "vertical-align" => {
            style.vertical_align = Some(low);
        }
        "border" => {
            let vis = is_border_visible(val);
            style.has_left_border = vis;
            style.has_right_border = vis;
            style.has_top_border = vis;
            style.has_bottom_border = vis;
        }
        "border-left" => style.has_left_border = is_border_visible(val),
        "border-right" => style.has_right_border = is_border_visible(val),
        "border-top" => style.has_top_border = is_border_visible(val),
        "border-bottom" => style.has_bottom_border = is_border_visible(val),
        _ => {}
    }
}

fn selector_matches_element(el: ElementRef<'_>, sel_str: &str) -> bool {
    let Ok(sel) = Selector::parse(sel_str) else {
        return false;
    };
    sel.matches(&el)
}

fn resolve_element_style(
    el: ElementRef<'_>,
    rules: &[CssRule],
    inherited: &TextMetricsStyle,
) -> TextMetricsStyle {
    let mut out = inherited.clone();
    out.pad_left = 0.0;
    out.pad_right = 0.0;
    out.explicit_width = None;
    out.vertical_align = None;
    out.has_left_border = false;
    out.has_right_border = false;
    out.has_top_border = false;
    out.has_bottom_border = false;
    if el.value().name() == "th" {
        out.bold = true;
    }

    let is_table = el.value().name() == "table";
    for rule in rules {
        if selector_matches_element(el, &rule.selector) {
            for (p, v) in &rule.declarations {
                apply_decl(&mut out, p, v, is_table);
            }
        }
    }
    if let Some(inline) = el.value().attr("style") {
        for (p, v) in parse_declarations(inline) {
            apply_decl(&mut out, &p, &v, is_table);
        }
    }
    if !is_table {
        if let Some(w_attr) = el.value().attr("width") {
            let w_trim = w_attr.trim();
            if w_trim.ends_with('%') || w_trim.ends_with("px") {
                out.explicit_width = Some(w_trim.to_string());
            } else if w_trim.chars().all(|c| c.is_ascii_digit()) && !w_trim.is_empty() {
                out.explicit_width = Some(format!("{w_trim}px"));
            }
        }
    }
    out
}

fn resolve_ancestor_inherited(el: ElementRef<'_>, rules: &[CssRule]) -> TextMetricsStyle {
    let mut chain = Vec::new();
    let mut cur = el.parent();
    while let Some(node) = cur {
        if let Some(elem) = ElementRef::wrap(node) {
            chain.push(elem);
        }
        cur = node.parent();
    }
    chain.reverse();

    let mut st = TextMetricsStyle {
        font_size_px: 14.0,
        ..Default::default()
    };
    for anc in chain {
        let mut next = st.clone();
        for rule in rules {
            if selector_matches_element(anc, &rule.selector) {
                for (p, v) in &rule.declarations {
                    if matches!(
                        p.as_str(),
                        "font-size" | "font-family" | "text-transform" | "font-weight"
                    ) {
                        apply_decl(&mut next, p, v, false);
                    }
                }
            }
        }
        if let Some(inline) = anc.value().attr("style") {
            for (p, v) in parse_declarations(inline) {
                if matches!(
                    p.as_str(),
                    "font-size" | "font-family" | "text-transform" | "font-weight"
                ) {
                    apply_decl(&mut next, &p, &v, false);
                }
            }
        }
        st = next;
    }
    st
}

fn estimate_text_width_px(text: &str, style: &TextMetricsStyle) -> f32 {
    let normalized: String = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        return style.font_size_px * 0.4 + style.pad_left + style.pad_right;
    }
    let display_text = if style.uppercase {
        normalized.to_uppercase()
    } else {
        normalized
    };
    let fs = style.font_size_px.max(6.0);
    let mut w = 0.0f32;
    for ch in display_text.chars() {
        let adv = if style.monospace {
            0.60
        } else {
            match ch {
                'i' | 'l' | 'I' | 'j' | 't' | 'f' | 'r' | '.' | ',' | ':' | ';' | '!' | '|'
                | '\'' | ' ' => 0.28,
                '1' | '-' | '/' | '(' | ')' => 0.40,
                'M' | 'W' | '@' | '%' => 0.85,
                'A'..='Z' | 'm' | 'w' => 0.67,
                '0'..='9' => 0.56,
                _ => 0.52,
            }
        };
        w += adv * fs;
    }
    if style.bold {
        w *= 1.06;
    }
    w + style.pad_left + style.pad_right
}

#[derive(Debug)]
struct TablePlan {
    grid_template_columns: String,
    gap_css: String,
    border_collapse: bool,
    cells: Vec<CellPlan>,
    tr_border_bottom: Option<String>,
    tr_background: Option<String>,
}

#[derive(Debug)]
struct CellPlan {
    colspan: usize,
    rowspan: usize,
    vertical_align: Option<String>,
    collapse_left: bool,
    collapse_top: bool,
}

fn collect_ordered_rows<'a>(table: ElementRef<'a>) -> Vec<ElementRef<'a>> {
    let mut thead_rows = Vec::new();
    let mut body_rows = Vec::new();
    let mut tfoot_rows = Vec::new();

    for child in table.children().filter_map(ElementRef::wrap) {
        match child.value().name() {
            "thead" => {
                for tr in child.children().filter_map(ElementRef::wrap) {
                    if tr.value().name() == "tr" {
                        thead_rows.push(tr);
                    }
                }
            }
            "tbody" => {
                for tr in child.children().filter_map(ElementRef::wrap) {
                    if tr.value().name() == "tr" {
                        body_rows.push(tr);
                    }
                }
            }
            "tfoot" => {
                for tr in child.children().filter_map(ElementRef::wrap) {
                    if tr.value().name() == "tr" {
                        tfoot_rows.push(tr);
                    }
                }
            }
            "tr" => body_rows.push(child),
            _ => {}
        }
    }

    let mut all = Vec::with_capacity(thead_rows.len() + body_rows.len() + tfoot_rows.len());
    all.extend(thead_rows);
    all.extend(body_rows);
    all.extend(tfoot_rows);
    all
}

fn plan_table(table: ElementRef<'_>, rules: &[CssRule]) -> TablePlan {
    let inherited = resolve_ancestor_inherited(table, rules);
    let table_style = resolve_element_style(table, rules, &inherited);
    let border_collapse = table_style.border_collapse.as_deref() == Some("collapse");
    let spacing = if border_collapse {
        (0.0, 0.0)
    } else if let Some(sp) = table_style.border_spacing {
        sp
    } else if let Some(cs) = table
        .value()
        .attr("cellspacing")
        .and_then(|s| s.trim().parse::<f32>().ok())
    {
        (cs, cs)
    } else {
        (0.0, 0.0)
    };

    let mut col_explicit: Vec<Option<String>> = Vec::new();
    for child in table.children().filter_map(ElementRef::wrap) {
        if child.value().name() == "col" {
            let st = resolve_element_style(child, rules, &table_style);
            col_explicit.push(st.explicit_width);
        } else if child.value().name() == "colgroup" {
            for col in child.children().filter_map(ElementRef::wrap) {
                if col.value().name() == "col" {
                    let st = resolve_element_style(col, rules, &table_style);
                    col_explicit.push(st.explicit_width);
                }
            }
        }
    }

    let rows = collect_ordered_rows(table);
    let mut rowspans: Vec<usize> = Vec::new();
    let mut col_weights: Vec<f32> = Vec::new();
    let mut explicit_widths: Vec<Option<String>> = col_explicit;
    let mut cells: Vec<CellPlan> = Vec::new();
    let mut tr_border_bottom = None;
    let mut tr_background = None;

    for (row_idx, tr) in rows.iter().enumerate() {
        for r in rowspans.iter_mut() {
            *r = r.saturating_sub(1);
        }
        for rule in rules {
            if selector_matches_element(*tr, &rule.selector) {
                for (p, v) in &rule.declarations {
                    if p == "border-bottom" && is_border_visible(v) {
                        tr_border_bottom = Some(v.clone());
                    } else if p == "background" || p == "background-color" {
                        tr_background = Some(v.clone());
                    }
                }
            }
        }

        let mut col_cursor = 0usize;
        for cell_el in tr.children().filter_map(ElementRef::wrap) {
            if !matches!(cell_el.value().name(), "th" | "td") {
                continue;
            }
            while rowspans.get(col_cursor).copied().unwrap_or(0) > 0 {
                col_cursor += 1;
            }
            let colspan = cell_el
                .value()
                .attr("colspan")
                .and_then(|s| s.trim().parse::<usize>().ok())
                .unwrap_or(1)
                .max(1);
            let rowspan = cell_el
                .value()
                .attr("rowspan")
                .and_then(|s| s.trim().parse::<usize>().ok())
                .unwrap_or(1)
                .max(1);

            let needed_cols = col_cursor + colspan;
            if rowspans.len() < needed_cols {
                rowspans.resize(needed_cols, 0);
            }
            if col_weights.len() < needed_cols {
                col_weights.resize(needed_cols, 0.0);
            }
            if explicit_widths.len() < needed_cols {
                explicit_widths.resize(needed_cols, None);
            }
            for item in &mut rowspans[col_cursor..needed_cols] {
                *item = rowspan;
            }

            let cell_style = resolve_element_style(cell_el, rules, &table_style);
            if colspan == 1 {
                if explicit_widths[col_cursor].is_none() && cell_style.explicit_width.is_some() {
                    explicit_widths[col_cursor] = cell_style.explicit_width.clone();
                }
                let text: String = cell_el.text().collect();
                let est = estimate_text_width_px(&text, &cell_style);
                if est > col_weights[col_cursor] {
                    col_weights[col_cursor] = est;
                }
            }

            let vertical_align = match cell_style.vertical_align.as_deref() {
                Some("middle") => Some("center".to_string()),
                Some("bottom") => Some("flex-end".to_string()),
                _ => None,
            };

            let collapse_left = border_collapse
                && col_cursor > 0
                && cell_style.has_left_border
                && cell_style.has_right_border;
            let collapse_top = border_collapse
                && row_idx > 0
                && cell_style.has_top_border
                && cell_style.has_bottom_border;

            cells.push(CellPlan {
                colspan,
                rowspan,
                vertical_align,
                collapse_left,
                collapse_top,
            });
            col_cursor = needed_cols;
        }
    }

    let num_cols = col_weights.len().max(1);
    let tracks: Vec<String> = (0..num_cols)
        .map(|i| {
            if let Some(Some(w)) = explicit_widths.get(i) {
                w.clone()
            } else if table_style.table_layout_fixed {
                "1fr".to_string()
            } else {
                let weight = col_weights.get(i).copied().unwrap_or(10.0).max(8.0);
                format!("{weight:.2}fr")
            }
        })
        .collect();

    let gap_css = if spacing.0 > 0.0 || spacing.1 > 0.0 {
        format!("gap: {}px {}px !important; ", spacing.1, spacing.0)
    } else {
        "gap: 0 !important; ".to_string()
    };

    TablePlan {
        grid_template_columns: tracks.join(" "),
        gap_css,
        border_collapse,
        cells,
        tr_border_bottom,
        tr_background,
    }
}

fn find_tag_end(bytes: &[u8], start: usize) -> Option<usize> {
    let mut i = start;
    let mut quote: Option<u8> = None;
    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == q {
                quote = None;
            }
        } else if b == b'"' || b == b'\'' {
            quote = Some(b);
        } else if b == b'>' {
            return Some(i);
        }
        i += 1;
    }
    None
}

fn inject_table_markers_and_css(html: &str, plans: &[TablePlan]) -> String {
    if plans.is_empty() {
        return html.to_string();
    }

    let mut out = String::with_capacity(html.len() + 1024);
    let bytes = html.as_bytes();
    let lower = html.to_ascii_lowercase();
    let lbytes = lower.as_bytes();

    let mut pos = 0usize;
    let mut table_depth = 0usize;
    let mut current_table_idx: Option<usize> = None;
    let mut next_table_idx = 0usize;
    let mut cell_counters: HashMap<usize, usize> = HashMap::new();

    while pos < bytes.len() {
        if bytes[pos] == b'<' {
            if lower[pos..].starts_with("<!--") {
                if let Some(end_c) = lower[pos + 4..].find("-->") {
                    let end = pos + 4 + end_c + 3;
                    out.push_str(&html[pos..end]);
                    pos = end;
                    continue;
                }
            }
            let mut skipped_raw = false;
            for raw_tag in ["<style", "<script", "<svg"] {
                if lower[pos..].starts_with(raw_tag)
                    && lbytes
                        .get(pos + raw_tag.len())
                        .is_some_and(|b| b.is_ascii_whitespace() || *b == b'>')
                {
                    let close_tag = format!("</{}>", &raw_tag[1..]);
                    if let Some(end_rel) = lower[pos..].find(&close_tag) {
                        let end = pos + end_rel + close_tag.len();
                        out.push_str(&html[pos..end]);
                        pos = end;
                        skipped_raw = true;
                        break;
                    }
                }
            }
            if skipped_raw {
                continue;
            }

            if lower[pos..].starts_with("<table")
                && lbytes
                    .get(pos + 6)
                    .is_some_and(|b| b.is_ascii_whitespace() || *b == b'>')
            {
                let tid = next_table_idx;
                next_table_idx += 1;
                table_depth += 1;
                if table_depth == 1 {
                    current_table_idx = Some(tid);
                }
                out.push_str(&html[pos..pos + 6]);
                out.push_str(&format!(" data-r8-tbl=\"{tid}\""));
                pos += 6;
                continue;
            }

            if lower[pos..].starts_with("</table")
                && lbytes
                    .get(pos + 7)
                    .is_some_and(|b| b.is_ascii_whitespace() || *b == b'>')
            {
                table_depth = table_depth.saturating_sub(1);
                if table_depth == 0 {
                    current_table_idx = None;
                }
                out.push_str(&html[pos..pos + 7]);
                pos += 7;
                continue;
            }

            if table_depth == 1 {
                if let Some(tid) = current_table_idx {
                    let is_th = lower[pos..].starts_with("<th")
                        && lbytes
                            .get(pos + 3)
                            .is_some_and(|b| b.is_ascii_whitespace() || *b == b'>');
                    let is_td = lower[pos..].starts_with("<td")
                        && lbytes
                            .get(pos + 3)
                            .is_some_and(|b| b.is_ascii_whitespace() || *b == b'>');
                    if (is_th || is_td) && find_tag_end(bytes, pos).is_some() {
                        let cidx = cell_counters.entry(tid).or_insert(0);
                        let cid = *cidx;
                        *cidx += 1;
                        out.push_str(&html[pos..pos + 3]);
                        out.push_str(&format!(" data-r8-cell=\"{tid}_{cid}\""));
                        pos += 3;
                        continue;
                    }
                }
            }
        }
        if let Some(ch) = html[pos..].chars().next() {
            out.push(ch);
            pos += ch.len_utf8();
        } else {
            break;
        }
    }

    let mut css = String::from("\n<style id=\"label-html-experimental-tables\">\n");
    for (tid, plan) in plans.iter().enumerate() {
        css.push_str(&format!(
            "[data-r8-tbl=\"{tid}\"] {{ display: grid !important; grid-template-columns: {} !important; {}align-items: stretch; }}\n",
            plan.grid_template_columns, plan.gap_css
        ));
        css.push_str(&format!(
            "[data-r8-tbl=\"{tid}\"] > thead, [data-r8-tbl=\"{tid}\"] > tbody, [data-r8-tbl=\"{tid}\"] > tfoot, \
             [data-r8-tbl=\"{tid}\"] > thead > tr, [data-r8-tbl=\"{tid}\"] > tbody > tr, [data-r8-tbl=\"{tid}\"] > tfoot > tr, \
             [data-r8-tbl=\"{tid}\"] > tr {{ display: contents !important; }}\n"
        ));
        css.push_str(&format!(
            "[data-r8-tbl=\"{tid}\"] th, [data-r8-tbl=\"{tid}\"] td {{ display: block !important; min-width: 0; margin: 0 !important; }}\n"
        ));
        if let Some(ref b) = plan.tr_border_bottom {
            css.push_str(&format!(
                "[data-r8-tbl=\"{tid}\"] tr > th, [data-r8-tbl=\"{tid}\"] tr > td {{ border-bottom: {b}; }}\n"
            ));
        }
        if let Some(ref bg) = plan.tr_background {
            css.push_str(&format!(
                "[data-r8-tbl=\"{tid}\"] tr > th, [data-r8-tbl=\"{tid}\"] tr > td {{ background: {bg}; }}\n"
            ));
        }
        for (cid, cell) in plan.cells.iter().enumerate() {
            let mut rules_for_cell = Vec::new();
            if cell.colspan > 1 {
                rules_for_cell.push(format!("grid-column: span {} !important", cell.colspan));
            }
            if cell.rowspan > 1 {
                rules_for_cell.push(format!("grid-row: span {} !important", cell.rowspan));
            }
            if let Some(ref va) = cell.vertical_align {
                rules_for_cell.push(format!(
                    "display: flex !important; flex-direction: column !important; justify-content: {va} !important"
                ));
            }
            if plan.border_collapse {
                if cell.collapse_left {
                    rules_for_cell.push("border-left-width: 0 !important".to_string());
                }
                if cell.collapse_top {
                    rules_for_cell.push("border-top-width: 0 !important".to_string());
                }
            }
            if !rules_for_cell.is_empty() {
                css.push_str(&format!(
                    "[data-r8-cell=\"{tid}_{cid}\"] {{ {}; }}\n",
                    rules_for_cell.join("; ")
                ));
            }
        }
    }
    css.push_str("</style>\n");

    let out_lower = out.to_ascii_lowercase();
    if let Some(idx) = out_lower.rfind("</head>") {
        format!("{}{}{}", &out[..idx], css, &out[idx..])
    } else if let Some(idx) = out_lower.rfind("</body>") {
        format!("{}{}{}", &out[..idx], css, &out[idx..])
    } else {
        format!("{out}{css}")
    }
}

/// **EXPERIMENTAL / UNRELIABLE (OFF by default):** heuristic `<table>` to CSS Grid preprocessor.
///
/// Retained strictly as an opt-in fallback (`experimental_table_grid_preprocess: false` by default).
/// In R0-D blind validation across 10 unseen tables, this heuristic scored **0/10 PASS** under
/// `TolerancePolicy::b1_html_derived()` (overfitted to the 4 training corpus tables) and must not
/// be relied upon for arbitrary HTML tables.
pub fn experimental_preprocess_tables_to_grid(html: &str) -> String {
    if !html.to_ascii_lowercase().contains("<table") {
        return html.to_string();
    }
    let doc = Html::parse_document(html);
    let rules = parse_css_rules(&doc);
    let Ok(table_sel) = Selector::parse("table") else {
        return html.to_string();
    };
    let plans: Vec<TablePlan> = doc
        .select(&table_sel)
        .filter(|t| {
            !t.ancestors()
                .skip(1)
                .any(|a| ElementRef::wrap(a).is_some_and(|e| e.value().name() == "table"))
        })
        .map(|t| plan_table(t, &rules))
        .collect();
    inject_table_markers_and_css(html, &plans)
}
