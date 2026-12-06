export interface RotameterEnv {
  ROTAMETER_URL?: string;
  ROTAMETER_SITE?: string;
  ROTAMETER_INGEST_KEY?: string;
  ROTAMETER_ALLOWED_ORIGINS?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
  ROTAMETER_ACCESS_CLIENT_ID?: string;
  ROTAMETER_ACCESS_CLIENT_SECRET?: string;
}

export interface CloudflareRequestCf {
  country?: string;
  region?: string;
  regionCode?: string;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export type PropValue = string | number | boolean;

export interface NormalizedBeaconPayload {
  site_id: string;
  event?: string;
  url: string;
  referrer?: string;
  viewport_width?: number;
  props?: Record<string, PropValue>;
}

export interface AllowedOriginsOptions {
  allowLocal?: boolean;
}

export interface CollectProxyOptions {
  fetcher?: typeof fetch;
  timeoutMs?: number;
  cacheControl?: string;
}

export interface EventProxyOptions {
  fetcher?: typeof fetch;
  timeoutMs?: number;
  maxBodyBytes?: number;
  allowLocal?: boolean;
}

export interface ServerHitOptions {
  event?: string;
  url?: string;
  referrer?: string;
  props?: Record<string, PropValue>;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  allowLocal?: boolean;
}

export interface SitePolicyFeatures {
  heatmaps: boolean;
  replay: boolean;
}

export interface SitePolicy {
  site_id: string;
  slug: string;
  cookieless: boolean;
  stores_raw_ip: boolean;
  respect_gpc: boolean;
  respect_dnt: boolean;
  salt_rotation: "daily" | "weekly" | "monthly";
  raw_retention_days: number | null;
  features: SitePolicyFeatures;
}

export interface SitePolicyOptions {
  site?: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

export interface SitePolicyProxyOptions extends SitePolicyOptions {
  cacheControl?: string;
}
