// Undo and redo over the graph of a spec. Only nodes, edges and the trigger are remembered, so
// undoing a move never takes back a name the product changed in the meantime.
import type { FlowGraph } from './types.js';

export type GraphSnapshot = Pick<FlowGraph, 'nodes' | 'edges' | 'trigger'>;

export interface FlowHistory {
  readonly past: readonly GraphSnapshot[];
  readonly future: readonly GraphSnapshot[];
  /** The coalescing key and moment of the last entry. */
  readonly key: string | null;
  readonly at: number;
}

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 1000;

export const emptyHistory = (): FlowHistory => ({ past: [], future: [], key: null, at: 0 });

export const snapshotOf = (spec: FlowGraph): GraphSnapshot => ({
  nodes: spec.nodes,
  edges: spec.edges,
  trigger: spec.trigger,
});

/** Remember `before`, the state a change is leaving. Changes with one key in quick succession are one. */
export function record(
  history: FlowHistory,
  before: FlowGraph,
  key: string | null = null,
  now: number = Date.now(),
): FlowHistory {
  if (
    key !== null &&
    key === history.key &&
    now - history.at < COALESCE_MS &&
    history.past.length > 0
  ) {
    return { ...history, future: [], at: now };
  }
  return {
    past: [...history.past.slice(1 - HISTORY_LIMIT), snapshotOf(before)],
    future: [],
    key,
    at: now,
  };
}

export function undo<S extends FlowGraph>(
  history: FlowHistory,
  current: S,
): { readonly history: FlowHistory; readonly spec: S } | null {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return null;
  return {
    history: {
      past: history.past.slice(0, -1),
      future: [snapshotOf(current), ...history.future],
      key: null,
      at: 0,
    },
    spec: { ...current, ...previous },
  };
}

export function redo<S extends FlowGraph>(
  history: FlowHistory,
  current: S,
): { readonly history: FlowHistory; readonly spec: S } | null {
  const next = history.future[0];
  if (next === undefined) return null;
  return {
    history: {
      past: [...history.past, snapshotOf(current)],
      future: history.future.slice(1),
      key: null,
      at: 0,
    },
    spec: { ...current, ...next },
  };
}
