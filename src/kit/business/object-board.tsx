// The Ottili kit — Business: the records of a list as cards in the columns they move through. It asks
// the same question as the list, once per column, so a full column does not hide the next one.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';

import { Board } from '../board.js';
import { Button, ErrorState, Skeleton } from '../components.js';
import { useToast } from '../core.js';
import { currencyOf, fieldText, isEmpty } from './field-text.js';
import { FieldValue } from './fields.js';
import { word } from './labels.js';
import { recordPath } from './paths.js';
import { fieldOf, type Field, type ObjectDefinition, type Row } from './registry.js';
import { problemOf, useBusiness, type BoardLane, type ListRequest } from './source.js';
import { formatCount, formatMinor } from './values.js';
import { say } from './words.js';

const PAGE = 100;

interface Lane {
  readonly rows: readonly Row[] | null;
  readonly next: string | null;
  readonly total: number | null;
  readonly busy: boolean;
  readonly failed: boolean;
}
type Lanes = Readonly<Record<string, Lane>>;
const WAITING: Lane = { rows: null, next: null, total: null, busy: true, failed: false };
const idOf = (row: Row): string => String(row['id']);

export interface ObjectBoardProps {
  readonly object: ObjectDefinition;
  /** Search, filters and order, as for the list. */
  readonly request: Omit<ListRequest, 'cursor' | 'limit' | 'column'>;
  /** What a card says; the name of the record always stands first. */
  readonly fields: readonly Field[];
  /** Shown instead of the columns when there is no card at all. */
  readonly empty: ReactNode;
}

