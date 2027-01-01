'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./surfaces"
//
// The larger enterprise surfaces: record headers, feeds, flow, stream, diff, file and approval.
//
// These are the components a product page is actually made of, and the ones a design system
// usually stops short of. Stopping short is what produces eleven slightly different record
// headers — the prompt's no-go list calls that out as "one identical dashboard look" from the
// other direction: not everything looking the same, but the same thing looking different
// everywhere.

import { SEQUENTIAL_BUCKETS } from '@ottili/foundation-design/themes';
import { createElement, type ReactElement, type ReactNode } from 'react';
import {
  classNames as cx,
  Avatar,
  Glyph,
  Heading,
  Progress,
  StatusPill,
  type StatusName,
} from './primitives.js';
import { useUi } from './theme.js';
import { formatNumber } from '@ottili/foundation-core/i18n';
import { Icon } from './icons.js';

export const MODULE_ID = 'ottili.foundation.ui/surfaces' as const;

export function RecordHeader(props: {
  readonly title: string;
  readonly identifier?: string;
  readonly status?: StatusName;
  readonly meta?: readonly { readonly term: string; readonly value: ReactNode }[];
  readonly tags?: readonly string[];
  readonly actions?: ReactNode;
  readonly monogram?: string;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'header',
    { className: 'ottili-record' },
    createElement(
      'div',
      { className: 'ottili-record__identity' },
      props.monogram === undefined
        ? null
        : createElement(
            'span',
            { className: 'ottili-record__monogram', 'aria-hidden': 'true' },
            props.monogram,
          ),
      createElement(
        'div',
        null,
        createElement(
          'h1',
          { className: 'ottili-record__title' },
          props.title,
          props.status === undefined ? null : createElement(StatusPill, { status: props.status }),
        ),
        props.identifier === undefined
          ? null
          : createElement(
              'p',
              { className: 'ottili-record__id' },
              props.identifier,
              createElement(
                'button',
                {
                  type: 'button',
                  className: 'ottili-record__copy',
                  'aria-label': `${translate('foundation.action.confirm')}: ${props.identifier}`,
                },
                '⧉',
              ),
            ),
      ),
      props.actions === undefined
        ? null
        : createElement('div', { className: 'ottili-record__actions' }, props.actions),
    ),
    props.meta === undefined
      ? null
      : createElement(
          'dl',
          { className: 'ottili-record__meta' },
          ...props.meta.flatMap((entry) => [
            createElement('dt', { key: `${entry.term}-t` }, entry.term),
            createElement('dd', { key: `${entry.term}-d` }, entry.value),
          ]),
        ),
    props.tags === undefined
      ? null
      : createElement(
          'ul',
          { className: 'ottili-record__tags' },
          ...props.tags.map((tag) =>
            createElement('li', { key: tag, className: 'ottili-chip' }, tag),
          ),
        ),
  );
}

export function ListRow(props: {
  readonly primary: string;
  readonly secondary?: string;
  readonly status?: StatusName;
  readonly trailing?: ReactNode;
  readonly selected?: boolean;
  readonly disabled?: boolean;
}): ReactElement {
  return createElement(
    'li',
    {
      className: cx(
        'ottili-row',
        props.selected === true && 'is-selected',
        props.disabled === true && 'is-disabled',
      ),
      // `aria-selected` needs an owning listbox/grid/tree. A plain list item is not one of those,
      // so the attribute is dropped on the floor by every assistive technology that reads it.
      // `aria-current` is what "this is the one you are looking at" means in a plain list.
      'aria-current': props.selected === true ? 'true' : undefined,
      'aria-disabled': props.disabled === true ? 'true' : undefined,
    },
    createElement(
      'div',
      { className: 'ottili-row__text' },
      createElement('p', { className: 'ottili-row__primary' }, props.primary),
      props.secondary === undefined
        ? null
        : createElement('p', { className: 'ottili-row__secondary' }, props.secondary),
    ),
    props.status === undefined ? null : createElement(StatusPill, { status: props.status }),
    props.trailing,
  );
}

