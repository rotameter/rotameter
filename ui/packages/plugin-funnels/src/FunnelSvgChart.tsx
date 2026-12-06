import { useMemo, useState, type KeyboardEvent } from "react";
import type { FunnelStepResult } from "@rotameter/plugin-sdk";
import { buildFunnelBars, formatTransitionMs } from "./funnelLayout";

export interface FunnelSvgChartProps {
  steps: ReadonlyArray<FunnelStepResult>;
  overallConversionRate: number;
}

const CHART_W = 860;
const LABEL_COL_W = 190;
const RIGHT_COL_W = 170;
const BAR_MAX_W = CHART_W - LABEL_COL_W - RIGHT_COL_W;
const ROW_H = 54;
const ROW_GAP = 14;
const TOP_PAD = 18;

export function FunnelSvgChart({ steps, overallConversionRate }: FunnelSvgChartProps) {
  const bars = useMemo(() => buildFunnelBars(steps), [steps]);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [lockedIdx, setLockedIdx] = useState<number | null>(null);

  const focusIdx = lockedIdx ?? hoveredIdx ?? (bars.length > 0 ? 0 : null);
  const activeBar = focusIdx !== null ? (bars[focusIdx] ?? null) : null;
  const popoverIdx = lockedIdx ?? hoveredIdx;
  const popoverBar = popoverIdx !== null ? (bars[popoverIdx] ?? null) : null;

  const svgHeight = Math.max(120, TOP_PAD * 2 + bars.length * (ROW_H + ROW_GAP) - ROW_GAP);

  const handleKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "Escape") {
      setLockedIdx(null);
      setHoveredIdx(null);
      return;
    }
    if (bars.length === 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = focusIdx === null ? 0 : (focusIdx + 1) % bars.length;
      setLockedIdx(next);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      const prev = focusIdx === null ? 0 : (focusIdx - 1 + bars.length) % bars.length;
      setLockedIdx(prev);
    } else if ((e.key === "Enter" || e.key === " ") && focusIdx !== null) {
      e.preventDefault();
      setLockedIdx((curr) => (curr === focusIdx ? null : focusIdx));
    }
  };

  if (bars.length === 0) {
    return (
      <p className="text-(length:--text-sm) text-(--fg-muted)">
        Add at least two funnel steps and run query to inspect conversion drop-off.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Pinned Hybrid Readout HUD Strip (SPEC-UI.md Section 6.4) */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border border-(--border-hairline) bg-(--bg-sunken) px-2.5 py-1.5 text-(length:--text-xs)"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center gap-3 rm-tabular text-(--fg-primary)">
          <span className="font-semibold uppercase tracking-wider text-(--fg-secondary)">
            OVERALL: {(overallConversionRate * 100).toFixed(1)}%
          </span>
          {activeBar ? (
            <span>
              <strong>
                Step {activeBar.step.index + 1}: {activeBar.step.label}
              </strong>{" "}
              · Entrants: <strong>{activeBar.step.entered.toLocaleString()}</strong> · From Start:{" "}
              <strong>{activeBar.conversionPct.toFixed(1)}%</strong> · Step Rate:{" "}
              <strong>{activeBar.stepPct.toFixed(1)}%</strong> · Drop-off:{" "}
              <span className="text-(--signal-warn)">
                {activeBar.step.drop_off.toLocaleString()} ({activeBar.dropOffPct.toFixed(1)}%)
              </span>{" "}
              · Median Time:{" "}
              <strong>{formatTransitionMs(activeBar.step.median_time_from_prev_ms)}</strong>
            </span>
          ) : null}
        </div>
        <div className="text-(--fg-muted)">
          {lockedIdx !== null ? (
            <button
              type="button"
              onClick={() => setLockedIdx(null)}
              className="border border-(--border-hairline) bg-(--bg-surface) px-1.5 py-0.5 text-(length:--text-xs) text-(--fg-primary)"
            >
              Locked · Esc
            </button>
          ) : (
            <span>Click step to lock · Arrows scrub</span>
          )}
        </div>
      </div>

      {/* Owned SVG Funnel Diagram */}
      <div className="relative border border-(--border-hairline) bg-(--bg-surface) p-2">
        <svg
          viewBox={`0 0 ${CHART_W} ${svgHeight}`}
          className="block w-full h-auto select-none outline-none"
          role="img"
          tabIndex={0}
          aria-label={`Conversion funnel across ${bars.length} steps; overall ${(overallConversionRate * 100).toFixed(1)}%`}
          onKeyDown={handleKeyDown}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {bars.map((bar, idx) => {
            const y = TOP_PAD + idx * (ROW_H + ROW_GAP);
            const barW = Math.max(4, bar.widthRatio * BAR_MAX_W);
            const dropW = Math.max(0, BAR_MAX_W - barW);
            const isSelected = lockedIdx === idx || hoveredIdx === idx;
            const prevBar = idx > 0 ? bars[idx - 1] : null;
            const prevW = prevBar ? Math.max(4, prevBar.widthRatio * BAR_MAX_W) : barW;

            return (
              <g
                key={`${bar.step.index}-${bar.step.label}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setLockedIdx((curr) => (curr === idx ? null : idx))}
              >
                {/* Connector trapezoid from previous step */}
                {prevBar ? (
                  <polygon
                    points={`${LABEL_COL_W},${y - ROW_GAP} ${LABEL_COL_W + prevW},${y - ROW_GAP} ${LABEL_COL_W + barW},${y} ${LABEL_COL_W},${y}`}
                    fill="var(--bg-elevated)"
                    stroke="var(--border-hairline)"
                    strokeWidth={0.75}
                  />
                ) : null}

                {/* Step track */}
                <rect
                  x={LABEL_COL_W}
                  y={y}
                  width={BAR_MAX_W}
                  height={ROW_H}
                  fill="var(--bg-sunken)"
                  stroke={isSelected ? "var(--fg-primary)" : "var(--border-hairline)"}
                  strokeWidth={isSelected ? 1.5 : 0.75}
                />

                {/* Entered fill bar */}
                <rect x={LABEL_COL_W} y={y} width={barW} height={ROW_H} fill="var(--series-1)" />

                {/* Drop-off hatch accent band at trailing edge */}
                {idx > 0 && dropW > 2 ? (
                  <rect
                    x={LABEL_COL_W + barW}
                    y={y}
                    width={dropW}
                    height={ROW_H}
                    fill="var(--bg-elevated)"
                    opacity={0.7}
                  />
                ) : null}

                {/* Step Label */}
                <text x={10} y={y + 23} fill="var(--fg-primary)" fontSize={12} fontWeight={600}>
                  {idx + 1}. {bar.step.label.slice(0, 22)}
                </text>
                <text x={10} y={y + 40} fill="var(--fg-muted)" fontSize={11}>
                  Median: {formatTransitionMs(bar.step.median_time_from_prev_ms)}
                </text>

                {/* Right Metrics */}
                <text
                  x={LABEL_COL_W + BAR_MAX_W + 12}
                  y={y + 23}
                  fill="var(--fg-primary)"
                  fontSize={12}
                  fontWeight={600}
                >
                  {bar.step.entered.toLocaleString()} ({bar.conversionPct.toFixed(1)}%)
                </text>
                <text
                  x={LABEL_COL_W + BAR_MAX_W + 12}
                  y={y + 40}
                  fill="var(--fg-muted)"
                  fontSize={11}
                >
                  {idx === 0
                    ? "Entry baseline"
                    : `-${bar.step.drop_off.toLocaleString()} (${bar.dropOffPct.toFixed(1)}% drop)`}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Flat 1px Floating Readout Popover (Zero Drop-Shadow) */}
        {popoverBar && popoverIdx !== null ? (
          <div
            className="pointer-events-none absolute border border-(--border-strong) bg-(--bg-surface) px-2.5 py-1.5 text-(length:--text-xs) text-(--fg-primary)"
            style={{
              left: "45%",
              top: `${Math.min(82, Math.max(8, ((TOP_PAD + popoverIdx * (ROW_H + ROW_GAP)) / svgHeight) * 100))}%`,
              transform: "translate(-50%, -10%)",
            }}
          >
            <div className="font-semibold whitespace-nowrap">
              Step {popoverIdx + 1}: {popoverBar.step.label}
            </div>
            <div className="rm-tabular text-(--fg-secondary) whitespace-nowrap">
              {popoverBar.step.entered.toLocaleString()} entrants · {popoverBar.stepPct.toFixed(1)}%
              step conversion
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
