import type { ReactNode } from "react";
import { cx } from "../utils";

export interface SectionHeaderProps {
  title: string;
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({ title, action, className }: SectionHeaderProps) {
  return (
    <div className={cx("flex items-center justify-between gap-2 px-2 py-1", className)}>
      <span className="text-(length:--text-xs) font-semibold uppercase tracking-[0.08em] text-(--fg-muted) truncate">
        {title}
      </span>
      {action}
    </div>
  );
}
