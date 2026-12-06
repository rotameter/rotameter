import type { DashboardQueryState, RangePreset } from "./types";

export function toQueryRange(
  q: Pick<DashboardQueryState, "range" | "from" | "to">,
): { preset: RangePreset } | { from: string; to: string } {
  if (q.from && q.to) {
    return { from: q.from, to: q.to };
  }
  return { preset: q.range };
}
