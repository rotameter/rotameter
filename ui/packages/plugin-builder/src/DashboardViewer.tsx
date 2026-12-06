import { useQuery } from "@tanstack/react-query";
import { useApiClient, useAuth, useDashboardQuery, useNavigatePlugin } from "@rotameter/plugin-sdk";
import { Button, EmptyState, InstrumentFrame, SkeletonCard } from "@rotameter/ui";
import { normalizeDashboardSpec } from "./builderModel";
import { WidgetCard } from "./WidgetCard";

export interface DashboardViewerProps {
  dashboardId: string;
}

export function DashboardViewer({ dashboardId }: DashboardViewerProps) {
  const api = useApiClient();
  const auth = useAuth();
  const q = useDashboardQuery();
  const navigate = useNavigatePlugin();

  const dashQuery = useQuery({
    queryKey: ["saved-dashboard", q.siteId, dashboardId],
    queryFn: ({ signal }) => api.getDashboard(q.siteId, dashboardId, signal),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && dashboardId),
  });

  const savedFunnelsQuery = useQuery({
    queryKey: ["saved-funnels", q.siteId],
    queryFn: ({ signal }) => api.listSavedFunnels(q.siteId, signal),
    staleTime: 30_000,
    enabled: Boolean(q.siteId),
  });

  if (dashQuery.isPending) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-(--density-grid-gap)">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (dashQuery.error || !dashQuery.data) {
    return (
      <EmptyState
        icon="rm-segments"
        title="Dashboard not found"
        description={dashQuery.error?.message ?? "This saved dashboard may have been deleted."}
        action={
          <Button variant="primary" onClick={() => navigate("dashboards")}>
            Back to Dashboards
          </Button>
        }
      />
    );
  }

  const dash = dashQuery.data;
  const spec = normalizeDashboardSpec(dash.spec_json);
  const savedFunnels = savedFunnelsQuery.data?.funnels ?? [];

  return (
    <div className="flex flex-col gap-(--density-grid-gap)">
      <InstrumentFrame
        title={dash.name}
        subtitle={dash.description || `${q.siteId} · ${spec.widgets.length} widget(s)`}
        reticles
        actions={
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => navigate("dashboards")}>
              ← All Dashboards
            </Button>
            {auth.scope === "admin" ? (
              <Button
                variant="primary"
                onClick={() => navigate(`dashboards/${dash.dashboard_id}/edit`)}
              >
                Edit Dashboard
              </Button>
            ) : null}
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-(--density-grid-gap)">
          {spec.widgets.map((widget) => (
            <WidgetCard key={widget.id} widget={widget} savedFunnels={savedFunnels} readOnly />
          ))}
        </div>
      </InstrumentFrame>
    </div>
  );
}
