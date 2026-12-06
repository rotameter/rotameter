import { useQueries, useQuery } from "@tanstack/react-query";
import {
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  type FunnelOrder,
  type FunnelResponse,
  type FunnelScope,
  type FunnelStep,
  type SavedFunnelResponse,
} from "@rotameter/plugin-sdk";
import { EmptyState, Select, SkeletonTable } from "@rotameter/ui";
import {
  formatRateDeltaPct,
  FUNNEL_SEGMENT_DIMENSIONS,
  normalizeSavedFunnelSpec,
} from "./funnelModel";
import { FunnelSvgChart } from "./FunnelSvgChart";

export interface FunnelComparePanelProps {
  mode: "compare" | "breakdown";
  primaryName: string;
  primarySteps: FunnelStep[];
  primaryOrder: FunnelOrder;
  primaryScope: FunnelScope;
  primaryData?: FunnelResponse;
  savedFunnels: ReadonlyArray<SavedFunnelResponse>;
  compareFunnelId: string;
  onCompareFunnelChange: (id: string) => void;
  segmentDimension: string;
  onSegmentDimensionChange: (dim: string) => void;
}

export function FunnelComparePanel({
  mode,
  primaryName,
  primarySteps,
  primaryOrder,
  primaryScope,
  primaryData,
  savedFunnels,
  compareFunnelId,
  onCompareFunnelChange,
  segmentDimension,
  onSegmentDimensionChange,
}: FunnelComparePanelProps) {
  const api = useApiClient();
  const q = useDashboardQuery();

  const compareFunnel = savedFunnels.find((f) => f.funnel_id === compareFunnelId);
  const compareSpec = compareFunnel ? normalizeSavedFunnelSpec(compareFunnel.spec_json) : null;

  const compareQuery = useQuery({
    queryKey: [
      "funnel-compare",
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
      compareFunnelId,
    ],
    queryFn: ({ signal }) =>
      api.queryFunnel(
        q.siteId,
        {
          range: toQueryRange(q),
          steps: compareSpec!.steps,
          order: compareSpec!.order,
          scope: compareSpec!.scope,
          filters: q.filters,
          filter_expr: q.filter_expr,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(
      q.siteId && mode === "compare" && compareSpec && compareSpec.steps.length >= 2,
    ),
  });

  const segmentValuesQuery = useQuery({
    queryKey: [
      "funnel-segment-values",
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
      segmentDimension,
    ],
    queryFn: ({ signal }) =>
      api.query(
        {
          site_id: q.siteId,
          range: toQueryRange(q),
          metrics: ["visitors"],
          group_by: [segmentDimension],
          filters: q.filters,
          filter_expr: q.filter_expr,
          limit: 4,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && mode === "breakdown" && primarySteps.length >= 2),
  });

  const segmentValues = (segmentValuesQuery.data?.rows ?? [])
    .map((r) => r.key[segmentDimension])
    .filter((v): v is string => Boolean(v));

  const segmentFunnels = useQueries({
    queries: segmentValues.map((val) => ({
      queryKey: [
        "funnel-segment",
        q.siteId,
        q.range,
        q.from,
        q.to,
        q.filters,
        q.filter_expr,
        primarySteps,
        primaryOrder,
        primaryScope,
        segmentDimension,
        val,
      ],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.queryFunnel(
          q.siteId,
          {
            range: toQueryRange(q),
            steps: primarySteps,
            order: primaryOrder,
            scope: primaryScope,
            filters: [...q.filters, { dimension: segmentDimension, op: "eq", value: val }],
            filter_expr: q.filter_expr,
          },
          signal,
        ),
      staleTime: 30_000,
      enabled: Boolean(q.siteId && mode === "breakdown" && primarySteps.length >= 2),
    })),
  });

  if (mode === "compare") {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
          <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
            Compare Against
          </span>
          <Select
            ariaLabel="Comparison saved funnel"
            value={compareFunnelId}
            onValueChange={onCompareFunnelChange}
            options={
              savedFunnels.length > 0
                ? savedFunnels.map((f) => ({ value: f.funnel_id, label: f.name }))
                : [{ value: "", label: "No saved funnels yet" }]
            }
          />
          {primaryData && compareQuery.data ? (
            <span className="rm-tabular border border-(--border-hairline) bg-(--bg-surface) px-2 py-1 text-(length:--text-xs) text-(--fg-primary)">
              Delta:{" "}
              {formatRateDeltaPct(
                primaryData.overall_conversion_rate,
                compareQuery.data.overall_conversion_rate,
              )}
            </span>
          ) : null}
        </div>

        {!compareFunnel ? (
          <EmptyState
            icon="rm-threshold"
            title="Select a second saved funnel"
            description="Save two or more funnels to compare conversion steps and drop-offs side by side."
          />
        ) : compareQuery.isPending ? (
          <SkeletonTable rows={4} />
        ) : compareQuery.error ? (
          <p className="text-(--signal-crit)">{compareQuery.error.message}</p>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            <div className="border border-(--border-hairline) bg-(--bg-surface) p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between text-(length:--text-xs)">
                <span className="font-semibold text-(--fg-primary)">A · {primaryName}</span>
                <span className="rm-tabular text-(--fg-secondary)">
                  {primaryData ? `${(primaryData.overall_conversion_rate * 100).toFixed(1)}%` : "—"}
                </span>
              </div>
              {primaryData ? (
                <FunnelSvgChart
                  steps={primaryData.steps}
                  overallConversionRate={primaryData.overall_conversion_rate}
                />
              ) : null}
            </div>
            <div className="border border-(--border-hairline) bg-(--bg-surface) p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between text-(length:--text-xs)">
                <span className="font-semibold text-(--fg-primary)">B · {compareFunnel.name}</span>
                <span className="rm-tabular text-(--fg-secondary)">
                  {(compareQuery.data.overall_conversion_rate * 100).toFixed(1)}%
                </span>
              </div>
              <FunnelSvgChart
                steps={compareQuery.data.steps}
                overallConversionRate={compareQuery.data.overall_conversion_rate}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  const baseRate = primaryData?.overall_conversion_rate ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
        <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
          Segment Funnel By
        </span>
        <Select
          ariaLabel="Funnel segment dimension"
          value={segmentDimension}
          onValueChange={onSegmentDimensionChange}
          options={FUNNEL_SEGMENT_DIMENSIONS}
        />
        <span className="rm-tabular text-(length:--text-xs) text-(--fg-muted)">
          Baseline: {(baseRate * 100).toFixed(1)}%
        </span>
      </div>

      {segmentValuesQuery.isPending ? (
        <SkeletonTable rows={4} />
      ) : segmentValues.length === 0 ? (
        <EmptyState
          icon="rm-segments"
          title="No segment data in this window"
          description="Try selecting another dimension or widening your date range."
        />
      ) : (
        <div className="border border-(--border-hairline) bg-(--bg-surface) overflow-x-auto">
          <table className="w-full text-left border-collapse text-(length:--text-sm)">
            <thead>
              <tr className="border-b border-(--border-hairline) bg-(--bg-elevated) text-(length:--text-xs) uppercase text-(--fg-secondary)">
                <th className="p-(--density-cell-pad)">{segmentDimension}</th>
                <th className="p-(--density-cell-pad) text-right">Entrants</th>
                <th className="p-(--density-cell-pad) text-right">Converted</th>
                <th className="p-(--density-cell-pad) text-right">Conv Rate</th>
                <th className="p-(--density-cell-pad) text-right">vs Overall</th>
              </tr>
            </thead>
            <tbody>
              {segmentValues.map((val, idx) => {
                const res = segmentFunnels[idx];
                const fData = res?.data;
                const firstEntered = fData?.steps[0]?.entered ?? 0;
                const lastEntered = fData?.steps[fData.steps.length - 1]?.entered ?? 0;
                const rate = fData?.overall_conversion_rate ?? 0;
                return (
                  <tr key={val} className="border-b border-(--border-hairline)">
                    <td className="p-(--density-cell-pad) font-medium text-(--fg-primary)">
                      {val}
                    </td>
                    <td className="p-(--density-cell-pad) text-right rm-tabular">
                      {res?.isPending ? "…" : firstEntered.toLocaleString("en-US")}
                    </td>
                    <td className="p-(--density-cell-pad) text-right rm-tabular">
                      {res?.isPending ? "…" : lastEntered.toLocaleString("en-US")}
                    </td>
                    <td className="p-(--density-cell-pad) text-right rm-tabular font-semibold">
                      {res?.isPending ? "…" : `${(rate * 100).toFixed(1)}%`}
                    </td>
                    <td className="p-(--density-cell-pad) text-right rm-tabular text-(--fg-secondary)">
                      {res?.isPending ? "…" : formatRateDeltaPct(rate, baseRate)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
