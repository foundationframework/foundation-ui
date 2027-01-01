// The rules of a flow graph, without React: every function takes a spec and returns a new one (or
// the same object when nothing may change). The connection rules and the problem codes follow
// `validateFlowSpec` of `@ottili/flows-sdk/flowspec`; the server stays the judge.
import { feLabel } from './labels.js';
import {
  PREDICATE,
  RETRY_CLASSES,
  badFilterTerm,
  callsAction,
  isTimeZone,
  looksLikeCode,
  parseCondition,
  parseRecurrence,
  referenceProblem,
  referencesIn,
} from './data.js';
import type {
  ConnectCheck,
  FlowEdge,
  FlowFinding,
  FlowGraph,
  FlowNode,
  FlowPosition,
  FlowProblem,
  NodeManifest,
  OutPort,
  ProblemSeverity,
} from './types.js';

export type NodeTypes = ReadonlyMap<string, NodeManifest>;

/** The catalogue by node type and, for product actions, by the Action id. */
export function nodeTypesOf(manifests: readonly NodeManifest[]): NodeTypes {
  const map = new Map<string, NodeManifest>();
  for (const manifest of manifests) {
    if (manifest.action_id !== undefined) map.set(manifest.action_id, manifest);
    map.set(manifest.node_type, manifest);
  }
  return map;
}

export function manifestOf(node: FlowNode, types: NodeTypes): NodeManifest | undefined {
  const action = node.config['action_id'];
  if (node.type === 'action' && typeof action === 'string')
    return types.get(action) ?? types.get(node.type);
  return types.get(node.type);
}

const isBranch = (type: string): boolean => type === 'condition' || type === 'branch';

/** The named outcomes a node answers on; none means it has a plain way out. */
export function outcomesOf(node: FlowNode, manifest: NodeManifest | undefined): readonly string[] {
  if (node.type === 'approval') return ['approved', 'rejected', 'expired'];
  if (node.type === 'reconcile') return ['effect_confirmed', 'effect_absent', 'needs_human'];
  if (node.type === 'mission') return ['result', 'timeout', 'budget_exhausted', 'invalid_output'];
  if (node.type === 'wait')
    return typeof node.config['event_type'] === 'string' ? ['matched', 'timeout'] : [];
  if (node.type === 'error_handler') {
    const handles = node.config['handles'];
    return Array.isArray(handles)
      ? [
          ...new Set(
            handles.filter((code): code is string => typeof code === 'string' && code !== ''),
          ),
        ]
      : [];
  }
  return manifest?.ports?.outcomes ?? [];
}

/** Which of a node's ports an edge leaves from. */
export function portKeyOf(
  node: FlowNode,
  manifest: NodeManifest | undefined,
  edge: FlowEdge,
): string {
  if (edge.from.port !== undefined) return edge.from.port;
  if (isBranch(node.type) && outcomesOf(node, manifest).length === 0)
    return edge.condition === undefined ? 'else' : 'if';
  return 'next';
}

/**
 * The ports the canvas draws. With `edges`, ports an existing edge uses but the contract does not
 * declare are added, so a flow from elsewhere is still drawn completely.
 */
export function portsOf(
  node: FlowNode,
  manifest: NodeManifest | undefined,
  edges: readonly FlowEdge[] = [],
): readonly OutPort[] {
  if (node.type === 'end') return [];
  const outcomes = outcomesOf(node, manifest);
  const ports: OutPort[] =
    outcomes.length > 0
      ? outcomes.map((name) => ({ key: name, port: name, kind: 'outcome', multiple: false }))
      : isBranch(node.type)
        ? [
            { key: 'if', port: undefined, kind: 'if', multiple: true },
            { key: 'else', port: undefined, kind: 'else', multiple: false },
          ]
        : [{ key: 'next', port: undefined, kind: 'next', multiple: true }];
  for (const edge of edges) {
    if (edge.from.node_id !== node.id) continue;
    const key = portKeyOf(node, manifest, edge);
    if (ports.some((port) => port.key === key)) continue;
    ports.push({
      key,
      port: edge.from.port,
      kind: edge.from.port === undefined ? 'next' : 'outcome',
      multiple: false,
    });
  }
  return ports;
}

