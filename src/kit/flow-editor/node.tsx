// One node on the canvas. It gets plain values and is memoised, so dragging one node does not
// render the others. Pointer work is done by the canvas through the `data-fe-*` attributes; the
// buttons here handle the keyboard (a click without a pointer has `detail === 0`).
import { memo, type CSSProperties, type MouseEvent, type ReactElement } from 'react';
import { Icon } from '../components.js';
import { NODE_HEAD } from './geometry.js';
import { feLabel, portLabel, stateLabel } from './labels.js';
import type { OutPort, ProblemSeverity, StepState } from './types.js';
import { labelFor } from './fields.js';

export type TargetState = 'valid' | 'invalid' | 'hover' | 'refused' | 'source' | null;

export interface NodeCardProps {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rowHeight: number;
  readonly title: string;
  readonly summary: string;
  readonly category: string;
  readonly icon: string;
  readonly ports: readonly OutPort[];
  /** The keys of the ports that have an edge, joined by a space. */
  readonly used: string;
  readonly hasInput: boolean;
  readonly selected: boolean;
  readonly editable: boolean;
  readonly dragging: boolean;
  readonly target: TargetState;
  /** The port a connection is being drawn from, on this node. */
  readonly wiring: string | null;
  readonly problems: number;
  readonly severity: ProblemSeverity | null;
  readonly state: StepState | null;
  /** What was decided in an approval step; it replaces "succeeded". */
  readonly decision?: 'approved' | 'rejected' | 'expired' | null;
  readonly onPortKey: (nodeId: string, portKey: string) => void;
  readonly onAddAfter: (nodeId: string, portKey: string) => void;
  readonly onMenu: (nodeId: string) => void;
}

const STATE_ICON: Readonly<Record<StepState, string>> = {
  pending: 'clock',
  running: 'refresh',
  succeeded: 'check',
  failed: 'close',
  waiting_approval: 'user',
  skipped: 'minus',
};

const keyboardOnly =
  (run: () => void) =>
  (event: MouseEvent): void => {
    if (event.detail === 0) run();
  };

export const NodeCard = memo(function NodeCard(props: NodeCardProps): ReactElement {
  const {
    id,
    x,
    y,
    width,
    height,
    rowHeight,
    title,
    summary,
    category,
    icon,
    ports,
    used,
    hasInput,
    selected,
    editable,
    dragging,
    target,
    wiring,
    problems,
    severity,
    state,
  } = props;
  const connected = new Set(used.split(' '));
  const rows = ports.length > 1;
  const name = [
    title,
    summary,
    state === null ? '' : stateLabel(state),
    problems === 0
      ? ''
      : problems === 1
        ? feLabel('problemCountOne')
        : feLabel('problemCount', { count: problems }),
    selected ? feLabel('nodeSelected') : '',
  ]
    .filter((part) => part !== '')
    .join(', ');
  return (
    <div
      className="ok-fe-node"
      role="group"
      aria-label={name}
      tabIndex={0}
      data-fe-node={id}
      data-category={category}
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      data-target={target ?? undefined}
      data-state={state ?? undefined}
      data-severity={severity ?? undefined}
      style={{ transform: `translate(${x}px, ${y}px)`, width, height }}
    >
      <div className="ok-fe-node__head" style={{ height: NODE_HEAD }}>
        <span className="ok-fe-node__icon">
          <Icon name={icon} size={16} />
        </span>
        <span className="ok-fe-node__text">
          <span className="ok-fe-node__title">{title}</span>
          <span className="ok-fe-node__summary">{summary}</span>
        </span>
      </div>
      {state === null ? null : (
        <span className="ok-fe-node__state" data-state={state}>
          <Icon name={STATE_ICON[state]} size={12} />
          {props.decision ? labelFor(`outcome_${props.decision}`, props.decision) : stateLabel(state)}
        </span>
      )}
      {problems === 0 ? null : (
        <span
          className="ok-fe-node__badge"
          data-severity={severity ?? undefined}
          aria-hidden="true"
        >
          <Icon name="alert" size={12} />
          {problems}
        </span>
      )}
      {hasInput ? (
        <span
          className="ok-fe-port ok-fe-port--in"
          data-fe-port-in={id}
          style={{ top: NODE_HEAD / 2 }}
          aria-hidden="true"
        />
      ) : null}
      {ports.map((port, index) => {
        const top = rows ? NODE_HEAD + rowHeight * index + rowHeight / 2 : NODE_HEAD / 2;
        const free = !connected.has(port.key);
        const label = portLabel(port);
        return (
          <div key={port.key} className="ok-fe-out" data-rows={rows || undefined} style={{ top }}>
            {rows ? (
              <span className="ok-fe-out__label" data-kind={port.kind} aria-hidden="true">
                {label}
              </span>
            ) : null}
            {editable ? (
              <button
                type="button"
                className="ok-fe-port ok-fe-port--out"
                data-fe-port-out={id}
                data-port={port.key}
                data-used={!free || undefined}
                data-wiring={wiring === port.key || undefined}
                aria-label={feLabel('connectFrom', { node: title, port: label })}
                onClick={keyboardOnly(() => props.onPortKey(id, port.key))}
              />
            ) : (
              <span
                className="ok-fe-port ok-fe-port--out"
                data-used={!free || undefined}
                aria-hidden="true"
              />
            )}
            {editable && free ? (
              // A pointer shortcut; the keyboard adds through the node list and "Connect to…".
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                className="ok-fe-stub"
                data-fe-own=""
                title={feLabel('addNode')}
                onClick={() => props.onAddAfter(id, port.key)}
              >
                <Icon name="plus" size={12} />
              </button>
            ) : null}
          </div>
        );
      })}
      {editable ? (
        <button
          type="button"
          className="ok-fe-node__menu"
          data-fe-own=""
          aria-label={feLabel('actionsFor', { name: title })}
          aria-haspopup="menu"
          onClick={() => props.onMenu(id)}
        >
          <Icon name="more" size={16} />
        </button>
      ) : null}
    </div>
  );
});

export type NodeStyle = CSSProperties;
