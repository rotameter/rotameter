#![forbid(unsafe_code)]
//! Recursive boolean filter AST (`AND` / `OR` / `NOT`) and bounded regex validation.

use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};

use crate::error::CoreError;
use crate::query::filter::{FilterOp, FilterValue, QueryFilter};

/// Maximum nesting depth allowed in a [`FilterExpr`] tree.
pub const MAX_FILTER_AST_DEPTH: usize = 8;
/// Maximum total AST nodes (combinators + leaves) allowed in a [`FilterExpr`] tree.
pub const MAX_FILTER_AST_NODES: usize = 64;
/// Maximum UTF-8 byte length of a `FilterOp::Regex` pattern.
pub const MAX_REGEX_PATTERN_BYTES: usize = 256;
/// Maximum compiled regex NFA/DFA size in bytes (prevents regex memory bombs).
pub const MAX_REGEX_COMPILED_BYTES: usize = 64 * 1024;

/// Recursive boolean filter AST supporting `AND`, `OR`, `NOT`, and leaf predicates.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum FilterExpr {
    /// Logical conjunction (`all` child expressions must match).
    And {
        /// Non-empty child expressions combined with `AND`.
        and: Vec<FilterExpr>,
    },
    /// Logical disjunction (`any` child expression must match).
    Or {
        /// Non-empty child expressions combined with `OR`.
        or: Vec<FilterExpr>,
    },
    /// Logical negation.
    Not {
        /// Negated child expression.
        not: Box<FilterExpr>,
    },
    /// Leaf dimension predicate.
    Leaf(QueryFilter),
}

/// Validates and compiles a bounded regular expression for `FilterOp::Regex`.
///
/// # Errors
///
/// Returns [`CoreError::InvalidQuery`] if `pattern` exceeds [`MAX_REGEX_PATTERN_BYTES`],
/// has invalid syntax, or exceeds [`MAX_REGEX_COMPILED_BYTES`].
pub fn compile_bounded_regex(pattern: &str) -> Result<Regex, CoreError> {
    if pattern.is_empty() {
        return Err(CoreError::InvalidQuery(
            "regex filter pattern cannot be empty".to_string(),
        ));
    }
    if pattern.len() > MAX_REGEX_PATTERN_BYTES {
        return Err(CoreError::InvalidQuery(format!(
            "regex filter pattern exceeds {MAX_REGEX_PATTERN_BYTES} bytes"
        )));
    }
    RegexBuilder::new(pattern)
        .size_limit(MAX_REGEX_COMPILED_BYTES)
        .dfa_size_limit(MAX_REGEX_COMPILED_BYTES)
        .build()
        .map_err(|err| CoreError::InvalidQuery(format!("invalid regex filter `{pattern}`: {err}")))
}

/// Validates a single [`QueryFilter`] leaf predicate.
///
/// # Errors
///
/// Returns [`CoreError::InvalidQuery`] if the operator mismatches its operand value
/// or if a `regex` pattern fails [`compile_bounded_regex`].
pub fn validate_leaf_filter(filter: &QueryFilter) -> Result<(), CoreError> {
    match (filter.op, &filter.value) {
        (FilterOp::In, FilterValue::List(items)) if !items.is_empty() => Ok(()),
        (FilterOp::In, _) => Err(CoreError::InvalidQuery(
            "`in` filter requires a non-empty list value".to_string(),
        )),
        (FilterOp::Regex, FilterValue::Scalar(pattern)) => {
            compile_bounded_regex(pattern)?;
            Ok(())
        }
        (_, FilterValue::Scalar(_)) => Ok(()),
        (_, FilterValue::List(_)) => Err(CoreError::InvalidQuery(
            "scalar filter operator cannot accept a list value".to_string(),
        )),
    }
}

impl FilterExpr {
    /// Validates AST depth, total node count, non-empty combinators, and all leaf predicates.
    ///
    /// # Errors
    ///
    /// Returns [`CoreError::InvalidQuery`] if any structural or leaf constraint is violated.
    pub fn validate(&self) -> Result<(), CoreError> {
        let mut nodes = 0_usize;
        self.validate_node(1, &mut nodes)
    }

