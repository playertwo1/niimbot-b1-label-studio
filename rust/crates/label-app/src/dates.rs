//! Deterministic calendar date calculations (`dd/MM/yyyy`) matching `label-dates.ts` (E11).

use chrono::{Datelike, Local, NaiveDate, TimeDelta};

use crate::sequences::is_valid_variable_name;

pub const MIN_CALENDAR_YEAR: i32 = 1900;
pub const MAX_CALENDAR_YEAR: i32 = 2200;
pub const MAX_OFFSET_DAYS: i64 = 36_500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CalendarDate {
    pub year: i32,
    pub month: u32,
    pub day: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DateFieldsOptions {
    pub base_date: CalendarDate,
    pub target_base_var: String,
    pub include_expiry: bool,
    pub expiry_days: i64,
    pub target_expiry_var: String,
    pub include_review: bool,
    pub review_days: i64,
    pub target_review_var: String,
}

impl Default for DateFieldsOptions {
    fn default() -> Self {
        Self {
            base_date: today_calendar_date(),
            target_base_var: "fabricacao".to_string(),
            include_expiry: true,
            expiry_days: 30,
            target_expiry_var: "validade".to_string(),
            include_review: false,
            review_days: 180,
            target_review_var: "revisao".to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DateFieldsResult {
    pub base_date_formatted: String,
    pub expiry_date_formatted: Option<String>,
    pub review_date_formatted: Option<String>,
    pub time_zone: String,
}

pub fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

pub fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

pub fn is_valid_calendar_date(year: i32, month: u32, day: u32) -> bool {
    if !(MIN_CALENDAR_YEAR..=MAX_CALENDAR_YEAR).contains(&year) {
        return false;
    }
    let dim = days_in_month(year, month);
    dim > 0 && day >= 1 && day <= dim
}

/// Parses an ISO date (`yyyy-MM-dd`).
pub fn parse_iso_date(raw: &str) -> Option<CalendarDate> {
    let trimmed = raw.trim();
    let mut parts = trimmed.split('-');
    let y_str = parts.next()?;
    let m_str = parts.next()?;
    let d_str = parts.next()?;
    if parts.next().is_some() || y_str.len() != 4 || m_str.len() != 2 || d_str.len() != 2 {
        return None;
    }
    let year: i32 = y_str.parse().ok()?;
    let month: u32 = m_str.parse().ok()?;
    let day: u32 = d_str.parse().ok()?;
    if is_valid_calendar_date(year, month, day) {
        Some(CalendarDate { year, month, day })
    } else {
        None
    }
}

/// Parses a Brazilian formatted calendar date (`dd/MM/yyyy`).
pub fn parse_formatted_date(raw: &str) -> Option<CalendarDate> {
    let trimmed = raw.trim();
    let mut parts = trimmed.split('/');
    let d_str = parts.next()?;
    let m_str = parts.next()?;
    let y_str = parts.next()?;
    if parts.next().is_some() || d_str.len() != 2 || m_str.len() != 2 || y_str.len() != 4 {
        return None;
    }
    let day: u32 = d_str.parse().ok()?;
    let month: u32 = m_str.parse().ok()?;
    let year: i32 = y_str.parse().ok()?;
    if is_valid_calendar_date(year, month, day) {
        Some(CalendarDate { year, month, day })
    } else {
        None
    }
}

/// Parses either `dd/MM/yyyy` or `yyyy-MM-dd`.
pub fn parse_flexible_date(raw: &str) -> Option<CalendarDate> {
    parse_formatted_date(raw).or_else(|| parse_iso_date(raw))
}

pub fn format_calendar_date(date: CalendarDate) -> String {
    format!("{:02}/{:02}/{:04}", date.day, date.month, date.year)
}

pub fn format_calendar_date_iso(date: CalendarDate) -> String {
    format!("{:04}-{:02}-{:02}", date.year, date.month, date.day)
}

/// Adds calendar days without DST or UTC-shift bugs via `chrono::NaiveDate`.
pub fn add_days_to_calendar_date(date: CalendarDate, days: i64) -> Option<CalendarDate> {
    let naive = NaiveDate::from_ymd_opt(date.year, date.month, date.day)?;
    let shifted = naive.checked_add_signed(TimeDelta::days(days))?;
    Some(CalendarDate {
        year: shifted.year(),
        month: shifted.month(),
        day: shifted.day(),
    })
}

/// Returns today's calendar date in the user's local timezone (no UTC shift).
pub fn today_calendar_date() -> CalendarDate {
    let today = Local::now().date_naive();
    CalendarDate {
        year: today.year(),
        month: today.month(),
        day: today.day(),
    }
}

/// Returns a readable local UTC offset label for UI display.
pub fn local_timezone_label() -> String {
    let offset = Local::now().offset().to_string();
    format!("Local (UTC{offset})")
}

fn validate_offset_field(
    label: &str,
    var_label: &str,
    days: i64,
    var_name: &str,
    errors: &mut Vec<String>,
) {
    if days < 0 {
        errors.push(format!("O prazo de {label} em dias não pode ser negativo."));
    } else if days > MAX_OFFSET_DAYS {
        errors.push(format!(
            "O prazo de {label} excede o limite máximo suportado (100 anos)."
        ));
    }

    let trimmed = var_name.trim();
    if trimmed.is_empty() {
        errors.push(format!(
            "O nome da variável para data de {var_label} é obrigatório."
        ));
    } else if !is_valid_variable_name(trimmed) {
        errors.push(format!(
            "O nome da variável de {var_label} contém caracteres inválidos."
        ));
    }
}

pub fn validate_date_fields_options(opts: &DateFieldsOptions) -> Result<(), Vec<String>> {
    let mut errors = Vec::new();
    if !is_valid_calendar_date(opts.base_date.year, opts.base_date.month, opts.base_date.day) {
        errors.push("A data-base selecionada é inválida ou inexistente no calendário.".to_string());
    }

    let base_var = opts.target_base_var.trim();
    if base_var.is_empty() {
        errors.push("O nome da variável para data de fabricação/base é obrigatório.".to_string());
    } else if !is_valid_variable_name(base_var) {
        errors.push("O nome da variável de fabricação contém caracteres inválidos.".to_string());
    }

    if opts.include_expiry {
        validate_offset_field(
            "validade",
            "validade",
            opts.expiry_days,
            &opts.target_expiry_var,
            &mut errors,
        );
    }

    if opts.include_review {
        validate_offset_field(
            "revisão",
            "revisão",
            opts.review_days,
            &opts.target_review_var,
            &mut errors,
        );
    }

    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

pub fn calculate_date_fields(opts: &DateFieldsOptions) -> Result<DateFieldsResult, Vec<String>> {
    validate_date_fields_options(opts)?;
    let base_date_formatted = format_calendar_date(opts.base_date);
    let expiry_date_formatted = if opts.include_expiry {
        let shifted = add_days_to_calendar_date(opts.base_date, opts.expiry_days)
            .ok_or_else(|| vec!["Data de validade fora do intervalo suportado.".to_string()])?;
        Some(format_calendar_date(shifted))
    } else {
        None
    };
    let review_date_formatted = if opts.include_review {
        let shifted = add_days_to_calendar_date(opts.base_date, opts.review_days)
            .ok_or_else(|| vec!["Data de revisão fora do intervalo suportado.".to_string()])?;
        Some(format_calendar_date(shifted))
    } else {
        None
    };

    Ok(DateFieldsResult {
        base_date_formatted,
        expiry_date_formatted,
        review_date_formatted,
        time_zone: local_timezone_label(),
    })
}
