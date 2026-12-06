import type {
  AttributionModel,
  DashboardSpec,
  DashboardWidgetSpec,
  DashboardWidgetType,
  FunnelStep,
  Granularity,
  QueryFilter,
  RangePreset,
} from "@rotameter/plugin-sdk";

const DEFAULT_FUNNEL_STEPS: FunnelStep[] = [
  { label: "Landing", path_eq: "/" },
  { label: "Pricing", path_prefix: "/pricing" },
  { label: "Signup", event_name: "signup" },
];

export const DEFAULT_BUILDER_WIDGETS: DashboardWidgetSpec[] = [
  {
    id: "w_kpi_1",
    title: "Key Telemetry",
    viz_type: "kpi_strip",
    span: 2,
  },
  {
    id: "w_timeseries_2",
    title: "Traffic Trajectory",
    viz_type: "timeseries",
    span: 2,
    metric: "visitors",
  },
  {
    id: "w_breakdown_path_3",
    title: "Top Entry Pages",
    viz_type: "breakdown",
    span: 1,
    metric: "visitors",
    dimension: "path",
    limit: 8,
  },
  {
    id: "w_geo_4",
    title: "Global Geography",
    viz_type: "geo_choropleth",
    span: 1,
    metric: "visitors",
    limit: 120,
  },
];

export function defaultDashboardSpec(
  range: RangePreset = "7d",
  interval: Granularity = "day",
): DashboardSpec {
  return {
    version: 1,
    default_range: range,
    default_interval: interval,
    widgets: DEFAULT_BUILDER_WIDGETS.map((w) => ({ ...w })),
  };
}

const VALID_VIZ = new Set<DashboardWidgetType>([
  "kpi_strip",
  "timeseries",
  "breakdown",
  "geo_choropleth",
  "funnel",
  "flows",
  "attribution",
  "realtime_pulse",
]);

const VALID_RANGES = new Set<RangePreset>(["24h", "7d", "30d", "12m", "all"]);
const VALID_INTERVALS = new Set<Granularity>(["hour", "day", "month"]);

export function normalizeDashboardSpec(raw: unknown): DashboardSpec {
  if (typeof raw !== "object" || raw === null) {
    return defaultDashboardSpec();
  }
  const obj = raw as Record<string, unknown>;
  const default_range =
    typeof obj.default_range === "string" && VALID_RANGES.has(obj.default_range as RangePreset)
      ? (obj.default_range as RangePreset)
      : "7d";
  const default_interval =
    typeof obj.default_interval === "string" &&
    VALID_INTERVALS.has(obj.default_interval as Granularity)
      ? (obj.default_interval as Granularity)
      : "day";

  const rawWidgets = Array.isArray(obj.widgets) ? obj.widgets : [];
  const widgets: DashboardWidgetSpec[] = [];
  for (let i = 0; i < rawWidgets.length; i += 1) {
    const item = rawWidgets[i];
    if (typeof item !== "object" || item === null) continue;
    const w = item as Record<string, unknown>;
    const viz =
      typeof w.viz_type === "string" && VALID_VIZ.has(w.viz_type as DashboardWidgetType)
        ? (w.viz_type as DashboardWidgetType)
        : null;
    if (!viz) continue;
    widgets.push({
      id: typeof w.id === "string" && w.id.trim() ? w.id : `w_${viz}_${i + 1}`,
      title: typeof w.title === "string" && w.title.trim() ? w.title : defaultTitleForViz(viz),
      viz_type: viz,
      span: w.span === 2 ? 2 : w.span === 1 ? 1 : viz === "kpi_strip" ? 2 : 1,
      metric:
        w.metric === "visitors" || w.metric === "pageviews" || w.metric === "visits"
          ? w.metric
          : "visitors",
      dimension: typeof w.dimension === "string" ? w.dimension : undefined,
      saved_funnel_id:
        typeof w.saved_funnel_id === "string" && w.saved_funnel_id.trim()
          ? w.saved_funnel_id
          : undefined,
      steps: Array.isArray(w.steps) ? (w.steps as FunnelStep[]) : undefined,
      direction: w.direction === "forward" || w.direction === "backward" ? w.direction : undefined,
      goal_event: typeof w.goal_event === "string" ? w.goal_event : undefined,
      revenue_prop: typeof w.revenue_prop === "string" ? w.revenue_prop : undefined,
      model:
        w.model === "first_touch" || w.model === "last_touch"
          ? (w.model as AttributionModel)
          : undefined,
      limit: typeof w.limit === "number" && Number.isFinite(w.limit) ? w.limit : undefined,
    });
  }

  return {
    version: 1,
    default_range,
    default_interval,
    widgets: widgets.length > 0 ? widgets : DEFAULT_BUILDER_WIDGETS.map((w) => ({ ...w })),
  };
}

