import { useDashboardPathname, type PluginManifest } from "@rotameter/plugin-sdk";
import { DashboardGallery } from "./DashboardGallery";
import { DashboardStudio } from "./DashboardStudio";
import { DashboardViewer } from "./DashboardViewer";

function extractDashboardRoute(pathname: string): {
  mode: "gallery" | "view" | "edit";
  dashboardId: string | null;
} {
  if (pathname.endsWith("/dashboards/new")) {
    return { mode: "edit", dashboardId: null };
  }
  const editMatch = /\/dashboards\/([^/]+)\/edit\/?$/.exec(pathname);
  if (editMatch?.[1]) {
    return { mode: "edit", dashboardId: decodeURIComponent(editMatch[1]) };
  }
  const viewMatch = /\/dashboards\/([^/]+)\/?$/.exec(pathname);
  if (viewMatch?.[1]) {
    return { mode: "view", dashboardId: decodeURIComponent(viewMatch[1]) };
  }
  return { mode: "gallery", dashboardId: null };
}

function DashboardsGalleryRoute() {
  return <DashboardGallery />;
}

function DashboardViewRoute() {
  const pathname = useDashboardPathname();
  const { dashboardId } = extractDashboardRoute(pathname);
  return <DashboardViewer dashboardId={dashboardId ?? ""} />;
}

function DashboardEditRoute() {
  const pathname = useDashboardPathname();
  const { dashboardId } = extractDashboardRoute(pathname);
  return <DashboardStudio dashboardId={dashboardId} />;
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
    { id: "dashboards", path: "dashboards", component: DashboardsGalleryRoute },
    { id: "dashboards/view", path: "dashboards/$dashboardId", component: DashboardViewRoute },
    { id: "dashboards/edit", path: "dashboards/$dashboardId/edit", component: DashboardEditRoute },
  ],
};

export default manifest;
