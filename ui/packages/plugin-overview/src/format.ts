import type { QueryResponse } from "@rotameter/plugin-sdk";

export interface KpiDelta {
  pct: number;
  label: string;
  tone: "ok" | "crit" | "muted";
}

export interface SeriesStats {
  min: number;
  max: number;
  avg: number;
  minIdx: number;
  maxIdx: number;
}

export interface SparklinePoint {
  x: number;
  y: number;
}

const UTC_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatCount(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export function formatDurationMs(ms: number): string {
  const totalSecs = Math.max(0, Math.round(ms / 1000));
  if (totalSecs < 60) return `${totalSecs}s`;
  const hours = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, "0")}m`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function formatBucketLabel(iso: string, interval?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mon = UTC_MONTHS[d.getUTCMonth()] ?? mm;
  if (interval === "1m" || interval === "month") {
    return `${mon} ${yyyy}`;
  }
  if (interval === "1d" || interval === "day") {
    return `${yyyy}-${mm}-${dd}`;
  }
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${mon} ${dd} ${hh}:${min} UTC`;
}

export function computeXScaleRange(
  minSec: number,
  maxSec: number,
  interval?: string,
): [number, number] {
  if (!Number.isFinite(minSec) || !Number.isFinite(maxSec)) {
    return [0, 1];
  }
  if (minSec < maxSec) {
    return [minSec, maxSec];
  }
  const halfPad =
    interval === "1h" || interval === "hour"
      ? 1800
      : interval === "1m" || interval === "month"
        ? 1_296_000
        : 43_200;
  return [minSec - halfPad, maxSec + halfPad];
}

export function computeDelta(
  current: number,
  previous: number | undefined,
  invertPolarity = false,
): KpiDelta | null {
  if (previous === undefined || previous === null) return null;
  if (previous === 0) {
    if (current === 0) return { pct: 0, label: "0.0%", tone: "muted" };
    return {
      pct: 100,
      label: "+100.0%",
      tone: invertPolarity ? "crit" : "ok",
    };
  }
  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 0.05) {
    return { pct: 0, label: "0.0%", tone: "muted" };
  }
  const positive = pct > 0;
  const good = invertPolarity ? !positive : positive;
  return {
    pct,
    label: `${positive ? "+" : ""}${pct.toFixed(1)}%`,
    tone: good ? "ok" : "crit",
  };
}

export function computeSeriesStats(values: ReadonlyArray<number>): SeriesStats {
  if (values.length === 0) {
    return { min: 0, max: 0, avg: 0, minIdx: -1, maxIdx: -1 };
  }
  let min = values[0] ?? 0;
  let max = values[0] ?? 0;
  let minIdx = 0;
  let maxIdx = 0;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i] ?? 0;
    sum += v;
    if (v < min) {
      min = v;
      minIdx = i;
    }
    if (v > max) {
      max = v;
      maxIdx = i;
    }
  }
  return { min, max, avg: sum / values.length, minIdx, maxIdx };
}

export function computeVsAvgDelta(
  value: number,
  avg: number,
  invertPolarity = false,
): KpiDelta | null {
  if (!Number.isFinite(avg)) return null;
  return computeDelta(value, avg, invertPolarity);
}

export function buildSparklinePoints(
  values: ReadonlyArray<number>,
  width: number,
  height: number,
  pad = 2,
): SparklinePoint[] {
  if (values.length < 2 || width <= pad * 2 || height <= pad * 2) return [];
  const { min, max } = computeSeriesStats(values);
  const span = max - min;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const denom = values.length - 1;
  return values.map((v, idx) => {
    const x = pad + (idx / denom) * innerW;
    const y = span === 0 ? height / 2 : pad + (1 - (v - min) / span) * innerH;
    return { x, y };
  });
}

export function buildSparklinePath(
  values: ReadonlyArray<number>,
  width: number,
  height: number,
): string {
  const pts = buildSparklinePoints(values, width, height);
  if (pts.length < 2) return "";
  return pts
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");
}

export function buildUplotData(
  points: QueryResponse["timeseries"],
): [number[], number[], number[], number[]] {
  const xs: number[] = [];
  const visitors: number[] = [];
  const pageviews: number[] = [];
  const visits: number[] = [];
  for (const pt of points) {
    const ms = Date.parse(pt.bucket);
    xs.push(Number.isFinite(ms) ? Math.floor(ms / 1000) : xs.length);
    visitors.push(pt.visitors);
    pageviews.push(pt.pageviews);
    visits.push(pt.visits);
  }
  return [xs, visitors, pageviews, visits];
}
