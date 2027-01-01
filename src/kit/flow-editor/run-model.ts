// Runs of a flow as the pages see them (the shapes of `GET /v2/flows/runs…`), and the arithmetic
// on them. No React here.
import type { LocalizedText, StepState } from './types.js';

export interface FlowRunStep {
  readonly node_key: string;
  readonly state: string;
  readonly attempt?: number | undefined;
  readonly started_at?: string | null | undefined;
  readonly finished_at?: string | null | undefined;
  readonly reason_code?: string | null | undefined;
  readonly error_detail?: string | null | undefined;
  readonly inputs?: unknown;
  readonly outputs?: unknown;
  readonly next_attempt_at?: string | null | undefined;
  readonly receipt_id?: string | null | undefined;
}

/** What a person answered in an approval, or that nobody did in time. */
export type Decision = 'approved' | 'rejected' | 'expired';

export interface FlowRunSummary {
  readonly run_id: string;
  readonly flow_id?: string | undefined;
  readonly flow_version?: number | undefined;
  readonly state: string;
  readonly trigger?: string | undefined;
  readonly started_at: string;
  readonly finished_at?: string | null | undefined;
  readonly replay_of?: string | null | undefined;
  /** The approvals of the run in one word, the refusing answers first. */
  readonly decision?: string | null | undefined;
}

export interface FlowRunRecord extends FlowRunSummary {
  readonly node_runs: readonly FlowRunStep[];
  readonly approvals?: readonly { readonly node_key: string; readonly state: string }[] | undefined;
}

const DECIDED: readonly Decision[] = ['rejected', 'expired', 'approved'];

/** The decision of a whole run (`decision`, or read from its approvals), or of one approval step. */
export function decisionOf(
  run: Pick<FlowRunRecord, 'decision' | 'approvals'>,
  nodeKey?: string,
): Decision | null {
  const states =
    nodeKey === undefined
      ? [run.decision, ...(run.approvals ?? []).map((entry) => entry.state)]
      : (run.approvals ?? []).filter((entry) => entry.node_key === nodeKey).map((entry) => entry.state);
  return DECIDED.find((state) => states.includes(state)) ?? null;
}

/**
 * The outcome to draw. A run that took the "rejected" branch ended without a fault, but what it was
 * asked to do did not happen: drawn as "succeeded" it reads as done.
 */
export function shownOutcome(state: string, reason?: string | null, decision?: Decision | null): Outcome {
  const outcome = outcomeOf(state, reason);
  return outcome === 'ok' && (decision === 'rejected' || decision === 'expired') ? 'off' : outcome;
}

/** What a run or a step is, in the five ways a person cares about. */
export type Outcome = 'ok' | 'failed' | 'busy' | 'waiting' | 'off';

export function outcomeOf(state: string, reason?: string | null): Outcome {
  if (reason === 'unknown_external_result') return 'waiting';
  if (state === 'succeeded') return 'ok';
  if (state === 'failed' || state === 'timed_out') return 'failed';
  if (state === 'running' || state === 'compensating' || state === 'pending') return 'busy';
  if (state === 'skipped' || state === 'cancelled') return 'off';
  return 'waiting';
}

/** Milliseconds from start to end (or to `now`), or null without a start. */
export function durationOf(
  record: { readonly started_at?: string | null | undefined; readonly finished_at?: string | null | undefined },
  now = Date.now(),
): number | null {
  if (!record.started_at) return null;
  const end = record.finished_at ? Date.parse(record.finished_at) : now;
  const ms = end - Date.parse(record.started_at);
  return Number.isFinite(ms) ? Math.max(0, ms) : null;
}

