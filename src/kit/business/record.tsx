// The Ottili kit — Business: one record, complete from its registry entry. The same parts make the
// full page and the panel beside a list, so a record looks the same wherever it is opened.
import { Fragment, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';

import { ApiError } from '../api.js';
import { Button, Card, cx, Drawer, Empty, ErrorState, MenuItem, Popover, Skeleton, StatusDot } from '../components.js';
import { Link, useQueryParam, useRouter } from '../core.js';
import { Timeline } from '../patterns.js';
import { DetailPage } from '../templates.js';
import { useActions } from './actions.js';
import { fieldText, formatMoment, isEmpty, optionOf, type RecordLink } from './field-text.js';
import { FieldValue } from './fields.js';
import { FormDrawer } from './form.js';
import { columnsOf, DataGrid } from './grid.js';
import { word } from './labels.js';
import { mayMerge, MergeDialog, MergedNotice, mergedInto, SimilarRecords, useAfterMerge } from './duplicates.js';
import { NoPermission } from './object-list.js';
import { recordPath } from './paths.js';
import { availableActions, fieldOf, mayEdit, visibleFields, type Field, type ObjectDefinition, type Relation, type Row } from './registry.js';
import { problemOf, useBusiness, type HistoryEntry } from './source.js';
import { useRecords } from './use-records.js';
import { nextSort } from './view-state.js';
import { named, say } from './words.js';

type Maybe<T> = T | undefined;

// ------------------------------------------------------------------ one record from the server

export interface LoadedRecord {
  readonly row: Row | null;
  readonly error: unknown;
  /** Counts up whenever the record may have changed, so that what hangs on it is fetched again. */
  readonly version: number;
  readonly put: (row: Row) => void;
  readonly reload: () => void;
}

export function useRecord(object: ObjectDefinition, id: string | null): LoadedRecord {
  const { source } = useBusiness();
  const [round, setRound] = useState(0);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ readonly of: string | null; readonly row: Row | null; readonly error: unknown }>({ of: null, row: null, error: null });
  const asked = id === null ? null : `${object.id}/${id}`;
  useEffect(() => {
    if (id === null) return undefined;
    const control = new AbortController();
    source.read(object, id, control.signal).then(
      (row) => {
        if (control.signal.aborted) return;
        setState({ of: asked, row, error: null });
        setVersion((n) => n + 1);
      },
      (error: unknown) => {
        if (!control.signal.aborted) setState({ of: asked, row: null, error });
      },
    );
    return () => control.abort();
  }, [asked, id, object, round, source]);
  const put = useCallback((row: Row) => {
    setState((before) => ({ ...before, row: { ...before.row, ...row }, error: null }));
    setVersion((n) => n + 1);
  }, []);
  const reload = useCallback(() => {
    setState((before) => ({ ...before, error: null }));
    setRound((n) => n + 1);
  }, []);
  // Never the previous record under the address of the next one.
  const fresh = state.of === asked;
  return { row: fresh ? state.row : null, error: fresh ? state.error : null, version, put, reload };
}

// ------------------------------------------------------------------ values

/** A value as a person reads it; one that names another record leads there. */
export function RecordValue({ field, row }: { readonly field: Field; readonly row: Row }): ReactElement {
  const { registry, can } = useBusiness();
  const value = row[field.id];
  const link = field.type === 'record' && !isEmpty(value) ? (value as RecordLink) : null;
  const target = field.type === 'reference' ? registry.find(field.to) : link === null ? undefined : registry.find(link.object);
  if (target === undefined || isEmpty(value) || !can(target.permissions.read)) return <FieldValue field={field} row={row} />;
  return <Link className="ok-link" to={recordPath(target, { id: link?.id ?? value })}>{fieldText(field, row)}</Link>;
}

