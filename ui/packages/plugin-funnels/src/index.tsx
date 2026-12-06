import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChartHost,
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  type FunnelOrder,
  type FunnelScope,
  type FunnelStep,
  type PluginManifest,
} from "@rotameter/plugin-sdk";
import { Button, Input, InstrumentFrame, Tabs } from "@rotameter/ui";
import { AttributionPanel } from "./AttributionPanel";
import { FunnelSvgChart } from "./FunnelSvgChart";

const DEFAULT_STEPS: FunnelStep[] = [
  { label: "Landing", event_name: "pageview", path_eq: "/" },
  { label: "Pricing", event_name: "pageview", path_eq: "/pricing" },
  { label: "Purchase", event_name: "purchase" },
];

function FunnelsPluginView() {
  const api = useApiClient();
  const q = useDashboardQuery();
  const [tab, setTab] = useState<"funnel" | "attribution">("funnel");
  const [steps, setSteps] = useState<FunnelStep[]>(DEFAULT_STEPS);
  const [order, setOrder] = useState<FunnelOrder>("ordered");
  const [scope, setScope] = useState<FunnelScope>("session");

  const validSteps = useMemo(
    () =>
      steps.filter(
        (s) =>
          Boolean(s.event_name?.trim()) ||
          Boolean(s.path_eq?.trim()) ||
          Boolean(s.path_prefix?.trim()),
      ),
    [steps],
  );

  const { data, isPending, error } = useQuery({
    queryKey: [
      "funnel",
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
      validSteps,
      order,
      scope,
    ],
    queryFn: ({ signal }) =>
      api.queryFunnel(
        q.siteId,
        {
          range: toQueryRange(q),
          steps: validSteps,
          order,
          scope,
          filters: q.filters,
          filter_expr: q.filter_expr,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && tab === "funnel" && validSteps.length >= 2),
  });

  const updateStep = (idx: number, patch: Partial<FunnelStep>) => {
    setSteps((curr) => curr.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const funnelContent = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Step ordering">
            <Button
              variant={order === "ordered" ? "primary" : "secondary"}
              onClick={() => setOrder("ordered")}
            >
              Ordered
            </Button>
            <Button
              variant={order === "unordered" ? "primary" : "secondary"}
              onClick={() => setOrder("unordered")}
            >
              Unordered
            </Button>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Entity scope">
            <Button
              variant={scope === "session" ? "primary" : "secondary"}
              onClick={() => setScope("session")}
            >
              Session
            </Button>
            <Button
              variant={scope === "visitor" ? "primary" : "secondary"}
              onClick={() => setScope("visitor")}
            >
              Visitor
            </Button>
          </div>
        </div>
        <Button
          variant="secondary"
          disabled={steps.length >= 12}
          onClick={() =>
            setSteps((curr) => [
              ...curr,
              { label: `Step ${curr.length + 1}`, event_name: "pageview", path_prefix: "/" },
            ])
          }
        >
          + Add Step
        </Button>
      </div>

      <div className="flex flex-col gap-1.5 border border-(--border-hairline) bg-(--bg-surface) p-2.5">
        {steps.map((step, idx) => (
          <div key={idx} className="flex flex-wrap items-center gap-2">
            <span className="rm-tabular w-6 text-(length:--text-xs) text-(--fg-muted)">
              {idx + 1}.
            </span>
            <Input
              aria-label={`Step ${idx + 1} label`}
              className="w-32"
              placeholder="Label"
              value={step.label ?? ""}
              onChange={(e) => updateStep(idx, { label: e.target.value })}
            />
            <Input
              aria-label={`Step ${idx + 1} event`}
              className="w-36"
              placeholder="event (e.g. pageview)"
              value={step.event_name ?? ""}
              onChange={(e) => updateStep(idx, { event_name: e.target.value || undefined })}
            />
            <Input
              aria-label={`Step ${idx + 1} path`}
              className="w-40"
              placeholder="path_eq (e.g. /pricing)"
              value={step.path_eq ?? ""}
              onChange={(e) => updateStep(idx, { path_eq: e.target.value || undefined })}
            />
            <Button
              variant="secondary"
              disabled={steps.length <= 2}
              onClick={() => setSteps((curr) => curr.filter((_, i) => i !== idx))}
            >
              Remove
            </Button>
          </div>
        ))}
      </div>

      {validSteps.length < 2 ? (
        <p className="text-(length:--text-sm) text-(--signal-warn)">
          Configure at least two valid steps to evaluate the funnel.
        </p>
      ) : isPending ? (
        <p className="text-(--fg-muted)">Evaluating funnel conversion steps…</p>
      ) : error ? (
        <p className="text-(--signal-crit)">{error.message}</p>
      ) : (
        <ChartHost
          vizType="funnel"
          title="Conversion Funnel Visualization"
          fallback={{
            caption: `Funnel conversion steps for ${q.siteId}`,
            columns: [
              { key: "label", label: "Step" },
              { key: "entered", label: "Entrants", align: "right" },
              { key: "conversion_rate", label: "Conv Rate", align: "right" },
              { key: "drop_off", label: "Drop-off", align: "right" },
            ],
            rows: data.steps.map((s) => ({
              label: s.label,
              entered: s.entered,
              conversion_rate: `${(s.conversion_rate * 100).toFixed(1)}%`,
              drop_off: s.drop_off,
            })),
          }}
        >
          <FunnelSvgChart steps={data.steps} overallConversionRate={data.overall_conversion_rate} />
        </ChartHost>
      )}
    </div>
  );

  return (
    <InstrumentFrame
      title="Funnels & Attribution"
      subtitle={`${q.siteId} · ${q.range.toUpperCase()} · product conversion analysis`}
      reticles
    >
      <Tabs
        value={tab}
        onValueChange={(next) => setTab(next as "funnel" | "attribution")}
        items={[
          {
            value: "funnel",
            label: "Conversion Funnel",
            content: tab === "funnel" ? funnelContent : null,
          },
          {
            value: "attribution",
            label: "Goal & Revenue Attribution",
            content: tab === "attribution" ? <AttributionPanel /> : null,
          },
        ]}
      />
    </InstrumentFrame>
  );
}

const manifest: PluginManifest = {
  id: "funnels",
  name: "Funnels",
  version: "0.4.0",
  required_scopes: ["read:aggregates"],
  requires_query: true,
  nav_items: [
    {
      id: "reports/conversions",
      label: "Conversions",
      path: "reports/conversions",
      group: "reports",
      order: 25,
    },
  ],
  routes: [
    { id: "reports/conversions", path: "reports/conversions", component: FunnelsPluginView },
  ],
};

export default manifest;
