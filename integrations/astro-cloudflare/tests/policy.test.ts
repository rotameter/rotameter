import assert from "node:assert/strict";
import test from "node:test";
import { fetchSitePolicy, handleSitePolicyProxy } from "../src/index.ts";
import type { RotameterEnv, SitePolicy } from "../src/index.ts";

const PROD_ENV: RotameterEnv = {
  ROTAMETER_URL: "https://analytics.internal.example/",
  ROTAMETER_SITE: "colinwolff.dev",
  ROTAMETER_INGEST_KEY: "rm_ing_worker_key_123",
  CF_ACCESS_CLIENT_ID: "cf-id-1",
  CF_ACCESS_CLIENT_SECRET: "cf-secret-1",
};

const SAMPLE_POLICY: SitePolicy = {
  site_id: "site_01jb8x9k2m0000000000000000",
  slug: "colinwolff.dev",
  cookieless: true,
  stores_raw_ip: false,
  respect_gpc: true,
  respect_dnt: true,
  salt_rotation: "daily",
  raw_retention_days: 365,
  features: { heatmaps: false, replay: false },
};

test("fetchSitePolicy sends Access + Bearer headers and handles errors gracefully", async () => {
  let seenUrl = "";
  let seenHeaders: Headers | undefined;
  const policy = await fetchSitePolicy(PROD_ENV, {
    fetcher: async (input, init) => {
      seenUrl = String(input);
      seenHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify(SAMPLE_POLICY), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  assert.deepEqual(policy, SAMPLE_POLICY);
  assert.equal(seenUrl, "https://analytics.internal.example/v1/sites/colinwolff.dev/policy");
  assert.equal(seenHeaders?.get("Authorization"), "Bearer rm_ing_worker_key_123");
  assert.equal(seenHeaders?.get("CF-Access-Client-Id"), "cf-id-1");
  assert.equal(seenHeaders?.get("CF-Access-Client-Secret"), "cf-secret-1");

  const missing = await fetchSitePolicy({});
  assert.equal(missing, null);

  const down = await fetchSitePolicy(PROD_ENV, {
    fetcher: async () => new Response("error", { status: 503 }),
  });
  assert.equal(down, null);

  const thrown = await fetchSitePolicy(PROD_ENV, {
    fetcher: async () => {
      throw new Error("timeout");
    },
  });
  assert.equal(thrown, null);
});

test("handleSitePolicyProxy forwards ETag/If-None-Match, caches 200/304, and degrades to 503", async () => {
  const okRes = await handleSitePolicyProxy(
    new Request("https://colinwolff.dev/api/policy"),
    PROD_ENV,
    {
      fetcher: async () =>
        new Response(JSON.stringify(SAMPLE_POLICY), {
          status: 200,
          headers: {
            ETag: '"abc123"',
            "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
          },
        }),
    },
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("ETag"), '"abc123"');
  assert.equal(
    okRes.headers.get("Cache-Control"),
    "public, max-age=60, stale-while-revalidate=300",
  );
  assert.deepEqual(await okRes.json(), SAMPLE_POLICY);

  let forwardedInm: string | null = null;
  const notModified = await handleSitePolicyProxy(
    new Request("https://colinwolff.dev/api/policy", {
      headers: { "If-None-Match": '"abc123"' },
    }),
    PROD_ENV,
    {
      fetcher: async (_input, init) => {
        forwardedInm = new Headers(init?.headers).get("If-None-Match");
        return new Response(null, {
          status: 304,
          headers: { ETag: '"abc123"' },
        });
      },
    },
  );
  assert.equal(forwardedInm, '"abc123"');
  assert.equal(notModified.status, 304);
  assert.equal(notModified.headers.get("ETag"), '"abc123"');

  const unavail = await handleSitePolicyProxy(
    new Request("https://colinwolff.dev/api/policy"),
    {},
  );
  assert.equal(unavail.status, 503);
  assert.equal(unavail.headers.get("Cache-Control"), "no-store");
});
