import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useApiClient,
  useAuth,
  useDashboardQuery,
  useUpdateQuery,
  type DashboardSpec,
  type DashboardWidgetType,
  type PluginManifest,
  type SavedDashboardResponse,
} from "@rotameter/plugin-sdk";
import { Button, Input, InstrumentFrame, Select } from "@rotameter/ui";
import {
  addWidgetToSpec,
  createWidget,
  defaultDashboardSpec,
  moveWidgetInSpec,
  normalizeDashboardSpec,
  removeWidgetFromSpec,
} from "./builderModel";
import { WidgetCard } from "./WidgetCard";

const DIMENSION_OPTIONS = [
  { value: "path", label: "path" },
  { value: "country", label: "country" },
  { value: "channel", label: "channel" },
  { value: "device_type", label: "device_type" },
  { value: "browser", label: "browser" },
  { value: "ref_host", label: "ref_host" },
  { value: "event_name", label: "event_name" },
];

function BuilderPluginView() {
  const api = useApiClient();
  const auth = useAuth();
  const q = useDashboardQuery();
  const updateQuery = useUpdateQuery();
  const qc = useQueryClient();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("Executive Telemetry");
  const [descInput, setDescInput] = useState("Custom multi-widget site telemetry board");
  const [spec, setSpec] = useState<DashboardSpec>(() => defaultDashboardSpec(q.range, q.interval));
  const [breakdownDim, setBreakdownDim] = useState("path");
  const [filterDim, setFilterDim] = useState("country");
  const [filterVal, setFilterVal] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const dashboardsQuery = useQuery({
    queryKey: ["saved-dashboards", q.siteId],
    queryFn: ({ signal }) => api.listDashboards(q.siteId, signal),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const nextSpec: DashboardSpec = {
        ...spec,
        default_range: q.range,
        default_interval: q.interval,
      };
      if (activeId) {
        return api.updateDashboard(q.siteId, activeId, {
          name: nameInput.trim() || "Untitled Dashboard",
          description: descInput.trim(),
          spec_json: nextSpec,
        });
      }
      return api.createDashboard(q.siteId, {
        name: nameInput.trim() || "Untitled Dashboard",
        description: descInput.trim(),
        spec_json: nextSpec,
      });
    },
    onSuccess: (saved) => {
      setActiveId(saved.dashboard_id);
      setStatusMsg(`Saved dashboard "${saved.name}".`);
      void qc.invalidateQueries({ queryKey: ["saved-dashboards", q.siteId] });
    },
    onError: (err) => setStatusMsg(err instanceof Error ? err.message : "Failed to save dashboard"),
  });

  const deleteMutation = useMutation({
    mutationFn: (dashboardId: string) => api.deleteDashboard(q.siteId, dashboardId),
    onSuccess: (_data, deletedId) => {
      if (activeId === deletedId) setActiveId(null);
      setStatusMsg("Deleted saved dashboard.");
      void qc.invalidateQueries({ queryKey: ["saved-dashboards", q.siteId] });
    },
    onError: (err) =>
      setStatusMsg(err instanceof Error ? err.message : "Failed to delete dashboard"),
  });

  const handleLoadDashboard = (dash: SavedDashboardResponse) => {
    const normalized = normalizeDashboardSpec(dash.spec_json);
    setActiveId(dash.dashboard_id);
    setNameInput(dash.name);
    setDescInput(dash.description);
    setSpec(normalized);
    setStatusMsg(`Loaded "${dash.name}".`);
    if (normalized.default_range || normalized.default_interval) {
      updateQuery(
        {
          range: normalized.default_range ?? q.range,
          interval: normalized.default_interval ?? q.interval,
        },
        { mode: "push" },
      );
    }
  };

  const handleAddWidget = (vizType: DashboardWidgetType) => {
    setSpec((prev) =>
      addWidgetToSpec(prev, createWidget(vizType, prev.widgets.length + 1, breakdownDim)),
    );
  };

  const dashboards = dashboardsQuery.data?.dashboards ?? [];
  const isAdmin = auth.scope === "admin";

  return (
    <div className="flex flex-col gap-(--density-grid-gap)">
      <InstrumentFrame
        title="Dashboard Builder & URL Query Composer"
        subtitle={`${q.siteId} · ${q.range.toUpperCase()} · ${q.interval} · ${q.filters.length} filter(s)`}
        reticles
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
            <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
              URL Filter
            </span>
            <Select
              ariaLabel="Query builder dimension"
              value={filterDim}
              onValueChange={setFilterDim}
              options={DIMENSION_OPTIONS}
            />
            <Input
              aria-label="Query builder filter value"
              placeholder="Value (e.g. US or /pricing)"
              value={filterVal}
              className="w-44"
              onChange={(e) => setFilterVal(e.target.value)}
            />
            <Button
              variant="secondary"
              disabled={!filterVal.trim()}
              onClick={() => {
                const v = filterVal.trim();
                if (!v) return;
                updateQuery(
                  { filters: [...q.filters, { dimension: filterDim, op: "eq", value: v }] },
                  { mode: "push" },
                );
                setFilterVal("");
              }}
            >
              Add URL Filter
            </Button>
            {q.filters.length > 0 ? (
              <Button
                variant="ghost"
                onClick={() => updateQuery({ filters: [] }, { mode: "push" })}
              >
                Clear Filters ({q.filters.length})
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-surface) p-2.5">
            <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
              Saved Boards
            </span>
            {dashboardsQuery.isPending ? (
              <span className="text-(length:--text-xs) text-(--fg-muted)">Loading saved…</span>
            ) : dashboards.length === 0 ? (
              <span className="text-(length:--text-xs) text-(--fg-muted)">
                No saved dashboards yet.
              </span>
            ) : (
              dashboards.map((d) => (
                <div key={d.dashboard_id} className="inline-flex items-center gap-1">
                  <Button
                    variant={activeId === d.dashboard_id ? "primary" : "secondary"}
                    onClick={() => handleLoadDashboard(d)}
                  >
                    {d.name}
                  </Button>
                  {isAdmin ? (
                    <Button
                      variant="ghost"
                      aria-label={`Delete dashboard ${d.name}`}
                      disabled={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate(d.dashboard_id)}
                    >
                      ✕
                    </Button>
                  ) : null}
                </div>
              ))
            )}
          </div>

          {isAdmin ? (
            <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
              <Input
                aria-label="Dashboard name"
                placeholder="Dashboard name"
                value={nameInput}
                className="w-48"
                onChange={(e) => setNameInput(e.target.value)}
              />
              <Input
                aria-label="Dashboard description"
                placeholder="Description"
                value={descInput}
                className="w-64"
                onChange={(e) => setDescInput(e.target.value)}
              />
              <Button
                variant="primary"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                {activeId ? "Update Saved Board" : "Save Board"}
              </Button>
              {activeId ? (
                <Button variant="ghost" onClick={() => setActiveId(null)}>
                  New Draft
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
              Add Widget
            </span>
            <Button variant="secondary" onClick={() => handleAddWidget("timeseries")}>
              + Timeseries
            </Button>
            <Select
              ariaLabel="Breakdown widget dimension"
              value={breakdownDim}
              onValueChange={setBreakdownDim}
              options={DIMENSION_OPTIONS}
            />
            <Button variant="secondary" onClick={() => handleAddWidget("breakdown")}>
              + Breakdown
            </Button>
            <Button variant="secondary" onClick={() => handleAddWidget("geo_choropleth")}>
              + Geo Map
            </Button>
            <Button variant="secondary" onClick={() => handleAddWidget("funnel")}>
              + Funnel
            </Button>
            <Button variant="secondary" onClick={() => handleAddWidget("flows")}>
              + User Flows
            </Button>
          </div>

          {statusMsg ? (
            <p className="text-(length:--text-xs) text-(--accent-primary)" role="status">
              {statusMsg}
            </p>
          ) : null}
        </div>
      </InstrumentFrame>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-(--density-grid-gap)">
        {spec.widgets.map((widget, idx) => (
          <WidgetCard
            key={widget.id}
            widget={widget}
            index={idx}
            total={spec.widgets.length}
            onMove={(delta) => setSpec((prev) => moveWidgetInSpec(prev, widget.id, delta))}
            onRemove={() => setSpec((prev) => removeWidgetFromSpec(prev, widget.id))}
          />
        ))}
      </div>
    </div>
  );
}

const manifest: PluginManifest = {
  id: "builder",
  name: "Builder",
  version: "0.4.0",
  required_scopes: ["read:aggregates"],
  requires_query: true,
  nav_items: [
    { id: "dashboards", label: "Dashboards", path: "dashboards", group: "dashboards", order: 15 },
  ],
  routes: [
    { id: "dashboards", path: "dashboards", component: BuilderPluginView },
    { id: "dashboards/view", path: "dashboards/$dashboardId", component: BuilderPluginView },
    { id: "dashboards/edit", path: "dashboards/$dashboardId/edit", component: BuilderPluginView },
  ],
};

export default manifest;
