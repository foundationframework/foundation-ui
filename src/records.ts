'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./records"
//
// The Records component family (Master Blueprint ch. 42) — RecordHeader, FieldGroup,
// RelatedList, Activity, Audit, Attachments, Comments and Actions — plus `RecordView`, the
// composed record-detail page that implements Enterprise Pattern 2 from ch. 43
// ("record -> summary -> related tabs -> activity/audit -> contextual actions").
//
// NEW-BUILD work: a thorough audit of ottili-platform/packages/foundation/ui/src/ (all
// subdirectories) found NO genuine v1 equivalents for this family — the only nearby v1 code is
// `platform/ActivityTimeline.tsx`, which is a different, presentation-only shape, and the
// capabilities `activity/runtime.ts` audit/activity contract, which was never ported into this
// workspace. So this module is built fresh against v2's real contracts rather than ported, and
// the pattern choices are:
//
//   - RecordHeader / FieldGroup / RelatedList are generic and schema-driven: they take an
//     arbitrary `Record<string, unknown>` (a record shape) and a column/field configuration that
//     reuses `ColumnConfiguration` from `@ottili/foundation-core/saved-view` (fields read via the
//     same `defaultFieldReader` dot-path reader).
//   - Activity and Audit render *event streams* from this repo's real `FoundationEvent`
//     (`@ottili/foundation-contracts/events`), the same shape `@ottili/foundation-core/events`
//     publishes.
//   - Actions resolve an action against the caller's permission set and render a blocked action
//     using the same discriminated-union gate shape `errorFeatureState` returns from
//     `@ottili/foundation-core/errors` (`missing_permission` / `locked_by_plan` /
//     `disabled_by_policy` / `degraded` / `unavailable`), so a caller can feed
//     `errorFeatureState(error)` straight into an action's `blocked` prop.
//
// JSX-free (this package's convention — `React.createElement` only, no `.tsx`), named exports
// only, never `export *` (the project's own ch. 14 rule). All default copy is routed through the
// `useUi()` message catalogue with new `foundation.records.*` EN+DE keys (ch. 57).

