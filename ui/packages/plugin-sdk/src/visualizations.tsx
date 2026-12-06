import { GeoChoropleth } from "./geo/GeoChoropleth";
import type { GeoCountryDatum } from "./geo/topoDecode";
import type { PluginVisualization } from "./types";

export interface GeoChoroplethVizPayload {
  rows: ReadonlyArray<GeoCountryDatum>;
  metric?: "visitors" | "pageviews" | "visits";
  activeCountry?: string | null;
  onSelectCountry?: (iso2: string) => void;
  title?: string;
}

function isGeoPayload(data: unknown): data is GeoChoroplethVizPayload {
  return (
    typeof data === "object" && data !== null && Array.isArray((data as { rows?: unknown }).rows)
  );
}

function GeoChoroplethViz({ data }: { data: unknown }) {
  if (Array.isArray(data)) {
    return <GeoChoropleth rows={data as GeoCountryDatum[]} />;
  }
  if (isGeoPayload(data)) {
    return (
      <GeoChoropleth
        rows={data.rows}
        metric={data.metric}
        activeCountry={data.activeCountry}
        onSelectCountry={data.onSelectCountry}
        title={data.title}
      />
    );
  }
  return (
    <p className="text-(length:--text-xs) text-(--fg-muted)">
      Unsupported data shape for geo_choropleth visualization.
    </p>
  );
}

const visualizationRegistry = new Map<string, PluginVisualization>([
  [
    "geo_choropleth",
    {
      viz_type: "geo_choropleth",
      label: "World Geo Choropleth",
      render: GeoChoroplethViz,
    },
  ],
]);

export function registerVisualization(viz: PluginVisualization): void {
  visualizationRegistry.set(viz.viz_type, viz);
}

export function getVisualization(vizType: string): PluginVisualization | undefined {
  return visualizationRegistry.get(vizType);
}

export function listVisualizations(): PluginVisualization[] {
  return [...visualizationRegistry.values()];
}
