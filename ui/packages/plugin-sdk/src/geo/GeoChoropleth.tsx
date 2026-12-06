import { lazy, Suspense } from "react";
import type { GeoChoroplethProps } from "./GeoChoroplethCanvas";

const LazyGeoChoroplethCanvas = lazy(() => import("./GeoChoroplethCanvas"));

export type { GeoChoroplethProps };

export function GeoChoropleth(props: GeoChoroplethProps) {
  return (
    <Suspense
      fallback={
        <div className="border border-(--border-hairline) bg-(--bg-sunken) p-3 text-(length:--text-xs) text-(--fg-muted)">
          Loading offline world vector geometry…
        </div>
      }
    >
      <LazyGeoChoroplethCanvas {...props} />
    </Suspense>
  );
}
