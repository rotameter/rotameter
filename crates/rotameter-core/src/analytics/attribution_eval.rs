#![forbid(unsafe_code)]
//! Pure-Rust first-touch and last-touch goal/revenue attribution evaluator.

use std::collections::{BTreeMap, BTreeSet};

use crate::analytics::attribution::{
    AttributionModel, AttributionRow, AttributionSpec, ConversionEventRow, SessionTouchRow,
};

/// Evaluates first-touch or last-touch attribution and revenue across conversion events.
pub fn evaluate_attribution(
    spec: &AttributionSpec,
    touches: &[SessionTouchRow],
    conversions: &[ConversionEventRow],
) -> (u64, u64, f64, Vec<AttributionRow>) {
    let mut touches_by_visitor: BTreeMap<[u8; 16], Vec<(i64, &str)>> = BTreeMap::new();
    for touch in touches {
        let label = if touch.dim_value.trim().is_empty() {
            "(direct)"
        } else {
            touch.dim_value.as_str()
        };
        touches_by_visitor
            .entry(touch.visitor_id)
            .or_default()
            .push((touch.started_at_ms, label));
    }
    for list in touches_by_visitor.values_mut() {
        list.sort_by_key(|(ts, _)| *ts);
    }

    let mut total_conversions = 0_u64;
    let mut total_visitors: BTreeSet<[u8; 16]> = BTreeSet::new();
    let mut total_revenue = 0.0_f64;
    let mut agg: BTreeMap<String, (u64, BTreeSet<[u8; 16]>, f64)> = BTreeMap::new();

    for conv in conversions {
        let chosen = touches_by_visitor.get(&conv.visitor_id).and_then(|list| {
            let eligible = list.iter().filter(|(ts, _)| *ts <= conv.ts_ms);
            match spec.model {
                AttributionModel::FirstTouch => eligible.min_by_key(|(ts, _)| *ts),
                AttributionModel::LastTouch => eligible.max_by_key(|(ts, _)| *ts),
            }
            .map(|(_, label)| (*label).to_string())
        });
        let key = match chosen {
            Some(k) => k,
            None if spec.filters.is_empty() && spec.filter_expr.is_none() => "(direct)".to_string(),
            None => continue,
        };
        let rev = spec
            .revenue_prop
            .as_deref()
            .and_then(|prop| parse_revenue(conv.props_json.as_deref(), prop))
            .unwrap_or(0.0);

        total_conversions += 1;
        total_visitors.insert(conv.visitor_id);
        total_revenue += rev;
        let entry = agg.entry(key).or_insert_with(|| (0, BTreeSet::new(), 0.0));
        entry.0 += 1;
        entry.1.insert(conv.visitor_id);
        entry.2 += rev;
    }

    let mut rows: Vec<AttributionRow> = agg
        .into_iter()
        .map(|(key, (conversions, visitors, revenue))| AttributionRow {
            key,
            conversions,
            converting_visitors: u64::try_from(visitors.len()).unwrap_or(u64::MAX),
            conversion_share: share_u64(conversions, total_conversions),
            revenue,
            revenue_share: share_f64(revenue, total_revenue),
        })
        .collect();
    rows.sort_by(|a, b| {
        b.conversions
            .cmp(&a.conversions)
            .then_with(|| b.revenue.total_cmp(&a.revenue))
            .then_with(|| a.key.cmp(&b.key))
    });
    rows.truncate(usize::try_from(spec.limit).unwrap_or(usize::MAX));
    (
        total_conversions,
        u64::try_from(total_visitors.len()).unwrap_or(u64::MAX),
        total_revenue,
        rows,
    )
}

fn parse_revenue(props_json: Option<&str>, prop: &str) -> Option<f64> {
    let raw = props_json?;
    let val: serde_json::Value = serde_json::from_str(raw).ok()?;
    let field = val.get(prop)?;
    let num = match field {
        serde_json::Value::Number(n) => n.as_f64()?,
        serde_json::Value::String(s) => s.trim().parse::<f64>().ok()?,
        _ => return None,
    };
    (num.is_finite() && num >= 0.0).then_some(num)
}

#[allow(clippy::cast_precision_loss)]
fn share_u64(num: u64, den: u64) -> f64 {
    if den == 0 {
        0.0
    } else {
        (num as f64 / den as f64).clamp(0.0, 1.0)
    }
}

fn share_f64(num: f64, den: f64) -> f64 {
    if den <= f64::EPSILON {
        0.0
    } else {
        (num / den).clamp(0.0, 1.0)
    }
}
