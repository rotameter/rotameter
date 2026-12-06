#![forbid(unsafe_code)]
//! Direct column bindings for `DuckDB` dimensions.

use rotameter_core::query::Dimension;

pub(crate) struct DuckDimBinding {
    pub(crate) key: &'static str,
    pub(crate) expr: &'static str,
    pub(crate) needs_events: bool,
}

pub(crate) const fn dim_binding(dim: Dimension) -> DuckDimBinding {
    match dim {
        Dimension::Path => DuckDimBinding {
            key: "path",
            expr: "e.path",
            needs_events: true,
        },
        Dimension::EntryPage => DuckDimBinding {
            key: "entry_page",
            expr: "s.entry_path",
            needs_events: false,
        },
        Dimension::ExitPage => DuckDimBinding {
            key: "exit_page",
            expr: "s.exit_path",
            needs_events: false,
        },
        Dimension::Source => DuckDimBinding {
            key: "source",
            expr: "s.ref_host",
            needs_events: false,
        },
        Dimension::Referrer => DuckDimBinding {
            key: "referrer",
            expr: "s.ref_host",
            needs_events: false,
        },
        Dimension::Channel => DuckDimBinding {
            key: "channel",
            expr: "s.channel",
            needs_events: false,
        },
        Dimension::Country => DuckDimBinding {
            key: "country",
            expr: "s.country",
            needs_events: false,
        },
        Dimension::Region => DuckDimBinding {
            key: "region",
            expr: "s.region",
            needs_events: false,
        },
        Dimension::Browser => DuckDimBinding {
            key: "browser",
            expr: "s.browser",
            needs_events: false,
        },
        Dimension::Os => DuckDimBinding {
            key: "os",
            expr: "s.os",
            needs_events: false,
        },
        Dimension::Device => DuckDimBinding {
            key: "device",
            expr: "CASE s.device_type WHEN 1 THEN 'desktop' WHEN 2 THEN 'mobile' WHEN 3 THEN 'tablet' ELSE 'unknown' END",
            needs_events: false,
        },
        Dimension::Viewport => DuckDimBinding {
            key: "viewport",
            expr: "CASE s.viewport_class WHEN 1 THEN 'xs' WHEN 2 THEN 'sm' WHEN 3 THEN 'md' WHEN 4 THEN 'lg' WHEN 5 THEN 'xl' ELSE 'unknown' END",
            needs_events: false,
        },
        Dimension::EventName => DuckDimBinding {
            key: "event_name",
            expr: "e.event_kind",
            needs_events: true,
        },
        Dimension::UtmSource => DuckDimBinding {
            key: "utm_source",
            expr: "COALESCE(s.utm_source, '')",
            needs_events: false,
        },
        Dimension::UtmMedium => DuckDimBinding {
            key: "utm_medium",
            expr: "COALESCE(s.utm_medium, '')",
            needs_events: false,
        },
        Dimension::UtmCampaign => DuckDimBinding {
            key: "utm_campaign",
            expr: "COALESCE(s.utm_campaign, '')",
            needs_events: false,
        },
    }
}
