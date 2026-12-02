use scraper::{ElementRef, Html, Selector};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy)]
pub struct PreprocessOptions {
    pub convert_tables: bool,
    pub convert_simple_floats: bool,
}

impl Default for PreprocessOptions {
    fn default() -> Self {
        Self {
            convert_tables: true,
            convert_simple_floats: false,
        }
    }
}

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
    let style_sel = Selector::parse("style").unwrap();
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
    let mut i = 0;
    while i < bytes.len() {
        if i + 1 < bytes.len() && bytes[i] == b'/' && bytes[i + 1] == b'*' {
            i += 2;
            while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(bytes.len());
        } else {
            let ch = css[i..].chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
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
    let mut idx = 0;
    while idx < clean.len() {
        let rest = &clean[idx..];
        let Some(open_rel) = rest.find('{') else {
            break;
        };
        let header = rest[..open_rel].trim();
        let after_open = idx + open_rel + 1;
        // Find matching brace (handles nested @media / @font-face cleanly)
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
    let parts: Vec<f32> = val
        .split_whitespace()
        .filter_map(parse_px)
        .collect();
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
            style.monospace = low.contains("monospace") || low.contains("courier") || low.contains("consolas");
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

fn resolve_element_style(el: ElementRef<'_>, rules: &[CssRule], inherited: &TextMetricsStyle) -> TextMetricsStyle {
    let mut out = inherited.clone();
    // Inherited properties remain, box properties reset per element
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
                    if matches!(p.as_str(), "font-size" | "font-family" | "text-transform" | "font-weight") {
                        apply_decl(&mut next, p, v, false);
                    }
                }
            }
        }
        if let Some(inline) = anc.value().attr("style") {
            for (p, v) in parse_declarations(inline) {
                if matches!(p.as_str(), "font-size" | "font-family" | "text-transform" | "font-weight") {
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
    _row_idx: usize,
    _col_idx: usize,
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
    } else if let Some(cs) = table.value().attr("cellspacing").and_then(|s| s.trim().parse::<f32>().ok()) {
        (cs, cs)
    } else {
        (0.0, 0.0)
    };

    // Inspect <col> elements for explicit column widths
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
        // Check if tr carries border-bottom or background (would be hidden by display: contents)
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
                _row_idx: row_idx,
                _col_idx: col_cursor,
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
            // Skip comments
            if lower[pos..].starts_with("<!--") {
                if let Some(end_c) = lower[pos + 4..].find("-->") {
                    let end = pos + 4 + end_c + 3;
                    out.push_str(&html[pos..end]);
                    pos = end;
                    continue;
                }
            }
            // Skip raw content elements (<style>, <script>, <svg>)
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
                        continue;
                    }
                }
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
                out.push_str(&format!(" data-r0-tbl=\"{tid}\""));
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
                    if is_th || is_td {
                        if let Some(_tag_end) = find_tag_end(bytes, pos) {
                            let cidx = cell_counters.entry(tid).or_insert(0);
                            let cid = *cidx;
                            *cidx += 1;
                            out.push_str(&html[pos..pos + 3]);
                            out.push_str(&format!(" data-r0-cell=\"{tid}_{cid}\""));
                            pos += 3;
                            continue;
                        }
                    }
                }
            }
        }
        let ch = html[pos..].chars().next().unwrap();
        out.push(ch);
        pos += ch.len_utf8();
    }

    let mut css = String::from("\n<style id=\"r0-preprocess-tables\">\n");
    for (tid, plan) in plans.iter().enumerate() {
        css.push_str(&format!(
            "[data-r0-tbl=\"{tid}\"] {{ display: grid !important; grid-template-columns: {} !important; {}align-items: stretch; }}\n",
            plan.grid_template_columns, plan.gap_css
        ));
        css.push_str(&format!(
            "[data-r0-tbl=\"{tid}\"] > thead, [data-r0-tbl=\"{tid}\"] > tbody, [data-r0-tbl=\"{tid}\"] > tfoot, \
             [data-r0-tbl=\"{tid}\"] > thead > tr, [data-r0-tbl=\"{tid}\"] > tbody > tr, [data-r0-tbl=\"{tid}\"] > tfoot > tr, \
             [data-r0-tbl=\"{tid}\"] > tr {{ display: contents !important; }}\n"
        ));
        css.push_str(&format!(
            "[data-r0-tbl=\"{tid}\"] th, [data-r0-tbl=\"{tid}\"] td {{ display: block !important; min-width: 0; margin: 0 !important; }}\n"
        ));
        if let Some(ref b) = plan.tr_border_bottom {
            css.push_str(&format!(
                "[data-r0-tbl=\"{tid}\"] tr > th, [data-r0-tbl=\"{tid}\"] tr > td {{ border-bottom: {b}; }}\n"
            ));
        }
        if let Some(ref bg) = plan.tr_background {
            css.push_str(&format!(
                "[data-r0-tbl=\"{tid}\"] tr > th, [data-r0-tbl=\"{tid}\"] tr > td {{ background: {bg}; }}\n"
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
                    "[data-r0-cell=\"{tid}_{cid}\"] {{ {}; }}\n",
                    rules_for_cell.join("; ")
                ));
            }
        }
    }
    css.push_str("</style>\n");

    let out_lower = out.to_ascii_lowercase();
    if let Some(idx) = out_lower.rfind("</head>") {
        let mut res = String::with_capacity(out.len() + css.len());
        res.push_str(&out[..idx]);
        res.push_str(&css);
        res.push_str(&out[idx..]);
        res
    } else if let Some(idx) = out_lower.rfind("</body>") {
        let mut res = String::with_capacity(out.len() + css.len());
        res.push_str(&out[..idx]);
        res.push_str(&css);
        res.push_str(&out[idx..]);
        res
    } else {
        format!("{out}{css}")
    }
}

