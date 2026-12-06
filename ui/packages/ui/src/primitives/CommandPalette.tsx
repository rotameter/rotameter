import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { useEffect, useMemo, useState } from "react";
import { cx } from "../utils";
import { BrandIcon, type BrandIconName } from "./BrandIcon";
import { Input } from "./Input";

export interface CommandPaletteItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  keywords?: string;
  icon?: BrandIconName;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: ReadonlyArray<CommandPaletteItem>;
  placeholder?: string;
}

export function filterPaletteItems(
  items: ReadonlyArray<CommandPaletteItem>,
  query: string,
): CommandPaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) => {
    const hay =
      `${item.group} ${item.label} ${item.subtitle ?? ""} ${item.keywords ?? ""}`.toLowerCase();
    return hay.includes(q);
  });
}

export function CommandPalette({
  open,
  onOpenChange,
  items,
  placeholder = "Jump to report, dashboard, funnel, site, or action…",
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => filterPaletteItems(items, query), [items, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const selectItem = (item: CommandPaletteItem | undefined) => {
    if (!item) return;
    onOpenChange(false);
    item.onSelect();
  };

  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-(--bg-sunken)/80" />
        <BaseDialog.Popup className="fixed left-1/2 top-20 z-50 w-[min(92vw,580px)] -translate-x-1/2 border border-(--border-strong) bg-(--bg-surface) rounded-sm overflow-hidden">
          <div className="border-b border-(--border-hairline) p-2.5 flex items-center gap-2 bg-(--bg-elevated)">
            <BaseDialog.Title className="sr-only">Command Palette</BaseDialog.Title>
            <Input
              autoFocus
              aria-label="Command palette search"
              placeholder={placeholder}
              value={query}
              className="w-full"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((idx) =>
                    filtered.length === 0 ? 0 : (idx + 1) % filtered.length,
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((idx) =>
                    filtered.length === 0 ? 0 : (idx - 1 + filtered.length) % filtered.length,
                  );
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  selectItem(filtered[activeIndex]);
                }
              }}
            />
            <span className="rm-tabular border border-(--border-hairline) bg-(--bg-surface) px-1.5 py-0.5 text-(length:--text-xs) text-(--fg-muted) rounded-xs">
              ESC
            </span>
          </div>

          <div
            role="listbox"
            aria-label="Command results"
            className="max-h-80 overflow-y-auto p-1.5"
          >
            {filtered.length === 0 ? (
              <p className="p-4 text-center text-(length:--text-xs) text-(--fg-muted)">
                No matching commands.
              </p>
            ) : (
              filtered.map((item, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem(item)}
                    className={cx(
                      "w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left rounded-xs cursor-pointer",
                      active
                        ? "bg-(--bg-elevated) text-(--fg-primary) border-l-2 border-(--accent-primary)"
                        : "text-(--fg-secondary) hover:bg-(--bg-elevated)",
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <BrandIcon name={item.icon ?? "rm-range"} className="text-(--fg-muted)" />
                      <span className="text-(length:--text-sm) font-medium truncate">
                        {item.label}
                      </span>
                      {item.subtitle ? (
                        <span className="text-(length:--text-xs) text-(--fg-muted) truncate">
                          {item.subtitle}
                        </span>
                      ) : null}
                    </span>
                    <span className="rm-tabular text-(length:--text-xs) uppercase tracking-[0.06em] text-(--fg-muted) shrink-0">
                      {item.group}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
