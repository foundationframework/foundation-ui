// The canvas: pan, zoom, select, move and connect. It draws `spec` and reports every change through
// `onChange`; it fetches nothing and keeps no copy of the flow.
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ForwardedRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type Ref,
} from 'react';
import { Button, Icon } from '../components.js';
import { EdgeLine, EdgeMarkers, type EdgeTone } from './edges.js';
import {
  GRID,
  NODE_HEAD,
  NODE_WIDTH,
  PORT_ROW,
  PORT_ROW_TOUCH,
  autoLayout,
  boundsOf,
  clampZoom,
  edgeDistance,
  edgePath,
  edgePoint,
  fitView,
  freeSpot,
  inputPoint,
  nodeHeight,
  openingView,
  portPoint,
  positionsOf,
  rectBetween,
  rectContains,
  rectsOverlap,
  snap,
  toScreen,
  toWorld,
  zoomAt,
  type Rect,
} from './geometry.js';
import { labelFor } from './fields.js';
import { nodeIcon } from './glyphs.js';
import { feLabel, localized, portLabel, refusalLabel } from './labels.js';
import { Minimap, type MinimapNode } from './minimap.js';
import {
  addNode,
  canConnect,
  canInsert,
  connect,
  disconnect,
  downstream,
  insertOnEdge,
  manifestOf,
  moveNodes,
  nodeTypesOf,
  portKeyOf,
  portsOf,
  reconnect,
  removeNodes,
} from './model.js';
import { NodeCard, type TargetState } from './node.js';
import { FindNode, FloatingMenu, QuickAdd, type MenuEntry } from './popups.js';
import { copyNodes, duplicateNodes, pasteNodes, type FlowClip } from './refs.js';
import type {
  ChangeMeta,
  ConnectRefusal,
  FlowEdge,
  FlowGraph,
  FlowNode,
  FlowTrigger,
  FlowPosition,
  FlowProblem,
  FlowSelection,
  NodeManifest,
  OutPort,
  ProblemSeverity,
  StepState,
  StepStates,
} from './types.js';
import { useCoarsePointer, useGlide, useSize, useView } from './use-canvas.js';

export const NOTHING_SELECTED: FlowSelection = { nodes: [], edge: null };

export interface FlowCanvasProps<S extends FlowGraph> {
  readonly spec: S;
  readonly nodeTypes: readonly NodeManifest[];
  readonly onChange?: ((next: S, meta?: ChangeMeta) => void) | undefined;
  readonly readOnly?: boolean | undefined;
  readonly selection?: FlowSelection | undefined;
  readonly onSelectionChange?: ((next: FlowSelection) => void) | undefined;
  /** Shown on the nodes they are about. */
  readonly problems?: readonly FlowProblem[] | undefined;
  readonly stepStates?: StepStates | undefined;
  /** What was decided in the approval steps of a run, by node id. */
  readonly stepDecisions?: Readonly<Record<string, 'approved' | 'rejected' | 'expired'>> | undefined;
  /** The line under a node's title; by default a telling config value, else the node id. */
  readonly summarize?: ((node: FlowNode, type: NodeManifest | undefined) => string) | undefined;
  /** The person asked for a node's settings (Enter, double click, menu). */
  readonly onOpenNode?: ((id: string) => void) | undefined;
  readonly minimap?: boolean | undefined;
  /** A drag on the background selects an area instead of moving the view (for touch). */
  readonly selectArea?: boolean | undefined;
  /** A path was made that needs its condition written; open it. */
  readonly onOpenEdge?: ((edgeId: string) => void) | undefined;
}

export interface FlowCanvasHandle {
  /** Show the whole flow. */
  fit(): void;
  zoomBy(factor: number): void;
  zoomTo(zoom: number): void;
  /** Move the view so the node is visible; `focus` also gives it the keyboard. */
  reveal(id: string, focus?: boolean): void;
  focus(): void;
  autoLayout(): void;
  /** Add a node: after the selected one when it has a free way out, else in the middle of the view. */
  add(type: NodeManifest): void;
  /** A node type dragged from outside is over this screen point (`null`: it left or was dropped). */
  dragOver(type: NodeManifest | null, client?: FlowPosition): void;
  /** Drop it there; false when the point is outside the canvas. */
  drop(type: NodeManifest, client: FlowPosition): boolean;
  announce(message: string): void;
  /** Open the search over the nodes of this flow. */
  find(): void;
  copy(ids: readonly string[]): void;
  paste(): void;
  canPaste(): boolean;
}

interface Wire {
  readonly from: string;
  readonly port: string;
  /** The edge being moved to another target. */
  readonly edge?: string | undefined;
}

type Gesture =
  | {
      kind: 'pan';
      id: number;
      start: FlowPosition;
      origin: FlowPosition;
      moved: boolean;
      deselect: boolean;
    }
  | { kind: 'marquee'; id: number; start: FlowPosition; base: readonly string[]; moved: boolean }
  | {
      kind: 'node';
      id: number;
      start: FlowPosition;
      world: FlowPosition;
      node: string;
      ids: readonly string[];
      moved: boolean;
      toggle: boolean;
      wasSelected: boolean;
    }
  | {
      kind: 'wire';
      id: number;
      start: FlowPosition;
      wire: Wire;
      moved: boolean;
      occupied: string | null;
    }
  | { kind: 'pinch'; distance: number; anchor: FlowPosition; zoom: number };

interface Live {
  readonly drag?:
    | { readonly ids: ReadonlySet<string>; readonly dx: number; readonly dy: number }
    | undefined;
  readonly marquee?: Rect | undefined;
  /** A wire being drawn: where its loose end is (screen) and what is under it. */
  readonly wire?:
    | (Wire & {
        readonly at: FlowPosition;
        readonly over: string | null;
        readonly refusal: ConnectRefusal | null;
      })
    | undefined;
}

type Popup =
  | {
      readonly kind: 'add';
      readonly at: FlowPosition;
      readonly world: FlowPosition;
      readonly wire?: Wire | undefined;
      readonly edge?: string | undefined;
    }
  | {
      readonly kind: 'menu';
      readonly at: FlowPosition;
      /** `null`: the menu of the empty canvas. */
      readonly node: string | null;
      readonly world: FlowPosition;
    }
  | { readonly kind: 'find'; readonly at: FlowPosition };

/** What was copied last. Module scope, so a node can be pasted into another flow of the page. */
let clipboard: FlowClip | null = null;

/** Holding a finger still this long on the background starts an area selection. */
const HOLD_MS = 450;

const DRAG_THRESHOLD = 4;
const EDGE_PAN = 36;

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

const SUMMARY_KEYS = [
  'summary',
  'title',
  'name',
  'subject',
  'template_key',
  'action_id',
  'event_type',
  'recipient',
  'approvers',
  'goal',
  'flow_id',
];

function defaultSummary(node: FlowNode, trigger: FlowTrigger): string {
  if (node.type === 'trigger' && trigger.kind !== undefined) {
    if (trigger.kind === 'event' && trigger.event_type) return trigger.event_type;
    return labelFor(`kind_${trigger.kind}`, trigger.kind);
  }
  for (const key of SUMMARY_KEYS) {
    const value = node.config[key];
    if (typeof value === 'string' && value !== '') return value;
  }
  return node.id;
}

const stateOf = (states: StepStates | undefined, id: string): StepState | null => {
  if (states === undefined) return null;
  const value =
    states instanceof Map
      ? (states as ReadonlyMap<string, StepState>).get(id)
      : (states as Readonly<Record<string, StepState>>)[id];
  return value ?? null;
};

/** How an edge looks while a run is shown: flowing into the step at work, green behind finished ones. */
export function runTone(from: StepState | null, to: StepState | null): EdgeTone {
  if (from === 'skipped' || to === 'skipped') return 'skipped';
  if (from === 'succeeded' && (to === 'running' || to === 'waiting_approval')) return 'active';
  if (from === 'succeeded' && (to === 'succeeded' || to === 'failed')) return 'done';
  return 'default';
}

