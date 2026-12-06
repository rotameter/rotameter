import { describe, expect, it } from "bun:test";
import {
  defaultIntervalForRange,
  parseFiltersParam,
  searchToQueryState,
  serializeFiltersParam,
  validateDashboardSearch,
} from "../searchParams";
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  resolveTheme,
  savePreferences,
} from "../preferences";
import { mountSelfSiteCollector } from "../selfSite";
import {
  extractSiteParam,
  loadLastSiteId,
  pickDefaultSiteSlug,
  resolveActiveSiteId,
  resolveSiteSwitchPath,
  saveLastSiteId,
} from "../siteSelection";
import { resolveActiveRouteId, resolveLegacyRedirect } from "../routes";

describe("URL search param validation & filter serialization", () => {
  it("parses and round-trips canonical filter expressions", () => {
    const parsed = parseFiltersParam("country:US,path:/blog/*,source:!reddit.com,browser:~Firefox");
    expect(parsed).toEqual([
      { dimension: "country", op: "eq", value: "US" },
      { dimension: "path", op: "prefix", value: "/blog/" },
      { dimension: "source", op: "neq", value: "reddit.com" },
      { dimension: "browser", op: "contains", value: "Firefox" },
    ]);
    expect(serializeFiltersParam(parsed)).toBe(
      "country:US,path:/blog/*,source:!reddit.com,browser:~Firefox",
    );
  });

  it("validates defaults and maps into DashboardQueryState", () => {
    const validated = validateDashboardSearch({ range: "24h", compare: "prev", f: "country:US" });
    expect(validated).toEqual({
      range: "24h",
      interval: "hour",
      compare: true,
      f: "country:US",
    });
    expect(searchToQueryState("example.com", validated)).toEqual({
      siteId: "example.com",
      range: "24h",
      interval: "hour",
      compare: true,
      filters: [{ dimension: "country", op: "eq", value: "US" }],
    });

    expect(defaultIntervalForRange("24h")).toBe("hour");
    expect(defaultIntervalForRange("7d")).toBe("day");
    expect(defaultIntervalForRange("12m")).toBe("month");
    expect(validateDashboardSearch({ range: "7d", interval: "month" }).interval).toBe("month");
    expect(validateDashboardSearch({ range: "30d", interval: "hour" }).interval).toBe("hour");

    const custom = validateDashboardSearch({
      range: "7d",
      from: "2026-11-01T00:00:00Z",
      to: "2026-11-15T23:59:59Z",
      f: "path:=~^/blog/.*",
      fx: JSON.stringify({
        or: [
          { dimension: "country", op: "eq", value: "US" },
          { dimension: "device", op: "eq", value: "mobile" },
        ],
      }),
    });
    expect(custom.from).toBe("2026-11-01T00:00:00Z");
    expect(custom.to).toBe("2026-11-15T23:59:59Z");
    expect(searchToQueryState("demo.local", custom)).toEqual({
      siteId: "demo.local",
      range: "7d",
      from: "2026-11-01T00:00:00Z",
      to: "2026-11-15T23:59:59Z",
      interval: "day",
      compare: false,
      filters: [{ dimension: "path", op: "regex", value: "^/blog/.*" }],
      filter_expr: {
        or: [
          { dimension: "country", op: "eq", value: "US" },
          { dimension: "device", op: "eq", value: "mobile" },
        ],
      },
    });
    expect(serializeFiltersParam([{ dimension: "path", op: "regex", value: "^/blog/.*" }])).toBe(
      "path:=~^/blog/.*",
    );
  });
});

describe("UI localStorage preferences", () => {
  it("saves, loads, and resolves theme safely", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => map.clear(),
      key: () => null,
      length: 0,
    } as Storage;

    expect(loadPreferences(storage)).toEqual(DEFAULT_PREFERENCES);
    savePreferences(
      { theme: "dark", density: "compact", sidebarCollapsed: true, streamPaused: false },
      storage,
    );
    expect(loadPreferences(storage)).toEqual({
      theme: "dark",
      density: "compact",
      sidebarCollapsed: true,
      streamPaused: false,
    });
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
});

describe("self_site collector injection", () => {
  it("skips when self_site_id is absent and injects /v1/collect.js idempotently when present", () => {
    const appended: Array<{
      defer: boolean;
      src: string;
      attrs: Record<string, string>;
    }> = [];
    const fakeDoc = {
      querySelector: (selector: string) =>
        selector === "script[data-rotameter-self-site]" && appended.length > 0
          ? ({} as Element)
          : null,
      createElement: () => {
        const attrs: Record<string, string> = {};
        return {
          defer: false,
          src: "",
          attrs,
          setAttribute: (k: string, v: string) => {
            attrs[k] = v;
          },
        };
      },
      head: {
        appendChild: (el: { defer: boolean; src: string; attrs: Record<string, string> }) => {
          appended.push(el);
          return el;
        },
      },
    } as unknown as Document;

    expect(mountSelfSiteCollector(undefined, fakeDoc)).toBeNull();
    expect(appended).toHaveLength(0);

    const injected = mountSelfSiteCollector("site_self_123", fakeDoc);
    expect(injected).not.toBeNull();
    expect(appended).toHaveLength(1);
    expect(appended[0]?.defer).toBe(true);
    expect(appended[0]?.src).toBe("/v1/collect.js");
    expect(appended[0]?.attrs).toEqual({
      "data-site": "site_self_123",
      "data-endpoint": "/v1/events",
      "data-spa": "true",
      "data-rotameter-self-site": "true",
    });

    expect(mountSelfSiteCollector("site_self_123", fakeDoc)).toBeNull();
    expect(appended).toHaveLength(1);
  });
});

