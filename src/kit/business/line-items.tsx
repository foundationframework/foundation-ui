// The Ottili kit — Business: the lines of a quote, an order or an invoice. It types like a
// spreadsheet: Tab goes across, Enter goes down, the last line is always a new one. A line is saved
// when it is left, and every sum on the screen comes from the server.
import { useEffect, useId, useReducer, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';

import { Button, cx, IconButton, MenuItem, Popover } from '../components.js';
import { useBeforeUnload, useNavGuard, useRouter } from '../core.js';
import { isNumeric } from './field-text.js';
import { FieldInput, FieldValue } from './fields.js';
import { checkFields } from './form-logic.js';
import { LeaveDialog } from './form.js';
import { word } from './labels.js';
import { afterSave, CLEAN, fillIn, isClean, toSend, typeInto, type LineDraft } from './line-logic.js';
import type { Field, Row } from './registry.js';
import { failedWith, useBusiness, type SaveResult } from './source.js';
import { formatMinor } from './values.js';
import { say } from './words.js';

type Maybe<T> = T | undefined;

export interface LineTotal {
  readonly id: string;
  readonly label: string;
  /** Minor units, from the server. Null while there is none. */
  readonly value: number | null;
  /** The one that counts: what the customer pays. */
  readonly strong?: Maybe<boolean>;
}

export interface LineItemsProps {
  /** What the table is called: "Items". */
  readonly label: string;
  /** The columns. A `readOnly` one is calculated by the server, an `after_create` one is typed in a new line only. */
  readonly fields: readonly Field[];
  readonly rows: readonly Row[];
  /** The lines after a change. The product shows them and fetches the new totals. */
  readonly onRows: (rows: readonly Row[]) => void;
  readonly totals?: Maybe<readonly LineTotal[]>;
  /** The currency of the document. Leave it out for lines without money. */
  readonly currency?: Maybe<string>;
  /** False when the document is issued or the person may only read. */
  readonly editable: boolean;
  /** Lines that wait to be filled in, as on a count sheet: an empty cell shows its frame. */
  readonly sheet?: Maybe<boolean>;
  /** What a new line starts with: quantity one, the usual tax. */
  readonly initial?: Maybe<Row>;
  readonly onCreate: (values: Row) => Promise<SaveResult>;
  readonly onUpdate: (row: Row, changes: Row) => Promise<SaveResult>;
  /** Null when the line is gone. Leave it out where saved lines stay, as on a count sheet. */
  readonly onRemove?: Maybe<(row: Row) => Promise<SaveResult | null>>;
  /** Changes the order; the answer is all lines. */
  readonly onMove?: Maybe<(row: Row, to: number) => Promise<readonly Row[]>>;
  /** What a chosen record brings along: description, unit, price and tax of an article. */
  readonly onPick?: Maybe<(field: Field, id: string) => Promise<Row>>;
}

interface State {
  readonly drafts: Readonly<Record<string, LineDraft>>;
  /** New lines the server does not have yet, in order. */
  readonly fresh: readonly string[];
  /** The empty line at the end. */
  readonly blank: string;
}

export function LineItems(props: LineItemsProps): ReactElement {
  const { label: name, fields, rows, totals, currency, editable, initial } = props;
  const { source, registry } = useBusiness();
  const router = useRouter();
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const state = useRef<State>({ drafts: {}, fresh: [], blank: 'new-1' });
  const count = useRef(1);
  // A saved line keeps the key it was typed under, or the cursor would fall out of it.
  const keys = useRef(new Map<string, string>());
  const now = useRef({ props, rows });
  now.current = { props, rows };
  const table = useRef<HTMLTableElement>(null);
  const own = useId();
  /** Articles whose description and price are still on their way: the line waits for them. */
  const picks = useRef(new Map<string, Promise<void>>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [leaving, setLeaving] = useState<string | null>(null);

  const change = (next: Partial<State>): void => {
    state.current = { ...state.current, ...next };
    draw();
  };
  const keyOf = (row: Row): string => keys.current.get(String(row['id'])) ?? String(row['id']);
  const rowOf = (key: string): Maybe<Row> => now.current.rows.find((row) => keyOf(row) === key);
  const draftOf = (key: string): LineDraft => state.current.drafts[key] ?? CLEAN;
  const setDraft = (key: string, draft: LineDraft | null): void => {
    const drafts = { ...state.current.drafts };
    if (draft === null) delete drafts[key];
    else drafts[key] = draft;
    change({ drafts });
  };
  const setRows = (next: readonly Row[]): void => {
    now.current = { ...now.current, rows: next };
    now.current.props.onRows(next);
  };
  const money: Row = currency === undefined ? {} : { currency };
  const base = (key: string): Row => rowOf(key) ?? { ...money, ...initial };

  const edit = (key: string, field: Field, changes: Row, problem: string | null): void => {
    const { blank, fresh } = state.current;
    if (key === blank) {
      count.current += 1;
      change({ fresh: [...fresh, blank], blank: `new-${count.current}` });
    }
    setDraft(key, typeInto(draftOf(key), base(key), changes, field.id, problem));
    const picked = changes[field.id];
    if (field.type !== 'reference' || typeof picked !== 'string' || props.onPick === undefined) return;
    const pick: Promise<void> = props.onPick(field, picked).then(
      (brought) => {
        // Another article may have been chosen in the meantime.
        if ({ ...base(key), ...draftOf(key).changes }[field.id] === picked) setDraft(key, fillIn(draftOf(key), base(key), brought, field.id));
      },
      () => undefined, // The line can be filled in by hand.
    ).finally(() => {
      if (picks.current.get(key) === pick) picks.current.delete(key);
    });
    picks.current.set(key, pick);
  };

  /** One after the other: every line changes the sum of the same document. */
  const enqueue = (job: () => Promise<void>): void => {
    queue.current = queue.current.then(job, job);
  };

  const save = (key: string): void => {
    const draft = draftOf(key);
    const pick = picks.current.get(key);
    if (pick !== undefined) {
      setDraft(key, { ...draft, saving: true });
      void pick.then(() => save(key));
      return;
    }
    if (isClean(draft)) {
      const { fresh } = state.current;
      if (fresh.includes(key) && rowOf(key) === undefined) change({ fresh: fresh.filter((other) => other !== key) });
      if (state.current.drafts[key] !== undefined) setDraft(key, null);
      return;
    }
    if (Object.keys(draft.typed).length > 0) {
      setDraft(key, { ...draft, saving: false });
      return;
    }
    const errors = checkFields(fields.filter((field) => field.readOnly !== true), { ...base(key), ...draft.changes });
    if (Object.keys(errors).length > 0) {
      setDraft(key, { ...draft, errors, saving: false });
      return;
    }
    setDraft(key, { ...draft, saving: true, message: null, errors: {} });
    enqueue(async () => {
      const { changes } = draftOf(key);
      const row = rowOf(key);
      if (Object.keys(changes).length === 0) {
        setDraft(key, null);
        return;
      }
      const act = now.current.props;
      const result = await (row === undefined ? act.onCreate({ ...act.initial, ...toSend(fields, changes) }) : act.onUpdate(row, toSend(fields, changes))).catch(failedWith);
      const current = draftOf(key);
      if (result.ok) {
        keys.current.set(String(result.row['id']), key);
        const after = afterSave(current, changes);
        setDraft(key, isClean(after) ? null : after);
        change({ fresh: state.current.fresh.filter((other) => other !== key) });
        setRows(row === undefined ? [...now.current.rows, result.row] : now.current.rows.map((other) => (keyOf(other) === key ? { ...other, ...result.row } : other)));
      } else if (result.kind === 'conflict') {
        setRows(now.current.rows.map((other) => (keyOf(other) === key ? result.latest : other)));
        setDraft(key, { ...current, saving: false, message: word('lineChanged') });
      } else if (result.kind === 'invalid') {
        setDraft(key, { ...current, saving: false, errors: result.fields, message: result.message ?? (Object.keys(result.fields).some((id) => fields.some((field) => field.id === id)) ? null : word('checkFields')) });
      } else setDraft(key, { ...current, saving: false, message: result.message });
    });
  };

  const remove = (key: string): void => {
    if (rowOf(key) === undefined && !draftOf(key).saving) {
      change({ fresh: state.current.fresh.filter((other) => other !== key) });
      setDraft(key, null);
      return;
    }
    setDraft(key, { ...draftOf(key), saving: true, message: null });
    enqueue(async () => {
      // A line that was just being saved has its number by now, or it never got one.
      const row = rowOf(key);
      const act = now.current.props.onRemove;
      const result = row === undefined || act === undefined ? null : await act(row).catch(failedWith);
      if (result === null || result.ok) {
        setDraft(key, null);
        change({ fresh: state.current.fresh.filter((other) => other !== key) });
        setRows(now.current.rows.filter((other) => keyOf(other) !== key));
      } else if (result.kind === 'conflict') {
        setRows(now.current.rows.map((other) => (keyOf(other) === key ? result.latest : other)));
        setDraft(key, { ...draftOf(key), saving: false, message: word('lineChanged') });
      } else setDraft(key, { ...draftOf(key), saving: false, message: result.message ?? word('saveFailed') });
    });
  };

  const move = (key: string, by: number): void => {
    enqueue(async () => {
      const { rows: current, props: act } = now.current;
      const from = current.findIndex((row) => keyOf(row) === key);
      const row = current[from];
      if (row === undefined || act.onMove === undefined || current[from + by] === undefined) return;
      try {
        const cursor = document.activeElement;
        setRows(await act.onMove(row, from + by));
        // A line that changes its place drops the cursor.
        requestAnimationFrame(() => {
          if (cursor instanceof HTMLElement && cursor.isConnected && table.current?.contains(cursor) === true) cursor.focus();
        });
      } catch (error) {
        const failed = failedWith(error);
        if (!failed.ok && failed.kind === 'failed') setDraft(key, { ...draftOf(key), message: failed.message });
      }
    });
  };

  // ---------------------------------------------------------------- the table

  const { drafts, fresh, blank } = state.current;
  const lines = [...rows.map(keyOf), ...fresh.filter((key) => rowOf(key) === undefined), ...(editable ? [blank] : [])];
  const open = Object.values(drafts);
  const saving = open.some((draft) => draft.saving);
  const stuck = open.filter((draft) => !draft.saving && (draft.message !== null || Object.keys(draft.errors).length > 0 || Object.keys(draft.typed).length > 0)).length;
  const dirty = open.some((draft) => draft.saving || !isClean(draft));
  useBeforeUnload(dirty);
  useNavGuard(dirty, (to) => {
    setLeaving(to);
    return true;
  });
  useEffect(() => {
    // Went through while the question was on the screen: nothing is lost, so go.
    if (leaving === null || dirty) return;
    setLeaving(null);
    router.go(leaving);
  }, [dirty, leaving, router]);

  const focus = (line: number, column: number): boolean => {
    const cell = table.current?.querySelector<HTMLElement>(`[data-line-cell="${line}:${column}"]`);
    const control = cell?.querySelector<HTMLElement>('input, select, textarea, button');
    if (control === null || control === undefined) return false;
    control.focus();
    if (control instanceof HTMLInputElement) control.select();
    return true;
  };
  /** As in a spreadsheet: the click that enters a cell marks what is in it, the next one sets the cursor. */
  const entered = useRef<EventTarget | null>(null);
  const onClick = ({ target }: { readonly target: EventTarget }): void => {
    if (target === entered.current && target instanceof HTMLInputElement && target.type === 'text' && target.selectionStart === target.selectionEnd) target.select();
    entered.current = null;
  };
  const onKey = (event: KeyboardEvent<HTMLTableElement>): void => {
    const target = event.target as HTMLElement;
    const at = target.closest<HTMLElement>('[data-line-cell]')?.dataset['lineCell']?.split(':').map(Number);
    if (event.defaultPrevented || at === undefined || target instanceof HTMLButtonElement) return;
    const [line = 0, column = 0] = at;
    const down = event.key === 'ArrowDown' || (event.key === 'Enter' && !event.shiftKey);
    const up = event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey);
    const key = lines[line];
    if ((!down && !up) || key === undefined || (target instanceof HTMLSelectElement && event.key !== 'Enter')) return;
    if (event.altKey && event.key !== 'Enter') {
      event.preventDefault();
      if (props.onMove !== undefined) move(key, down ? 1 : -1);
      return;
    }
    event.preventDefault();
    // Down from a finished new line starts the next one at its beginning.
    const next = line + (down ? 1 : -1);
    if (!focus(next, event.key === 'Enter' && down && lines[next] === blank ? 0 : column)) save(key);
  };

  const tools = editable && (props.onRemove !== undefined || props.onMove !== undefined || fresh.length > 0);
  const columns = fields.length + (tools ? 1 : 0);
  return (
    <div className={cx('ok-lines', props.sheet === true && 'ok-lines--sheet')}>
      <table className="ok-lines__table" ref={table} aria-label={name} onKeyDown={onKey} onFocus={(event) => { entered.current = event.target; }} onClick={onClick}>
        <thead>
          <tr>
            {fields.map((field) => <th key={field.id} scope="col" className={cx(`ok-lines__col--${field.type}`, isNumeric(field) && 'ok-num')}>{say(field.label)}</th>)}
            {tools ? <th className="ok-lines__tools"><span className="ok-visually-hidden">{word('lineTools')}</span></th> : null}
          </tr>
        </thead>
        {lines.length === 0 ? <tbody><tr><td colSpan={columns} className="ok-lines__none">{word('noLines')}</td></tr></tbody> : null}
        {lines.map((key, line) => {
          const draft = drafts[key] ?? CLEAN;
          const saved = rowOf(key);
          const values = key === blank ? money : { ...base(key), ...draft.changes };
          const problems = { ...draft.errors, ...draft.typed };
          const said = [...new Set([...Object.entries(problems).map(([id, text]) => { const field = fields.find((known) => known.id === id); return field === undefined ? text : `${say(field.label)}: ${text}`; }), ...(draft.message === null || Object.values(problems).includes(draft.message) ? [] : [draft.message])])];
          const noteId = `${own}-${key}`;
          return (
            <tbody
              key={key}
              className={cx('ok-lines__line', key === blank && 'is-blank', said.length > 0 && 'is-wrong')}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) save(key);
              }}
            >
              <tr aria-label={key === blank ? word('newLine') : word('lineNumber', { number: line + 1 })}>
                {fields.map((field, column) => {
                  const text = !editable || field.readOnly === true || (field.readOnly === 'after_create' && saved !== undefined);
                  return (
                  <td key={field.id} data-label={say(field.label)} data-line-cell={`${line}:${column}`} className={cx(`ok-lines__col--${field.type}`, isNumeric(field) && 'ok-num', text && 'is-text', field.readOnly === true && 'is-calculated', field.readOnly === true && !isClean(draft) && 'is-old')}>
                    {text ? (key === blank ? null : <FieldValue field={field} row={values} plain />) : (
                      <FieldInput
                        size="sm"
                        field={field}
                        values={values}
                        label={`${say(field.label)}, ${key === blank ? word('newLine') : word('lineNumber', { number: line + 1 })}`}
                        invalid={problems[field.id] !== undefined}
                        describedBy={said.length > 0 ? noteId : undefined}
                        onChange={(changes, problem) => edit(key, field, changes, problem)}
                        lookup={(object, search, signal) => source.lookup(registry.get(object), search, signal)}
                      />
                    )}
                  </td>
                  );
                })}
                {tools ? (
                  <td className="ok-lines__tools">
                    {key === blank || (props.onRemove === undefined && saved !== undefined && props.onMove === undefined) ? null : (
                      <Popover align="end" width={200} label={word('lineTools')} trigger={({ open: shown, toggle }) => <IconButton size="sm" icon="more" label={`${word('lineTools')}, ${word('lineNumber', { number: line + 1 })}`} aria-haspopup="menu" aria-expanded={shown} onClick={toggle} />}>
                        {({ close }) => (
                          <div role="menu" aria-label={word('lineTools')}>
                            {props.onMove === undefined || saved === undefined ? null : (
                              <>
                                <MenuItem icon="arrow-up" disabled={line === 0} onSelect={() => { close(); move(key, -1); }}>{word('lineUp')}</MenuItem>
                                <MenuItem icon="arrow-down" disabled={line >= rows.length - 1} onSelect={() => { close(); move(key, 1); }}>{word('lineDown')}</MenuItem>
                              </>
                            )}
                            {props.onRemove === undefined && saved !== undefined ? null : <MenuItem icon="trash" danger onSelect={() => { close(); remove(key); }}>{word('lineRemove')}</MenuItem>}
                          </div>
                        )}
                      </Popover>
                    )}
                  </td>
                ) : null}
              </tr>
              {said.length === 0 ? null : (
                <tr className="ok-lines__note">
                  <td colSpan={columns} id={noteId}>
                    <span role="alert">{said.join(' ')}</span>
                    {draft.message === null || Object.keys(problems).length > 0 ? null : <Button size="sm" variant="ghost" onClick={() => save(key)}>{word('retry')}</Button>}
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
      {!editable && totals === undefined ? null : <div className="ok-lines__foot">
        {editable ? <p className="ok-lines__state" role="status">{saving ? word('saving') : stuck > 0 ? word('linesOpen', { count: stuck }) : dirty ? '' : rows.length > 0 ? word('linesSaved') : ''}</p> : <span />}
        {totals === undefined ? null : (
          <dl className={cx('ok-lines__totals', (saving || dirty) && 'is-old')} aria-busy={saving || undefined}>
            {totals.map((total) => (
              <div key={total.id} className={cx(total.strong === true && 'is-strong')}>
                <dt>{total.label}</dt>
                <dd>{total.value === null ? '—' : formatMinor(total.value, currency ?? '')}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>}
      <LeaveDialog
        open={leaving !== null && !saving}
        onStay={() => setLeaving(null)}
        onLeave={() => change({ drafts: {}, fresh: [] })}
      />
    </div>
  );
}
