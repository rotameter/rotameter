import type { KpiSummary, QueryResponse } from "@rotameter/plugin-sdk";
import {
  buildSparklinePath,
  buildSparklinePoints,
  computeDelta,
  formatCount,
  formatDurationMs,
  formatPercent,
} from "./format";

export interface KpiStripProps {
  summary: KpiSummary;
  previous?: KpiSummary;
  compare: boolean;
  timeseries?: QueryResponse["timeseries"];
}

interface MetricCardDef {
  key: keyof KpiSummary;
  label: string;
  hint: string;
  format: (val: number) => string;
  invertPolarity?: boolean;
  sparkline?: {
    cssVar: string;
    extract: (pt: QueryResponse["timeseries"][number]) => number;
  };
}

const KPI_CARDS: ReadonlyArray<MetricCardDef> = [
  {
    key: "visitors",
    label: "VISITORS",
    hint: "Distinct daily salts",
    format: formatCount,
    sparkline: { cssVar: "--series-1", extract: (p) => p.visitors },
  },
  {
    key: "pageviews",
    label: "PAGEVIEWS",
    hint: "Total page hits",
    format: formatCount,
    sparkline: { cssVar: "--series-2", extract: (p) => p.pageviews },
  },
  {
    key: "visits",
    label: "VISITS",
    hint: "30m sliding sessions",
    format: formatCount,
    sparkline: { cssVar: "--series-3", extract: (p) => p.visits },
  },
  {
    key: "views_per_visit",
    label: "VIEWS / VISIT",
    hint: "Pages per session",
    format: (v) => v.toFixed(2),
    sparkline: {
      cssVar: "--fg-secondary",
      extract: (p) => (p.visits > 0 ? p.pageviews / p.visits : 0),
    },
  },
  {
    key: "bounce_rate",
    label: "BOUNCE RATE",
    hint: "Single-hit sessions",
    format: formatPercent,
    invertPolarity: true,
  },
  {
    key: "avg_visit_duration_ms",
    label: "AVG DURATION",
    hint: "Mean session span",
    format: formatDurationMs,
  },
];

const TONE_CLASS: Record<"ok" | "crit" | "muted", string> = {
  ok: "text-[var(--signal-ok)]",
  crit: "text-[var(--signal-crit)]",
  muted: "text-[var(--fg-muted)]",
};

const SPARK_W = 64;
const SPARK_H = 18;

export function KpiStrip({ summary, previous, compare, timeseries }: KpiStripProps) {
  return (
    <div className="rm-hairline-grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
      {KPI_CARDS.map((card) => {
        const value = summary[card.key];
        const prevVal = previous?.[card.key];
        const delta = compare ? computeDelta(value, prevVal, card.invertPolarity) : null;
        const sparkValues =
          card.sparkline && timeseries && timeseries.length >= 2
            ? timeseries.map(card.sparkline.extract)
            : null;
        const sparkPath = sparkValues ? buildSparklinePath(sparkValues, SPARK_W, SPARK_H) : "";
        const sparkPts = sparkValues ? buildSparklinePoints(sparkValues, SPARK_W, SPARK_H) : [];
        const lastPt = sparkPts[sparkPts.length - 1];

        return (
          <div
            key={card.key}
            className="bg-[var(--bg-surface)] p-[var(--density-panel-pad)] flex flex-col justify-between gap-1"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[length:var(--text-xs)] uppercase tracking-[0.06em] text-[var(--fg-muted)]">
                {card.label}
              </span>
              {sparkPath && card.sparkline ? (
                <svg
                  width={SPARK_W}
                  height={SPARK_H}
                  viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
                  aria-hidden
                  className="shrink-0"
                >
                  <path
                    d={sparkPath}
                    fill="none"
                    stroke={`var(${card.sparkline.cssVar})`}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {lastPt ? (
                    <circle
                      cx={lastPt.x.toFixed(1)}
                      cy={lastPt.y.toFixed(1)}
                      r="2"
                      fill={`var(${card.sparkline.cssVar})`}
                    />
                  ) : null}
                </svg>
              ) : null}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="rm-tabular text-[length:var(--text-kpi)] leading-tight font-semibold text-[var(--fg-primary)]">
                {card.format(value)}
              </span>
              {delta ? (
                <span
                  className={`rm-tabular text-[length:var(--text-xs)] font-medium ${TONE_CLASS[delta.tone]}`}
                >
                  {delta.label}
                </span>
              ) : null}
            </div>
            <div className="rm-density-expanded rm-tabular text-[length:var(--text-xs)] text-[var(--fg-muted)]">
              {compare && prevVal !== undefined ? `Prev: ${card.format(prevVal)}` : card.hint}
            </div>
          </div>
        );
      })}
    </div>
  );
}