describe("site selection persistence across non-site routes", () => {
  it("extracts site slugs from /sites/:siteId/* routes and returns null otherwise", () => {
    expect(extractSiteParam("/sites/blog/overview")).toBe("blog");
    expect(extractSiteParam("/sites/my%20site/realtime")).toBe("my site");
    expect(extractSiteParam("/admin")).toBeNull();
    expect(extractSiteParam("/cluster")).toBeNull();
    expect(extractSiteParam("/")).toBeNull();
  });

  it("preserves remembered site on /admin and /cluster without resetting to index 0", () => {
    const siteSlugs = ["_self", "blog", "docs"];

    expect(
      resolveActiveSiteId({
        pathname: "/admin",
        rememberedSiteId: "docs",
        siteSlugs,
      }),
    ).toBe("docs");

    expect(
      resolveActiveSiteId({
        pathname: "/cluster",
        rememberedSiteId: "blog",
        siteSlugs,
      }),
    ).toBe("blog");

    expect(
      resolveActiveSiteId({
        pathname: "/sites/blog/overview",
        rememberedSiteId: "docs",
        siteSlugs,
      }),
    ).toBe("blog");

    expect(
      resolveActiveSiteId({
        pathname: "/admin",
        rememberedSiteId: "docs",
        authSiteId: "scoped-site",
        siteSlugs,
      }),
    ).toBe("scoped-site");

    expect(
      resolveActiveSiteId({
        pathname: "/admin",
        rememberedSiteId: "deleted-site",
        siteSlugs,
      }),
    ).toBe("_self");

    expect(
      resolveActiveSiteId({
        pathname: "/cluster",
        rememberedSiteId: "docs",
        siteSlugs: [],
      }),
    ).toBe("docs");

    expect(
      resolveActiveSiteId({
        pathname: "/admin",
        rememberedSiteId: null,
        siteSlugs: [],
      }),
    ).toBe("_self");
  });

  it("saves and loads the last selected site id safely", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => map.clear(),
      key: () => null,
      length: 0,
    } as Storage;

    expect(loadLastSiteId(storage)).toBeNull();
    saveLastSiteId("   ", storage);
    expect(loadLastSiteId(storage)).toBeNull();

    saveLastSiteId("docs", storage);
    expect(loadLastSiteId(storage)).toBe("docs");
  });

  it("prefers non-self default site over _self and uses defaultSiteSlug fallback", () => {
    expect(
      pickDefaultSiteSlug([
        { slug: "_self", is_self_site: true },
        { slug: "demo.local", is_self_site: false },
      ]),
    ).toBe("demo.local");
    expect(
      pickDefaultSiteSlug([
        { slug: "docs", is_self_site: false },
        { slug: "_self", is_self_site: true },
      ]),
    ).toBe("docs");
    expect(pickDefaultSiteSlug([{ slug: "_self", is_self_site: true }])).toBe("_self");
    expect(pickDefaultSiteSlug([])).toBe("_self");

    expect(
      resolveActiveSiteId({
        pathname: "/",
        rememberedSiteId: null,
        siteSlugs: ["_self", "demo.local"],
        defaultSiteSlug: "demo.local",
      }),
    ).toBe("demo.local");
  });

  it("keeps the active route when switching sites", () => {
    expect(resolveSiteSwitchPath("overview")).toBe("overview");
    expect(resolveSiteSwitchPath("reports/acquisition")).toBe("reports/acquisition");
    expect(resolveSiteSwitchPath("live/realtime")).toBe("live/realtime");
    expect(resolveSiteSwitchPath("dashboards/view")).toBe("dashboards");
    expect(resolveSiteSwitchPath("dashboards/edit")).toBe("dashboards");
    expect(resolveSiteSwitchPath("admin")).toBeNull();
    expect(resolveSiteSwitchPath("cluster")).toBeNull();
  });

  it("resolves Hybrid Lifecycle routes and legacy route redirects", () => {
    expect(resolveLegacyRedirect("/sites/demo/breakdowns")).toBe("reports/acquisition");
    expect(resolveLegacyRedirect("/sites/demo/funnels")).toBe("reports/conversions");
    expect(resolveLegacyRedirect("/sites/demo/realtime")).toBe("live/realtime");
    expect(resolveLegacyRedirect("/sites/demo/streams")).toBe("live/stream");
    expect(resolveLegacyRedirect("/sites/demo/builder")).toBe("dashboards");
    expect(resolveLegacyRedirect("/sites/demo/reports/audience")).toBeNull();

    expect(resolveActiveRouteId("/sites/demo/dashboards")).toBe("dashboards");
    expect(resolveActiveRouteId("/sites/demo/dashboards/new")).toBe("dashboards/edit");
    expect(resolveActiveRouteId("/sites/demo/dashboards/dash_123")).toBe("dashboards/view");
    expect(resolveActiveRouteId("/sites/demo/dashboards/dash_123/edit")).toBe("dashboards/edit");
    expect(resolveActiveRouteId("/sites/demo/reports/conversions")).toBe("reports/conversions");
    expect(resolveActiveRouteId("/sites/demo/live/stream")).toBe("live/stream");
    expect(resolveActiveRouteId("/admin")).toBe("admin");
  });
});
