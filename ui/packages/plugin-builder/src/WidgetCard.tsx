import { useQuery } from "@tanstack/react-query";
import {
  ChartHost,
  getVisualization,
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  useUpdateQuery,
  type DashboardWidgetSpec,
} from "@rotameter/plugin-sdk";
import { Button, InstrumentFrame } from "@rotameter/ui";
import { toggleFilterInList } from "./builderModel";

export interface WidgetCardProps {
  widget: DashboardWidgetSpec;
  index: number;
  total: number;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

const CHART_W = 540;
const CHART_H = 140;

function MiniTimeseriesSvg({
  points,
  metric,
}: {
  points: ReadonlyArray<{ bucket: string; visitors: number; pageviews: number; visits: number }>;
  metric: "visitors" | "pageviews" | "visits";
}) {
  if (points.length === 0) {
    return (
      <p className="py-4 text-center text-(length:--text-xs) text-(--fg-muted)">
        No buckets in this window.
      </p>
    );
  }
  const vals = points.map((p) => p[metric]);
  const maxVal = Math.max(1, ...vals);
  const avgVal = vals.reduce((a, b) => a + b, 0) / vals.length;
  const padX = 10;
  const padY = 14;
  const innerW = CHART_W - padX * 2;
  const innerH = CHART_H - padY * 2;
  const coords = vals.map((v, i) => {
    const x = vals.length <= 1 ? CHART_W / 2 : padX + (i / (vals.length - 1)) * innerW;
    const y = padY + (1 - v / maxVal) * innerH;
    return { x, y, v };
  });
  const path = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");
  const avgY = padY + (1 - avgVal / maxVal) * innerH;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="rm-tabular flex flex-wrap items-center justify-between gap-2 text-(length:--text-xs) text-(--fg-secondary)">
        <span>
          AVG <strong className="text-(--fg-primary)">{Math.round(avgVal)}</strong>
        </span>
        <span>
          PEAK <strong className="text-(--fg-primary)">{maxVal}</strong>
        </span>
        <span className="text-(--fg-muted)">{points.length} buckets</span>
      </div>
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        role="img"
        aria-label={`Timeseries trajectory (${metric})`}
        className="w-full h-36 border border-(--border-hairline) bg-(--bg-sunken)"
      >
        <line
          x1={padX}
          x2={CHART_W - padX}
          y1={avgY}
          y2={avgY}
          stroke="var(--border-strong)"
          strokeWidth="1"
          strokeDasharray="4 4"
        />
        <line
          x1={padX}
          x2={CHART_W - padX}
          y1={padY + innerH * 0.5}
          y2={padY + innerH * 0.5}
          stroke="var(--border-hairline)"
          strokeWidth="1"
          strokeDasharray="2 4"
        />
        {coords.length >= 2 ? (
          <path
            d={path}
            fill="none"
            stroke="var(--series-1)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {coords.length <= 2
          ? coords.map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r="3.5" fill="var(--series-1)" />
            ))
          : null}
      </svg>
    </div>
  );
}

