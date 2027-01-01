// One run: the graph with what happened on each node, the time line, and for the chosen step its
// data, its error in words and what can be done about it.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Button, Icon } from '../components.js';
import { dateTime } from '../format.js';
import { FlowCanvas, type FlowCanvasHandle } from './canvas.js';
import { DataTree } from './data-tree.js';
import { labelFor } from './fields.js';
import { feLabel, localized } from './labels.js';

import {
  decisionOf,
  durationOf,
  outcomeOf,
  reasonText,
  shortDuration,
  shownOutcome,
  stepStatesOf,
  timeline,
  type Decision,
  type FlowRunRecord,
} from './run-model.js';
import { OUTCOME_ICON, OutcomeBadge } from './runs.js';
import type { FlowGraph, FlowSelection, NodeManifest, StepState, StepStates } from './types.js';

/**
 * The nodes as the graph draws them. An approval that waits is waiting, not running; one that was
 * refused or ran out of time says so and is drawn in the warning tone, not as a success.
 */
function drawnSteps(run: FlowRunRecord): {
  readonly states: StepStates;
  readonly decisions: Record<string, Decision>;
} {
  const states: Record<string, StepState> = { ...stepStatesOf(run.node_runs) };
  const decisions: Record<string, Decision> = {};
  for (const approval of run.approvals ?? []) {
    if (approval.state === 'pending') states[approval.node_key] = 'waiting_approval';
    const decision = decisionOf(run, approval.node_key);
    if (decision === null || states[approval.node_key] !== 'succeeded') continue;
    decisions[approval.node_key] = decision;
    if (decision !== 'approved') states[approval.node_key] = 'waiting_approval';
  }
  return { states, decisions };
}

export interface FlowRunViewProps {
  readonly spec: FlowGraph;
  readonly nodeTypes: readonly NodeManifest[];
  readonly run: FlowRunRecord;
  /** Run the failed step again, with everything before it kept. */
  readonly onRetry?: ((nodeKey: string) => void) | undefined;
  /** Start a new run from this step. */
  readonly onReplay?: ((nodeKey: string) => void) | undefined;
  /** A person looked at the other side and says what happened there. */
  readonly onReconcile?: ((nodeKey: string, happened: boolean) => void) | undefined;
  readonly onCancel?: (() => void) | undefined;
  readonly height?: number | string | undefined;
}