export function edgesFromPort(
  spec: FlowGraph,
  types: NodeTypes,
  nodeId: string,
  portKey: string,
): readonly FlowEdge[] {
  const node = spec.nodes.find((entry) => entry.id === nodeId);
  if (node === undefined) return [];
  const manifest = manifestOf(node, types);
  return spec.edges.filter(
    (edge) => edge.from.node_id === nodeId && portKeyOf(node, manifest, edge) === portKey,
  );
}

/** Whether `to` can already be reached from `from` along edges. */
function reaches(edges: readonly FlowEdge[], from: string, to: string): boolean {
  const next = new Map<string, string[]>();
  for (const edge of edges) {
    const list = next.get(edge.from.node_id);
    if (list === undefined) next.set(edge.from.node_id, [edge.to.node_id]);
    else list.push(edge.to.node_id);
  }
  const seen = new Set<string>([from]);
  const walk = [from];
  while (walk.length > 0) {
    const id = walk.pop() as string;
    if (id === to) return true;
    for (const target of next.get(id) ?? []) {
      if (seen.has(target)) continue;
      seen.add(target);
      walk.push(target);
    }
  }
  return false;
}

/** May an edge go from this port to that node? `ignoreEdge` is the edge being moved. */
export function canConnect(
  spec: FlowGraph,
  types: NodeTypes,
  fromId: string,
  portKey: string,
  toId: string,
  ignoreEdge?: string,
): ConnectCheck {
  const source = spec.nodes.find((entry) => entry.id === fromId);
  const target = spec.nodes.find((entry) => entry.id === toId);
  if (source === undefined || target === undefined) return { ok: false, reason: 'missing' };
  if (source.type === 'end') return { ok: false, reason: 'end' };
  if (fromId === toId) return { ok: false, reason: 'self' };
  if (target.type === 'trigger' || toId === spec.trigger.node_id)
    return { ok: false, reason: 'trigger' };
  const manifest = manifestOf(source, types);
  const port = portsOf(source, manifest, spec.edges).find((entry) => entry.key === portKey);
  if (port === undefined) return { ok: false, reason: 'missing' };
  const edges =
    ignoreEdge === undefined ? spec.edges : spec.edges.filter((edge) => edge.id !== ignoreEdge);
  const used = edges.filter(
    (edge) => edge.from.node_id === fromId && portKeyOf(source, manifest, edge) === portKey,
  );
  if (used.some((edge) => edge.to.node_id === toId)) return { ok: false, reason: 'duplicate' };
  if (!port.multiple && used.length > 0) return { ok: false, reason: 'occupied' };
  if (reaches(edges, toId, fromId)) return { ok: false, reason: 'cycle' };
  return { ok: true };
}

// ------------------------------------------------------------------ ids

/** An id the contract accepts (`^[a-z][a-z0-9_-]{0,63}$`) that is not taken. */
export function uniqueId(taken: ReadonlySet<string>, base: string): string {
  const clean =
    base
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^[^a-z]+/, '')
      .slice(0, 48) || 'node';
  if (!taken.has(clean)) return clean;
  const stem = clean.replace(/_\d+$/, '');
  let index = 2;
  while (taken.has(`${stem}_${index}`)) index += 1;
  return `${stem}_${index}`;
}

const nodeIds = (spec: FlowGraph): Set<string> => new Set(spec.nodes.map((node) => node.id));
const edgeIds = (spec: FlowGraph): Set<string> => new Set(spec.edges.map((edge) => edge.id));

const withGraph = <S extends FlowGraph>(
  spec: S,
  part: Partial<Pick<FlowGraph, 'nodes' | 'edges' | 'trigger'>>,
): S => ({ ...spec, ...part });

// ------------------------------------------------------------------ edges

function makeEdge(
  taken: ReadonlySet<string>,
  from: string,
  port: OutPort,
  to: string,
  condition?: string,
): FlowEdge {
  return {
    id: uniqueId(taken, `e_${from}_${to}`),
    from: port.port === undefined ? { node_id: from } : { node_id: from, port: port.port },
    to: { node_id: to },
    ...(condition !== undefined ? { condition } : port.kind === 'if' ? { condition: '' } : {}),
  };
}