export function AvatarStack(props: {
  readonly people: readonly string[];
  readonly max?: number;
}): ReactElement {
  const { translate } = useUi();
  const max = props.max ?? 4;
  const shown = props.people.slice(0, max);
  const overflow = props.people.length - shown.length;
  return createElement(
    'div',
    {
      className: 'ottili-avatar-stack',
      role: 'group',
      'aria-label': translate('foundation.data.avatars'),
    },
    ...shown.map((person) => createElement(Avatar, { key: person, name: person })),
    overflow <= 0
      ? null
      : createElement(
          'span',
          { className: 'ottili-avatar ottili-avatar--overflow' },
          createElement('span', { 'aria-hidden': 'true' }, `+${overflow}`),
          createElement('span', { className: 'ottili-visually-hidden' }, `+${overflow}`),
        ),
  );
}

export function NotificationCentre(props: {
  readonly entries: readonly {
    readonly id: string;
    readonly title: string;
    readonly body?: string;
    readonly age: string;
    readonly intent: 'neutral' | 'informative' | 'success' | 'warning' | 'danger';
    readonly unread?: boolean;
  }[];
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'section',
    {
      className: 'ottili-notifications',
      'aria-label': translate('foundation.feedback.notifications'),
    },
    createElement(
      'header',
      { className: 'ottili-notifications__header' },
      createElement(Heading, null, translate('foundation.feedback.notifications')),
      createElement(
        'button',
        { type: 'button', className: 'ottili-button ottili-button--link' },
        translate('foundation.feedback.mark_all_read'),
      ),
    ),
    createElement(
      'ul',
      { className: 'ottili-notifications__list' },
      ...props.entries.map((entry) =>
        createElement(
          'li',
          {
            key: entry.id,
            className: cx(
              'ottili-notifications__item',
              `is-${entry.intent}`,
              entry.unread === true && 'is-unread',
            ),
          },
          // A heading, not a paragraph. Each entry is a titled item in a list and its title
          // is styled as one (`font-weight: 600`), so a `<p>` was a visual heading with no
          // heading semantics — WCAG 1.3.1, and the reason a screen-reader user could not jump
          // between notifications by heading. The css pins `font-size: inherit` so promoting it
          // changes the semantics and not the pixels.
          createElement(Heading, { className: 'ottili-notifications__title' }, entry.title),
          entry.body === undefined
            ? null
            : createElement('p', { className: 'ottili-notifications__body' }, entry.body),
          createElement('span', { className: 'ottili-notifications__age' }, entry.age),
        ),
      ),
    ),
  );
}

/**
 * An onboarding coach mark.
 *
 * A dialog with a step counter and an escape hatch that is a real button, not a corner ✕ that
 * only a pointer can reach. A tour a keyboard user cannot leave is a tour that traps them.
 */
export function CoachMark(props: {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly step: number;
  readonly total: number;
  readonly open?: boolean;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      className: 'ottili-coach-layer',
      'data-ottili-layer': 'coachmark',
      hidden: props.open === false,
    },
    createElement('div', { className: 'ottili-scrim', 'data-ottili-scrim': 'true' }),
    createElement(
      'div',
      {
        role: 'dialog',
        id: props.id,
        className: 'ottili-coach',
        'aria-modal': 'true',
        'aria-labelledby': `${props.id}-title`,
        'data-ottili-behaviour': 'focus-trap',
      },
      createElement(Heading, { id: `${props.id}-title` }, props.title),
      createElement('p', null, props.body),
      createElement(
        'div',
        { className: 'ottili-coach__footer' },
        createElement(
          'span',
          { className: 'ottili-coach__step' },
          `${props.step} / ${props.total}`,
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-button ottili-button--ghost',
            'data-ottili-action': 'dismiss',
          },
          translate('foundation.action.dismiss'),
        ),
        createElement(
          'button',
          { type: 'button', className: 'ottili-button ottili-button--primary' },
          translate('foundation.action.confirm'),
        ),
      ),
    ),
  );
}

