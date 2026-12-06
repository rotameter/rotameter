import { useMemo, useState } from "react";
import { GeoChoropleth, useFilterActions, type GeoCountryDatum } from "@rotameter/plugin-sdk";
import { Button } from "@rotameter/ui";
import { BreakdownTable } from "./BreakdownTable";
import { ReportShell } from "./ReportShell";
import { useBreakdownQuery } from "./useBreakdownQuery";

type AudienceTab = "geo" | "tech";

const GEO_DIMS = [
  { value: "country", label: "Country" },
  { value: "region", label: "Region" },
];

const TECH_DIMS = [
  { value: "device", label: "Device" },
  { value: "browser", label: "Browser" },
  { value: "os", label: "Operating System" },
  { value: "viewport", label: "Viewport" },
];

export function AudienceReportView() {
  const [tab, setTab] = useState<AudienceTab>("geo");
  const [dimension, setDimension] = useState("country");
  const [geoViewMode, setGeoViewMode] = useState<"split" | "map" | "table">("split");
  const bd = useBreakdownQuery(dimension);
  const { toggleFilter } = useFilterActions();

  const dimOptions = tab === "geo" ? GEO_DIMS : TECH_DIMS;
  const dimLabel = dimOptions.find((d) => d.value === dimension)?.label ?? dimension;

  const geoRows: GeoCountryDatum[] = useMemo(
    () =>
      dimension === "country"
        ? bd.rows.map((r) => ({
            country: r.value,
            visitors: r.visitors,
            pageviews: r.pageviews,
            visits: r.visits,
          }))
        : [],
    [dimension, bd.rows],
  );

  const activeCountryFilter = useMemo(() => {
    const match = bd.q.filters.find((f) => f.dimension === "country" && f.op === "eq");
    return typeof match?.value === "string" ? match.value : null;
  }, [bd.q.filters]);

  return (
    <ReportShell
      title="Audience · Geo & Tech"
      subtitle={`${bd.q.siteId} · ${dimLabel} (${bd.rows.length} rows)`}
      tabs={[
        { value: "geo", label: "Geography" },
        { value: "tech", label: "Technology" },
      ]}
      activeTab={tab}
      onTabChange={(next) => {
        const nextTab = next as AudienceTab;
        setTab(nextTab);
        setDimension(nextTab === "geo" ? "country" : "device");
      }}
      dimension={dimension}
      dimensionOptions={dimOptions}
      onDimensionChange={setDimension}
      data={bd.data}
      compare={bd.q.compare}
      isPending={bd.isPending}
      error={bd.error}
      exporting={bd.exporting}
      exportError={bd.exportError}
      canParquetExport={bd.canParquetExport}
      onExportCsv={() => void bd.handleExportCsv()}
      onExportParquet={() => void bd.handleExportParquet()}
      hasRows={bd.rows.length > 0}
    >
      {tab === "geo" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border border-(--border-hairline) bg-(--bg-sunken) px-2.5 py-1.5">
          {dimension === "country" ? (
            <div className="flex items-center gap-1.5" role="group" aria-label="Geo view mode">
              {(["split", "map", "table"] as const).map((mode) => (
                <Button
                  key={mode}
                  variant={geoViewMode === mode ? "primary" : "secondary"}
                  onClick={() => setGeoViewMode(mode)}
                >
                  {mode === "split" ? "Split" : mode === "map" ? "Map" : "Table"}
                </Button>
              ))}
            </div>
          ) : (
            <span className="text-(length:--text-xs) text-(--fg-secondary)">
              Showing regions{activeCountryFilter ? ` in ${activeCountryFilter}` : ""}
            </span>
          )}
          <div className="flex items-center gap-2">
            {dimension === "country" && activeCountryFilter ? (
              <Button variant="secondary" onClick={() => setDimension("region")}>
                Drill down to Regions ({activeCountryFilter})
              </Button>
            ) : null}
            {dimension === "region" ? (
              <Button variant="secondary" onClick={() => setDimension("country")}>
                Back to World Map
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {dimension === "country" && geoViewMode !== "table" ? (
        <GeoChoropleth
          rows={geoRows}
          metric="visitors"
          activeCountry={activeCountryFilter}
          onSelectCountry={(iso2) => toggleFilter("country", iso2)}
        />
      ) : null}

      {dimension !== "country" || geoViewMode !== "map" ? (
        <BreakdownTable
          dimensionLabel={dimLabel}
          rows={bd.rows}
          activeFilterValue={bd.activeFilterValue}
          onSelectValue={bd.toggleValue}
        />
      ) : null}
    </ReportShell>
  );
}