export function connect<S extends FlowGraph>(
  spec: S,
  types: NodeTypes,
  fromId: string,
  portKey: string,
  toId: string,
): S {
  if (!canConnect(spec, types, fromId, portKey, toId).ok) return spec;
  const source = spec.nodes.find((entry) => entry.id === fromId) as FlowNode;
  const port = portsOf(source, manifestOf(source, types), spec.edges).find(
    (entry) => entry.key === portKey,
  ) as OutPort;
  return withGraph(spec, { edges: [...spec.edges, makeEdge(edgeIds(spec), fromId, port, toId)] });
}

/** Move the end of an edge to another node; its port and condition stay. */
export function reconnect<S extends FlowGraph>(
  spec: S,
  types: NodeTypes,
  edgeId: string,
  toId: string,
): S {
  const edge = spec.edges.find((entry) => entry.id === edgeId);
  if (edge === undefined || edge.to.node_id === toId) return spec;
  const source = spec.nodes.find((entry) => entry.id === edge.from.node_id);
  if (source === undefined) return spec;
  const key = portKeyOf(source, manifestOf(source, types), edge);
  if (!canConnect(spec, types, source.id, key, toId, edgeId).ok) return spec;
  return withGraph(spec, {
    edges: spec.edges.map((entry) =>
      entry.id === edgeId ? { ...entry, to: { node_id: toId } } : entry,
    ),
  });
}

export function disconnect<S extends FlowGraph>(spec: S, edgeId: string): S {
  if (!spec.edges.some((edge) => edge.id === edgeId)) return spec;
  return withGraph(spec, { edges: spec.edges.filter((edge) => edge.id !== edgeId) });
}

/** A condition makes an edge of a condition node a tested path; `undefined` makes it the default. */
export function setCondition<S extends FlowGraph>(
  spec: S,
  edgeId: string,
  condition: string | undefined,
): S {
  return withGraph(spec, {
    edges: spec.edges.map((edge) => {
      if (edge.id !== edgeId) return edge;
      const { condition: _old, ...rest } = edge;
      return condition === undefined ? rest : { ...rest, condition };
    }),
  });
}

// ------------------------------------------------------------------ nodes

function schemaDefaults(manifest: NodeManifest): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  const properties = manifest.input_schema?.['properties'];
  if (typeof properties !== 'object' || properties === null) return config;
  for (const [name, property] of Object.entries(properties as Record<string, unknown>)) {
    const value = (property as { default?: unknown } | null)?.default;
    if (value !== undefined) config[name] = structuredClone(value);
  }
  return config;
}

/** The node a catalogue entry becomes. */
export function createNode(
  spec: FlowGraph,
  manifest: NodeManifest,
  position: FlowPosition,
): FlowNode {
  const type = manifest.node_type;
  // `-` cannot be named in a `{{ steps.<id> }}` reference.
  const base = (type.includes('.') ? type.split('.').slice(-2).join('_') : type).replace(/-/g, '_');
  const config = schemaDefaults(manifest);
  if (type === 'approval' && config['expires_in_seconds'] === undefined)
    config['expires_in_seconds'] = 86_400;
  if (type === 'wait' && config['seconds'] === undefined && config['event_type'] === undefined)
    config['seconds'] = 3600;
  if (type === 'error_handler' && config['handles'] === undefined)
    config['handles'] = ['action_failed'];
  if (type === 'join' && config['mode'] === undefined)
    Object.assign(config, { mode: 'all', expected_branches: 2 });
  // A new step is complete enough for the service to store: what has to be there gets a start
  // value that the person then changes.
  if (type === 'transform' && config['mappings'] === undefined && config['operation'] === undefined)
    config['mappings'] = { status: 'handled' };
  if (type === 'notify') {
    config['recipient'] ??= 'role:owner';
    config['template_key'] ??= 'flows.notification';
  }
  if (type === 'approval') {
    config['approvers'] ??= 'owner';
    config['title'] ??= feLabel('newApprovalTitle');
  }
  if (type === 'subflow') {
    config['flow_id'] ??= '';
    config['version'] ??= '1';
  }
  const effect = manifest.side_effect_class;
  const needsCompensation =
    ['action', 'approval', 'notify', 'compensate', 'subflow'].includes(type) ||
    (type.includes('.') && effect !== undefined && effect !== 'pure');
  return {
    id: uniqueId(nodeIds(spec), base),
    type,
    contract_version: manifest.contract_version,
    config,
    ...(needsCompensation
      ? {
          compensation:
            manifest.compensation_action !== undefined
              ? { action_id: manifest.compensation_action }
              : { unsupported: true as const },
        }
      : {}),
    position: { x: position.x, y: position.y },
  };
}

