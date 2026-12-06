import type { FunnelOrder, FunnelScope, FunnelStep, SavedFunnelSpec } from "@rotameter/plugin-sdk";

export interface FunnelTemplate {
  id: string;
  name: string;
  description: string;
  spec: SavedFunnelSpec;
}

export const FUNNEL_TEMPLATES: ReadonlyArray<FunnelTemplate> = [
  {
    id: "saas_purchase",
    name: "SaaS Pricing to Purchase",
    description: "Landing page through pricing evaluation to completed purchase.",
    spec: {
      version: 1,
      order: "ordered",
      scope: "session",
      steps: [
        { label: "Landing", event_name: "pageview", path_eq: "/" },
        { label: "Pricing", event_name: "pageview", path_eq: "/pricing" },
        { label: "Purchase", event_name: "purchase" },
      ],
    },
  },
  {
    id: "docs_signup",
    name: "Docs to Signup",
    description: "Developer documentation entry through pricing into account signup.",
    spec: {
      version: 1,
      order: "ordered",
      scope: "visitor",
      steps: [
        { label: "Docs Entry", event_name: "pageview", path_prefix: "/docs" },
        { label: "Pricing", event_name: "pageview", path_prefix: "/pricing" },
        { label: "Signup", event_name: "signup" },
      ],
    },
  },
  {
    id: "checkout_flow",
    name: "E-commerce Checkout",
    description: "Product view through cart/checkout into purchase.",
    spec: {
      version: 1,
      order: "ordered",
      scope: "session",
      steps: [
        { label: "Catalog", event_name: "pageview", path_prefix: "/products" },
        { label: "Checkout", event_name: "pageview", path_prefix: "/checkout" },
        { label: "Purchase", event_name: "purchase" },
      ],
    },
  },
];

export const FUNNEL_SEGMENT_DIMENSIONS = [
  { value: "channel", label: "Channel" },
  { value: "device", label: "Device" },
  { value: "country", label: "Country" },
  { value: "browser", label: "Browser" },
  { value: "utm_source", label: "UTM Source" },
];

export function normalizeSavedFunnelSpec(
  raw: unknown,
): Required<Pick<SavedFunnelSpec, "order" | "scope" | "steps">> {
  const fallback = FUNNEL_TEMPLATES[0]!.spec;
  if (typeof raw !== "object" || raw === null) {
    return {
      order: fallback.order ?? "ordered",
      scope: fallback.scope ?? "session",
      steps: fallback.steps.map((s) => ({ ...s })),
    };
  }
  const obj = raw as Record<string, unknown>;
  const order: FunnelOrder = obj.order === "unordered" ? "unordered" : "ordered";
  const scope: FunnelScope = obj.scope === "visitor" ? "visitor" : "session";
  const rawSteps = Array.isArray(obj.steps) ? obj.steps : [];
  const steps: FunnelStep[] = [];
  for (const item of rawSteps) {
    if (typeof item !== "object" || item === null) continue;
    const s = item as Record<string, unknown>;
    const step: FunnelStep = {
      label: typeof s.label === "string" ? s.label : undefined,
      event_name: typeof s.event_name === "string" ? s.event_name : undefined,
      path_eq: typeof s.path_eq === "string" ? s.path_eq : undefined,
      path_prefix: typeof s.path_prefix === "string" ? s.path_prefix : undefined,
      path_regex: typeof s.path_regex === "string" ? s.path_regex : undefined,
    };
    if (step.event_name || step.path_eq || step.path_prefix || step.path_regex) {
      steps.push(step);
    }
  }
  return {
    order,
    scope,
    steps: steps.length >= 2 ? steps : fallback.steps.map((s) => ({ ...s })),
  };
}

export function formatRateDeltaPct(rateA: number, rateB: number): string {
  const diffPts = (rateA - rateB) * 100;
  if (!Number.isFinite(diffPts)) return "0.0 pp";
  const sign = diffPts >= 0 ? "+" : "";
  return `${sign}${diffPts.toFixed(1)} pp`;
}
