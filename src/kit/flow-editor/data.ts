/**
 * The data a step can read, and the grammars the Flows service compiles.
 *
 * Everything here mirrors `services/flows/src/engine/compile-flowspec.mjs` and `expressions.mjs`:
 * a value is one `{{ steps.<node>.<port> }}` or `{{ trigger.payload.<path> }}` reference (never a
 * reference inside a text), a condition is one comparison, a trigger filter is comparisons joined
 * by `&&`, and a schedule is the RRULE subset the scheduler can run exactly.
 */
import type { FlowGraph, FlowNode, LocalizedText, NodeManifest } from './types.js';

export interface TriggerManifest {
  readonly trigger_type: string;
  readonly kind?: string | undefined;
  readonly event_type?: string | undefined;
  readonly title?: LocalizedText | undefined;
  readonly payload_schema?: Readonly<Record<string, unknown>> | undefined;
}

export interface PredicateManifest {
  readonly predicate_id: string;
  readonly title?: LocalizedText | undefined;
  readonly input_schema?: Readonly<Record<string, unknown>> | undefined;
  readonly expression?: string | undefined;
}

// ------------------------------------------------------------------ references

const EXPRESSION = /^\{\{\s*([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*\}\}$/;
/** Text the spec validator refuses because it looks like code. */
const CODE_SHAPED =
  /(\beval\s*\(|\bFunction\s*\(|\bconstructor\b|__proto__|=>|`|\$\{|;|\brequire\s*\(|\bimport\s*\(|\bprocess\.|\bglobalThis\b)/;

export const looksLikeCode = (text: string): boolean => CODE_SHAPED.test(text);

/** The path of a value that is exactly one reference, else `null`. */
export function referencePath(text: string): readonly string[] | null {
  const match = EXPRESSION.exec(text);
  return match === null ? null : (match[1] as string).split('.');
}

export function isReference(text: string): boolean {
  const path = referencePath(text);
  if (path === null) return false;
  if (path[0] === 'steps') return path.length >= 2;
  return path[0] === 'trigger' && path[1] === 'payload' && path.length >= 3;
}

export const formatReference = (path: readonly string[]): string => `{{ ${path.join('.')} }}`;

export interface DataRef {
  /** The expression to store. */
  readonly ref: string;
  /** The path without braces, for display. */
  readonly path: string;
  /** The node that produces it; `null` for the trigger's payload. */
  readonly node: string | null;
  /** JSON Schema type where the manifest says one. */
  readonly type?: string | undefined;
}

/** What the engine's own step types produce (`engine/nodes.mjs`), where no manifest says. */
const BUILT_IN_OUTPUTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  condition: { result: 'boolean', branch: 'string' },
  branch: { branch: 'string' },
  join: { branches: 'object' },
  notify: { notification_id: 'string' },
  transform: { result: 'object' },
  loop: { count: 'integer', results: 'array' },
  mission: {
    result: 'object',
    mission_id: 'string',
    receipt_id: 'string',
    outcome: 'string',
    reason_code: 'string',
  },
  subflow: { result: 'object', run_id: 'string', receipt_id: 'string', state: 'string' },
  error_handler: { failure: 'object' },
};

type Schema = Readonly<Record<string, unknown>>;

/** The members a schema names, nested ones included, as `[path, type]`. */
export function schemaPaths(
  schema: unknown,
  depth = 3,
  prefix: readonly string[] = [],
): readonly (readonly [readonly string[], string | undefined])[] {
  if (depth === 0 || schema === null || typeof schema !== 'object') return [];
  const properties = (schema as Schema)['properties'];
  if (properties === null || typeof properties !== 'object') return [];
  return Object.entries(properties as Record<string, Schema>).flatMap(([name, member]) => {
    // A name the reference syntax cannot spell is left out rather than offered broken.
    if (!/^[A-Za-z_]\w*$/.test(name)) return [];
    const path = [...prefix, name];
    const type = typeof member?.['type'] === 'string' ? (member['type'] as string) : undefined;
    return [[path, type] as const, ...schemaPaths(member, depth - 1, path)];
  });
}

function outputsOf(
  node: FlowNode,
  manifest: NodeManifest | undefined,
): readonly (readonly [readonly string[], string | undefined])[] {
  const declared = schemaPaths(manifest?.output_schema);
  if (declared.length > 0) return declared;
  if (node.type === 'wait')
    return node.config['event_type'] === undefined ? [[['waited_seconds'], 'integer']] : [];
  return Object.entries(BUILT_IN_OUTPUTS[node.type] ?? {}).map(
    ([name, type]) => [[name], type] as const,
  );
}

/** Every node a run has passed before it reaches this one (through edges and error paths). */
export function upstreamOf(spec: FlowGraph, id: string): ReadonlySet<string> {
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length > 0) {
    const at = queue.pop() as string;
    const before = [
      ...spec.edges.filter((edge) => edge.to.node_id === at).map((edge) => edge.from.node_id),
      ...spec.nodes.filter((node) => node.on_error === at).map((node) => node.id),
    ];
    for (const from of before)
      if (!seen.has(from) && from !== id) {
        seen.add(from);
        queue.push(from);
      }
  }
  return seen;
}

/** The payload schema of the event the flow starts on, when the host's registry has it. */
export function payloadSchema(
  spec: FlowGraph,
  triggers: readonly TriggerManifest[] = [],
): Readonly<Record<string, unknown>> | undefined {
  const kind = spec.trigger.kind;
  const found = triggers.find((entry) =>
    kind === 'event'
      ? (entry.event_type ?? entry.trigger_type) === spec.trigger.event_type
      : entry.kind === kind,
  );
  return found?.payload_schema;
}

/**
 * The values that can be read at a node: the trigger's payload and what ran before it. That holds
 * for its settings and for the conditions on its paths, which it tests before it has a result.
 */
export function referencesAt(
  spec: FlowGraph,
  types: ReadonlyMap<string, NodeManifest>,
  id: string,
  triggers: readonly TriggerManifest[] = [],
): readonly DataRef[] {
  const before = upstreamOf(spec, id);
  const out: DataRef[] = schemaPaths(payloadSchema(spec, triggers)).map(([path, type]) => {
    const full = ['trigger', 'payload', ...path];
    return { ref: formatReference(full), path: full.join('.'), node: null, type };
  });
  for (const node of spec.nodes) {
    if (node.type === 'trigger' || node.type === 'end') continue;
    if (!before.has(node.id)) continue;
    if (!/^[A-Za-z_]\w*$/.test(node.id)) continue;
    const manifest = types.get(node.type);
    // The whole output is always readable; the members only where they are known.
    out.push({
      ref: formatReference(['steps', node.id]),
      path: `steps.${node.id}`,
      node: node.id,
    });
    for (const [path, type] of outputsOf(node, manifest)) {
      const full = ['steps', node.id, ...path];
      out.push({ ref: formatReference(full), path: full.join('.'), node: node.id, type });
    }
  }
  return out;
}

export type ReferenceProblem = 'shape' | 'unknownStep' | 'notUpstream';

/** Why a reference cannot be read at a node; `null` when it can. */
export function referenceProblem(
  spec: FlowGraph,
  text: string,
  id: string,
): ReferenceProblem | null {
  if (!isReference(text)) return 'shape';
  const path = referencePath(text) as readonly string[];
  if (path[0] !== 'steps') return null;
  const step = path[1] as string;
  if (!spec.nodes.some((node) => node.id === step)) return 'unknownStep';
  return upstreamOf(spec, id).has(step) ? null : 'notUpstream';
}

/** Every reference written inside a text. */
export const referencesIn = (text: string): readonly string[] =>
  text.match(/\{\{[^{}]*\}\}/g) ?? [];

// ------------------------------------------------------------------ conditions

export const OPERATORS = [
  'truthy',
  'not_empty',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  'contains',
] as const;
export type ConditionOperator = (typeof OPERATORS)[number];

export interface Condition {
  readonly left: string;
  readonly op: ConditionOperator;
  /** As written: a number, `true`, `false`, `null`, a quoted text or a reference. */
  readonly right: string;
}

export type ConditionProblem =
  | 'empty'
  | 'unsafe'
  | 'noReference'
  | 'badOperator'
  | 'noOperand'
  | 'badOperand';

export type ParsedCondition =
  | { readonly condition: Condition; readonly problem?: undefined }
  | { readonly condition?: undefined; readonly problem: ConditionProblem };

const LITERAL = /^(true|false|null|-?\d+(\.\d+)?|'[^'\\{]*'|"[^"\\{]*")$/;

export function parseCondition(text: string): ParsedCondition {
  const source = text.trim();
  if (source === '') return { problem: 'empty' };
  if (looksLikeCode(source)) return { problem: 'unsafe' };
  const head = /^(\{\{[^{}]*\}\})\s*([\s\S]*)$/.exec(source);
  if (head === null || !isReference(head[1] as string)) return { problem: 'noReference' };
  const left = head[1] as string;
  const rest = head[2] as string;
  if (rest === '') return { condition: { left, op: 'truthy', right: '' } };
  if (rest === 'not_empty') return { condition: { left, op: 'not_empty', right: '' } };
  const found = /^(==|!=|<=|>=|<|>|contains)\s*([\s\S]*)$/.exec(rest);
  if (found === null) return { problem: 'badOperator' };
  const op = found[1] as ConditionOperator;
  const right = found[2] as string;
  if (right === '') return { problem: 'noOperand' };
  if (!LITERAL.test(right) && !isReference(right)) return { problem: 'badOperand' };
  return { condition: { left, op, right } };
}

export const needsOperand = (op: ConditionOperator): boolean =>
  op !== 'truthy' && op !== 'not_empty';

export function formatCondition(condition: Condition): string {
  if (condition.op === 'truthy') return condition.left;
  if (condition.op === 'not_empty') return `${condition.left} not_empty`;
  return `${condition.left} ${condition.op} ${condition.right}`.trimEnd();
}

/**
 * What a person typed into "compare with", as an operand: a reference stays, numbers and
 * `true`/`false`/`null` stay unless the left side is text, everything else is quoted. `null` when
 * it cannot be written at all (the grammar has no escapes).
 */
export function toOperand(text: string, leftType?: string): string | null {
  if (text === '' || isReference(text) || /^'[^'\\{]*'$|^"[^"\\{]*"$/.test(text)) return text;
  if (leftType !== 'string' && /^(true|false|null|-?\d+(\.\d+)?)$/.test(text)) return text;
  if (/[\\{]/.test(text) || (text.includes("'") && text.includes('"'))) return null;
  return text.includes("'") ? `"${text}"` : `'${text}'`;
}

/** An operand as it is typed: quotes go, unless without them it would read as a number or a word. */
export function fromOperand(operand: string): string {
  if (!/^'[^']*'$|^"[^"]*"$/.test(operand)) return operand;
  const inner = operand.slice(1, -1);
  return /^(true|false|null|-?\d+(\.\d+)?)$/.test(inner) ? operand : inner;
}

/** `predicate:<id> name=value`: a rule a product registered; the service expands it. */
export const PREDICATE = /^predicate:([a-z][a-z0-9]*(?:\.[a-z0-9_-]+)+)\s*(.*)$/;

// ------------------------------------------------------------------ trigger filter

const FILTER_TERM =
  /^\s*([A-Za-z_][A-Za-z0-9_.-]*)\s*(==|!=|>=|<=|>|<)\s*('[^']*'|"[^"]*"|-?[0-9]+(?:\.[0-9]+)?|true|false|null)\s*$/;

/** The term of an event filter that does not parse, or `null` when the filter is sound. */
export function badFilterTerm(filter: string): string | null {
  const text = filter.replace(/^\s*\{\{|\}\}\s*$/g, '');
  return (
    text
      .split('&&')
      .find((term) => !FILTER_TERM.test(term))
      ?.trim() ?? null
  );
}

// ------------------------------------------------------------------ schedule

export type Frequency = 'MINUTELY' | 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export const MINUTE_STEPS = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30] as const;

export interface Recurrence {
  readonly frequency: Frequency;
  readonly interval: number;
  readonly hour: number;
  readonly minute: number;
  readonly days: readonly string[];
  readonly monthDay: number;
}

/** A rule the scheduler can run exactly, read into its parts; `null` otherwise. */
export function parseRecurrence(rrule: string): Recurrence | null {
  const parts = new Map<string, string>();
  for (const raw of rrule
    .trim()
    .replace(/^RRULE:/i, '')
    .split(';')) {
    const match = /^\s*([A-Za-z]+)\s*=\s*([^=]+?)\s*$/.exec(raw);
    if (match === null) return null;
    const name = (match[1] as string).toUpperCase();
    if (parts.has(name)) return null;
    parts.set(name, (match[2] as string).toUpperCase());
  }
  const frequency = parts.get('FREQ') as Frequency | undefined;
  const allowed: Record<Frequency, readonly string[]> = {
    MINUTELY: ['INTERVAL'],
    HOURLY: ['BYMINUTE'],
    DAILY: ['BYHOUR', 'BYMINUTE'],
    WEEKLY: ['BYHOUR', 'BYMINUTE', 'BYDAY'],
    MONTHLY: ['BYHOUR', 'BYMINUTE', 'BYMONTHDAY'],
  };
  if (frequency === undefined || allowed[frequency] === undefined) return null;
  if ([...parts.keys()].some((name) => name !== 'FREQ' && !allowed[frequency].includes(name)))
    return null;
  const number = (name: string, fallback: number, min: number, max: number): number | null => {
    const value = parts.get(name);
    if (value === undefined) return fallback;
    return /^\d{1,2}$/.test(value) && Number(value) >= min && Number(value) <= max
      ? Number(value)
      : null;
  };
  const interval = number('INTERVAL', 1, 1, 30);
  const hour = number('BYHOUR', 0, 0, 23);
  const minute = number('BYMINUTE', 0, 0, 59);
  const monthDay = number('BYMONTHDAY', 1, 1, 28);
  if (interval === null || hour === null || minute === null || monthDay === null) return null;
  if (frequency === 'MINUTELY' && 60 % interval !== 0) return null;
  if (frequency === 'MONTHLY' && !parts.has('BYMONTHDAY')) return null;
  const days = (parts.get('BYDAY') ?? '').split(',').filter((day) => day !== '');
  if (
    frequency === 'WEEKLY' &&
    (days.length === 0 || days.some((day) => !(WEEKDAYS as readonly string[]).includes(day)))
  )
    return null;
  return { frequency, interval, hour, minute, days, monthDay };
}

export function formatRecurrence(value: Recurrence): string {
  const time = `BYHOUR=${value.hour};BYMINUTE=${value.minute}`;
  switch (value.frequency) {
    case 'MINUTELY':
      return `FREQ=MINUTELY;INTERVAL=${value.interval}`;
    case 'HOURLY':
      return `FREQ=HOURLY;BYMINUTE=${value.minute}`;
    case 'DAILY':
      return `FREQ=DAILY;${time}`;
    case 'WEEKLY':
      return `FREQ=WEEKLY;BYDAY=${value.days.join(',')};${time}`;
    case 'MONTHLY':
      return `FREQ=MONTHLY;BYMONTHDAY=${value.monthDay};${time}`;
  }
}

export function isTimeZone(name: string): boolean {
  if (name === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** The retry classes the compiler accepts. */
export const RETRY_CLASSES = [
  'timeout',
  'dependency_unavailable',
  'dependency_degraded',
  'rate_limited',
  'conflict',
] as const;

/**
 * Whether the settings of a node go to a Platform Action. Its inputs are then `input_mapping`
 * members (a reference or a plain text); a `config` member would never reach the Action.
 */
export const callsAction = (node: FlowNode, manifest: NodeManifest | undefined): boolean =>
  node.type === 'action' || manifest?.action_id !== undefined;