export function ObjectBoard({ object, request, fields, empty }: ObjectBoardProps): ReactElement {
  const { source, can } = useBusiness();
  const toast = useToast();
  const [stages, setStages] = useState<readonly BoardLane[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [lanes, setLanes] = useState<Lanes>({});
  const [round, setRound] = useState(0);
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set());
  const running = useRef<AbortController | null>(null);
  const key = JSON.stringify([object.id, request]);
  // The question as a value: a new but equal object must not ask the server again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const asked = useMemo(() => request, [key]);

  const load = useCallback(async (lane: string, cursor: string | null, control: AbortController): Promise<void> => {
    setLanes((before) => ({ ...before, [lane]: { ...(before[lane] ?? WAITING), busy: true, failed: false } }));
    try {
      const page = await source.list(object, { ...asked, column: lane, cursor, limit: PAGE }, control.signal);
      if (control.signal.aborted) return;
      setLanes((before) => {
        const old = cursor === null ? [] : (before[lane]?.rows ?? []);
        const known = new Set(old.map(idOf));
        return { ...before, [lane]: { rows: [...old, ...page.rows.filter((row) => !known.has(idOf(row)))], next: page.next, total: page.total ?? null, busy: false, failed: false } };
      });
    } catch {
      if (!control.signal.aborted) setLanes((before) => ({ ...before, [lane]: { ...(before[lane] ?? WAITING), busy: false, failed: true } }));
    }
  }, [asked, object, source]);

  useEffect(() => {
    const control = new AbortController();
    running.current = control;
    setError(null);
    source.board?.lanes(object, control.signal).then(
      (found) => {
        if (control.signal.aborted) return;
        setStages(found);
        for (const { id } of found) void load(id, null, control);
      },
      (problem: unknown) => {
        if (!control.signal.aborted) setError(problem);
      },
    );
    return () => control.abort();
  }, [load, object, round, source]);

  const again = (lane: string, cursor: string | null): void => {
    if (running.current !== null) void load(lane, cursor, running.current);
  };
  const place = (row: Row, lane: string): void => setLanes((before) => Object.fromEntries(Object.entries(before).map(([id, own]) => {
    const had = own.rows?.some((entry) => idOf(entry) === idOf(row)) === true;
    const total = own.total === null ? null : own.total + Number(id === lane) - Number(had);
    if (id !== lane) return [id, had ? { ...own, total, rows: own.rows?.filter((entry) => idOf(entry) !== idOf(row)) ?? null } : own];
    return [id, { ...own, total, rows: had ? (own.rows ?? []).map((entry) => (idOf(entry) === idOf(row) ? row : entry)) : [row, ...(own.rows ?? [])] }];
  })));

  const laneOf = useMemo(() => new Map(Object.entries(lanes).flatMap(([id, lane]) => (lane.rows ?? []).map((row) => [idOf(row), id] as const))), [lanes]);
  const move = async (row: Row, to: string): Promise<void> => {
    const from = laneOf.get(idOf(row));
    if (from === undefined || from === to || source.board === undefined || moving.has(idOf(row))) return;
    setMoving((before) => new Set(before).add(idOf(row)));
    // The card follows the hand at once; what the server says decides where it stays.
    place(row, to);
    try {
      const result = await source.board.move(object, row, to);
      if (result.ok) place(result.row, to);
      else {
        place(row, from);
        toast(result.kind === 'conflict' ? word('boardReloaded') : [result.message, ...(result.kind === 'invalid' ? Object.values(result.fields) : [])].filter(Boolean).join(' '), { tone: 'danger' });
        if (result.kind === 'conflict') setRound((n) => n + 1);
      }
    } catch (problem) {
      place(row, from);
      toast(problemOf(problem), { tone: 'danger' });
    } finally {
      setMoving((before) => new Set([...before].filter((id) => id !== idOf(row))));
    }
  };

  const many = say(object.label.many);
  if (error !== null) return <ErrorState title={word('listFailed', { name: many })} message={problemOf(error, 'load')} onRetry={() => setRound((n) => n + 1)} />;
  if (stages === null) return <div aria-busy="true"><Skeleton height={320} /></div>;
  const shown = stages.filter((stage) => stage.closed !== true || (lanes[stage.id]?.rows?.length ?? 0) > 0);
  const cards = Object.values(lanes).flatMap((lane) => lane.rows ?? []);
  if (cards.length === 0 && stages.every((stage) => lanes[stage.id]?.busy === false && lanes[stage.id]?.failed === false)) return <>{empty}</>;

  const money = object.board?.sum === undefined ? undefined : fieldOf(object, object.board.sum);
  /** Only a column that is here completely has a sum; one currency is never added to another. */
  const sumOf = (lane: Lane): string | null => {
    if (money === undefined || lane.rows === null || lane.next !== null) return null;
    const sums = new Map<string, number>();
    for (const row of lane.rows) if (!isEmpty(row[money.id])) sums.set(currencyOf(money, row), (sums.get(currencyOf(money, row)) ?? 0) + Number(row[money.id]));
    return sums.size === 0 ? null : [...sums].map(([currency, amount]) => formatMinor(amount, currency)).join(' · ');
  };
  return (
    <Board
      label={many}
      ranked={false}
      columns={shown.map((stage) => {
        const lane = lanes[stage.id] ?? WAITING;
        const here = lane.rows?.length ?? 0;
        return {
          id: stage.id, title: stage.label, closed: stage.closed, loading: lane.busy,
          count: lane.total !== null ? formatCount(lane.total) : `${formatCount(here)}${lane.next === null ? '' : '+'}`,
          // An empty line where there is no sum, so that the cards of all columns start at one height.
          note: money === undefined ? null : (sumOf(lane) ?? '\u00a0'),
          foot: lane.failed ? (
            <><p className="ok-field__error" role="alert">{word('boardFailed')}</p><Button size="sm" block onClick={() => again(stage.id, here === 0 ? null : lane.next)}>{word('boardAgain')}</Button></>
          ) : lane.next === null ? null : <Button size="sm" variant="ghost" block loading={lane.busy} onClick={() => again(stage.id, lane.next)}>{word('boardMore')}</Button>,
        };
      })}
      cards={cards}
      cardKey={idOf}
      cardTitle={(row) => object.title(row)}
      columnOf={(row) => laneOf.get(idOf(row)) ?? ''}
      cardHref={(row) => recordPath(object, row)}
      movable={(row) => !moving.has(idOf(row))}
      onMove={object.board !== undefined && can(object.board.permission) ? ({ key: id, column }) => {
        const row = cards.find((entry) => idOf(entry) === id);
        if (row !== undefined) void move(row, column);
      } : undefined}
      renderCard={(row) => <BoardCard object={object} row={row} fields={fields} />}
    />
  );
}

/** The name, then what the view chose, as far as there is something to say. */
function BoardCard({ object, row, fields }: { readonly object: ObjectDefinition; readonly row: Row; readonly fields: readonly Field[] }): ReactElement {
  const title = object.title(row);
  return (
    <span className="ok-card-facts">
      <span className="ok-card-facts__title">{title}</span>
      {fields.filter((field) => fieldText(field, row) !== '' && fieldText(field, row) !== title).map((field) => (
        <span key={field.id} className="ok-card-facts__fact">
          <span className={['date', 'datetime', 'boolean', 'number'].includes(field.type) ? undefined : 'ok-visually-hidden'}>{say(field.label)}: </span>
          <FieldValue field={field} row={row} plain />
        </span>
      ))}
    </span>
  );
}
