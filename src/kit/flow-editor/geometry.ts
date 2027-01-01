// Where things are: node sizes, port points, edge paths, the view (pan and zoom), snapping and the
// automatic layout. Sizes are computed, never measured, so edges are exact before anything is drawn.
import { manifestOf, portKeyOf, portsOf, type NodeTypes } from './model.js';
import type { FlowGraph, FlowPosition, OutPort } from './types.js';

export const NODE_WIDTH = 232;
export const NODE_HEAD = 60;
/**
 * Height of one outcome row. 36 keeps two port targets 24 px apart down to the zoom a flow opens
 * with (0.7, WCAG 2.5.8); a coarse pointer gets finger-sized rows.
 */
export const PORT_ROW = 36;
export const PORT_ROW_TOUCH = 44;
export const PORT_PAD = 6;
export const GRID = 16;
export const LAYER_GAP = 96;
export const ROW_GAP = 40;
export const ZOOM_MIN = 0.2;
export const ZOOM_MAX = 2;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export const nodeHeight = (ports: number, row: number = PORT_ROW): number =>
  ports > 1 ? NODE_HEAD + ports * row + PORT_PAD : NODE_HEAD;

export const inputPoint = (at: FlowPosition): FlowPosition => ({
  x: at.x,
  y: at.y + NODE_HEAD / 2,
});

export function outputPoint(
  at: FlowPosition,
  index: number,
  count: number,
  row: number = PORT_ROW,
): FlowPosition {
  return {
    x: at.x + NODE_WIDTH,
    y: count > 1 ? at.y + NODE_HEAD + row * index + row / 2 : at.y + NODE_HEAD / 2,
  };
}

/** The point an edge leaves from, given the source's ports. */
export function portPoint(
  at: FlowPosition,
  ports: readonly OutPort[],
  key: string,
  row: number = PORT_ROW,
): FlowPosition {
  return outputPoint(
    at,
    Math.max(
      0,
      ports.findIndex((port) => port.key === key),
    ),
    ports.length,
    row,
  );
}

/** The two control points of the curve from an output to an input. */
function controls(from: FlowPosition, to: FlowPosition): readonly [FlowPosition, FlowPosition] {
  const dx = to.x - from.x;
  // Forward: half the distance; backward: a wider swing so the curve does not fold over the nodes.
  const bend = dx >= 0 ? Math.max(36, Math.min(160, dx / 2)) : Math.min(220, 80 - dx / 3);
  return [
    { x: from.x + bend, y: from.y },
    { x: to.x - bend, y: to.y },
  ];
}

export function edgePath(from: FlowPosition, to: FlowPosition): string {
  const [a, b] = controls(from, to);
  const r = (value: number): number => Math.round(value * 10) / 10;
  return `M ${r(from.x)} ${r(from.y)} C ${r(a.x)} ${r(a.y)}, ${r(b.x)} ${r(b.y)}, ${r(to.x)} ${r(to.y)}`;
}

/** A point on the curve, `t` from 0 to 1. */
export function edgePoint(from: FlowPosition, to: FlowPosition, t: number): FlowPosition {
  const [a, b] = controls(from, to);
  const u = 1 - t;
  const at = (p0: number, p1: number, p2: number, p3: number): number =>
    u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  return { x: at(from.x, a.x, b.x, to.x), y: at(from.y, a.y, b.y, to.y) };
}

/** Roughly how far a point is from the curve. */
export function edgeDistance(point: FlowPosition, from: FlowPosition, to: FlowPosition): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= 32; i += 1) {
    const at = edgePoint(from, to, i / 32);
    best = Math.min(best, Math.hypot(at.x - point.x, at.y - point.y));
  }
  return best;
}

export const snap = (value: number, grid: number = GRID): number => Math.round(value / grid) * grid;

export const snapPoint = (at: FlowPosition, grid: number = GRID): FlowPosition => ({
  x: snap(at.x, grid),
  y: snap(at.y, grid),
});

export const rectContains = (rect: Rect, point: FlowPosition, margin = 0): boolean =>
  point.x >= rect.x - margin &&
  point.x <= rect.x + rect.width + margin &&
  point.y >= rect.y - margin &&
  point.y <= rect.y + rect.height + margin;

export const rectsOverlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const rectBetween = (a: FlowPosition, b: FlowPosition): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

export function boundsOf(rects: Iterable<Rect>): Rect | null {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  return left === Number.POSITIVE_INFINITY
    ? null
    : { x: left, y: top, width: right - left, height: bottom - top };
}

