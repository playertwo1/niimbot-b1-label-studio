//! Sequential numeric batch generator with prefix/suffix matching `sequence-generator.ts` (E10).

use std::collections::BTreeMap;

/// Maximum labels generated per invocation (matching TS `MAX_SEQUENCE_COUNT`).
pub const MAX_SEQUENCE_COUNT: i64 = 1000;
/// Maximum zero-padding width (matching TS `SequenceModal.tsx`).
pub const MAX_MIN_DIGITS: i64 = 10;
/// JavaScript `Number.MAX_SAFE_INTEGER` (2^53 - 1) for parity with TS overflow checks.
pub const MAX_SAFE_INT: i64 = 9_007_199_254_740_991;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum SequenceApplyMode {
    Replace,
    #[default]
    Append,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SequenceOptions {
    pub target_variable: String,
    pub prefix: String,
    pub suffix: String,
    pub start: i64,
    pub step: i64,
    pub count: i64,
    pub min_digits: i64,
}

impl Default for SequenceOptions {
    fn default() -> Self {
        Self {
            target_variable: "codigo".to_string(),
            prefix: "CABO-".to_string(),
            suffix: String::new(),
            start: 1,
            step: 1,
            count: 50,
            min_digits: 3,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SequencePreview {
    pub first: String,
    pub last: String,
    pub count: usize,
}

/// Validates a template variable identifier compatible with `{{var}}` and RFC-4180 CSV headers.
pub fn is_valid_variable_name(name: &str) -> bool {
    !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// Validates sequence parameters against E10 rules and safe integer bounds.
pub fn validate_sequence_options(opts: &SequenceOptions) -> Result<(), Vec<String>> {
    let mut errors = Vec::new();
    let var_name = opts.target_variable.trim();
    if var_name.is_empty() {
        errors.push("O nome da variável de destino é obrigatório.".to_string());
    } else if !is_valid_variable_name(var_name) {
        errors.push(
            "O nome da variável contém caracteres inválidos. Use apenas letras ASCII, números ou '_'."
                .to_string(),
        );
    }

    if opts.start < 0 {
        errors.push("O valor inicial não pode ser negativo.".to_string());
    } else if opts.start > MAX_SAFE_INT {
        errors.push("O valor inicial excede o limite seguro de inteiros.".to_string());
    }

    if opts.step <= 0 {
        errors.push("O incremento deve ser um número positivo maior que zero.".to_string());
    } else if opts.step > MAX_SAFE_INT {
        errors.push("O incremento excede o limite seguro de inteiros.".to_string());
    }

    if opts.count <= 0 {
        errors.push("A quantidade deve ser maior que zero.".to_string());
    } else if opts.count > MAX_SEQUENCE_COUNT {
        errors.push(format!(
            "A quantidade máxima permitida por geração é de {MAX_SEQUENCE_COUNT} etiquetas."
        ));
    }

    if opts.min_digits < 0 || opts.min_digits > MAX_MIN_DIGITS {
        errors.push(format!(
            "O mínimo de dígitos deve estar entre 0 e {MAX_MIN_DIGITS}."
        ));
    }

    if opts.start >= 0 && opts.step > 0 && opts.count > 0 {
        let end = opts
            .count
            .checked_sub(1)
            .and_then(|n| n.checked_mul(opts.step))
            .and_then(|delta| opts.start.checked_add(delta));
        if end.is_none_or(|val| val > MAX_SAFE_INT) {
            errors.push(
                "A sequência resultará em overflow numérico além dos limites seguros.".to_string(),
            );
        }
    }

    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

/// Formats a single integer sequence value with zero padding, prefix, and suffix.
pub fn format_sequence_value(num: i64, min_digits: i64, prefix: &str, suffix: &str) -> String {
    let width = min_digits.clamp(0, MAX_MIN_DIGITS) as usize;
    let num_str = format!("{num:0>width$}");
    format!("{prefix}{num_str}{suffix}")
}

/// Computes the first, last, and total count preview without materializing all values.
pub fn preview_sequence(opts: &SequenceOptions) -> Result<SequencePreview, Vec<String>> {
    validate_sequence_options(opts)?;
    let first = format_sequence_value(opts.start, opts.min_digits, &opts.prefix, &opts.suffix);
    let last_num = opts.start + (opts.count - 1) * opts.step;
    let last = format_sequence_value(last_num, opts.min_digits, &opts.prefix, &opts.suffix);
    Ok(SequencePreview {
        first,
        last,
        count: opts.count as usize,
    })
}

/// Generates all sequence strings deterministically after validating bounds.
pub fn generate_sequence_values(opts: &SequenceOptions) -> Result<Vec<String>, Vec<String>> {
    validate_sequence_options(opts)?;
    let count = opts.count as usize;
    let mut values = Vec::with_capacity(count);
    let mut current = opts.start;
    for _ in 0..count {
        values.push(format_sequence_value(
            current,
            opts.min_digits,
            &opts.prefix,
            &opts.suffix,
        ));
        current += opts.step;
    }
    Ok(values)
}

/// Applies generated sequence values to print rows in `Replace` or `Append` mode.
pub fn apply_sequence_to_rows(
    existing_rows: &[BTreeMap<String, String>],
    sequence_values: &[String],
    target_variable: &str,
    mode: SequenceApplyMode,
    default_other_values: &BTreeMap<String, String>,
) -> Vec<BTreeMap<String, String>> {
    let new_rows = sequence_values.iter().map(|val| {
        let mut row = default_other_values.clone();
        row.insert(target_variable.to_string(), val.clone());
        row
    });

    match mode {
        SequenceApplyMode::Replace => new_rows.collect(),
        SequenceApplyMode::Append => {
            let mut out = Vec::with_capacity(existing_rows.len() + sequence_values.len());
            out.extend(existing_rows.iter().cloned());
            out.extend(new_rows);
            out
        }
    }
}
