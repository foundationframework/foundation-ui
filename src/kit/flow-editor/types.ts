// @ottili/foundation-ui/kit/flow-editor — the shapes of a flow as the editor sees it.
//
// The nodes and edges are those of FlowSpec v1 (`services/flows/schemas/flow-spec-v1.json`,
// `@ottili/flows-sdk/flowspec`). The editor is generic over the whole spec: a product passes its
// FlowSpec, gets the same type back, and every member the editor does not know stays as it was.

export interface FlowPosition {
  x: number;
  y: number;
}

export interface FlowNode {
  id: string;
  type: string;
  contract_version: string;
  config: Record<string, unknown>;
  input_mapping?: Record<string, string> | undefined;
  retry?: { max_attempts: number; backoff: 'exponential_jitter'; retry_on: string[] } | undefined;
  timeout_seconds?: number | undefined;
  compensation?:
    | { action_id: string; input_mapping?: Record<string, string> | undefined }
    | { unsupported: true }
    | undefined;
  on_error?: string | undefined;
  /** Editor layout only; never part of the execution semantics. */
  position?: FlowPosition | undefined;
}

export interface FlowEdge {
  id: string;
  from: { node_id: string; port?: string | undefined };
  to: { node_id: string; port?: string | undefined };
  condition?: string | undefined;
}

/** The part of a FlowSpec the editor reads and writes. */
export interface FlowGraph {
  readonly nodes: readonly FlowNode[];
  readonly edges: readonly FlowEdge[];
  readonly trigger: FlowTrigger;
}

/** How the callers of a webhook prove themselves and what they are answered. */
export interface FlowWebhook {
  readonly verify: string;
  readonly signed_with?: string | undefined;
  readonly header?: string | undefined;
  readonly respond?: string | undefined;
  readonly response_node?: string | undefined;
}

/** A polling start: what is asked for how often, and how the entries are told apart. */
export interface FlowPoll {
  readonly url: string;
  readonly items?: string | undefined;
  readonly id?: string | undefined;
  readonly every_seconds?: number | undefined;
  readonly login?: { readonly type: string; readonly using: string } | undefined;
  readonly [member: string]: unknown;
}

/** What one tried step answered. */
export interface StepTestResult {
  readonly ran: boolean;
  readonly state?: string | undefined;
  readonly outputs?: unknown;
  readonly reason_code?: string | undefined;
  readonly error_detail?: string | undefined;
  readonly explanation?: LocalizedText | undefined;
  /** What a step that changes something outside would have sent. */
  readonly would_send?: unknown;
  readonly would_call?: unknown;
}

/** Runs one step of the draft with sample values (`POST /v2/flows/specs/test-step`). */
export type StepTester = (request: {
  readonly node_id: string;
  readonly payload: unknown;
  /** The outputs of the steps tried before this one. */
  readonly steps: Readonly<Record<string, unknown>>;
}) => Promise<StepTestResult>;

/** What starts a flow. The service compiles `manual`, `event`, `schedule`, `webhook` and `poll`. */
export interface FlowTrigger {
  readonly node_id: string;
  readonly kind?: string | undefined;
  readonly event_type?: string | undefined;
  readonly schedule?:
    | {
        readonly rrule: string;
        readonly timezone: string;
        readonly misfire_policy: string;
      }
    | undefined;
  readonly filter?: string | undefined;
  readonly dedupe_key?: string | undefined;
  readonly webhook?: FlowWebhook | undefined;
  readonly poll?: FlowPoll | undefined;
}

export interface LocalizedText {
  readonly en: string;
  readonly de: string;
}

/** A node type as the registry declares it (`node-manifest-v1.json`); the editor reads these members. */
export interface NodeManifest {
  readonly node_type: string;
  readonly contract_version: string;
  readonly title: LocalizedText;
  readonly description?:
    | { readonly en?: string | undefined; readonly de?: string | undefined }
    | undefined;
  /** trigger, action, control, human, data, ai, integration */
  readonly category: string;
  readonly icon?: string | undefined;
  readonly input_schema?: Readonly<Record<string, unknown>> | undefined;
  /** What a step of this type produces; the data picker reads its `properties`. */
  readonly output_schema?: Readonly<Record<string, unknown>> | undefined;
  readonly side_effect_class?: string | undefined;
  readonly owner_module?: string | undefined;
  readonly action_id?: string | undefined;
  readonly compensation_action?: string | undefined;
  readonly lifecycle?: string | undefined;
  readonly ports?: { readonly outcomes?: readonly string[] | undefined } | undefined;
}

/** A way out of a node, as the canvas draws it. */
export interface OutPort {
  /** Unique within the node. */
  readonly key: string;
  /** What an edge from here writes into `from.port`; undefined writes nothing. */
  readonly port: string | undefined;
  /** `if` and `else` are the two ways out of a condition: with and without `edge.condition`. */
  readonly kind: 'next' | 'outcome' | 'if' | 'else';
  /** Whether more than one edge may leave here. */
  readonly multiple: boolean;
}

export type ConnectRefusal =
  | 'missing'
  | 'self'
  | 'trigger'
  | 'end'
  | 'duplicate'
  | 'occupied'
  | 'cycle';

export type ConnectCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: ConnectRefusal };

export type ProblemSeverity = 'error' | 'warning';

/** Something wrong with a flow: found here, or sent by the server (`/validate`). */
export interface FlowFinding {
  readonly code: string;
  readonly severity?: ProblemSeverity | undefined;
  readonly message?: string | undefined;
  readonly node_id?: string | null | undefined;
  /** The contracts-core spelling of `node_id`. */
  readonly node_key?: string | null | undefined;
  readonly edge_id?: string | null | undefined;
  /** A config member the finding is about. */
  readonly field?: string | undefined;
}

export interface FlowProblem {
  readonly code: string;
  readonly severity: ProblemSeverity;
  readonly source: 'local' | 'server';
  readonly message?: string | undefined;
  readonly node_id?: string | undefined;
  readonly edge_id?: string | undefined;
  readonly field?: string | undefined;
}

export type StepState =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'waiting_approval'
  | 'skipped';

export type StepStates = ReadonlyMap<string, StepState> | Readonly<Record<string, StepState>>;

export interface FlowSelection {
  readonly nodes: readonly string[];
  readonly edge: string | null;
}

/** How a change should enter the undo history: changes with the same key in quick succession are one. */
export interface ChangeMeta {
  readonly coalesce?: string | undefined;
}

export type FlowMode = 'edit' | 'view' | 'run';
