import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  useAuth,
  useDashboardQuery,
  useUpdateQuery,
  type PluginManifest,
  type SavedDashboardResponse,
  type SavedFunnelResponse,
  type SiteResponse,
} from "@rotameter/plugin-sdk";
import { CommandPalette, type CommandPaletteItem } from "@rotameter/ui";
import type { UiPreferences } from "../preferences";
import { serializeFiltersParam } from "../searchParams";
import { HeaderBar } from "./HeaderBar";
import { NAV_ICON_BY_ID, SidebarNav } from "./SidebarNav";

export interface AppShellProps {
  plugins: PluginManifest[];
  sites: SiteResponse[];
  savedDashboards: SavedDashboardResponse[];
  savedFunnels: SavedFunnelResponse[];
  activeRouteId: string;
  activePathname: string;
  onNavigatePlugin: (path: string) => void;
  onSelectSite: (siteId: string) => void;
  prefs: UiPreferences;
  onChangePrefs: (next: UiPreferences) => void;
  onLogout: () => void;
  children: ReactNode;
}

export function AppShell({
  plugins,
  sites,
  savedDashboards,
  savedFunnels,
  activeRouteId,
  activePathname,
  onNavigatePlugin,
  onSelectSite,
  prefs,
  onChangePrefs,
  onLogout,
  children,
}: AppShellProps) {
  const auth = useAuth();
  const q = useDashboardQuery();
  const updateQuery = useUpdateQuery();
  const [filterInput, setFilterInput] = useState(() => serializeFiltersParam(q.filters));
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    setFilterInput(serializeFiltersParam(q.filters));
  }, [q.filters]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navItems = useMemo(
    () =>
      plugins.flatMap((p) => p.nav_items ?? []).sort((a, b) => (a.order ?? 100) - (b.order ?? 100)),
    [plugins],
  );

  const paletteItems = useMemo<CommandPaletteItem[]>(() => {
    const items: CommandPaletteItem[] = navItems.map((item) => ({
      id: `nav:${item.id}`,
      group: "Navigation",
      label: item.label,
      subtitle: item.path,
      icon: NAV_ICON_BY_ID[item.id] ?? "rm-range",
      onSelect: () => onNavigatePlugin(item.path),
    }));
    for (const dash of savedDashboards) {
      items.push({
        id: `dash:${dash.dashboard_id}`,
        group: "Dashboard",
        label: dash.name,
        subtitle: dash.description || "Saved dashboard",
        icon: "rm-segments",
        onSelect: () => onNavigatePlugin(`dashboards/${dash.dashboard_id}`),
      });
    }
    for (const funnel of savedFunnels) {
      items.push({
        id: `funnel:${funnel.funnel_id}`,
        group: "Funnel",
        label: funnel.name,
        subtitle: funnel.description || "Saved conversion funnel",
        icon: "rm-threshold",
        onSelect: () => onNavigatePlugin("reports/conversions"),
      });
    }
    if (auth.scope === "admin") {
      for (const site of sites) {
        items.push({
          id: `site:${site.site_id}`,
          group: "Site",
          label: site.slug,
          subtitle: site.display_name,
          icon: "rm-sites",
          onSelect: () => onSelectSite(site.slug),
        });
      }
    }
    items.push(
      {
        id: "pref:compare",
        group: "Action",
        label: q.compare ? "Disable Period Comparison" : "Enable Period Comparison",
        icon: "rm-range",
        onSelect: () => updateQuery({ compare: !q.compare }, { mode: "push" }),
      },
      {
        id: "pref:theme-dark",
        group: "Preference",
        label: "Theme: Dark (Avionics Night)",
        icon: "rm-control",
        onSelect: () => onChangePrefs({ ...prefs, theme: "dark" }),
      },
      {
        id: "pref:theme-light",
        group: "Preference",
        label: "Theme: Light (Drafting Vellum)",
        icon: "rm-control",
        onSelect: () => onChangePrefs({ ...prefs, theme: "light" }),
      },
      {
        id: "pref:sidebar",
        group: "Preference",
        label: prefs.sidebarCollapsed ? "Expand Navigation Sidebar" : "Collapse Navigation Sidebar",
        icon: "rm-control",
        onSelect: () => onChangePrefs({ ...prefs, sidebarCollapsed: !prefs.sidebarCollapsed }),
      },
    );
    return items;
  }, [
    navItems,
    savedDashboards,
    savedFunnels,
    auth.scope,
    sites,
    q.compare,
    prefs,
    onNavigatePlugin,
    onSelectSite,
    updateQuery,
    onChangePrefs,
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-(--bg-canvas) text-(--fg-primary)">
      <HeaderBar
        sites={sites}
        prefs={prefs}
        filterInput={filterInput}
        onFilterInputChange={setFilterInput}
        onSelectSite={onSelectSite}
        onChangePrefs={onChangePrefs}
        onOpenPalette={() => setPaletteOpen(true)}
        onLogout={onLogout}
      />

      <div className="flex flex-1 min-h-0">
        <SidebarNav
          collapsed={prefs.sidebarCollapsed}
          navItems={navItems}
          savedDashboards={savedDashboards}
          activeRouteId={activeRouteId}
          activePathname={activePathname}
          onNavigatePlugin={onNavigatePlugin}
        />
        <main className="flex-1 p-(--density-grid-gap) overflow-auto">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} items={paletteItems} />
    </div>
  );
}
