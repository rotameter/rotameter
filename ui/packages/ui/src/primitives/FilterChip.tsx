import { cx } from "../utils";

export interface FilterChipProps {
  label: string;
  value: string;
  operator?: string;
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
}

export function FilterChip({
  label,
  value,
  operator = "=",
  onClick,
  onRemove,
  className,
}: FilterChipProps) {
  return (
    <span
      className={cx(
        "inline-flex items-center border border-(--border-strong) bg-(--bg-elevated) text-(length:--text-xs) text-(--fg-primary) rounded-xs overflow-hidden",
        className,
      )}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="inline-flex items-center gap-1 px-2 min-h-6 hover:bg-(--bg-surface) cursor-pointer"
        >
          <span className="text-(--fg-muted)">{label}</span>
          <span className="rm-tabular text-(--accent-primary)">{operator}</span>
          <span className="rm-tabular font-medium">{value}</span>
        </button>
      ) : (
        <span className="inline-flex items-center gap-1 px-2 min-h-6">
          <span className="text-(--fg-muted)">{label}</span>
          <span className="rm-tabular text-(--accent-primary)">{operator}</span>
          <span className="rm-tabular font-medium">{value}</span>
        </span>
      )}
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove filter ${label} ${operator} ${value}`}
          onClick={onRemove}
          className="px-1.5 min-h-6 min-w-6 border-l border-(--border-hairline) text-(--fg-muted) hover:text-(--signal-crit) hover:bg-(--bg-surface) cursor-pointer"
        >
          ×
        </button>
      ) : null}
    </span>
  );
}
