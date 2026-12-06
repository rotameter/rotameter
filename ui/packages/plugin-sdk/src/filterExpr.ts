import type { FilterExpr, FilterOp, QueryFilter } from "./types";

export const MAX_FILTER_AST_DEPTH = 8;
export const MAX_FILTER_AST_NODES = 64;

const VALID_OPS = new Set<FilterOp>(["eq", "neq", "in", "contains", "prefix", "regex"]);

export function isLeafFilter(node: FilterExpr): node is QueryFilter {
  return "dimension" in node && "op" in node && "value" in node;
}

export function countFilterNodes(expr: FilterExpr): number {
  if ("and" in expr) {
    return 1 + expr.and.reduce((sum, child) => sum + countFilterNodes(child), 0);
  }
  if ("or" in expr) {
    return 1 + expr.or.reduce((sum, child) => sum + countFilterNodes(child), 0);
  }
  if ("not" in expr) {
    return 1 + countFilterNodes(expr.not);
  }
  return 1;
}

export function filterExprDepth(expr: FilterExpr): number {
  if ("and" in expr) {
    return expr.and.length === 0
      ? 1
      : 1 + Math.max(...expr.and.map((child) => filterExprDepth(child)));
  }
  if ("or" in expr) {
    return expr.or.length === 0
      ? 1
      : 1 + Math.max(...expr.or.map((child) => filterExprDepth(child)));
  }
  if ("not" in expr) {
    return 1 + filterExprDepth(expr.not);
  }
  return 1;
}

export function validateFilterExpr(raw: unknown): raw is FilterExpr {
  if (typeof raw !== "object" || raw === null) return false;
  const obj = raw as Record<string, unknown>;
  const candidate = parseFilterNode(obj);
  if (!candidate) return false;
  return (
    filterExprDepth(candidate) <= MAX_FILTER_AST_DEPTH &&
    countFilterNodes(candidate) <= MAX_FILTER_AST_NODES
  );
}

function parseFilterNode(obj: Record<string, unknown>): FilterExpr | null {
  if (Array.isArray(obj.and)) {
    if (obj.and.length === 0) return null;
    const children: FilterExpr[] = [];
    for (const item of obj.and) {
      if (typeof item !== "object" || item === null) return null;
      const parsed = parseFilterNode(item as Record<string, unknown>);
      if (!parsed) return null;
      children.push(parsed);
    }
    return { and: children };
  }
  if (Array.isArray(obj.or)) {
    if (obj.or.length === 0) return null;
    const children: FilterExpr[] = [];
    for (const item of obj.or) {
      if (typeof item !== "object" || item === null) return null;
      const parsed = parseFilterNode(item as Record<string, unknown>);
      if (!parsed) return null;
      children.push(parsed);
    }
    return { or: children };
  }
  if (typeof obj.not === "object" && obj.not !== null) {
    const inner = parseFilterNode(obj.not as Record<string, unknown>);
    return inner ? { not: inner } : null;
  }
  if (
    typeof obj.dimension === "string" &&
    obj.dimension.trim().length > 0 &&
    typeof obj.op === "string" &&
    VALID_OPS.has(obj.op as FilterOp) &&
    (typeof obj.value === "string" ||
      (Array.isArray(obj.value) && obj.value.every((v) => typeof v === "string")))
  ) {
    return {
      dimension: obj.dimension.trim(),
      op: obj.op as FilterOp,
      value: obj.value,
    };
  }
  return null;
}

export function summarizeFilterExpr(expr: FilterExpr): string {
  if ("and" in expr) {
    return `(${expr.and.map(summarizeFilterExpr).join(" AND ")})`;
  }
  if ("or" in expr) {
    return `(${expr.or.map(summarizeFilterExpr).join(" OR ")})`;
  }
  if ("not" in expr) {
    return `NOT ${summarizeFilterExpr(expr.not)}`;
  }
  const val = Array.isArray(expr.value) ? expr.value.join("|") : expr.value;
  return `${expr.dimension} ${expr.op} ${val}`;
}

export function encodeFilterExprParam(expr: FilterExpr | undefined): string {
  if (!expr) return "";
  return JSON.stringify(expr);
}

export function decodeFilterExprParam(raw: string): FilterExpr | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return validateFilterExpr(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function toggleLeafFilter(
  filters: ReadonlyArray<QueryFilter>,
  dimension: string,
  value: string,
): QueryFilter[] {
  const exists = filters.some(
    (f) => f.dimension === dimension && f.op === "eq" && f.value === value,
  );
  if (exists) {
    return filters.filter(
      (f) => !(f.dimension === dimension && f.op === "eq" && f.value === value),
    );
  }
  const rest = filters.filter((f) => !(f.dimension === dimension && f.op === "eq"));
  return [...rest, { dimension, op: "eq", value }];
}
