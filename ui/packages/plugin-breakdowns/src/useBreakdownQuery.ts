import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  toQueryRange,
  useApiClient,
  useAuth,
  useCapabilities,
  useDashboardQuery,
  useFilterActions,
  useSetTelemetryMeta,
} from "@rotameter/plugin-sdk";
import type { BreakdownRowItem } from "./BreakdownTable";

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

export function useBreakdownQuery(dimension: string) {
  const api = useApiClient();
  const auth = useAuth();
  const caps = useCapabilities();
  const q = useDashboardQuery();
  const { toggleFilter } = useFilterActions();
  const setMeta = useSetTelemetryMeta();

  const [exporting, setExporting] = useState<"csv" | "parquet" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: [
      "report-breakdown",
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.compare,
      q.filters,
      q.filter_expr,
      dimension,
    ],
    queryFn: ({ signal }) =>
      api.query(
        {
          site_id: q.siteId,
          range: toQueryRange(q),
          metrics: [
            "visitors",
            "pageviews",
            "visits",
            "views_per_visit",
            "bounce_rate",
            "avg_visit_duration_ms",
          ],
          group_by: [dimension],
          compare_previous: q.compare,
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
    if (query.data?.meta) setMeta(query.data.meta);
  }, [query.data?.meta, setMeta]);

  const rows: BreakdownRowItem[] = useMemo(
    () =>
      (query.data?.rows ?? []).map((r) => ({
        value: r.key[dimension] || "(none)",
        visitors: r.visitors,
        pageviews: r.pageviews,
        visits: r.visits,
        bounce_rate: r.bounce_rate,
        avg_visit_duration_ms: r.avg_visit_duration_ms,
      })),
    [query.data?.rows, dimension],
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

  return {
    q,
    caps,
    auth,
    data: query.data,
    isPending: query.isPending,
    error: query.error,
    rows,
    activeFilterValue,
    toggleValue: (val: string) => toggleFilter(dimension, val),
    exporting,
    exportError,
    canParquetExport: caps.features.arrow_export && auth.scope === "admin",
    handleExportCsv,
    handleExportParquet,
  };
}