    fn validate_node(&self, depth: usize, nodes: &mut usize) -> Result<(), CoreError> {
        if depth > MAX_FILTER_AST_DEPTH {
            return Err(CoreError::InvalidQuery(format!(
                "filter_expr exceeds max nesting depth of {MAX_FILTER_AST_DEPTH}"
            )));
        }
        *nodes += 1;
        if *nodes > MAX_FILTER_AST_NODES {
            return Err(CoreError::InvalidQuery(format!(
                "filter_expr exceeds max node count of {MAX_FILTER_AST_NODES}"
            )));
        }
        match self {
            Self::And { and } => validate_list("and", and, depth, nodes),
            Self::Or { or } => validate_list("or", or, depth, nodes),
            Self::Not { not } => not.validate_node(depth + 1, nodes),
            Self::Leaf(leaf) => validate_leaf_filter(leaf),
        }
    }
}

fn validate_list(
    name: &str,
    items: &[FilterExpr],
    depth: usize,
    nodes: &mut usize,
) -> Result<(), CoreError> {
    if items.is_empty() {
        return Err(CoreError::InvalidQuery(format!(
            "`{name}` filter_expr group cannot be empty"
        )));
    }
    for item in items {
        item.validate_node(depth + 1, nodes)?;
    }
    Ok(())
}

/// Validates and merges flat `filters` with an optional recursive `filter_expr`.
///
/// # Errors
///
/// Returns [`CoreError::InvalidQuery`] if any leaf or AST node fails validation.
pub fn validate_filters(
    filters: &[QueryFilter],
    filter_expr: Option<&FilterExpr>,
) -> Result<(), CoreError> {
    for filter in filters {
        validate_leaf_filter(filter)?;
    }
    if let Some(expr) = filter_expr {
        expr.validate()?;
    }
    Ok(())
}

/// Combines flat `filters` and optional `filter_expr` into a single [`FilterExpr`].
pub fn combine_filters(
    filters: &[QueryFilter],
    filter_expr: Option<&FilterExpr>,
) -> Option<FilterExpr> {
    if filters.is_empty() {
        return filter_expr.cloned();
    }
    let mut nodes: Vec<FilterExpr> = filters.iter().cloned().map(FilterExpr::Leaf).collect();
    if let Some(expr) = filter_expr {
        nodes.push(expr.clone());
    }
    if nodes.len() == 1 {
        nodes.into_iter().next()
    } else {
        Some(FilterExpr::And { and: nodes })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::query::Dimension;

    #[test]
    fn round_trips_nested_filter_ast_and_validates_limits() {
        let json_str = r#"{
            "and": [
                { "or": [
                    { "dimension": "country", "op": "eq", "value": "US" },
                    { "dimension": "country", "op": "eq", "value": "CA" }
                ] },
                { "not": { "dimension": "path", "op": "regex", "value": "^/internal/" } }
            ]
        }"#;
        let parsed: FilterExpr = serde_json::from_str(json_str).unwrap();
        parsed.validate().unwrap();

        let empty_or: FilterExpr = serde_json::from_str(r#"{"or": []}"#).unwrap();
        assert!(empty_or.validate().is_err());

        let bad_regex: FilterExpr =
            serde_json::from_str(r#"{"dimension":"path","op":"regex","value":"[unclosed"}"#)
                .unwrap();
        assert!(bad_regex.validate().is_err());

        let too_long = "a".repeat(MAX_REGEX_PATTERN_BYTES + 1);
        assert!(compile_bounded_regex(&too_long).is_err());

        let mut deep = FilterExpr::Leaf(QueryFilter {
            dimension: Dimension::Country,
            op: FilterOp::Eq,
            value: FilterValue::Scalar("US".into()),
        });
        for _ in 0..MAX_FILTER_AST_DEPTH {
            deep = FilterExpr::Not {
                not: Box::new(deep),
            };
        }
        assert!(deep.validate().is_err());
    }
}
