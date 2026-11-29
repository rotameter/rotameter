import { useEffect, useState, type KeyboardEvent } from "react";
import type { RealtimeResponse } from "@rotameter/plugin-sdk";
import { computePulseDeltaPct, normalizePulseBars } from "./pulse";

export interface PulseChartProps {
  pulse: RealtimeResponse["pulse"];
}

const TONE_CLASS: Record<"ok" | "crit" | "muted", string> = {
  ok: "text-[var(--signal-ok)]",
  crit: "text-[var(--signal-crit)]",
  muted: "text-[var(--fg-muted)]",
};

export function PulseChart({ pulse }: PulseChartProps) {
  const { bars, maxEvents, totalEvents, avgEvents } = normalizePulseBars(pulse);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [lockedIdx, setLockedIdx] = useState<number | null>(null);

  useEffect(() => {
    setHoverIdx((prev) => (prev !== null && prev < bars.length ? prev : null));
    setLockedIdx((prev) => (prev !== null && prev < bars.length ? prev : null));
  }, [bars.length]);

  if (bars.length === 0) {
    return (
      <div className="border border-[var(--border-hairline)] bg-[var(--bg-sunken)] px-3 py-6 text-center text-[var(--fg-muted)] text-[length:var(--text-sm)]">
        No events in trailing 30-minute pulse window.
      </div>
    );
  }

  const activeIdx = lockedIdx ?? hoverIdx;
  const activeBar = activeIdx !== null ? bars[activeIdx] : undefined;
  const activeDelta = activeBar ? computePulseDeltaPct(activeBar.events, avgEvents) : null;
  const isLocked = lockedIdx !== null;

  const width = Math.max(bars.length * 16, 300);
  const height = 110;
  const plotH = height - 10;
  const barW = width / bars.length;
  const avgRatio = maxEvents > 0 ? avgEvents / maxEvents : 0;
  const avgY = height - 1 - Math.round(avgRatio * plotH);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const lastIdx = bars.length - 1;
    const current = activeIdx ?? 0;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = activeIdx === null ? 0 : Math.min(lastIdx, current + 1);
      setHoverIdx(next);
      if (isLocked) setLockedIdx(next);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = activeIdx === null ? lastIdx : Math.max(0, current - 1);
      setHoverIdx(prev);
      if (isLocked) setLockedIdx(prev);
    } else if (e.key === "Home") {
      e.preventDefault();
      setHoverIdx(0);
      if (isLocked) setLockedIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setHoverIdx(lastIdx);
      if (isLocked) setLockedIdx(lastIdx);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const target = activeIdx ?? 0;
      setLockedIdx((prev) => (prev !== null ? null : target));
      setHoverIdx(target);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setLockedIdx(null);
      setHoverIdx(null);
    }
  };

  const pctX = activeIdx !== null && bars.length > 0 ? ((activeIdx + 0.5) / bars.length) * 100 : 50;
  const alignRight = pctX > 72;
  const alignLeft = pctX < 28;

  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[length:var(--text-xs)] rm-tabular"
        aria-live="polite"
      >
        {activeBar ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-[var(--fg-primary)]">{activeBar.label} UTC</span>
              {isLocked ? (
                <span className="border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[var(--accent-primary)] font-semibold tracking-[0.04em]">
                  LOCKED
                </span>
              ) : null}
              <span className="text-[var(--fg-secondary)]">
                Events:{" "}
                <strong className="text-[var(--fg-primary)] font-semibold">
                  {activeBar.events.toLocaleString("en-US")}
                </strong>
              </span>
              {activeDelta ? (
                <span className={TONE_CLASS[activeDelta.tone]}>
                  ({activeDelta.label} vs 30m avg)
                </span>
              ) : null}
            </div>
            <span className="text-[var(--fg-muted)]">
              {isLocked ? "Click or Esc to unlock" : "Click bar to lock · ←/→ scrub"}
            </span>
          </>
        ) : (
          <>
            <span className="text-[var(--fg-secondary)]">
              <strong className="text-[var(--fg-primary)]">
                {totalEvents.toLocaleString("en-US")}
              </strong>{" "}
              events (30m) · AVG{" "}
              <strong className="text-[var(--fg-primary)]">{avgEvents.toFixed(1)}</strong>/m · PEAK{" "}
              <strong className="text-[var(--fg-primary)]">{maxEvents}</strong>/m
            </span>
            <span className="text-[var(--fg-muted)]">Hover or ←/→ to inspect · Click to lock</span>
          </>
        )}
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="30-minute pulse chart. Use Left and Right arrow keys to scrub minutes, Enter to lock, Escape to unlock."
        onKeyDown={handleKeyDown}
        onMouseLeave={() => {
          if (!isLocked) setHoverIdx(null);
        }}
        className="relative border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-28 overflow-visible"
          role="img"
          aria-label="30-minute minute-by-minute event pulse"
        >
          <line
            x1="0"
            y1={height - 1}
            x2={width}
            y2={height - 1}
            stroke="var(--border-hairline)"
            strokeWidth="1"
          />
          {maxEvents > 0 ? (
            <>
              <line
                x1="0"
                y1={avgY}
                x2={width}
                y2={avgY}
                stroke="var(--border-strong)"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <text
                x="4"
                y={Math.max(10, avgY - 4)}
                fill="var(--fg-muted)"
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                {`AVG ${avgEvents.toFixed(1)}/m`}
              </text>
            </>
          ) : null}
          {bars.map((bar, idx) => {
            const h = Math.max(bar.events > 0 ? 3 : 1, Math.round(bar.ratio * (height - 8)));
            const x = idx * barW + 2;
            const y = height - h - 1;
            const w = Math.max(2, barW - 4);
            const active = activeIdx === idx;
            return (
              <g key={bar.minute}>
                {active ? (
                  <line
                    x1={x + w / 2}
                    y1={0}
                    x2={x + w / 2}
                    y2={height - 1}
                    stroke="var(--border-strong)"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                ) : null}
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill={active ? "var(--accent-primary)" : "var(--series-1)"}
                  opacity={active ? 1 : bar.events > 0 ? 0.85 : 0.25}
                  className="cursor-pointer"
                  onMouseEnter={() => {
                    if (!isLocked) setHoverIdx(idx);
                  }}
                  onClick={() => {
                    setHoverIdx(idx);
                    setLockedIdx((prev) => (prev === idx ? null : idx));
                  }}
                >
                  <title>{`${bar.label} UTC: ${bar.events} events`}</title>
                </rect>
              </g>
            );
          })}
        </svg>

        {activeBar ? (
          <div
            role="status"
            className="pointer-events-none absolute top-2 z-10 min-w-[164px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[length:var(--text-xs)] rm-tabular"
            style={{
              left: alignRight ? undefined : alignLeft ? "8px" : `${pctX.toFixed(1)}%`,
              right: alignRight ? "8px" : undefined,
              transform: !alignLeft && !alignRight ? "translateX(-50%)" : undefined,
            }}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-1 mb-1">
              <span className="font-semibold text-[var(--fg-primary)]">{activeBar.label} UTC</span>
              {isLocked ? (
                <span className="text-[var(--accent-primary)] font-semibold">LOCKED</span>
              ) : null}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[var(--fg-secondary)]">
                <strong className="text-[var(--fg-primary)] font-semibold">
                  {activeBar.events.toLocaleString("en-US")}
                </strong>{" "}
                events
              </span>
              {activeDelta ? (
                <span className={TONE_CLASS[activeDelta.tone]}>{activeDelta.label}</span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