export function WidgetCard({ widget, index, total, onMove, onRemove }: WidgetCardProps) {
  const api = useApiClient();
  const q = useDashboardQuery();
  const updateQuery = useUpdateQuery();
  const metric = widget.metric ?? "visitors";
  const dimension = widget.dimension ?? "path";

  const queryRes = useQuery({
    queryKey: [
      "builder-widget-query",
      widget.id,
      widget.viz_type,
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.interval,
      q.filters,
      q.filter_expr,
      dimension,
      widget.limit,
    ],
    queryFn: ({ signal }) =>
      api.query(
        {
          site_id: q.siteId,
          range: toQueryRange(q),
          granularity: widget.viz_type === "timeseries" ? q.interval : undefined,
          metrics: ["visitors", "pageviews", "visits"],
          group_by:
            widget.viz_type === "geo_choropleth"
              ? ["country"]
              : widget.viz_type === "breakdown"
                ? [dimension]
                : [],
          filters: q.filters,
          filter_expr: q.filter_expr,
          limit: widget.limit ?? (widget.viz_type === "geo_choropleth" ? 120 : 8),
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(
      q.siteId &&
      (widget.viz_type === "timeseries" ||
        widget.viz_type === "breakdown" ||
        widget.viz_type === "geo_choropleth"),
    ),
  });

  const funnelRes = useQuery({
    queryKey: [
      "builder-widget-funnel",
      widget.id,
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
    ],
    queryFn: ({ signal }) =>
      api.queryFunnel(
        q.siteId,
        {
          range: toQueryRange(q),
          steps: widget.steps ?? [{ label: "Home", path_eq: "/" }],
          order: "ordered",
          scope: "session",
          filters: q.filters,
          filter_expr: q.filter_expr,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && widget.viz_type === "funnel"),
  });

  const flowRes = useQuery({
    queryKey: [
      "builder-widget-flows",
      widget.id,
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
      widget.direction,
    ],
    queryFn: ({ signal }) =>
      api.queryFlows(
        q.siteId,
        {
          range: toQueryRange(q),
          direction: widget.direction ?? "forward",
          max_steps: 4,
          top_nodes_per_step: widget.limit ?? 6,
          filters: q.filters,
          filter_expr: q.filter_expr,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && widget.viz_type === "flows"),
  });

  const activeCountry =
    q.filters.find((f) => f.dimension === "country" && f.op === "eq")?.value?.toString() ?? null;

  const actions = (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        aria-label={`Move ${widget.title} up`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        ↑
      </Button>
      <Button
        variant="ghost"
        aria-label={`Move ${widget.title} down`}
        disabled={index === total - 1}
        onClick={() => onMove(1)}
      >
        ↓
      </Button>
      <Button variant="ghost" aria-label={`Remove ${widget.title}`} onClick={onRemove}>
        Remove
      </Button>
    </div>
  );

  return (
    <InstrumentFrame
      title={widget.title}
      subtitle={`${widget.viz_type} · ${metric}`}
      actions={actions}
      reticles
    >
      {widget.viz_type === "geo_choropleth" ? (
        queryRes.isPending ? (
          <p className="text-(--fg-muted)">Loading world geography…</p>
        ) : queryRes.error ? (
          <p className="text-(--signal-crit)">{queryRes.error.message}</p>
        ) : (
          <GeoWidgetBody
            rows={queryRes.data.rows.map((r) => ({
              country: r.key.country ?? "",
              visitors: r.visitors,
              pageviews: r.pageviews,
              visits: r.visits,
            }))}
            metric={metric}
            activeCountry={activeCountry}
            onSelectCountry={(iso2) =>
              updateQuery({ filters: toggleFilterInList(q.filters, "country", iso2) })
            }
          />
        )
      ) : widget.viz_type === "timeseries" ? (
        queryRes.isPending ? (
          <p className="text-(--fg-muted)">Loading timeseries…</p>
        ) : queryRes.error ? (
          <p className="text-(--signal-crit)">{queryRes.error.message}</p>
        ) : (
          <ChartHost
            vizType="timeseries"
            title={`${widget.title} (${q.interval})`}
            fallback={{
              caption: widget.title,
              columns: [
                { key: "bucket", label: "Bucket" },
                { key: "visitors", label: "Visitors", align: "right" },
                { key: "pageviews", label: "Pageviews", align: "right" },
                { key: "visits", label: "Visits", align: "right" },
              ],
              rows: queryRes.data.timeseries,
            }}
          >
            <MiniTimeseriesSvg points={queryRes.data.timeseries} metric={metric} />
          </ChartHost>
        )
      ) : widget.viz_type === "breakdown" ? (
        queryRes.isPending ? (
          <p className="text-(--fg-muted)">Loading {dimension} breakdown…</p>
        ) : queryRes.error ? (
          <p className="text-(--signal-crit)">{queryRes.error.message}</p>
        ) : (
          <BreakdownWidgetBody
            dimension={dimension}
            rows={queryRes.data.rows}
            metric={metric}
            onToggle={(val) =>
              updateQuery({ filters: toggleFilterInList(q.filters, dimension, val) })
            }
          />
        )
      ) : widget.viz_type === "funnel" ? (
        funnelRes.isPending ? (
          <p className="text-(--fg-muted)">Evaluating funnel…</p>
        ) : funnelRes.error ? (
          <p className="text-(--signal-crit)">{funnelRes.error.message}</p>
        ) : (
          <ChartHost
            vizType="funnel"
            title={`Overall conversion ${(funnelRes.data.overall_conversion_rate * 100).toFixed(1)}%`}
            fallback={{
              caption: widget.title,
              columns: [
                { key: "label", label: "Step" },
                { key: "entered", label: "Entered", align: "right" },
                { key: "rate", label: "Conv %", align: "right" },
              ],
              rows: funnelRes.data.steps.map((s) => ({
                label: s.label,
                entered: s.entered,
                rate: `${(s.conversion_rate * 100).toFixed(1)}%`,
              })),
            }}
          >
            <div className="flex flex-col gap-1.5">
              {funnelRes.data.steps.map((s) => {
                const pct = Math.max(2, Math.round(s.conversion_rate * 100));
                return (
                  <div key={s.index} className="flex flex-col gap-0.5 text-(length:--text-xs)">
                    <div className="flex justify-between rm-tabular">
                      <span className="text-(--fg-primary)">{s.label}</span>
                      <span className="text-(--fg-secondary)">
                        {s.entered} ({(s.conversion_rate * 100).toFixed(1)}%)
                      </span>
                    </div>
                    <div className="h-2 bg-(--bg-sunken) border border-(--border-hairline)">
                      <div className="h-full bg-(--series-1)" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </ChartHost>
        )
      ) : flowRes.isPending ? (
        <p className="text-(--fg-muted)">Evaluating user flows…</p>
      ) : flowRes.error ? (
        <p className="text-(--signal-crit)">{flowRes.error.message}</p>
      ) : (
        <ChartHost
          vizType="flows"
          title="Top Transition Edges"
          fallback={{
            caption: widget.title,
            columns: [
              { key: "source", label: "Source" },
              { key: "target", label: "Target" },
              { key: "sessions", label: "Sessions", align: "right" },
            ],
            rows: flowRes.data.links.map((l) => ({
              source: l.source,
              target: l.target,
              sessions: l.sessions,
            })),
          }}
        >
          {flowRes.data.links.length === 0 ? (
            <p className="text-(length:--text-xs) text-(--fg-muted)">
              No multi-page transitions in this window.
            </p>
          ) : (
            <ul className="flex flex-col gap-1 text-(length:--text-xs) rm-tabular">
              {flowRes.data.links.slice(0, 8).map((l, idx) => (
                <li
                  key={`${l.source}-${l.target}-${idx}`}
                  className="flex items-center justify-between gap-2 border-b border-(--border-hairline) pb-1 last:border-b-0"
                >
                  <span className="truncate text-(--fg-primary)">
                    {l.source} → {l.target}
                  </span>
                  <span className="shrink-0 text-(--fg-secondary)">
                    {l.sessions} ({(l.pct_of_source * 100).toFixed(0)}%)
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartHost>
      )}
    </InstrumentFrame>
  );
}

function GeoWidgetBody({
  rows,
  metric,
  activeCountry,
  onSelectCountry,
}: {
  rows: ReadonlyArray<{ country: string; visitors: number; pageviews: number; visits: number }>;
  metric: "visitors" | "pageviews" | "visits";
  activeCountry: string | null;
  onSelectCountry: (iso2: string) => void;
}) {
  const geoViz = getVisualization("geo_choropleth");
  if (!geoViz) {
    return (
      <p className="text-(length:--text-xs) text-(--fg-muted)">
        `geo_choropleth` visualization not registered in SDK.
      </p>
    );
  }
  const RenderGeo = geoViz.render;
  return (
    <ChartHost
      vizType="geo_choropleth"
      title={geoViz.label}
      fallback={{
        caption: "Country metrics",
        columns: [
          { key: "country", label: "Country" },
          { key: "visitors", label: "Visitors", align: "right" },
          { key: "pageviews", label: "Pageviews", align: "right" },
          { key: "visits", label: "Visits", align: "right" },
        ],
        rows: rows.slice(0, 20),
      }}
    >
      <RenderGeo
        data={{
          rows,
          metric,
          activeCountry,
          onSelectCountry,
          title: "Click country to filter dashboard",
        }}
      />
    </ChartHost>
  );
}

function BreakdownWidgetBody({
  dimension,
  rows,
  metric,
  onToggle,
}: {
  dimension: string;
  rows: ReadonlyArray<{
    key: Record<string, string>;
    visitors: number;
    pageviews: number;
    visits: number;
  }>;
  metric: "visitors" | "pageviews" | "visits";
  onToggle: (val: string) => void;
}) {
  const maxVal = Math.max(1, ...rows.map((r) => r[metric]));
  return (
    <ChartHost
      vizType="breakdown"
      title={`Top ${dimension}`}
      fallback={{
        caption: `Top ${dimension} values`,
        columns: [
          { key: "value", label: dimension },
          { key: "count", label: metric, align: "right" },
        ],
        rows: rows.map((r) => ({ value: r.key[dimension] ?? "(direct)", count: r[metric] })),
      }}
    >
      {rows.length === 0 ? (
        <p className="text-(length:--text-xs) text-(--fg-muted)">No breakdown rows in window.</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-(length:--text-xs) rm-tabular">
          {rows.map((r, i) => {
            const label = r.key[dimension] || "(direct)";
            const val = r[metric];
            const widthPct = Math.max(2, Math.round((val / maxVal) * 100));
            return (
              <li key={`${label}-${i}`}>
                <button
                  type="button"
                  onClick={() => onToggle(label)}
                  className="w-full text-left flex flex-col gap-0.5 cursor-pointer hover:bg-(--bg-elevated) px-1 py-0.5 rounded-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--focus-ring)"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-(--fg-primary)">{label}</span>
                    <span className="shrink-0 text-(--fg-secondary)">{val}</span>
                  </div>
                  <div className="h-1.5 bg-(--bg-sunken)">
                    <div className="h-full bg-(--series-2)" style={{ width: `${widthPct}%` }} />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </ChartHost>
  );
}