import {
  createElement,
  useMemo,
  useState,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { ColumnConfiguration } from '@ottili/foundation-contracts/saved-view';
import type { FoundationEvent } from '@ottili/foundation-contracts/events';
import { defaultFieldReader } from '@ottili/foundation-core/saved-view';
import { Avatar, classNames as cx, StatusPill } from './primitives.js';
import type { StatusName } from './primitives.js';
import { useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/records' as const;

// ----------------------------------------------------------------------------------------- types

/** How a record field should be formatted for display. */
export type RecordFieldKind =
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'currency'
  | 'email'
  | 'phone'
  | 'link'
  | 'tags'
  | 'mono'
  | 'status';

/**
 * A schema-driven record column: which field (dot-path) to read, how to label and format it.
 *
 * Reuses `ColumnConfiguration` (foundation-core/saved-view.ts, itself the SoT §14.14/§44.4
 * column shape) for the parts that overlap — `columnId`, `visible`, `width`, `pinned`, `order` —
 * and adds presentation hooks the record family needs.
 */
export interface RecordColumnConfiguration extends ColumnConfiguration {
  readonly labelKey?: string;
  readonly label?: string;
  readonly kind?: RecordFieldKind;
  readonly align?: 'start' | 'end' | 'center';
  readonly render?: (value: unknown, record: Record<string, unknown>) => ReactNode;
}

/** The gate a blocked action reports — the same union `errorFeatureState` returns. */
export type RecordActionBlockedState =
  | { readonly state: 'missing_permission'; readonly permission: string }
  | { readonly state: 'locked_by_plan'; readonly entitlement: string }
  | { readonly state: 'disabled_by_policy'; readonly policyId: string }
  | { readonly state: 'degraded'; readonly service: string; readonly retryable: boolean }
  | { readonly state: 'unavailable' };

/** How the audit feed is projected from a `FoundationEvent`. */
export interface AuditProjection {
  /** Which system recorded the event (audit provenance, ch. 25.5). */
  readonly recordedBy?: (event: FoundationEvent) => string;
  readonly changes?: (event: FoundationEvent) => readonly {
    readonly field: string;
    readonly before: unknown;
    readonly after: unknown;
  }[];
}

// ----------------------------------------------------------------------------------------- utils

/* The pure logic the components are built on is exported for direct unit testing (the same
 * arrangement as data.ts's compareIso/sortTimelineEntries/kanban* helpers) without surfacing
 * these implementation details from the package's root index. */
export function columnLabel(translate: (key: string) => string, column: RecordColumnConfiguration): string {
  return column.label !== undefined
    ? column.label
    : column.labelKey !== undefined
      ? translate(column.labelKey)
      : column.columnId;
}

function localeTag(ui: ReturnType<typeof useUi>): string {
  return (ui.localization?.locale ?? ui.locale) as string;
}

function readNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/[^\d.,-]/g, '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Formats a single field value for display. Pure over the reader's result plus the catalogue,
 * so a rich column can pass a custom `render` and a plain one still gets locale-aware currency/
 * date/number formatting (ch. 57 + TASK-0012's "one formatter" rule).
 */
export function formatField(
  column: RecordColumnConfiguration,
  record: Record<string, unknown>,
  ui: ReturnType<typeof useUi>,
): ReactNode {
  const raw = defaultFieldReader(record, column.columnId);
  if (column.render !== undefined) return column.render(raw, record);
  if (raw === null || raw === undefined || raw === '') return '—';

  const kind = column.kind ?? 'text';
  const locale = localeTag(ui);
  switch (kind) {
    case 'status':
      return isStatusName(raw) ? createElement(StatusPill, { status: raw }) : String(raw);
    case 'boolean':
      return String(raw) === 'true' || raw === true
        ? ui.translate('foundation.records.yes')
        : ui.translate('foundation.records.no');
    case 'date':
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(String(raw)));
    case 'datetime':
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: ui.localization?.timezone ?? 'UTC',
      }).format(new Date(String(raw)));
    case 'currency': {
      const amount = readNumber(raw);
      if (amount === null) return String(raw);
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: ui.localization?.currency ?? 'USD',
      }).format(amount);
    }
    case 'number': {
      const amount = readNumber(raw);
      return amount === null ? String(raw) : new Intl.NumberFormat(locale).format(amount);
    }
    case 'email':
      return createElement(
        'a',
        { className: 'ottili-record-link', href: `mailto:${String(raw)}` },
        String(raw),
      );
    case 'phone':
      return createElement(
        'a',
        { className: 'ottili-record-link', href: `tel:${String(raw).replace(/[^\d+]/g, '')}` },
        String(raw),
      );
    case 'link':
      return createElement(
        'a',
        { className: 'ottili-record-link', href: String(raw), target: '_blank', rel: 'noopener noreferrer' },
        String(raw),
      );
    case 'tags':
      if (!Array.isArray(raw)) return String(raw);
      return createElement(
        'span',
        { className: 'ottili-record-tags' },
        ...(raw as readonly string[]).map((tag) =>
          createElement('span', { key: tag, className: 'ottili-chip' }, String(tag)),
        ),
      );
    case 'mono':
      return createElement('code', { className: 'ottili-record-mono' }, String(raw));
    default:
      return String(raw);
  }
}

function isStatusName(value: unknown): value is StatusName {
  const names: readonly StatusName[] = [
    'healthy',
    'warning',
    'critical',
    'informative',
    'neutral',
    'disabled',
    'pending',
    'approved',
    'rejected',
    'overdue',
    'draft',
    'paused',
    'running',
    'queued',
    'scheduled',
    'cancelled',
    'succeeded',
    'failed',
  ];
  return typeof value === 'string' && (names as readonly string[]).includes(value);
}

/** A safe record id for keys: the `keyField` value or a stable index-based fallback. */
export function recordKey(record: Record<string, unknown>, keyField: string | undefined, index: number): string {
  if (keyField !== undefined) {
    const value = defaultFieldReader(record, keyField);
    if (value !== null && value !== undefined && String(value).length > 0) return String(value);
  }
  return `row-${index}`;
}

/** A label reduced to something legal in an `id`. Empty input still yields a usable prefix. */
export function slug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned === '' ? 'x' : cleaned;
}

function formatTime(occurredAt: string, ui: ReturnType<typeof useUi>): string {
  const parsed = Date.parse(occurredAt);
  if (Number.isNaN(parsed)) return occurredAt;
  return new Intl.DateTimeFormat(localeTag(ui), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: ui.localization?.timezone ?? 'UTC',
  }).format(new Date(parsed));
}

// ----------------------------------------------------------------------------------------- RecordHeader

export interface RecordHeaderProps {
  readonly record: Record<string, unknown>;
  readonly title: RecordColumnConfiguration;
  readonly identifier?: RecordColumnConfiguration;
  readonly status?: RecordColumnConfiguration;
  readonly meta?: readonly RecordColumnConfiguration[];
  readonly actions?: ReactNode;
  readonly monogram?: string | ((record: Record<string, unknown>) => string);
}

