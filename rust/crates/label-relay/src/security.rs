use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::http::{header, HeaderMap};

use crate::error::{RelayError, Result};

const TOKEN_HEADER: &str = "x-relay-token";

/// Simple per-IP counter that resets every minute.
pub struct RateLimiter {
    max: u32,
    window: Duration,
    hits: Mutex<HashMap<IpAddr, (Instant, u32)>>,
}

impl RateLimiter {
    #[must_use]
    pub fn new(max_per_minute: u32) -> Self {
        Self {
            max: max_per_minute.max(1),
            window: Duration::from_secs(60),
            hits: Mutex::new(HashMap::new()),
        }
    }

    pub fn check(&self, ip: IpAddr) -> Result<()> {
        let mut hits = self
            .hits
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let now = Instant::now();
        hits.retain(|_, (start, _)| now.duration_since(*start) < self.window);
        let entry = hits.entry(ip).or_insert((now, 0));
        if now.duration_since(entry.0) >= self.window {
            *entry = (now, 0);
        }
        if entry.1 >= self.max {
            return Err(RelayError::RateLimited);
        }
        entry.1 = entry.1.saturating_add(1);
        Ok(())
    }
}

pub fn extract_token(
    headers: &HeaderMap,
    query: &HashMap<String, String>,
    allow_query: bool,
) -> Option<String> {
    if let Some(v) = headers.get(TOKEN_HEADER).and_then(|v| v.to_str().ok()) {
        if !v.is_empty() {
            return Some(v.to_owned());
        }
    }
    if let Some(v) = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
    {
        let rest = v
            .strip_prefix("Bearer ")
            .or_else(|| v.strip_prefix("bearer "));
        if let Some(token) = rest {
            if !token.is_empty() {
                return Some(token.to_owned());
            }
        }
    }
    if allow_query {
        if let Some(q) = query.get("token") {
            if !q.is_empty() {
                return Some(q.clone());
            }
        }
    }
    None
}

pub fn check_token(
    required: bool,
    expected: Option<&str>,
    headers: &HeaderMap,
    query: &HashMap<String, String>,
    allow_query: bool,
) -> Result<()> {
    let Some(expected) = expected.filter(|t| !t.is_empty()) else {
        if required {
            return Err(RelayError::LanRequiresToken);
        }
        return Ok(());
    };
    if !required && expected.is_empty() {
        return Ok(());
    }
    // When a token is configured, every request must present it — including loopback.
    let presented = extract_token(headers, query, allow_query).ok_or(RelayError::Unauthorized)?;
    if tokens_eq(&presented, expected) {
        Ok(())
    } else {
        Err(RelayError::Unauthorized)
    }
}

fn tokens_eq(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.bytes()
        .zip(b.bytes())
        .fold(0u8, |acc, (x, y)| acc | (x ^ y))
        == 0
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use std::net::Ipv4Addr;

    #[test]
    fn rate_limiter_trips() {
        let lim = RateLimiter::new(2);
        let ip = IpAddr::V4(Ipv4Addr::LOCALHOST);
        assert!(lim.check(ip).is_ok());
        assert!(lim.check(ip).is_ok());
        assert!(matches!(lim.check(ip), Err(RelayError::RateLimited)));
    }

    #[test]
    fn header_and_query_tokens() {
        let mut headers = HeaderMap::new();
        headers.insert(TOKEN_HEADER, "abc".parse().expect("header"));
        let q = HashMap::new();
        assert_eq!(extract_token(&headers, &q, false).as_deref(), Some("abc"));
        let mut q = HashMap::new();
        q.insert("token".into(), "from-query".into());
        assert!(extract_token(&HeaderMap::new(), &q, false).is_none());
        assert_eq!(
            extract_token(&HeaderMap::new(), &q, true).as_deref(),
            Some("from-query")
        );
    }
}
