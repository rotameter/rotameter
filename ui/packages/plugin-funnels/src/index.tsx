import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChartHost,
  toQueryRange,
  useApiClient,
  useAuth,
  useDashboardQuery,
  type FunnelOrder,
  type FunnelScope,
  type FunnelStep,
  type PluginManifest,
  type SavedFunnelResponse,
} from "@rotameter/plugin-sdk";
import { Button, Input, InstrumentFrame, Select, SkeletonTable, Tabs } from "@rotameter/ui";
import { AttributionPanel } from "./AttributionPanel";
import { FunnelComparePanel } from "./FunnelComparePanel";
import { FUNNEL_TEMPLATES, normalizeSavedFunnelSpec } from "./funnelModel";
import { FunnelSvgChart } from "./FunnelSvgChart";

function FunnelsPluginView() {
  const api = useApiClient();
  const auth = useAuth();
  const q = useDashboardQuery();
  const qc = useQueryClient();
  const isAdmin = auth.scope === "admin";

  const [tab, setTab] = useState<"funnel" | "attribution">("funnel");
  const [viewMode, setViewMode] = useState<"single" | "compare" | "breakdown">("single");
  const [activeFunnelId, setActiveFunnelId] = useState<string | null>(null);
  const [funnelName, setFunnelName] = useState(FUNNEL_TEMPLATES[0]!.name);
  const [funnelDesc, setFunnelDesc] = useState(FUNNEL_TEMPLATES[0]!.description);
  const [steps, setSteps] = useState<FunnelStep[]>(() =>
    FUNNEL_TEMPLATES[0]!.spec.steps.map((s) => ({ ...s })),
  );
  const [order, setOrder] = useState<FunnelOrder>("ordered");
  const [scope, setScope] = useState<FunnelScope>("session");
  const [compareFunnelId, setCompareFunnelId] = useState("");
  const [segmentDimension, setSegmentDimension] = useState("channel");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const savedQuery = useQuery({
    queryKey: ["saved-funnels", q.siteId],
    queryFn: ({ signal }) => api.listSavedFunnels(q.siteId, signal),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  const savedFunnels = useMemo(() => savedQuery.data?.funnels ?? [], [savedQuery.data?.funnels]);

  const applySavedFunnel = (funnel: SavedFunnelResponse) => {
    const spec = normalizeSavedFunnelSpec(funnel.spec_json);
    setActiveFunnelId(funnel.funnel_id);
    setFunnelName(funnel.name);
    setFunnelDesc(funnel.description);
    setSteps(spec.steps);
    setOrder(spec.order);
    setScope(spec.scope);
    setStatusMsg(`Loaded "${funnel.name}".`);
  };

  useEffect(() => {
    if (savedFunnels.length > 0 && activeFunnelId === null) {
      applySavedFunnel(savedFunnels[0]!);
    }
    if (savedFunnels.length > 0 && !compareFunnelId) {
      setCompareFunnelId(savedFunnels[1]?.funnel_id ?? savedFunnels[0]!.funnel_id);
    }
  }, [savedFunnels, activeFunnelId, compareFunnelId]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const spec_json = { version: 1 as const, order, scope, steps };
      if (activeFunnelId) {
        return api.updateSavedFunnel(q.siteId, activeFunnelId, {
          name: funnelName.trim() || "Untitled Funnel",
          description: funnelDesc.trim(),
          spec_json,
        });
      }
      return api.createSavedFunnel(q.siteId, {
        name: funnelName.trim() || "Untitled Funnel",
        description: funnelDesc.trim(),
        spec_json,
      });
    },
    onSuccess: (saved) => {
      setActiveFunnelId(saved.funnel_id);
      setStatusMsg(`Saved "${saved.name}".`);
      void qc.invalidateQueries({ queryKey: ["saved-funnels", q.siteId] });
    },
    onError: (err) => setStatusMsg(err instanceof Error ? err.message : "Failed to save funnel"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteSavedFunnel(q.siteId, id),
    onSuccess: (_res, deletedId) => {
      if (activeFunnelId === deletedId) setActiveFunnelId(null);
      setStatusMsg("Deleted saved funnel.");
      void qc.invalidateQueries({ queryKey: ["saved-funnels", q.siteId] });
    },
    onError: (err) => setStatusMsg(err instanceof Error ? err.message : "Failed to delete funnel"),
  });

  const validSteps = useMemo(
    () =>
      steps.filter(
        (s) =>
          Boolean(s.event_name?.trim()) ||
          Boolean(s.path_eq?.trim()) ||
          Boolean(s.path_prefix?.trim()) ||
          Boolean(s.path_regex?.trim()),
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
          <Select
            ariaLabel="Saved funnel library"
            value={activeFunnelId ?? "__draft__"}
            onValueChange={(val) => {
              if (val === "__draft__") {
                setActiveFunnelId(null);
                return;
              }
              const found = savedFunnels.find((f) => f.funnel_id === val);
              if (found) applySavedFunnel(found);
            }}
            options={[
              { value: "__draft__", label: "Unsaved Draft" },
              ...savedFunnels.map((f) => ({ value: f.funnel_id, label: f.name })),
            ]}
          />
          <Select
            ariaLabel="Starter funnel template"
            value=""
            onValueChange={(tplId) => {
              const tpl = FUNNEL_TEMPLATES.find((t) => t.id === tplId);
              if (!tpl) return;
              setActiveFunnelId(null);
              setFunnelName(tpl.name);
              setFunnelDesc(tpl.description);
              setOrder(tpl.spec.order ?? "ordered");
              setScope(tpl.spec.scope ?? "session");
              setSteps(tpl.spec.steps.map((s) => ({ ...s })));
              setStatusMsg(`Loaded template "${tpl.name}".`);
            }}
            options={[
              { value: "", label: "Templates…" },
              ...FUNNEL_TEMPLATES.map((t) => ({ value: t.id, label: t.name })),
            ]}
          />
          {isAdmin ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setActiveFunnelId(null);
                  setFunnelName(`${funnelName} (Copy)`.slice(0, 120));
                  setStatusMsg("Created duplicate draft.");
                }}
              >
                Duplicate
              </Button>
              {activeFunnelId ? (
                <Button
                  variant="ghost"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(activeFunnelId)}
                >
                  Delete
                </Button>
              ) : null}
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-1" role="group" aria-label="Funnel analysis mode">
          <Button
            variant={viewMode === "single" ? "primary" : "secondary"}
            onClick={() => setViewMode("single")}
          >
            Single
          </Button>
          <Button
            variant={viewMode === "compare" ? "primary" : "secondary"}
            onClick={() => setViewMode("compare")}
          >
            Compare 2
          </Button>
          <Button
            variant={viewMode === "breakdown" ? "primary" : "secondary"}
            onClick={() => setViewMode("breakdown")}
          >
            By Dimension
          </Button>
        </div>
      </div>

      {isAdmin ? (
        <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-surface) p-2">
          <Input
            aria-label="Funnel name"
            className="w-52"
            placeholder="Funnel name"
            value={funnelName}
            onChange={(e) => setFunnelName(e.target.value)}
          />
          <Input
            aria-label="Funnel description"
            className="w-64"
            placeholder="Description"
            value={funnelDesc}
            onChange={(e) => setFunnelDesc(e.target.value)}
          />
          <Button
            variant="primary"
            disabled={saveMutation.isPending || validSteps.length < 2}
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending
              ? "Saving…"
              : activeFunnelId
                ? "Save Changes"
                : "Save New Funnel"}
          </Button>
          {statusMsg ? (
            <span role="status" className="text-(length:--text-xs) text-(--accent-primary)">
              {statusMsg}
            </span>
          ) : null}
        </div>
      ) : null}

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
              className="w-32"
              placeholder="event"
              value={step.event_name ?? ""}
              onChange={(e) => updateStep(idx, { event_name: e.target.value || undefined })}
            />
            <Input
              aria-label={`Step ${idx + 1} path exact`}
              className="w-36"
              placeholder="path_eq"
              value={step.path_eq ?? ""}
              onChange={(e) => updateStep(idx, { path_eq: e.target.value || undefined })}
            />
            <Input
              aria-label={`Step ${idx + 1} path prefix`}
              className="w-36"
              placeholder="path_prefix"
              value={step.path_prefix ?? ""}
              onChange={(e) => updateStep(idx, { path_prefix: e.target.value || undefined })}
            />
            <Input
              aria-label={`Step ${idx + 1} path regex`}
              className="w-32"
              placeholder="path_regex"
              value={step.path_regex ?? ""}
              onChange={(e) => updateStep(idx, { path_regex: e.target.value || undefined })}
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
        <SkeletonTable rows={4} />
      ) : error ? (
        <p className="text-(--signal-crit)">{error.message}</p>
      ) : viewMode === "single" ? (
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
      ) : (
        <FunnelComparePanel
          mode={viewMode}
          primaryName={funnelName}
          primarySteps={validSteps}
          primaryOrder={order}
          primaryScope={scope}
          primaryData={data}
          savedFunnels={savedFunnels}
          compareFunnelId={compareFunnelId}
          onCompareFunnelChange={setCompareFunnelId}
          segmentDimension={segmentDimension}
          onSegmentDimensionChange={setSegmentDimension}
        />
      )}
    </div>
  );

  return (
    <InstrumentFrame
      title="Conversions · Funnels & Attribution"
      subtitle={`${q.siteId} · ${savedFunnels.length} saved funnel(s)`}
      reticles
    >
      <Tabs
        value={tab}
        onValueChange={(next) => setTab(next as "funnel" | "attribution")}
        items={[
          {
            value: "funnel",
            label: "Conversion Funnels",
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
