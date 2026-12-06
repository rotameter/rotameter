import { describe, expect, it } from "bun:test";
import {
  decodeFilterExprParam,
  encodeFilterExprParam,
  isPluginEnabled,
  RotameterApiClient,
  summarizeFilterExpr,
  toggleLeafFilter,
  toQueryRange,
  type CapabilitiesResponse,
  type FilterExpr,
} from "../index";

describe("RotameterApiClient", () => {
  it("injects X-CSRF-Token on mutating calls and forwards AbortSignal", async () => {
    const seen: Array<{ url: string; method: string; csrf: string | null; hasSignal: boolean }> =
      [];
    const client = new RotameterApiClient({
      query_base_url: "https://analytics.example.com/",
      getCsrfToken: () => "csrf_tok_123",
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        seen.push({
          url: String(input),
          method: init?.method ?? "GET",
          csrf: headers.get("X-CSRF-Token"),
          hasSignal: Boolean(init?.signal),
        });
        return new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch,
    });

    const controller = new AbortController();
    await client.capabilities(controller.signal);
    await client.logout(controller.signal);

    expect(seen[0]).toEqual({
      url: "https://analytics.example.com/v1/capabilities",
      method: "GET",
      csrf: null,
      hasSignal: true,
    });
    expect(seen[1]).toEqual({
      url: "https://analytics.example.com/v1/auth/logout",
      method: "POST",
      csrf: "csrf_tok_123",
      hasSignal: true,
    });
  });

  it("sends deleteSite confirm=true and createKey payloads with CSRF token", async () => {
    const calls: Array<{ url: string; method: string; csrf: string | null; body: string | null }> =
      [];
    const client = new RotameterApiClient({
      query_base_url: "https://analytics.example.com",
      getCsrfToken: () => "csrf_adm",
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(input),
          method: init?.method ?? "GET",
          csrf: headers.get("X-CSRF-Token"),
          body: typeof init?.body === "string" ? init.body : null,
        });
        return new Response(JSON.stringify({ deleted: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch,
    });

    await client.deleteSite("blog.dev");
    await client.createKey({ scope: "read", site: "blog.dev", label: "ui" });

    expect(calls[0]).toEqual({
      url: "https://analytics.example.com/v1/admin/sites/blog.dev?confirm=true",
      method: "DELETE",
      csrf: "csrf_adm",
      body: null,
    });
    expect(calls[1]).toEqual({
      url: "https://analytics.example.com/v1/admin/keys",
      method: "POST",
      csrf: "csrf_adm",
      body: JSON.stringify({ scope: "read", site: "blog.dev", label: "ui" }),
    });
  });

  it("supports saved-funnels CRUD endpoints and toQueryRange helper", async () => {
    const calls: Array<{ url: string; method: string; csrf: string | null }> = [];
    const client = new RotameterApiClient({
      query_base_url: "https://analytics.example.com",
      getCsrfToken: () => "csrf_fun",
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(input),
          method: init?.method ?? "GET",
          csrf: headers.get("X-CSRF-Token"),
        });
        return new Response(JSON.stringify({ funnels: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch,
    });

    await client.listSavedFunnels("demo.local");
    await client.createSavedFunnel("demo.local", { name: "Signup", spec_json: { steps: [] } });
    await client.updateSavedFunnel("demo.local", "fun_123", { name: "Signup v2" });
    await client.deleteSavedFunnel("demo.local", "fun_123");

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "GET https://analytics.example.com/v1/sites/demo.local/saved-funnels",
      "POST https://analytics.example.com/v1/sites/demo.local/saved-funnels",
      "PUT https://analytics.example.com/v1/sites/demo.local/saved-funnels/fun_123",
      "DELETE https://analytics.example.com/v1/sites/demo.local/saved-funnels/fun_123",
    ]);
    expect(calls[1]?.csrf).toBe("csrf_fun");

    expect(toQueryRange({ range: "7d" })).toEqual({ preset: "7d" });
    expect(
      toQueryRange({ range: "7d", from: "2026-11-01T00:00:00Z", to: "2026-11-10T23:59:59Z" }),
    ).toEqual({ from: "2026-11-01T00:00:00Z", to: "2026-11-10T23:59:59Z" });
  });

  it("round-trips recursive FilterExpr AST, enforces depth caps, and toggles leaf filters", () => {
    const expr: FilterExpr = {
      not: {
        or: [
          { dimension: "country", op: "eq", value: "US" },
          { dimension: "path", op: "regex", value: "^/docs" },
        ],
      },
    };
    const encoded = encodeFilterExprParam(expr);
    expect(decodeFilterExprParam(encoded)).toEqual(expr);
    expect(summarizeFilterExpr(expr)).toBe("NOT (country eq US OR path regex ^/docs)");

    // Reject depth > 8
    let deep: FilterExpr = { dimension: "country", op: "eq", value: "US" };
    for (let i = 0; i < 9; i += 1) {
      deep = { not: deep };
    }
    expect(decodeFilterExprParam(JSON.stringify(deep))).toBeUndefined();
    expect(decodeFilterExprParam("{bad-json")).toBeUndefined();

    expect(toggleLeafFilter([], "country", "US")).toEqual([
      { dimension: "country", op: "eq", value: "US" },
    ]);
    expect(
      toggleLeafFilter([{ dimension: "country", op: "eq", value: "US" }], "country", "US"),
    ).toEqual([]);
  });
});

describe("PluginRegistry scope & role gating", () => {
  const ingestCaps: CapabilitiesResponse = {
    topology: "single",
    node_role: "ingest",
    features: { ui: true, arrow_export: false, oidc: false, streams: false },
    auth_methods: ["bearer"],
    endpoints: { query: "/v1", stream: "/v1" },
  };
  const allCaps: CapabilitiesResponse = { ...ingestCaps, node_role: "all" };

  it("gates query plugins on ingest nodes and admin plugins for read scopes", () => {
    expect(
      isPluginEnabled(
        { required_scopes: ["read:aggregates"], requires_query: true },
        ingestCaps,
        "admin",
      ),
    ).toBe(false);
    expect(
      isPluginEnabled(
        { required_scopes: ["read:aggregates"], requires_query: true },
        allCaps,
        "read",
      ),
    ).toBe(true);
    expect(
      isPluginEnabled({ required_scopes: ["admin:sites", "admin:keys"] }, allCaps, "read"),
    ).toBe(false);
    expect(
      isPluginEnabled({ required_scopes: ["admin:sites", "admin:keys"] }, allCaps, "admin"),
    ).toBe(true);
  });
});
