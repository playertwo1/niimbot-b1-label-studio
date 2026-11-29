//! RFC-4180 CSV parser/serializer and `{{var}}` placeholder extractor for template variables.

use label_core::model::{Variable, VariableType};
use std::collections::{BTreeMap, BTreeSet};

/// Parsed result of a CSV variable table (header = variable names, rows = print data rows).
#[derive(Debug, Clone, PartialEq)]
pub struct ParsedCsvVariables {
    pub variables: Vec<Variable>,
    pub print_rows: Vec<BTreeMap<String, String>>,
    pub first_row_values: BTreeMap<String, String>,
}

/// Extracts all valid `{{name}}` placeholders (`[A-Za-z0-9_]+`) in `input` into `out`.
pub fn extract_placeholders(input: &str, out: &mut BTreeSet<String>) {
    let bytes = input.as_bytes();
    let mut i = 0;
    while i + 3 < bytes.len() {
        if bytes[i] == b'{' && bytes[i + 1] == b'{' {
            if let Some(end_rel) = input[i + 2..].find("}}") {
                let inner = input[i + 2..i + 2 + end_rel].trim();
                if !inner.is_empty()
                    && inner
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_')
                {
                    out.insert(inner.to_string());
                }
                i = i + 2 + end_rel + 2;
                continue;
            }
        }
        i += 1;
    }
}

fn quote_csv_field(val: &str) -> String {
    if val.contains([',', '"', '\n', '\r']) {
        let escaped = val.replace('"', "\"\"");
        format!("\"{escaped}\"")
    } else {
        val.to_string()
    }
}

/// Serializes variables and print rows into an RFC-4180 CSV string.
///
/// If `rows` is empty and `variables` is non-empty, emits a single row populated from `active_values`.
pub fn serialize_csv_variables(
    variables: &[Variable],
    rows: &[BTreeMap<String, String>],
    active_values: &BTreeMap<String, String>,
) -> String {
    if variables.is_empty() {
        return String::new();
    }
    let header = variables
        .iter()
        .map(|v| quote_csv_field(&v.name))
        .collect::<Vec<_>>()
        .join(",");

    let mut lines = vec![header];
    if rows.is_empty() {
        let row = variables
            .iter()
            .map(|v| {
                let val = active_values
                    .get(&v.name)
                    .or(v.default.as_ref())
                    .map(String::as_str)
                    .unwrap_or("");
                quote_csv_field(val)
            })
            .collect::<Vec<_>>()
            .join(",");
        lines.push(row);
    } else {
        for r in rows {
            let line = variables
                .iter()
                .map(|v| quote_csv_field(r.get(&v.name).map(String::as_str).unwrap_or("")))
                .collect::<Vec<_>>()
                .join(",");
            lines.push(line);
        }
    }
    lines.join("\n")
}

/// Parses RFC-4180 CSV text into rows of fields, supporting quoted multi-line fields and `""` escapes.
fn parse_csv_records(text: &str) -> Vec<Vec<String>> {
    let mut records: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut chars = text.chars().peekable();

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                field.push(ch);
            }
        } else {
            match ch {
                '"' if field.is_empty() => {
                    in_quotes = true;
                }
                ',' => {
                    row.push(std::mem::take(&mut field));
                }
                '\r' => {
                    if chars.peek() == Some(&'\n') {
                        chars.next();
                    }
                    row.push(std::mem::take(&mut field));
                    if !(row.len() == 1 && row[0].is_empty()) {
                        records.push(std::mem::take(&mut row));
                    } else {
                        row.clear();
                    }
                }
                '\n' => {
                    row.push(std::mem::take(&mut field));
                    if !(row.len() == 1 && row[0].is_empty()) {
                        records.push(std::mem::take(&mut row));
                    } else {
                        row.clear();
                    }
                }
                other => field.push(other),
            }
        }
    }

    if !field.is_empty() || !row.is_empty() {
        row.push(field);
        if !(row.len() == 1 && row[0].is_empty()) {
            records.push(row);
        }
    }

    records
}

/// Parses CSV (or legacy TSV header) text into template variables, print rows, and preview row values.
pub fn parse_csv_variables(raw_text: &str) -> Result<ParsedCsvVariables, String> {
    let trimmed_bom = raw_text.trim_start_matches('\u{feff}');
    let first_line = trimmed_bom.lines().next().unwrap_or("");
    let normalized = if first_line.contains('\t') && !first_line.contains(',') {
        trimmed_bom.replace('\t', ",")
    } else {
        trimmed_bom.to_string()
    };

    let records = parse_csv_records(&normalized);
    let Some(header_row) = records.first() else {
        return Err("CSV vazio: informe ao menos a linha de cabeçalho com os nomes das variáveis.".into());
    };

    let mut seen = BTreeSet::new();
    let mut col_names: Vec<(usize, String)> = Vec::new();
    for (idx, cell) in header_row.iter().enumerate() {
        let name = cell.trim();
        if name.is_empty() {
            continue;
        }
        if !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            return Err(format!(
                "Nome de variável inválido no cabeçalho CSV: \"{name}\". Use apenas letras, números e '_'."
            ));
        }
        if seen.insert(name.to_string()) {
            col_names.push((idx, name.to_string()));
        }
    }

    if col_names.is_empty() {
        return Err("Cabeçalho CSV sem nomes de variáveis válidos.".into());
    }

    let mut print_rows = Vec::new();
    for rec in records.iter().skip(1) {
        let mut map = BTreeMap::new();
        for (col_idx, name) in &col_names {
            let val = rec.get(*col_idx).cloned().unwrap_or_default();
            map.insert(name.clone(), val);
        }
        print_rows.push(map);
    }

    let first_row = print_rows.first().cloned().unwrap_or_default();
    let variables = col_names
        .iter()
        .map(|(_, name)| Variable {
            name: name.clone(),
            kind: VariableType::Text,
            default: first_row.get(name).cloned(),
            extra: BTreeMap::new(),
        })
        .collect();

    Ok(ParsedCsvVariables {
        variables,
        print_rows,
        first_row_values: first_row,
    })
}
