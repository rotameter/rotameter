import type { PluginNavGroup, PluginNavItem, SavedDashboardResponse } from "@rotameter/plugin-sdk";
import { BrandIcon, Button, SectionHeader, type BrandIconName } from "@rotameter/ui";

export const NAV_ICON_BY_ID: Record<string, BrandIconName> = {
  overview: "rm-throughput",
  dashboards: "rm-segments",
  "reports/acquisition": "rm-range",
  "reports/engagement": "rm-segments",
  "reports/conversions": "rm-threshold",
  "reports/audience": "rm-sites",
  "live/realtime": "rm-stream",
  "live/stream": "rm-stream",
  admin: "rm-control",
  cluster: "rm-equilibrium",
};

const NAV_GROUPS: ReadonlyArray<{ id: PluginNavGroup; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "dashboards", label: "Dashboards" },
  { id: "reports", label: "Reports" },
  { id: "live", label: "Live" },
  { id: "system", label: "System" },
];

export interface SidebarNavProps {
  collapsed: boolean;
  navItems: ReadonlyArray<PluginNavItem>;
  savedDashboards: ReadonlyArray<SavedDashboardResponse>;
  activeRouteId: string;
  activePathname: string;
  onNavigatePlugin: (path: string) => void;
}

export function SidebarNav({
  collapsed,
  navItems,
  savedDashboards,
  activeRouteId,
  activePathname,
  onNavigatePlugin,
}: SidebarNavProps) {
  return (
    <nav
      aria-label="Dashboard sections"
      className={`${collapsed ? "w-12" : "w-56"} shrink-0 border-r border-(--border-hairline) bg-(--bg-surface) p-1.5 flex flex-col gap-2 overflow-y-auto`}
    >
      {NAV_GROUPS.map((group) => {
        const groupItems = navItems.filter((item) => (item.group ?? "reports") === group.id);
        if (groupItems.length === 0) return null;
        return (
          <div key={group.id} className="flex flex-col gap-0.5">
            {!collapsed ? (
              <SectionHeader
                title={group.label}
                action={
                  group.id === "dashboards" ? (
                    <button
                      type="button"
                      onClick={() => onNavigatePlugin("dashboards/new")}
                      className="text-(length:--text-xs) text-(--accent-primary) hover:underline cursor-pointer"
                    >
                      + New
                    </button>
                  ) : null
                }
              />
            ) : (
              <div className="border-t border-(--border-hairline) my-0.5" />
            )}

            {groupItems.map((item) => {
              const active = activeRouteId === item.id;
              const icon = NAV_ICON_BY_ID[item.id] ?? "rm-range";
              return (
                <Button
                  key={item.id}
                  variant={active ? "secondary" : "ghost"}
                  title={item.label}
                  aria-label={item.label}
                  className={`${collapsed ? "justify-center px-0" : "justify-start"} w-full ${
                    active ? "border-l-2 border-(--accent-primary) font-semibold" : ""
                  }`}
                  onClick={() => onNavigatePlugin(item.path)}
                >
                  <BrandIcon name={icon} />
                  {!collapsed ? <span>{item.label}</span> : null}
                </Button>
              );
            })}

            {!collapsed && group.id === "dashboards" && savedDashboards.length > 0
              ? savedDashboards.slice(0, 5).map((dash) => {
                  const dashActive = activePathname.includes(`/dashboards/${dash.dashboard_id}`);
                  return (
                    <button
                      key={dash.dashboard_id}
                      type="button"
                      onClick={() => onNavigatePlugin(`dashboards/${dash.dashboard_id}`)}
                      className={`pl-6 pr-2 py-1 text-left text-(length:--text-xs) truncate rounded-xs cursor-pointer ${
                        dashActive
                          ? "bg-(--bg-elevated) text-(--fg-primary) border-l-2 border-(--accent-primary)"
                          : "text-(--fg-secondary) hover:bg-(--bg-elevated)"
                      }`}
                    >
                      {dash.name}
                    </button>
                  );
                })
              : null}

            {!collapsed && group.id === "reports" ? (
              <div
                aria-disabled="true"
                title="Retention cohorts arrive in 0.4.x (RM-61)"
                className="pl-7 pr-2 py-1 flex items-center justify-between text-(length:--text-xs) text-(--fg-muted)"
              >
                <span>Retention</span>
                <span className="rm-tabular border border-(--border-hairline) px-1 rounded-xs">
                  0.4.x
                </span>
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