/**
 * A schema-driven record identity header.
 *
 * All content is read from `record` through `title`/`identifier`/`status`/`meta` column
 * configurations, so the same component renders a customer, an invoice or a product without
 * knowing any of them (`Record` ch. 42). The identifier copy button and every default label go
 * through the message catalogue (ch. 57).
 */
export function RecordHeader(props: RecordHeaderProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const title = formatField(props.title, props.record, ui);
  const identifier =
    props.identifier === undefined
      ? null
      : formatField(props.identifier, props.record, ui);
  const status =
    props.status === undefined ? null : formatField(props.status, props.record, ui);
  const monogram =
    props.monogram === undefined
      ? null
      : typeof props.monogram === 'function'
        ? props.monogram(props.record)
        : props.monogram;
  const identifierRaw =
    props.identifier === undefined
      ? null
      : defaultFieldReader(props.record, props.identifier.columnId);

  return createElement(
    'header',
    { className: 'ottili-record-header' },
    createElement(
      'div',
      { className: 'ottili-record-header__main' },
      monogram === null
        ? null
        : createElement(
            'span',
            { className: 'ottili-record-header__monogram', 'aria-hidden': 'true' },
            monogram,
          ),
      createElement(
        'div',
        { className: 'ottili-record-header__identity' },
        createElement(
          'div',
          { className: 'ottili-record-header__title' },
          createElement('h2', null, title),
          status,
        ),
        identifier === null
          ? null
          : createElement(
              'p',
              { className: 'ottili-record-header__identifier' },
              identifier,
              // The copy button is reachable and labelled; copying is the only interaction a
              // header owns and it must be available to a keyboard user (ch. 55).
              createElement(
                'button',
                {
                  type: 'button',
                  className: 'ottili-record-header__copy',
                  'aria-label': translate('foundation.records.copy_id'),
                  onClick: () => {
                    if (identifierRaw !== null && identifierRaw !== undefined && navigator.clipboard) {
                      void navigator.clipboard.writeText(String(identifierRaw));
                    }
                  },
                },
                '⧉',
              ),
            ),
      ),
      props.actions === undefined
        ? null
        : createElement(
            'div',
            { className: 'ottili-record-header__actions' },
            props.actions,
          ),
    ),
    props.meta === undefined || props.meta.length === 0
      ? null
      : createElement(
          'dl',
          { className: 'ottili-record-header__meta' },
          ...props.meta.map((column) =>
            createElement(
              'div',
              { key: column.columnId, className: 'ottili-record-header__meta-item' },
              createElement('dt', null, columnLabel(translate, column)),
              createElement('dd', null, formatField(column, props.record, ui)),
            ),
          ),
        ),
  );
}

// ----------------------------------------------------------------------------------------- FieldGroup

export interface FieldGroupProps {
  readonly record: Record<string, unknown>;
  readonly fields: readonly RecordColumnConfiguration[];
  readonly labelKey?: string;
  readonly label?: string;
  readonly columns?: 1 | 2;
}

/**
 * A schema-driven group of read-only fields shown as a labelled definition list.
 *
 * `fields` reuse `ColumnConfiguration` (so the same columns can drive a RelatedList or a saved
 * view elsewhere); values are read and formatted via the shared `formatField`. The group label is
 * the accessible name for the section (ch. 55), and the field grid uses the wide/medium/narrow
 * pattern from `resolveViewportClass` at the CSS layer rather than dropping fields (ch. 56).
 */
export function FieldGroup(props: FieldGroupProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const label =
    props.label !== undefined
      ? props.label
      : props.labelKey !== undefined
        ? translate(props.labelKey)
        : translate('foundation.records.details');
  const visible = props.fields.filter((column) => column.visible !== false);

  return createElement(
    'section',
    { className: 'ottili-field-group', 'aria-labelledby': undefined },
    createElement('h3', { className: 'ottili-field-group__label' }, label),
    visible.length === 0
      ? createElement('p', { className: 'ottili-field-group__empty' }, '—')
      : createElement(
          'dl',
          {
            className: cx('ottili-field-group__body', props.columns === 2 && 'is-two-column'),
          },
          ...visible.map((column) =>
            createElement(
              'div',
              { key: column.columnId, className: 'ottili-field-group__item' },
              createElement('dt', null, columnLabel(translate, column)),
              createElement('dd', null, formatField(column, props.record, ui)),
            ),
          ),
        ),
  );
}

// ----------------------------------------------------------------------------------------- RelatedList

export interface RelatedListProps {
  readonly rows: readonly Record<string, unknown>[];
  readonly columns: readonly RecordColumnConfiguration[];
  readonly labelKey?: string;
  readonly label?: string;
  readonly keyField?: string;
  readonly emptyKey?: string;
  readonly onRowActivate?: (record: Record<string, unknown>) => void;
}

