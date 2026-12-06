import { describe, expect, test } from "bun:test";
import { buildFunnelBars, formatTransitionMs } from "../funnelLayout";
import { formatRateDeltaPct, FUNNEL_TEMPLATES, normalizeSavedFunnelSpec } from "../funnelModel";

describe("@rotameter/plugin-funnels layout helpers", () => {
  test("computes normalized bar ratios and percentage metrics", () => {
    const bars = buildFunnelBars([
      {
        index: 0,
        label: "Landing",
        entered: 200,
        conversion_rate: 1.0,
        step_conversion_rate: 1.0,
        drop_off: 0,
        drop_off_rate: 0,
        median_time_from_prev_ms: null,
      },
      {
        index: 1,
        label: "Checkout",
        entered: 50,
        conversion_rate: 0.25,
        step_conversion_rate: 0.25,
        drop_off: 150,
        drop_off_rate: 0.75,
        median_time_from_prev_ms: 92_000,
      },
    ]);

    expect(bars[0]?.widthRatio).toBe(1);
    expect(bars[1]?.widthRatio).toBe(0.25);
    expect(bars[1]?.conversionPct).toBe(25);
    expect(bars[1]?.dropOffPct).toBe(75);
  });

  test("formats transition latencies cleanly", () => {
    expect(formatTransitionMs(null)).toBe("—");
    expect(formatTransitionMs(420)).toBe("420 ms");
    expect(formatTransitionMs(12_000)).toBe("12s");
    expect(formatTransitionMs(92_000)).toBe("1m 32s");
  });

  test("normalizes saved funnel specs, templates, and rate delta percentages", () => {
    expect(FUNNEL_TEMPLATES.length).toBeGreaterThanOrEqual(3);
    const norm = normalizeSavedFunnelSpec({
      order: "unordered",
      scope: "visitor",
      steps: [
        { label: "Docs", path_prefix: "/docs" },
        { label: "Signup", event_name: "signup", path_regex: "^/welcome" },
      ],
    });
    expect(norm.order).toBe("unordered");
    expect(norm.scope).toBe("visitor");
    expect(norm.steps).toHaveLength(2);
    expect(norm.steps[1]?.path_regex).toBe("^/welcome");
    expect(formatRateDeltaPct(0.25, 0.2)).toBe("+5.0 pp");
    expect(formatRateDeltaPct(0.12, 0.2)).toBe("-8.0 pp");
  });
});
