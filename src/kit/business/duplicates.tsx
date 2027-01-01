// The Ottili kit — Business: the same thing entered twice. A form names what is already there while
// the new record is typed, a record names the ones that look like it, and two of them become one
// after a person has seen both next to each other.
import { useCallback, useEffect, useId, useState, type FormEvent, type ReactElement } from 'react';

import { Alert, Button, Card, Checkbox, cx, Field as FieldFrame, Modal, Skeleton } from '../components.js';
import { Link, useRouter, useToast } from '../core.js';
import { FieldValue, LookupInput, type LookupOption } from './fields.js';
import { fieldText } from './field-text.js';
import { word } from './labels.js';
import { recordPath } from './paths.js';
import { visibleFields, type Can, type Duplicates, type ObjectDefinition, type Row } from './registry.js';
import { problemOf, useBusiness, type BusinessSource, type Similar } from './source.js';
import { named, say } from './words.js';

/** Long enough that nobody is asked about half a word. */
const PAUSE_MS = 450;
const SHORTEST = 3;

const NONE: readonly Similar[] = [];

export const mayMerge = (object: ObjectDefinition, source: BusinessSource, can: Can): boolean =>
  object.duplicates !== undefined && source.merge !== undefined && can(object.duplicates.permissions.merge);

/** Where a record went that was merged into another one, or null. */
export const mergedInto = (object: ObjectDefinition, row: Row): string | null => object.duplicates?.mergedInto(row) ?? null;

/** What is already there and looks like `values`. A search that fails says nothing: it is a help, not a step. */
function useSimilar(object: ObjectDefinition, values: Row, active: boolean, version?: number): readonly Similar[] {
  const { can, source } = useBusiness();
  const rule: Duplicates | undefined = active ? object.duplicates : undefined;
  const allowed = rule !== undefined && source.similar !== undefined && can(rule.permissions.find);
  const typed = Object.fromEntries((rule?.by ?? []).flatMap((id) => {
    const value = values[id];
    return typeof value === 'string' && value.trim().length >= SHORTEST ? [[id, value.trim()]] : [];
  }));
  const asked = allowed && Object.keys(typed).length > 0 ? JSON.stringify({ id: values['id'], ...typed }) : null;
  const [found, setFound] = useState<readonly Similar[]>(NONE);
  useEffect(() => {
    if (asked === null) {
      setFound(NONE);
      return undefined;
    }
    const control = new AbortController();
    const timer = window.setTimeout(() => {
      source.similar?.(object, JSON.parse(asked) as Row, control.signal).then(
        (answer) => { if (!control.signal.aborted) setFound(answer); },
        () => { if (!control.signal.aborted) setFound(NONE); },
      );
    }, PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
      control.abort();
    };
  }, [asked, object, source, version]);
  return asked === null ? NONE : found;
}

function SimilarLine({ entry, children }: { readonly entry: Similar; readonly children?: ReactElement }): ReactElement {
  const more = [entry.hint, entry.why].filter(Boolean).join(' · ');
  return (
    <div className="ok-similar__text">
      {children ?? <strong>{entry.label}</strong>}
      {more === '' ? null : <span className="ok-similar__hint">{more}</span>}
    </div>
  );
}

/** Above the button that would create the record: here it is decided whether a second one is needed. */
export function SimilarNotice({ object, values, disabled, onUse }: {
  readonly object: ObjectDefinition;
  readonly values: Row;
  readonly disabled: boolean;
  /** Take the record that is there instead of creating one. */
  readonly onUse: (id: string) => void;
}): ReactElement {
  const found = useSimilar(object, values, true);
  return (
    <div role="status">
      {found.length === 0 ? null : (
        <Alert tone="warning" title={word('similarThere')}>
          <ul className="ok-similar">
            {found.map((entry) => (
              <li key={entry.id}>
                <SimilarLine entry={entry} />
                <Button type="button" size="sm" disabled={disabled} aria-label={`${word('useInstead')}: ${entry.label}`} onClick={() => onUse(entry.id)}>{word('useInstead')}</Button>
              </li>
            ))}
          </ul>
        </Alert>
      )}
    </div>
  );
}

/** Beside a record: the ones that look like it. Nothing found needs no box that says so. */
export function SimilarRecords({ object, row, version, onMerged }: { readonly object: ObjectDefinition; readonly row: Row; readonly version?: number; readonly onMerged: (kept: Row) => void }): ReactElement | null {
  const { can, source } = useBusiness();
  const found = useSimilar(object, row, mergedInto(object, row) === null, version);
  const [comparing, setComparing] = useState<string | null>(null);
  if (found.length === 0 && comparing === null) return null;
  return (
    <Card as="section" title={word('similar', { name: named(object.label.many) })}>
      <ul className="ok-similar">
        {found.map((entry) => (
          <li key={entry.id}>
            <SimilarLine entry={entry}><Link className="ok-link" to={recordPath(object, { id: entry.id })}>{entry.label}</Link></SimilarLine>
            {mayMerge(object, source, can) ? <Button size="sm" aria-label={`${word('compare')}: ${entry.label}`} onClick={() => setComparing(entry.id)}>{word('compare')}</Button> : null}
          </li>
        ))}
      </ul>
      {comparing === null ? null : <MergeDialog object={object} row={row} other={comparing} onClose={() => setComparing(null)} onMerged={(kept) => { setComparing(null); onMerged(kept); }} />}
    </Card>
  );
}