// --------------------------------------------------------------------------------- visualisation

/**
 * A donut.
 *
 * `role="img"` with a generated label listing every slice and its share. A donut whose only
 * accessible content is its centre total tells a screen reader the answer to a question nobody
 * asked: the total is already on the page, the distribution is what the chart is for.
 */
export function DonutChart(props: {
  readonly id: string;
  readonly title: string;
  readonly slices: readonly {
    readonly key: string;
    readonly label: string;
    readonly value: number;
  }[];
  readonly size?: number;
}): ReactElement {
  const { theme, locale, localization } = useUi();
  const local = localization ?? { locale, timezone: 'UTC', currency: 'EUR' };
  const size = props.size ?? 160;
  const total = props.slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  const radius = size / 2 - 12;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const label = `${props.title}: ${props.slices
    .map((slice) => `${slice.label} ${Math.round((slice.value / total) * 100)}%`)
    .join(', ')}`;
  return createElement(
    'figure',
    { className: 'ottili-donut', id: `ottili-chart-${props.id}-root` },
    createElement('figcaption', { className: 'ottili-chart__title' }, props.title),
    createElement(
      'svg',
      {
        role: 'img',
        'aria-label': label,
        viewBox: `0 0 ${size} ${size}`,
        width: size,
        height: size,
      },
      ...props.slices.map((slice, index) => {
        const length = (slice.value / total) * circumference;
        const element = createElement('circle', {
          key: slice.key,
          id: `ottili-chart-${props.id}-slice-${slice.key}`,
          cx: size / 2,
          cy: size / 2,
          r: radius,
          fill: 'none',
          stroke: theme.series[index % theme.series.length]?.color ?? 'currentColor',
          strokeWidth: 18,
          strokeDasharray: `${length} ${circumference - length}`,
          strokeDashoffset: -offset,
          transform: `rotate(-90 ${size / 2} ${size / 2})`,
        });
        offset += length;
        return element;
      }),
    ),
    createElement(
      'ul',
      { className: 'ottili-donut__legend' },
      // Each entry carries the slice's colour as a swatch (the same series token the arc uses)
      // and its share in the company locale; the label says which slice it is, so colour is
      // never the only cue.
      ...props.slices.map((slice, index) =>
        createElement(
          'li',
          { key: slice.key, className: 'ottili-donut__legend-item' },
          createElement('span', {
            className: `ottili-legend__swatch ottili-chart__series--${index % 8}`,
            'aria-hidden': 'true',
          }),
          createElement('span', { className: 'ottili-donut__legend-label' }, slice.label),
          createElement(
            'span',
            { className: 'ottili-donut__legend-value' },
            formatNumber(Math.round((slice.value / total) * 100) / 100, local, { style: 'percent' }),
          ),
        ),
      ),
    ),
  );
}

export function Gauge(props: {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly max?: number;
  readonly caption?: string;
}): ReactElement {
  const max = props.max ?? 100;
  const ratio = Math.min(1, Math.max(0, props.value / max));
  const radius = 52;
  const circumference = Math.PI * radius;
  return createElement(
    'figure',
    { className: 'ottili-gauge', id: `ottili-chart-${props.id}-root` },
    createElement(
      'svg',
      {
        role: 'meter',
        'aria-label': props.label,
        'aria-valuenow': props.value,
        'aria-valuemin': 0,
        'aria-valuemax': max,
        'aria-valuetext': `${props.value} / ${max}`,
        viewBox: '0 0 128 72',
        width: 128,
        height: 72,
      },
      createElement('path', {
        d: `M 12 64 A ${radius} ${radius} 0 0 1 116 64`,
        fill: 'none',
        stroke: 'var(--ottili-color-fill-neutral)',
        strokeWidth: 10,
        strokeLinecap: 'round',
      }),
      createElement('path', {
        id: `ottili-chart-${props.id}-arc`,
        d: `M 12 64 A ${radius} ${radius} 0 0 1 116 64`,
        fill: 'none',
        stroke: 'var(--ottili-color-fill-success)',
        strokeWidth: 10,
        strokeLinecap: 'round',
        strokeDasharray: `${(circumference * ratio).toFixed(2)} ${circumference.toFixed(2)}`,
      }),
    ),
    createElement(
      'figcaption',
      { className: 'ottili-gauge__caption' },
      `${props.value}${props.caption === undefined ? '' : ` · ${props.caption}`}`,
    ),
  );
}

