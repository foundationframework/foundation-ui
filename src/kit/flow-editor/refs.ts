/**
 * Node ids and the references that name them: renaming a node, and copying nodes with the
 * references among them.
 */
import { uniqueId } from './model.js';
import type { FlowEdge, FlowGraph, FlowNode, FlowPosition } from './types.js';

/**
 * A node id that can be renamed to: what a `{{ steps.<id>.<port> }}` reference can name. The
 * FlowSpec also allows `-`, but the reference syntax does not, so a rename never introduces one.
 */
export const REFERABLE_ID = /^[a-z][a-z0-9_]{0,63}$/;

const REFERENCE = /(\{\{\s*steps\.)([A-Za-z_][A-Za-z0-9_-]*)(?=\s*\}\}|\.[A-Za-z_])/g;

/** Follow renamed nodes through every `{{ steps.<id>… }}` in a value. */
export function rewriteReferences<T>(value: T, rename: ReadonlyMap<string, string>): T {
  if (typeof value === 'string') {
    return value.replace(REFERENCE, (all: string, head: string, id: string) =>
      rename.has(id) ? head + rename.get(id) : all,
    ) as T;
  }
  if (Array.isArray(value)) return value.map((entry) => rewriteReferences(entry, rename)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, rewriteReferences(entry, rename)]),
    ) as T;
  }
  return value;
}

/** A node with its own references following the renames (not its id). */
function followRenames(node: FlowNode, rename: ReadonlyMap<string, string>): FlowNode {
  const next: FlowNode = { ...node, config: rewriteReferences(node.config, rename) };
  // `compensate` and `reconcile` name their node in the configuration, without braces.
  for (const key of ['compensates', 'target']) {
    const named = next.config[key];
    if (typeof named === 'string' && rename.has(named))
      next.config = { ...next.config, [key]: rename.get(named) };
  }
  if (next.input_mapping !== undefined)
    next.input_mapping = rewriteReferences(next.input_mapping, rename);
  if (next.on_error !== undefined) next.on_error = rename.get(next.on_error) ?? next.on_error;
  return next;
}

export type IdProblem = 'format' | 'taken';

export function idProblem(spec: FlowGraph, from: string, to: string): IdProblem | null {
  if (from === to) return null;
  if (!REFERABLE_ID.test(to)) return 'format';
  return spec.nodes.some((node) => node.id === to) ? 'taken' : null;
}

/** Rename a node; edges, the trigger, error paths and references follow. */
export function renameNode<S extends FlowGraph>(spec: S, from: string, to: string): S {
  if (from === to || idProblem(spec, from, to) !== null) return spec;
  if (!spec.nodes.some((node) => node.id === from)) return spec;
  const rename = new Map([[from, to]]);
  const trigger = rewriteReferences(spec.trigger, rename);
  return {
    ...spec,
    nodes: spec.nodes.map((node) => {
      const next = followRenames(node, rename);
      return node.id === from ? { ...next, id: to } : next;
    }),
    edges: spec.edges.map((edge) => ({
      ...edge,
      from: edge.from.node_id === from ? { ...edge.from, node_id: to } : edge.from,
      to: edge.to.node_id === from ? { ...edge.to, node_id: to } : edge.to,
      ...(edge.condition === undefined
        ? {}
        : { condition: rewriteReferences(edge.condition, rename) }),
    })),
    trigger: trigger.node_id === from ? { ...trigger, node_id: to } : trigger,
  };
}

/** Nodes taken out of a flow, with the edges among them. */
export interface FlowClip {
  readonly nodes: readonly FlowNode[];
  readonly edges: readonly FlowEdge[];
}

/** The chosen nodes and their edges; the trigger stays where it is (a flow has one). */
export function copyNodes(spec: FlowGraph, ids: readonly string[]): FlowClip | null {
  const chosen = new Set(ids);
  const nodes = spec.nodes.filter((node) => chosen.has(node.id) && node.type !== 'trigger');
  if (nodes.length === 0) return null;
  const kept = new Set(nodes.map((node) => node.id));
  return structuredClone({
    nodes,
    edges: spec.edges.filter((edge) => kept.has(edge.from.node_id) && kept.has(edge.to.node_id)),
  });
}

/** Where the copy goes: `at` for its top left corner, else `offset` from the original. */
export type PasteAt = { readonly at: FlowPosition } | { readonly offset: FlowPosition };

export function pasteNodes<S extends FlowGraph>(
  spec: S,
  clip: FlowClip,
  where: PasteAt = { offset: { x: 32, y: 48 } },
): { readonly spec: S; readonly ids: readonly string[] } {
  if (clip.nodes.length === 0) return { spec, ids: [] };
  const taken = new Set(spec.nodes.map((node) => node.id));
  const rename = new Map<string, string>();
  for (const node of clip.nodes) {
    const id = uniqueId(taken, node.id);
    taken.add(id);
    rename.set(node.id, id);
  }
  const left = Math.min(...clip.nodes.map((node) => node.position?.x ?? 0));
  const top = Math.min(...clip.nodes.map((node) => node.position?.y ?? 0));
  const offset =
    'at' in where ? { x: where.at.x - left, y: where.at.y - top } : { ...where.offset };
  // Pasting twice must not put one copy exactly on the other.
  const occupied = new Set(
    spec.nodes.map((node) => `${node.position?.x ?? 0},${node.position?.y ?? 0}`),
  );
  const lands = (): boolean =>
    clip.nodes.some((node) =>
      occupied.has(`${(node.position?.x ?? 0) + offset.x},${(node.position?.y ?? 0) + offset.y}`),
    );
  while (lands()) {
    offset.x += 32;
    offset.y += 48;
  }
  const nodes = clip.nodes.map((node) => {
    const at = node.position ?? { x: 0, y: 0 };
    return {
      ...followRenames(structuredClone(node), rename),
      id: rename.get(node.id) as string,
      position: { x: at.x + offset.x, y: at.y + offset.y },
    };
  });
  // Edges that belonged to the originals stay behind when the other end was not copied.
  const takenEdges = new Set(spec.edges.map((edge) => edge.id));
  const edges = clip.edges.map((edge) => {
    const from = rename.get(edge.from.node_id) as string;
    const to = rename.get(edge.to.node_id) as string;
    const id = uniqueId(takenEdges, `e_${from}_${to}`);
    takenEdges.add(id);
    return {
      ...edge,
      id,
      from: { ...edge.from, node_id: from },
      to: { ...edge.to, node_id: to },
      ...(edge.condition === undefined
        ? {}
        : { condition: rewriteReferences(edge.condition, rename) }),
    };
  });
  return {
    spec: { ...spec, nodes: [...spec.nodes, ...nodes], edges: [...spec.edges, ...edges] },
    ids: nodes.map((node) => node.id),
  };
}

export function duplicateNodes<S extends FlowGraph>(
  spec: S,
  ids: readonly string[],
  offset: FlowPosition = { x: 32, y: 32 },
): { readonly spec: S; readonly ids: readonly string[] } {
  const clip = copyNodes(spec, ids);
  return clip === null ? { spec, ids: [] } : pasteNodes(spec, clip, { offset });
}
