import { useMemo, useState, type KeyboardEvent } from "react";
import type { FlowLink, FlowNode } from "@rotameter/plugin-sdk";
import { computeSankeyLayout } from "./sankeyLayout";

export interface SankeyFlowChartProps {
  nodes: ReadonlyArray<FlowNode>;
  links: ReadonlyArray<FlowLink>;
}

export function SankeyFlowChart({ nodes, links }: SankeyFlowChartProps) {
  const layout = useMemo(() => computeSankeyLayout(nodes, links), [nodes, links]);
  const [hoveredLinkIdx, setHoveredLinkIdx] = useState<number | null>(null);
  const [lockedLinkIdx, setLockedLinkIdx] = useState<number | null>(null);

  const focusIdx = lockedLinkIdx ?? hoveredLinkIdx ?? (layout.links.length > 0 ? 0 : null);
  const focusRibbon = focusIdx !== null ? (layout.links[focusIdx] ?? null) : null;
  const popoverIdx = lockedLinkIdx ?? hoveredLinkIdx;
  const popoverRibbon = popoverIdx !== null ? (layout.links[popoverIdx] ?? null) : null;

  const handleKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "Escape") {
      setLockedLinkIdx(null);
      setHoveredLinkIdx(null);
      return;
    }
    if (layout.links.length === 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      setLockedLinkIdx(focusIdx === null ? 0 : (focusIdx + 1) % layout.links.length);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      setLockedLinkIdx(
        focusIdx === null ? 0 : (focusIdx - 1 + layout.links.length) % layout.links.length,
      );
    } else if ((e.key === "Enter" || e.key === " ") && focusIdx !== null) {
      e.preventDefault();
      setLockedLinkIdx((curr) => (curr === focusIdx ? null : focusIdx));
    }
  };

  if (layout.nodes.length === 0) {
    return (
      <p className="text-(length:--text-sm) text-(--fg-muted)">
        No page-transition flows recorded in the selected window.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Pinned Hybrid Readout HUD Strip (SPEC-UI.md Section 6.4) */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border border-(--border-hairline) bg-(--bg-sunken) px-2.5 py-1.5 text-(length:--text-xs)"
        aria-live="polite"
      >
        <div className="rm-tabular text-(--fg-primary)">
          {focusRibbon ? (
            <span>
              <strong>{focusRibbon.link.source}</strong> →{" "}
              <strong>{focusRibbon.link.target}</strong> · Sessions:{" "}
              <strong>{focusRibbon.link.sessions.toLocaleString()}</strong> (
              {(focusRibbon.link.pct_of_source * 100).toFixed(1)}% of source)
            </span>
          ) : (
            <span>{layout.nodes.length} path nodes</span>
          )}
        </div>
        <div className="text-(--fg-muted)">
          {lockedLinkIdx !== null ? (
            <button
              type="button"
              onClick={() => setLockedLinkIdx(null)}
              className="border border-(--border-hairline) bg-(--bg-surface) px-1.5 py-0.5 text-(length:--text-xs) text-(--fg-primary)"
            >
              Locked · Esc
            </button>
          ) : (
            <span>Click flow ribbon to lock · Arrows scrub</span>
          )}
        </div>
      </div>

      {/* Owned SVG Sankey Diagram */}
      <div className="relative border border-(--border-hairline) bg-(--bg-surface) p-2">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="block w-full h-auto select-none outline-none"
          role="img"
          tabIndex={0}
          aria-label={`Page transition user flow across ${layout.nodes.length} nodes and ${layout.links.length} transitions`}
          onKeyDown={handleKeyDown}
          onMouseLeave={() => setHoveredLinkIdx(null)}
        >
          {layout.links.map((item, idx) => {
            const active = hoveredLinkIdx === idx || lockedLinkIdx === idx;
            return (
              <path
                key={`${item.link.source}->${item.link.target}`}
                d={item.d}
                fill="none"
                stroke={active ? "var(--fg-primary)" : item.colorVar}
                strokeWidth={item.strokeWidth}
                strokeOpacity={active ? 0.75 : 0.35}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredLinkIdx(idx)}
                onClick={() => setLockedLinkIdx((curr) => (curr === idx ? null : idx))}
              />
            );
          })}

          {layout.nodes.map((rect) => (
            <g key={rect.node.id}>
              <rect
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.height}
                fill={rect.colorVar}
                stroke="var(--border-strong)"
                strokeWidth={1}
              />
              <text
                x={rect.x + rect.width + 6}
                y={rect.y + Math.min(rect.height / 2 + 4, 14)}
                fill="var(--fg-primary)"
                fontSize={11}
                fontWeight={600}
              >
                {rect.node.label.slice(0, 20)} ({rect.node.sessions})
              </text>
            </g>
          ))}
        </svg>

        {popoverRibbon ? (
          <div
            className="pointer-events-none absolute border border-(--border-strong) bg-(--bg-surface) px-2 py-1 text-(length:--text-xs) text-(--fg-primary)"
            style={{
              left: `${Math.min(78, Math.max(8, (popoverRibbon.midX / layout.width) * 100))}%`,
              top: `${Math.min(80, Math.max(8, (popoverRibbon.midY / layout.height) * 100))}%`,
              transform: "translate(-50%, -110%)",
            }}
          >
            <div className="font-semibold whitespace-nowrap">
              {popoverRibbon.link.source} → {popoverRibbon.link.target}
            </div>
            <div className="rm-tabular text-(--fg-secondary) whitespace-nowrap">
              {popoverRibbon.link.sessions.toLocaleString()} sessions (
              {(popoverRibbon.link.pct_of_source * 100).toFixed(1)}%)
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
