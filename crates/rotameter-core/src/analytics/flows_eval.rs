#![forbid(unsafe_code)]
//! Pure-Rust evaluation of page-transition user flow DAGs.

use std::collections::{BTreeMap, BTreeSet};

use crate::analytics::flows::{FlowDirection, FlowEventRow, FlowLink, FlowNode, FlowSpec};
use crate::error::CoreError;

/// Evaluates forward or backward page-transition DAG nodes and links from ordered pageview rows.
///
/// # Errors
///
/// Returns [`CoreError::InvalidQuery`] if `spec` fails validation.
pub fn evaluate_flows(
    spec: &FlowSpec,
    rows: &[FlowEventRow],
) -> Result<(Vec<FlowNode>, Vec<FlowLink>), CoreError> {
    spec.validate()?;
    let mut by_session: BTreeMap<[u8; 16], Vec<&FlowEventRow>> = BTreeMap::new();
    for row in rows {
        by_session.entry(row.session_id).or_default().push(row);
    }

    let max_steps = usize::from(spec.max_steps);
    let anchor = spec
        .anchor_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let mut sequences: Vec<Vec<String>> = Vec::new();
    for mut events in by_session.into_values() {
        events.sort_by_key(|r| (r.ts_ms, r.seq_in_session));
        let collapsed = collapse_consecutive(&events);
        if let Some(seq) = extract_sequence(&collapsed, spec.direction, anchor, max_steps) {
            sequences.push(seq);
        }
    }

    let kept_by_step =
        compute_kept_labels(&sequences, max_steps, usize::from(spec.top_nodes_per_step));
    let mut node_counts: BTreeMap<(u8, String), u64> = BTreeMap::new();
    let mut link_counts: BTreeMap<(u8, String, String), u64> = BTreeMap::new();

    for seq in &sequences {
        let mapped: Vec<String> = seq
            .iter()
            .enumerate()
            .map(|(step, label)| {
                if kept_by_step[step].contains(label) {
                    label.clone()
                } else {
                    "(other)".to_string()
                }
            })
            .collect();
        for (idx, label) in mapped.iter().enumerate() {
            let step = u8::try_from(idx).unwrap_or(u8::MAX);
            *node_counts.entry((step, label.clone())).or_insert(0) += 1;
            if idx + 1 < mapped.len() {
                *link_counts
                    .entry((step, label.clone(), mapped[idx + 1].clone()))
                    .or_insert(0) += 1;
            }
        }
    }

    let mut nodes: Vec<FlowNode> = node_counts
        .iter()
        .map(|((step, label), &sessions)| FlowNode {
            id: format!("{step}:{label}"),
            step: *step,
            label: label.clone(),
            sessions,
        })
        .collect();
    nodes.sort_by(|a, b| {
        a.step
            .cmp(&b.step)
            .then_with(|| b.sessions.cmp(&a.sessions))
            .then_with(|| a.label.cmp(&b.label))
    });

    let mut links: Vec<FlowLink> = link_counts
        .into_iter()
        .map(|((step, src, dst), sessions)| {
            let src_total = node_counts.get(&(step, src.clone())).copied().unwrap_or(0);
            FlowLink {
                source: format!("{step}:{src}"),
                target: format!("{}:{dst}", step + 1),
                step,
                sessions,
                pct_of_source: ratio(sessions, src_total),
            }
        })
        .collect();
    links.sort_by(|a, b| {
        a.step
            .cmp(&b.step)
            .then_with(|| b.sessions.cmp(&a.sessions))
            .then_with(|| a.source.cmp(&b.source))
    });
    Ok((nodes, links))
}

fn collapse_consecutive(events: &[&FlowEventRow]) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(events.len());
    for row in events {
        if out.last().is_some_and(|prev| prev == &row.path) {
            continue;
        }
        out.push(row.path.clone());
    }
    out
}

fn extract_sequence(
    paths: &[String],
    dir: FlowDirection,
    anchor: Option<&str>,
    max_steps: usize,
) -> Option<Vec<String>> {
    if paths.is_empty() {
        return None;
    }
    match dir {
        FlowDirection::Forward => {
            let start = match anchor {
                Some(target) => paths.iter().position(|p| p == target)?,
                None => 0,
            };
            let mut seq: Vec<String> = paths[start..].iter().take(max_steps).cloned().collect();
            if seq.len() < max_steps {
                seq.push("(exit)".to_string());
            }
            Some(seq)
        }
        FlowDirection::Backward => {
            let end_idx = match anchor {
                Some(target) => paths.iter().rposition(|p| p == target)?,
                None => paths.len() - 1,
            };
            let start = end_idx.saturating_sub(max_steps - 1);
            Some(paths[start..=end_idx].to_vec())
        }
    }
}

fn compute_kept_labels(
    sequences: &[Vec<String>],
    max_steps: usize,
    top_n: usize,
) -> Vec<BTreeSet<String>> {
    let mut freq: Vec<BTreeMap<String, u64>> = vec![BTreeMap::new(); max_steps];
    for seq in sequences {
        for (step, label) in seq.iter().enumerate().take(max_steps) {
            *freq[step].entry(label.clone()).or_insert(0) += 1;
        }
    }
    freq.into_iter()
        .map(|counts| {
            let mut ranked: Vec<(String, u64)> = counts.into_iter().collect();
            ranked.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
            let mut kept = BTreeSet::new();
            for (label, _) in ranked.into_iter().take(top_n) {
                kept.insert(label);
            }
            kept
        })
        .collect()
}

#[allow(clippy::cast_precision_loss)]
fn ratio(num: u64, den: u64) -> f64 {
    if den == 0 {
        0.0
    } else {
        (num as f64 / den as f64).clamp(0.0, 1.0)
    }
}
