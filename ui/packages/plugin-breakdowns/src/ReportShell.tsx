import type { ReactNode } from "react";
import { SummaryKpiStrip, useNavigatePlugin, type QueryResponse } from "@rotameter/plugin-sdk";
import {
  BrandIcon,
  Button,
  EmptyState,
  InstrumentFrame,
  Select,
  SkeletonCard,
  SkeletonTable,
  Tabs,
  type SelectOption,
} from "@rotameter/ui";

export interface ReportTabItem {
  value: string;
  label: string;
  content?: ReactNode;
}

export interface ReportShellProps {
  title: string;
  subtitle: string;
  tabs: ReportTabItem[];
  activeTab: string;
  onTabChange: (tab: string) => void;
  dimension: string;
  dimensionOptions: ReadonlyArray<SelectOption<string>>;
  onDimensionChange: (dim: string) => void;
  data?: QueryResponse;
  compare: boolean;
  isPending: boolean;
  error: Error | null;
  exporting: "csv" | "parquet" | null;
  exportError: string | null;
  canParquetExport: boolean;
  onExportCsv: () => void;
  onExportParquet: () => void;
  hasRows: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: ReactNode;
}

export function ReportShell({
  title,
  subtitle,
  tabs,
  activeTab,
  onTabChange,
  dimension,
  dimensionOptions,
  onDimensionChange,
  data,
  compare,
  isPending,
  error,
  exporting,
  exportError,
  canParquetExport,
  onExportCsv,
  onExportParquet,
  hasRows,
  emptyTitle = "No telemetry matching current filters",
  emptyDescription = "Try widening your date range, clearing filters, or verifying your site's collect.js snippet.",
  children,
}: ReportShellProps) {
  const navigate = useNavigatePlugin();

  return (
    <InstrumentFrame
      title={title}
      subtitle={subtitle}
      reticles
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {dimensionOptions.length > 1 ? (
            <Select
              ariaLabel="Report dimension"
              value={dimension}
              onValueChange={onDimensionChange}
              options={dimensionOptions}
            />
          ) : null}
          <Button variant="secondary" disabled={exporting !== null} onClick={onExportCsv}>
            <BrandIcon name="rm-export" />
            <span>{exporting === "csv" ? "Exporting…" : "Export CSV"}</span>
          </Button>
          <Button
            variant="secondary"
            disabled={!canParquetExport || exporting !== null}
            title={
              canParquetExport
                ? "Export portable Arrow/Parquet .tar.zst archive"
                : "Requires admin scope and `--features arrow`"
            }
            onClick={onExportParquet}
          >
            <BrandIcon name="rm-export" />
            <span>{exporting === "parquet" ? "Packing…" : "Export Parquet"}</span>
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {exportError ? (
          <p role="alert" className="text-(--signal-crit) text-(length:--text-sm)">
            {exportError}
          </p>
        ) : null}

        {isPending ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : data ? (
          <SummaryKpiStrip
            summary={data.summary}
            previous={data.previous_summary}
            compare={compare}
          />
        ) : null}

        <Tabs
          value={activeTab}
          onValueChange={onTabChange}
          items={tabs.map((tab) => ({
            ...tab,
            content:
              tab.value !== activeTab ? null : tab.content ? (
                tab.content
              ) : isPending ? (
                <SkeletonTable rows={6} />
              ) : error ? (
                <p role="alert" className="text-(--signal-crit)">
                  {error.message}
                </p>
              ) : !hasRows ? (
                <EmptyState
                  icon="rm-range"
                  title={emptyTitle}
                  description={emptyDescription}
                  action={
                    <Button variant="secondary" onClick={() => navigate("/admin")}>
                      View Collector Snippet
                    </Button>
                  }
                />
              ) : (
                <div className="flex flex-col gap-3">
                  {data?.meta.truncated_by_cardinality_cap ? (
                    <div className="border border-(--signal-warn) bg-(--bg-elevated) px-2.5 py-1.5 text-(length:--text-xs) text-(--signal-warn)">
                      Breakdown truncated at server cardinality cap ({data.meta.total_rows} rows
                      shown).
                    </div>
                  ) : null}
                  {children}
                </div>
              ),
          }))}
        />
      </div>
    </InstrumentFrame>
  );
}