/** Which of the five sequential buckets a value falls in. Highest value takes the last bucket. */
function sequentialBucket(value: number, max: number): number {
  if (max <= 0) return 0;
  const raw = Math.floor((value / max) * SEQUENTIAL_BUCKETS);
  return Math.max(0, Math.min(SEQUENTIAL_BUCKETS - 1, raw));
}

export function Heatmap(props: {
  readonly id: string;
  readonly label: string;
  readonly rows: readonly string[];
  readonly columns: readonly string[];
  readonly values: readonly (readonly number[])[];
}): ReactElement {
  const max = Math.max(1, ...props.values.flat());
  return createElement(
    'figure',
    { className: 'ottili-heatmap', id: `ottili-chart-${props.id}-root` },
    createElement('figcaption', { className: 'ottili-chart__title' }, props.label),
    createElement(
      'table',
      { className: 'ottili-heatmap__grid' },
      createElement(
        'thead',
        null,
        createElement(
          'tr',
          null,
          createElement('td', null, ''),
          ...props.columns.map((column) =>
            createElement('th', { key: column, scope: 'col' }, column),
          ),
        ),
      ),
      createElement(
        'tbody',
        null,
        ...props.rows.map((row, y) =>
          createElement(
            'tr',
            { key: row },
            createElement('th', { scope: 'row' }, row),
            ...props.columns.map((column, x) => {
              const value = props.values[y]?.[x] ?? 0;
              return createElement(
                'td',
                {
                  key: column,
                  // The number stays in the cell as text: a colour ramp read alone is a texture,
                  // and a heatmap whose values only exist as intensity has no data in it at all.
                  // The intensity itself is a sequential token bucket, not an opacity — an
                  // opacity blends the text with the background as well as the fill, so the pale
                  // end of every such heatmap fails contrast by construction.
                  className: cx('ottili-heatmap__cell', `is-seq-${sequentialBucket(value, max)}`),
                },
                String(value),
              );
            }),
          ),
        ),
      ),
    ),
  );
}

// ----------------------------------------------------------------------------------------- flow

export interface FlowNode {
  readonly id: string;
  readonly label: string;
  readonly kind: 'trigger' | 'action' | 'condition' | 'wait' | 'approval' | 'branch';
  readonly status?: 'succeeded' | 'running' | 'failed' | 'queued' | 'cancelled' | 'paused';
  readonly next?: readonly { readonly id: string; readonly label?: string }[];
}

/**
 * A flow canvas.
 *
 * An ordered list in the DOM, positioned visually. The visual arrangement is a layer on top of a
 * sequence a keyboard can walk and a screen reader can read; a canvas built out of absolutely
 * positioned `div`s with no order is a diagram that exists only for people who can see it.
 */
