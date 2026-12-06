import type { LiveStreamEvent } from "@rotameter/plugin-sdk";

export const MAX_VISIBLE_STREAM_EVENTS = 200;
export const MAX_PAUSED_QUEUE = 200;

export interface StreamBufferState {
  visible: LiveStreamEvent[];
  pausedQueue: LiveStreamEvent[];
}

export function createStreamBufferState(): StreamBufferState {
  return { visible: [], pausedQueue: [] };
}

export function pushIncomingStreamEvent(
  state: StreamBufferState,
  event: LiveStreamEvent,
  frozen: boolean,
): StreamBufferState {
  if (frozen) {
    const nextQueue = [event, ...state.pausedQueue].slice(0, MAX_PAUSED_QUEUE);
    return { visible: state.visible, pausedQueue: nextQueue };
  }
  const nextVisible = [event, ...state.visible].slice(0, MAX_VISIBLE_STREAM_EVENTS);
  return { visible: nextVisible, pausedQueue: state.pausedQueue };
}

export function resumeStreamBuffer(state: StreamBufferState): StreamBufferState {
  if (state.pausedQueue.length === 0) return state;
  const merged = [...state.pausedQueue, ...state.visible].slice(0, MAX_VISIBLE_STREAM_EVENTS);
  return { visible: merged, pausedQueue: [] };
}
