import { useQuery } from "@tanstack/react-query";
import {
  ChartHost,
  getVisualization,
  SummaryKpiStrip,
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  useFilterActions,
  type DashboardWidgetSpec,
  type FunnelStep,
  type SavedFunnelResponse,
  type SavedFunnelSpec,
} from "@rotameter/plugin-sdk";
import { Button, InstrumentFrame, SkeletonCard } from "@rotameter/ui";

export interface WidgetCardProps {
  widget: DashboardWidgetSpec;
  savedFunnels?: ReadonlyArray<SavedFunnelResponse>;
  readOnly?: boolean;
  selected?: boolean;
  index?: number;
  total?: number;
  onSelect?: () => void;
  onMove?: (delta: -1 | 1) => void;
  onRemove?: () => void;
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
    return { x, y };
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

export function WidgetCard({
  widget,
  savedFunnels = [],
  readOnly = false,
  selected = false,
  index = 0,
  total = 1,
  onSelect,
  onMove,
  onRemove,
}: WidgetCardProps) {
  const api = useApiClient();
  const q = useDashboardQuery();
  const { toggleFilter } = useFilterActions();
  const metric = widget.metric ?? "visitors";
  const dimension = widget.dimension ?? "path";

  const resolvedSavedFunnel = widget.saved_funnel_id
    ? savedFunnels.find((f) => f.funnel_id === widget.saved_funnel_id)
    : undefined;
  const savedSpec = resolvedSavedFunnel?.spec_json as SavedFunnelSpec | undefined;
  const funnelSteps: FunnelStep[] =
    savedSpec?.steps && savedSpec.steps.length >= 2
      ? savedSpec.steps
      : (widget.steps ?? [{ label: "Home", path_eq: "/" }]);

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
      q.compare,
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
          metrics: [
            "visitors",
            "pageviews",
            "visits",
            "views_per_visit",
            "bounce_rate",
            "avg_visit_duration_ms",
          ],
          group_by:
            widget.viz_type === "geo_choropleth"
              ? ["country"]
              : widget.viz_type === "breakdown"
                ? [dimension]
                : [],
          compare_previous: widget.viz_type === "kpi_strip" ? q.compare : false,
          filters: q.filters,
          filter_expr: q.filter_expr,
          limit: widget.limit ?? (widget.viz_type === "geo_choropleth" ? 120 : 8),
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(
      q.siteId &&
      (widget.viz_type === "kpi_strip" ||
        widget.viz_type === "timeseries" ||
        widget.viz_type === "breakdown" ||
        widget.viz_type === "geo_choropleth"),
    ),
  });

  const funnelRes = useQuery({
    queryKey: [
      "builder-widget-funnel",
      widget.id,
      widget.saved_funnel_id,
      funnelSteps,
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
          steps: funnelSteps,
          order: savedSpec?.order ?? "ordered",
          scope: savedSpec?.scope ?? "session",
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

  const attrRes = useQuery({
    queryKey: [
      "builder-widget-attr",
      widget.id,
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
      widget.goal_event,
      widget.revenue_prop,
      widget.model,
      dimension,
    ],
    queryFn: ({ signal }) =>
      api.queryAttribution(
        q.siteId,
        {
          range: toQueryRange(q),
          goal_event: widget.goal_event?.trim() || "purchase",
          revenue_prop: widget.revenue_prop?.trim() || undefined,
          model: widget.model ?? "last_touch",
          dimension,
          filters: q.filters,
          filter_expr: q.filter_expr,
          limit: widget.limit ?? 8,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && widget.viz_type === "attribution"),
  });

  const rtRes = useQuery({
    queryKey: ["builder-widget-realtime", widget.id, q.siteId],
    queryFn: ({ signal }) => api.realtime(q.siteId, signal),
    staleTime: 10_000,
    refetchInterval: 15_000,
    enabled: Boolean(q.siteId && widget.viz_type === "realtime_pulse"),
  });

  const activeCountry =
    q.filters.find((f) => f.dimension === "country" && f.op === "eq")?.value?.toString() ?? null;

  const actions = readOnly ? undefined : (
    <div className="flex items-center gap-1">
      {onSelect ? (
        <Button variant={selected ? "primary" : "ghost"} onClick={onSelect}>
          {selected ? "Editing" : "Configure"}
        </Button>
      ) : null}
      {onMove ? (
        <>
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
        </>
      ) : null}
      {onRemove ? (
        <Button variant="ghost" aria-label={`Remove ${widget.title}`} onClick={onRemove}>
          Remove
        </Button>
      ) : null}
    </div>
  );

  const subtitle =
    widget.viz_type === "funnel" && resolvedSavedFunnel
      ? `funnel · ${resolvedSavedFunnel.name}`
      : widget.viz_type === "kpi_strip"
        ? "summary metrics"
        : widget.viz_type === "realtime_pulse"
          ? "live 5m / 30m"
          : `${widget.viz_type} · ${metric}`;

  return (
    <div className={widget.span === 2 ? "lg:col-span-2" : ""}>
      <InstrumentFrame
        title={widget.title}
        subtitle={subtitle}
        actions={actions}
        reticles
        className={selected ? "border-(--accent-primary)" : undefined}
      >
        {widget.viz_type === "kpi_strip" ? (
          queryRes.isPending ? (
            <SkeletonCard />
          ) : queryRes.error ? (
            <p className="text-(--signal-crit)">{queryRes.error.message}</p>
          ) : (
            <SummaryKpiStrip
              summary={queryRes.data.summary}
              previous={queryRes.data.previous_summary}
              compare={q.compare}
            />
          )
        ) : widget.viz_type === "geo_choropleth" ? (
          queryRes.isPending ? (
            <SkeletonCard />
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
              onSelectCountry={(iso2) => toggleFilter("country", iso2)}
            />
          )
        ) : widget.viz_type === "timeseries" ? (
          queryRes.isPending ? (
            <SkeletonCard />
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
            <SkeletonCard />
          ) : queryRes.error ? (
            <p className="text-(--signal-crit)">{queryRes.error.message}</p>
          ) : (
            <BreakdownWidgetBody
              dimension={dimension}
              rows={queryRes.data.rows}
              metric={metric}
              onToggle={(val) => toggleFilter(dimension, val)}
            />
          )
        ) : widget.viz_type === "funnel" ? (
          funnelRes.isPending ? (
            <SkeletonCard />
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
        ) : widget.viz_type === "attribution" ? (
          attrRes.isPending ? (
            <SkeletonCard />
          ) : attrRes.error ? (
            <p className="text-(--signal-crit)">{attrRes.error.message}</p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-(length:--text-xs) rm-tabular">
              {attrRes.data.rows.length === 0 ? (
                <li className="text-(--fg-muted)">No attributed conversions in window.</li>
              ) : (
                attrRes.data.rows.map((r) => (
                  <li
                    key={r.key}
                    className="flex items-center justify-between gap-2 border-b border-(--border-hairline) pb-1 last:border-b-0"
                  >
                    <span className="truncate text-(--fg-primary)">{r.key || "(direct)"}</span>
                    <span className="text-(--fg-secondary)">
                      {r.conversions} conv · ${r.revenue.toFixed(0)}
                    </span>
                  </li>
                ))
              )}
            </ul>
          )
        ) : widget.viz_type === "realtime_pulse" ? (
          rtRes.isPending ? (
            <SkeletonCard />
          ) : rtRes.error ? (
            <p className="text-(--signal-crit)">{rtRes.error.message}</p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between border border-(--border-hairline) bg-(--bg-sunken) px-2.5 py-2">
                <span className="text-(length:--text-xs) uppercase text-(--fg-muted)">
                  Active (5m)
                </span>
                <span className="rm-tabular text-(length:--text-lg) font-semibold text-(--signal-ok)">
                  {rtRes.data.active_visitors.toLocaleString("en-US")}
                </span>
              </div>
              <ul className="flex flex-col gap-1 text-(length:--text-xs) rm-tabular">
                {rtRes.data.active_pages.slice(0, 5).map((p) => (
                  <li key={p.path} className="flex justify-between gap-2">
                    <span className="truncate text-(--fg-primary)">{p.path}</span>
                    <span className="text-(--fg-secondary)">{p.active_visitors}</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        ) : flowRes.isPending ? (
          <SkeletonCard />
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
    </div>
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
            const val = r.key[dimension] || "(direct)";
            const width = Math.max(2, Math.round((r[metric] / maxVal) * 100));
            return (
              <li key={`${val}-${i}`}>
                <button
                  type="button"
                  onClick={() => onToggle(val)}
                  className="w-full text-left flex flex-col gap-0.5 hover:bg-(--bg-elevated) p-1 cursor-pointer"
                >
                  <div className="flex justify-between gap-2">
                    <span className="truncate text-(--fg-primary)">{val}</span>
                    <span className="text-(--fg-secondary)">{r[metric]}</span>
                  </div>
                  <div className="h-1.5 bg-(--bg-sunken)">
                    <div className="h-full bg-(--series-1)" style={{ width: `${width}%` }} />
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
