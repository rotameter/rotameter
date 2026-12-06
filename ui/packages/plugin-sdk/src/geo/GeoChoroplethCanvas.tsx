import { useMemo, useState, type KeyboardEvent } from "react";
import countriesAtlas from "world-atlas/countries-110m.json";
import {
  decodeWorldTopoJson,
  GEO_MAP_HEIGHT,
  GEO_MAP_WIDTH,
  GEO_SCALE_VARS,
  quantizeGeoValue,
  type GeoCountryDatum,
  type WorldTopoJson,
} from "./topoDecode";

export interface GeoChoroplethProps {
  rows: ReadonlyArray<GeoCountryDatum>;
  metric?: "visitors" | "pageviews" | "visits";
  activeCountry?: string | null;
  onSelectCountry?: (iso2: string) => void;
  title?: string;
}

const METRIC_LABELS: Record<"visitors" | "pageviews" | "visits", string> = {
  visitors: "Visitors",
  pageviews: "Pageviews",
  visits: "Visits",
};

function readMetric(
  row: GeoCountryDatum | undefined,
  metric: "visitors" | "pageviews" | "visits",
): number {
  if (!row) return 0;
  if (metric === "pageviews") return row.pageviews ?? row.visitors;
  if (metric === "visits") return row.visits ?? row.visitors;
  return row.visitors;
}