export function addNode<S extends FlowGraph>(
  spec: S,
  manifest: NodeManifest,
  position: FlowPosition,
): { readonly spec: S; readonly id: string } {
  const node = createNode(spec, manifest, position);
  const needsTrigger =
    node.type === 'trigger' && !spec.nodes.some((entry) => entry.type === 'trigger');
  return {
    spec: withGraph(spec, {
      nodes: [...spec.nodes, node],
      ...(needsTrigger ? { trigger: { ...spec.trigger, node_id: node.id } } : {}),
    }),
    id: node.id,
  };
}

/** The trigger stays: a flow has exactly one. */
export const removable = (spec: FlowGraph, id: string): boolean =>
  id !== spec.trigger.node_id || spec.nodes.filter((node) => node.type === 'trigger').length > 1;

export function removeNodes<S extends FlowGraph>(spec: S, ids: readonly string[]): S {
  const gone = new Set(
    ids.filter((id) => removable(spec, id) && spec.nodes.some((node) => node.id === id)),
  );
  if (gone.size === 0) return spec;
  return withGraph(spec, {
    nodes: spec.nodes
      .filter((node) => !gone.has(node.id))
      .map((node) => {
        if (node.on_error === undefined || !gone.has(node.on_error)) return node;
        const { on_error: _gone, ...rest } = node;
        return rest;
      }),
    edges: spec.edges.filter((edge) => !gone.has(edge.from.node_id) && !gone.has(edge.to.node_id)),
  });
}

/** Whether a node of this type can sit in the middle of an edge (it needs a way out). */
export const canInsert = (manifest: NodeManifest): boolean =>
  manifest.node_type !== 'end' && manifest.node_type !== 'trigger';

/**
 * Put a new node into an edge: the old edge now ends at it (port and condition stay) and it leads
 * to the old target through its first way out (`else` for a condition).
 */
export function insertOnEdge<S extends FlowGraph>(
  spec: S,
  types: NodeTypes,
  edgeId: string,
  manifest: NodeManifest,
  position: FlowPosition,
): { readonly spec: S; readonly id: string } | null {
  const edge = spec.edges.find((entry) => entry.id === edgeId);
  if (edge === undefined || !canInsert(manifest)) return null;
  const node = createNode(spec, manifest, position);
  const ports = portsOf(node, manifest);
  const out = ports.find((port) => port.kind === 'else') ?? ports[0];
  if (out === undefined) return null;
  const taken = edgeIds(spec);
  const next = makeEdge(taken, node.id, out, edge.to.node_id);
  return {
    spec: withGraph(spec, {
      nodes: [...spec.nodes, node],
      edges: [
        ...spec.edges.map((entry) =>
          entry.id === edgeId ? { ...entry, to: { node_id: node.id } } : entry,
        ),
        next,
      ],
    }),
    id: node.id,
  };
}

/** Everything that follows a node, itself included. */
export function downstream(spec: FlowGraph, id: string): readonly string[] {
  const seen = new Set<string>([id]);
  const walk = [id];
  while (walk.length > 0) {
    const current = walk.pop() as string;
    for (const edge of spec.edges) {
      if (edge.from.node_id !== current || seen.has(edge.to.node_id)) continue;
      seen.add(edge.to.node_id);
      walk.push(edge.to.node_id);
    }
  }
  return [...seen];
}

export function moveNodes<S extends FlowGraph>(
  spec: S,
  positions: ReadonlyMap<string, FlowPosition>,
): S {
  let changed = false;
  const nodes = spec.nodes.map((node) => {
    const to = positions.get(node.id);
    if (to === undefined || (node.position?.x === to.x && node.position.y === to.y)) return node;
    changed = true;
    return { ...node, position: { x: Math.round(to.x), y: Math.round(to.y) } };
  });
  return changed ? withGraph(spec, { nodes }) : spec;
}