/** Said on the page of a record that is no longer in use, with the way to the one that is. */
export function MergedNotice({ object, id }: { readonly object: ObjectDefinition; readonly id: string }): ReactElement {
  const { source } = useBusiness();
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    const control = new AbortController();
    // Without a name the way there is still open.
    source.read(object, id, control.signal).then((row) => { if (!control.signal.aborted) setTitle(object.title(row)); }, () => undefined);
    return () => control.abort();
  }, [object, id, source]);
  return (
    <Alert tone="info" title={word('mergedAway')}>
      <Link className="ok-link" to={recordPath(object, { id })}>{title ?? word('openRecord')}</Link>
    </Alert>
  );
}

/**
 * Two records side by side. The person chooses which one stays; what it does not say itself is taken
 * from the other one where the registry says so, and the table shows the result before it happens.
 */
export function MergeDialog({ object, row, other: given, onClose, onMerged }: {
  readonly object: ObjectDefinition;
  readonly row: Row;
  /** The id of the second record; without it the dialog asks for one. */
  readonly other?: string | undefined;
  readonly onClose: () => void;
  readonly onMerged: (kept: Row) => void;
}): ReactElement {
  const { can, source } = useBusiness();
  const toast = useToast();
  const prefix = useId();
  const own = String(row['id']);
  const [chosen, setChosen] = useState<LookupOption | null>(given === undefined ? null : { id: given, label: '' });
  const [other, setOther] = useState<Row | null>(null);
  const [keep, setKeep] = useState<'own' | 'other'>('own');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wanted = chosen?.id ?? null;
  useEffect(() => {
    setOther(null);
    setMessage(null);
    if (wanted === null) return undefined;
    const control = new AbortController();
    source.read(object, wanted, control.signal).then(
      (found) => { if (!control.signal.aborted) setOther(found); },
      (error: unknown) => { if (!control.signal.aborted) setMessage(problemOf(error, 'load')); },
    );
    return () => control.abort();
  }, [object, source, wanted]);
  const load = useCallback(
    async (search: string, signal: AbortSignal) => (await source.lookup(object, search, signal)).filter((option) => option.id !== own),
    [object, source, own],
  );

  const kept = keep === 'own' ? row : other;
  const gone = keep === 'own' ? other : row;
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy || kept === null || gone === null || source.merge === undefined) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await source.merge(object, kept, gone);
      if (result.ok) {
        toast([word('mergeDone'), object.duplicates === undefined ? '' : say(object.duplicates.moves)].filter(Boolean).join(' '), { tone: 'success' });
        onMerged(result.row);
        return;
      }
      setMessage(result.kind === 'conflict' ? word('changedMeanwhile') : result.kind === 'invalid' ? [result.message, ...Object.values(result.fields)].filter(Boolean).join(' ') : result.message);
    } catch (error) {
      setMessage(problemOf(error));
    }
    setBusy(false);
  };

  const fields = other === null ? [] : visibleFields(object, can).filter((field) => fieldText(field, row) !== '' || fieldText(field, other) !== '');
  const fills = object.duplicates?.fills ?? [];
  const sides = [{ id: 'own' as const, row }, ...(other === null ? [] : [{ id: 'other' as const, row: other }])];
  return (
    <Modal
      open size="lg"
      onClose={busy ? () => undefined : onClose}
      title={word('mergeTitle', { name: named(object.label.many) })}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>{word('cancel')}</Button>
          <Button type="submit" form={prefix} variant="danger" disabled={other === null} loading={busy}>{word('merge')}</Button>
        </>
      }
    >
      <form id={prefix} className="ok-merge" onSubmit={(event) => void submit(event)}>
        {given !== undefined ? null : (
          <FieldFrame label={word('mergeWith')} htmlFor={`${prefix}-other`}>
            <LookupInput id={`${prefix}-other`} label={word('mergeWith')} value={chosen} load={load} onChange={setChosen} disabled={busy} autoFocus />
          </FieldFrame>
        )}
        {wanted !== null && other === null && message === null ? <Skeleton width="100%" height={180} /> : null}
        {other === null ? null : (
          <>
            <table className="ok-merge__table">
              <caption className="ok-visually-hidden">{word('mergeChoose')}</caption>
              <thead>
                <tr>
                  <td />
                  {sides.map((side) => (
                    <th key={side.id} scope="col">
                      <Checkbox type="radio" name={`${prefix}-keep`} checked={keep === side.id} disabled={busy} onChange={() => setKeep(side.id)} title={object.title(side.row)} description={word(keep === side.id ? 'stays' : 'goes')} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fields.map((field) => {
                  const taken = kept !== null && fieldText(field, kept) === '' && fills.includes(field.id);
                  return (
                    <tr key={field.id}>
                      <th scope="row">{say(field.label)}</th>
                      {sides.map((side) => {
                        const remains = side.id === keep || taken || fieldText(field, side.row) === fieldText(field, kept ?? {});
                        return <td key={side.id} data-label={object.title(side.row)} className={cx(!remains && 'is-lost')}><FieldValue field={field} row={side.row} />{taken && side.id !== keep ? <span className="ok-similar__hint">{word('takenOver')}</span> : null}</td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="ok-merge__note">{[object.duplicates === undefined ? '' : say(object.duplicates.moves), word('mergeFinal')].filter(Boolean).join(' ')}</p>
          </>
        )}
        {message === null ? null : <p className="ok-form__message" role="alert">{message}</p>}
      </form>
    </Modal>
  );
}

/** After a merge the person stands on the record that stayed. */
export function useAfterMerge(object: ObjectDefinition, row: Row | null, put: (row: Row) => void): (kept: Row) => void {
  const router = useRouter();
  return (kept) => {
    if (kept['id'] === row?.['id']) put(kept);
    else router.go(recordPath(object, kept));
  };
}
