import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  GeoChoropleth,
  getVisualization,
  toQueryRange,
  useApiClient,
  useAuth,
  useCapabilities,
  useDashboardQuery,
  useSetTelemetryMeta,
  useUpdateQuery,
  type GeoCountryDatum,
  type PluginManifest,
} from "@rotameter/plugin-sdk";
import { BrandIcon, Button, InstrumentFrame, Select, Tabs } from "@rotameter/ui";
import { BreakdownTable, type BreakdownRowItem } from "./BreakdownTable";
import { BREAKDOWN_GROUPS, toggleDimensionFilter, type BreakdownGroupId } from "./dimensions";

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function BreakdownsPluginView({
  initialGroup = "pages",
  title = "Dimension Breakdowns",
}: {
  initialGroup?: BreakdownGroupId;
  title?: string;
}) {
  const api = useApiClient();
  const auth = useAuth();
  const caps = useCapabilities();
  const q = useDashboardQuery();
  const updateQuery = useUpdateQuery();
  const setMeta = useSetTelemetryMeta();

  const initialDim =
    BREAKDOWN_GROUPS.find((g) => g.id === initialGroup)?.dimensions[0]?.value ?? "path";
  const [groupId, setGroupId] = useState<BreakdownGroupId>(initialGroup);
  const [dimension, setDimension] = useState<string>(initialDim);
  const [geoViewMode, setGeoViewMode] = useState<"split" | "map" | "table">("split");
  const [exporting, setExporting] = useState<"csv" | "parquet" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const activeGroup = useMemo(
    () => BREAKDOWN_GROUPS.find((g) => g.id === groupId) ?? BREAKDOWN_GROUPS[0]!,
    [groupId],
  );
  const activeDimLabel =
    activeGroup.dimensions.find((d) => d.value === dimension)?.label ?? dimension;

  const { data, isPending, error } = useQuery({
    queryKey: ["breakdowns", q.siteId, q.range, q.from, q.to, q.filters, q.filter_expr, dimension],
    queryFn: ({ signal }) =>
      api.query(
        {
          site_id: q.siteId,
          range: toQueryRange(q),
          metrics: ["visitors", "pageviews", "visits", "bounce_rate", "avg_visit_duration_ms"],
          group_by: [dimension],
          filters: q.filters,
          filter_expr: q.filter_expr,
          limit: 200,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  useEffect(() => {
    if (data?.meta) setMeta(data.meta);
  }, [data?.meta, setMeta]);

  const rows: BreakdownRowItem[] = useMemo(
    () =>
      (data?.rows ?? []).map((r) => ({
        value: r.key[dimension] || "(none)",
        visitors: r.visitors,
        pageviews: r.pageviews,
        visits: r.visits,
        bounce_rate: r.bounce_rate,
        avg_visit_duration_ms: r.avg_visit_duration_ms,
      })),
    [data?.rows, dimension],
  );

  const activeFilterValue = useMemo(() => {
    const match = q.filters.find((f) => f.dimension === dimension && f.op === "eq");
    return typeof match?.value === "string" ? match.value : null;
  }, [q.filters, dimension]);

  const handleExportCsv = async () => {
    setExporting("csv");
    setExportError(null);
    try {
      const csv = await api.queryCsv({
        site_id: q.siteId,
        range: toQueryRange(q),
        metrics: ["visitors", "pageviews", "visits", "bounce_rate", "avg_visit_duration_ms"],
        group_by: [dimension],
        filters: q.filters,
        filter_expr: q.filter_expr,
        limit: 1000,
      });
      triggerDownload(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
        `${q.siteId}-${dimension}-${q.range}.csv`,
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "CSV export failed");
    } finally {
      setExporting(null);
    }
  };

  const handleExportParquet = async () => {
    setExporting("parquet");
    setExportError(null);
    try {
      const archive = await api.exportPortableArchive();
      triggerDownload(archive, `${q.siteId}-parquet-backup.tar.zst`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Parquet archive export failed");
    } finally {
      setExporting(null);
    }
  };

  const geoRows: GeoCountryDatum[] = useMemo(
    () =>
      dimension === "country"
        ? rows.map((r) => ({
            country: r.value,
            visitors: r.visitors,
            pageviews: r.pageviews,
            visits: r.visits,
          }))
        : [],
    [dimension, rows],
  );

  const activeCountryFilter = useMemo(() => {
    const match = q.filters.find((f) => f.dimension === "country" && f.op === "eq");
    return typeof match?.value === "string" ? match.value : null;
  }, [q.filters]);

  const canParquetExport = caps.features.arrow_export && auth.scope === "admin";
  const showGeoControls =
    groupId === "devices_geo" && (dimension === "country" || dimension === "region");

  const tableContent = isPending ? (
    <p className="text-(--fg-muted)">Querying {activeDimLabel} breakdown…</p>
  ) : error ? (
    <p className="text-(--signal-crit)">{error.message}</p>
  ) : (
    <div className="flex flex-col gap-3">
      {showGeoControls ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border border-(--border-hairline) bg-(--bg-sunken) px-2.5 py-1.5">
          {dimension === "country" ? (
            <div className="flex items-center gap-1.5" role="group" aria-label="Geo view mode">
              {(["split", "map", "table"] as const).map((mode) => (
                <Button
                  key={mode}
                  variant={geoViewMode === mode ? "primary" : "secondary"}
                  onClick={() => setGeoViewMode(mode)}
                >
                  {mode === "split" ? "Split" : mode === "map" ? "Map" : "Table"}
                </Button>
              ))}
            </div>
          ) : (
            <span className="text-(length:--text-xs) text-(--fg-secondary)">
              Showing regions{activeCountryFilter ? ` in ${activeCountryFilter}` : ""}
            </span>
          )}
          <div className="flex items-center gap-2">
            {dimension === "country" && activeCountryFilter ? (
              <Button variant="secondary" onClick={() => setDimension("region")}>
                Drill down to Regions ({activeCountryFilter})
              </Button>
            ) : null}
            {dimension === "region" ? (
              <Button variant="secondary" onClick={() => setDimension("country")}>
                Back to World Map
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {dimension === "country" && geoViewMode !== "table" ? (
        <GeoChoropleth
          rows={geoRows}
          activeCountry={activeCountryFilter}
          onSelectCountry={(code) =>
            updateQuery(
              { filters: toggleDimensionFilter(q.filters, "country", code) },
              { mode: "push" },
            )
          }
        />
      ) : null}
      {data.meta.truncated_by_cardinality_cap ? (
        <div className="border border-(--signal-warn) bg-(--bg-elevated) px-2.5 py-1.5 text-(length:--text-xs) text-(--signal-warn)">
          Breakdown truncated at server cardinality cap ({data.meta.total_rows} rows shown).
        </div>
      ) : null}
      {dimension !== "country" || geoViewMode !== "map" ? (
        <BreakdownTable
          dimensionLabel={activeDimLabel}
          rows={rows}
          activeFilterValue={activeFilterValue}
          onSelectValue={(val) =>
            updateQuery(
              { filters: toggleDimensionFilter(q.filters, dimension, val) },
              { mode: "push" },
            )
          }
        />
      ) : null}
    </div>
  );

  return (
    <InstrumentFrame
      title={title}
      subtitle={`${q.siteId} · ${activeDimLabel} (${rows.length} rows)`}
      reticles
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            ariaLabel="Breakdown dimension"
            value={dimension}
            onValueChange={setDimension}
            options={activeGroup.dimensions}
          />
          <Button
            variant="secondary"
            disabled={exporting !== null}
            onClick={() => void handleExportCsv()}
          >
            <BrandIcon name="rm-export" />
            <span>{exporting === "csv" ? "Exporting…" : "Export CSV"}</span>
          </Button>
          <Button
            variant="secondary"
            disabled={!canParquetExport || exporting !== null}
            title={
              !caps.features.arrow_export
                ? "Requires server built with `--features arrow`"
                : auth.scope !== "admin"
                  ? "Requires admin scope for full Parquet archive"
                  : "Export portable Arrow/Parquet .tar.zst archive"
            }
            onClick={() => void handleExportParquet()}
          >
            <BrandIcon name="rm-export" />
            <span>{exporting === "parquet" ? "Packing…" : "Export Parquet"}</span>
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-2">
        {q.filters.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Active filters">
            {q.filters.map((f, idx) => (
              <Button
                key={`${f.dimension}-${idx}`}
                variant="secondary"
                onClick={() =>
                  updateQuery({ filters: q.filters.filter((_, i) => i !== idx) }, { mode: "push" })
                }
              >
                <span className="rm-tabular">
                  {f.dimension}:{Array.isArray(f.value) ? f.value.join("|") : f.value} ×
                </span>
              </Button>
            ))}
          </div>
        ) : null}
        {exportError ? (
          <p className="text-(--signal-crit) text-(length:--text-sm)">{exportError}</p>
        ) : null}
        <Tabs
          value={groupId}
          onValueChange={(nextId) => {
            const id = nextId as BreakdownGroupId;
            setGroupId(id);
            const grp = BREAKDOWN_GROUPS.find((g) => g.id === id);
            const firstDim = grp?.dimensions[0]?.value;
            if (firstDim) setDimension(firstDim);
          }}
          items={BREAKDOWN_GROUPS.map((g) => ({
            value: g.id,
            label: g.label,
            content: g.id === groupId ? tableContent : null,
          }))}
        />
      </div>
    </InstrumentFrame>
  );
}

const geoViz = getVisualization("geo_choropleth");

const AcquisitionReportView = () => (
  <BreakdownsPluginView initialGroup="referrers" title="Acquisition Report" />
);
const EngagementReportView = () => (
  <BreakdownsPluginView initialGroup="pages" title="Engagement Report" />
);
const AudienceReportView = () => (
  <BreakdownsPluginView initialGroup="devices_geo" title="Audience · Geo & Tech" />
);

const manifest: PluginManifest = {
  id: "breakdowns",
  name: "Reports",
  version: "0.4.0",
  required_scopes: ["read:aggregates"],
  requires_query: true,
  nav_items: [
    {
      id: "reports/acquisition",
      label: "Acquisition",
      path: "reports/acquisition",
      group: "reports",
      order: 20,
    },
    {
      id: "reports/engagement",
      label: "Engagement",
      path: "reports/engagement",
      group: "reports",
      order: 22,
    },
    {
      id: "reports/audience",
      label: "Audience",
      path: "reports/audience",
      group: "reports",
      order: 28,
    },
  ],
  routes: [
    { id: "reports/acquisition", path: "reports/acquisition", component: AcquisitionReportView },
    { id: "reports/engagement", path: "reports/engagement", component: EngagementReportView },
    { id: "reports/audience", path: "reports/audience", component: AudienceReportView },
  ],
  visualizations: geoViz ? [geoViz] : undefined,
};

export default manifest;