export function nodeRects(
  spec: FlowGraph,
  types: NodeTypes,
  positions: ReadonlyMap<string, FlowPosition>,
  row: number = PORT_ROW,
): Map<string, Rect> {
  const out = new Map<string, Rect>();
  for (const node of spec.nodes) {
    const at = positions.get(node.id) ?? node.position ?? { x: 0, y: 0 };
    out.set(node.id, {
      x: at.x,
      y: at.y,
      width: NODE_WIDTH,
      height: nodeHeight(portsOf(node, manifestOf(node, types), spec.edges).length, row),
    });
  }
  return out;
}

export const clampZoom = (zoom: number, min: number = ZOOM_MIN, max: number = ZOOM_MAX): number =>
  Math.min(max, Math.max(min, zoom));

export const toWorld = (view: View, point: FlowPosition): FlowPosition => ({
  x: (point.x - view.x) / view.zoom,
  y: (point.y - view.y) / view.zoom,
});

export const toScreen = (view: View, point: FlowPosition): FlowPosition => ({
  x: point.x * view.zoom + view.x,
  y: point.y * view.zoom + view.y,
});

/** Zoom while the world point under `point` stays where it is. */
export function zoomAt(view: View, point: FlowPosition, zoom: number): View {
  const next = clampZoom(zoom);
  const world = toWorld(view, point);
  return { zoom: next, x: point.x - world.x * next, y: point.y - world.y * next };
}

