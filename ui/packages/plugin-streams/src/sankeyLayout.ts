import type { FlowLink, FlowNode } from "@rotameter/plugin-sdk";

export const SANKEY_SERIES_VARS = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--series-5)",
  "var(--series-6)",
] as const;

export interface SankeyNodeRect {
  node: FlowNode;
  x: number;
  y: number;
  width: number;
  height: number;
  colorVar: string;
}

export interface SankeyLinkRibbon {
  link: FlowLink;
  d: string;
  strokeWidth: number;
  midX: number;
  midY: number;
  colorVar: string;
}

export interface SankeyLayoutResult {
  width: number;
  height: number;
  nodes: SankeyNodeRect[];
  links: SankeyLinkRibbon[];
}

export function computeSankeyLayout(
  rawNodes: ReadonlyArray<FlowNode>,
  rawLinks: ReadonlyArray<FlowLink>,
  width = 880,
  height = 380,
): SankeyLayoutResult {
  if (rawNodes.length === 0) {
    return { width, height, nodes: [], links: [] };
  }

  const maxStep = rawNodes.reduce((acc, n) => Math.max(acc, n.step), 0);
  const cols = maxStep + 1;
  const padX = 20;
  const padY = 24;
  const nodeW = 18;
  const availH = Math.max(120, height - padY * 2);
  const colSpan = cols > 1 ? (width - padX * 2 - nodeW) / (cols - 1) : 0;

  const byStep = new Map<number, FlowNode[]>();
  for (const n of rawNodes) {
    const list = byStep.get(n.step) ?? [];
    list.push(n);
    byStep.set(n.step, list);
  }

  const maxColTotal = Math.max(
    1,
    ...[...byStep.values()].map((list) => list.reduce((s, n) => s + n.sessions, 0)),
  );

  const nodeMap = new Map<string, SankeyNodeRect>();
  const outNodes: SankeyNodeRect[] = [];

  for (const [step, list] of byStep.entries()) {
    const sorted = [...list].sort((a, b) => b.sessions - a.sessions);
    const gap = sorted.length > 1 ? Math.min(12, Math.max(4, availH / (sorted.length * 4))) : 0;
    const totalGaps = gap * Math.max(0, sorted.length - 1);
    const usableH = Math.max(40, availH - totalGaps);
    let cursorY = padY;
    const x = padX + step * colSpan;

    sorted.forEach((node, idx) => {
      const h = Math.max(10, (node.sessions / maxColTotal) * usableH);
      const rect: SankeyNodeRect = {
        node,
        x,
        y: cursorY,
        width: nodeW,
        height: h,
        colorVar: SANKEY_SERIES_VARS[idx % SANKEY_SERIES_VARS.length] ?? SANKEY_SERIES_VARS[0],
      };
      outNodes.push(rect);
      nodeMap.set(node.id, rect);
      cursorY += h + gap;
    });
  }

  const srcOffsets = new Map<string, number>();
  const dstOffsets = new Map<string, number>();
  const outLinks: SankeyLinkRibbon[] = [];

  const sortedLinks = [...rawLinks].sort((a, b) => b.sessions - a.sessions);
  for (const link of sortedLinks) {
    const src = nodeMap.get(link.source);
    const dst = nodeMap.get(link.target);
    if (!src || !dst) continue;

    const srcRatio = src.node.sessions > 0 ? link.sessions / src.node.sessions : 0;
    const dstRatio = dst.node.sessions > 0 ? link.sessions / dst.node.sessions : 0;
    const strokeW = Math.max(2, Math.min(src.height, dst.height, src.height * srcRatio));

    const srcOff = srcOffsets.get(link.source) ?? 0;
    const dstOff = dstOffsets.get(link.target) ?? 0;
    const sy = Math.min(src.y + src.height - strokeW / 2, src.y + srcOff + strokeW / 2);
    const ty = Math.min(dst.y + dst.height - strokeW / 2, dst.y + dstOff + strokeW / 2);

    srcOffsets.set(link.source, srcOff + src.height * srcRatio);
    dstOffsets.set(link.target, dstOff + dst.height * dstRatio);

    const sx = src.x + src.width;
    const tx = dst.x;
    const mx = (sx + tx) / 2;
    const d = `M${sx.toFixed(1)},${sy.toFixed(1)} C${mx.toFixed(1)},${sy.toFixed(1)} ${mx.toFixed(1)},${ty.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`;
    outLinks.push({
      link,
      d,
      strokeWidth: strokeW,
      midX: mx,
      midY: (sy + ty) / 2,
      colorVar: src.colorVar,
    });
  }

  return { width, height, nodes: outNodes, links: outLinks };
}
