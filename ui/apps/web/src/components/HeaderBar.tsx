import {
  summarizeFilterExpr,
  useAuth,
  useCapabilities,
  useDashboardQuery,
  useFilterActions,
  useTelemetryMeta,
  useUpdateQuery,
  type Granularity,
  type RangePreset,
  type SiteResponse,
} from "@rotameter/plugin-sdk";
import {
  BrandIcon,
  Button,
  DateRangePicker,
  FilterAstBuilder,
  FilterChip,
  Input,
  Popover,
  Select,
} from "@rotameter/ui";
import type { DensityPreference, ThemePreference, UiPreferences } from "../preferences";
import { defaultIntervalForRange, parseFiltersParam } from "../searchParams";

const RANGE_OPTIONS: Array<{ value: RangePreset; label: string }> = [
  { value: "24h", label: "24H" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "12m", label: "12M" },
  { value: "all", label: "ALL" },
];

const INTERVAL_OPTIONS: Array<{ value: Granularity; label: string }> = [
  { value: "hour", label: "1h" },
  { value: "day", label: "1d" },
  { value: "month", label: "1m" },
];

export interface HeaderBarProps {
  sites: SiteResponse[];
  prefs: UiPreferences;
  filterInput: string;
  onFilterInputChange: (next: string) => void;
  onSelectSite: (siteId: string) => void;
  onChangePrefs: (next: UiPreferences) => void;
  onOpenPalette: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  sites,
  prefs,
  filterInput,
  onFilterInputChange,
  onSelectSite,
  onChangePrefs,
  onOpenPalette,
  onLogout,
}: HeaderBarProps) {
  const caps = useCapabilities();
  const auth = useAuth();
  const q = useDashboardQuery();
  const updateQuery = useUpdateQuery();
  const { addFilter, removeFilterAt, setFilterExpr, clearFilters } = useFilterActions();
  const meta = useTelemetryMeta();

  const telemetryLabel = meta?.partial_nodes
    ? `CLUSTER · PARTIAL (${meta.partial_nodes})`
    : `${caps.topology.toUpperCase()}-NODE · ${meta ? `${meta.query_ms.toFixed(1)}ms` : caps.node_role}`;

  return (
    <header className="border-b border-(--border-hairline) bg-(--bg-surface)">
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            aria-label={prefs.sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => onChangePrefs({ ...prefs, sidebarCollapsed: !prefs.sidebarCollapsed })}
          >
            ☰
          </Button>
          <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.08em] text-(length:--text-sm)">
            <BrandIcon name="rm-logo" className="w-5 h-5 text-(--accent-primary)" />
            <span>ROTAMETER</span>
          </span>
          {auth.scope === "admin" && sites.length > 0 ? (
            <Select
              ariaLabel="Active site"
              value={q.siteId}
              onValueChange={onSelectSite}
              options={sites.map((s) => ({ value: s.slug, label: s.slug }))}
            />
          ) : (
            <span className="rm-tabular border border-(--border-hairline) bg-(--bg-elevated) px-2 py-1 text-(length:--text-xs) rounded-xs">
              {q.siteId}
            </span>
          )}
          <DateRangePicker<RangePreset>
            ariaLabel="Time range"
            value={{ preset: q.range, from: q.from, to: q.to }}
            presets={RANGE_OPTIONS}
            onChange={(next) =>
              updateQuery(
                {
                  range: next.preset,
                  from: next.from,
                  to: next.to,
                  interval: next.from ? q.interval : defaultIntervalForRange(next.preset),
                },
                { mode: "push" },
              )
            }
          />
          <Select
            ariaLabel="Bucket interval"
            value={q.interval}
            onValueChange={(interval) => updateQuery({ interval }, { mode: "push" })}
            options={INTERVAL_OPTIONS}
          />
          <Button
            variant={q.compare ? "primary" : "secondary"}
            aria-pressed={q.compare}
            onClick={() => updateQuery({ compare: !q.compare }, { mode: "push" })}
          >
            Compare
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            aria-label="Open command palette"
            onClick={onOpenPalette}
            className="rm-tabular"
          >
            <span>Search</span>
            <span className="border border-(--border-hairline) bg-(--bg-elevated) px-1 text-(length:--text-xs) text-(--fg-muted) rounded-xs">
              ⌘K
            </span>
          </Button>
          <span
            className="rm-tabular border border-(--border-hairline) bg-(--bg-elevated) px-2 py-1 text-(length:--text-xs) text-(--fg-secondary) rounded-xs"
            title="Node topology & query latency"
          >
            {telemetryLabel}
          </span>
          <Popover
            trigger={
              <Button variant="secondary" aria-label="Preferences and account">
                <BrandIcon name="rm-control" />
                <span className="rm-tabular">{auth.subject}</span>
              </Button>
            }
          >
            <div className="w-64 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
                  Theme
                </span>
                <Select<ThemePreference>
                  ariaLabel="Theme"
                  value={prefs.theme}
                  onValueChange={(theme) => onChangePrefs({ ...prefs, theme })}
                  options={[
                    { value: "system", label: "System" },
                    { value: "light", label: "Light (Vellum)" },
                    { value: "dark", label: "Dark (Avionics)" },
                  ]}
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted)">
                  Density
                </span>
                <Select<DensityPreference>
                  ariaLabel="Density"
                  value={prefs.density}
                  onValueChange={(density) => onChangePrefs({ ...prefs, density })}
                  options={[
                    { value: "compact", label: "Compact" },
                    { value: "standard", label: "Standard" },
                    { value: "comfortable", label: "Comfortable" },
                  ]}
                />
              </div>
              <div className="border-t border-(--border-hairline) pt-2 flex items-center justify-between gap-2">
                <span className="rm-tabular text-(length:--text-xs) text-(--fg-muted)">
                  Scope: {auth.scope}
                </span>
                <Button variant="ghost" onClick={onLogout}>
                  Sign out
                </Button>
              </div>
            </div>
          </Popover>
        </div>
      </div>

      <div className="border-t border-(--border-hairline) bg-(--bg-sunken) px-3 py-1.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-(length:--text-xs) font-semibold uppercase tracking-[0.06em] text-(--fg-muted)">
          <BrandIcon name="rm-filter" />
          <span>Filters</span>
        </span>
        {q.filters.map((f, idx) => (
          <FilterChip
            key={`${f.dimension}-${f.op}-${idx}`}
            label={f.dimension}
            operator={f.op}
            value={Array.isArray(f.value) ? f.value.join("|") : f.value}
            onRemove={() => removeFilterAt(idx)}
          />
        ))}
        {q.filter_expr ? (
          <FilterChip
            label="AST"
            operator="·"
            value={summarizeFilterExpr(q.filter_expr)}
            onRemove={() => setFilterExpr(undefined)}
          />
        ) : null}
        <FilterAstBuilder
          activeExpr={q.filter_expr}
          onAddLeaf={(leaf) => addFilter(leaf)}
          onApplyExpr={(expr) => setFilterExpr(expr)}
          onApplyRawFlat={(raw) => {
            onFilterInputChange(raw);
            updateQuery({ filters: parseFiltersParam(raw) }, { mode: "push" });
          }}
        />
        <Input
          aria-label="Filter expression"
          placeholder="country:US,path:/blog/*"
          value={filterInput}
          className="w-44"
          onChange={(e) => {
            const raw = e.target.value;
            onFilterInputChange(raw);
            updateQuery({ filters: parseFiltersParam(raw) }, { mode: "replace" });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              updateQuery({ filters: parseFiltersParam(filterInput) }, { mode: "push" });
            }
          }}
        />
        {q.filters.length > 0 || q.filter_expr ? (
          <Button
            variant="ghost"
            onClick={() => {
              onFilterInputChange("");
              clearFilters();
            }}
          >
            Clear all
          </Button>
        ) : null}
      </div>
    </header>
  );
}
