export const LEGACY_ROUTE_REDIRECTS: Readonly<Record<string, string>> = {
  breakdowns: "reports/acquisition",
  funnels: "reports/conversions",
  realtime: "live/realtime",
  streams: "live/stream",
  builder: "dashboards",
};

export function resolveLegacyRedirect(pathname: string): string | null {
  const match = /^\/sites\/[^/]+\/([^/]+)\/?$/.exec(pathname);
  const tail = match?.[1];
  if (!tail) return null;
  return LEGACY_ROUTE_REDIRECTS[tail] ?? null;
}

export function resolveActiveRouteId(pathname: string): string {
  if (pathname === "/admin") return "admin";
  if (pathname === "/cluster") return "cluster";
  if (pathname.endsWith("/dashboards/new")) return "dashboards/edit";
  if (/^\/sites\/[^/]+\/dashboards\/[^/]+\/edit\/?$/.test(pathname)) return "dashboards/edit";
  if (/^\/sites\/[^/]+\/dashboards\/[^/]+\/?$/.test(pathname)) return "dashboards/view";
  if (pathname.endsWith("/dashboards")) return "dashboards";
  if (pathname.endsWith("/reports/acquisition")) return "reports/acquisition";
  if (pathname.endsWith("/reports/engagement")) return "reports/engagement";
  if (pathname.endsWith("/reports/conversions")) return "reports/conversions";
  if (pathname.endsWith("/reports/audience")) return "reports/audience";
  if (pathname.endsWith("/live/realtime")) return "live/realtime";
  if (pathname.endsWith("/live/stream")) return "live/stream";
  if (pathname.endsWith("/breakdowns")) return "reports/acquisition";
  if (pathname.endsWith("/funnels")) return "reports/conversions";
  if (pathname.endsWith("/realtime")) return "live/realtime";
  if (pathname.endsWith("/streams")) return "live/stream";
  if (pathname.endsWith("/builder")) return "dashboards";
  return "overview";
}
