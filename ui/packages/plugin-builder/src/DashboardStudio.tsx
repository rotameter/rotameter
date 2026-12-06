import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useApiClient,
  useAuth,
  useDashboardQuery,
  useNavigatePlugin,
  type DashboardSpec,
  type DashboardWidgetType,
} from "@rotameter/plugin-sdk";
import { Button, Input, InstrumentFrame } from "@rotameter/ui";
import {
  addWidgetToSpec,
  createWidget,
  defaultDashboardSpec,
  moveWidgetInSpec,
  normalizeDashboardSpec,
  removeWidgetFromSpec,
  updateWidgetInSpec,
} from "./builderModel";
import { WidgetCard } from "./WidgetCard";
import { WidgetInspector } from "./WidgetInspector";

export interface DashboardStudioProps {
  dashboardId: string | null;
}

const ADD_WIDGET_BUTTONS: ReadonlyArray<{ type: DashboardWidgetType; label: string }> = [
  { type: "kpi_strip", label: "+ KPI Strip" },
  { type: "timeseries", label: "+ Timeseries" },
  { type: "breakdown", label: "+ Breakdown" },
  { type: "geo_choropleth", label: "+ Geo Map" },
  { type: "funnel", label: "+ Funnel" },
  { type: "flows", label: "+ Flows" },
  { type: "attribution", label: "+ Attribution" },
  { type: "realtime_pulse", label: "+ Realtime" },
];

export function DashboardStudio({ dashboardId }: DashboardStudioProps) {
  const api = useApiClient();
  const auth = useAuth();
  const q = useDashboardQuery();
  const navigate = useNavigatePlugin();
  const qc = useQueryClient();

  const [nameInput, setNameInput] = useState("Executive Telemetry");
  const [descInput, setDescInput] = useState("Custom multi-widget site telemetry board");
  const [spec, setSpec] = useState<DashboardSpec>(() => defaultDashboardSpec(q.range, q.interval));
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(
    () => spec.widgets[0]?.id ?? null,
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const dashQuery = useQuery({
    queryKey: ["saved-dashboard", q.siteId, dashboardId],
    queryFn: ({ signal }) => api.getDashboard(q.siteId, dashboardId ?? "", signal),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && dashboardId),
  });

  const savedFunnelsQuery = useQuery({
    queryKey: ["saved-funnels", q.siteId],
    queryFn: ({ signal }) => api.listSavedFunnels(q.siteId, signal),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  useEffect(() => {
    if (!dashQuery.data) return;
    const normalized = normalizeDashboardSpec(dashQuery.data.spec_json);
    setNameInput(dashQuery.data.name);
    setDescInput(dashQuery.data.description);
    setSpec(normalized);
    setSelectedWidgetId(normalized.widgets[0]?.id ?? null);
  }, [dashQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const nextSpec: DashboardSpec = {
        ...spec,
        default_range: q.range,
        default_interval: q.interval,
      };
      if (dashboardId) {
        return api.updateDashboard(q.siteId, dashboardId, {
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
      setStatusMsg(`Saved "${saved.name}".`);
      void qc.invalidateQueries({ queryKey: ["saved-dashboards", q.siteId] });
      void qc.invalidateQueries({ queryKey: ["saved-dashboard", q.siteId, saved.dashboard_id] });
      if (!dashboardId) {
        navigate(`dashboards/${saved.dashboard_id}/edit`);
      }
    },
    onError: (err) => setStatusMsg(err instanceof Error ? err.message : "Failed to save dashboard"),
  });

  const handleAddWidget = (vizType: DashboardWidgetType) => {
    const widget = createWidget(vizType, spec.widgets.length + 1, "path");
    setSpec((prev) => addWidgetToSpec(prev, widget));
    setSelectedWidgetId(widget.id);
  };

  const selectedWidget = spec.widgets.find((w) => w.id === selectedWidgetId) ?? null;
  const savedFunnels = savedFunnelsQuery.data?.funnels ?? [];
  const isAdmin = auth.scope === "admin";

  return (
    <div className="flex flex-col gap-(--density-grid-gap)">
      <InstrumentFrame
        title={dashboardId ? "Dashboard Studio" : "New Dashboard Studio"}
        subtitle={`${q.siteId} · ${spec.widgets.length} panel(s)`}
        reticles
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => navigate("dashboards")}>
              ← Gallery
            </Button>
            {dashboardId ? (
              <Button variant="secondary" onClick={() => navigate(`dashboards/${dashboardId}`)}>
                View Mode
              </Button>
            ) : null}
            {isAdmin ? (
              <Button
                variant="primary"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending ? "Saving…" : dashboardId ? "Save Changes" : "Create Board"}
              </Button>
            ) : null}
          </div>
        }
      >
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2">
            <Input
              aria-label="Dashboard name"
              placeholder="Dashboard name"
              value={nameInput}
              className="w-56"
              onChange={(e) => setNameInput(e.target.value)}
            />
            <Input
              aria-label="Dashboard description"
              placeholder="Concise summary shown in gallery"
              value={descInput}
              className="w-72"
              onChange={(e) => setDescInput(e.target.value)}
            />
            {statusMsg ? (
              <span className="text-(length:--text-xs) text-(--accent-primary)" role="status">
                {statusMsg}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted) mr-1">
              Add Panel:
            </span>
            {ADD_WIDGET_BUTTONS.map((btn) => (
              <Button key={btn.type} variant="secondary" onClick={() => handleAddWidget(btn.type)}>
                {btn.label}
              </Button>
            ))}
          </div>
        </div>
      </InstrumentFrame>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-(--density-grid-gap) items-start">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-(--density-grid-gap)">
          {spec.widgets.map((widget, idx) => (
            <WidgetCard
              key={widget.id}
              widget={widget}
              savedFunnels={savedFunnels}
              selected={widget.id === selectedWidgetId}
              index={idx}
              total={spec.widgets.length}
              onSelect={() => setSelectedWidgetId(widget.id)}
              onMove={(delta) => setSpec((prev) => moveWidgetInSpec(prev, widget.id, delta))}
              onRemove={() => {
                setSpec((prev) => removeWidgetFromSpec(prev, widget.id));
                if (selectedWidgetId === widget.id) setSelectedWidgetId(null);
              }}
            />
          ))}
        </div>

        <div className="xl:sticky xl:top-3">
          <WidgetInspector
            widget={selectedWidget}
            savedFunnels={savedFunnels}
            onChange={(patch) => {
              if (!selectedWidget) return;
              setSpec((prev) => updateWidgetInSpec(prev, selectedWidget.id, patch));
            }}
          />
        </div>
      </div>
    </div>
  );
}