export function updateNode<S extends FlowGraph>(
  spec: S,
  id: string,
  change: (node: FlowNode) => FlowNode,
): S {
  return withGraph(spec, {
    nodes: spec.nodes.map((node) => (node.id === id ? change(node) : node)),
  });
}

/** Set one config member; `undefined` removes it. */
export function setConfig<S extends FlowGraph>(
  spec: S,
  id: string,
  name: string,
  value: unknown,
): S {
  return updateNode(spec, id, (node) => {
    const config = { ...node.config };
    if (value === undefined) delete config[name];
    else config[name] = value;
    return { ...node, config };
  });
}

export function setOnError<S extends FlowGraph>(
  spec: S,
  id: string,
  target: string | undefined,
): S {
  return updateNode(spec, id, (node) => {
    const { on_error: _old, ...rest } = node;
    return target === undefined || target === id ? rest : { ...rest, on_error: target };
  });
}

// ------------------------------------------------------------------ problems

const empty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/**
 * What can be seen without asking the server. `warning` is a flow that is not finished yet (a node
 * nothing leads to, a path that ends nowhere), `error` one that is wrong.
 */
type Add = (
  code: string,
  severity: ProblemSeverity,
  ref?: { node_id?: string; field?: string },
) => void;

/** What the compiler refuses about the start of a flow. */
function triggerProblems(spec: FlowGraph, add: Add): void {
  const { kind, node_id, event_type, schedule, filter, dedupe_key } = spec.trigger;
  const at = (field: string): { node_id: string; field: string } => ({ node_id, field });
  if (kind === undefined || kind === 'manual') return;
  if (kind === 'event') {
    if (event_type === undefined || event_type === '')
      add('trigger_event_type_missing', 'error', at('event_type'));
    if (dedupe_key !== undefined) add('trigger_dedupe_unsupported', 'error', at('dedupe_key'));
    if (filter !== undefined && badFilterTerm(filter) !== null)
      add('trigger_filter_unsupported', 'error', at('filter'));
    return;
  }
  if (kind === 'webhook') {
    const { webhook } = spec.trigger;
    if (webhook === undefined) add('trigger_webhook_missing', 'error', at('webhook'));
    else if (['bearer', 'hmac_sha256', 'stripe'].includes(webhook.verify) && !webhook.signed_with)
      add('trigger_secret_missing', 'error', at('signed_with'));
    return;
  }
  if (kind === 'poll') {
    const { poll } = spec.trigger;
    if (poll === undefined || poll.url === '') add('trigger_url_missing', 'error', at('url'));
    if (poll?.login !== undefined && !poll.login.using)
      add('trigger_secret_missing', 'error', at('login'));
    return;
  }
  if (kind !== 'schedule') {
    add('trigger_unsupported', 'error', at('kind'));
    return;
  }
  if (schedule === undefined) {
    add('trigger_schedule_missing', 'error', at('schedule'));
    return;
  }
  if (parseRecurrence(schedule.rrule) === null)
    add('trigger_rrule_unsupported', 'error', at('rrule'));
  if (!isTimeZone(schedule.timezone)) add('trigger_timezone_invalid', 'error', at('timezone'));
  if (schedule.misfire_policy !== 'run_once')
    add('misfire_policy_unsupported', 'error', at('misfire_policy'));
}

