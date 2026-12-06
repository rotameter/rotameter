import type { ComponentType, ReactNode } from "react";

export type NodeRole = "all" | "ingest" | "query";

export interface CapabilitiesResponse {
  topology: "single" | "cluster";
  node_role: NodeRole;
  features: {
    ui: boolean;
    arrow_export: boolean;
    oidc: boolean;
    streams: boolean;
  };
  auth_methods: string[];
  endpoints: {
    query: string;
    stream: string;
  };
  self_site_id?: string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  method: "session" | "oidc" | "bearer" | "cf_access";
  subject: string;
  scope: "read" | "admin" | "ingest";
  org_id: string;
  site_id?: string;
}

export type KeyScope = "ingest" | "read" | "admin";
export type SaltRotation = "daily" | "weekly" | "monthly";

export interface SiteResponse {
  site_id: string;
  org_id: string;
  slug: string;
  display_name: string;
  timezone: string;
  salt_rotation: SaltRotation;
  respect_gpc: boolean;
  respect_dnt: boolean;
  expose_public_policy: boolean;
  is_self_site: boolean;
  allowed_origins: string[];
  allowed_query_keys: string[];
  raw_retention_days: number | null;
  created_at: string;
  updated_at: string;
}

export interface SiteUpsertRequest {
  slug?: string;
  display_name?: string;
  timezone?: string;
  salt_rotation?: SaltRotation;
  respect_gpc?: boolean;
  respect_dnt?: boolean;
  expose_public_policy?: boolean;
  allowed_origins?: string[];
  allowed_query_keys?: string[];
  raw_retention_days?: number;
}