/// Fallback converter for simple float layouts when `blitz-dom/floats` is disabled:
/// converts `.left { float: left } + .right { float: right } + .clearfix { clear: both }`
/// and `float: right` inline badges into Flexbox rules without changing non-float pages.
fn rewrite_simple_floats(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
    if !lower.contains("float") {
        return html.to_string();
    }
    let doc = Html::parse_document(html);
    let rules = parse_css_rules(&doc);

    // Find selectors whose rules specify `float: left` or `float: right` or `clear: both`
    let mut float_left_sels = Vec::new();
    let mut float_right_sels = Vec::new();
    let mut clear_sels = Vec::new();
    for r in &rules {
        for (p, v) in &r.declarations {
            let vl = v.to_ascii_lowercase();
            if p == "float" && vl == "left" {
                float_left_sels.push(r.selector.clone());
            } else if p == "float" && vl == "right" {
                float_right_sels.push(r.selector.clone());
            } else if p == "clear" && (vl == "both" || vl == "left" || vl == "right") {
                clear_sels.push(r.selector.clone());
            }
        }
    }

    if float_left_sels.is_empty() && float_right_sels.is_empty() {
        return html.to_string();
    }

    // Build targeted flex/inline-block overrides for common simple patterns:
    // 1. Inline span/badge inside a line (`parent > float-right` as last child, e.g., `.amount span { float: right }`)
    // 2. Adjacent float-left + float-right pair wrapped or inline-block aligned
    let mut extra_css = String::from("\n<style id=\"r0-preprocess-floats\">\n");
    let mut injected_any = false;

    for sel in &float_right_sels {
        // If selector ends with ` span` or ` strong` or ` b` (e.g. `.amount span`) -> flex space-between on parent
        if let Some((parent, child)) = sel.rsplit_once(' ') {
            let child = child.trim();
            if matches!(child, "span" | "strong" | "b" | "small" | "em" | ".right") {
                extra_css.push_str(&format!(
                    "{parent} {{ display: flex !important; justify-content: space-between !important; align-items: baseline; }}\n\
                     {sel} {{ float: none !important; }}\n"
                ));
                injected_any = true;
                continue;
            }
        }
        // Standalone float-right badge (e.g. `.flipbutton`): move out of flow via inline-block or absolute inside relative parent if single badge
        extra_css.push_str(&format!(
            "{sel} {{ float: none !important; display: inline-block !important; }}\n"
        ));
        injected_any = true;
    }

    for sel in &float_left_sels {
        extra_css.push_str(&format!(
            "{sel} {{ float: none !important; display: inline-block !important; vertical-align: top; }}\n"
        ));
        injected_any = true;
    }

    for sel in &clear_sels {
        extra_css.push_str(&format!("{sel} {{ clear: none !important; display: block !important; }}\n"));
    }

    // Handle explicit left+right split inside containers where a float-left is immediately followed by float-right
    let body_sel = Selector::parse("body *").unwrap();
    let mut pair_wrappers: Vec<(String, String)> = Vec::new();
    for el in doc.select(&body_sel) {
        let mut is_right_only = false;
        let mut has_prev_left = false;
        for s in &float_right_sels {
            if selector_matches_element(el, s) {
                is_right_only = true;
            }
        }
        if is_right_only {
            if let Some(prev) = el.prev_sibling().and_then(ElementRef::wrap) {
                for s in &float_left_sels {
                    if selector_matches_element(prev, s) {
                        has_prev_left = true;
                    }
                }
            }
            if has_prev_left {
                if let (Some(prev_cls), Some(cur_cls)) = (
                    el.prev_sibling()
                        .and_then(ElementRef::wrap)
                        .and_then(|p| p.value().attr("class")),
                    el.value().attr("class"),
                ) {
                    pair_wrappers.push((prev_cls.to_string(), cur_cls.to_string()));
                }
            }
        }
    }
    if !pair_wrappers.is_empty() {
        for (lc, rc) in pair_wrappers {
            let lsel = lc.split_whitespace().next().unwrap_or("");
            let rsel = rc.split_whitespace().next().unwrap_or("");
            if !lsel.is_empty() && !rsel.is_empty() {
                extra_css.push_str(&format!(
                    ".{lsel} {{ width: 50%; }}\n.{rsel} {{ width: 49%; text-align: right; }}\n"
                ));
            }
        }
    }

    extra_css.push_str("</style>\n");
    if !injected_any {
        return html.to_string();
    }

    let out_lower = html.to_ascii_lowercase();
    if let Some(idx) = out_lower.rfind("</head>") {
        format!("{}{}{}", &html[..idx], extra_css, &html[idx..])
    } else {
        format!("{html}{extra_css}")
    }
}

