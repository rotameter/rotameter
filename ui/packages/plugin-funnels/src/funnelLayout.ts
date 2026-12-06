import type { FunnelStepResult } from "@rotameter/plugin-sdk";

export interface FunnelBarGeometry {
  step: FunnelStepResult;
  widthRatio: number;
  conversionPct: number;
  stepPct: number;
  dropOffPct: number;
}

export function buildFunnelBars(steps: ReadonlyArray<FunnelStepResult>): FunnelBarGeometry[] {
  const firstEntered = steps[0]?.entered ?? 0;
  return steps.map((step) => {
    const ratio = firstEntered > 0 ? Math.max(0, Math.min(1, step.entered / firstEntered)) : 0;
    return {
      step,
      widthRatio: ratio,
      conversionPct: step.conversion_rate * 100,
      stepPct: step.step_conversion_rate * 100,
      dropOffPct: step.drop_off_rate * 100,
    };
  });
}

export function formatTransitionMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}
