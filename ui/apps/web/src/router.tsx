import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import {
  DashboardProvider,
  encodeFilterExprParam,
  loadEnabledPlugins,
  RotameterApiClient,
  type AuthMeResponse,
  type DashboardQueryState,
  type PluginManifest,
  type QueryMeta,
  type UpdateQueryOptions,
} from "@rotameter/plugin-sdk";
import { AppShell } from "./components/AppShell";
import { AuthGate } from "./components/AuthGate";
import { IngestRoleView } from "./components/IngestRoleView";
import { CORE_PLUGIN_LOADERS } from "./plugins";
import {
  applyPreferencesToDom,
  loadPreferences,
  savePreferences,
  type UiPreferences,
} from "./preferences";
import { resolveActiveRouteId, resolveLegacyRedirect } from "./routes";
import {
  searchToQueryState,
  serializeFiltersParam,
  validateDashboardSearch,
  type DashboardSearchParams,
} from "./searchParams";
import { mountSelfSiteCollector } from "./selfSite";
import {
  extractSiteParam,
  loadLastSiteId,
  pickDefaultSiteSlug,
  resolveActiveSiteId,
  resolveSiteSwitchPath,
  saveLastSiteId,
} from "./siteSelection";

const api = new RotameterApiClient();

function RootShell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });
  const [prefs, setPrefs] = useState<UiPreferences>(() => loadPreferences());
  const [rememberedSiteId, setRememberedSiteId] = useState<string | null>(() => loadLastSiteId());
  const [telemetryMeta, setTelemetryMeta] = useState<QueryMeta | null>(null);
  const [plugins, setPlugins] = useState<PluginManifest[]>([]);

  useEffect(() => {
    applyPreferencesToDom(prefs);
    savePreferences(prefs);
  }, [prefs]);

  const capsQuery = useQuery({
    queryKey: ["capabilities"],
    queryFn: ({ signal }) => api.capabilities(signal),
    staleTime: 60_000,
  });

  const authQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: async ({ signal }) => {
      try {
        return await api.authMe(signal);
      } catch {
        return null;
      }
    },
    retry: false,
    enabled: Boolean(capsQuery.data),
  });

  const caps = capsQuery.data;
  const auth = authQuery.data ?? null;

  useEffect(() => {
    mountSelfSiteCollector(caps?.self_site_id);
  }, [caps?.self_site_id]);

  useEffect(() => {
    if (!caps || !auth) return;
    let cancelled = false;
    void loadEnabledPlugins(CORE_PLUGIN_LOADERS, caps, auth.scope).then((loaded) => {
      if (!cancelled) setPlugins(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [caps, auth]);

  const sitesQuery = useQuery({
    queryKey: ["sites"],
    queryFn: ({ signal }) => api.listSites(signal),
    enabled: Boolean(caps && caps.node_role !== "ingest" && auth?.scope === "admin"),
    staleTime: 60_000,
  });

  const sites = sitesQuery.data ?? [];
  const awaitingSites = Boolean(
    caps && auth && caps.node_role !== "ingest" && auth.scope === "admin" && sitesQuery.isPending,
  );
  const urlSiteId = extractSiteParam(location.pathname);
  const siteSlugs = useMemo(() => sites.map((s) => s.slug), [sites]);
  const defaultSiteSlug = useMemo(() => pickDefaultSiteSlug(sites), [sites]);
  const siteId = resolveActiveSiteId({
    pathname: location.pathname,
    rememberedSiteId,
    authSiteId: auth?.site_id,
    siteSlugs,
    defaultSiteSlug,
  });

  const dashboardsQuery = useQuery({
    queryKey: ["saved-dashboards", siteId],
    queryFn: ({ signal }) => api.listDashboards(siteId, signal),
    enabled: Boolean(caps && auth && caps.node_role !== "ingest" && siteId),
    staleTime: 30_000,
  });

  const savedFunnelsQuery = useQuery({
    queryKey: ["saved-funnels", siteId],
    queryFn: ({ signal }) => api.listSavedFunnels(siteId, signal),
    enabled: Boolean(caps && auth && caps.node_role !== "ingest" && siteId),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (
      urlSiteId &&
      !awaitingSites &&
      (!sitesQuery.isSuccess || siteSlugs.length === 0 || siteSlugs.includes(urlSiteId))
    ) {
      setRememberedSiteId(urlSiteId);
      saveLastSiteId(urlSiteId);
    }
  }, [urlSiteId, awaitingSites, sitesQuery.isSuccess, siteSlugs]);

  const search = useMemo(
    () => validateDashboardSearch((location.search as Record<string, unknown>) ?? {}),
    [location.search],
  );
  const queryState = useMemo(() => searchToQueryState(siteId, search), [siteId, search]);

  const activeRouteId = resolveActiveRouteId(location.pathname);

  const navigatePlugin = useCallback(
    (path: string, targetSite = siteId, nextSearch = search, replace = false) => {
      const dest = path.startsWith("/") ? path : `/sites/${encodeURIComponent(targetSite)}/${path}`;
      void navigate({ to: dest as never, search: nextSearch as never, replace });
    },
    [navigate, siteId, search],
  );

  const updateQuery = useCallback(
    (patch: Partial<DashboardQueryState>, opts?: UpdateQueryOptions) => {
      const nextSite = patch.siteId ?? siteId;
      const hasFrom = "from" in patch;
      const hasTo = "to" in patch;
      const nextFrom = hasFrom ? patch.from : search.from;
      const nextTo = hasTo ? patch.to : search.to;
      const hasFx = "filter_expr" in patch;
      const nextFx = hasFx ? encodeFilterExprParam(patch.filter_expr) : search.fx;
      const nextSearch: DashboardSearchParams = {
        range: patch.range ?? search.range,
        ...(nextFrom && nextTo ? { from: nextFrom, to: nextTo } : {}),
        interval: patch.interval ?? search.interval,
        compare: patch.compare ?? search.compare,
        f: patch.filters ? serializeFiltersParam(patch.filters) : search.f,
        ...(nextFx ? { fx: nextFx } : {}),
      };
      const path =
        activeRouteId === "admin" || activeRouteId === "cluster"
          ? `/${activeRouteId}`
          : location.pathname.startsWith("/sites/")
            ? location.pathname.replace(/^\/sites\/[^/]+\//, "")
            : activeRouteId;
      navigatePlugin(path, nextSite, nextSearch, opts?.mode === "replace");
    },
    [siteId, search, activeRouteId, location.pathname, navigatePlugin],
  );

  useEffect(() => {
    if (
      caps &&
      auth &&
      caps.node_role !== "ingest" &&
      !awaitingSites &&
      location.pathname === "/"
    ) {
      navigatePlugin("overview", siteId, search, true);
    }
  }, [caps, auth, awaitingSites, location.pathname, siteId, search, navigatePlugin]);

  useEffect(() => {
    if (!caps || !auth || caps.node_role === "ingest") return;
    const legacyTarget = resolveLegacyRedirect(location.pathname);
    if (legacyTarget) {
      navigatePlugin(legacyTarget, siteId, search, true);
    }
  }, [caps, auth, location.pathname, siteId, search, navigatePlugin]);

  useEffect(() => {
    if (
      caps &&
      auth &&
      caps.node_role !== "ingest" &&
      sitesQuery.isSuccess &&
      siteSlugs.length > 0 &&
      urlSiteId &&
      !siteSlugs.includes(urlSiteId)
    ) {
      const recoveryPath = resolveSiteSwitchPath(activeRouteId) ?? "overview";
      navigatePlugin(recoveryPath, defaultSiteSlug, search, true);
    }
  }, [
    caps,
    auth,
    sitesQuery.isSuccess,
    siteSlugs,
    urlSiteId,
    activeRouteId,
    defaultSiteSlug,
    search,
    navigatePlugin,
  ]);

  if (capsQuery.isPending || (caps && authQuery.isPending)) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-(--bg-canvas) text-(--fg-muted)">
        Initializing Rotameter capabilities…
      </main>
    );
  }

  if (!caps) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-(--bg-canvas) text-(--signal-crit)">
        Failed to reach `/v1/capabilities`.
      </main>
    );
  }

  if (caps.node_role === "ingest") {
    return <IngestRoleView api={api} capabilities={caps} />;
  }

  if (!auth) {
    return (
      <AuthGate
        api={api}
        capabilities={caps}
        onAuthenticated={(nextAuth: AuthMeResponse) => {
          qc.setQueryData(["auth-me"], nextAuth);
        }}
      />
    );
  }

  const ActiveComponent = plugins
    .flatMap((p) => p.routes ?? [])
    .find((r) => r.id === activeRouteId)?.component;

  return (
    <DashboardProvider
      value={{
        api,
        capabilities: caps,
        auth,
        query: queryState,
        updateQuery,
        pathname: location.pathname,
        navigatePlugin: (p: string) => navigatePlugin(p),
        telemetryMeta,
        setTelemetryMeta,
      }}
    >
      <AppShell
        plugins={plugins}
        sites={sites}
        savedDashboards={dashboardsQuery.data?.dashboards ?? []}
        savedFunnels={savedFunnelsQuery.data?.funnels ?? []}
        activeRouteId={activeRouteId}
        activePathname={location.pathname}
        onNavigatePlugin={(p) => navigatePlugin(p)}
        onSelectSite={(nextSite) => {
          setRememberedSiteId(nextSite);
          saveLastSiteId(nextSite);
          const nextPath = resolveSiteSwitchPath(activeRouteId);
          if (nextPath) {
            navigatePlugin(nextPath, nextSite);
          }
        }}
        prefs={prefs}
        onChangePrefs={setPrefs}
        onLogout={() => {
          void api.logout().finally(() => {
            qc.setQueryData(["auth-me"], null);
            void qc.invalidateQueries({ queryKey: ["sites"] });
          });
        }}
      >
        {ActiveComponent ? <ActiveComponent /> : <Outlet />}
      </AppShell>
    </DashboardProvider>
  );
}

const rootRoute = createRootRoute({ component: RootShell });
const emptyOutlet = () => null;

const SITE_ROUTE_PATHS = [
  "/sites/$siteId/overview",
  "/sites/$siteId/dashboards",
  "/sites/$siteId/dashboards/$dashboardId",
  "/sites/$siteId/dashboards/$dashboardId/edit",
  "/sites/$siteId/reports/acquisition",
  "/sites/$siteId/reports/engagement",
  "/sites/$siteId/reports/conversions",
  "/sites/$siteId/reports/audience",
  "/sites/$siteId/live/realtime",
  "/sites/$siteId/live/stream",
  "/sites/$siteId/breakdowns",
  "/sites/$siteId/funnels",
  "/sites/$siteId/realtime",
  "/sites/$siteId/streams",
  "/sites/$siteId/builder",
] as const;

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: emptyOutlet }),
  ...SITE_ROUTE_PATHS.map((path) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path,
      validateSearch: validateDashboardSearch,
      component: emptyOutlet,
    }),
  ),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    validateSearch: validateDashboardSearch,
    component: emptyOutlet,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/cluster",
    validateSearch: validateDashboardSearch,
    component: emptyOutlet,
  }),
]);

export const router = createRouter({ routeTree });