function defaultTitleForViz(vizType: DashboardWidgetType): string {
  switch (vizType) {
    case "kpi_strip":
      return "Key Telemetry";
    case "timeseries":
      return "Traffic Trajectory";
    case "breakdown":
      return "Dimension Breakdown";
    case "geo_choropleth":
      return "Global Geography";
    case "funnel":
      return "Conversion Funnel";
    case "flows":
      return "Page Transition Flows";
    case "attribution":
      return "Goal Attribution";
    case "realtime_pulse":
      return "Realtime 30m Pulse";
  }
}

export function createWidget(
  vizType: DashboardWidgetType,
  idx: number,
  dimension = "country",
): DashboardWidgetSpec {
  const id = `w_${vizType}_${idx}_${Date.now().toString(36)}`;
  switch (vizType) {
    case "kpi_strip":
      return { id, title: "Key Telemetry", viz_type: "kpi_strip", span: 2 };
    case "timeseries":
      return {
        id,
        title: "Traffic Trajectory",
        viz_type: "timeseries",
        span: 2,
        metric: "visitors",
      };
    case "breakdown":
      return {
        id,
        title: `Breakdown · ${dimension}`,
        viz_type: "breakdown",
        span: 1,
        metric: "visitors",
        dimension,
        limit: 8,
      };
    case "geo_choropleth":
      return {
        id,
        title: "Global Geography",
        viz_type: "geo_choropleth",
        span: 1,
        metric: "visitors",
        limit: 120,
      };
    case "funnel":
      return {
        id,
        title: "Conversion Funnel",
        viz_type: "funnel",
        span: 1,
        steps: DEFAULT_FUNNEL_STEPS.map((s) => ({ ...s })),
      };
    case "flows":
      return {
        id,
        title: "Page Transition Flows",
        viz_type: "flows",
        span: 1,
        direction: "forward",
        limit: 6,
      };
    case "attribution":
      return {
        id,
        title: "Goal Attribution",
        viz_type: "attribution",
        span: 1,
        goal_event: "purchase",
        revenue_prop: "revenue",
        model: "last_touch",
        dimension: "channel",
        limit: 8,
      };
    case "realtime_pulse":
      return {
        id,
        title: "Realtime 30m Pulse",
        viz_type: "realtime_pulse",
        span: 1,
      };
  }
}

export function addWidgetToSpec(spec: DashboardSpec, widget: DashboardWidgetSpec): DashboardSpec {
  return {
    ...spec,
    widgets: [...spec.widgets, widget],
  };
}

export function updateWidgetInSpec(
  spec: DashboardSpec,
  widgetId: string,
  patch: Partial<DashboardWidgetSpec>,
): DashboardSpec {
  return {
    ...spec,
    widgets: spec.widgets.map((w) => (w.id === widgetId ? { ...w, ...patch } : w)),
  };
}

export function removeWidgetFromSpec(spec: DashboardSpec, widgetId: string): DashboardSpec {
  return {
    ...spec,
    widgets: spec.widgets.filter((w) => w.id !== widgetId),
  };
}

export function moveWidgetInSpec(
  spec: DashboardSpec,
  widgetId: string,
  delta: -1 | 1,
): DashboardSpec {
  const idx = spec.widgets.findIndex((w) => w.id === widgetId);
  if (idx < 0) return spec;
  const target = idx + delta;
  if (target < 0 || target >= spec.widgets.length) return spec;
  const next = [...spec.widgets];
  const [moved] = next.splice(idx, 1);
  if (!moved) return spec;
  next.splice(target, 0, moved);
  return { ...spec, widgets: next };
}

export function toggleFilterInList(
  filters: ReadonlyArray<QueryFilter>,
  dimension: string,
  value: string,
): QueryFilter[] {
  const active = filters.some(
    (f) => f.dimension === dimension && f.op === "eq" && f.value === value,
  );
  if (active) {
    return filters.filter(
      (f) => !(f.dimension === dimension && f.op === "eq" && f.value === value),
    );
  }
  return [...filters, { dimension, op: "eq", value }];
}
