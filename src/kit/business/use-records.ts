// The Ottili kit — Business: the pages of a list, one after the other.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ObjectDefinition, Row } from './registry.js';
import { useBusiness, type ListRequest } from './source.js';

export interface Records {
  /** null until the first answer. While `busy`, the rows still belong to the previous question. */
  readonly rows: readonly Row[] | null;
  readonly total: number | null;
  readonly busy: boolean;
  readonly error: unknown;
  readonly more: 'idle' | 'loading' | 'failed';
  readonly onMore: (() => void) | undefined;
  readonly reload: () => void;
  /** Puts a record that was just saved into its place. */
  readonly put: (row: Row) => void;
}

const PAGE = 100;
interface Loaded { readonly rows: readonly Row[] | null; readonly total: number | null; readonly next: string | null; readonly busy: boolean; readonly error: unknown; readonly more: Records['more'] }

/** `active: false` asks nothing: the board of the same list loads its columns itself. */
export function useRecords(object: ObjectDefinition, request: Omit<ListRequest, 'cursor' | 'limit'>, active = true): Records {
  const { source } = useBusiness();
  const key = JSON.stringify([object.id, request]);
  // The question as a value: a new but equal object must not ask the server again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const asked = useMemo(() => request, [key]);
  const [round, setRound] = useState(0);
  const [state, setState] = useState<Loaded>({ rows: null, total: null, next: null, busy: true, error: null, more: 'idle' });
  const running = useRef<AbortController | null>(null);
  const shown = useRef(object.id);

  useEffect(() => {
    if (!active) return undefined;
    const control = new AbortController();
    running.current = control;
    const other = shown.current !== object.id;
    shown.current = object.id;
    setState((before) => ({ ...before, rows: other || before.error !== null ? null : before.rows, busy: true, error: null, more: 'idle' }));
    source.list(object, { ...asked, cursor: null, limit: PAGE }, control.signal).then(
      (page) => {
        if (!control.signal.aborted) setState({ rows: page.rows, total: page.total ?? null, next: page.next, busy: false, error: null, more: 'idle' });
      },
      (error: unknown) => {
        if (!control.signal.aborted) setState({ rows: null, total: null, next: null, busy: false, error, more: 'idle' });
      },
    );
    return () => control.abort();
  }, [object, asked, source, round, active]);

  const { next } = state;
  const onMore = useCallback(() => {
    const control = running.current;
    if (next === null || control === null || control.signal.aborted) return;
    setState((before) => ({ ...before, more: 'loading' }));
    source.list(object, { ...asked, cursor: next, limit: PAGE }, control.signal).then(
      (page) => {
        if (control.signal.aborted) return;
        setState((before) => {
          // A record that moved between two pages must not appear twice.
          const known = new Set((before.rows ?? []).map((row) => row['id']));
          return { ...before, rows: [...(before.rows ?? []), ...page.rows.filter((row) => !known.has(row['id']))], total: page.total ?? before.total, next: page.next, more: 'idle' };
        });
      },
      () => {
        if (!control.signal.aborted) setState((before) => ({ ...before, more: 'failed' }));
      },
    );
  }, [asked, next, object, source]);

  const reload = useCallback(() => setRound((n) => n + 1), []);
  const put = useCallback((row: Row) => setState((before) => ({ ...before, rows: before.rows?.map((entry) => (entry['id'] === row['id'] ? { ...entry, ...row } : entry)) ?? null })), []);
  return { rows: state.rows, total: state.total, busy: state.busy, error: state.error, more: state.more, onMore: next === null ? undefined : onMore, reload, put };
}