export default function GeoChoroplethCanvas({
  rows,
  metric = "visitors",
  activeCountry = null,
  onSelectCountry,
  title = "Global Visitor Distribution",
}: GeoChoroplethProps) {
  const [hoveredIso, setHoveredIso] = useState<string | null>(null);
  const [lockedIso, setLockedIso] = useState<string | null>(null);

  const shapes = useMemo(() => decodeWorldTopoJson(countriesAtlas as unknown as WorldTopoJson), []);

  const { byIso, total, maxVal, avgVal, populatedIsos } = useMemo(() => {
    const map = new Map<string, GeoCountryDatum>();
    let sum = 0;
    let peak = 0;
    const withData: Array<{ iso2: string; value: number }> = [];
    for (const r of rows) {
      const code = r.country.trim().toUpperCase();
      if (!code || code.length !== 2) continue;
      map.set(code, r);
      const val = readMetric(r, metric);
      sum += val;
      if (val > peak) peak = val;
      if (val > 0) withData.push({ iso2: code, value: val });
    }
    withData.sort((a, b) => b.value - a.value);
    const avg = withData.length > 0 ? sum / withData.length : 0;
    return {
      byIso: map,
      total: sum,
      maxVal: peak,
      avgVal: avg,
      populatedIsos: withData.map((d) => d.iso2),
    };
  }, [rows, metric]);

  const shapeByIso = useMemo(() => {
    const map = new Map(shapes.map((s) => [s.iso2, s]));
    return map;
  }, [shapes]);

  const focusIso =
    lockedIso ?? hoveredIso ?? activeCountry?.toUpperCase() ?? populatedIsos[0] ?? null;
  const focusShape = focusIso ? (shapeByIso.get(focusIso) ?? null) : null;
  const focusVal = focusIso ? readMetric(byIso.get(focusIso), metric) : 0;
  const focusShare = total > 0 ? (focusVal / total) * 100 : 0;
  const focusDeltaPct = avgVal > 0 ? ((focusVal - avgVal) / avgVal) * 100 : 0;

  const popoverIso = lockedIso ?? hoveredIso;
  const popoverShape = popoverIso ? (shapeByIso.get(popoverIso) ?? null) : null;
  const popoverVal = popoverIso ? readMetric(byIso.get(popoverIso), metric) : 0;

  const handleKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "Escape") {
      setLockedIso(null);
      setHoveredIso(null);
      return;
    }
    if (populatedIsos.length === 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const currIdx = focusIso ? populatedIsos.indexOf(focusIso) : -1;
      const step = e.key === "ArrowRight" ? 1 : -1;
      const nextIdx =
        currIdx === -1 ? 0 : (currIdx + step + populatedIsos.length) % populatedIsos.length;
      const nextIso = populatedIsos[nextIdx];
      if (nextIso) setLockedIso(nextIso);
    } else if ((e.key === "Enter" || e.key === " ") && focusIso && onSelectCountry) {
      e.preventDefault();
      onSelectCountry(focusIso);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Pinned Hybrid Readout HUD Strip (SPEC-UI.md Section 6.4) */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border border-(--border-hairline) bg-(--bg-sunken) px-2.5 py-1.5 text-(length:--text-xs)"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold uppercase tracking-wider text-(--fg-secondary)">
            {title}
          </span>
          {focusIso ? (
            <span className="rm-tabular text-(--fg-primary)">
              <strong>{focusShape?.name ?? focusIso}</strong> ({focusIso}) · {METRIC_LABELS[metric]}
              : <strong>{focusVal.toLocaleString()}</strong> ({focusShare.toFixed(1)}% ·{" "}
              {focusDeltaPct >= 0
                ? `+${focusDeltaPct.toFixed(0)}%`
                : `${focusDeltaPct.toFixed(0)}%`}{" "}
              vs avg)
            </span>
          ) : (
            <span className="text-(--fg-muted)">No country traffic recorded in window</span>
          )}
        </div>
        <div className="flex items-center gap-2 text-(--fg-muted)">
          {lockedIso ? (
            <button
              type="button"
              onClick={() => setLockedIso(null)}
              className="border border-(--border-hairline) bg-(--bg-surface) px-1.5 py-0.5 text-(length:--text-xs) text-(--fg-primary)"
            >
              Locked · Esc
            </button>
          ) : null}
          {activeCountry ? (
            <span className="rm-tabular text-(--accent-primary) font-semibold">
              FILTER: {activeCountry.toUpperCase()}
            </span>
          ) : (
            <span>Click country to filter · Arrows scrub</span>
          )}
        </div>
      </div>

      {/* Offline Bundled Natural Earth 110m SVG World Choropleth */}
      <div className="relative border border-(--border-hairline) bg-(--bg-surface) overflow-hidden">
        <svg
          viewBox={`0 0 ${GEO_MAP_WIDTH} ${GEO_MAP_HEIGHT}`}
          className="block w-full h-auto select-none outline-none"
          role="img"
          tabIndex={0}
          aria-label={`${title}: ${populatedIsos.length} countries with activity, total ${total.toLocaleString()} ${METRIC_LABELS[metric].toLowerCase()}`}
          onKeyDown={handleKeyDown}
          onMouseLeave={() => setHoveredIso(null)}
        >
          {/* Subtle graticule equator and ±30° parallels */}
          {[0.25, 0.5, 0.75].map((frac) => (
            <line
              key={frac}
              x1={0}
              x2={GEO_MAP_WIDTH}
              y1={GEO_MAP_HEIGHT * frac}
              y2={GEO_MAP_HEIGHT * frac}
              stroke="var(--border-hairline)"
              strokeDasharray="3 4"
              strokeWidth={0.75}
            />
          ))}
          {shapes.map((shape) => {
            const datum = byIso.get(shape.iso2);
            const val = readMetric(datum, metric);
            const bin = quantizeGeoValue(val, maxVal);
            const isSelected = activeCountry?.toUpperCase() === shape.iso2;
            const isHighlighted =
              isSelected || hoveredIso === shape.iso2 || lockedIso === shape.iso2;
            return (
              <path
                key={shape.iso2}
                d={shape.d}
                fill={GEO_SCALE_VARS[bin]}
                stroke={isHighlighted ? "var(--fg-primary)" : "var(--border-hairline)"}
                strokeWidth={isHighlighted ? 1.5 : 0.6}
                className={val > 0 || onSelectCountry ? "cursor-pointer" : undefined}
                onMouseEnter={() => setHoveredIso(shape.iso2)}
                onClick={() => {
                  setLockedIso((prev) => (prev === shape.iso2 ? null : shape.iso2));
                  if (val > 0 || isSelected) {
                    onSelectCountry?.(shape.iso2);
                  }
                }}
              >
                <title>
                  {shape.name} ({shape.iso2}): {val.toLocaleString()} {METRIC_LABELS[metric]}
                </title>
              </path>
            );
          })}
        </svg>

        {/* Flat 1px Floating Crosshair Readout Popover (Zero Drop-Shadow) */}
        {popoverShape && popoverIso ? (
          <div
            className="pointer-events-none absolute border border-(--border-strong) bg-(--bg-surface) px-2 py-1 text-(length:--text-xs) text-(--fg-primary)"
            style={{
              left: `${Math.min(78, Math.max(4, (popoverShape.centroid[0] / GEO_MAP_WIDTH) * 100))}%`,
              top: `${Math.min(80, Math.max(8, (popoverShape.centroid[1] / GEO_MAP_HEIGHT) * 100))}%`,
              transform: "translate(-50%, -110%)",
            }}
          >
            <div className="font-semibold whitespace-nowrap">
              {popoverShape.name} ({popoverIso})
            </div>
            <div className="rm-tabular text-(--fg-secondary) whitespace-nowrap">
              {popoverVal.toLocaleString()} {METRIC_LABELS[metric]} (
              {total > 0 ? ((popoverVal / total) * 100).toFixed(1) : "0.0"}%)
            </div>
          </div>
        ) : null}
      </div>

      {/* Quantized 5-Step Token Color Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-(length:--text-xs) text-(--fg-muted)">
        <div className="flex items-center gap-1.5">
          <span>0</span>
          {GEO_SCALE_VARS.map((cssVar, idx) => (
            <span
              key={cssVar}
              aria-label={`Scale bin ${idx}`}
              className="inline-block h-2.5 w-5 border border-(--border-hairline)"
              style={{ backgroundColor: cssVar }}
            />
          ))}
          <span className="rm-tabular">{maxVal.toLocaleString()}</span>
        </div>
        <span className="rm-tabular">
          {populatedIsos.length} active countries · offline Natural Earth 110m
        </span>
      </div>
    </div>
  );
}
