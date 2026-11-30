#![forbid(unsafe_code)]
//! Embedded prebuilt static Web UI asset bundle for `rotameter-server`.

mod embedded {
    include!(concat!(env!("OUT_DIR"), "/embedded_ui.rs"));
}

/// Hard ceiling (1.5 MiB) enforced on the compressed embedded asset bundle.
pub const MAX_EMBEDDED_BYTES: usize = 1_572_864;

/// Returns `true` when compiled without a built `dist/` bundle (placeholder HTML fallback).
pub fn is_placeholder() -> bool {
    embedded::IS_PLACEHOLDER
}

/// Looks up an embedded asset by relative path (without leading slash).
///
/// When `accept_gzip` is `true`, prefers a precompressed `<rel>.gz` entry and returns
/// `(bytes, true)`. Otherwise falls back to the uncompressed asset `(bytes, false)`.
pub fn get_asset(rel: &str, accept_gzip: bool) -> Option<(&'static [u8], bool)> {
    if accept_gzip {
        let gz_key = format!("{rel}.gz");
        if let Some((_, bytes)) = embedded::EMBEDDED_ASSETS.iter().find(|(p, _)| *p == gz_key) {
            return Some((bytes, true));
        }
    }
    embedded::EMBEDDED_ASSETS
        .iter()
        .find(|(p, _)| *p == rel)
        .map(|(_, bytes)| (*bytes, false))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_index_html_is_present_and_missing_returns_none() {
        let (bytes, is_gz) = get_asset("index.html", false).expect("index.html must exist");
        assert!(!is_gz);
        assert_ne!(bytes, []);
        assert!(get_asset("does-not-exist-anywhere.js", true).is_none());
    }
}