export function FlowRunView(props: FlowRunViewProps): ReactElement {
  const { spec, nodeTypes, run } = props;
  const failed = run.node_runs.find((step) => ['failed', 'waiting'].includes(outcomeOf(step.state, step.reason_code)));
  const [chosen, setChosen] = useState<string | null>(null);
  const key = chosen ?? failed?.node_key ?? run.node_runs[0]?.node_key ?? null;
  const step = run.node_runs.find((entry) => entry.node_key === key);
  const node = spec.nodes.find((entry) => entry.id === key);
  const canvas = useRef<FlowCanvasHandle>(null);
  // The graph shows the step that is being looked at; the canvas has its size a frame later.
  useEffect(() => {
    // Without a failed step and before anything was chosen, the whole graph stays as it opened.
    const target = chosen ?? failed?.node_key;
    if (target === undefined) return undefined;
    const timer = setTimeout(() => canvas.current?.reveal(target), 80);
    return () => clearTimeout(timer);
  }, [chosen, failed?.node_key]);
  const titleOf = (id: string): string => {
    const found = spec.nodes.find((entry) => entry.id === id);
    const type = nodeTypes.find((entry) => entry.node_type === found?.type);
    return localized(type?.title, id);
  };
  const selection: FlowSelection = { nodes: node ? [node.id] : [], edge: null };
  const open = outcomeOf(run.state) === 'busy' || outcomeOf(run.state) === 'waiting';
  const unclear = step?.reason_code === 'unknown_external_result';
  const why = step ? reasonText(step.reason_code) : null;
  const drawn = drawnSteps(run);

  return (
    <div className="ok-fe-run">
      <header className="ok-fe-run__head">
        <OutcomeBadge state={run.state} decision={decisionOf(run)} />
        <span className="ok-fe-run__id">{run.run_id}</span>
        <span>{dateTime(run.started_at)}</span>
        <span>
          <Icon name="clock" size={12} /> {shortDuration(durationOf(run))}
        </span>
        {run.flow_version ? <span>v{run.flow_version}</span> : null}
        {open && props.onCancel ? (
          <Button size="sm" variant="danger-ghost" icon="x-circle" onClick={props.onCancel}>
            {feLabel('cancelRun')}
          </Button>
        ) : null}
      </header>
      <div className="ok-fe-run__body">
        <div className="ok-fe-run__graph" style={{ height: props.height ?? 320 }}>
          <FlowCanvas
            ref={canvas}
            spec={spec}
            nodeTypes={nodeTypes}
            readOnly
            minimap={false}
            stepStates={drawn.states}
            stepDecisions={drawn.decisions}
            selection={selection}
            onSelectionChange={(next) => {
              const [id] = next.nodes;
              if (id !== undefined) setChosen(id);
            }}
          />
        </div>
        <ol className="ok-fe-gantt" aria-label={feLabel('timeline')}>
          {timeline(run).map(({ step: entry, from, width }) => {
            const outcome = shownOutcome(entry.state, entry.reason_code, decisionOf(run, entry.node_key));
            return (
              <li key={entry.node_key}>
                <button type="button" className="ok-fe-gantt__row" aria-current={entry.node_key === key || undefined} onClick={() => setChosen(entry.node_key)}>
                  <span className="ok-fe-gantt__name" data-outcome={outcome}>
                    <Icon name={OUTCOME_ICON[outcome]} size={12} />
                    {titleOf(entry.node_key)}
                  </span>
                  <span className="ok-fe-gantt__track">
                    <span className="ok-fe-gantt__bar" data-outcome={outcome} style={{ left: `${from * 100}%`, width: `${width * 100}%` }} />
                  </span>
                  <span className="ok-fe-gantt__took">{shortDuration(durationOf(entry))}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {step === undefined ? null : (
          <section className="ok-fe-run__step" aria-label={titleOf(step.node_key)}>
            <h3>
              {titleOf(step.node_key)} <span>{step.node_key}</span>
            </h3>
            <p className="ok-fe-run__facts">
              <OutcomeBadge state={step.state} reason={step.reason_code} decision={decisionOf(run, step.node_key)} />
              <span>{shortDuration(durationOf(step))}</span>
              {(step.attempt ?? 1) > 1 ? <span>{feLabel('attemptNumber', { count: step.attempt ?? 1 })}</span> : null}
              {step.next_attempt_at && !step.finished_at ? <span>{feLabel('nextAttempt', { when: dateTime(step.next_attempt_at) })}</span> : null}
            </p>
            {step.reason_code && outcomeOf(step.state, step.reason_code) !== 'ok' ? (
              <div className="ok-fe-try" data-state={unclear ? 'held' : 'failed'}>
                <p className="ok-fe-try__head">{why ? localized(why) : labelFor(`outcome_${outcomeOf(step.state, step.reason_code)}`, step.state)}</p>
                <p className="ok-fe-try__why">
                  <span>{step.error_detail ?? step.reason_code}</span>
                </p>
              </div>
            ) : null}
            <div className="ok-fe-run__actions">
              {unclear && props.onReconcile ? (
                <>
                  <Button size="sm" variant="primary" icon="check" onClick={() => props.onReconcile?.(step.node_key, true)}>
                    {feLabel('itHappened')}
                  </Button>
                  <Button size="sm" onClick={() => props.onReconcile?.(step.node_key, false)}>
                    {feLabel('itDidNot')}
                  </Button>
                </>
              ) : null}
              {!unclear && run.state === 'failed' && outcomeOf(step.state) === 'failed' && props.onRetry ? (
                <Button size="sm" variant="primary" icon="refresh" onClick={() => props.onRetry?.(step.node_key)}>
                  {feLabel('retryStep')}
                </Button>
              ) : null}
              {!open && props.onReplay ? (
                <Button size="sm" icon="play" onClick={() => props.onReplay?.(step.node_key)}>
                  {feLabel('replayFrom')}
                </Button>
              ) : null}
            </div>
            {step.inputs === undefined || step.inputs === null ? null : (
              <>
                <h4>{feLabel('stepInputs')}</h4>
                <DataTree key={`in:${step.node_key}`} label={feLabel('stepInputs')} value={step.inputs} />
              </>
            )}
            <h4>{feLabel('stepOutputs')}</h4>
            {step.outputs === undefined || step.outputs === null ? (
              <p className="ok-fe-inspector__note">{feLabel('noData')}</p>
            ) : (
              <DataTree key={`out:${step.node_key}`} label={feLabel('stepOutputs')} node={step.node_key} value={step.outputs} />
            )}
          </section>
        )}
      </div>
    </div>
  );
}
