import { getVisualization, type PluginManifest } from "@rotameter/plugin-sdk";
import { AcquisitionReportView } from "./AcquisitionReport";
import { AudienceReportView } from "./AudienceReport";
import { EngagementReportView } from "./EngagementReport";

const geoViz = getVisualization("geo_choropleth");

const manifest: PluginManifest = {
  id: "breakdowns",
  name: "Reports",
  version: "0.4.0",
  required_scopes: ["read:aggregates"],
  requires_query: true,
  nav_items: [
    {
      id: "reports/acquisition",
      label: "Acquisition",
      path: "reports/acquisition",
      group: "reports",
      order: 20,
    },
    {
      id: "reports/engagement",
      label: "Engagement",
      path: "reports/engagement",
      group: "reports",
      order: 22,
    },
    {
      id: "reports/audience",
      label: "Audience",
      path: "reports/audience",
      group: "reports",
      order: 28,
    },
  ],
  routes: [
    { id: "reports/acquisition", path: "reports/acquisition", component: AcquisitionReportView },
    { id: "reports/engagement", path: "reports/engagement", component: EngagementReportView },
    { id: "reports/audience", path: "reports/audience", component: AudienceReportView },
  ],
  visualizations: geoViz ? [geoViz] : undefined,
};

export default manifest;