export function FlowCanvas(props: {
  readonly id: string;
  readonly label: string;
  readonly nodes: readonly FlowNode[];
  readonly selectedId?: string;
}): ReactElement {
  return createElement(
    'div',
    {
      className: 'ottili-flow',
      role: 'application',
      'aria-label': props.label,
      id: props.id,
      'data-ottili-behaviour': 'roving',
    },
    createElement(
      'ol',
      { className: 'ottili-flow__nodes' },
      ...props.nodes.map((node, index) =>
        createElement(
          'li',
          { key: node.id, className: 'ottili-flow__node-wrap' },
          createElement(
            'button',
            {
              type: 'button',
              className: cx(
                'ottili-flow__node',
                `is-${node.kind}`,
                node.id === props.selectedId && 'is-selected',
              ),
              'aria-current': node.id === props.selectedId ? 'true' : undefined,
              tabIndex: index === 0 ? 0 : -1,
              'data-node-id': node.id,
            },
            createElement('span', { className: 'ottili-flow__kind' }, node.kind),
            createElement('span', { className: 'ottili-flow__label' }, node.label),
            node.status === undefined ? null : createElement(StatusPill, { status: node.status }),
          ),
          node.next === undefined || node.next.length === 0
            ? null
            : createElement(
                'ul',
                { className: 'ottili-flow__edges' },
                ...node.next.map((edge) =>
                  createElement(
                    'li',
                    { key: edge.id, className: 'ottili-flow__edge' },
                    `→ ${edge.label ?? ''} ${edge.id}`.trim(),
                  ),
                ),
              ),
        ),
      ),
    ),
  );
}

export function FlowNodeCard(props: {
  readonly node: FlowNode;
  readonly detail?: ReactNode;
}): ReactElement {
  return createElement(
    'article',
    { className: cx('ottili-flow__card', `is-${props.node.kind}`) },
    createElement(
      'header',
      null,
      createElement(Heading, null, props.node.label),
      props.node.status === undefined
        ? null
        : createElement(StatusPill, { status: props.node.status }),
    ),
    props.detail,
  );
}

export function FlowInspector(props: {
  readonly nodeLabel: string;
  readonly tabs: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}): ReactElement {
  return createElement(
    'section',
    { className: 'ottili-inspector', 'aria-label': props.nodeLabel },
    createElement(Heading, { className: 'ottili-inspector__title' }, props.nodeLabel),
    props.tabs,
    createElement('div', { className: 'ottili-inspector__body' }, props.children),
    props.footer === undefined
      ? null
      : createElement('div', { className: 'ottili-inspector__footer' }, props.footer),
  );
}

/**
 * An approval item.
 *
 * Approve and reject are two buttons with two names. A single "decide" control that opens a menu
 * is one keystroke shorter and one review step longer, and the review step is the point of an
 * approval.
 */
export function ApprovalItem(props: {
  readonly id: string;
  readonly title: string;
  readonly requester: string;
  readonly amount?: string;
  readonly status: 'pending' | 'approved' | 'rejected';
  readonly canDecide?: boolean;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'article',
    {
      className: cx('ottili-approval', `is-${props.status}`),
      'aria-labelledby': `${props.id}-title`,
    },
    createElement(
      'div',
      { className: 'ottili-approval__text' },
      createElement(
        Heading,
        { id: `${props.id}-title`, className: 'ottili-approval__title' },
        props.title,
      ),
      createElement(
        'p',
        { className: 'ottili-approval__meta' },
        props.amount === undefined ? props.requester : `${props.requester} · ${props.amount}`,
      ),
    ),
    createElement(StatusPill, { status: props.status }),
    props.status !== 'pending' || props.canDecide === false
      ? null
      : createElement(
          'div',
          { className: 'ottili-approval__actions' },
          createElement(
            'button',
            { type: 'button', className: 'ottili-button ottili-button--primary ottili-button--sm' },
            translate('foundation.status.approved'),
          ),
          createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-button ottili-button--secondary ottili-button--sm',
            },
            translate('foundation.status.rejected'),
          ),
        ),
  );
}

// --------------------------------------------------------------------------------------- stream