export function shortDuration(ms: number | null): string {
  if (ms === null) return '–';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)} h ${Math.round((ms % 3_600_000) / 60_000)} min`;
  return `${Math.floor(ms / 86_400_000)} d ${Math.round((ms % 86_400_000) / 3_600_000)} h`;
}

/** Where each step lies on the time line of its run, as shares of the whole (0 to 1). */
export function timeline(
  run: FlowRunRecord,
  now = Date.now(),
): readonly { readonly step: FlowRunStep; readonly from: number; readonly width: number }[] {
  const steps = run.node_runs.filter((step) => step.started_at);
  const start = Math.min(Date.parse(run.started_at), ...steps.map((s) => Date.parse(s.started_at as string)));
  const end = Math.max(
    start + 1,
    run.finished_at ? Date.parse(run.finished_at) : now,
    ...steps.map((s) => (s.finished_at ? Date.parse(s.finished_at) : now)),
  );
  const span = end - start;
  return [...steps]
    .sort((a, b) => Date.parse(a.started_at as string) - Date.parse(b.started_at as string))
    .map((step) => {
      const from = (Date.parse(step.started_at as string) - start) / span;
      const width = Math.max(0.01, (durationOf(step, now) ?? 0) / span);
      return { step, from: Math.min(from, 0.99), width: Math.min(width, 1 - Math.min(from, 0.99)) };
    });
}

/** The state of each node for the canvas in run mode. */
export function stepStatesOf(steps: readonly FlowRunStep[]): Record<string, StepState> {
  const map: Record<Outcome, StepState> = {
    ok: 'succeeded',
    failed: 'failed',
    busy: 'running',
    waiting: 'waiting_approval',
    off: 'skipped',
  };
  return Object.fromEntries(
    steps
      .filter((step) => !step.node_key.includes(':'))
      .map((step) => [
        step.node_key,
        step.state === 'pending' ? 'pending' : map[outcomeOf(step.state, step.reason_code)],
      ]),
  );
}

/** How often the finished runs of a list went well, 0 to 1; null without a finished run. */
export function successRate(runs: readonly FlowRunSummary[]): number | null {
  const done = runs.filter((run) => ['ok', 'failed'].includes(outcomeOf(run.state)));
  if (done.length === 0) return null;
  return done.filter((run) => outcomeOf(run.state) === 'ok').length / done.length;
}

/** The expression that names a member of a step's output. */
export function referenceTo(node: string, path: readonly (string | number)[]): string {
  return `{{ steps.${[node, ...path].join('.')} }}`;
}

const REASONS: Readonly<Record<string, LocalizedText>> = {
  egress_dependency_unavailable: {
    en: 'The other service answered with an error of its own.',
    de: 'Der andere Dienst hat mit einem eigenen Fehler geantwortet.',
  },
  unknown_action: {
    en: 'This action cannot be run here: nothing carries it out.',
    de: 'Diese Aktion lässt sich hier nicht ausführen: Niemand führt sie aus.',
  },
  loop_items_invalid: { en: 'The loop did not get a list.', de: 'Die Schleife hat keine Liste bekommen.' },
  unknown_external_result: {
    en: 'It is not known whether the other side carried the step out. Someone has to look there and decide.',
    de: 'Es ist unklar, ob die Gegenseite den Schritt ausgeführt hat. Jemand muss dort nachsehen und entscheiden.',
  },
  egress_refused: { en: 'The other service refused the request.', de: 'Der andere Dienst hat die Anfrage abgelehnt.' },
  egress_not_allowed: {
    en: 'The company has not allowed calls to this address.',
    de: 'Die Firma hat Aufrufe an diese Adresse nicht erlaubt.',
  },
  egress_timeout: { en: 'The other service took too long to answer.', de: 'Der andere Dienst hat zu lange nicht geantwortet.' },
  egress_unreachable: { en: 'The other service was not reachable.', de: 'Der andere Dienst war nicht erreichbar.' },
  secret_unknown: {
    en: 'The step logs in with a secret that does not exist.',
    de: 'Der Schritt meldet sich mit einem Geheimnis an, das es nicht gibt.',
  },
  secret_host_not_allowed: {
    en: 'The secret is not allowed to be sent to this address.',
    de: 'Das Geheimnis darf nicht an diese Adresse geschickt werden.',
  },
  code_failed: { en: 'The code of the step failed.', de: 'Der Code des Schritts ist gescheitert.' },
  code_timeout: { en: 'The code of the step ran too long.', de: 'Der Code des Schritts lief zu lange.' },
  code_not_enabled: {
    en: 'Code steps are switched off for this company.',
    de: 'Code-Schritte sind für diese Firma ausgeschaltet.',
  },
  expression_error: {
    en: 'A formula of the step could not be computed with this data.',
    de: 'Eine Formel des Schritts ließ sich mit diesen Daten nicht berechnen.',
  },
  approval_rejected: { en: 'The approval was refused.', de: 'Die Freigabe wurde abgelehnt.' },
  approval_expired: {
    en: 'Nobody decided about the approval in time.',
    de: 'Über die Freigabe wurde nicht rechtzeitig entschieden.',
  },
};

/** The sentence for a reason code, or null for one these words do not know. */
export const reasonText = (code: string | null | undefined): LocalizedText | null =>
  (code && REASONS[code]) || null;
