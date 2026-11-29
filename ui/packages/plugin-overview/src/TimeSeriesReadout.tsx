import type { QueryResponse } from "@rotameter/plugin-sdk";
import { computeVsAvgDelta, formatBucketLabel, formatCount, type SeriesStats } from "./format";

export interface SeriesConfig {
  idx: number;
  key: "visitors" | "pageviews" | "visits";
  label: string;
  cssVar: string;
  dash: number[];
  patternLabel: string;
}

export const SERIES_CONFIGS: ReadonlyArray<SeriesConfig> = [
  {
    idx: 1,
    key: "visitors",
    label: "Visitors",
    cssVar: "--series-1",
    dash: [],
    patternLabel: "solid",
  },
  {
    idx: 2,
    key: "pageviews",
    label: "Pageviews",
    cssVar: "--series-2",
    dash: [6, 3],
    patternLabel: "dashed",
  },
  {
    idx: 3,
    key: "visits",
    label: "Visits",
    cssVar: "--series-3",
    dash: [2, 2],
    patternLabel: "dotted",
  },
];

const TONE_CLASS: Record<"ok" | "crit" | "muted", string> = {
  ok: "text-[var(--signal-ok)]",
  crit: "text-[var(--signal-crit)]",
  muted: "text-[var(--fg-muted)]",
};

function SeriesDashGlyph({ cssVar, dash }: { cssVar: string; dash: number[] }) {
  return (
    <svg width="14" height="8" aria-hidden className="shrink-0">
      <line
        x1="0"
        y1="4"
        x2="14"
        y2="4"
        stroke={`var(${cssVar})`}
        strokeWidth="2"
        strokeDasharray={dash.join(" ") || undefined}
      />
    </svg>
  );
}

export interface TimeSeriesHudProps {
  points: QueryResponse["timeseries"];
  activeIdx: number | null;
  locked: boolean;
  interval?: string;
  visible: readonly boolean[];
  statsBySeries: ReadonlyArray<SeriesStats>;
}

export function TimeSeriesHud({
  points,
  activeIdx,
  locked,
  interval,
  visible,
  statsBySeries,
}: TimeSeriesHudProps) {
  const activePoint = activeIdx !== null ? points[activeIdx] : undefined;
  const visibleConfigs = SERIES_CONFIGS.filter((_, idx) => visible[idx] ?? true);
  const primaryIdx = SERIES_CONFIGS.findIndex((_, idx) => visible[idx] ?? true);
  const primaryStats = primaryIdx >= 0 ? statsBySeries[primaryIdx] : undefined;
  const primaryCfg = primaryIdx >= 0 ? SERIES_CONFIGS[primaryIdx] : undefined;

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[length:var(--text-xs)] rm-tabular"
      aria-live="polite"
    >
      {activePoint ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-[var(--fg-primary)]">
              {formatBucketLabel(activePoint.bucket, interval)}
            </span>
            {locked ? (
              <span className="border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[var(--accent-primary)] font-semibold tracking-[0.04em]">
                LOCKED
              </span>
            ) : null}
            {visibleConfigs.map((cfg) => {
              const val = activePoint[cfg.key];
              const stats = statsBySeries[cfg.idx - 1];
              const delta = stats ? computeVsAvgDelta(val, stats.avg) : null;
              return (
                <span
                  key={cfg.key}
                  className="inline-flex items-center gap-1.5 text-[var(--fg-secondary)]"
                >
                  <SeriesDashGlyph cssVar={cfg.cssVar} dash={cfg.dash} />
                  <span>{cfg.label}:</span>
                  <strong className="text-[var(--fg-primary)] font-semibold">
                    {formatCount(val)}
                  </strong>
                  {delta ? (
                    <span className={TONE_CLASS[delta.tone]}>({delta.label} vs avg)</span>
                  ) : null}
                </span>
              );
            })}
          </div>
          <span className="text-[var(--fg-muted)]">
            {locked ? "Click or Esc to unlock" : "Click to lock · ←/→ scrub"}
          </span>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--fg-secondary)]">
            {primaryCfg && primaryStats ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <SeriesDashGlyph cssVar={primaryCfg.cssVar} dash={primaryCfg.dash} />
                  <span>{primaryCfg.label}</span>
                </span>
                <span>
                  AVG{" "}
                  <strong className="text-[var(--fg-primary)]">
                    {formatCount(primaryStats.avg)}
                  </strong>
                </span>
                <span>
                  PEAK{" "}
                  <strong className="text-[var(--fg-primary)]">
                    {formatCount(primaryStats.max)}
                  </strong>
                </span>
                <span>
                  MIN{" "}
                  <strong className="text-[var(--fg-primary)]">
                    {formatCount(primaryStats.min)}
                  </strong>
                </span>
              </>
            ) : (
              <span className="text-[var(--fg-muted)]">All series hidden</span>
            )}
          </div>
          <span className="text-[var(--fg-muted)]">Hover or ←/→ to inspect · Click to lock</span>
        </>
      )}
    </div>
  );
}

export interface TimeSeriesPopoverProps {
  point: QueryResponse["timeseries"][number];
  locked: boolean;
  interval?: string;
  visible: readonly boolean[];
  statsBySeries: ReadonlyArray<SeriesStats>;
  xPx: number;
  yPx: number;
  containerWidth: number;
}

export function TimeSeriesPopover({
  point,
  locked,
  interval,
  visible,
  statsBySeries,
  xPx,
  yPx,
  containerWidth,
}: TimeSeriesPopoverProps) {
  const visibleConfigs = SERIES_CONFIGS.filter((_, idx) => visible[idx] ?? true);
  if (visibleConfigs.length === 0) return null;

  const popoverW = 228;
  const placeLeft = xPx + popoverW + 18 > containerWidth && xPx > popoverW + 18;
  const left = placeLeft
    ? Math.max(8, Math.round(xPx - popoverW - 12))
    : Math.min(Math.max(8, Math.round(xPx + 12)), Math.max(8, containerWidth - popoverW - 8));
  const top = Math.max(8, Math.min(130, Math.round(yPx)));

  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 w-[228px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-[length:var(--text-xs)] rm-tabular"
      style={{ left: `${left}px`, top: `${top}px` }}
    >
      <div className="mb-1 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-1">
        <span className="font-semibold text-[var(--fg-primary)]">
          {formatBucketLabel(point.bucket, interval)}
        </span>
        {locked ? <span className="text-[var(--accent-primary)] font-semibold">LOCKED</span> : null}
      </div>
      <div className="flex flex-col gap-1">
        {visibleConfigs.map((cfg) => {
          const val = point[cfg.key];
          const stats = statsBySeries[cfg.idx - 1];
          const delta = stats ? computeVsAvgDelta(val, stats.avg) : null;
          return (
            <div key={cfg.key} className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[var(--fg-secondary)]">
                <SeriesDashGlyph cssVar={cfg.cssVar} dash={cfg.dash} />
                <span>{cfg.label}</span>
              </span>
              <span className="flex items-baseline gap-1.5">
                <strong className="text-[var(--fg-primary)] font-semibold">
                  {formatCount(val)}
                </strong>
                {delta ? <span className={TONE_CLASS[delta.tone]}>{delta.label}</span> : null}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
