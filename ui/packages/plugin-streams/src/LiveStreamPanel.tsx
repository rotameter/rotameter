import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useApiClient,
  useCapabilities,
  useDashboardQuery,
  type LiveStreamEvent,
} from "@rotameter/plugin-sdk";
import { Button, Input } from "@rotameter/ui";
import {
  createStreamBufferState,
  pushIncomingStreamEvent,
  resumeStreamBuffer,
} from "./streamBuffer";

export function LiveStreamPanel() {
  const api = useApiClient();
  const caps = useCapabilities();
  const q = useDashboardQuery();

  const [buffer, setBuffer] = useState(createStreamBufferState);
  const [manualPaused, setManualPaused] = useState(false);
  const [hoverFrozen, setHoverFrozen] = useState(false);
  const [status, setStatus] = useState<"connecting" | "live" | "error">("connecting");
  const [droppedCount, setDroppedCount] = useState(0);
  const [filterText, setFilterText] = useState("");

  const frozen = manualPaused || hoverFrozen;
  const frozenRef = useRef(frozen);
  frozenRef.current = frozen;

  useEffect(() => {
    if (!caps.features.streams || !q.siteId) return;
    setBuffer(createStreamBufferState());
    setStatus("connecting");
    setDroppedCount(0);

    const es = new EventSource(api.streamUrl(q.siteId, 25), { withCredentials: true });
    es.addEventListener("ready", () => {
      setStatus("live");
    });
    es.addEventListener("event", (msg) => {
      try {
        const parsed = JSON.parse((msg as MessageEvent<string>).data) as LiveStreamEvent;
        setBuffer((curr) => pushIncomingStreamEvent(curr, parsed, frozenRef.current));
      } catch {
        // Ignore malformed frame payload
      }
    });
    es.addEventListener("lagged", (msg) => {
      try {
        const parsed = JSON.parse((msg as MessageEvent<string>).data) as { dropped?: number };
        if (typeof parsed.dropped === "number") {
          setDroppedCount((c) => c + parsed.dropped!);
        }
      } catch {
        // Ignore
      }
    });
    es.onerror = () => {
      setStatus("error");
    };
    return () => {
      es.close();
    };
  }, [api, caps.features.streams, q.siteId]);

  const handleResume = useCallback(() => {
    setManualPaused(false);
    setHoverFrozen(false);
    setBuffer(resumeStreamBuffer);
  }, []);

  const filteredEvents = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    if (!needle) return buffer.visible;
    return buffer.visible.filter(
      (ev) =>
        ev.path.toLowerCase().includes(needle) ||
        ev.event_kind.toLowerCase().includes(needle) ||
        ev.country.toLowerCase().includes(needle) ||
        ev.channel.toLowerCase().includes(needle),
    );
  }, [buffer.visible, filterText]);

  if (!caps.features.streams) {
    return (
      <div className="border border-(--border-hairline) bg-(--bg-sunken) p-3 text-(length:--text-sm) text-(--fg-secondary)">
        SSE live stream (`features.streams`) is disabled on this node role (`{caps.node_role}`).
        Switch to a combined `all` node to tail live ingested events.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-(--border-hairline) bg-(--bg-sunken) p-2.5">
        <div className="flex flex-wrap items-center gap-2 text-(length:--text-xs)">
          <span
            className={`rm-tabular font-semibold uppercase ${
              status === "live"
                ? "text-(--signal-ok)"
                : status === "error"
                  ? "text-(--signal-crit)"
                  : "text-(--fg-muted)"
            }`}
          >
            {status.toUpperCase()}
          </span>
          {frozen ? (
            <span className="rm-tabular border border-(--signal-warn) bg-(--bg-surface) px-1.5 py-0.5 text-(--signal-warn)">
              {manualPaused ? "PAUSED" : "FROZEN ON HOVER"}
              {buffer.pausedQueue.length > 0 ? ` · +${buffer.pausedQueue.length} queued` : ""}
            </span>
          ) : (
            <span className="text-(--fg-muted)">Hover or pause table to inspect safely</span>
          )}
          {droppedCount > 0 ? (
            <span className="rm-tabular text-(--signal-warn)">{droppedCount} lagged</span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Filter stream events"
            className="w-44"
            placeholder="Filter path, event, country…"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
          {frozen ? (
            <Button variant="primary" onClick={handleResume}>
              Resume Stream ({buffer.pausedQueue.length})
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setManualPaused(true)}>
              Pause Stream
            </Button>
          )}
          <Button variant="secondary" onClick={() => setBuffer(createStreamBufferState())}>
            Clear
          </Button>
        </div>
      </div>

      <div
        className="border border-(--border-hairline) bg-(--bg-surface) overflow-x-auto"
        onMouseEnter={() => setHoverFrozen(true)}
        onMouseLeave={() => {
          setHoverFrozen(false);
          if (!manualPaused) {
            setBuffer(resumeStreamBuffer);
          }
        }}
      >
        <table className="w-full text-left border-collapse text-(length:--text-sm)">
          <thead>
            <tr className="border-b border-(--border-hairline) bg-(--bg-elevated) text-(length:--text-xs) uppercase text-(--fg-secondary)">
              <th className="p-(--density-cell-pad)">Time</th>
              <th className="p-(--density-cell-pad)">Event</th>
              <th className="p-(--density-cell-pad)">Path</th>
              <th className="p-(--density-cell-pad)">Geo</th>
              <th className="p-(--density-cell-pad)">Channel</th>
              <th className="p-(--density-cell-pad)">Device</th>
            </tr>
          </thead>
          <tbody>
            {filteredEvents.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-3 text-(--fg-muted)">
                  Waiting for incoming events on `/v1/sites/{q.siteId}/stream`…
                </td>
              </tr>
            ) : (
              filteredEvents.map((ev, i) => (
                <tr
                  key={`${ev.ts_ms}-${ev.path}-${i}`}
                  className="border-b border-(--border-hairline)"
                >
                  <td className="p-(--density-cell-pad) rm-tabular text-(length:--text-xs) text-(--fg-secondary) whitespace-nowrap">
                    {new Date(ev.ts_ms).toLocaleTimeString()}
                  </td>
                  <td className="p-(--density-cell-pad) font-medium text-(--fg-primary)">
                    {ev.event_kind}
                    {ev.backfill ? (
                      <span className="ml-1.5 text-(length:--text-xs) text-(--fg-muted)">
                        [backfill]
                      </span>
                    ) : null}
                  </td>
                  <td className="p-(--density-cell-pad) rm-tabular text-(--fg-primary)">
                    {ev.path}
                  </td>
                  <td className="p-(--density-cell-pad) rm-tabular text-(--fg-secondary)">
                    {ev.country || "--"}
                    {ev.region ? `/${ev.region}` : ""}
                  </td>
                  <td className="p-(--density-cell-pad) text-(--fg-secondary)">{ev.channel}</td>
                  <td className="p-(--density-cell-pad) text-(--fg-muted)">
                    {ev.device_type} · {ev.browser}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
