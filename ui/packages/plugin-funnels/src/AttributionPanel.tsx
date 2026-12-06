import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  toQueryRange,
  useApiClient,
  useDashboardQuery,
  type AttributionModel,
  type PluginManifest,
} from "@rotameter/plugin-sdk";
import { Button, Input, Select } from "@rotameter/ui";

const ATTRIBUTION_DIMENSIONS = [
  { value: "channel", label: "Channel" },
  { value: "source", label: "Referrer Source" },
  { value: "referrer", label: "Referrer URL" },
  { value: "utm_source", label: "UTM Source" },
  { value: "utm_medium", label: "UTM Medium" },
  { value: "utm_campaign", label: "UTM Campaign" },
  { value: "entry_page", label: "Entry Page" },
  { value: "country", label: "Country" },
];

export function AttributionPanel() {
  const api = useApiClient();
  const q = useDashboardQuery();
  const [goalEvent, setGoalEvent] = useState("purchase");
  const [revenueProp, setRevenueProp] = useState("revenue");
  const [model, setModel] = useState<AttributionModel>("first_touch");
  const [dimension, setDimension] = useState("channel");

  const { data, isPending, error } = useQuery({
    queryKey: [
      "attribution",
      q.siteId,
      q.range,
      q.from,
      q.to,
      q.filters,
      q.filter_expr,
      goalEvent,
      revenueProp,
      model,
      dimension,
    ],
    queryFn: ({ signal }) =>
      api.queryAttribution(
        q.siteId,
        {
          range: toQueryRange(q),
          goal_event: goalEvent.trim() || "pageview",
          revenue_prop: revenueProp.trim() || undefined,
          model,
          dimension,
          filters: q.filters,
          filter_expr: q.filter_expr,
          limit: 25,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: Boolean(q.siteId && goalEvent.trim()),
  });

  const maxConv = data?.rows.reduce((acc, r) => Math.max(acc, r.conversions), 0) ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
        <div className="flex items-center gap-1.5">
          <span className="text-(length:--text-xs) text-(--fg-secondary)">Goal Event</span>
          <Input
            aria-label="Goal event name"
            className="w-36"
            placeholder="purchase"
            value={goalEvent}
            onChange={(e) => setGoalEvent(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-(length:--text-xs) text-(--fg-secondary)">Revenue Prop</span>
          <Input
            aria-label="Revenue property name"
            className="w-28"
            placeholder="revenue"
            value={revenueProp}
            onChange={(e) => setRevenueProp(e.target.value)}
          />
        </div>
        <Select
          ariaLabel="Attribution dimension"
          value={dimension}
          onValueChange={setDimension}
          options={ATTRIBUTION_DIMENSIONS}
        />
        <div className="flex items-center gap-1" role="group" aria-label="Attribution model">
          <Button
            variant={model === "first_touch" ? "primary" : "secondary"}
            onClick={() => setModel("first_touch")}
          >
            First Touch
          </Button>
          <Button
            variant={model === "last_touch" ? "primary" : "secondary"}
            onClick={() => setModel("last_touch")}
          >
            Last Touch
          </Button>
        </div>
      </div>

      {isPending ? (
        <p className="text-(--fg-muted)">Evaluating attribution…</p>
      ) : error ? (
        <p className="text-(--signal-crit)">{error.message}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="rm-hairline-grid grid grid-cols-1 sm:grid-cols-3">
            <div className="bg-(--bg-surface) p-(--density-panel-pad)">
              <div className="text-(length:--text-xs) text-(--fg-muted) uppercase">
                Goal Conversions
              </div>
              <div className="rm-tabular text-(length:--text-kpi) font-semibold text-(--fg-primary)">
                {data.total_conversions.toLocaleString()}
              </div>
            </div>
            <div className="bg-(--bg-surface) p-(--density-panel-pad)">
              <div className="text-(length:--text-xs) text-(--fg-muted) uppercase">
                Converting Visitors
              </div>
              <div className="rm-tabular text-(length:--text-kpi) font-semibold text-(--fg-primary)">
                {data.total_converting_visitors.toLocaleString()}
              </div>
            </div>
            <div className="bg-(--bg-surface) p-(--density-panel-pad)">
              <div className="text-(length:--text-xs) text-(--fg-muted) uppercase">
                Attributed Revenue
              </div>
              <div className="rm-tabular text-(length:--text-kpi) font-semibold text-(--signal-ok)">
                {data.total_revenue.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </div>
            </div>
          </div>

          <div className="border border-(--border-hairline) bg-(--bg-surface) overflow-x-auto">
            <table className="w-full text-left border-collapse text-(length:--text-sm)">
              <thead>
                <tr className="border-b border-(--border-hairline) bg-(--bg-elevated) text-(length:--text-xs) uppercase text-(--fg-secondary)">
                  <th className="p-(--density-cell-pad)">{dimension}</th>
                  <th className="p-(--density-cell-pad) text-right">Conversions</th>
                  <th className="p-(--density-cell-pad) text-right">Visitors</th>
                  <th className="p-(--density-cell-pad) text-right">Share</th>
                  <th className="p-(--density-cell-pad) text-right">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-3 text-(--fg-muted)">
                      No goal conversions matched in this window.
                    </td>
                  </tr>
                ) : (
                  data.rows.map((row) => {
                    const pct = maxConv > 0 ? Math.min(100, (row.conversions / maxConv) * 100) : 0;
                    return (
                      <tr key={row.key} className="border-b border-(--border-hairline)">
                        <td className="p-(--density-cell-pad) text-(--fg-primary)">
                          <div className="relative py-0.5">
                            <div
                              aria-hidden
                              className="absolute inset-y-0 left-0 bg-(--bg-elevated)"
                              style={{ width: `${pct}%` }}
                            />
                            <span className="relative z-10 font-medium">{row.key || "(none)"}</span>
                          </div>
                        </td>
                        <td className="p-(--density-cell-pad) text-right rm-tabular">
                          {row.conversions.toLocaleString()}
                        </td>
                        <td className="p-(--density-cell-pad) text-right rm-tabular">
                          {row.converting_visitors.toLocaleString()}
                        </td>
                        <td className="p-(--density-cell-pad) text-right rm-tabular text-(--fg-secondary)">
                          {(row.conversion_share * 100).toFixed(1)}%
                        </td>
                        <td className="p-(--density-cell-pad) text-right rm-tabular text-(--fg-primary)">
                          {row.revenue.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export type AttributionPanelManifestRef = PluginManifest;
