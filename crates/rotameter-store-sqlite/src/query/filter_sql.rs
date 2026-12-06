#![forbid(unsafe_code)]
//! Parameterized `SQL` join planner and recursive AST predicate builder for [`FilterExpr`].

use rotameter_core::error::CoreError;
use rotameter_core::query::{
    Dimension, FilterExpr, FilterOp, FilterValue, QueryFilter, compile_bounded_regex,
};
use rusqlite::types::Value;

use crate::query::dim_map::dim_binding;

pub(crate) struct SqlFilterPlan {
    joins: Vec<(&'static str, &'static str)>,
    clause: Option<String>,
    pub(crate) needs_events: bool,
}

impl SqlFilterPlan {
    pub(crate) fn ensure_dimension(&mut self, dim: Dimension) -> &'static str {
        let binding = dim_binding(dim);
        if binding.needs_events {
            self.needs_events = true;
        }
        if let Some(join) = binding.join
            && !self.joins.iter().any(|existing| existing.0 == join.0)
        {
            self.joins.push(join);
        }
        binding.expr
    }

    pub(crate) fn join_sql(&self) -> String {
        let mut out = String::new();
        for (alias, col) in &self.joins {
            out.push_str(" JOIN dim_strings ");
            out.push_str(alias);
            out.push_str(" ON ");
            out.push_str(alias);
            out.push_str(".id = ");
            out.push_str(col);
        }
        out
    }

    pub(crate) fn where_sql(&self) -> String {
        match &self.clause {
            Some(c) => format!(" AND {c}"),
            None => String::new(),
        }
    }
}

pub(crate) fn build_filter_plan(
    filter: Option<&FilterExpr>,
    group_by: &[Dimension],
    params: &mut Vec<Value>,
) -> Result<SqlFilterPlan, CoreError> {
    let mut plan = SqlFilterPlan {
        joins: Vec::new(),
        clause: None,
        needs_events: false,
    };
    for &dim in group_by {
        plan.ensure_dimension(dim);
    }
    if let Some(expr) = filter {
        expr.validate()?;
        plan.clause = Some(compile_expr(&mut plan, expr, params)?);
    }
    Ok(plan)
}

fn compile_expr(
    plan: &mut SqlFilterPlan,
    expr: &FilterExpr,
    params: &mut Vec<Value>,
) -> Result<String, CoreError> {
    match expr {
        FilterExpr::And { and } => compile_group(plan, "AND", and, params),
        FilterExpr::Or { or } => compile_group(plan, "OR", or, params),
        FilterExpr::Not { not } => {
            let inner = compile_expr(plan, not, params)?;
            Ok(format!("(NOT {inner})"))
        }
        FilterExpr::Leaf(leaf) => compile_leaf(plan, leaf, params),
    }
}

fn compile_group(
    plan: &mut SqlFilterPlan,
    op: &str,
    items: &[FilterExpr],
    params: &mut Vec<Value>,
) -> Result<String, CoreError> {
    if items.is_empty() {
        return Err(CoreError::InvalidQuery(format!(
            "`{}` filter group cannot be empty",
            op.to_ascii_lowercase()
        )));
    }
    let mut parts = Vec::with_capacity(items.len());
    for item in items {
        parts.push(compile_expr(plan, item, params)?);
    }
    Ok(format!("({})", parts.join(&format!(" {op} "))))
}

fn compile_leaf(
    plan: &mut SqlFilterPlan,
    filter: &QueryFilter,
    params: &mut Vec<Value>,
) -> Result<String, CoreError> {
    let expr = plan.ensure_dimension(filter.dimension);
    match (filter.op, &filter.value) {
        (FilterOp::Eq, FilterValue::Scalar(s)) => {
            params.push(Value::Text(s.clone()));
            Ok(format!("({expr} = ?{})", params.len()))
        }
        (FilterOp::Neq, FilterValue::Scalar(s)) => {
            params.push(Value::Text(s.clone()));
            Ok(format!("({expr} != ?{})", params.len()))
        }
        (FilterOp::In, FilterValue::List(items)) if !items.is_empty() => {
            let mut placeholders = Vec::with_capacity(items.len());
            for item in items {
                params.push(Value::Text(item.clone()));
                placeholders.push(format!("?{}", params.len()));
            }
            Ok(format!("({expr} IN ({}))", placeholders.join(", ")))
        }
        (FilterOp::Contains, FilterValue::Scalar(s)) => {
            params.push(Value::Text(format!("%{}%", escape_like(s))));
            Ok(format!("({expr} LIKE ?{} ESCAPE '\\')", params.len()))
        }
        (FilterOp::Prefix, FilterValue::Scalar(s)) => {
            params.push(Value::Text(format!("{}%", escape_like(s))));
            Ok(format!("({expr} LIKE ?{} ESCAPE '\\')", params.len()))
        }
        (FilterOp::Regex, FilterValue::Scalar(s)) => {
            compile_bounded_regex(s)?;
            params.push(Value::Text(s.clone()));
            Ok(format!("({expr} REGEXP ?{})", params.len()))
        }
        _ => Err(CoreError::InvalidQuery(
            "filter operator does not match operand value".to_string(),
        )),
    }
}

fn escape_like(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        if matches!(ch, '\\' | '%' | '_') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}
