import type { ReactNode } from "react";
import { cx } from "../utils";
import { BrandIcon, type BrandIconName } from "./BrandIcon";

export interface EmptyStateProps {
  icon?: BrandIconName;
  title: string;
  description: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon = "rm-range",
  title,
  description,
  action,
  secondaryAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cx(
        "border border-(--border-hairline) bg-(--bg-sunken) p-6 flex flex-col items-center text-center gap-2.5 rounded-xs",
        className,
      )}
    >
      <div className="w-9 h-9 flex items-center justify-center border border-(--border-hairline) bg-(--bg-surface) text-(--fg-muted) rounded-xs">
        <BrandIcon name={icon} />
      </div>
      <h3 className="text-(length:--text-sm) font-semibold text-(--fg-primary)">{title}</h3>
      <p className="max-w-md text-(length:--text-xs) text-(--fg-secondary)">{description}</p>
      {action || secondaryAction ? (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
