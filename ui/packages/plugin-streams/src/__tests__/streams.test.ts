import { describe, expect, test } from "bun:test";
import type { LiveStreamEvent } from "@rotameter/plugin-sdk";
import { computeSankeyLayout } from "../sankeyLayout";
import {
  createStreamBufferState,
  MAX_VISIBLE_STREAM_EVENTS,
  pushIncomingStreamEvent,
  resumeStreamBuffer,
} from "../streamBuffer";

function sampleEvent(idx: number): LiveStreamEvent {
  return {
    backfill: false,
    ts_ms: 1_760_000_000_000 + idx * 1000,
    site_id: "site_01",
    event_kind: "pageview",
    path: `/p/${idx}`,
    country: "US",
    region: "OR",
    channel: "Direct",
    device_type: "desktop",
    browser: "Chrome",
    os: "macOS",
    ref_host: "",
    props: {},
  };
}

describe("@rotameter/plugin-streams buffer & Sankey layout", () => {
  test("freeze-on-interact queues incoming events until resumed", () => {
    let state = createStreamBufferState();
    state = pushIncomingStreamEvent(state, sampleEvent(1), false);
    expect(state.visible).toHaveLength(1);
    expect(state.pausedQueue).toHaveLength(0);

    state = pushIncomingStreamEvent(state, sampleEvent(2), true);
    state = pushIncomingStreamEvent(state, sampleEvent(3), true);
    expect(state.visible).toHaveLength(1);
    expect(state.pausedQueue).toHaveLength(2);

    state = resumeStreamBuffer(state);
    expect(state.pausedQueue).toHaveLength(0);
    expect(state.visible.map((e) => e.path)).toEqual(["/p/3", "/p/2", "/p/1"]);

    for (let i = 4; i <= MAX_VISIBLE_STREAM_EVENTS + 25; i += 1) {
      state = pushIncomingStreamEvent(state, sampleEvent(i), false);
    }
    expect(state.visible).toHaveLength(MAX_VISIBLE_STREAM_EVENTS);
  });

  test("computes Sankey node rectangles and Bezier link ribbons", () => {
    const empty = computeSankeyLayout([], []);
    expect(empty.nodes).toHaveLength(0);
    expect(empty.links).toHaveLength(0);

    const layout = computeSankeyLayout(
      [
        { id: "0:/", step: 0, label: "/", sessions: 100 },
        { id: "1:/pricing", step: 1, label: "/pricing", sessions: 60 },
      ],
      [
        {
          source: "0:/",
          target: "1:/pricing",
          step: 0,
          sessions: 60,
          pct_of_source: 0.6,
        },
      ],
    );

    expect(layout.nodes).toHaveLength(2);
    expect(layout.links).toHaveLength(1);
    expect(layout.links[0]?.d.startsWith("M")).toBe(true);
    expect(layout.links[0]?.d).toContain(" C");
  });
});