pub fn preprocess_html_for_blitz(html: &str, opts: PreprocessOptions) -> String {
    let lower = html.to_ascii_lowercase();
    let has_table = opts.convert_tables && lower.contains("<table");
    let has_float = opts.convert_simple_floats && lower.contains("float");
    if !has_table && !has_float {
        return html.to_string();
    }

    let mut result = html.to_string();
    if has_table {
        let doc = Html::parse_document(&result);
        let rules = parse_css_rules(&doc);
        let table_sel = Selector::parse("table").unwrap();
        let plans: Vec<TablePlan> = doc
            .select(&table_sel)
            .filter(|t| {
                // Only process outermost tables directly; nested tables remain inside cells
                !t.ancestors().skip(1).any(|a| {
                    ElementRef::wrap(a).is_some_and(|e| e.value().name() == "table")
                })
            })
            .map(|t| plan_table(t, &rules))
            .collect();
        result = inject_table_markers_and_css(&result, &plans);
    }

    if has_float {
        result = rewrite_simple_floats(&result);
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn untouched_when_no_table_or_float() {
        let src = "<!DOCTYPE html><html><head><style>body{display:flex;}</style></head><body><div>OK</div></body></html>";
        let out = preprocess_html_for_blitz(src, PreprocessOptions::default());
        assert_eq!(out, src);
    }

    #[test]
    fn converts_table_to_css_grid_with_colspan_and_proportional_tracks() {
        let src = r#"<!DOCTYPE html><html><head><style>
        .t { width: 100%; border-collapse: collapse; font-family: "Courier New", monospace; font-size: 10px; }
        .t th { border-bottom: 1px solid #000; }
        </style></head><body>
        <table class="t">
          <thead><tr><th>Item Description Very Long</th><th>Qty</th><th>Total</th></tr></thead>
          <tbody><tr><td>Organic Arabica Coffee 12oz</td><td>1</td><td>$14.50</td></tr>
          <tr><td colspan="2">Discount Applied</td><td>-$2.00</td></tr></tbody>
        </table></body></html>"#;

        let out = preprocess_html_for_blitz(src, PreprocessOptions::default());
        assert!(out.contains("data-r0-tbl=\"0\""));
        assert!(out.contains("display: grid !important"));
        assert!(out.contains("grid-template-columns:"));
        assert!(out.contains("display: contents !important"));
        assert!(out.contains("grid-column: span 2 !important"));
    }

    #[test]
    fn converts_simple_float_when_requested() {
        let src = r#"<!DOCTYPE html><html><head><style>
        .amount span { float: right; }
        </style></head><body><p class="amount">Fee <span>100</span></p></body></html>"#;
        let out = preprocess_html_for_blitz(
            src,
            PreprocessOptions {
                convert_tables: true,
                convert_simple_floats: true,
            },
        );
        assert!(out.contains("justify-content: space-between !important"));
        assert!(out.contains("float: none !important"));
    }
}
