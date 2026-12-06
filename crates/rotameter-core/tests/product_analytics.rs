#![forbid(unsafe_code)]
//! Unit tests for pure funnel, flow, and attribution evaluators in `rotameter-core`.

use rotameter_core::analytics::{
    AttributionModel, AttributionSpec, ConversionEventRow, FlowDirection, FlowEventRow, FlowSpec,
    FunnelEventRow, FunnelOrder, FunnelScope, FunnelSpec, FunnelStep, SessionTouchRow,
    evaluate_attribution, evaluate_flows, evaluate_funnel,
};
use rotameter_core::id::SiteRef;
use rotameter_core::query::{Dimension, RangePreset, TimeRange};

fn range_7d() -> TimeRange {
    TimeRange::Preset {
        preset: RangePreset::Days7,
    }
}

fn step_path(label: &str, path: &str) -> FunnelStep {
    FunnelStep {
        label: Some(label.to_string()),
        event_name: Some("pageview".to_string()),
        path_eq: Some(path.to_string()),
        path_prefix: None,
        path_regex: None,
    }
}

#[test]
fn funnel_ordered_unordered_and_visitor_scope() {
    let rows = vec![
        FunnelEventRow {
            session_id: [1; 16],
            visitor_id: [10; 16],
            ts_ms: 1_000,
            seq_in_session: 1,
            event_name: "pageview".into(),
            path: "/".into(),
        },
        FunnelEventRow {
            session_id: [1; 16],
            visitor_id: [10; 16],
            ts_ms: 3_000,
            seq_in_session: 2,
            event_name: "pageview".into(),
            path: "/pricing".into(),
        },
        FunnelEventRow {
            session_id: [2; 16],
            visitor_id: [10; 16],
            ts_ms: 9_000,
            seq_in_session: 1,
            event_name: "signup".into(),
            path: "/signup".into(),
        },
        FunnelEventRow {
            session_id: [3; 16],
            visitor_id: [20; 16],
            ts_ms: 2_000,
            seq_in_session: 1,
            event_name: "pageview".into(),
            path: "/pricing".into(),
        },
        FunnelEventRow {
            session_id: [3; 16],
            visitor_id: [20; 16],
            ts_ms: 4_000,
            seq_in_session: 2,
            event_name: "pageview".into(),
            path: "/".into(),
        },
    ];

    let steps = vec![
        step_path("Landing", "/"),
        step_path("Pricing", "/pricing"),
        FunnelStep {
            label: Some("Signup".into()),
            event_name: Some("signup".into()),
            path_eq: None,
            path_prefix: Some("/sign".into()),
            path_regex: None,
        },
    ];

    let ordered = FunnelSpec {
        site_id: SiteRef::Slug("example.com".into()),
        range: range_7d(),
        steps: steps.clone(),
        order: FunnelOrder::Ordered,
        scope: FunnelScope::Session,
        window_secs: None,
        filters: vec![],
        filter_expr: None,
    };
    let (res, overall) = evaluate_funnel(&ordered, &rows).unwrap();
    assert_eq!(res[0].entered, 2);
    assert_eq!(res[1].entered, 1);
    assert_eq!(res[1].drop_off, 1);
    assert_eq!(res[1].median_time_from_prev_ms, Some(2_000));
    assert_eq!(res[2].entered, 0);
    assert!((overall - 0.0).abs() < 1e-6);

    let visitor_ordered = FunnelSpec {
        scope: FunnelScope::Visitor,
        ..ordered.clone()
    };
    let (vis_steps, vis_rate) = evaluate_funnel(&visitor_ordered, &rows).unwrap();
    assert_eq!(vis_steps[0].entered, 2);
    assert_eq!(vis_steps[1].entered, 1);
    assert_eq!(vis_steps[2].entered, 1);
    assert!((vis_rate - 0.5).abs() < 1e-6);

    let unordered = FunnelSpec {
        order: FunnelOrder::Unordered,
        steps: steps[..2].to_vec(),
        ..ordered
    };
    let (unord_steps, unord_rate) = evaluate_funnel(&unordered, &rows).unwrap();
    assert_eq!(unord_steps[0].entered, 2);
    assert_eq!(unord_steps[1].entered, 2);
    assert!((unord_rate - 1.0).abs() < 1e-6);
}

