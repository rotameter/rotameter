import type { KpiSummary } from "../types";

export interface SummaryKpiStripProps {
  summary: KpiSummary;
  previous?: KpiSummary;
  compare?: boolean;
}

function formatDurationMs(ms: number): string {
  const secs = Math.max(0, Math.round(ms / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}

function deltaBadge(curr: number, prev: number | undefined, invert = false): string | null {
  if (prev === undefined || prev === 0) return null;
  const pct = ((curr - prev) / prev) * 100;
  if (!Number.isFinite(pct)) return null;
  const sign = pct >= 0 ? "+" : "";
  const good = invert ? pct <= 0 : pct >= 0;
  return `${sign}${pct.toFixed(1)}%${good ? " ▲" : " ▼"}`;
}

export function SummaryKpiStrip({ summary, previous, compare = false }: SummaryKpiStripProps) {
  const cards = [
    {
      label: "Visitors",
      value: summary.visitors.toLocaleString("en-US"),
      delta: compare ? deltaBadge(summary.visitors, previous?.visitors) : null,
    },
    {
      label: "Visits",
      value: summary.visits.toLocaleString("en-US"),
      delta: compare ? deltaBadge(summary.visits, previous?.visits) : null,
    },
    {
      label: "Pageviews",
      value: summary.pageviews.toLocaleString("en-US"),
      delta: compare ? deltaBadge(summary.pageviews, previous?.pageviews) : null,
    },
    {
      label: "Views / Visit",
      value: summary.views_per_visit.toFixed(2),
      delta: compare ? deltaBadge(summary.views_per_visit, previous?.views_per_visit) : null,
    },
    {
      label: "Bounce Rate",
      value: `${(summary.bounce_rate * 100).toFixed(1)}%`,
      delta: compare ? deltaBadge(summary.bounce_rate, previous?.bounce_rate, true) : null,
    },
    {
      label: "Avg Duration",
      value: formatDurationMs(summary.avg_visit_duration_ms),
      delta: compare
        ? deltaBadge(summary.avg_visit_duration_ms, previous?.avg_visit_duration_ms)
        : null,
    },
  ];

  return (
    <div className="rm-hairline-grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-(--border-hairline)">
      {cards.map((card) => (
        <div key={card.label} className="bg-(--bg-surface) p-(--density-panel-pad)">
          <div className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
            {card.label}
          </div>
          <div className="rm-tabular text-(length:--text-lg) font-semibold text-(--fg-primary) mt-0.5">
            {card.value}
          </div>
          {card.delta ? (
            <div className="rm-tabular text-(length:--text-xs) text-(--fg-secondary) mt-0.5">
              {card.delta}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