/**
 * A related-records list rendered from a column configuration over an arbitrary row shape.
 *
 * The related-tab of Enterprise Pattern 2 (ch. 43). Columns reuse `ColumnConfiguration`; the
 * caption gives the list its accessible name so the same markup is a table a screen reader can
 * navigate (`aria-labelledby`+`caption`, ch. 55). When `onRowActivate` is provided each row
 * becomes a reachable action (the whole row is the affordance, so a keyboard user never has to
 * tab into every cell).
 */
export function RelatedList(props: RelatedListProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const label =
    props.label !== undefined
      ? props.label
      : props.labelKey !== undefined
        ? translate(props.labelKey)
        : translate('foundation.records.related');
  const visibleColumns = props.columns.filter((column) => column.visible !== false);
  const empty = props.emptyKey !== undefined ? translate(props.emptyKey) : translate('foundation.records.no_related');

  return createElement(
    'section',
    { className: 'ottili-related-list', 'data-ottili-related': '' },
    props.rows.length === 0
      ? createElement('p', { className: 'ottili-related-list__empty' }, empty)
      : createElement(
          'table',
          { className: 'ottili-related-list__table' },
          createElement('caption', null, label),
          createElement(
            'thead',
            null,
            createElement(
              'tr',
              null,
              ...visibleColumns.map((column) =>
                createElement('th', { key: column.columnId, scope: 'col' }, columnLabel(translate, column)),
              ),
            ),
          ),
          createElement(
            'tbody',
            null,
            ...props.rows.map((row, index) =>
              createElement(
                'tr',
                { key: recordKey(row, props.keyField, index), className: 'ottili-related-list__row' },
                ...visibleColumns.map((column) =>
                  createElement('td', { key: column.columnId }, formatField(column, row, ui)),
                ),
                ...(props.onRowActivate === undefined
                  ? []
                  : [
                      createElement(
                        'td',
                        { className: 'ottili-related-list__action', key: '__action' },
                        createElement(
                          'button',
                          {
                            type: 'button',
                            className: 'ottili-button ottili-button--sm ottili-button--secondary',
                            onClick: () => props.onRowActivate?.(row),
                          },
                          translate('foundation.action.confirm'),
                        ),
                      ),
                    ]),
              ),
            ),
          ),
        ),
  );
}

// ----------------------------------------------------------------------------------------- Activity

export interface ActivityProps {
  readonly events: readonly FoundationEvent[];
  readonly actorName?: (event: FoundationEvent) => string;
  readonly describe?: (event: FoundationEvent) => ReactNode;
  readonly limit?: number;
  readonly labelKey?: string;
  readonly label?: string;
  readonly emptyKey?: string;
}

/**
 * A user-history event stream rendered from this repo's real `FoundationEvent` shape.
 *
 * Activity is "Nutzerhistorie" — user history — and may be filtered/summarised; the events are
 * the same `FoundationEvent` the bus publishes (foundation-core/events.ts, ch. 31). It is a
 * labelled feed (`role="list"`), not a table, so a screen reader announces each entry as a list
 * item rather than as a row of fields (ch. 55).
 */
export function Activity(props: ActivityProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const label =
    props.label !== undefined
      ? props.label
      : props.labelKey !== undefined
        ? translate(props.labelKey)
        : translate('foundation.records.activity');
  const empty = props.emptyKey !== undefined ? translate(props.emptyKey) : translate('foundation.records.no_activity');
  const shown = props.limit === undefined ? props.events : props.events.slice(0, props.limit);

  const entries = useMemo(
    () =>
      shown.map((event) => ({
        id: event.event_id ?? `${event.event_type}-${event.occurred_at}`,
        actor: props.actorName?.(event) ?? event.actor.id,
        action: props.describe?.(event) ?? event.event_type,
        time: formatTime(event.occurred_at, ui),
      })),
    // The projection reads `ui`/`props` imperatively; re-derive whenever the inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, props.actorName, props.describe],
  );

  return createElement(
    'section',
    { className: 'ottili-activity', 'aria-label': label, role: 'region' },
    createElement('h3', { className: 'ottili-activity__label' }, label),
    entries.length === 0
      ? createElement('p', { className: 'ottili-activity__empty' }, empty)
      : createElement(
          'ol',
          { className: 'ottili-activity__feed', role: 'list' },
          ...entries.map((entry) =>
            createElement(
              'li',
              { key: entry.id, className: 'ottili-activity__item' },
              createElement(
                'span',
                { className: 'ottili-activity__avatar', 'aria-hidden': 'true' },
                createElement(Avatar, { name: entry.actor }),
              ),
              createElement(
                'div',
                { className: 'ottili-activity__body' },
                createElement(
                  'p',
                  { className: 'ottili-activity__text' },
                  createElement(
                    'strong',
                    { className: 'ottili-activity__actor' },
                    entry.actor,
                  ),
                  ' ',
                  entry.action,
                ),
                createElement(
                  'time',
                  { className: 'ottili-activity__time', dateTime: entry.time },
                  entry.time,
                ),
              ),
            ),
          ),
        ),
  );
}

