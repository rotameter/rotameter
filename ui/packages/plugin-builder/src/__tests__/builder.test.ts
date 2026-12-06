import { describe, expect, it } from "bun:test";
import { RotameterApiClient } from "@rotameter/plugin-sdk";
import manifest from "../index";
import {
  addWidgetToSpec,
  createWidget,
  defaultDashboardSpec,
  moveWidgetInSpec,
  normalizeDashboardSpec,
  removeWidgetFromSpec,
  toggleFilterInList,
} from "../builderModel";

describe("@rotameter/plugin-builder spec & CRUD helpers", () => {
  it("normalizes dashboard specs and ignores malformed widgets", () => {
    const normalized = normalizeDashboardSpec({
      default_range: "30d",
      default_interval: "hour",
      widgets: [
        { id: "geo1", title: "World", viz_type: "geo_choropleth", metric: "pageviews" },
        { id: "bad", viz_type: "unknown_viz" },
      ],
    });
    expect(normalized.default_range).toBe("30d");
    expect(normalized.default_interval).toBe("hour");
    expect(normalized.widgets).toHaveLength(1);
    expect(normalized.widgets[0]?.viz_type).toBe("geo_choropleth");
    expect(normalized.widgets[0]?.metric).toBe("pageviews");
  });

  it("adds, reorders, removes widgets and toggles URL filters immutably", () => {
    const base = defaultDashboardSpec("7d", "day");
    expect(base.widgets).toHaveLength(3);

    const added = addWidgetToSpec(base, createWidget("funnel", 4));
    expect(added.widgets).toHaveLength(4);
    const addedId = added.widgets[3]?.id ?? "";

    const moved = moveWidgetInSpec(added, addedId, -1);
    expect(moved.widgets[2]?.id).toBe(addedId);

    const removed = removeWidgetFromSpec(moved, addedId);
    expect(removed.widgets).toHaveLength(3);

    const f1 = toggleFilterInList([], "country", "US");
    expect(f1).toEqual([{ dimension: "country", op: "eq", value: "US" }]);
    expect(toggleFilterInList(f1, "country", "US")).toEqual([]);
  });

  it("calls saved dashboards CRUD endpoints with CSRF headers and handles 204 DELETE", async () => {
    const calls: Array<{ url: string; method: string; csrf: string | null }> = [];
    const client = new RotameterApiClient({
      query_base_url: "https://analytics.example.com",
      getCsrfToken: () => "csrf_dash",
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        const method = init?.method ?? "GET";
        calls.push({ url: String(input), method, csrf: headers.get("X-CSRF-Token") });
        if (method === "DELETE") {
          return new Response(null, { status: 204 });
        }
        return new Response(JSON.stringify({ dashboards: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch,
    });

    await client.listDashboards("demo.local");
    await client.createDashboard("demo.local", {
      name: "Exec",
      spec_json: defaultDashboardSpec(),
    });
    await client.updateDashboard("demo.local", "dash_1", { name: "Exec v2" });
    await client.deleteDashboard("demo.local", "dash_1");

    expect(calls).toEqual([
      {
        url: "https://analytics.example.com/v1/sites/demo.local/dashboards",
        method: "GET",
        csrf: null,
      },
      {
        url: "https://analytics.example.com/v1/sites/demo.local/dashboards",
        method: "POST",
        csrf: "csrf_dash",
      },
      {
        url: "https://analytics.example.com/v1/sites/demo.local/dashboards/dash_1",
        method: "PUT",
        csrf: "csrf_dash",
      },
      {
        url: "https://analytics.example.com/v1/sites/demo.local/dashboards/dash_1",
        method: "DELETE",
        csrf: "csrf_dash",
      },
    ]);
  });

  it("exports a read-scoped builder PluginManifest", () => {
    expect(manifest.id).toBe("builder");
    expect(manifest.requires_query).toBe(true);
    expect(manifest.required_scopes).toEqual(["read:aggregates"]);
    expect(manifest.routes?.map((r) => r.path)).toEqual([
      "dashboards",
      "dashboards/$dashboardId",
      "dashboards/$dashboardId/edit",
    ]);
    expect(manifest.nav_items?.[0]?.path).toBe("dashboards");
  });
});
