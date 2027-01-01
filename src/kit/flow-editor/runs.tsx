// The runs of a flow: a strip of the latest outcomes, filters and one row per run.
import { useState, type ReactElement } from 'react';
import { Badge, Empty, Icon, Segmented } from '../components.js';
import { dateTime, percent } from '../format.js';
import { labelFor } from './fields.js';
import { feLabel } from './labels.js';
import {
  decisionOf,
  durationOf,
  outcomeOf,
  shortDuration,
  shownOutcome,
  successRate,
  type Decision,
  type FlowRunSummary,
  type Outcome,
} from './run-model.js';

export const OUTCOME_ICON: Readonly<Record<Outcome, string>> = {
  ok: 'check-circle',
  failed: 'x-circle',
  busy: 'refresh',
  waiting: 'clock',
  off: 'minus',
};
export const OUTCOME_TONE = { ok: 'success', failed: 'danger', busy: 'info', waiting: 'warning', off: 'outline' } as const;

/** The words of a run or step: the decision of an approval, where one was taken and nothing failed. */
const wordOf = (state: string, outcome: Outcome, decision: Decision | null | undefined): string =>
  decision && (outcome === 'ok' || outcome === 'off')
    ? labelFor(`outcome_${decision}`, decision)
    : labelFor(`outcome_${outcome}`, state);

export function OutcomeBadge({
  state,
  reason,
  decision,
}: {
  readonly state: string;
  readonly reason?: string | null | undefined;
  readonly decision?: Decision | null | undefined;
}): ReactElement {
  const outcome = shownOutcome(state, reason, decision);
  const tone = outcome === 'off' && decision ? 'warning' : OUTCOME_TONE[outcome];
  return (
    <Badge tone={tone} size="sm">
      <Icon name={OUTCOME_ICON[outcome]} size={12} /> {wordOf(state, outcome, decision)}
    </Badge>
  );
}

/** The latest runs as bars, the oldest first: colour is the outcome, height the time it took. */
export function RunStrip({
  runs,
  onOpen,
  count = 30,
}: {
  readonly runs: readonly FlowRunSummary[];
  readonly onOpen?: ((runId: string) => void) | undefined;
  readonly count?: number | undefined;
}): ReactElement {
  const latest = [...runs].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)).slice(0, count).reverse();
  // Only finished runs set the scale: one that still waits would flatten all others.
  const longest = Math.max(1, ...latest.map((run) => (run.finished_at ? (durationOf(run) ?? 0) : 0)));
  return (
    <div className="ok-fe-strip" role="group" aria-label={feLabel('latestRuns')}>
      {latest.map((run) => {
        const outcome = shownOutcome(run.state, null, decisionOf(run));
        const name = `${dateTime(run.started_at)}, ${wordOf(run.state, outcome, decisionOf(run))}, ${shortDuration(durationOf(run))}`;
        return (
          <button
            key={run.run_id}
            type="button"
            className="ok-fe-strip__bar"
            data-outcome={outcome}
            aria-label={name}
            title={name}
            disabled={onOpen === undefined}
            onClick={() => onOpen?.(run.run_id)}
          >
            <span style={{ height: `${25 + 75 * Math.min(1, Math.sqrt((durationOf(run) ?? 0) / longest))}%` }} />
          </button>
        );
      })}
    </div>
  );
}

const FILTERS = ['all', 'failed', 'waiting', 'busy', 'ok'] as const;

export function FlowRunList({
  runs,
  selected,
  onOpen,
}: {
  readonly runs: readonly FlowRunSummary[];
  readonly selected?: string | null | undefined;
  readonly onOpen: (runId: string) => void;
}): ReactElement {
  const [filter, setFilter] = useState<string>('all');
  const shown = runs.filter((run) => filter === 'all' || outcomeOf(run.state) === filter);
  const rate = successRate(runs);
  return (
    <div className="ok-fe-runs">
      <div className="ok-fe-runs__head">
        <dl className="ok-fe-runs__figures">
          <div>
            <dt>{feLabel('runsCount')}</dt>
            <dd>{runs.length}</dd>
          </div>
          <div>
            <dt>{feLabel('successRate')}</dt>
            <dd>{rate === null ? '–' : percent(rate, 0)}</dd>
          </div>
          <div>
            <dt>{feLabel('runsFailed')}</dt>
            <dd data-tone={runs.some((run) => outcomeOf(run.state) === 'failed') ? 'danger' : undefined}>
              {runs.filter((run) => outcomeOf(run.state) === 'failed').length}
            </dd>
          </div>
        </dl>
        <RunStrip runs={runs} onOpen={onOpen} />
      </div>
      <Segmented
        size="sm"
        label={feLabel('filterRuns')}
        value={filter}
        onChange={setFilter}
        options={FILTERS.map((entry) => ({ value: entry, label: labelFor(`filter_${entry}`, entry) }))}
      />
      {shown.length === 0 ? (
        <Empty icon="clock" title={feLabel('noRuns')} compact />
      ) : (
        <ul className="ok-fe-runs__list">
          {shown.map((run) => (
            <li key={run.run_id}>
              <button type="button" className="ok-fe-runs__row" aria-current={selected === run.run_id || undefined} onClick={() => onOpen(run.run_id)}>
                <OutcomeBadge state={run.state} decision={decisionOf(run)} />
                <span className="ok-fe-runs__when">{dateTime(run.started_at)}</span>
                <span className="ok-fe-runs__id">{run.run_id}</span>
                <span className="ok-fe-runs__trigger">{run.trigger ? labelFor(`kind_${run.trigger}`, run.trigger) : ''}</span>
                <span className="ok-fe-runs__took">{shortDuration(durationOf(run))}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