/** The view that shows all of `bounds`, centred. */
export function fitView(
  bounds: Rect | null,
  size: { readonly width: number; readonly height: number },
  options: { readonly padding?: number; readonly min?: number; readonly max?: number } = {},
): View {
  const { padding = 48, min = ZOOM_MIN, max = 1 } = options;
  if (bounds === null || size.width <= 0 || size.height <= 0) return { x: 0, y: 0, zoom: 1 };
  const zoom = clampZoom(
    Math.min(
      (size.width - 2 * padding) / Math.max(1, bounds.width),
      (size.height - 2 * padding) / Math.max(1, bounds.height),
    ),
    min,
    max,
  );
  return {
    zoom,
    x: (size.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: (size.height - bounds.height * zoom) / 2 - bounds.y * zoom,
  };
}

/**
 * The first view of a flow: the whole graph. Only a flow too large to make out at that size opens
 * at its start instead, at the smallest zoom that still shows what the steps are.
 */
export function openingView(
  bounds: Rect | null,
  size: { readonly width: number; readonly height: number },
  smallest = size.width < 600 ? 0.6 : 0.75,
): View {
  const padding = size.width < 600 ? 16 : 32;
  const fit = fitView(bounds, size, { min: ZOOM_MIN, padding });
  if (bounds === null || fit.zoom >= smallest) return fit;
  const tall = bounds.height * smallest > size.height - 2 * padding;
  return {
    zoom: smallest,
    x: padding - bounds.x * smallest,
    y: tall
      ? padding - bounds.y * smallest
      : (size.height - bounds.height * smallest) / 2 - bounds.y * smallest,
  };
}

/** A spot near `wanted` where a node of this height covers no other. */
export function freeSpot(
  wanted: FlowPosition,
  taken: Iterable<Rect>,
  height: number = NODE_HEAD,
): FlowPosition {
  const rects = [...taken];
  const at = snapPoint(wanted);
  for (let step = 0; step < 200; step += 1) {
    const rect = { x: at.x - 8, y: at.y - 8, width: NODE_WIDTH + 16, height: height + 16 };
    const hit = rects.find((other) => rectsOverlap(rect, other));
    if (hit === undefined) return at;
    at.y = snap(hit.y + hit.height + 24);
  }
  return at;
}

/**
 * Layered, left to right. A node's column is the longest way to it from the start; within a column
 * the order follows the ports (approved above rejected above expired). The result depends only on
 * the graph, so running it twice gives the same picture.
 */
export function autoLayout(
  spec: FlowGraph,
  types: NodeTypes,
  row: number = PORT_ROW,
): Map<string, FlowPosition> {
  const byId = new Map(spec.nodes.map((node) => [node.id, node]));
  const ports = new Map(
    spec.nodes.map((node) => [node.id, portsOf(node, manifestOf(node, types), spec.edges)]),
  );
  const index = new Map(spec.nodes.map((node, i) => [node.id, i]));
  const children = new Map<string, string[]>(spec.nodes.map((node) => [node.id, []]));
  const parents = new Map<string, string[]>(spec.nodes.map((node) => [node.id, []]));

  const order: { from: string; to: string; port: number }[] = [];
  for (const edge of spec.edges) {
    const source = byId.get(edge.from.node_id);
    if (source === undefined || !byId.has(edge.to.node_id) || edge.from.node_id === edge.to.node_id)
      continue;
    const key = portKeyOf(source, manifestOf(source, types), edge);
    order.push({
      from: source.id,
      to: edge.to.node_id,
      port: (ports.get(source.id) ?? []).findIndex((port) => port.key === key),
    });
  }
  for (const node of spec.nodes) {
    if (node.on_error !== undefined && byId.has(node.on_error) && node.on_error !== node.id)
      order.push({ from: node.id, to: node.on_error, port: 99 });
  }
  order.sort((a, b) => a.port - b.port || (index.get(a.to) ?? 0) - (index.get(b.to) ?? 0));
  for (const link of order) {
    if (!children.get(link.from)?.includes(link.to)) {
      children.get(link.from)?.push(link.to);
      parents.get(link.to)?.push(link.from);
    }
  }

  const roots = [
    spec.trigger.node_id,
    ...spec.nodes
      .filter((node) => (parents.get(node.id)?.length ?? 0) === 0)
      .map((node) => node.id),
  ].filter((id, i, all) => byId.has(id) && all.indexOf(id) === i);

  // Columns by the longest path; a node on a cycle keeps the column it has when the walk stops.
  const layer = new Map<string, number>();
  const degree = new Map(spec.nodes.map((node) => [node.id, parents.get(node.id)?.length ?? 0]));
  const queue = spec.nodes
    .filter((node) => (degree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  for (let i = 0; i < queue.length; i += 1) {
    const id = queue[i] as string;
    for (const child of children.get(id) ?? []) {
      layer.set(child, Math.max(layer.get(child) ?? 0, (layer.get(id) ?? 0) + 1));
      degree.set(child, (degree.get(child) ?? 0) - 1);
      if (degree.get(child) === 0) queue.push(child);
    }
  }

  const rank = new Map<string, number>();
  const visit = (start: string): void => {
    const walk = [start];
    while (walk.length > 0) {
      const id = walk.pop() as string;
      if (rank.has(id)) continue;
      rank.set(id, rank.size);
      for (const child of [...(children.get(id) ?? [])].reverse()) walk.push(child);
    }
  };
  for (const id of [...roots, ...spec.nodes.map((node) => node.id)]) visit(id);

  const columns = new Map<number, string[]>();
  for (const node of spec.nodes) {
    const column = layer.get(node.id) ?? 0;
    const list = columns.get(column);
    if (list === undefined) columns.set(column, [node.id]);
    else list.push(node.id);
  }

  const height = (id: string): number => nodeHeight(ports.get(id)?.length ?? 0, row);
  const out = new Map<string, FlowPosition>();
  for (const column of [...columns.keys()].sort((a, b) => a - b)) {
    const ids = (columns.get(column) ?? []).sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    // Where each node would like to sit: level with its parents, siblings fanned out around them.
    const wanted = ids.map((id) => {
      const from = (parents.get(id) ?? []).filter((parent) => out.has(parent));
      if (from.length === 0) return 0;
      const centres = from.map((parent) => {
        const siblings = (children.get(parent) ?? []).filter(
          (child) => (layer.get(child) ?? 0) === column,
        );
        const offset = (siblings.indexOf(id) - (siblings.length - 1) / 2) * (NODE_HEAD + ROW_GAP);
        return (out.get(parent) as FlowPosition).y + NODE_HEAD / 2 + offset;
      });
      return centres.reduce((sum, value) => sum + value, 0) / centres.length - NODE_HEAD / 2;
    });
    const placed: number[] = [];
    ids.forEach((id, i) => {
      const floor =
        i === 0
          ? Number.NEGATIVE_INFINITY
          : (placed[i - 1] as number) + height(ids[i - 1] as string) + ROW_GAP;
      placed.push(Math.max(wanted[i] as number, floor));
    });
    // Centre the column on what it wanted, so pushing nodes apart does not drift downwards.
    const drift =
      placed.reduce((sum, value, i) => sum + value - (wanted[i] as number), 0) /
      Math.max(1, placed.length);
    ids.forEach((id, i) => {
      out.set(id, {
        x: column * (NODE_WIDTH + LAYER_GAP),
        y: snap((placed[i] as number) - drift, GRID),
      });
    });
  }
  const top = Math.min(...[...out.values()].map((at) => at.y), 0);
  for (const [id, at] of out) out.set(id, { x: snap(at.x), y: at.y - top });
  return out;
}

/** The stored positions, with the automatic layout for nodes that have none. */
export function positionsOf(
  spec: FlowGraph,
  types: NodeTypes,
  row: number = PORT_ROW,
): Map<string, FlowPosition> {
  const missing = spec.nodes.some((node) => node.position === undefined);
  const fallback = missing ? autoLayout(spec, types, row) : null;
  return new Map(
    spec.nodes.map((node) => [node.id, node.position ?? fallback?.get(node.id) ?? { x: 0, y: 0 }]),
  );
}