function FlowCanvasInner<S extends FlowGraph>(
  props: FlowCanvasProps<S>,
  handle: ForwardedRef<FlowCanvasHandle>,
): ReactElement {
  const {
    spec,
    nodeTypes,
    onChange,
    readOnly = false,
    selection: controlled,
    onSelectionChange,
    problems,
    stepStates,
    stepDecisions,
    summarize,
    onOpenNode,
    minimap = true,
    selectArea = false,
    onOpenEdge,
  } = props;
  const editable = !readOnly && onChange !== undefined;
  const root = useRef<HTMLDivElement>(null);
  const marker = `fe${useId().replace(/[^A-Za-z0-9]/g, '')}`;
  const hintId = useId();
  const size = useSize(root);
  const coarse = useCoarsePointer();
  const row = coarse ? PORT_ROW_TOUCH : PORT_ROW;
  const types = useMemo(() => nodeTypesOf(nodeTypes), [nodeTypes]);
  const { view, ref: viewRef, goal: viewGoal, set: setView } = useView({ x: 0, y: 0, zoom: 1 });

  const [own, setOwn] = useState(NOTHING_SELECTED);
  const selection = controlled ?? own;
  const select = useCallback(
    (next: FlowSelection) => {
      setOwn(next);
      onSelectionChange?.(next);
    },
    [onSelectionChange],
  );
  const selectNodes = (ids: readonly string[]): void => select({ nodes: ids, edge: null });
  const selected = useMemo(() => new Set(selection.nodes), [selection.nodes]);

  const [live, setLive] = useState<Live>({});
  const [sticky, setSticky] = useState<Wire | null>(null);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ world: FlowPosition; edge: string | null } | null>(null);
  const [notice, setNotice] = useState<{
    text: string;
    at: FlowPosition | null;
    tone: 'info' | 'danger';
    key: number;
  } | null>(null);
  const [message, setMessage] = useState('');
  const [space, setSpace] = useState(false);

  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, FlowPosition>());
  const pending = useRef<FlowPosition & { alt: boolean }>({ x: 0, y: 0, alt: false });
  const raf = useRef(0);
  const hovering = useRef(false);
  const pointerDown = useRef(false);
  const focusNext = useRef<string | null>(null);

  const announce = useCallback((text: string) => {
    // A repeated sentence must still be read.
    setMessage((was) => (was === text ? `${text}\u00a0` : text));
  }, []);
  const say = (
    text: string,
    at: FlowPosition | null = null,
    tone: 'info' | 'danger' = 'info',
  ): void => {
    announce(text);
    setNotice({ text, at, tone, key: Date.now() });
  };
  useEffect(() => {
    if (notice === null) return undefined;
    const id = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(id);
  }, [notice]);

  // ---------------------------------------------------------------- what to draw

  const target = useMemo(() => positionsOf(spec, types, row), [spec, types, row]);
  const { positions: glided, settle } = useGlide(target);
  const drag = live.drag;
  const at = (id: string): FlowPosition => {
    const base = glided.get(id) ?? target.get(id) ?? { x: 0, y: 0 };
    return drag?.ids.has(id) === true ? { x: base.x + drag.dx, y: base.y + drag.dy } : base;
  };

  const nodes = useMemo(
    () =>
      spec.nodes.map((node) => {
        const type = manifestOf(node, types);
        const ports = portsOf(node, type, spec.edges);
        const used = [
          ...new Set(
            spec.edges
              .filter((edge) => edge.from.node_id === node.id)
              .map((edge) => portKeyOf(node, type, edge)),
          ),
        ].join(' ');
        const title = localized(type?.title, node.type);
        const summary = summarize?.(node, type) ?? defaultSummary(node, spec.trigger);
        return {
          node,
          type,
          ports,
          used,
          title,
          summary,
          category: type?.category ?? 'data',
          icon: nodeIcon(node.type, type),
          height: nodeHeight(ports.length, row),
        };
      }),
    [spec, types, row, summarize],
  );
  const byId = useMemo(() => new Map(nodes.map((entry) => [entry.node.id, entry])), [nodes]);
  const titleOf = (id: string): string => byId.get(id)?.title ?? id;

  const marks = useMemo(() => {
    const out = new Map<string, { count: number; severity: ProblemSeverity }>();
    for (const problem of problems ?? []) {
      if (problem.node_id === undefined) continue;
      const was = out.get(problem.node_id);
      out.set(problem.node_id, {
        count: (was?.count ?? 0) + 1,
        severity: was?.severity === 'error' || problem.severity === 'error' ? 'error' : 'warning',
      });
    }
    return out;
  }, [problems]);

  const rectOf = (id: string): Rect => {
    const p = at(id);
    return { x: p.x, y: p.y, width: NODE_WIDTH, height: byId.get(id)?.height ?? NODE_HEAD };
  };
  const rects = (): Rect[] => spec.nodes.map((node) => rectOf(node.id));

  const endsOf = (
    edge: FlowEdge,
  ): { from: FlowPosition; to: FlowPosition; port: string } | null => {
    const source = byId.get(edge.from.node_id);
    if (source === undefined || !byId.has(edge.to.node_id)) return null;
    const port = portKeyOf(source.node, source.type, edge);
    return {
      from: portPoint(at(edge.from.node_id), source.ports, port, row),
      to: inputPoint(at(edge.to.node_id)),
      port,
    };
  };

  const wire: (Wire & { at?: FlowPosition }) | null =
    live.wire ?? (popup?.kind === 'add' ? (popup.wire ?? null) : null) ?? sticky;
  const wireKey = wire === null ? '' : `${wire.from} ${wire.port} ${wire.edge ?? ''}`;
  const valid = useMemo(() => {
    if (wireKey === '') return null;
    const [from, port, edge] = wireKey.split(' ') as [string, string, string];
    const out = new Set<string>();
    for (const node of spec.nodes)
      if (canConnect(spec, types, from, port, node.id, edge === '' ? undefined : edge).ok)
        out.add(node.id);
    return out;
  }, [spec, types, wireKey]);

  // ---------------------------------------------------------------- the view

  const local = (client: FlowPosition): FlowPosition => {
    const box = root.current?.getBoundingClientRect();
    return box === undefined ? client : { x: client.x - box.left, y: client.y - box.top };
  };
  const world = (client: FlowPosition): FlowPosition => toWorld(viewRef.current, local(client));
  const middle = (): FlowPosition =>
    toWorld(viewRef.current, { x: size.width / 2, y: size.height / 2 });

  const fit = (glide = true): void =>
    setView(fitView(boundsOf(rects()), size, { padding: 40 }), glide);
  const zoomBy = (factor: number): void =>
    setView(
      zoomAt(
        viewRef.current,
        { x: size.width / 2, y: size.height / 2 },
        viewRef.current.zoom * factor,
      ),
      true,
    );
  const centreOn = (point: FlowPosition, glide: boolean): void => {
    const current = viewRef.current;
    setView(
      {
        zoom: current.zoom,
        x: size.width / 2 - point.x * current.zoom,
        y: size.height / 2 - point.y * current.zoom,
      },
      glide,
    );
  };
  const reveal = (rect: Rect): void => {
    const current = viewGoal.current;
    const a = toScreen(current, rect);
    const b = toScreen(current, { x: rect.x + rect.width, y: rect.y + rect.height });
    const margin = 24;
    const shift = (low: number, high: number, length: number): number =>
      low < margin
        ? margin - low
        : high > length - margin
          ? Math.max(margin - low, length - margin - high)
          : 0;
    const dx = shift(a.x, b.x, size.width);
    const dy = shift(a.y, b.y, size.height);
    if (dx !== 0 || dy !== 0) setView({ ...current, x: current.x + dx, y: current.y + dy }, true);
  };

  const opened = useRef(false);
  const hold = useRef(0);
  useLayoutEffect(() => {
    if (opened.current || size.width === 0 || size.height === 0) return;
    opened.current = true;
    setView(openingView(boundsOf(rects()), size));
  });

  // A panel that opens beside the canvas must not cover what is selected.
  const lastSize = useRef(size);
  useEffect(() => {
    const was = lastSize.current;
    lastSize.current = size;
    const first = selection.nodes[0];
    if (was.width === 0 || first === undefined || gesture.current !== null) return;
    if (size.width < was.width || size.height < was.height) reveal(rectOf(first));
  }, [size]);

  // ---------------------------------------------------------------- changes

  const emit = (next: S, meta?: ChangeMeta): void => {
    if (next !== spec) onChange?.(next, meta);
  };

  const revealNew = (position: FlowPosition, id: string): void => {
    reveal({ x: position.x, y: position.y, width: NODE_WIDTH, height: NODE_HEAD });
    focusNext.current = id;
  };

  useEffect(() => {
    const id = focusNext.current;
    if (id === null) return;
    const element = root.current?.querySelector<HTMLElement>(`[data-fe-node="${id}"]`);
    if (element === null || element === undefined) return;
    focusNext.current = null;
    element.focus({ preventScroll: true });
  });

  /** A new "If" path is nothing without its condition: the server stores no flow that lacks it. */
  const askForCondition = (next: S): boolean => {
    const before = new Set(spec.edges.map((edge) => edge.id));
    const added = next.edges.find((edge) => !before.has(edge.id) && edge.condition === '');
    if (added === undefined) return false;
    select({ nodes: [], edge: added.id });
    onOpenEdge?.(added.id);
    return true;
  };

  const connectTo = (current: Wire, to: string, screen: FlowPosition | null): boolean => {
    const check = canConnect(spec, types, current.from, current.port, to, current.edge);
    if (!check.ok) {
      say(refusalLabel(check.reason), screen, 'danger');
      return false;
    }
    const next =
      current.edge === undefined
        ? connect(spec, types, current.from, current.port, to)
        : reconnect(spec, types, current.edge, to);
    emit(next);
    askForCondition(next);
    announce(feLabel('connected', { from: titleOf(current.from), to: titleOf(to) }));
    return true;
  };

  const addAt = (type: NodeManifest, position: FlowPosition, wired?: Wire): void => {
    if (!editable) return;
    const added = addNode(spec, type, position);
    let next = added.spec;
    if (wired !== undefined) {
      const base = wired.edge === undefined ? next : disconnect(next, wired.edge);
      next = connect(base, types, wired.from, wired.port, added.id);
    }
    emit(next);
    if (!askForCondition(next)) {
      selectNodes([added.id]);
      revealNew(position, added.id);
    } else reveal({ x: position.x, y: position.y, width: NODE_WIDTH, height: NODE_HEAD });
    announce(feLabel('added', { name: localized(type.title) }));
  };

  const insertInto = (type: NodeManifest, edgeId: string): boolean => {
    const edge = spec.edges.find((entry) => entry.id === edgeId);
    const source = edge === undefined ? undefined : target.get(edge.from.node_id);
    const next = edge === undefined ? undefined : target.get(edge.to.node_id);
    if (
      !editable ||
      edge === undefined ||
      source === undefined ||
      next === undefined ||
      !canInsert(type)
    )
      return false;
    // Make room: what follows moves right until there is a column free.
    const step = NODE_WIDTH + 64;
    const need = Math.max(0, source.x + 2 * step - next.x);
    const position = {
      x: snap(need > 0 ? source.x + step : (source.x + next.x) / 2),
      y: snap((source.y + next.y) / 2),
    };
    const inserted = insertOnEdge(spec, types, edgeId, type, position);
    if (inserted === null) return false;
    let result = inserted.spec;
    if (need > 0) {
      const after = new Set(downstream(spec, edge.to.node_id));
      after.delete(edge.from.node_id);
      result = moveNodes(
        result,
        new Map(
          [...after].map((id) => [
            id,
            { x: (target.get(id)?.x ?? 0) + need, y: target.get(id)?.y ?? 0 },
          ]),
        ),
      );
    }
    emit(result);
    selectNodes([inserted.id]);
    revealNew(position, inserted.id);
    announce(feLabel('inserted', { name: localized(type.title) }));
    return true;
  };

  const addSmart = (type: NodeManifest): void => {
    const only = selection.nodes.length === 1 ? byId.get(selection.nodes[0] as string) : undefined;
    const used = new Set(only?.used.split(' '));
    const free: OutPort | undefined = only?.ports.find((port) => !used.has(port.key));
    if (only !== undefined && free !== undefined && type.node_type !== 'trigger') {
      const from = at(only.node.id);
      const index = only.ports.indexOf(free);
      const position = freeSpot(
        { x: from.x + NODE_WIDTH + 80, y: from.y + index * (NODE_HEAD + 24) },
        rects(),
      );
      addAt(type, position, { from: only.node.id, port: free.key });
      return;
    }
    // Nothing chosen and one way into the end: the new step goes there, ready and connected.
    if (only === undefined && type.node_type !== 'trigger' && type.node_type !== 'end') {
      const ends = new Set(spec.nodes.filter((node) => node.type === 'end').map((node) => node.id));
      const last = spec.edges.filter((edge) => ends.has(edge.to.node_id));
      if (last.length === 1 && insertInto(type, (last[0] as FlowEdge).id)) return;
    }
    const centre = middle();
    addAt(type, freeSpot({ x: centre.x - NODE_WIDTH / 2, y: centre.y - NODE_HEAD / 2 }, rects()));
  };

  const remove = (ids: readonly string[]): void => {
    if (!editable || ids.length === 0) return;
    const next = removeNodes(spec, ids);
    if (next === spec) {
      say(feLabel('triggerStays'), null, 'danger');
      return;
    }
    const count = spec.nodes.length - next.nodes.length;
    emit(next);
    select(NOTHING_SELECTED);
    root.current?.focus({ preventScroll: true });
    say(
      feLabel('deleted', {
        count,
        key: /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z',
      }),
    );
  };

  const removeEdge = (id: string): void => {
    if (!editable) return;
    emit(disconnect(spec, id));
    select(NOTHING_SELECTED);
    root.current?.focus({ preventScroll: true });
    announce(feLabel('disconnected'));
  };

  const duplicate = (ids: readonly string[]): void => {
    if (!editable) return;
    const copy = duplicateNodes(spec, ids, { x: 32, y: 48 });
    if (copy.ids.length === 0) return;
    emit(copy.spec);
    selectNodes(copy.ids);
    focusNext.current = copy.ids[0] ?? null;
    announce(feLabel('duplicated', { count: copy.ids.length }));
  };

  const arrange = (): void => {
    if (!editable) return;
    const next = autoLayout(spec, types, row);
    emit(moveNodes(spec, next));
    const after = spec.nodes.map((node) => ({
      ...(next.get(node.id) ?? { x: 0, y: 0 }),
      width: NODE_WIDTH,
      height: byId.get(node.id)?.height ?? NODE_HEAD,
    }));
    setView(openingView(boundsOf(after), size), true);
    announce(feLabel('laidOut'));
  };

  // ---------------------------------------------------------------- hit testing

  const nodeUnder = (point: FlowPosition, margin = 8): string | null => {
    for (let i = spec.nodes.length - 1; i >= 0; i -= 1) {
      const id = (spec.nodes[i] as FlowNode).id;
      if (rectContains(rectOf(id), point, margin)) return id;
    }
    // Close to an input port counts too.
    const radius = (coarse ? 28 : 16) / viewRef.current.zoom;
    return (
      spec.nodes.find(
        (node) =>
          Math.hypot(inputPoint(at(node.id)).x - point.x, inputPoint(at(node.id)).y - point.y) <=
          radius,
      )?.id ?? null
    );
  };

  /** A finger may miss the dot: the nearest output port within reach. */
  const portNear = (point: FlowPosition): { node: string; port: string } | null => {
    if (!coarse) return null;
    const radius = 24 / viewRef.current.zoom;
    for (const entry of nodes) {
      for (const port of entry.ports) {
        const p = portPoint(at(entry.node.id), entry.ports, port.key, row);
        if (Math.hypot(p.x - point.x, p.y - point.y) <= radius)
          return { node: entry.node.id, port: port.key };
      }
    }
    return null;
  };

  const edgeUnder = (point: FlowPosition): string | null => {
    const radius = 18 / viewRef.current.zoom;
    for (const edge of spec.edges) {
      const ends = endsOf(edge);
      if (ends !== null && edgeDistance(point, ends.from, ends.to) <= radius) return edge.id;
    }
    return null;
  };

  // ---------------------------------------------------------------- gestures

  const cancelGesture = (): void => {
    gesture.current = null;
    window.cancelAnimationFrame(raf.current);
    raf.current = 0;
    setLive({});
  };

  const wireAt = (current: Wire, client: FlowPosition): NonNullable<Live['wire']> => {
    const point = world(client);
    const over = nodeUnder(point);
    const check =
      over === null
        ? null
        : canConnect(spec, types, current.from, current.port, over, current.edge);
    return {
      ...current,
      at: local(client),
      over,
      refusal: check === null || check.ok ? null : check.reason,
    };
  };

  /** One frame of a gesture; re-arms itself while it pans at the rim. */
  const paint = (): void => {
    raf.current = 0;
    const current = gesture.current;
    if (current === null || current.kind === 'pinch') return;
    const client = pending.current;
    if (current.kind === 'pan') {
      const view_ = viewRef.current;
      setView({
        zoom: view_.zoom,
        x: current.origin.x + client.x - current.start.x,
        y: current.origin.y + client.y - current.start.y,
      });
      return;
    }
    if (!current.moved) return;
    const p = local(client);
    const rim = (value: number, length: number): number =>
      value < EDGE_PAN
        ? (EDGE_PAN - value) / 3
        : value > length - EDGE_PAN
          ? (length - EDGE_PAN - value) / 3
          : 0;
    const dx = Math.max(-14, Math.min(14, rim(p.x, size.width)));
    const dy = Math.max(-14, Math.min(14, rim(p.y, size.height)));
    if (dx !== 0 || dy !== 0) {
      const view_ = viewRef.current;
      setView({ zoom: view_.zoom, x: view_.x + dx, y: view_.y + dy });
      raf.current = window.requestAnimationFrame(paint);
    }
    if (current.kind === 'node') {
      const now = world(client);
      let mx = now.x - current.world.x;
      let my = now.y - current.world.y;
      const anchor = target.get(current.node);
      if (anchor !== undefined && !client.alt) {
        mx = snap(anchor.x + mx) - anchor.x;
        my = snap(anchor.y + my) - anchor.y;
      }
      setLive({ drag: { ids: new Set(current.ids), dx: mx, dy: my } });
    } else if (current.kind === 'wire') {
      setLive({ wire: wireAt(current.wire, client) });
    } else {
      const box = rectBetween(world(current.start), world(client));
      setLive({ marquee: box });
      const inside = spec.nodes
        .filter((node) => rectsOverlap(box, rectOf(node.id)))
        .map((node) => node.id);
      selectNodes([...new Set([...current.base, ...inside])]);
    }
  };

  const schedule = (): void => {
    if (raf.current === 0) raf.current = window.requestAnimationFrame(paint);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const element = event.target as Element;
    if (element.closest('[data-fe-own]') !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1) return;
    const client = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, client);
    root.current?.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    pointerDown.current = true;
    setPopup(null);
    setNotice(null);
    pending.current = { ...client, alt: event.altKey };

    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [FlowPosition, FlowPosition];
      cancelGesture();
      const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesture.current = {
        kind: 'pinch',
        distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        anchor: world(centre),
        zoom: viewRef.current.zoom,
      };
      return;
    }
    if (pointers.current.size > 2) return;

    const pan = (deselect: boolean): void => {
      gesture.current = {
        kind: 'pan',
        id: event.pointerId,
        start: client,
        origin: { x: viewRef.current.x, y: viewRef.current.y },
        moved: false,
        deselect,
      };
    };
    if (event.button === 1 || space) {
      root.current?.focus({ preventScroll: true });
      pan(false);
      return;
    }

    const dot = element.closest('[data-fe-port-out]');
    const near = dot === null ? portNear(world(client)) : null;
    const from = dot?.getAttribute('data-fe-port-out') ?? near?.node;
    const port = dot?.getAttribute('data-port') ?? near?.port;
    const nodeId = element.closest('[data-fe-node]')?.getAttribute('data-fe-node') ?? null;

    if (sticky !== null) {
      const tapped =
        element.closest('[data-fe-port-in]')?.getAttribute('data-fe-port-in') ??
        (from === undefined || from === null ? nodeUnder(world(client)) : null);
      if (tapped !== null) {
        if (connectTo(sticky, tapped, local(client))) setSticky(null);
        return;
      }
    }

    if (editable && from !== undefined && from !== null && port !== undefined && port !== null) {
      const source = byId.get(from);
      const spec_ = source?.ports.find((entry) => entry.key === port);
      const used = spec.edges.find(
        (edge) =>
          edge.from.node_id === from &&
          source !== undefined &&
          portKeyOf(source.node, source.type, edge) === port,
      );
      // A way out that holds one edge and has it: grabbing the dot moves that edge.
      const occupied = spec_?.multiple === false && used !== undefined ? used.id : null;
      setSticky(null);
      gesture.current = {
        kind: 'wire',
        id: event.pointerId,
        start: client,
        wire: { from, port, ...(occupied === null ? {} : { edge: occupied }) },
        moved: false,
        occupied,
      };
      return;
    }
    const moveEnd = element.closest('[data-fe-reconnect]')?.getAttribute('data-fe-reconnect');
    if (editable && moveEnd !== undefined && moveEnd !== null) {
      const edge = spec.edges.find((entry) => entry.id === moveEnd);
      const ends = edge === undefined ? null : endsOf(edge);
      if (edge !== undefined && ends !== null) {
        gesture.current = {
          kind: 'wire',
          id: event.pointerId,
          start: client,
          wire: { from: edge.from.node_id, port: ends.port, edge: edge.id },
          moved: false,
          occupied: edge.id,
        };
        return;
      }
    }

    if (nodeId !== null) {
      const toggle = event.shiftKey || event.metaKey || event.ctrlKey;
      const wasSelected = selected.has(nodeId);
      const ids = toggle
        ? wasSelected
          ? selection.nodes
          : [...selection.nodes, nodeId]
        : wasSelected
          ? selection.nodes
          : [nodeId];
      if (ids !== selection.nodes || selection.edge !== null) selectNodes(ids);
      root.current
        ?.querySelector<HTMLElement>(`[data-fe-node="${nodeId}"]`)
        ?.focus({ preventScroll: true });
      gesture.current = {
        kind: 'node',
        id: event.pointerId,
        start: client,
        world: world(client),
        node: nodeId,
        ids,
        moved: false,
        toggle,
        wasSelected,
      };
      return;
    }

    root.current?.focus({ preventScroll: true });
    const edgeId = element.getAttribute('data-fe-edge');
    if (edgeId !== null) {
      select({ nodes: [], edge: edgeId });
      return;
    }
    const marquee = (base: readonly string[]): void => {
      gesture.current = {
        kind: 'marquee',
        id: event.pointerId,
        start: client,
        base,
        moved: false,
      };
    };
    if (event.shiftKey || (selectArea && event.button === 0)) {
      marquee(selection.nodes);
      return;
    }
    pan(true);
    if (event.pointerType === 'mouse') return;
    const id = event.pointerId;
    window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => {
      const current = gesture.current;
      if (current?.kind !== 'pan' || current.id !== id || current.moved) return;
      marquee([]);
      announce(feLabel('areaSelect'));
      setLive({ marquee: rectBetween(world(client), world(client)) });
    }, HOLD_MS);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const client = { x: event.clientX, y: event.clientY };
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, client);
    const current = gesture.current;
    if (current === null) {
      if (sticky !== null && event.pointerType === 'mouse')
        setLive({ wire: wireAt(sticky, client) });
      const element = event.target as Element;
      const edge =
        element.getAttribute('data-fe-edge') ??
        element.closest('[data-fe-edge-tools]')?.getAttribute('data-fe-edge-tools') ??
        null;
      if (edge !== hot) setHot(edge);
      return;
    }
    if (current.kind === 'pinch') {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()] as [FlowPosition, FlowPosition];
      const centre = local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const zoom = clampZoom((current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / current.distance);
      setView({
        zoom,
        x: centre.x - current.anchor.x * zoom,
        y: centre.y - current.anchor.y * zoom,
      });
      return;
    }
    if (current.id !== event.pointerId) return;
    pending.current = { ...client, alt: event.altKey };
    if (!current.moved) {
      if (Math.hypot(client.x - current.start.x, client.y - current.start.y) < DRAG_THRESHOLD)
        return;
      current.moved = true;
      if (current.kind === 'node' && !editable) {
        gesture.current = {
          kind: 'pan',
          id: current.id,
          start: current.start,
          origin: { x: viewRef.current.x, y: viewRef.current.y },
          moved: true,
          deselect: false,
        };
      }
    }
    schedule();
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    window.clearTimeout(hold.current);
    pointers.current.delete(event.pointerId);
    pointerDown.current = pointers.current.size > 0;
    const current = gesture.current;
    if (current === null) return;
    if (current.kind === 'pinch') {
      if (pointers.current.size < 2) gesture.current = null;
      return;
    }
    if (current.id !== event.pointerId) return;
    const client = { x: event.clientX, y: event.clientY };
    pending.current = { ...client, alt: event.altKey };
    const cancelled = event.type === 'pointercancel';
    window.cancelAnimationFrame(raf.current);
    raf.current = 0;
    gesture.current = null;
    setLive({});

    if (current.kind === 'pan') {
      if (current.moved)
        setView({
          zoom: viewRef.current.zoom,
          x: current.origin.x + client.x - current.start.x,
          y: current.origin.y + client.y - current.start.y,
        });
      else if (current.deselect && !cancelled) {
        setSticky(null);
        select(NOTHING_SELECTED);
      }
      return;
    }
    if (current.kind === 'node') {
      if (!current.moved) {
        if (current.toggle && current.wasSelected)
          selectNodes(current.ids.filter((id) => id !== current.node));
        else if (!current.toggle) selectNodes([current.node]);
        return;
      }
      if (cancelled) return;
      const now = world(client);
      const anchor = target.get(current.node) ?? { x: 0, y: 0 };
      let mx = now.x - current.world.x;
      let my = now.y - current.world.y;
      if (!event.altKey) {
        mx = snap(anchor.x + mx) - anchor.x;
        my = snap(anchor.y + my) - anchor.y;
      }
      const moved = new Map(
        current.ids.map(
          (id) =>
            [
              id,
              {
                x: Math.round((target.get(id)?.x ?? 0) + mx),
                y: Math.round((target.get(id)?.y ?? 0) + my),
              },
            ] as const,
        ),
      );
      settle(new Map([...target, ...moved]));
      emit(moveNodes(spec, moved));
      announce(
        current.ids.length === 1
          ? feLabel('moved', { name: titleOf(current.node) })
          : feLabel('movedMany', { count: current.ids.length }),
      );
      return;
    }
    if (current.kind === 'marquee') return;
    // a wire
    if (cancelled) return;
    if (!current.moved) {
      // A tap on an output: choose the target with the next tap (or the keyboard).
      if (current.occupied === null) setSticky(current.wire);
      else select({ nodes: [], edge: current.occupied });
      return;
    }
    const spot = local(client);
    if (spot.x < 0 || spot.y < 0 || spot.x > size.width || spot.y > size.height) return;
    const point = world(client);
    const over = nodeUnder(point);
    if (over !== null) {
      const unchanged =
        current.wire.edge !== undefined &&
        spec.edges.find((edge) => edge.id === current.wire.edge)?.to.node_id === over;
      if (!unchanged) connectTo(current.wire, over, spot);
      return;
    }
    if (edgeUnder(point) !== null && current.occupied !== null) return;
    setPopup({
      kind: 'add',
      at: spot,
      world: { x: snap(point.x), y: snap(point.y - NODE_HEAD / 2) },
      wire: current.wire,
    });
  };

  // ---------------------------------------------------------------- wheel, space

  useEffect(() => {
    const element = root.current;
    if (element === null) return undefined;
    const wheel = (event: WheelEvent): void => {
      if ((event.target as Element).closest?.('.ok-fe-pop') !== null) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : 1;
      const box = element.getBoundingClientRect();
      const current = viewRef.current;
      if (event.ctrlKey || event.metaKey) {
        const step = Math.max(-50, Math.min(50, event.deltaY * unit));
        setView(
          zoomAt(
            current,
            { x: event.clientX - box.left, y: event.clientY - box.top },
            current.zoom * Math.exp(-step * 0.006),
          ),
        );
      } else {
        const sideways = event.shiftKey && event.deltaX === 0;
        setView({
          zoom: current.zoom,
          x: current.x - (sideways ? event.deltaY : event.deltaX) * unit,
          y: current.y - (sideways ? 0 : event.deltaY) * unit,
        });
      }
      setPopup(null);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [setView, viewRef]);

  useEffect(() => {
    const down = (event: KeyboardEvent): void => {
      if (
        event.code !== 'Space' ||
        isTyping(event.target) ||
        (event.target as Element)?.closest?.('button, a') !== null
      )
        return;
      if (!hovering.current && root.current?.contains(event.target as Node) !== true) return;
      event.preventDefault();
      setSpace(true);
    };
    const up = (event: KeyboardEvent): void => {
      if (event.code === 'Space') setSpace(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useEffect(() => () => window.cancelAnimationFrame(raf.current), []);

  // ---------------------------------------------------------------- menus and keys

  const popupAt = (id: string): FlowPosition => {
    const rect = rectOf(id);
    return toScreen(viewRef.current, { x: rect.x + 24, y: rect.y + 44 });
  };

  const openMenu = (id: string): void => {
    if (!byId.has(id)) return;
    // A menu opened on a selection of several keeps it.
    if (!selected.has(id)) selectNodes([id]);
    const rect = rectOf(id);
    setPopup({
      kind: 'menu',
      node: id,
      at: popupAt(id),
      world: { x: rect.x, y: rect.y + rect.height },
    });
  };

  const openFind = (): void => {
    setPopup({ kind: 'find', at: { x: Math.max(8, size.width / 2 - 140), y: 12 } });
  };

  const jumpTo = (id: string): void => {
    setPopup(null);
    if (!byId.has(id)) return;
    selectNodes([id]);
    const rect = rectOf(id);
    // Close enough to read the node that was asked for.
    const current = viewRef.current;
    const zoom = Math.max(current.zoom, 0.8);
    setView(
      {
        zoom,
        x: size.width / 2 - (rect.x + rect.width / 2) * zoom,
        y: size.height / 2 - (rect.y + rect.height / 2) * zoom,
      },
      true,
    );
    focusNext.current = id;
    announce(feLabel('found', { name: titleOf(id) }));
  };

  const copy = (ids: readonly string[]): boolean => {
    const clip = copyNodes(spec, ids);
    if (clip === null) {
      if (ids.length > 0) say(feLabel('triggerNotCopied'), null, 'danger');
      return false;
    }
    clipboard = clip;
    say(feLabel('copied', { count: clip.nodes.length }));
    return true;
  };

  const cut = (ids: readonly string[]): void => {
    if (!editable || !copy(ids)) return;
    const next = removeNodes(spec, ids);
    emit(next);
    select(NOTHING_SELECTED);
    root.current?.focus({ preventScroll: true });
  };

  const paste = (at?: FlowPosition): void => {
    if (!editable || clipboard === null) return;
    const done = pasteNodes(
      spec,
      clipboard,
      at === undefined ? undefined : { at: { x: snap(at.x), y: snap(at.y) } },
    );
    emit(done.spec);
    selectNodes(done.ids);
    focusNext.current = done.ids[0] ?? null;
    const first = done.spec.nodes.find((node) => node.id === done.ids[0]);
    if (first?.position !== undefined)
      reveal({ ...first.position, width: NODE_WIDTH, height: NODE_HEAD });
    announce(feLabel('pasted', { count: done.ids.length }));
  };

  const openAdd = (id: string, portKey: string): void => {
    const entry = byId.get(id);
    if (entry === undefined) return;
    const from = portPoint(at(id), entry.ports, portKey, row);
    const spot = freeSpot({ x: from.x + 80, y: from.y - NODE_HEAD / 2 }, rects());
    setPopup({
      kind: 'add',
      at: toScreen(viewRef.current, { x: from.x + 24, y: from.y - 16 }),
      world: spot,
      wire: { from: id, port: portKey },
    });
  };

  const startWire = (id: string, portKey: string): void => {
    setSticky({ from: id, port: portKey });
    announce(feLabel('connecting', { node: titleOf(id), port: portKey }));
  };

  // Stable callbacks, so memoised nodes stay memoised.
  const actions = useRef({ startWire, openAdd, openMenu });
  actions.current = { startWire, openAdd, openMenu };
  const onPortKey = useCallback(
    (id: string, port: string) => actions.current.startWire(id, port),
    [],
  );
  const onAddAfter = useCallback(
    (id: string, port: string) => actions.current.openAdd(id, port),
    [],
  );
  const onMenu = useCallback((id: string) => actions.current.openMenu(id), []);

  const canvasEntries = (at: FlowPosition, screen: FlowPosition): MenuEntry[] => [
    {
      id: 'add',
      label: feLabel('addNode'),
      icon: 'plus',
      disabled: !editable,
      run: () =>
        setPopup({
          kind: 'add',
          at: screen,
          world: { x: snap(at.x), y: snap(at.y) },
        }),
    },
    {
      id: 'paste',
      label: feLabel('paste'),
      icon: 'file',
      disabled: !editable || clipboard === null,
      run: () => {
        setPopup(null);
        paste(at);
      },
    },
    {
      id: 'find',
      label: feLabel('findNode'),
      icon: 'search',
      run: openFind,
    },
    {
      id: 'selectAll',
      label: feLabel('selectAll'),
      icon: 'check',
      run: () => {
        setPopup(null);
        selectNodes(spec.nodes.map((node) => node.id));
        root.current?.focus({ preventScroll: true });
      },
    },
  ];

  const menuEntries = (id: string): MenuEntry[] => {
    const entry = byId.get(id);
    if (entry === undefined) return [];
    const group = selected.has(id) ? selection.nodes : [id];
    const run = (action: () => void) => (): void => {
      setPopup(null);
      focusNext.current = id;
      action();
    };
    const targets: MenuEntry[] = entry.ports.flatMap((port) =>
      spec.nodes
        .filter((node) => canConnect(spec, types, id, port.key, node.id).ok)
        .map((node, index) => ({
          id: `${port.key}-${node.id}`,
          label: `${titleOf(node.id)} (${node.id})`,
          ...(index === 0 && entry.ports.length > 1 ? { group: portLabel(port) } : {}),
          run: run(() => void connectTo({ from: id, port: port.key }, node.id, null)),
        })),
    );
    return [
      ...(onOpenNode === undefined
        ? []
        : [
            {
              id: 'settings',
              label: feLabel('settings'),
              icon: 'settings',
              run: () => {
                setPopup(null);
                onOpenNode(id);
              },
            },
          ]),
      ...(entry.node.type === 'end'
        ? []
        : [
            {
              id: 'connect',
              label: feLabel('connectTo'),
              icon: 'link',
              disabled: targets.length === 0,
              items: targets,
            },
          ]),
      {
        id: 'duplicate',
        label: feLabel('duplicate'),
        icon: 'copy',
        disabled: entry.node.type === 'trigger',
        run: run(() => duplicate(group)),
      },
      {
        id: 'copy',
        label: feLabel('copy'),
        icon: 'copy',
        disabled: entry.node.type === 'trigger' && group.length === 1,
        run: run(() => void copy(group)),
      },
      {
        id: 'cut',
        label: feLabel('cut'),
        icon: 'copy',
        disabled: entry.node.type === 'trigger' && group.length === 1,
        run: () => {
          setPopup(null);
          cut(group);
        },
      },
      {
        id: 'paste',
        label: feLabel('paste'),
        icon: 'file',
        disabled: clipboard === null,
        run: () => {
          setPopup(null);
          const rect = rectOf(id);
          paste({ x: rect.x + 32, y: rect.y + rect.height + 24 });
        },
      },
      {
        id: 'delete',
        label: feLabel('delete'),
        icon: 'trash',
        danger: true,
        disabled: removeNodes(spec, group) === spec,
        run: () => {
          setPopup(null);
          remove(group);
        },
      },
    ];
  };

  const closePopup = (): void => {
    const current = popup;
    setPopup(null);
    if (current?.kind === 'menu' && current.node !== null) focusNext.current = current.node;
    else root.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (isTyping(event.target) || (event.target as Element).closest('.ok-fe-pop') !== null) return;
    const mod = event.ctrlKey || event.metaKey;
    const focused =
      (event.target as Element).closest('[data-fe-node]')?.getAttribute('data-fe-node') ?? null;
    const onControl = (event.target as Element).closest('button') !== null;
    const ids = focused !== null && !selected.has(focused) ? [focused] : selection.nodes;
    const done = (): void => event.preventDefault();

    if (event.key === 'Escape') {
      if (gesture.current !== null) {
        cancelGesture();
        done();
      } else if (sticky !== null) {
        setSticky(null);
        setLive({});
        done();
      } else if (selection.nodes.length > 0 || selection.edge !== null) {
        select(NOTHING_SELECTED);
        done();
      }
      return;
    }
    if (mod && event.key.toLowerCase() === 'a') {
      done();
      selectNodes(spec.nodes.map((node) => node.id));
      return;
    }
    if (mod && event.key.toLowerCase() === 'd') {
      done();
      duplicate(ids);
      return;
    }
    if (mod && !event.shiftKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'c') {
        // Text the reader has marked is what they meant to copy.
        if ((window.getSelection()?.toString() ?? '') !== '') return;
        done();
        copy(ids);
      } else if (key === 'x' && editable) {
        done();
        cut(ids);
      } else if (key === 'v' && editable) {
        done();
        paste();
      } else if (key === 'f') {
        done();
        openFind();
      }
      return;
    }
    if (mod || event.altKey) return;
    if (event.key === '/') openFind();
    else if (event.key === '+' || event.key === '=') zoomBy(1.2);
    else if (event.key === '-') zoomBy(1 / 1.2);
    else if (event.key === '0') fit();
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selection.edge !== null && focused === null) removeEdge(selection.edge);
      else remove(ids);
    } else if (event.key.startsWith('Arrow') && editable && ids.length > 0) {
      const step = event.shiftKey ? GRID * 4 : GRID;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const moved = new Map(
        ids.map(
          (id) =>
            [id, { x: (target.get(id)?.x ?? 0) + dx, y: (target.get(id)?.y ?? 0) + dy }] as const,
        ),
      );
      settle(new Map([...target, ...moved]));
      emit(moveNodes(spec, moved), { coalesce: `move:${ids.join(',')}` });
      const first = moved.get(ids[0] as string);
      if (first !== undefined) reveal({ ...first, width: NODE_WIDTH, height: NODE_HEAD });
      announce(
        ids.length === 1
          ? feLabel('moved', { name: titleOf(ids[0] as string) })
          : feLabel('movedMany', { count: ids.length }),
      );
    } else if (focused !== null && !onControl && event.key === 'Enter') {
      if (sticky !== null) {
        if (connectTo(sticky, focused, null)) setSticky(null);
      } else if (event.shiftKey) {
        selectNodes(
          selected.has(focused)
            ? selection.nodes.filter((id) => id !== focused)
            : [...selection.nodes, focused],
        );
      } else {
        if (!selected.has(focused)) selectNodes([focused]);
        onOpenNode?.(focused);
      }
    } else if (focused !== null && editable && event.key.toLowerCase() === 'c') openMenu(focused);
    else return;
    done();
  };

  useImperativeHandle(handle, () => ({
    fit: () => fit(),
    zoomBy,
    zoomTo: (zoom) =>
      setView(zoomAt(viewRef.current, { x: size.width / 2, y: size.height / 2 }, zoom), true),
    reveal: (id, focus) => {
      if (!byId.has(id)) return;
      const rect = rectOf(id);
      centreOn({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }, true);
      if (focus === true)
        root.current
          ?.querySelector<HTMLElement>(`[data-fe-node="${id}"]`)
          ?.focus({ preventScroll: true });
    },
    focus: () => root.current?.focus({ preventScroll: true }),
    find: openFind,
    copy: (ids) => void copy(ids),
    paste: () => paste(),
    canPaste: () => clipboard !== null,
    autoLayout: arrange,
    add: addSmart,
    dragOver: (type, client) => {
      const spot = client === undefined ? null : local(client);
      if (
        type === null ||
        spot === null ||
        spot.x < 0 ||
        spot.y < 0 ||
        spot.x > size.width ||
        spot.y > size.height
      ) {
        setDrop(null);
        return;
      }
      const point = toWorld(viewRef.current, spot);
      setDrop({
        world: { x: snap(point.x - NODE_WIDTH / 2), y: snap(point.y - NODE_HEAD / 2) },
        edge: canInsert(type) ? edgeUnder(point) : null,
      });
    },
    drop: (type, client) => {
      setDrop(null);
      const spot = local(client);
      if (!editable || spot.x < 0 || spot.y < 0 || spot.x > size.width || spot.y > size.height)
        return false;
      const point = toWorld(viewRef.current, spot);
      const edge = edgeUnder(point);
      if (edge === null || !insertInto(type, edge))
        addAt(type, { x: snap(point.x - NODE_WIDTH / 2), y: snap(point.y - NODE_HEAD / 2) });
      return true;
    },
    announce,
  }));

  // ---------------------------------------------------------------- drawing

  const hovered = live.wire?.over ?? null;
  const targetOf = (id: string): TargetState => {
    if (wire === null || valid === null) return null;
    if (id === hovered) return valid.has(id) ? 'hover' : id === wire.from ? 'source' : 'refused';
    if (id === wire.from) return 'source';
    return valid.has(id) ? 'valid' : 'invalid';
  };

  const lines = spec.edges.flatMap((edge) => {
    const ends = endsOf(edge);
    return ends === null ? [] : [{ edge, ...ends }];
  });

  const wireEnd = ((): { from: FlowPosition; to: FlowPosition } | null => {
    if (wire === null) return null;
    const source = byId.get(wire.from);
    if (source === undefined) return null;
    const from = portPoint(at(wire.from), source.ports, wire.port, row);
    if (popup?.kind === 'add' && popup.wire !== undefined)
      return { from, to: { x: popup.world.x, y: popup.world.y + NODE_HEAD / 2 } };
    if (live.wire === undefined) return null;
    // The loose end snaps to the input it would connect to.
    const to =
      hovered !== null && valid?.has(hovered) === true
        ? inputPoint(at(hovered))
        : toWorld(view, live.wire.at);
    return { from, to };
  })();

  const mini: MinimapNode[] = nodes.map((entry) => ({
    id: entry.node.id,
    ...rectOf(entry.node.id),
    category: entry.category,
    selected: selected.has(entry.node.id),
  }));
  const dropLine = drop?.edge ?? null;

  return (
    <div
      ref={root}
      className="ok-fe-canvas"
      role="application"
      aria-label={feLabel('canvas')}
      aria-describedby={hintId}
      tabIndex={0}
      data-wiring={wire === null ? undefined : true}
      data-panning={space || undefined}
      data-zoom={view.zoom.toFixed(3)}
      style={{
        backgroundSize: `${GRID * view.zoom * (view.zoom < 0.6 ? 4 : 1)}px ${GRID * view.zoom * (view.zoom < 0.6 ? 4 : 1)}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerEnter={() => {
        hovering.current = true;
      }}
      onPointerLeave={() => {
        hovering.current = false;
        if (gesture.current === null) setHot(null);
      }}
      onDoubleClick={(event) => {
        if ((event.target as Element).closest('[data-fe-own]') !== null) return;
        // Pointer capture retargets the event, so ask what is really under the pointer.
        const point = world({ x: event.clientX, y: event.clientY });
        const id = nodeUnder(point, 0);
        if (id !== null) onOpenNode?.(id);
        else if (editable && edgeUnder(point) === null)
          setPopup({
            kind: 'add',
            at: local({ x: event.clientX, y: event.clientY }),
            world: { x: snap(point.x - NODE_WIDTH / 2), y: snap(point.y - NODE_HEAD / 2) },
          });
      }}
      onContextMenu={(event) => {
        if (!editable) return;
        const id =
          (event.target as Element).closest('[data-fe-node]')?.getAttribute('data-fe-node') ??
          nodeUnder(world({ x: event.clientX, y: event.clientY }), 0);
        event.preventDefault();
        if (id !== null) openMenu(id);
        else {
          const client = { x: event.clientX, y: event.clientY };
          setPopup({ kind: 'menu', node: null, at: local(client), world: world(client) });
        }
      }}
      onKeyDown={onKeyDown}
      onFocus={(event) => {
        // The keyboard selects what it lands on; a pointer has selected already.
        const id = (event.target as Element).getAttribute('data-fe-node');
        if (id !== null && !pointerDown.current && !selected.has(id)) {
          selectNodes([id]);
          const rect = rectOf(id);
          reveal(rect);
        }
      }}
    >
      <span id={hintId} className="ok-visually-hidden">
        {feLabel('canvasHint')}
      </span>
      <div
        className="ok-fe-world"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
          // The buttons on edges stay their size when the flow is zoomed out.
          ...({ '--ok-fe-unzoom': Math.min(1.6, Math.max(1, 1 / view.zoom)) } as CSSProperties),
        }}
      >
        <svg className="ok-fe-edges" width="1" height="1" aria-hidden="true" focusable="false">
          <EdgeMarkers prefix={marker} />
          {lines.map(({ edge, from, to }) => (
            <EdgeLine
              key={edge.id}
              id={edge.id}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              marker={marker}
              hot={hot === edge.id || dropLine === edge.id}
              tone={
                wire?.edge === edge.id
                  ? 'skipped'
                  : selection.edge === edge.id || dropLine === edge.id
                    ? 'selected'
                    : stepStates === undefined
                      ? 'default'
                      : runTone(
                          stateOf(stepStates, edge.from.node_id),
                          stateOf(stepStates, edge.to.node_id),
                        )
              }
            />
          ))}
          {spec.nodes.map((node) =>
            node.on_error !== undefined && byId.has(node.on_error) ? (
              <path
                key={`err-${node.id}`}
                className="ok-fe-edge__error"
                d={edgePath(
                  {
                    x: at(node.id).x + NODE_WIDTH / 2,
                    y: at(node.id).y + (byId.get(node.id)?.height ?? NODE_HEAD),
                  },
                  inputPoint(at(node.on_error)),
                )}
              />
            ) : null,
          )}
          {wireEnd === null ? null : (
            <path
              className="ok-fe-wire"
              data-refused={live.wire?.refusal != null || undefined}
              d={edgePath(wireEnd.from, wireEnd.to)}
            />
          )}
        </svg>
        {lines.map(({ edge, from, to }) => {
          const condition = edge.condition;
          const active = selection.edge === edge.id || hot === edge.id;
          const mid = edgePoint(from, to, 0.5);
          return (
            <div
              key={edge.id}
              className="ok-fe-mid"
              data-fe-edge-tools={edge.id}
              data-selected={selection.edge === edge.id || undefined}
              data-active={active || undefined}
              style={{ transform: `translate(${mid.x}px, ${mid.y}px)` }}
            >
              <div className="ok-fe-mid__inner" data-fe-own="">
                <button
                  type="button"
                  className="ok-fe-mid__label"
                  data-fe-select-edge={edge.id}
                  data-empty={condition === undefined || undefined}
                  data-missing={condition === '' || undefined}
                  aria-pressed={selection.edge === edge.id}
                  aria-label={`${feLabel('connection')}: ${titleOf(edge.from.node_id)} → ${titleOf(edge.to.node_id)}${condition === undefined ? '' : `, ${condition}`}`}
                  title={condition}
                  onClick={() => select({ nodes: [], edge: edge.id })}
                >
                  {condition === undefined ? null : condition === '' ? (
                    <Icon name="alert" size={12} />
                  ) : (
                    condition.replace(/\{\{\s*|\s*\}\}/g, '').replace(/^.*\.(?=\w+\b)/, '')
                  )}
                </button>
                {editable && active ? (
                  <span className="ok-fe-mid__tools">
                    <button
                      type="button"
                      className="ok-fe-mid__tool"
                      aria-label={feLabel('insert')}
                      title={feLabel('insert')}
                      onClick={() =>
                        setPopup({
                          kind: 'add',
                          edge: edge.id,
                          at: toScreen(viewRef.current, mid),
                          world: mid,
                        })
                      }
                    >
                      <Icon name="plus" size={14} />
                    </button>
                    <button
                      type="button"
                      className="ok-fe-mid__tool ok-fe-mid__tool--danger"
                      aria-label={feLabel('deleteConnection')}
                      title={feLabel('deleteConnection')}
                      onClick={() => removeEdge(edge.id)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
        {nodes.map((entry) => {
          const id = entry.node.id;
          const p = at(id);
          const mark = marks.get(id);
          return (
            <NodeCard
              key={id}
              id={id}
              x={p.x}
              y={p.y}
              width={NODE_WIDTH}
              height={entry.height}
              rowHeight={row}
              title={entry.title}
              summary={entry.summary}
              category={entry.category}
              icon={entry.icon}
              ports={entry.ports}
              used={entry.used}
              hasInput={entry.node.type !== 'trigger'}
              selected={selected.has(id)}
              editable={editable}
              dragging={drag?.ids.has(id) === true}
              target={targetOf(id)}
              wiring={wire?.from === id ? wire.port : null}
              problems={mark?.count ?? 0}
              severity={mark?.severity ?? null}
              state={stateOf(stepStates, id)}
              decision={stepDecisions?.[id] ?? null}
              onPortKey={onPortKey}
              onAddAfter={onAddAfter}
              onMenu={onMenu}
            />
          );
        })}
        {editable
          ? lines
              .filter(({ edge }) => selection.edge === edge.id)
              .map(({ edge, to }) => (
                <span
                  key={`end-${edge.id}`}
                  className="ok-fe-reconnect"
                  data-fe-reconnect={edge.id}
                  style={{ transform: `translate(${to.x - 12}px, ${to.y}px)` }}
                  aria-hidden="true"
                />
              ))
          : null}
        {drop === null || drop.edge !== null ? null : (
          <div
            className="ok-fe-ghost"
            style={{
              transform: `translate(${drop.world.x}px, ${drop.world.y}px)`,
              width: NODE_WIDTH,
              height: NODE_HEAD,
            }}
          />
        )}
        {live.marquee === undefined ? null : (
          <div
            className="ok-fe-marquee"
            style={{
              transform: `translate(${live.marquee.x}px, ${live.marquee.y}px)`,
              width: live.marquee.width,
              height: live.marquee.height,
            }}
          />
        )}
      </div>

      {spec.nodes.length === 0 ? (
        <div className="ok-fe-empty">
          <strong>{feLabel('emptyFlow')}</strong>
          <span>{feLabel('emptyFlowBody')}</span>
        </div>
      ) : null}
      {live.wire?.refusal != null && hovered !== wire?.from ? (
        <div
          className="ok-fe-bubble"
          data-tone="danger"
          style={{ left: live.wire.at.x + 14, top: live.wire.at.y + 14 }}
        >
          {refusalLabel(live.wire.refusal)}
        </div>
      ) : null}
      {notice === null ? null : (
        <div
          key={notice.key}
          className={notice.at === null ? 'ok-fe-notice' : 'ok-fe-bubble'}
          data-tone={notice.tone}
          style={
            notice.at === null
              ? undefined
              : {
                  left: Math.max(8, Math.min(notice.at.x + 14, size.width - 260)),
                  top: Math.max(8, Math.min(notice.at.y + 14, size.height - 56)),
                }
          }
        >
          {notice.text}
        </div>
      )}
      {sticky === null ? null : (
        <div className="ok-fe-banner" data-fe-own="">
          <span>
            {sticky.edge === undefined
              ? feLabel('connecting', {
                  node: titleOf(sticky.from),
                  port: portLabel(
                    byId.get(sticky.from)?.ports.find((port) => port.key === sticky.port) ?? {
                      key: sticky.port,
                      kind: 'outcome',
                    },
                  ),
                })
              : feLabel('movingConnection')}
          </span>
          <Button
            size="sm"
            icon="plus"
            onClick={() => {
              const current = sticky;
              setSticky(null);
              openAdd(current.from, current.port);
            }}
          >
            {feLabel('connectNew')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSticky(null);
              setLive({});
              root.current?.focus({ preventScroll: true });
            }}
          >
            {feLabel('cancelConnect')}
          </Button>
        </div>
      )}
      {popup === null ? null : (
        // Covers the graph while a popup is open: a press beside it only closes it, and no
        // half-hidden port stays a target underneath.
        <div
          className="ok-fe-scrim"
          aria-hidden="true"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            closePopup();
          }}
        />
      )}
      {popup?.kind === 'add' ? (
        <QuickAdd
          types={nodeTypes
            .filter(
              (type) =>
                type.node_type !== 'trigger' || !spec.nodes.some((node) => node.type === 'trigger'),
            )
            .filter((type) => popup.edge === undefined || canInsert(type))}
          at={popup.at}
          size={size}
          onClose={closePopup}
          onPick={(type) => {
            const current = popup;
            setPopup(null);
            if (current.edge !== undefined) insertInto(type, current.edge);
            else addAt(type, current.world, current.wire);
          }}
        />
      ) : null}
      {popup?.kind === 'find' ? (
        <FindNode
          entries={nodes.map((entry) => ({
            id: entry.node.id,
            title: titleOf(entry.node.id),
            kind: entry.type === undefined ? entry.node.type : localized(entry.type.title),
            icon: nodeIcon(entry.node.type, entry.type),
            category: entry.category,
          }))}
          at={popup.at}
          size={size}
          onClose={closePopup}
          onPick={jumpTo}
        />
      ) : null}
      {popup?.kind === 'menu' ? (
        <FloatingMenu
          label={
            popup.node === null
              ? feLabel('canvas')
              : feLabel('actionsFor', { name: titleOf(popup.node) })
          }
          entries={
            popup.node === null ? canvasEntries(popup.world, popup.at) : menuEntries(popup.node)
          }
          at={popup.at}
          size={size}
          onClose={closePopup}
        />
      ) : null}
      {minimap && size.width >= 560 && size.height >= 320 ? (
        <Minimap
          nodes={mini}
          view={view}
          size={size}
          onCentre={(point) => centreOn(point, false)}
        />
      ) : null}
      <div className="ok-visually-hidden" role="status" aria-live="polite">
        {message}
      </div>
    </div>
  );
}

export const FlowCanvas = forwardRef(FlowCanvasInner) as <S extends FlowGraph>(
  props: FlowCanvasProps<S> & { readonly ref?: Ref<FlowCanvasHandle> | undefined },
) => ReactElement;