function Facts({ fields, row }: { readonly fields: readonly Field[]; readonly row: Row }): ReactElement {
  return (
    <dl className="ok-facts">
      {fields.map((field) => (
        <div key={field.id} className={cx('ok-facts__fact', (field.type === 'longtext' || field.type === 'address') && 'ok-facts__fact--wide')}>
          <dt>{say(field.label)}</dt>
          <dd><RecordValue field={field} row={row} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** So many empty fields are worth hiding; fewer are quicker read than opened. */
const MANY_EMPTY = 3;

/** All fields by their groups. What stands in the header is not said twice, and many empty fields wait behind a button. */
function Details({ object, row, without }: { readonly object: ObjectDefinition; readonly row: Row; readonly without: readonly string[] }): ReactElement {
  const { can } = useBusiness();
  const seen = visibleFields(object, can);
  // Every amount already says its currency.
  const currencies = seen.flatMap((field) => (field.type === 'money' && 'field' in field.currency ? [field.currency.field] : []));
  const fields = seen.filter((field) => !without.includes(field.id) && !currencies.includes(field.id) && field.when?.(row) !== false);
  const [everything, setEverything] = useState(false);
  const empty = fields.filter((field) => fieldText(field, row) === '');
  const hiding = !everything && empty.length >= MANY_EMPTY;
  const groups = [{ id: undefined as Maybe<string>, label: word('details') }, ...(object.groups ?? []).map((group) => ({ id: group.id as Maybe<string>, label: say(group.label) }))];
  return (
    <>
      {groups.map((group) => {
        const own = fields.filter((field) => field.group === group.id && !(hiding && empty.includes(field)));
        return own.length === 0 ? null : <Card key={group.id ?? ''} as="section" title={group.label}><Facts fields={own} row={row} /></Card>;
      })}
      {empty.length < MANY_EMPTY ? null : (
        <div className="ok-record__empties">
          <Button size="sm" variant="ghost" icon={hiding ? 'chevron-down' : 'chevron-up'} aria-expanded={!hiding} onClick={() => setEverything(hiding)}>{word(hiding ? 'showEmpty' : 'hideEmpty', { count: empty.length })}</Button>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ steps

function Steps({ object, record, compact, onEdit, more }: { readonly object: ObjectDefinition; readonly record: LoadedRecord & { readonly row: Row }; readonly compact?: Maybe<boolean>; readonly onEdit: () => void; readonly more?: ReactNode }): ReactElement {
  const { can, source } = useBusiness();
  const { row } = record;
  const runner = useActions(object, (rows) => {
    if (rows[0] !== undefined) record.put(rows[0]);
  });
  const steps = availableActions(object, row, can, source.allowed?.(object, row));
  const next = steps.filter(({ action }) => action.kind === 'primary');
  const others = steps.filter(({ action }) => action.kind !== 'primary');
  const editable = visibleFields(object, can).some((field) => field.type !== 'status' && mayEdit(object, field, can, false, row));
  const size = compact === true ? 'sm' : undefined;
  const reasons = next.filter(({ blocked }) => blocked !== null);
  const mergeable = mayMerge(object, source, can);
  const [merging, setMerging] = useState(false);
  const merged = useAfterMerge(object, row, record.put);
  // Whoever comes here from an old link reads it; the work goes on at the record that stayed.
  if (mergedInto(object, row) !== null) return <></>;
  return (
    <div className="ok-steps">
      <div className="ok-steps__row">
        {more}
        {others.length === 0 && !mergeable ? null : (
          <Popover align="end" label={word('moreSteps')} width={260} trigger={({ open, toggle }) => <Button size={size} iconRight="chevron-down" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>{word('moreSteps')}</Button>}>
            {({ close }) => (
              <div role="menu" aria-label={word('moreSteps')}>
                {others.map(({ action, blocked }) => (
                  <div key={action.id} role="none">
                    <MenuItem danger={action.kind === 'danger'} disabled={blocked !== null || runner.running !== null} onSelect={() => { close(); runner.start(action, [row]); }}>{say(action.label)}</MenuItem>
                    {blocked === null ? null : <p className="ok-steps__why">{say(blocked)}</p>}
                  </div>
                ))}
                {mergeable ? <MenuItem disabled={runner.running !== null} onSelect={() => { close(); setMerging(true); }}>{word('mergeStep')}</MenuItem> : null}
              </div>
            )}
          </Popover>
        )}
        {editable ? <Button size={size} icon="edit" onClick={onEdit}>{word('edit')}</Button> : null}
        {next.map(({ action, blocked }, index) => (
          <Button key={action.id} size={size} variant={index === next.length - 1 ? 'primary' : 'default'} disabled={blocked !== null || (runner.running !== null && runner.running !== action.id)} loading={runner.running === action.id} onClick={() => runner.start(action, [row])}>{say(action.label)}</Button>
        ))}
      </div>
      {reasons.map(({ action, blocked }) => (blocked === null ? null : <p key={action.id} className="ok-steps__why">{say(blocked)}</p>))}
      {runner.dialog}
      {merging ? <MergeDialog object={object} row={row} onClose={() => setMerging(false)} onMerged={(kept) => { setMerging(false); merged(kept); }} /> : null}
    </div>
  );
}

// ------------------------------------------------------------------ history

const ONE_PAGE = { entries: null as readonly HistoryEntry[] | null, next: null as string | null, busy: true, failed: false };
export function RecordHistory({ object, row, version }: { readonly object: ObjectDefinition; readonly row: Row; readonly version?: Maybe<number> }): ReactElement | null {
  const { source, registry } = useBusiness();
  const [state, setState] = useState(ONE_PAGE);
  const id = String(row['id']);
  const latest = useRef(row);
  latest.current = row;
  const running = useRef<AbortController | null>(null);
  const load = useCallback((cursor: string | null): void => {
    if (source.history === undefined) return;
    running.current?.abort();
    const control = new AbortController();
    running.current = control;
    setState((before) => ({ ...before, busy: true, failed: false }));
    source.history(object, latest.current, cursor, control.signal).then(
      (page) => {
        if (!control.signal.aborted) setState((before) => ({ entries: cursor === null ? page.entries : [...(before.entries ?? []), ...page.entries], next: page.next, busy: false, failed: false }));
      },
      () => {
        if (!control.signal.aborted) setState((before) => ({ ...before, busy: false, failed: true }));
      },
    );
  }, [object, source]);
  useEffect(() => {
    load(null);
    return () => running.current?.abort();
  }, [id, load, version]);
  if (source.history === undefined) return null;
  const { entries, next, busy, failed } = state;
  return (
    <Card as="section" title={word('history')}>
      {failed && entries === null ? (
        <ErrorState compact message={word('historyFailed')} onRetry={() => load(null)} />
      ) : (
        <Timeline
          label={word('history')}
          loading={busy && entries === null}
          empty={<p className="ok-faint">{word('noHistory')}</p>}
          entries={(entries ?? []).map((entry) => {
            const about = entry.record === undefined ? undefined : registry.find(entry.record.object);
            return {
              id: entry.id,
              title: entry.text,
              when: formatMoment(entry.at),
              at: entry.at,
              icon: entry.icon,
              tone: entry.tone,
              meta: entry.who ?? undefined,
              detail: entry.record === undefined && !entry.detail ? undefined : (
                <>
                  {entry.record === undefined ? null : about === undefined ? entry.record.label : <Link className="ok-link" to={recordPath(about, { id: entry.record.id })}>{entry.record.label}</Link>}
                  {entry.detail ? <p className="ok-prewrap">{entry.detail}</p> : null}
                </>
              ),
            };
          })}
        />
      )}
      {next === null || entries === null ? null : <Button size="sm" variant="ghost" loading={busy} onClick={() => load(next)}>{failed ? word('retry') : word('older')}</Button>}
    </Card>
  );
}

// ------------------------------------------------------------------ related records

/** The records that point to this one. A click looks at them beside the page, without leaving it. */
export function RelatedRecords({ of, parent, relation, version, onChanged }: { /** The object `parent` belongs to; needed where records of several kinds are pointed to. */ readonly of?: Maybe<ObjectDefinition>; readonly parent: Row; readonly relation: Relation; readonly version?: Maybe<number>; readonly onChanged?: Maybe<() => void> }): ReactElement {
  const { registry, can, source } = useBusiness();
  const router = useRouter();
  const object = registry.get(relation.to);
  const view = object.views[0];
  const [sort, setSort] = useState(view.sort ?? null);
  const id = String(parent['id']);
  const records = useRecords(object, { search: '', filters: [], sort, relation: { by: relation.by, id, of: of?.id } });
  const [creating, setCreating] = useState(false);
  const [looking, setLooking] = useState<string | null>(null);
  const { reload } = records;
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    reload();
  }, [reload, version]);
  const mayCreate = object.permissions.create !== undefined && can(object.permissions.create);
  const by = fieldOf(object, relation.by);
  // The new record already points here, with the name, so nothing is chosen a second time.
  const from = registry.find(by?.type === 'reference' ? by.to : '');
  const initial: Row = by?.type === 'record' && of !== undefined ? { [relation.by]: { object: of.id, id, label: of.title(parent) } satisfies RecordLink } : { [relation.by]: parent['id'], ...(by?.type === 'reference' && by.labelField !== undefined && from !== undefined ? { [by.labelField]: from.title(parent) } : {}) };
  const button = mayCreate ? <Button size="sm" icon="plus" onClick={() => setCreating(true)}>{word('newOne', { name: named(object.label.one) })}</Button> : undefined;
  return (
    <Card as="section" title={say(relation.label)} actions={records.rows !== null && records.rows.length > 0 ? button : undefined} flush>
      <DataGrid
        label={say(relation.label)}
        maxHeight={360}
        columns={columnsOf(object, view.columns.filter((column) => column !== relation.by), can, () => false)}
        rows={records.rows}
        total={records.total}
        busy={records.busy && records.rows !== null}
        sort={sort}
        onSort={(field) => setSort(nextSort(sort, field))}
        href={(row) => recordPath(object, row)}
        onOpen={(row) => setLooking(String(row['id']))}
        more={records.more}
        onMore={records.onMore}
        error={records.error === null ? null : <ErrorState compact title={word('listFailed', { name: say(object.label.many) })} message={problemOf(records.error, 'load')} onRetry={records.reload} />}
        empty={<Empty compact icon={object.icon ?? 'inbox'} title={word('noneYet', { name: named(object.label.many) })} actions={button} />}
      />
      <RecordPanel object={object.id} id={looking} onClose={() => setLooking(null)} onChanged={(row) => { records.put(row); onChanged?.(); }} />
      <FormDrawer open={creating} object={object} initial={initial} onClose={() => setCreating(false)} onSaved={(row) => { setCreating(false); onChanged?.(); if (relation.stay === true) reload(); else router.go(recordPath(object, row)); }} />
    </Card>
  );
}

// ------------------------------------------------------------------ the page and the panel

function Unavailable({ object, record, onBack }: { readonly object: ObjectDefinition; readonly record: LoadedRecord; readonly onBack?: Maybe<() => void> }): ReactElement {
  const status = record.error instanceof ApiError ? record.error.status : null;
  if (status === 403) return <NoPermission object={object} />;
  if (status === 404) return <Empty icon={object.icon ?? 'search'} title={word('recordGone')} body={word('recordGoneBody')} actions={onBack === undefined ? undefined : <Button onClick={onBack}>{word('toList')}</Button>} />;
  return <ErrorState error={record.error instanceof Error ? record.error : null} title={word('recordFailed')} message={problemOf(record.error, 'load')} onRetry={record.reload} />;
}

function StatusOf({ object, row }: { readonly object: ObjectDefinition; readonly row: Row }): ReactElement | null {
  const field = object.status === undefined ? undefined : fieldOf(object, object.status);
  if (field === undefined || isEmpty(row[field.id])) return null;
  return <StatusDot tone={optionOf(field, row[field.id])?.tone ?? 'neutral'}>{fieldText(field, row)}</StatusDot>;
}

/** What stands under the title. While nothing of it is known there is no strip of dashes: the fields stay with the details. */
const headFacts = (object: ObjectDefinition, can: (permission: string) => boolean, row: Row): readonly Field[] => {
  const fields = visibleFields(object, can).filter((field) => field.when?.(row) !== false);
  const facts = (object.facts ?? []).flatMap((id) => fields.find((field) => field.id === id) ?? []);
  return facts.some((field) => fieldText(field, row) !== '') ? facts : [];
};

/** What a screen registered under a tab's `slot` gets. */
export interface SlotContext {
  readonly object: ObjectDefinition;
  readonly row: Row;
  readonly version: number;
  readonly put: (row: Row) => void;
  readonly reload: () => void;
}
export type Slots = Readonly<Record<string, (context: SlotContext) => ReactNode>>;

export interface ObjectRecordProps {
  /** The id of the object in the registry. */
  readonly object: string;
  readonly id: string;
  /** The special screens of this object, by the `slot` their tab names. `overview` stands above the details, over the whole width. */
  readonly slots?: Maybe<Slots>;
  /** More beside the record, above its history. */
  readonly side?: Maybe<(context: SlotContext) => ReactNode>;
  /** More buttons before the steps: print, copy. */
  readonly actions?: Maybe<(context: SlotContext) => ReactNode>;
}

export function ObjectRecord(props: ObjectRecordProps): ReactElement {
  const { registry, can } = useBusiness();
  const object = registry.get(props.object);
  return can(object.permissions.read) ? <Page key={`${object.id}/${props.id}`} {...props} definition={object} /> : <NoPermission object={object} />;
}

function Page({ definition: object, id, slots, side, actions }: ObjectRecordProps & { readonly definition: ObjectDefinition }): ReactElement {
  const { registry, can, source } = useBusiness();
  const router = useRouter();
  const record = useRecord(object, id);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useQueryParam('tab', 'overview');
  const { row, version, put, reload } = record;
  const merged = useAfterMerge(object, row, put);
  const title = row === null ? null : object.title(row);
  useEffect(() => {
    if (title !== null) document.title = title;
  }, [title]);
  if (record.error !== null) return <Unavailable object={object} record={record} onBack={() => router.go(object.path)} />;
  if (row === null) return <RecordSkeleton />;

  const context: SlotContext = { object, row, version, put, reload };
  const successor = mergedInto(object, row);
  const reachable = (relation: Relation): boolean => {
    const target = registry.find(relation.to);
    return target !== undefined && can(target.permissions.read) && (relation.permission === undefined || can(relation.permission));
  };
  const relations = (object.relations ?? []).filter(reachable);
  const declared = (object.tabs ?? []).filter((entry) => entry.permission === undefined || can(entry.permission));
  // A relation without a tab of its own gets one: that is how an app's objects appear.
  const tabs = successor !== null ? [] : [ // everything moved over
    ...declared.flatMap((entry) => {
      if ('slot' in entry) return slots?.[entry.slot] === undefined ? [] : [{ id: entry.id, label: say(entry.label), show: () => slots[entry.slot]?.(context) }];
      const relation = relations.find((known) => known.id === entry.relation);
      return relation === undefined ? [] : [{ id: entry.id, label: say(entry.label), show: () => <RelatedRecords of={object} parent={row} relation={relation} version={version} onChanged={reload} /> }];
    }),
    ...relations.filter((relation) => !(object.tabs ?? []).some((entry) => 'relation' in entry && entry.relation === relation.id)).map((relation) => ({ id: relation.id, label: say(relation.label), show: () => <RelatedRecords of={object} parent={row} relation={relation} version={version} onChanged={reload} /> })),
  ];
  const shown = tabs.find((entry) => entry.id === tab);
  const facts = headFacts(object, can, row);
  const beside = side?.(context) ?? null;
  return (
    <>
      <DetailPage
        breadcrumbs={[{ label: say(object.label.many), to: object.path }, { label: title ?? '' }]}
        title={title}
        status={<StatusOf object={object} row={row} />}
        subtitle={object.subtitle?.(row) ?? undefined}
        actions={<Steps object={object} record={{ ...record, row }} onEdit={() => setEditing(true)} more={actions?.(context)} />}
        facts={facts.length === 0 ? undefined : <Facts fields={facts} row={row} />}
        tabs={tabs.length === 0 ? undefined : { value: shown?.id ?? 'overview', onChange: setTab, items: [{ value: 'overview', label: word('overview') }, ...tabs.map((entry) => ({ value: entry.id, label: entry.label }))] }}
        wide={successor !== null ? <MergedNotice object={object} id={successor} /> : shown === undefined ? slots?.['overview']?.(context) : undefined}
        side={shown !== undefined || (source.history === undefined && beside === null && object.duplicates === undefined) ? undefined : <>{beside}{object.duplicates === undefined ? null : <SimilarRecords object={object} row={row} version={version} onMerged={merged} />}<RecordHistory object={object} row={row} version={version} /></>}
      >
        {shown === undefined ? <Details object={object} row={row} without={[...facts.map((field) => field.id), object.status ?? '']} /> : <Fragment key={shown.id}>{shown.show()}</Fragment>}
      </DetailPage>
      <FormDrawer open={editing} object={object} row={row} onClose={() => setEditing(false)} onSaved={(next) => { setEditing(false); put(next); }} />
    </>
  );
}

function RecordSkeleton(): ReactElement {
  return (
    <div className="ok-record" aria-busy="true">
      <Skeleton width="30%" height={14} />
      <Skeleton width="45%" height={26} />
      <Skeleton width="100%" height={72} />
      <Skeleton width="100%" height={220} />
    </div>
  );
}

/** A quick look: the facts, the next steps and the history, without leaving the page. */
export function RecordPanel({ object: name, id, onClose, onChanged }: { readonly object: string; readonly id: string | null; readonly onClose: () => void; readonly onChanged?: Maybe<(row: Row) => void> }): ReactElement {
  const { registry, can } = useBusiness();
  const router = useRouter();
  const object = registry.get(name);
  const record = useRecord(object, id);
  const [editing, setEditing] = useState(false);
  const { row, version } = record;
  const put = (next: Row): void => {
    record.put(next);
    onChanged?.(next);
  };
  const facts = row === null ? [] : headFacts(object, can, row);
  return (
    <>
      <Drawer
        open={id !== null}
        onClose={onClose}
        title={row === null ? say(object.label.one) : object.title(row)}
        subtitle={row === null ? undefined : (object.subtitle?.(row) ?? undefined)}
        size="lg"
        actions={row === null ? undefined : <Button size="sm" iconRight="arrow-right" onClick={() => router.go(recordPath(object, row))}>{word('openRecord')}</Button>}
      >
        {record.error !== null ? <Unavailable object={object} record={record} /> : row === null ? <RecordSkeleton /> : (
          <div className="ok-stack">
            <div className="ok-panel-head"><StatusOf object={object} row={row} /><Steps compact object={object} record={{ ...record, row, put }} onEdit={() => setEditing(true)} /></div>
            {mergedInto(object, row) === null ? null : <MergedNotice object={object} id={mergedInto(object, row) ?? ''} />}
            {facts.length === 0 ? null : <Facts fields={facts} row={row} />}
            <Details object={object} row={row} without={[...facts.map((field) => field.id), object.status ?? '']} />
            <RecordHistory object={object} row={row} version={version} />
          </div>
        )}
      </Drawer>
      {row === null ? null : <FormDrawer open={editing} object={object} row={row} onClose={() => setEditing(false)} onSaved={(next) => { setEditing(false); put(next); }} />}
    </>
  );
}
