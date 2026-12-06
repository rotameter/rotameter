import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChartHost,
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  useSetTelemetryMeta,
  type PluginManifest,
} from "@rotameter/plugin-sdk";
import { InstrumentFrame, SkeletonCard } from "@rotameter/ui";
import { KpiStrip } from "./KpiStrip";
import { TimeSeriesChart } from "./TimeSeriesChart";

function OverviewPluginView() {
  const api = useApiClient();
  const q = useDashboardQuery();
  const setMeta = useSetTelemetryMeta();

  const { data, isPending, error } = useQuery({
    queryKey: [
      "overview",
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.interval,
      q.compare,
      q.filters,
      q.filter_expr,
    ],
    queryFn: ({ signal }) =>
      api.query(
        {
          site_id: q.siteId,
          range: toQueryRange(q),
          granularity: q.interval,
          metrics: [
            "visitors",
            "pageviews",
            "visits",
            "views_per_visit",
            "bounce_rate",
            "avg_visit_duration_ms",
          ],
          compare_previous: q.compare,
          filters: q.filters,
          filter_expr: q.filter_expr,
          limit: 50,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  useEffect(() => {
    if (data?.meta) setMeta(data.meta);
  }, [data?.meta, setMeta]);

  return (
    <div className="flex flex-col gap-(--density-grid-gap)">
      <InstrumentFrame
        title="Overview Telemetry"
        subtitle={`${q.siteId} · ${q.from && q.to ? `${q.from.slice(0, 10)} → ${q.to.slice(0, 10)}` : q.range.toUpperCase()} · ${q.interval}`}
        reticles
      >
        {isPending ? (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : error ? (
          <p className="text-(--signal-crit)">{error.message}</p>
        ) : (
          <div className="flex flex-col gap-(--density-grid-gap)">
            <KpiStrip
              summary={data.summary}
              previous={data.previous_summary}
              compare={q.compare}
              timeseries={data.timeseries}
            />
            <ChartHost
              vizType="timeseries"
              title="Traffic Trajectory (uPlot)"
              fallback={{
                caption: `Timeseries buckets for ${q.siteId}`,
                columns: [
                  { key: "bucket", label: "Bucket" },
                  { key: "visitors", label: "Visitors", align: "right" },
                  { key: "pageviews", label: "Pageviews", align: "right" },
                  { key: "visits", label: "Visits", align: "right" },
                ],
                rows: data.timeseries,
              }}
            >
              <TimeSeriesChart points={data.timeseries} interval={q.interval} />
            </ChartHost>
          </div>
        )}
      </InstrumentFrame>
    </div>
  );
}

const manifest: PluginManifest = {
  id: "overview",
  name: "Overview",
  version: "0.3.0",
  required_scopes: ["read:aggregates"],
  requires_query: true,
  nav_items: [
    { id: "overview", label: "Overview", path: "overview", group: "overview", order: 10 },
  ],
  routes: [{ id: "overview", path: "overview", component: OverviewPluginView }],
};

export default manifest;
