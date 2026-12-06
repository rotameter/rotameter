import { baseUrl, buildAccessHeaders } from "./origin.ts";
import type {
  RotameterEnv,
  SitePolicy,
  SitePolicyOptions,
  SitePolicyProxyOptions,
} from "./types.ts";

const DEFAULT_CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300";

function buildPolicyHeaders(env: RotameterEnv, ifNoneMatch?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    ...buildAccessHeaders(env),
  };
  const ingestKey = env.ROTAMETER_INGEST_KEY?.trim();
  if (ingestKey) {
    headers.Authorization = `Bearer ${ingestKey}`;
  }
  const inm = ifNoneMatch?.trim();
  if (inm) {
    headers["If-None-Match"] = inm;
  }
  return headers;
}

function isValidPolicy(raw: unknown): raw is SitePolicy {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  const features = obj.features as Record<string, unknown> | undefined;
  return (
    typeof obj.site_id === "string" &&
    typeof obj.slug === "string" &&
    typeof obj.cookieless === "boolean" &&
    typeof obj.stores_raw_ip === "boolean" &&
    typeof obj.respect_gpc === "boolean" &&
    typeof obj.respect_dnt === "boolean" &&
    typeof obj.salt_rotation === "string" &&
    (obj.raw_retention_days === null || typeof obj.raw_retention_days === "number") &&
    Boolean(features && typeof features.heatmaps === "boolean" && typeof features.replay === "boolean")
  );
}

function unavailablePolicyResponse(): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: "policy_unavailable",
        message: "Rotameter site policy is temporarily unavailable.",
      },
    }),
    {
      status: 503,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

export async function fetchSitePolicy(
  env: RotameterEnv,
  opts: SitePolicyOptions = {},
): Promise<SitePolicy | null> {
  const upstream = env.ROTAMETER_URL?.trim();
  const site = (opts.site ?? env.ROTAMETER_SITE)?.trim();
  if (!upstream || !site) return null;

  const fetcher = opts.fetcher ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 1500;
  try {
    const res = await fetcher(`${baseUrl(upstream)}/v1/sites/${encodeURIComponent(site)}/policy`, {
      method: "GET",
      headers: buildPolicyHeaders(env),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const parsed: unknown = await res.json();
    return isValidPolicy(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function handleSitePolicyProxy(
  request: Request,
  env: RotameterEnv,
  opts: SitePolicyProxyOptions = {},
): Promise<Response> {
  const upstream = env.ROTAMETER_URL?.trim();
  const site = (opts.site ?? env.ROTAMETER_SITE)?.trim();
  if (!upstream || !site) return unavailablePolicyResponse();

  const fetcher = opts.fetcher ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 2000;
  try {
    const res = await fetcher(`${baseUrl(upstream)}/v1/sites/${encodeURIComponent(site)}/policy`, {
      method: "GET",
      headers: buildPolicyHeaders(env, request.headers.get("if-none-match")),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const etag = res.headers.get("etag");
    const cacheControl = opts.cacheControl ?? res.headers.get("cache-control") ?? DEFAULT_CACHE_CONTROL;

    if (res.status === 304) {
      const headers = new Headers({
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      });
      if (etag) headers.set("ETag", etag);
      return new Response(null, { status: 304, headers });
    }
    if (!res.ok) return unavailablePolicyResponse();

    const body = await res.text();
    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    });
    if (etag) headers.set("ETag", etag);
    return new Response(body, { status: 200, headers });
  } catch {
    return unavailablePolicyResponse();
  }
}
