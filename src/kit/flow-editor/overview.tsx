// All flows of a company at a glance, and the list of what needs a person.
import { useState, type ReactElement } from 'react';
import { Badge, Button, Empty, Icon, Input, Segmented, Switch } from '../components.js';
import { dateTime, percent } from '../format.js';
import { labelFor } from './fields.js';
import { feLabel, localized } from './labels.js';
import { reasonText, successRate, type FlowRunSummary } from './run-model.js';
import { RunStrip } from './runs.js';
import type { LocalizedText } from './types.js';

export interface FlowOverviewItem {
  readonly flow_id: string;
  readonly name: string;
  /** `active`, `paused`, `draft` or `archived`. */
  readonly state: string;
  /** How it starts: `manual`, `event`, `schedule`, `webhook`, `poll`. */
  readonly trigger?: string | undefined;
  readonly updated_at?: string | undefined;
  readonly runs?: readonly FlowRunSummary[] | undefined;
}

export interface FlowAlert {
  readonly alert_id: string;
  readonly flow_id: string;
  readonly run_id: string;
  /** `failed`, `timed_out`, `needs_decision` or `trigger_broken`. */
  readonly kind: string;
  readonly node_key?: string | null | undefined;
  readonly reason_code?: string | null | undefined;
  readonly explanation?: LocalizedText | undefined;
  readonly created_at: string;
}

const TRIGGER_ICON: Readonly<Record<string, string>> = {
  manual: 'play',
  event: 'inbox',
  schedule: 'clock',
  webhook: 'link',
  poll: 'refresh',
};

/** How many alerts are shown before the rest has to be asked for. */
const FIRST = 5;

/** What waits for somebody, the decisions first. */
export function FlowAlerts({
  alerts,
  flowName,
  onOpen,
}: {
  readonly alerts: readonly FlowAlert[];
  readonly flowName?: ((flowId: string) => string) | undefined;
  readonly onOpen: (alert: FlowAlert) => void;
}): ReactElement {
  const [all, setAll] = useState(false);
  const sorted = [...alerts].sort(
    (a, b) =>
      Number(b.kind === 'needs_decision') - Number(a.kind === 'needs_decision') ||
      Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  if (sorted.length === 0) return <Empty icon="check-circle" title={feLabel('nothingNeedsYou')} compact />;
  return (
    <ul className="ok-fe-alerts" aria-label={feLabel('needsYou')}>
      {(all ? sorted : sorted.slice(0, FIRST)).map((alert) => (
        <li key={alert.alert_id} data-kind={alert.kind}>
          <Icon name={alert.kind === 'needs_decision' ? 'clock' : 'alert'} size={16} />
          <div>
            <p className="ok-fe-alerts__what">
              <strong>{flowName?.(alert.flow_id) ?? alert.flow_id}</strong>
              <span>{labelFor(`alert_${alert.kind}`, alert.kind)}</span>
              {alert.node_key ? <code>{alert.node_key}</code> : null}
            </p>
            <p>{localized(alert.explanation ?? reasonText(alert.reason_code) ?? undefined, alert.reason_code ?? '')}</p>
            <p className="ok-fe-alerts__when">{dateTime(alert.created_at)}</p>
          </div>
          <Button size="sm" variant={alert.kind === 'needs_decision' ? 'primary' : 'default'} onClick={() => onOpen(alert)}>
            {feLabel(alert.kind === 'needs_decision' ? 'decide' : 'look')}
          </Button>
        </li>
      ))}
      {sorted.length > FIRST ? (
        <li className="ok-fe-alerts__more">
          <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? feLabel('showFewer') : feLabel('showAll', { count: sorted.length })}
          </Button>
        </li>
      ) : null}
    </ul>
  );
}

const STATES = ['all', 'active', 'paused', 'draft'] as const;

