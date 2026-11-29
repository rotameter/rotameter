import type { RealtimeResponse } from "@rotameter/plugin-sdk";

export interface PulseBar {
  minute: string;
  label: string;
  events: number;
  ratio: number;
}

export function formatMinuteLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export function computePulseDeltaPct(
  events: number,
  avgEvents: number,
): {
  label: string;
  tone: "ok" | "crit" | "muted";
} | null {
  if (!Number.isFinite(avgEvents)) return null;
  if (avgEvents === 0) {
    if (events === 0) return { label: "0.0%", tone: "muted" };
    return { label: "+100.0%", tone: "ok" };
  }
  const pct = ((events - avgEvents) / avgEvents) * 100;
  if (Math.abs(pct) < 0.05) return { label: "0.0%", tone: "muted" };
  return {
    label: `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`,
    tone: pct > 0 ? "ok" : "crit",
  };
}

export function normalizePulseBars(pulse: RealtimeResponse["pulse"]): {
  bars: PulseBar[];
  maxEvents: number;
  totalEvents: number;
  avgEvents: number;
  peakIdx: number;
} {
  let maxEvents = 0;
  let totalEvents = 0;
  let peakIdx = -1;
  for (let i = 0; i < pulse.length; i += 1) {
    const pt = pulse[i];
    if (!pt) continue;
    if (pt.events > maxEvents || peakIdx === -1) {
      maxEvents = pt.events;
      peakIdx = i;
    }
    totalEvents += pt.events;
  }
  const avgEvents = pulse.length > 0 ? totalEvents / pulse.length : 0;
  const bars: PulseBar[] = pulse.map((pt) => ({
    minute: pt.minute,
    label: formatMinuteLabel(pt.minute),
    events: pt.events,
    ratio: maxEvents > 0 ? pt.events / maxEvents : 0,
  }));
  return { bars, maxEvents, totalEvents, avgEvents, peakIdx };
}
