import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChartHost,
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  type FlowDirection,
  type PluginManifest,
} from "@rotameter/plugin-sdk";
import {
  Button,
  EmptyState,
  Input,
  InstrumentFrame,
  Select,
  SkeletonTable,
  Tabs,
} from "@rotameter/ui";
import { LiveStreamPanel } from "./LiveStreamPanel";
import { SankeyFlowChart } from "./SankeyFlowChart";

const STEP_OPTIONS = [
  { value: "2", label: "2 Steps" },
  { value: "3", label: "3 Steps" },
  { value: "4", label: "4 Steps" },
  { value: "5", label: "5 Steps" },
  { value: "6", label: "6 Steps" },
];

function StreamsPluginView() {
  const api = useApiClient();
  const q = useDashboardQuery();
  const [tab, setTab] = useState<"stream" | "flows">("stream");
  const [direction, setDirection] = useState<FlowDirection>("forward");
  const [anchorPath, setAnchorPath] = useState("");
  const [maxSteps, setMaxSteps] = useState("4");

  const { data, isPending, error } = useQuery({
    queryKey: [
      "flows",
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
    enabled: Boolean(q.siteId && tab === "flows"),
  });

  const flowsContent = (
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
          className="w-44"
          placeholder="Optional anchor (e.g. /pricing)"
          value={anchorPath}
          onChange={(e) => setAnchorPath(e.target.value)}
        />
        <Select
          ariaLabel="Flow depth steps"
          value={maxSteps}
          onValueChange={setMaxSteps}
          options={STEP_OPTIONS}
        />
      </div>

      {isPending ? (
        <SkeletonTable rows={5} />
      ) : error ? (
        <p className="text-(--signal-crit)">{error.message}</p>
      ) : data.links.length === 0 ? (
        <EmptyState
          icon="rm-segments"
          title="No user transitions in this range"
          description="Sankey page-transition flows appear once visitors navigate across pages."
        />
      ) : (
        <ChartHost
          vizType="flows"
          title="Page-Transition Sankey Flows"
          fallback={{
            caption: `Top user transitions for ${q.siteId}`,
            columns: [
              { key: "source", label: "Source" },
              { key: "target", label: "Target" },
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
          <SankeyFlowChart nodes={data.nodes} links={data.links} />
        </ChartHost>
      )}
    </div>
  );

  return (
    <InstrumentFrame
      title="Streams & User Flows"
      subtitle={`${q.siteId} · real-time SSE & transition DAGs`}
      reticles
    >
      <Tabs
        value={tab}
        onValueChange={(next) => setTab(next as "stream" | "flows")}
        items={[
          {
            value: "stream",
            label: "Live Event Stream (SSE)",
            content: tab === "stream" ? <LiveStreamPanel /> : null,
          },
          {
            value: "flows",
            label: "User Flows (Sankey)",
            content: tab === "flows" ? flowsContent : null,
          },
        ]}
      />
    </InstrumentFrame>
  );
}

const manifest: PluginManifest = {
  id: "streams",
  name: "Streams",
  version: "0.4.0",
  required_scopes: ["read:aggregates"],
  requires_query: true,
  nav_items: [
    { id: "live/stream", label: "Event Stream", path: "live/stream", group: "live", order: 35 },
  ],
  routes: [{ id: "live/stream", path: "live/stream", component: StreamsPluginView }],
};

export default manifest;