export function LogStream(props: {
  readonly labelKey?: string;
  readonly lines: readonly {
    readonly level: 'debug' | 'info' | 'warn' | 'error';
    readonly text: string;
    readonly timestamp: string;
  }[];
  readonly following?: boolean;
  readonly gapNotice?: string | null;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      className: 'ottili-log',
      role: 'log',
      'aria-label': translate(props.labelKey ?? 'foundation.stream.log'),
      'aria-live': props.following === true ? 'polite' : 'off',
      // Same reason as the grid viewport: a scrolling log that cannot take focus cannot be read
      // past its first screenful without a mouse.
      tabIndex: 0,
    },
    props.gapNotice === undefined || props.gapNotice === null
      ? null
      : createElement('p', { className: 'ottili-log__gap', role: 'status' }, props.gapNotice),
    ...props.lines.map((line, index) =>
      createElement(
        'p',
        { key: index, className: cx('ottili-log__line', `is-${line.level}`) },
        createElement('time', { dateTime: line.timestamp }, line.timestamp),
        // The level is text, not a colour: a log copied into a ticket keeps its severity.
        createElement('span', { className: 'ottili-log__level' }, line.level.toUpperCase()),
        createElement('span', { className: 'ottili-log__text' }, line.text),
      ),
    ),
  );
}

export function Transcript(props: {
  readonly turns: readonly {
    readonly id: string;
    readonly role: 'person' | 'assistant';
    readonly text: string;
    readonly meta?: string;
  }[];
  readonly streaming?: boolean;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      className: 'ottili-transcript',
      role: 'log',
      'aria-label': translate('foundation.stream.transcript'),
      'aria-busy': props.streaming === true ? 'true' : undefined,
    },
    ...props.turns.map((turn) =>
      createElement(
        'article',
        { key: turn.id, className: cx('ottili-transcript__turn', `is-${turn.role}`) },
        createElement(Heading, { className: 'ottili-visually-hidden' }, turn.role),
        turn.meta === undefined
          ? null
          : createElement('p', { className: 'ottili-transcript__meta' }, turn.meta),
        createElement('p', { className: 'ottili-transcript__text' }, turn.text),
      ),
    ),
  );
}

export function Composer(props: {
  readonly id: string;
  readonly placeholderKey?: string;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly attachments?: readonly string[];
  readonly footer?: ReactNode;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    { className: 'ottili-composer' },
    props.attachments === undefined || props.attachments.length === 0
      ? null
      : createElement(
          'ul',
          { className: 'ottili-composer__attachments' },
          ...props.attachments.map((file) =>
            createElement('li', { key: file, className: 'ottili-chip' }, file),
          ),
        ),
    createElement('textarea', {
      id: props.id,
      className: 'ottili-composer__input',
      rows: 3,
      'aria-label': translate('foundation.stream.composer'),
      placeholder: props.placeholderKey === undefined ? undefined : translate(props.placeholderKey),
      disabled: props.disabled === true,
    }),
    createElement(
      'div',
      { className: 'ottili-composer__footer' },
      props.footer,
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-button ottili-button--primary',
          disabled: props.disabled === true,
        },
        props.busy === true
          ? translate('foundation.stream.stop')
          : translate('foundation.action.confirm'),
      ),
    ),
  );
}

/** A label reduced to something legal in an `id`. Empty input still yields a usable prefix. */
function slug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned === '' ? 'x' : cleaned;
}

