import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useApiClient,
  useAuth,
  useDashboardQuery,
  useNavigatePlugin,
  type SavedDashboardResponse,
} from "@rotameter/plugin-sdk";
import { Button, EmptyState, Input, InstrumentFrame, SkeletonCard } from "@rotameter/ui";
import { normalizeDashboardSpec } from "./builderModel";

export function DashboardGallery() {
  const api = useApiClient();
  const auth = useAuth();
  const q = useDashboardQuery();
  const navigate = useNavigatePlugin();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");

  const isAdmin = auth.scope === "admin";
  const dashboardsQuery = useQuery({
    queryKey: ["saved-dashboards", q.siteId],
    queryFn: ({ signal }) => api.listDashboards(q.siteId, signal),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  const duplicateMutation = useMutation({
    mutationFn: (dash: SavedDashboardResponse) =>
      api.createDashboard(q.siteId, {
        name: `${dash.name} (Copy)`.slice(0, 120),
        description: dash.description,
        spec_json: normalizeDashboardSpec(dash.spec_json),
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ["saved-dashboards", q.siteId] });
      navigate(`dashboards/${created.dashboard_id}/edit`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteDashboard(q.siteId, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["saved-dashboards", q.siteId] });
    },
  });

  const filtered = useMemo(() => {
    const list = dashboardsQuery.data?.dashboards ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return list;
    return list.filter(
      (d) => d.name.toLowerCase().includes(needle) || d.description.toLowerCase().includes(needle),
    );
  }, [dashboardsQuery.data?.dashboards, search]);

  return (
    <InstrumentFrame
      title="Saved Dashboards"
      subtitle={`${q.siteId} · ${filtered.length} board(s)`}
      reticles
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Filter dashboards"
            placeholder="Search dashboards…"
            value={search}
            className="w-48"
            onChange={(e) => setSearch(e.target.value)}
          />
          {isAdmin ? (
            <Button variant="primary" onClick={() => navigate("dashboards/new")}>
              + New Dashboard
            </Button>
          ) : null}
        </div>
      }
    >
      {dashboardsQuery.isPending ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : dashboardsQuery.error ? (
        <p role="alert" className="text-(--signal-crit)">
          {dashboardsQuery.error.message}
        </p>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="rm-segments"
          title={search ? "No matching dashboards" : "No saved dashboards yet"}
          description={
            search
              ? "Try a different search term or clear your filter."
              : "Compose custom multi-widget views combining KPIs, timeseries, geo maps, and saved funnels."
          }
          action={
            isAdmin ? (
              <Button variant="primary" onClick={() => navigate("dashboards/new")}>
                + Create First Dashboard
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((dash) => {
            const spec = normalizeDashboardSpec(dash.spec_json);
            return (
              <article
                key={dash.dashboard_id}
                className="border border-(--border-hairline) bg-(--bg-sunken) p-3 flex flex-col justify-between gap-3 rounded-xs"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`dashboards/${dash.dashboard_id}`)}
                      className="text-left text-(length:--text-sm) font-semibold text-(--fg-primary) hover:text-(--accent-primary) cursor-pointer"
                    >
                      {dash.name}
                    </button>
                    <span className="rm-tabular border border-(--border-hairline) bg-(--bg-surface) px-1.5 py-0.5 text-(length:--text-xs) text-(--fg-muted) rounded-xs shrink-0">
                      {spec.widgets.length} widgets
                    </span>
                  </div>
                  <p className="text-(length:--text-xs) text-(--fg-secondary) line-clamp-2">
                    {dash.description || "Custom site telemetry dashboard"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border-hairline) pt-2">
                  <span className="rm-tabular text-(length:--text-xs) text-(--fg-muted)">
                    Updated {new Date(dash.updated_at_ms).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="primary"
                      onClick={() => navigate(`dashboards/${dash.dashboard_id}`)}
                    >
                      Open
                    </Button>
                    {isAdmin ? (
                      <>
                        <Button
                          variant="secondary"
                          onClick={() => navigate(`dashboards/${dash.dashboard_id}/edit`)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={duplicateMutation.isPending}
                          onClick={() => duplicateMutation.mutate(dash)}
                        >
                          Copy
                        </Button>
                        <Button
                          variant="ghost"
                          aria-label={`Delete dashboard ${dash.name}`}
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(dash.dashboard_id)}
                        >
                          ✕
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </InstrumentFrame>
  );
}