export interface ApiKeyMetadata {
  key_id: string;
  org_id: string;
  scope: KeyScope;
  site_id: string | null;
  key_prefix: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface CreateKeyRequest {
  scope: KeyScope;
  site?: string;
  label: string;
}

export interface CreatedApiKey {
  key_id: string;
  org_id: string;
  scope: KeyScope;
  site_id: string | null;
  key_prefix: string;
  label: string;
  token: string;
  created_at: string;
}

export interface QueryMeta {
  total_rows: number;
  query_ms: number;
  truncated_by_cardinality_cap: boolean;
  watermark_ts?: string;
  partial_nodes?: number;
  served_by_node?: string;
}

export interface KpiSummary {
  visitors: number;
  pageviews: number;
  visits: number;
  views_per_visit: number;
  bounce_rate: number;
  avg_visit_duration_ms: number;
}

export type FilterOp = "eq" | "neq" | "in" | "contains" | "prefix" | "regex";

export interface QueryFilter {
  dimension: string;
  op: FilterOp;
  value: string | string[];
}

export type FilterExpr =
  | { and: FilterExpr[] }
  | { or: FilterExpr[] }
  | { not: FilterExpr }
  | QueryFilter;

export type FunnelOrder = "ordered" | "unordered";
export type FunnelScope = "session" | "visitor";

export interface FunnelStep {
  label?: string;
  event_name?: string;
  path_eq?: string;
  path_prefix?: string;
  path_regex?: string;
}

export interface FunnelStepResult {
  index: number;
  label: string;
  entered: number;
  conversion_rate: number;
  step_conversion_rate: number;
  drop_off: number;
  drop_off_rate: number;
  median_time_from_prev_ms: number | null;
}

export interface FunnelRequest {
  range: { preset: RangePreset } | { from: string; to: string };
  steps: FunnelStep[];
  order?: FunnelOrder;
  scope?: FunnelScope;
  window_secs?: number;
  filters?: QueryFilter[];
  filter_expr?: FilterExpr;
}

export interface FunnelResponse {
  site_id: string;
  slug: string;
  timezone: string;
  window: { from: string; to: string };
  order: FunnelOrder;
  scope: FunnelScope;
  steps: FunnelStepResult[];
  overall_conversion_rate: number;
  query_ms: number;
}

export type FlowDirection = "forward" | "backward";

export interface FlowNode {
  id: string;
  step: number;
  label: string;
  sessions: number;
}

export interface FlowLink {
  source: string;
  target: string;
  step: number;
  sessions: number;
  pct_of_source: number;
}

export interface FlowRequest {
  range: { preset: RangePreset } | { from: string; to: string };
  direction?: FlowDirection;
  anchor_path?: string;
  max_steps?: number;
  top_nodes_per_step?: number;
  filters?: QueryFilter[];
  filter_expr?: FilterExpr;
}

export interface FlowResponse {
  site_id: string;
  slug: string;
  timezone: string;
  window: { from: string; to: string };
  direction: FlowDirection;
  max_steps: number;
  nodes: FlowNode[];
  links: FlowLink[];
  query_ms: number;
}

export type AttributionModel = "first_touch" | "last_touch";

export interface AttributionRow {
  key: string;
  conversions: number;
  converting_visitors: number;
  conversion_share: number;
  revenue: number;
  revenue_share: number;
}

export interface AttributionRequest {
  range: { preset: RangePreset } | { from: string; to: string };
  goal_event: string;
  goal_path_prefix?: string;
  revenue_prop?: string;
  model?: AttributionModel;
  dimension?: string;
  filters?: QueryFilter[];
  filter_expr?: FilterExpr;
  limit?: number;
}

export interface AttributionResponse {
  site_id: string;
  slug: string;
  timezone: string;
  window: { from: string; to: string };
  goal_event: string;
  model: AttributionModel;
  dimension: string;
  total_conversions: number;
  total_converting_visitors: number;
  total_revenue: number;
  rows: AttributionRow[];
  query_ms: number;
}

export interface LiveStreamEvent {
  backfill: boolean;
  ts_ms: number;
  site_id: string;
  event_kind: string;
  path: string;
  country: string;
  region: string;
  channel: string;
  device_type: string;
  browser: string;
  os: string;
  ref_host: string;
  props: Record<string, string>;
}

export type DashboardWidgetType =
  | "kpi_strip"
  | "timeseries"
  | "breakdown"
  | "geo_choropleth"
  | "funnel"
  | "flows"
  | "attribution"
  | "realtime_pulse";

export interface DashboardWidgetSpec {
  id: string;
  title: string;
  viz_type: DashboardWidgetType;
  span?: 1 | 2;
  metric?: "visitors" | "pageviews" | "visits";
  dimension?: string;
  saved_funnel_id?: string;
  steps?: FunnelStep[];
  direction?: FlowDirection;
  goal_event?: string;
  revenue_prop?: string;
  model?: AttributionModel;
  limit?: number;
}

export interface DashboardSpec {
  version: 1;
  default_range?: RangePreset;
  default_interval?: Granularity;
  widgets: DashboardWidgetSpec[];
}

export interface SavedDashboardResponse {
  dashboard_id: string;
  site_id: string;
  name: string;
  description: string;
  spec_json: DashboardSpec | Record<string, unknown>;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface DashboardCreateRequest {
  name: string;
  description?: string;
  spec_json: DashboardSpec | Record<string, unknown>;
}

export interface DashboardUpdateRequest {
  name?: string;
  description?: string;
  spec_json?: DashboardSpec | Record<string, unknown>;
}

export interface SavedFunnelSpec {
  version?: 1;
  order?: FunnelOrder;
  scope?: FunnelScope;
  window_secs?: number;
  steps: FunnelStep[];
}

export interface SavedFunnelResponse {
  funnel_id: string;
  site_id: string;
  name: string;
  description: string;
  spec_json: SavedFunnelSpec | Record<string, unknown>;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface SavedFunnelCreateRequest {
  name: string;
  description?: string;
  spec_json: SavedFunnelSpec | Record<string, unknown>;
}

export interface SavedFunnelUpdateRequest {
  name?: string;
  description?: string;
  spec_json?: SavedFunnelSpec | Record<string, unknown>;
}

export interface SavedFunnelListResponse {
  funnels: SavedFunnelResponse[];
}

export type RangePreset = "24h" | "7d" | "30d" | "12m" | "all";
export type Granularity = "hour" | "day" | "month";

export interface QueryRequest {
  site_id: string;
  range: { preset: RangePreset } | { from: string; to: string };
  granularity?: Granularity;
  metrics: string[];
  group_by?: string[];
  filters?: QueryFilter[];
  filter_expr?: FilterExpr;
  compare_previous?: boolean;
  limit?: number;
  offset?: number;
  format?: "json" | "csv";
}

export interface QueryResponse {
  site_id: string;
  slug: string;
  timezone: string;
  window: { from: string; to: string };
  summary: KpiSummary;
  previous_summary?: KpiSummary;
  timeseries: Array<{ bucket: string; visitors: number; pageviews: number; visits: number }>;
  rows: Array<{
    key: Record<string, string>;
    visitors: number;
    pageviews: number;
    visits: number;
    bounce_rate: number;
    avg_visit_duration_ms: number;
  }>;
  meta: QueryMeta;
}

export interface RealtimeResponse {
  site_id: string;
  slug: string;
  active_visitors: number;
  active_pages: Array<{ path: string; active_visitors: number }>;
  pulse: Array<{ minute: string; events: number }>;
}

export interface HealthResponse {
  status: string;
  role: NodeRole;
  version: string;
  schema_version: number;
  queue_depth: number;
  queue_capacity: number;
  queue_fill_pct: number;
  uptime_secs: number;
}

export interface DashboardQueryState {
  siteId: string;
  range: RangePreset;
  from?: string;
  to?: string;
  interval: Granularity;
  compare: boolean;
  filters: QueryFilter[];
  filter_expr?: FilterExpr;
}

export type PluginNavGroup = "overview" | "dashboards" | "reports" | "live" | "system";

export type ApiScope =
  | "read:aggregates"
  | "read:events"
  | "write:dashboards"
  | "admin:sites"
  | "admin:keys";

export interface PluginNavItem {
  id: string;
  label: string;
  path: string;
  group?: PluginNavGroup;
  order?: number;
}

export interface PluginRoute {
  id: string;
  path: string;
  component: ComponentType;
}

export interface PluginPanel {
  id: string;
  title: string;
  component: ComponentType;
}

export interface PluginVisualization {
  viz_type: string;
  label: string;
  render: ComponentType<{ data: unknown }>;
}

export interface PluginInspectorTab {
  id: string;
  label: string;
  render: ComponentType<{ row: Record<string, unknown> }>;
}

export interface PluginRowAction {
  id: string;
  label: string;
  onAction: (row: Record<string, unknown>) => void;
}

export interface PluginQueryTransform {
  id: string;
  transform: (req: QueryRequest) => QueryRequest;
}

export interface PluginExporter {
  id: string;
  label: string;
  exportData: (res: QueryResponse) => Promise<void> | void;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  required_scopes: ApiScope[];
  requires_query?: boolean;
  routes?: PluginRoute[];
  nav_items?: PluginNavItem[];
  dashboard_panels?: PluginPanel[];
  visualizations?: PluginVisualization[];
  inspector_tabs?: PluginInspectorTab[];
  row_actions?: PluginRowAction[];
  query_transforms?: PluginQueryTransform[];
  exporters?: PluginExporter[];
}

export type LazyPluginLoader = () => Promise<{ default: PluginManifest }>;

export interface TabularFallbackColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export interface ChartHostFallbackData {
  columns: TabularFallbackColumn[];
  rows: Array<Record<string, string | number>>;
  caption?: string;
}

export interface TelemetryRenderContext {
  children?: ReactNode;
}