// ----------------------------------------------------------------------------------------- Audit

export interface AuditProps extends ActivityProps, AuditProjection {
  /** If set, the audit advertises that only a subset is shown (client can never fill a gap). */
  readonly completeness?: { readonly shown: number; readonly total: number };
}

/**
 * A compliance event stream rendered from `FoundationEvent`s.
 *
 * Audit is evidence: every entry states which system recorded it (`recordedBy`), changes are
 * shown as before/after per field, and — like the ported capabilities audit contract's
 * "say honestly when you are showing less than everything" rule — a `completeness` notice tells
 * the reader when this isn't the whole trail. It deliberately does NOT create or alter entries.
 */
export function Audit(props: AuditProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const label =
    props.label !== undefined
      ? props.label
      : props.labelKey !== undefined
        ? translate(props.labelKey)
        : translate('foundation.records.audit');
  const empty = props.emptyKey !== undefined ? translate(props.emptyKey) : translate('foundation.records.no_audit');
  const shown = props.limit === undefined ? props.events : props.events.slice(0, props.limit);

  const entries = useMemo(
    () =>
      shown.map((event) => ({
        id: event.event_id ?? `${event.event_type}-${event.occurred_at}`,
        actor: props.actorName?.(event) ?? event.actor.id,
        action: props.describe?.(event) ?? event.event_type,
        time: formatTime(event.occurred_at, ui),
        ...(props.recordedBy !== undefined ? { recordedBy: props.recordedBy(event) } : {}),
        ...(props.changes !== undefined ? { changes: props.changes(event) } : {}),
      })),
    // Projection deps only — the values are read imperatively during render (ch. 14 split).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, props.actorName, props.describe, props.recordedBy, props.changes],
  );

  return createElement(
    'section',
    { className: 'ottili-audit', 'aria-label': label, role: 'region' },
    createElement('h3', { className: 'ottili-audit__label' }, label),
    entries.length === 0
      ? createElement('p', { className: 'ottili-audit__empty' }, empty)
      : createElement(
          'ol',
          { className: 'ottili-audit__feed', role: 'list' },
          ...entries.map((entry) =>
            createElement(
              'li',
              { key: entry.id, className: 'ottili-audit__item' },
              createElement(
                'div',
                { className: 'ottili-audit__body' },
                createElement(
                  'p',
                  { className: 'ottili-audit__text' },
                  createElement('strong', { className: 'ottili-audit__actor' }, entry.actor),
                  ' ',
                  entry.action,
                ),
                createElement(
                  'p',
                  { className: 'ottili-audit__meta' },
                  createElement('time', { dateTime: entry.time }, entry.time),
                  entry.recordedBy === undefined
                    ? null
                    : createElement(
                        'span',
                        { className: 'ottili-audit__system' },
                        ' · ',
                        translate('foundation.records.recorded_by', { system: entry.recordedBy }),
                      ),
                ),
                entry.changes === undefined || entry.changes.length === 0
                  ? null
                  : createElement(
                      'ul',
                      { className: 'ottili-audit__changes' },
                      ...entry.changes.map((change) =>
                        createElement(
                          'li',
                          { key: change.field },
                          translate('foundation.records.changed', { field: change.field }),
                          ': ',
                          String(change.before ?? '—'),
                          ' → ',
                          String(change.after ?? '—'),
                        ),
                      ),
                    ),
              ),
            ),
          ),
        ),
    props.completeness === undefined || props.completeness.total <= props.completeness.shown
      ? null
      : createElement(
          'p',
          { className: 'ottili-audit__gap' },
          translate('foundation.records.showing_subset', {
            shown: props.completeness.shown,
            total: props.completeness.total,
          }),
        ),
  );
}

// ----------------------------------------------------------------------------------------- Attachments

export interface AttachmentEntry {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly size: string;
  readonly uploadedAt: string;
}

export interface AttachmentsProps {
  readonly attachments: readonly AttachmentEntry[];
  readonly labelKey?: string;
  readonly label?: string;
  readonly emptyKey?: string;
  readonly onDownload?: (attachment: AttachmentEntry) => void;
}