export function validateFlow(spec: FlowGraph, types: NodeTypes): readonly FlowProblem[] {
  const out: FlowProblem[] = [];
  const add = (
    code: string,
    severity: ProblemSeverity,
    ref: { node_id?: string; edge_id?: string; field?: string } = {},
  ): void => {
    out.push({ code, severity, source: 'local', ...ref });
  };
  const byId = new Map(spec.nodes.map((node) => [node.id, node]));
  const checkReference = (
    text: string,
    id: string,
    ref: { node_id?: string; edge_id?: string; field?: string },
  ): void => {
    const problem = referenceProblem(spec, text, id);
    if (problem === 'shape') add('expression_error', 'error', ref);
    else if (problem === 'unknownStep') add('reference_unknown', 'error', ref);
    else if (problem === 'notUpstream') add('reference_not_upstream', 'warning', ref);
  };
  triggerProblems(spec, add);
  const trigger = byId.get(spec.trigger.node_id);
  if (trigger === undefined || trigger.type !== 'trigger') add('trigger_missing', 'error');
  for (const node of spec.nodes) {
    if (node.type === 'trigger' && node.id !== spec.trigger.node_id)
      add('multiple_triggers', 'error', { node_id: node.id });
  }

  const outgoing = new Map<string, FlowEdge[]>();
  const incoming = new Map<string, number>();
  for (const edge of spec.edges) {
    if (!byId.has(edge.from.node_id) || !byId.has(edge.to.node_id)) {
      add('dangling_edge', 'error', { edge_id: edge.id });
      continue;
    }
    const list = outgoing.get(edge.from.node_id);
    if (list === undefined) outgoing.set(edge.from.node_id, [edge]);
    else list.push(edge);
    incoming.set(edge.to.node_id, (incoming.get(edge.to.node_id) ?? 0) + 1);
    if (edge.condition !== undefined) {
      const at = { node_id: edge.from.node_id, edge_id: edge.id };
      const text = edge.condition.trim();
      if (text === '') add('condition_missing', 'error', at);
      else if (!PREDICATE.test(text)) {
        const parsed = parseCondition(text);
        if (parsed.problem !== undefined) add(`condition_${parsed.problem}`, 'error', at);
        else for (const used of referencesIn(text)) checkReference(used, edge.from.node_id, at);
      }
    }
  }

  // Cycles: peel off nodes without remaining inputs; what stays is on a cycle.
  const degree = new Map(spec.nodes.map((node) => [node.id, incoming.get(node.id) ?? 0]));
  const queue = spec.nodes
    .filter((node) => (degree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  let done = 0;
  while (queue.length > 0) {
    const id = queue.pop() as string;
    done += 1;
    for (const edge of outgoing.get(id) ?? []) {
      const left = (degree.get(edge.to.node_id) ?? 0) - 1;
      degree.set(edge.to.node_id, left);
      if (left === 0) queue.push(edge.to.node_id);
    }
  }
  if (done < spec.nodes.length) add('unbounded_cycle', 'error');

  if (trigger !== undefined) {
    const reached = new Set<string>();
    const walk = [trigger.id];
    while (walk.length > 0) {
      const id = walk.pop() as string;
      if (reached.has(id)) continue;
      reached.add(id);
      for (const edge of outgoing.get(id) ?? []) walk.push(edge.to.node_id);
      const handler = byId.get(id)?.on_error;
      if (handler !== undefined && byId.has(handler)) walk.push(handler);
    }
    for (const node of spec.nodes)
      if (!reached.has(node.id)) add('unreachable_node', 'warning', { node_id: node.id });
  }

  if (spec.nodes.length > 1 && !spec.nodes.some((node) => node.type === 'end'))
    add('no_end_node', 'warning');

  for (const node of spec.nodes) {
    const manifest = manifestOf(node, types);
    const edges = outgoing.get(node.id) ?? [];
    const ref = { node_id: node.id };
    if (types.size > 0 && manifest === undefined) add('node_contract_unavailable', 'error', ref);
    const required = new Set<string>(
      Array.isArray(manifest?.input_schema?.['required'])
        ? (manifest.input_schema['required'] as unknown[]).filter(
            (name): name is string => typeof name === 'string',
          )
        : [],
    );
    const action = callsAction(node, manifest);
    if (node.type === 'action' && manifest?.action_id === undefined) required.add('action_id');
    for (const name of required) {
      // The inputs of an Action come from `input_mapping`; `action_id` itself is configuration.
      const filled =
        name === 'action_id'
          ? manifest?.action_id !== undefined || !empty(node.config[name])
          : action
            ? node.input_mapping?.[name] !== undefined ||
              node.input_mapping?.['input'] !== undefined
            : !empty(node.config[name]) || node.input_mapping?.[name] !== undefined;
      if (!filled) add('config_missing', 'error', { ...ref, field: name });
    }
    for (const [name, value] of Object.entries(node.input_mapping ?? {})) {
      const at = { ...ref, field: name };
      // A field of an Action or a child flow may be plain text; everything else is a reference.
      const literal =
        ((action && name !== 'input') || node.type === 'subflow') && !value.includes('{{');
      if (looksLikeCode(value)) add('expression_unsafe', 'error', at);
      else if (!literal) checkReference(value, node.id, at);
      if (action && name !== 'input' && !/^[a-z][a-z0-9_]{0,27}$/.test(name))
        add('input_name_unsupported', 'error', at);
    }
    for (const [name, value] of Object.entries(node.config)) {
      if (action && name !== 'action_id' && manifest?.action_id !== undefined)
        add('config_not_input', 'warning', { ...ref, field: name });
      else if (typeof value === 'string' && /^\s*\{\{/.test(value))
        checkReference(value, node.id, { ...ref, field: name });
    }
    if (
      (isBranch(node.type) || node.type === 'parallel') &&
      (Object.keys(node.config).length > 0 || node.input_mapping !== undefined)
    )
      add('config_unsupported', 'error', ref);
    if (node.retry?.retry_on.some((entry) => !(RETRY_CLASSES as readonly string[]).includes(entry)))
      add('retry_class_unsupported', 'error', ref);
    if (node.type === 'end') {
      if (edges.length > 0) add('end_has_output', 'error', ref);
      continue;
    }
    if (edges.length === 0) add('dead_end', 'warning', ref);
    if (isBranch(node.type) && outcomesOf(node, manifest).length === 0) {
      const defaults = edges.filter((edge) => edge.condition === undefined).length;
      if (edges.length < 2) add('branch_needs_outcomes', 'warning', ref);
      else if (defaults === 0) add('branch_without_default', 'error', ref);
      if (defaults > 1) add('branch_ambiguous_default', 'error', ref);
    }
    if (node.type === 'approval') {
      if (
        empty(node.config['expires_in_seconds']) &&
        empty(node.config['deadline_at']) &&
        !required.has('expires_in_seconds')
      ) {
        add('config_missing', 'error', { ...ref, field: 'expires_in_seconds' });
      }
      if (
        edges.length > 0 &&
        ['approved', 'rejected', 'expired'].some(
          (outcome) => !edges.some((edge) => edge.from.port === outcome),
        )
      ) {
        add('approval_outcome_missing', 'warning', ref);
      }
    }
    if (node.type === 'parallel' && edges.length < 2)
      add('parallel_needs_branches', 'warning', ref);
    if (
      node.type === 'join' &&
      typeof node.config['expected_branches'] === 'number' &&
      node.config['expected_branches'] !== (incoming.get(node.id) ?? 0)
    ) {
      add('join_branch_mismatch', 'error', ref);
    }
  }
  return out;
}

/** Local problems and the server's findings, the server's word winning where both speak of the same. */
export function mergeProblems(
  local: readonly FlowProblem[],
  findings: readonly FlowFinding[] = [],
): readonly FlowProblem[] {
  const server: FlowProblem[] = findings.map((finding) => {
    const node = finding.node_id ?? finding.node_key ?? undefined;
    const edge = finding.edge_id ?? undefined;
    return {
      code: finding.code,
      severity: finding.severity ?? 'error',
      source: 'server',
      ...(finding.message !== undefined ? { message: finding.message } : {}),
      ...(node !== undefined && node !== null ? { node_id: node } : {}),
      ...(edge !== undefined && edge !== null ? { edge_id: edge } : {}),
      ...(finding.field !== undefined ? { field: finding.field } : {}),
    };
  });
  const said = new Set(server.map((entry) => `${entry.code}|${entry.node_id ?? ''}`));
  const all = [
    ...server,
    ...local.filter((entry) => !said.has(`${entry.code}|${entry.node_id ?? ''}`)),
  ];
  return all.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}

export function problemsOf(
  spec: FlowGraph,
  manifests: readonly NodeManifest[],
  findings: readonly FlowFinding[] = [],
): readonly FlowProblem[] {
  return mergeProblems(validateFlow(spec, nodeTypesOf(manifests)), findings);
}
