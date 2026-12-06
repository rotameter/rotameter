import { useEffect, useState } from "react";
import { BrandIcon } from "./BrandIcon";
import { Button } from "./Button";
import { Input } from "./Input";
import { Popover } from "./Popover";

export interface DateRangeValue<P extends string = string> {
  preset: P;
  from?: string;
  to?: string;
}

export interface DateRangePickerProps<P extends string = string> {
  value: DateRangeValue<P>;
  presets: ReadonlyArray<{ value: P; label: string }>;
  onChange: (next: DateRangeValue<P>) => void;
  ariaLabel?: string;
}

function toDateInputValue(iso?: string): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

export function DateRangePicker<P extends string = string>({
  value,
  presets,
  onChange,
  ariaLabel = "Date range",
}: DateRangePickerProps<P>) {
  const [fromInput, setFromInput] = useState(() => toDateInputValue(value.from));
  const [toInput, setToInput] = useState(() => toDateInputValue(value.to));

  useEffect(() => {
    setFromInput(toDateInputValue(value.from));
    setToInput(toDateInputValue(value.to));
  }, [value.from, value.to]);

  const isCustom = Boolean(value.from && value.to);
  const activePresetLabel = presets.find((p) => p.value === value.preset)?.label ?? value.preset;
  const triggerLabel = isCustom ? `${fromInput} → ${toInput}` : activePresetLabel;

  return (
    <Popover
      trigger={
        <Button variant="secondary" aria-label={ariaLabel} className="rm-tabular">
          <BrandIcon name="rm-range" className="text-(--fg-muted)" />
          <span>{triggerLabel}</span>
        </Button>
      }
    >
      <div className="w-72 flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-(length:--text-xs) font-semibold uppercase tracking-[0.06em] text-(--fg-muted)">
            Presets
          </span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Time range presets">
            {presets.map((p) => {
              const active = !isCustom && p.value === value.preset;
              return (
                <Button
                  key={p.value}
                  variant={active ? "primary" : "secondary"}
                  onClick={() => onChange({ preset: p.value })}
                >
                  {p.label}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-(--border-hairline) pt-2.5 flex flex-col gap-2">
          <span className="text-(length:--text-xs) font-semibold uppercase tracking-[0.06em] text-(--fg-muted)">
            Custom UTC Range
          </span>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
              <span>From</span>
              <Input
                type="date"
                aria-label="Custom range start date"
                value={fromInput}
                onChange={(e) => setFromInput(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-(length:--text-xs) text-(--fg-secondary)">
              <span>To</span>
              <Input
                type="date"
                aria-label="Custom range end date"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
              />
            </label>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            {isCustom ? (
              <Button variant="ghost" onClick={() => onChange({ preset: value.preset })}>
                Clear custom
              </Button>
            ) : (
              <span />
            )}
            <Button
              variant="primary"
              disabled={!fromInput || !toInput || fromInput > toInput}
              onClick={() =>
                onChange({
                  preset: value.preset,
                  from: `${fromInput}T00:00:00Z`,
                  to: `${toInput}T23:59:59Z`,
                })
              }
            >
              Apply Range
            </Button>
          </div>
        </div>
      </div>
    </Popover>
  );
}