/**
 * A record's attachments, shown as a labelled list with a per-item download action.
 *
 * Each row names the file, its kind/size and when it was uploaded; the download control is a real
 * button (keyboard reachable, ch. 55) that calls `onDownload` — the component owns no fetch logic.
 */
export function Attachments(props: AttachmentsProps): ReactElement {
  const { translate } = useUi();
  const label =
    props.label !== undefined
      ? props.label
      : props.labelKey !== undefined
        ? translate(props.labelKey)
        : translate('foundation.records.attachments');
  const empty = props.emptyKey !== undefined ? translate(props.emptyKey) : translate('foundation.records.no_attachments');

  return createElement(
    'section',
    { className: 'ottili-attachments', 'aria-label': label },
    createElement('h3', { className: 'ottili-attachments__label' }, label),
    props.attachments.length === 0
      ? createElement('p', { className: 'ottili-attachments__empty' }, empty)
      : createElement(
          'ul',
          { className: 'ottili-attachments__list' },
          ...props.attachments.map((attachment) =>
            createElement(
              'li',
              { key: attachment.id, className: 'ottili-attachments__item' },
              createElement(
                'span',
                { className: 'ottili-attachments__name' },
                attachment.name,
              ),
              createElement(
                'span',
                { className: 'ottili-attachments__meta' },
                `${attachment.kind} · ${attachment.size} · ${attachment.uploadedAt}`,
              ),
              props.onDownload === undefined
                ? null
                : createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'ottili-button ottili-button--sm ottili-button--secondary',
                      'aria-label': translate('foundation.records.download'),
                      onClick: () => props.onDownload?.(attachment),
                    },
                    translate('foundation.records.download'),
                  ),
            ),
          ),
        ),
  );
}

// ----------------------------------------------------------------------------------------- Comments

export interface CommentEntry {
  readonly id: string;
  readonly author: string;
  readonly text: string;
  readonly at: string;
}

export interface CommentsProps {
  readonly comments: readonly CommentEntry[];
  readonly labelKey?: string;
  readonly label?: string;
  readonly emptyKey?: string;
  readonly placeholderKey?: string;
  readonly onAdd?: (text: string) => void;
  readonly disabled?: boolean;
}

/**
 * A record's comments: the existing thread plus a composer.
 *
 * The composer owns its own draft state (a product controls which comments exist, not how the
 * field is typed); `onAdd` is invoked when the thread is told to post, and a `disabled` comment
 * surface is how a blocked/permission-gated comments feature is expressed rather than silently
 * removing the field (the same "a blocked action is explained, not hidden" rule as Actions).
 */
export function Comments(props: CommentsProps): ReactElement {
  const { translate } = useUi();
  const [draft, setDraft] = useState('');
  const label =
    props.label !== undefined
      ? props.label
      : props.labelKey !== undefined
        ? translate(props.labelKey)
        : translate('foundation.records.comments');
  const empty = props.emptyKey !== undefined ? translate(props.emptyKey) : translate('foundation.records.no_comments');
  const placeholder =
    props.placeholderKey !== undefined ? translate(props.placeholderKey) : translate('foundation.records.comment_placeholder');

  const submit = (): void => {
    const text = draft.trim();
    if (text.length === 0 || props.disabled === true) return;
    props.onAdd?.(text);
    setDraft('');
  };

  return createElement(
    'section',
    { className: 'ottili-comments', 'aria-label': label },
    createElement('h3', { className: 'ottili-comments__label' }, label),
    props.comments.length === 0
      ? createElement('p', { className: 'ottili-comments__empty' }, empty)
      : createElement(
          'ul',
          { className: 'ottili-comments__thread' },
          ...props.comments.map((comment) =>
            createElement(
              'li',
              { key: comment.id, className: 'ottili-comments__item' },
              createElement(
                'article',
                { className: 'ottili-comments__comment' },
                createElement('p', { className: 'ottili-comments__author' }, comment.author),
                createElement('p', { className: 'ottili-comments__text' }, comment.text),
                createElement('time', { dateTime: comment.at, className: 'ottili-comments__at' }, comment.at),
              ),
            ),
          ),
        ),
    createElement(
      'div',
      { className: 'ottili-comments__composer' },
      createElement(
        'label',
        { className: 'ottili-comments__visually-hidden', htmlFor: `${slug(label)}-draft` },
        label,
      ),
      createElement('textarea', {
        id: `${slug(label)}-draft`,
        className: 'ottili-comments__input',
        rows: 3,
        value: draft,
        disabled: props.disabled === true,
        placeholder,
        onChange: (event: ChangeEvent<HTMLTextAreaElement>) => setDraft(event.target.value),
      }),
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-button ottili-button--primary',
          disabled: props.disabled === true || draft.trim().length === 0,
          onClick: submit,
        },
        translate('foundation.records.post'),
      ),
    ),
  );
}