#[test]
fn flows_forward_backward_and_collapse() {
    let rows = vec![
        FlowEventRow {
            session_id: [1; 16],
            ts_ms: 10,
            seq_in_session: 1,
            path: "/".into(),
        },
        FlowEventRow {
            session_id: [1; 16],
            ts_ms: 20,
            seq_in_session: 2,
            path: "/".into(),
        },
        FlowEventRow {
            session_id: [1; 16],
            ts_ms: 30,
            seq_in_session: 3,
            path: "/docs".into(),
        },
        FlowEventRow {
            session_id: [2; 16],
            ts_ms: 15,
            seq_in_session: 1,
            path: "/".into(),
        },
        FlowEventRow {
            session_id: [2; 16],
            ts_ms: 25,
            seq_in_session: 2,
            path: "/pricing".into(),
        },
    ];
    let spec = FlowSpec {
        site_id: SiteRef::Slug("example.com".into()),
        range: range_7d(),
        direction: FlowDirection::Forward,
        anchor_path: None,
        max_steps: 3,
        top_nodes_per_step: 5,
        filters: vec![],
        filter_expr: None,
    };
    let (nodes, links) = evaluate_flows(&spec, &rows).unwrap();
    assert!(nodes.iter().any(|n| n.id == "0:/" && n.sessions == 2));
    assert!(
        links
            .iter()
            .any(|l| l.source == "0:/" && l.target == "1:/docs" && l.sessions == 1)
    );
    assert!(
        links
            .iter()
            .any(|l| l.source == "1:/docs" && l.target == "2:(exit)" && l.sessions == 1)
    );

    let back = FlowSpec {
        direction: FlowDirection::Backward,
        anchor_path: Some("/docs".into()),
        max_steps: 2,
        ..spec
    };
    let (_, back_links) = evaluate_flows(&back, &rows).unwrap();
    assert_eq!(back_links.len(), 1);
    assert_eq!(back_links[0].source, "0:/");
    assert_eq!(back_links[0].target, "1:/docs");
}

#[test]
fn attribution_first_vs_last_touch_and_revenue() {
    let touches = vec![
        SessionTouchRow {
            visitor_id: [1; 16],
            started_at_ms: 1_000,
            dim_value: "Organic Search".into(),
        },
        SessionTouchRow {
            visitor_id: [1; 16],
            started_at_ms: 2_000,
            dim_value: "Social".into(),
        },
        SessionTouchRow {
            visitor_id: [1; 16],
            started_at_ms: 9_000,
            dim_value: "Direct".into(),
        },
    ];
    let conversions = vec![
        ConversionEventRow {
            visitor_id: [1; 16],
            ts_ms: 5_000,
            props_json: Some(r#"{"revenue": 49.5}"#.into()),
        },
        ConversionEventRow {
            visitor_id: [1; 16],
            ts_ms: 6_000,
            props_json: Some(r#"{"revenue": "10.5"}"#.into()),
        },
    ];
    let first_spec = AttributionSpec {
        site_id: SiteRef::Slug("example.com".into()),
        range: range_7d(),
        goal_event: "purchase".into(),
        goal_path_prefix: None,
        revenue_prop: Some("revenue".into()),
        model: AttributionModel::FirstTouch,
        dimension: Dimension::Channel,
        filters: vec![],
        filter_expr: None,
        limit: 20,
    };
    let (cnt, visitors, rev, rows) = evaluate_attribution(&first_spec, &touches, &conversions);
    assert_eq!((cnt, visitors), (2, 1));
    assert!((rev - 60.0).abs() < 1e-6);
    assert_eq!(rows[0].key, "Organic Search");

    let last_spec = AttributionSpec {
        model: AttributionModel::LastTouch,
        ..first_spec
    };
    let (_, _, _, last_rows) = evaluate_attribution(&last_spec, &touches, &conversions);
    assert_eq!(last_rows[0].key, "Social");
}
