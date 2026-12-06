#![forbid(unsafe_code)]
//! Pure-Rust evaluation of ordered and unordered multi-step conversion funnels.

use std::collections::BTreeMap;

use regex::Regex;

use crate::analytics::funnel::{
    FunnelEventRow, FunnelOrder, FunnelScope, FunnelSpec, FunnelStep, FunnelStepResult,
};
use crate::error::CoreError;
use crate::query::compile_bounded_regex;

struct CompiledStep<'a> {
    step: &'a FunnelStep,
    regex: Option<Regex>,
}

impl<'a> CompiledStep<'a> {
    fn compile(step: &'a FunnelStep) -> Result<Self, CoreError> {
        let regex = step
            .path_regex
            .as_deref()
            .map(compile_bounded_regex)
            .transpose()?;
        Ok(Self { step, regex })
    }

    fn matches(&self, row: &FunnelEventRow) -> bool {
        if let Some(ev) = &self.step.event_name
            && row.event_name != *ev
        {
            return false;
        }
        if let Some(eq) = &self.step.path_eq
            && row.path != *eq
        {
            return false;
        }
        if let Some(prefix) = &self.step.path_prefix
            && !row.path.starts_with(prefix)
        {
            return false;
        }
        if let Some(re) = &self.regex
            && !re.is_match(&row.path)
        {
            return false;
        }
        true
    }
}

/// Evaluates ordered or unordered funnel conversion counts, drop-off rates, and transition medians.
///
/// # Errors
///
/// Returns [`CoreError::InvalidQuery`] if `spec` fails validation.
pub fn evaluate_funnel(
    spec: &FunnelSpec,
    rows: &[FunnelEventRow],
) -> Result<(Vec<FunnelStepResult>, f64), CoreError> {
    spec.validate()?;
    let compiled: Vec<CompiledStep<'_>> = spec
        .steps
        .iter()
        .map(CompiledStep::compile)
        .collect::<Result<_, _>>()?;
    let window_ms = spec
        .window_secs
        .map(|s| i64::try_from(s.saturating_mul(1_000)).unwrap_or(i64::MAX));

    let mut groups: BTreeMap<[u8; 16], Vec<&FunnelEventRow>> = BTreeMap::new();
    for row in rows {
        let key = match spec.scope {
            FunnelScope::Session => row.session_id,
            FunnelScope::Visitor => row.visitor_id,
        };
        groups.entry(key).or_default().push(row);
    }

    let n = compiled.len();
    let mut counts = vec![0_u64; n];
    let mut deltas: Vec<Vec<u64>> = vec![Vec::new(); n];

    for mut events in groups.into_values() {
        events.sort_by_key(|r| (r.ts_ms, r.seq_in_session));
        let matched = match spec.order {
            FunnelOrder::Ordered => eval_ordered(&compiled, &events, window_ms),
            FunnelOrder::Unordered => eval_unordered(&compiled, &events, window_ms),
        };
        record_group_outcome(&matched, &mut counts, &mut deltas);
    }

    let step0 = counts.first().copied().unwrap_or(0);
    let mut results = Vec::with_capacity(n);
    for (idx, step) in spec.steps.iter().enumerate() {
        let entered = counts[idx];
        let prev = if idx == 0 { entered } else { counts[idx - 1] };
        let drop_off = if idx == 0 {
            0
        } else {
            prev.saturating_sub(entered)
        };
        let conversion_rate = ratio(entered, step0);
        let step_conversion_rate = if idx == 0 {
            if entered > 0 { 1.0 } else { 0.0 }
        } else {
            ratio(entered, prev)
        };
        let drop_off_rate = if idx == 0 || prev == 0 {
            0.0
        } else {
            ratio(drop_off, prev)
        };
        let median_time_from_prev_ms = if idx == 0 {
            None
        } else {
            median_u64(&mut deltas[idx])
        };
        results.push(FunnelStepResult {
            index: idx,
            label: step.display_label(idx),
            entered,
            conversion_rate,
            step_conversion_rate,
            drop_off,
            drop_off_rate,
            median_time_from_prev_ms,
        });
    }
    let last = counts.last().copied().unwrap_or(0);
    Ok((results, ratio(last, step0)))
}

fn eval_ordered(
    steps: &[CompiledStep<'_>],
    events: &[&FunnelEventRow],
    window_ms: Option<i64>,
) -> Vec<Option<i64>> {
    let mut ts = vec![None; steps.len()];
    let mut next_idx = 0_usize;
    let mut first_ts: Option<i64> = None;

    for row in events {
        if next_idx >= steps.len() {
            break;
        }
        if next_idx > 0
            && let (Some(limit), Some(start)) = (window_ms, first_ts)
            && row.ts_ms.saturating_sub(start) > limit
        {
            break;
        }
        if steps[next_idx].matches(row) {
            if next_idx == 0 {
                first_ts = Some(row.ts_ms);
            }
            ts[next_idx] = Some(row.ts_ms);
            next_idx += 1;
        }
    }
    ts
}

fn eval_unordered(
    steps: &[CompiledStep<'_>],
    events: &[&FunnelEventRow],
    window_ms: Option<i64>,
) -> Vec<Option<i64>> {
    let mut ts = vec![None; steps.len()];
    let mut anchor_ts: Option<i64> = None;

    for row in events {
        for (idx, step) in steps.iter().enumerate() {
            if ts[idx].is_some() || !step.matches(row) {
                continue;
            }
            if let (Some(limit), Some(start)) = (window_ms, anchor_ts)
                && row.ts_ms.saturating_sub(start) > limit
            {
                continue;
            }
            if anchor_ts.is_none() {
                anchor_ts = Some(row.ts_ms);
            }
            ts[idx] = Some(row.ts_ms);
            break;
        }
    }
    // Count group as reaching step `i` iff all steps `0..=i` were matched.
    for i in 1..ts.len() {
        if ts[i - 1].is_none() {
            ts[i] = None;
        }
    }
    ts
}

fn record_group_outcome(matched: &[Option<i64>], counts: &mut [u64], deltas: &mut [Vec<u64>]) {
    for (idx, slot) in matched.iter().enumerate() {
        let Some(cur_ts) = slot else {
            break;
        };
        counts[idx] += 1;
        if idx > 0
            && let Some(prev_ts) = matched[idx - 1]
        {
            let diff = cur_ts.saturating_sub(prev_ts).max(0);
            deltas[idx].push(u64::try_from(diff).unwrap_or(0));
        }
    }
}

#[allow(clippy::cast_precision_loss)]
fn ratio(num: u64, den: u64) -> f64 {
    if den == 0 {
        0.0
    } else {
        (num as f64 / den as f64).clamp(0.0, 1.0)
    }
}

fn median_u64(vals: &mut [u64]) -> Option<u64> {
    if vals.is_empty() {
        return None;
    }
    vals.sort_unstable();
    let mid = vals.len() / 2;
    if vals.len() % 2 == 1 {
        Some(vals[mid])
    } else {
        Some(vals[mid - 1].saturating_add(vals[mid]) / 2)
    }
}
