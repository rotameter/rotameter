import { cx } from "../utils";

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "animate-pulse border border-(--border-hairline) bg-(--bg-elevated) rounded-xs",
        className,
      )}
    />
  );
}

export function SkeletonCard({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "border border-(--border-hairline) bg-(--bg-surface) p-(--density-panel-pad) flex flex-col gap-2 rounded-xs",
        className,
      )}
    >
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-8 w-full" />
    </div>
  );
}

export interface SkeletonTableProps {
  rows?: number;
  className?: string;
}

export function SkeletonTable({ rows = 5, className }: SkeletonTableProps) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "border border-(--border-hairline) bg-(--bg-surface) divide-y divide-(--border-hairline) rounded-xs",
        className,
      )}
    >
      {Array.from({ length: rows }, (_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-3 p-(--density-cell-pad)">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="h-3.5 w-16" />
        </div>
      ))}
    </div>
  );
}
