import type {
  AttributionModel,
  DashboardWidgetSpec,
  FlowDirection,
  SavedFunnelResponse,
} from "@rotameter/plugin-sdk";
import { Button, Input, InstrumentFrame, SectionHeader, Select } from "@rotameter/ui";

export const INSPECTOR_DIMENSIONS = [
  { value: "path", label: "Page Path" },
  { value: "country", label: "Country" },
  { value: "channel", label: "Channel" },
  { value: "source", label: "Source" },
  { value: "device", label: "Device" },
  { value: "browser", label: "Browser" },
  { value: "event_name", label: "Event Name" },
];

export interface WidgetInspectorProps {
  widget: DashboardWidgetSpec | null;
  savedFunnels: ReadonlyArray<SavedFunnelResponse>;
  onChange: (patch: Partial<DashboardWidgetSpec>) => void;
}

export function WidgetInspector({ widget, savedFunnels, onChange }: WidgetInspectorProps) {
  if (!widget) {
    return (
      <InstrumentFrame title="Widget Inspector" subtitle="Select a panel">
        <p className="text-(length:--text-xs) text-(--fg-muted)">
          Click "Configure" on any widget in the canvas to customize its title, width span, metric,
          dimension, or bound saved funnel.
        </p>
      </InstrumentFrame>
    );
  }

  return (
    <InstrumentFrame title="Widget Inspector" subtitle={widget.viz_type} reticles>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
          <SectionHeader title="Title" className="px-0 py-0" />
          <Input
            aria-label="Widget title"
            value={widget.title}
            onChange={(e) => onChange({ title: e.target.value })}
          />
        </label>

        <div className="flex flex-col gap-1">
          <SectionHeader title="Grid Width" className="px-0 py-0" />
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Widget grid span">
            <Button
              variant={(widget.span ?? 1) === 1 ? "primary" : "secondary"}
              onClick={() => onChange({ span: 1 })}
            >
              Half (1/2)
            </Button>
            <Button
              variant={widget.span === 2 ? "primary" : "secondary"}
              onClick={() => onChange({ span: 2 })}
            >
              Full (2/2)
            </Button>
          </div>
        </div>

        {widget.viz_type === "timeseries" ||
        widget.viz_type === "breakdown" ||
        widget.viz_type === "geo_choropleth" ? (
          <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
            <SectionHeader title="Metric" className="px-0 py-0" />
            <Select<"visitors" | "pageviews" | "visits">
              ariaLabel="Widget metric"
              value={widget.metric ?? "visitors"}
              onValueChange={(metric) => onChange({ metric })}
              options={[
                { value: "visitors", label: "Visitors" },
                { value: "visits", label: "Visits" },
                { value: "pageviews", label: "Pageviews" },
              ]}
            />
          </label>
        ) : null}

        {widget.viz_type === "breakdown" || widget.viz_type === "attribution" ? (
          <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
            <SectionHeader title="Dimension" className="px-0 py-0" />
            <Select
              ariaLabel="Widget dimension"
              value={widget.dimension ?? (widget.viz_type === "attribution" ? "channel" : "path")}
              onValueChange={(dimension) => onChange({ dimension })}
              options={INSPECTOR_DIMENSIONS}
            />
          </label>
        ) : null}

        {widget.viz_type === "funnel" ? (
          <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
            <SectionHeader title="Saved Funnel Source" className="px-0 py-0" />
            <Select
              ariaLabel="Bound saved funnel"
              value={widget.saved_funnel_id ?? "__inline__"}
              onValueChange={(val) =>
                onChange({ saved_funnel_id: val === "__inline__" ? undefined : val })
              }
              options={[
                { value: "__inline__", label: "Default Inline Steps" },
                ...savedFunnels.map((f) => ({ value: f.funnel_id, label: f.name })),
              ]}
            />
          </label>
        ) : null}

        {widget.viz_type === "flows" ? (
          <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
            <SectionHeader title="Flow Direction" className="px-0 py-0" />
            <Select<FlowDirection>
              ariaLabel="Widget flow direction"
              value={widget.direction ?? "forward"}
              onValueChange={(direction) => onChange({ direction })}
              options={[
                { value: "forward", label: "Forward (Entry →)" },
                { value: "backward", label: "Backward (← Exit)" },
              ]}
            />
          </label>
        ) : null}

        {widget.viz_type === "attribution" ? (
          <>
            <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
              <SectionHeader title="Goal Event" className="px-0 py-0" />
              <Input
                aria-label="Attribution goal event"
                value={widget.goal_event ?? "purchase"}
                onChange={(e) => onChange({ goal_event: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
              <SectionHeader title="Attribution Model" className="px-0 py-0" />
              <Select<AttributionModel>
                ariaLabel="Widget attribution model"
                value={widget.model ?? "last_touch"}
                onValueChange={(model) => onChange({ model })}
                options={[
                  { value: "last_touch", label: "Last Touch" },
                  { value: "first_touch", label: "First Touch" },
                ]}
              />
            </label>
          </>
        ) : null}

        {widget.viz_type === "breakdown" ||
        widget.viz_type === "flows" ||
        widget.viz_type === "attribution" ? (
          <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
            <SectionHeader title="Row Limit" className="px-0 py-0" />
            <Input
              type="number"
              aria-label="Widget row limit"
              min={3}
              max={50}
              value={String(widget.limit ?? 8)}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100) {
                  onChange({ limit: parsed });
                }
              }}
            />
          </label>
        ) : null}
      </div>
    </InstrumentFrame>
  );
}
