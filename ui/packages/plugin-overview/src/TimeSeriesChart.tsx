import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import type { QueryResponse } from "@rotameter/plugin-sdk";
import { Button } from "@rotameter/ui";
import { buildUplotData, computeSeriesStats, computeXScaleRange, formatCount } from "./format";
import { SERIES_CONFIGS, TimeSeriesHud, TimeSeriesPopover } from "./TimeSeriesReadout";

export interface TimeSeriesChartProps {
  points: QueryResponse["timeseries"];
  interval?: string;
}

interface CursorCoords {
  xPx: number;
  yPx: number;
  containerWidth: number;
}

function readCssToken(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function TimeSeriesChart({ points, interval }: TimeSeriesChartProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const [visible, setVisible] = useState<[boolean, boolean, boolean]>([true, true, true]);
  const [themeRevision, setThemeRevision] = useState(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [lockedIdx, setLockedIdx] = useState<number | null>(null);
  const [cursorCoords, setCursorCoords] = useState<CursorCoords | null>(null);
  const lockedIdxRef = useRef<number | null>(null);
  lockedIdxRef.current = lockedIdx;
  const hoverIdxRef = useRef<number | null>(null);
  hoverIdxRef.current = hoverIdx;

  const aligned = useMemo(() => buildUplotData(points), [points]);
  const statsBySeries = useMemo(
    () => [
      computeSeriesStats(aligned[1]),
      computeSeriesStats(aligned[2]),
      computeSeriesStats(aligned[3]),
    ],
    [aligned],
  );

  const activeIdx = lockedIdx ?? hoverIdx;
  const activePoint = activeIdx !== null ? points[activeIdx] : undefined;

  useEffect(() => {
    setHoverIdx(null);
    setLockedIdx(null);
    setCursorCoords(null);
  }, [points]);

  useEffect(() => {
    if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
    const observer = new MutationObserver(() => {
      setThemeRevision((n) => n + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  const syncPlotCursorToIndex = (idx: number | null) => {
    const plot = plotRef.current;
    const el = containerRef.current;
    if (!plot || !el || idx === null || idx < 0 || idx >= points.length) return;
    const xs = aligned[0];
    const xVal = xs[idx];
    const firstVisibleIdx = SERIES_CONFIGS.findIndex((_, i) => visible[i] ?? true);
    const seriesIdx = firstVisibleIdx >= 0 ? firstVisibleIdx + 1 : 1;
    const yVal = aligned[seriesIdx]?.[idx] ?? 0;
    if (xVal === undefined) return;
    const left = plot.valToPos(xVal, "x", false);
    const top = plot.valToPos(yVal, "y", false);
    plot.setCursor({ left, top }, false);
    const over = plot.over;
    const frameW = frameRef.current?.clientWidth ?? el.clientWidth;
    setCursorCoords({
      xPx: (over?.offsetLeft ?? 0) + left,
      yPx: (over?.offsetTop ?? 0) + Math.max(0, Math.min(top, over?.clientHeight ?? 180)),
      containerWidth: frameW,
    });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || points.length === 0) {
      plotRef.current?.destroy();
      plotRef.current = null;
      return;
    }

    const fgMuted = readCssToken("--fg-muted");
    const gridStroke = readCssToken("--border-hairline");
    const borderStrong = readCssToken("--border-strong");
    const s1 = readCssToken("--series-1");
    const s2 = readCssToken("--series-2");
    const s3 = readCssToken("--series-3");
    const seriesColors = [s1, s2, s3];
    const primaryVisIdx = SERIES_CONFIGS.findIndex((_, i) => visible[i] ?? true);
    const primaryStats = primaryVisIdx >= 0 ? statsBySeries[primaryVisIdx] : undefined;
    const primaryValues = primaryVisIdx >= 0 ? aligned[primaryVisIdx + 1] : undefined;

    const opts: uPlot.Options = {
      width: Math.max(el.clientWidth, 320),
      height: 240,
      scales: {
        x: {
          time: true,
          range: (_u, min, max) => computeXScaleRange(min, max, interval),
        },
      },
      legend: { show: false },
      cursor: {
        drag: { x: false, y: false },
      },
      axes: [
        {
          stroke: fgMuted,
          grid: { show: false },
          ticks: { stroke: gridStroke, width: 1, size: 4 },
        },
        {
          stroke: fgMuted,
          grid: { stroke: gridStroke, width: 1, dash: [2, 4] },
          ticks: { show: false },
        },
      ],
      series: [
        { label: "Bucket" },
        ...SERIES_CONFIGS.map((cfg, idx) => ({
          label: cfg.label,
          stroke: seriesColors[idx] ?? s1,
          width: 2,
          dash: cfg.dash,
          points: { show: points.length <= 2, size: 6 },
          show: visible[idx] ?? true,
        })),
      ],
      hooks: {
        setCursor: [
          (u) => {
            if (lockedIdxRef.current !== null) return;
            const idx = u.cursor.idx ?? null;
            setHoverIdx(idx);
            if (idx === null || u.cursor.left === undefined || u.cursor.left < 0) {
              setCursorCoords(null);
              return;
            }
            const frameW = frameRef.current?.clientWidth ?? el.clientWidth;
            const over = u.over;
            setCursorCoords({
              xPx: (over?.offsetLeft ?? 0) + u.cursor.left,
              yPx: (over?.offsetTop ?? 0) + Math.max(0, u.cursor.top ?? 12),
              containerWidth: frameW,
            });
          },
        ],
        draw: [
          (u) => {
            if (!primaryStats || !primaryValues || primaryValues.length === 0) return;
            const ctx = u.ctx;
            const pxRatio = uPlot.pxRatio;
            const { left, top, width, height } = u.bbox;
            const avgY = u.valToPos(primaryStats.avg, "y", true);
            ctx.save();
            ctx.font = `${10 * pxRatio}px ui-monospace, monospace`;
            if (avgY >= top && avgY <= top + height) {
              ctx.strokeStyle = borderStrong || fgMuted;
              ctx.lineWidth = pxRatio;
              ctx.setLineDash([4 * pxRatio, 4 * pxRatio]);
              ctx.beginPath();
              ctx.moveTo(left, avgY);
              ctx.lineTo(left + width, avgY);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = fgMuted;
              const labelY =
                avgY - 4 * pxRatio < top + 10 * pxRatio ? avgY + 11 * pxRatio : avgY - 4 * pxRatio;
              ctx.fillText(`AVG ${formatCount(primaryStats.avg)}`, left + 6 * pxRatio, labelY);
            }
            if (primaryStats.maxIdx >= 0) {
              const xVal = aligned[0][primaryStats.maxIdx];
              if (xVal !== undefined) {
                const peakX = u.valToPos(xVal, "x", true);
                const peakY = u.valToPos(primaryStats.max, "y", true);
                const text = `PEAK ${formatCount(primaryStats.max)}`;
                const textW = ctx.measureText(text).width;
                const drawX = Math.min(
                  Math.max(left + 4 * pxRatio, peakX + 6 * pxRatio),
                  left + width - textW - 4 * pxRatio,
                );
                const drawY = Math.max(top + 11 * pxRatio, peakY - 4 * pxRatio);
                ctx.fillStyle = seriesColors[primaryVisIdx] || fgMuted;
                ctx.beginPath();
                ctx.arc(peakX, peakY, 2.5 * pxRatio, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillText(text, drawX, drawY);
              }
            }
            ctx.restore();
          },
        ],
      },
    };

    const plot = new uPlot(opts, aligned, el);
    plotRef.current = plot;

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width ?? el.clientWidth;
            if (w > 0) {
              plot.setSize({ width: Math.floor(w), height: 240 });
            }
          })
        : null;
    ro?.observe(el);

    return () => {
      ro?.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [aligned, interval, points.length, statsBySeries, themeRevision, visible]);

  const handleChartClick = () => {
    if (points.length === 0) return;
    if (lockedIdx !== null) {
      setLockedIdx(null);
      return;
    }
    if (hoverIdxRef.current !== null) {
      setLockedIdx(hoverIdxRef.current);
      syncPlotCursorToIndex(hoverIdxRef.current);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (points.length === 0) return;
    const lastIdx = points.length - 1;
    const current = activeIdx ?? 0;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = activeIdx === null ? 0 : Math.min(lastIdx, current + 1);
      setHoverIdx(next);
      if (lockedIdx !== null) setLockedIdx(next);
      syncPlotCursorToIndex(next);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = activeIdx === null ? lastIdx : Math.max(0, current - 1);
      setHoverIdx(prev);
      if (lockedIdx !== null) setLockedIdx(prev);
      syncPlotCursorToIndex(prev);
    } else if (e.key === "Home") {
      e.preventDefault();
      setHoverIdx(0);
      if (lockedIdx !== null) setLockedIdx(0);
      syncPlotCursorToIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setHoverIdx(lastIdx);
      if (lockedIdx !== null) setLockedIdx(lastIdx);
      syncPlotCursorToIndex(lastIdx);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const target = activeIdx ?? 0;
      if (lockedIdx !== null) {
        setLockedIdx(null);
      } else {
        setHoverIdx(target);
        setLockedIdx(target);
        syncPlotCursorToIndex(target);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setLockedIdx(null);
      setHoverIdx(null);
      setCursorCoords(null);
    }
  };

  if (points.length === 0) {
    return (
      <div className="border border-(--border-hairline) bg-(--bg-sunken) px-3 py-6 text-center text-(--fg-muted) text-(length:--text-sm)">
        No timeseries buckets in this window.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Series visibility"
      >
        {SERIES_CONFIGS.map((cfg, idx) => {
          const active = visible[idx] ?? true;
          return (
            <Button
              key={cfg.label}
              variant={active ? "secondary" : "ghost"}
              aria-pressed={active}
              onClick={() => {
                setVisible((prev) => {
                  const next: [boolean, boolean, boolean] = [...prev];
                  next[idx] = !next[idx];
                  return next;
                });
              }}
            >
              <svg width="18" height="8" aria-hidden className="shrink-0">
                <line
                  x1="0"
                  y1="4"
                  x2="18"
                  y2="4"
                  stroke={`var(${cfg.cssVar})`}
                  strokeWidth="2"
                  strokeDasharray={cfg.dash.join(" ") || undefined}
                />
              </svg>
              <span>{cfg.label}</span>
              <span className="text-(length:--text-xs) text-(--fg-muted)">
                ({cfg.patternLabel})
              </span>
            </Button>
          );
        })}
      </div>

      <TimeSeriesHud
        points={points}
        activeIdx={activeIdx}
        locked={lockedIdx !== null}
        interval={interval}
        visible={visible}
        statsBySeries={statsBySeries}
      />

      <div
        ref={frameRef}
        tabIndex={0}
        role="region"
        aria-label="Traffic trajectory chart. Use Left and Right arrow keys to scrub buckets, Enter to lock, Escape to unlock."
        onKeyDown={handleKeyDown}
        onClick={handleChartClick}
        onMouseLeave={() => {
          if (lockedIdx === null) {
            setHoverIdx(null);
            setCursorCoords(null);
          }
        }}
        className="relative w-full overflow-hidden border border-(--border-hairline) bg-(--bg-surface) p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring) cursor-crosshair"
      >
        <div ref={containerRef} className="w-full" />
        {activePoint && cursorCoords ? (
          <TimeSeriesPopover
            point={activePoint}
            locked={lockedIdx !== null}
            interval={interval}
            visible={visible}
            statsBySeries={statsBySeries}
            xPx={cursorCoords.xPx}
            yPx={cursorCoords.yPx}
            containerWidth={cursorCoords.containerWidth}
          />
        ) : null}
      </div>
    </div>
  );
}