export function FlowOverview({
  flows,
  alerts = [],
  onOpen,
  onOpenRun,
  onToggle,
  onCreate,
}: {
  readonly flows: readonly FlowOverviewItem[];
  readonly alerts?: readonly FlowAlert[] | undefined;
  readonly onOpen: (flowId: string) => void;
  readonly onOpenRun?: ((flowId: string, runId: string) => void) | undefined;
  /** Switch a published flow on or off. */
  readonly onToggle?: ((flowId: string, on: boolean) => void) | undefined;
  readonly onCreate?: (() => void) | undefined;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<string>('all');
  const needle = query.trim().toLowerCase();
  const shown = flows.filter(
    (flow) =>
      (state === 'all' || flow.state === state) &&
      (needle === '' || `${flow.name} ${flow.flow_id}`.toLowerCase().includes(needle)),
  );
  const names = new Map(flows.map((flow) => [flow.flow_id, flow.name]));
  return (
    <div className="ok-fe-overview">
      {alerts.length === 0 ? null : (
        <section aria-label={feLabel('needsYou')}>
          <h3 className="ok-fe-overview__title">
            {feLabel('needsYou')} <Badge tone="warning" size="sm">{alerts.length}</Badge>
          </h3>
          <FlowAlerts
            alerts={alerts}
            flowName={(id) => names.get(id) ?? id}
            onOpen={(alert) => (onOpenRun ? onOpenRun(alert.flow_id, alert.run_id) : onOpen(alert.flow_id))}
          />
        </section>
      )}
      <div className="ok-fe-overview__bar">
        <Input size="sm" type="search" aria-label={feLabel('searchFlows')} placeholder={feLabel('searchFlows')} value={query} onChange={(event) => setQuery(event.target.value)} />
        <Segmented
          size="sm"
          label={feLabel('filterFlows')}
          value={state}
          onChange={setState}
          options={STATES.map((entry) => ({ value: entry, label: labelFor(`flows_${entry}`, entry) }))}
        />
        {onCreate ? (
          <Button size="sm" variant="primary" icon="plus" onClick={onCreate}>
            {feLabel('newFlow')}
          </Button>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <Empty icon="git-branch" title={feLabel('noFlows')} compact />
      ) : (
        <ul className="ok-fe-overview__grid">
          {shown.map((flow) => {
            const rate = successRate(flow.runs ?? []);
            return (
              <li key={flow.flow_id} className="ok-fe-card" data-state={flow.state}>
                <header>
                  <span className="ok-fe-card__icon">
                    <Icon name={flow.trigger === undefined ? 'git-branch' : (TRIGGER_ICON[flow.trigger] ?? 'play')} size={16} />
                  </span>
                  <button type="button" className="ok-fe-card__name" onClick={() => onOpen(flow.flow_id)}>
                    {flow.name}
                  </button>
                  {onToggle && (flow.state === 'active' || flow.state === 'paused') ? (
                    <Switch
                      checked={flow.state === 'active'}
                      describedBy={undefined}
                      label={<span className="ok-fe-sr">{`${feLabel('flowOn')}: ${flow.name}`}</span>}
                      onChange={(on) => onToggle(flow.flow_id, on)}
                    />
                  ) : (
                    <Badge size="sm" tone={flow.state === 'draft' ? 'accent' : 'outline'}>
                      {labelFor(`flows_${flow.state}`, flow.state)}
                    </Badge>
                  )}
                </header>
                <p className="ok-fe-card__meta">
                  {[
                    flow.trigger === undefined ? '' : labelFor(`kind_${flow.trigger}`, flow.trigger),
                    flow.updated_at ? dateTime(flow.updated_at) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {flow.runs && flow.runs.length > 0 ? (
                  <>
                    <RunStrip runs={flow.runs} count={20} onOpen={onOpenRun ? (runId) => onOpenRun(flow.flow_id, runId) : undefined} />
                    <p className="ok-fe-card__meta">
                      {feLabel('successRate')}: {rate === null ? '–' : percent(rate, 0)}
                    </p>
                  </>
                ) : (
                  <p className="ok-fe-card__meta">{feLabel('noRuns')}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
