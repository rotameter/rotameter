import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChartHost,
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  useFilterActions,
  type FlowDirection,
} from "@rotameter/plugin-sdk";
import { Button, EmptyState, Input, Select, SkeletonTable } from "@rotameter/ui";
import { BreakdownTable } from "./BreakdownTable";
import { ReportShell } from "./ReportShell";
import { useBreakdownQuery } from "./useBreakdownQuery";

type EngagementTab = "pages" | "events" | "flows";

const PAGE_DIMS = [
  { value: "path", label: "Page Path" },
  { value: "entry_page", label: "Entry Page" },
  { value: "exit_page", label: "Exit Page" },
];

const EVENT_DIMS = [{ value: "event_name", label: "Event Name" }];

function FlowsSubReport() {
  const api = useApiClient();
  const q = useDashboardQuery();
  const { toggleFilter } = useFilterActions();
  const [direction, setDirection] = useState<FlowDirection>("forward");
  const [anchorPath, setAnchorPath] = useState("");
  const [maxSteps, setMaxSteps] = useState("4");

  const { data, isPending, error } = useQuery({
    queryKey: [
      "report-flows",
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
      direction,
      anchorPath,
      maxSteps,
    ],
    queryFn: ({ signal }) =>
      api.queryFlows(
        q.siteId,
        {
          range: toQueryRange(q),
          direction,
          anchor_path: anchorPath.trim() || undefined,
          max_steps: Number.parseInt(maxSteps, 10) || 4,
          top_nodes_per_step: 8,
          filters: q.filters,
          filter_expr: q.filter_expr,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  const maxSessions = data?.links.reduce((m, l) => Math.max(m, l.sessions), 0) ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
        <div className="flex items-center gap-1" role="group" aria-label="Flow traversal direction">
          <Button
            variant={direction === "forward" ? "primary" : "secondary"}
            onClick={() => setDirection("forward")}
          >
            Forward (Entry →)
          </Button>
          <Button
            variant={direction === "backward" ? "primary" : "secondary"}
            onClick={() => setDirection("backward")}
          >
            Backward (← Exit)
          </Button>
        </div>
        <Input
          aria-label="Anchor path"
          className="w-48"
          placeholder="Optional anchor (e.g. /pricing)"
          value={anchorPath}
          onChange={(e) => setAnchorPath(e.target.value)}
        />
        <Select
          ariaLabel="Flow depth steps"
          value={maxSteps}
          onValueChange={setMaxSteps}
          options={[
            { value: "2", label: "2 Steps" },
            { value: "3", label: "3 Steps" },
            { value: "4", label: "4 Steps" },
            { value: "5", label: "5 Steps" },
            { value: "6", label: "6 Steps" },
          ]}
        />
      </div>

      {isPending ? (
        <SkeletonTable rows={5} />
      ) : error ? (
        <p role="alert" className="text-(--signal-crit)">
          {error.message}
        </p>
      ) : data.links.length === 0 ? (
        <EmptyState
          icon="rm-segments"
          title="No page transitions in this range"
          description="Multi-page user journeys appear here once visitors navigate across pages."
        />
      ) : (
        <ChartHost
          vizType="flows"
          title="Top Page-Transition Paths"
          fallback={{
            caption: `Top user transitions for ${q.siteId}`,
            columns: [
              { key: "source", label: "From" },
              { key: "target", label: "To" },
              { key: "sessions", label: "Sessions", align: "right" },
              { key: "share", label: "Share", align: "right" },
            ],
            rows: data.links.map((l) => ({
              source: l.source,
              target: l.target,
              sessions: l.sessions,
              share: `${(l.pct_of_source * 100).toFixed(1)}%`,
            })),
          }}
        >
          <div className="border border-(--border-hairline) bg-(--bg-surface) divide-y divide-(--border-hairline)">
            {data.links.slice(0, 18).map((link, idx) => {
              const pct = maxSessions > 0 ? Math.round((link.sessions / maxSessions) * 100) : 0;
              return (
                <div
                  key={`${link.source}-${link.target}-${idx}`}
                  className="relative px-3 py-2 flex items-center justify-between gap-3 text-(length:--text-xs)"
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0.5 left-0 bg-(--series-1)/10 pointer-events-none"
                    style={{ width: `${pct}%` }}
                  />
                  <div className="relative flex items-center gap-2 min-w-0">
                    <span className="rm-tabular text-(--fg-muted)">S{link.step}</span>
                    <button
                      type="button"
                      onClick={() => toggleFilter("path", link.source)}
                      className="truncate text-(--fg-primary) hover:text-(--accent-primary) cursor-pointer"
                    >
                      {link.source}
                    </button>
                    <span className="text-(--fg-muted)">→</span>
                    <button
                      type="button"
                      onClick={() => toggleFilter("path", link.target)}
                      className="truncate font-medium text-(--fg-primary) hover:text-(--accent-primary) cursor-pointer"
                    >
                      {link.target}
                    </button>
                  </div>
                  <span className="relative rm-tabular shrink-0 text-(--fg-secondary)">
                    {link.sessions.toLocaleString("en-US")} ({(link.pct_of_source * 100).toFixed(1)}
                    %)
                  </span>
                </div>
              );
            })}
          </div>
        </ChartHost>
      )}
    </div>
  );
}

export function EngagementReportView() {
  const [tab, setTab] = useState<EngagementTab>("pages");
  const [dimension, setDimension] = useState("path");
  const bd = useBreakdownQuery(dimension);

  const dimOptions = tab === "events" ? EVENT_DIMS : tab === "pages" ? PAGE_DIMS : [];
  const dimLabel = dimOptions.find((d) => d.value === dimension)?.label ?? dimension;

  return (
    <ReportShell
      title="Engagement"
      subtitle={`${bd.q.siteId} · ${tab === "flows" ? "User Flows" : `${dimLabel} (${bd.rows.length} rows)`}`}
      tabs={[
        { value: "pages", label: "Pages & Entry/Exit" },
        { value: "events", label: "Events" },
        { value: "flows", label: "User Flows", content: <FlowsSubReport /> },
      ]}
      activeTab={tab}
      onTabChange={(next) => {
        const nextTab = next as EngagementTab;
        setTab(nextTab);
        if (nextTab === "pages") setDimension("path");
        if (nextTab === "events") setDimension("event_name");
      }}
      dimension={dimension}
      dimensionOptions={dimOptions}
      onDimensionChange={setDimension}
      data={bd.data}
      compare={bd.q.compare}
      isPending={bd.isPending}
      error={bd.error}
      exporting={bd.exporting}
      exportError={bd.exportError}
      canParquetExport={bd.canParquetExport}
      onExportCsv={() => void bd.handleExportCsv()}
      onExportParquet={() => void bd.handleExportParquet()}
      hasRows={bd.rows.length > 0}
    >
      <BreakdownTable
        dimensionLabel={dimLabel}
        rows={bd.rows}
        activeFilterValue={bd.activeFilterValue}
        onSelectValue={bd.toggleValue}
      />
    </ReportShell>
  );
}