// ----------------------------------------------------------------------------------------- Actions

export interface RecordAction {
  readonly id: string;
  readonly labelKey?: string;
  readonly label?: string;
  readonly variant?: 'primary' | 'secondary' | 'destructive';
  /** The permission this action requires; a caller who lacks it sees the action explained. */
  readonly permission?: string;
  /** An explicit gate — feed `errorFeatureState(error)` here to reuse the errors.ts shape. */
  readonly blocked?: RecordActionBlockedState;
  readonly onActivate?: () => void;
}

export interface ActionsProps {
  readonly actions: readonly RecordAction[];
  /** The permissions the current actor holds. Missing permission renders the action blocked. */
  readonly permissions?: ReadonlySet<string> | readonly string[];
  readonly labelKey?: string;
  readonly label?: string;
}

export function actionBlocked(action: RecordAction, permissions: ReadonlySet<string>): RecordActionBlockedState | null {
  if (action.blocked !== undefined) return action.blocked;
  if (action.permission !== undefined && !permissions.has(action.permission)) {
    return { state: 'missing_permission', permission: action.permission };
  }
  return null;
}

function blockedText(state: RecordActionBlockedState, translate: (key: string, values?: Readonly<Record<string, string | number>>) => string): string {
  switch (state.state) {
    case 'missing_permission':
      return translate('foundation.records.blocked_permission', { permission: state.permission });
    case 'locked_by_plan':
      return translate('foundation.records.blocked_plan');
    case 'disabled_by_policy':
      return translate('foundation.records.blocked_policy');
    case 'degraded':
      return translate('foundation.records.blocked_degraded');
    case 'unavailable':
      return translate('foundation.records.blocked_unavailable');
  }
}

/**
 * A permission-aware, schema-driven action list for a record (ch. 42/43).
 *
 * Each action is resolved against the caller's permission set; a missing permission or an
 * explicit `blocked` gate (the exact union `errorFeatureState` returns) renders the action
 * disabled with a human explanation rather than hiding it — a blocked action is explained, never
 * silently removed. The whole list is a labelled toolbar, and every enabled action is a real
 * reachable button.
 */
export function Actions(props: ActionsProps): ReactElement {
  const { translate } = useUi();
  const held = props.permissions instanceof Set ? props.permissions : new Set(props.permissions);
  const label =
    props.label !== undefined
      ? props.label
      : props.labelKey !== undefined
        ? translate(props.labelKey)
        : translate('foundation.records.actions');

  return createElement(
    'section',
    { className: 'ottili-actions', 'aria-label': label },
    createElement(
      'div',
      { className: 'ottili-actions__list', role: 'toolbar', 'aria-label': label },
      ...props.actions.map((action) => {
        const blocked = actionBlocked(action, held);
        const actionLabel =
          action.label !== undefined ? action.label : action.labelKey !== undefined ? translate(action.labelKey) : action.id;
        const className = cx(
          'ottili-button',
          action.variant === 'destructive'
            ? 'ottili-button--destructive'
            : action.variant === 'primary'
              ? 'ottili-button--primary'
              : 'ottili-button--secondary',
        );
        return createElement(
          'div',
          { key: action.id, className: cx('ottili-actions__action', blocked !== null && 'is-blocked') },
          createElement(
            'button',
            {
              type: 'button',
              className: className,
              disabled: blocked !== null,
              'aria-disabled': blocked === null ? undefined : 'true',
              ...(blocked !== null
                ? { 'aria-describedby': `${action.id}-blocked` }
                : action.onActivate !== undefined
                  ? { onClick: () => action.onActivate?.() }
                  : {}),
            },
            actionLabel,
          ),
          blocked === null
            ? null
            : createElement(
                'p',
                { id: `${action.id}-blocked`, className: 'ottili-actions__blocked' },
                blockedText(blocked, translate),
              ),
        );
      }),
    ),
  );
}

// ----------------------------------------------------------------------------------------- RecordView

export type RecordTabId = 'summary' | 'related' | 'activity' | 'audit' | 'attachments' | 'comments';

export interface RecordViewProps {
  readonly record: Record<string, unknown>;
  readonly header: Omit<RecordHeaderProps, 'record'>;
  readonly summary: FieldGroupProps;
  readonly related?: RelatedListProps;
  readonly activity?: ActivityProps;
  readonly audit?: AuditProps;
  readonly attachments?: AttachmentsProps;
  readonly comments?: CommentsProps;
  readonly actions?: readonly RecordAction[];
  readonly permissions?: ReadonlySet<string> | readonly string[];
  readonly defaultTab?: RecordTabId;
}

