const LAST_SITE_KEY = "rotameter_last_site";

export function extractSiteParam(pathname: string): string | null {
  const match = /^\/sites\/([^/]+)/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function loadLastSiteId(storage?: Storage): string | null {
  const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : undefined);
  if (!store) return null;
  try {
    const raw = store.getItem(LAST_SITE_KEY);
    if (!raw || !raw.trim()) return null;
    return raw;
  } catch {
    return null;
  }
}

export function saveLastSiteId(siteId: string, storage?: Storage): void {
  if (!siteId.trim()) return;
  const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(LAST_SITE_KEY, siteId);
  } catch {
    // ignore storage quota / private mode failures
  }
}

export interface ResolveActiveSiteParams {
  pathname: string;
  rememberedSiteId: string | null;
  authSiteId?: string | null;
  siteSlugs: ReadonlyArray<string>;
  defaultSiteSlug?: string;
}

export function pickDefaultSiteSlug(
  sites: ReadonlyArray<{ slug: string; is_self_site?: boolean }>,
): string {
  return sites.find((s) => !s.is_self_site)?.slug ?? sites[0]?.slug ?? "_self";
}

export function resolveActiveSiteId({
  pathname,
  rememberedSiteId,
  authSiteId,
  siteSlugs,
  defaultSiteSlug,
}: ResolveActiveSiteParams): string {
  const urlSiteId = extractSiteParam(pathname);
  if (urlSiteId !== null) return urlSiteId;
  if (authSiteId) return authSiteId;
  if (rememberedSiteId && (siteSlugs.length === 0 || siteSlugs.includes(rememberedSiteId))) {
    return rememberedSiteId;
  }
  return defaultSiteSlug ?? siteSlugs[0] ?? "_self";
}

export function resolveSiteSwitchPath(activeRouteId: string): string | null {
  if (activeRouteId === "admin" || activeRouteId === "cluster") {
    return null;
  }
  if (activeRouteId === "dashboards/view" || activeRouteId === "dashboards/edit") {
    return "dashboards";
  }
  return activeRouteId;
}
