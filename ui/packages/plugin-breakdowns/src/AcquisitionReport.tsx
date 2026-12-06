import { useState } from "react";
import { BreakdownTable } from "./BreakdownTable";
import { ReportShell } from "./ReportShell";
import { useBreakdownQuery } from "./useBreakdownQuery";

type AcquisitionTab = "channels" | "referrers" | "utm";

const TAB_DIMENSIONS: Record<AcquisitionTab, Array<{ value: string; label: string }>> = {
  channels: [
    { value: "channel", label: "Channel" },
    { value: "source", label: "Source" },
  ],
  referrers: [
    { value: "source", label: "Source" },
    { value: "referrer", label: "Referrer URL" },
  ],
  utm: [
    { value: "utm_source", label: "UTM Source" },
    { value: "utm_medium", label: "UTM Medium" },
    { value: "utm_campaign", label: "UTM Campaign" },
  ],
};

export function AcquisitionReportView() {
  const [tab, setTab] = useState<AcquisitionTab>("channels");
  const [dimension, setDimension] = useState("channel");
  const bd = useBreakdownQuery(dimension);

  const dimOptions = TAB_DIMENSIONS[tab];
  const dimLabel = dimOptions.find((d) => d.value === dimension)?.label ?? dimension;

  return (
    <ReportShell
      title="Acquisition"
      subtitle={`${bd.q.siteId} · ${dimLabel} (${bd.rows.length} rows)`}
      tabs={[
        { value: "channels", label: "Channels" },
        { value: "referrers", label: "Referrers & Sources" },
        { value: "utm", label: "UTM Campaigns" },
      ]}
      activeTab={tab}
      onTabChange={(next) => {
        const nextTab = next as AcquisitionTab;
        setTab(nextTab);
        const first = TAB_DIMENSIONS[nextTab][0]?.value;
        if (first) setDimension(first);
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
      <BreakdownTable
        dimensionLabel={dimLabel}
        rows={bd.rows}
        activeFilterValue={bd.activeFilterValue}
        onSelectValue={bd.toggleValue}
      />
    </ReportShell>
  );
}