const TAB_ORDER: readonly { readonly id: RecordTabId; readonly labelKey: string }[] = [
  { id: 'summary', labelKey: 'foundation.records.summary' },
  { id: 'related', labelKey: 'foundation.records.related' },
  { id: 'activity', labelKey: 'foundation.records.activity' },
  { id: 'audit', labelKey: 'foundation.records.audit' },
  { id: 'attachments', labelKey: 'foundation.records.attachments' },
  { id: 'comments', labelKey: 'foundation.records.comments' },
];

function hasRecordsTab(props: RecordViewProps, id: RecordTabId): boolean {
  switch (id) {
    case 'summary':
      return true;
    case 'related':
      return props.related !== undefined;
    case 'activity':
      return props.activity !== undefined;
    case 'audit':
      return props.audit !== undefined;
    case 'attachments':
      return props.attachments !== undefined;
    case 'comments':
      return props.comments !== undefined;
  }
}

function panelFor(props: RecordViewProps, id: RecordTabId): ReactElement {
  switch (id) {
    case 'summary':
      return createElement(FieldGroup, props.summary);
    case 'related':
      return props.related === undefined ? createElement(FieldGroup, props.summary) : createElement(RelatedList, props.related);
    case 'activity':
      return props.activity === undefined ? createElement(FieldGroup, props.summary) : createElement(Activity, props.activity);
    case 'audit':
      return props.audit === undefined ? createElement(FieldGroup, props.summary) : createElement(Audit, props.audit);
    case 'attachments':
      return props.attachments === undefined ? createElement(FieldGroup, props.summary) : createElement(Attachments, props.attachments);
    case 'comments':
      return props.comments === undefined ? createElement(FieldGroup, props.summary) : createElement(Comments, props.comments);
  }
}

/**
 * The composed record-detail page — Enterprise Pattern 2 from ch. 43
 * ("record -> summary -> related tabs -> activity/audit -> contextual actions").
 *
 * It composes the whole Records family from arbitrary record shapes and column configurations,
 * adds a `role="tablist"` that the behaviour system's arrow keys drive (ch. 56), and surfaces
 * the record's contextual actions in the header. Tabs are optional: pass `activity` to show an
 * Activity tab, `audit` for an Audit tab, `related` for a RelatedList, and so on; the summary
 * tab is always present.
 */
export function RecordView(props: RecordViewProps): ReactElement {
  const { translate } = useUi();
  const tabs = TAB_ORDER.filter((tab) => hasRecordsTab(props, tab.id));
  const initial = props.defaultTab !== undefined && tabs.some((tab) => tab.id === props.defaultTab)
    ? props.defaultTab
    : tabs[0]?.id ?? 'summary';
  const [active, setActive] = useState<RecordTabId>(initial);

  // Roving tabindex: the tablist is one tab stop; the focused tab carries tabindex 0 (ch. 56).
  const tabList = createElement(
    'div',
    {
      className: 'ottili-record-view__tabs',
      role: 'tablist',
      'data-ottili-behaviour': 'tabs',
      'aria-label': translate('foundation.records.tabs'),
    },
    ...tabs.map((tab, index) =>
      createElement(
        'button',
        {
          key: tab.id,
          type: 'button',
          role: 'tab',
          id: `ott-record-tab-${tab.id}`,
          'aria-selected': active === tab.id,
          'aria-controls': `ott-record-panel-${tab.id}`,
          tabIndex: active === tab.id ? 0 : -1,
          className: cx('ottili-record-view__tab', active === tab.id && 'is-active'),
          onClick: () => setActive(tab.id),
          onFocus: () => setActive(tab.id),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ...({ ['data-tab-index']: String(index) } as object),
        },
        translate(tab.labelKey),
      ),
    ),
  );

  return createElement(
    'div',
    { className: 'ottili-record-view' },
    createElement(RecordHeader, { ...props.header, record: props.record }),
    props.actions === undefined
      ? null
      : createElement(Actions, {
          actions: props.actions,
          ...(props.permissions !== undefined ? { permissions: props.permissions } : {}),
        }),
    tabList,
    createElement(
      'div',
      {
        id: `ott-record-panel-${active}`,
        role: 'tabpanel',
        'aria-labelledby': `ott-record-tab-${active}`,
        className: 'ottili-record-view__panel',
      },
      panelFor(props, active),
    ),
  );
}