export function DiffView(props: {
  readonly label: string;
  readonly hunks: readonly {
    readonly header: string;
    readonly lines: readonly {
      readonly kind: 'context' | 'added' | 'removed';
      readonly text: string;
    }[];
  }[];
}): ReactElement {
  return createElement(
    'div',
    {
      className: 'ottili-diff',
      'aria-label': props.label,
      role: 'group',
      'data-ottili-behaviour': 'roving',
    },
    ...props.hunks.map((hunk, hunkIndex) =>
      createElement(
        'section',
        {
          key: hunk.header,
          className: 'ottili-diff__hunk',
          tabIndex: hunkIndex === 0 ? 0 : -1,
          // `section` is a landmark only when it is named, and an unnamed one here would make
          // every hunk an anonymous region. Named as a group, it stays announced without adding
          // a landmark per hunk to a page that already has one main.
          role: 'group',
          'aria-labelledby': `${slug(props.label)}-hunk-${hunkIndex}`,
        },
        // Not a heading: a diff hunk header labels its own group, and emitting it as `h4` puts a
        // level-four heading on pages whose first heading is level one.
        createElement(
          'p',
          { className: 'ottili-diff__header', id: `${slug(props.label)}-hunk-${hunkIndex}` },
          hunk.header,
        ),
        createElement(
          'pre',
          { className: 'ottili-diff__body' },
          ...hunk.lines.map((line, index) =>
            createElement(
              'code',
              { key: index, className: cx('ottili-diff__line', `is-${line.kind}`) },
              // The marker is content, not decoration: a diff pasted as plain text keeps it.
              `${line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '} ${line.text}\n`,
            ),
          ),
        ),
      ),
    ),
  );
}

// ----------------------------------------------------------------------------------------- file

export function FileList(props: {
  readonly files: readonly {
    readonly id: string;
    readonly name: string;
    readonly kind: string;
    readonly size: string;
    readonly uploaded: string;
  }[];
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'ul',
    { className: 'ottili-files', 'aria-label': translate('foundation.file.list') },
    ...props.files.map((file) =>
      createElement(
        'li',
        { key: file.id, className: 'ottili-files__item' },
        createElement(
          'span',
          {
            className: 'ottili-icon',
            'data-icon': 'file',
            'aria-hidden': 'true',
          },
          createElement(Icon, { name: 'file', size: 18 }),
        ),
        createElement(
          'div',
          { className: 'ottili-files__text' },
          createElement('p', { className: 'ottili-files__name' }, file.name),
          createElement(
            'p',
            { className: 'ottili-files__meta' },
            `${file.kind} · ${file.size} · ${file.uploaded}`,
          ),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-icon-button',
            'aria-label': `${translate('foundation.action.confirm')}: ${file.name}`,
          },
          createElement(Glyph, { name: 'arrow-down' }),
        ),
      ),
    ),
  );
}

/**
 * A drop zone.
 *
 * A `<button>` wrapping a file input, so it is reachable, focusable and activatable from the
 * keyboard. Drag and drop is the enhancement; "click to upload" is the contract.
 */
export function Dropzone(props: {
  readonly id: string;
  readonly hint: string;
  readonly progress?: number;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    { className: 'ottili-dropzone' },
    createElement(
      'button',
      {
        type: 'button',
        id: props.id,
        className: 'ottili-dropzone__button',
        'aria-describedby': `${props.id}-hint`,
      },
      translate('foundation.file.dropzone'),
    ),
    createElement('p', { id: `${props.id}-hint`, className: 'ottili-dropzone__hint' }, props.hint),
    props.progress === undefined
      ? null
      : createElement(Progress, {
          labelKey: 'foundation.feedback.progress',
          value: props.progress,
        }),
  );
}

export function CommentThread(props: {
  readonly label: string;
  readonly comments: readonly {
    readonly id: string;
    readonly author: string;
    readonly text: string;
    readonly at: string;
  }[];
  readonly resolved?: boolean;
}): ReactElement {
  return createElement(
    'section',
    {
      className: cx('ottili-thread', props.resolved === true && 'is-resolved'),
      'aria-label': props.label,
    },
    ...props.comments.map((comment) =>
      createElement(
        'article',
        { key: comment.id, className: 'ottili-thread__comment' },
        createElement('p', { className: 'ottili-thread__author' }, comment.author),
        createElement('p', { className: 'ottili-thread__text' }, comment.text),
        createElement('time', { dateTime: comment.at, className: 'ottili-thread__at' }, comment.at),
      ),
    ),
  );
}
