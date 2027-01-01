// The Ottili kit — Business: the form of an object, drawn from the registry. It protects unsaved
// work, puts the server's answers next to the fields they belong to, and when someone else was
// faster it shows both versions instead of overwriting one.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';

import { Alert, Button, ConfirmDialog, cx, Drawer, ErrorState, Field as FieldFrame, Segmented, Skeleton } from '../components.js';
import { IS_MAC, useBeforeUnload, useNavGuard, useRouter } from '../core.js';
import { SimilarNotice } from './duplicates.js';
import { FieldInput, FieldValue, type LookupOption } from './fields.js';
import { changesOf, checkFields, formFields, mergeConflict } from './form-logic.js';
import { word } from './labels.js';
import type { Field, ObjectDefinition, Row } from './registry.js';
import { problemOf, useBusiness, type SaveResult } from './source.js';
import { named, say } from './words.js';
import { firstRefused, useAim } from './use-aim.js';

type Maybe<T> = T | undefined;

const WIDE = (field: Field): boolean => ['longtext', 'address', 'tags', 'boolean'].includes(field.type);

/** Fields in the order and the groups of the registry. Used by forms and by the input of an action. */
export function FieldSet({ object, fields, values, problems, onChange, disabled, onCreate, prefix }: {
  readonly object: Pick<ObjectDefinition, 'groups'>;
  readonly fields: readonly Field[];
  readonly values: Row;
  readonly problems: Readonly<Record<string, string>>;
  readonly onChange: (field: Field, changes: Row, problem: string | null) => void;
  readonly disabled?: Maybe<boolean>;
  readonly onCreate?: Maybe<(field: Field, search: string) => void>;
  readonly prefix: string;
}): ReactElement {
  const { registry, source, can } = useBusiness();
  const lookup = useCallback(
    (to: string, search: string, signal: AbortSignal): Promise<readonly LookupOption[]> => source.lookup(registry.get(to), search, signal),
    [registry, source],
  );
  const kind = useCallback((to: string): string => say(registry.get(to).label.one), [registry]);
  const known = object.groups ?? [];
  const sections = [
    { id: '', label: null, fields: fields.filter((field) => !known.some((group) => group.id === field.group)) },
    ...known.map((group) => ({ id: group.id, label: say(group.label), fields: fields.filter((field) => field.group === group.id) })),
  ].filter((section) => section.fields.length > 0);
  const control = (field: Field): ReactElement => {
    // A switch carries its own label, so its frame has none.
    const label = say(field.label);
    const creatable = field.type === 'reference' && field.creatable === true && onCreate !== undefined ? registry.find(field.to) : null;
    const mayCreate = creatable?.permissions.create !== undefined && can(creatable.permissions.create);
    return (
      <FieldFrame key={field.id} className={cx(WIDE(field) && 'ok-form__wide')} label={field.type === 'boolean' ? undefined : label} htmlFor={`${prefix}-${field.id}`} required={field.required} error={problems[field.id] ?? null} hint={field.help === undefined ? undefined : say(field.help)}>
        <FieldInput
          id={`${prefix}-${field.id}`}
          field={field.type === 'record' ? { ...field, to: field.to.filter((to) => can(registry.get(to).permissions.read)) } : field}
          label={label}
          values={values}
          invalid={problems[field.id] !== undefined}
          disabled={disabled}
          lookup={lookup}
          kind={kind}
          onCreate={mayCreate ? (_object, search) => onCreate?.(field, search) : undefined}
          onChange={(changes, problem) => onChange(field, changes, problem)}
        />
      </FieldFrame>
    );
  };
  return (
    <>
      {sections.map((section) =>
        section.label === null ? (
          <div key="" className="ok-form__grid">{section.fields.map(control)}</div>
        ) : (
          <fieldset key={section.id} className="ok-form__group">
            <legend className="ok-form__legend">{section.label}</legend>
            <div className="ok-form__grid">{section.fields.map(control)}</div>
          </fieldset>
        ),
      )}
    </>
  );
}

export interface RecordFormProps {
  readonly object: ObjectDefinition;
  /** The record to change; leave it out to create one. */
  readonly row?: Maybe<Row>;
  /** First values of a new record: whatever is already known must not be typed again. */
  readonly initial?: Maybe<Row>;
  readonly onSaved: (row: Row) => void;
  readonly onCancel: () => void;
  readonly onDirty?: Maybe<(dirty: boolean) => void>;
  /** Inside a drawer that asks for itself before it closes. */
  readonly nested?: Maybe<boolean>;
  /** Saves in place of the source, for values that are no record of the registry. `row` is null for the first time. */
  readonly save?: Maybe<(row: Row | null, changes: Row) => Promise<SaveResult>>;
}

interface Clash {
  readonly latest: Row;
  readonly theirs: readonly string[];
  readonly clashes: readonly string[];
  readonly choice: Readonly<Record<string, 'mine' | 'theirs'>>;
}

export function RecordForm({ object, row, initial: given, onSaved, onCancel, onDirty, nested, save }: RecordFormProps): ReactElement {
  const { can, source } = useBusiness();
  const router = useRouter();
  const prefix = useId();
  const form = useRef<HTMLFormElement>(null);
  const creating = row === undefined;
  const [initial] = useState<Row>(() => (row === undefined ? { ...object.initial?.(), ...given } : {}));
  const [base, setBase] = useState<Row>(() => row ?? {});
  const [values, setValues] = useState<Row>(() => row ?? initial);
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [clash, setClash] = useState<Clash | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [create, setCreate] = useState<{ readonly field: Field & { readonly type: 'reference' }; readonly search: string } | null>(null);

  // Whoever brings its own `save` has asked for the right to it; the object then names none.
  const own = save !== undefined;
  const fields = useMemo(
    () => (own ? formFields({ ...object, permissions: { read: '', create: '', update: '' } }, values, (permission) => permission === '' || can(permission), creating) : formFields(object, values, can, creating)),
    [object, values, can, creating, own],
  );
  // What was given from the start is not the person's work: closing an untouched form asks nothing.
  const start = useMemo(() => (creating ? initial : base), [creating, initial, base]);
  const dirty = Object.keys(changesOf(fields, start, values)).length > 0 || Object.keys(typed).length > 0;
  const guarded = dirty && !saving && nested !== true;
  useBeforeUnload(dirty);
  useNavGuard(guarded, (to) => {
    setLeaving(to);
    return true;
  });
  const tell = useRef(onDirty);
  tell.current = onDirty;
  useEffect(() => tell.current?.(dirty), [dirty]);

  // In a drawer the first thing to do is to type, not to find the first field.
  const first = useRef(nested === true ? fields[0]?.id : undefined);
  useEffect(() => {
    if (first.current === undefined) return undefined;
    const id = window.requestAnimationFrame(() => document.getElementById(`${prefix}-${first.current}`)?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [prefix]);

  const problems = { ...refused, ...typed };
  const { keep, aim } = useAim();
  const finish = (result: SaveResult): void => {
    if (result.ok) {
      onSaved(result.row);
      return;
    }
    setSaving(false);
    if (result.kind === 'conflict') {
      const merge = mergeConflict(fields, base, values, result.latest);
      setClash({ latest: result.latest, theirs: merge.theirs, clashes: merge.clashes, choice: Object.fromEntries(merge.clashes.map((id) => [id, 'mine' as const])) });
      setBase(result.latest);
      setValues(merge.values);
      setMessage(null);
      aim(() => form.current?.querySelector<HTMLElement>('.ok-form__clash'));
    } else if (result.kind === 'invalid') {
      // An answer about a field this form does not show must not disappear.
      const elsewhere = Object.entries(result.fields).filter(([id]) => !fields.some((field) => field.id === id)).map(([, text]) => text);
      setRefused(result.fields);
      setMessage([result.message, ...elsewhere].filter(Boolean).join(' ') || word('checkFields'));
      aim(firstRefused(prefix, fields, result.fields));
    } else {
      setMessage(result.message);
      aim();
    }
  };
  const submit = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    event?.stopPropagation();
    if (saving) return;
    const wrong = { ...checkFields(fields, values), ...typed };
    setRefused(wrong);
    if (Object.keys(wrong).length > 0) {
      setMessage(word('checkFields'));
      aim(firstRefused(prefix, fields, wrong));
      return;
    }
    const chosen: Record<string, unknown> = { ...values };
    for (const id of clash?.clashes ?? []) if (clash?.choice[id] === 'theirs') chosen[id] = clash.latest[id] ?? null;
    const changes = changesOf(fields, creating ? {} : base, chosen);
    if (!creating && Object.keys(changes).length === 0) {
      onSaved(base);
      return;
    }
    setMessage(null);
    keep();
    setSaving(true);
    try {
      finish(save !== undefined ? await save(creating ? null : base, changes) : creating ? await source.create(object, changes) : await source.update(object, base, changes));
    } catch (error) {
      finish({ ok: false, kind: 'failed', message: problemOf(error) });
    }
  };
  /** The record is there already: whoever asked for a new one goes on with that one. */
  const takeOther = async (id: string): Promise<void> => {
    if (saving) return;
    setMessage(null);
    keep();
    setSaving(true);
    try {
      onSaved(await source.read(object, id));
    } catch (error) {
      setSaving(false);
      setMessage(problemOf(error));
      aim();
    }
  };
  const names = (ids: readonly string[]): string =>
    ids.map((id) => object.fields.find((field) => field.id === id)).flatMap((field) => (field === undefined ? [] : [say(field.label)])).join(', ');

  return (
    <>
      <form
        ref={form}
        className="ok-form"
        noValidate
        aria-busy={saving || undefined}
        onSubmit={(event) => void submit(event)}
        onKeyDown={(event) => {
          if ((IS_MAC ? event.metaKey : event.ctrlKey) && (event.key === 's' || event.key === 'Enter')) {
            event.preventDefault();
            event.stopPropagation();
            void submit();
          }
        }}
      >
        {clash === null ? null : (
          <div className="ok-form__clash" tabIndex={-1} role="alert">
            <Alert tone="warning" title={word('conflictTitle')}>
              {clash.theirs.length === 0 ? null : <p>{word('conflictTaken', { fields: names(clash.theirs) })}</p>}
              <p>{word(clash.clashes.length === 0 ? 'conflictNone' : 'conflictChoose')}</p>
            </Alert>
            {clash.clashes.map((id) => {
              const field = object.fields.find((entry) => entry.id === id);
              if (field === undefined) return null;
              return (
                <div key={id} className="ok-form__versions">
                  <span className="ok-form__versions-name">{say(field.label)}</span>
                  <div><span className="ok-form__versions-who">{word('mine')}</span><FieldValue field={field} row={values} /></div>
                  <div><span className="ok-form__versions-who">{word('theirs')}</span><FieldValue field={field} row={clash.latest} /></div>
                  <Segmented size="sm" label={say(field.label)} value={clash.choice[id] ?? 'mine'} onChange={(next) => setClash({ ...clash, choice: { ...clash.choice, [id]: next as 'mine' | 'theirs' } })} options={[{ value: 'mine', label: word('keepMine') }, { value: 'theirs', label: word('takeTheirs') }]} />
                </div>
              );
            })}
          </div>
        )}
        <FieldSet
          object={object}
          fields={fields}
          values={values}
          problems={problems}
          disabled={saving}
          prefix={prefix}
          onCreate={(field, search) => {
            if (field.type === 'reference') setCreate({ field, search });
          }}
          onChange={(field, changes, problem) => {
            setValues((before) => ({ ...before, ...changes }));
            setTyped((before) => {
              const { [field.id]: _gone, ...rest } = before;
              return problem === null ? rest : { ...rest, [field.id]: problem };
            });
            setRefused((before) => {
              const { [field.id]: _gone, ...rest } = before;
              return rest;
            });
          }}
        />
        <div className="ok-form__end">
          {creating && object.duplicates !== undefined ? <SimilarNotice object={object} values={values} disabled={saving} onUse={(id) => void takeOther(id)} /> : null}
          <div className="ok-form__foot">
            <span className="ok-form__message" role="alert">{message}</span>
            <Button type="button" onClick={onCancel} disabled={saving}>{word('cancel')}</Button>
            <Button type="submit" variant="primary" loading={saving}>{word(creating && save === undefined ? 'create' : 'save')}</Button>
          </div>
        </div>
      </form>
      {create === null ? null : (
        <QuickCreate
          to={create.field.to}
          search={create.search}
          onClose={() => setCreate(null)}
          onCreated={(option) => {
            const { field } = create;
            setValues((before) => ({ ...before, [field.id]: option.id, ...(field.labelField === undefined ? {} : { [field.labelField]: option.label }) }));
            setRefused(({ [field.id]: _gone, ...rest }) => rest);
            setCreate(null);
            window.requestAnimationFrame(() => document.getElementById(`${prefix}-${field.id}`)?.focus());
          }}
        />
      )}
      <LeaveDialog
        open={leaving !== null}
        onStay={() => setLeaving(null)}
        onLeave={() => {
          const to = leaving;
          setLeaving(null);
          onCancel();
          // The guard is gone once the form is; only then the move goes through.
          if (to !== null) window.setTimeout(() => router.go(to), 0);
        }}
      />
    </>
  );
}

export function LeaveDialog({ open, onStay, onLeave }: { readonly open: boolean; readonly onStay: () => void; readonly onLeave: () => void }): ReactElement {
  return <ConfirmDialog open={open} onClose={onStay} onConfirm={onLeave} title={word('leaveTitle')} body={word('leaveBody')} confirmLabel={word('leave')} />;
}

/** A form in a drawer that asks before it throws work away. */
export function FormDrawer({ open, title, subtitle, instead, onClose, ...form }: Omit<RecordFormProps, 'onCancel' | 'nested' | 'onDirty'> & {
  readonly open: boolean;
  readonly title?: Maybe<string>;
  readonly subtitle?: Maybe<string>;
  /** Shown in place of the form while its values are not there yet. */
  readonly instead?: Maybe<ReactElement>;
  readonly onClose: () => void;
}): ReactElement {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  // Where the person wants to go: an address, or null for just closing.
  const [asking, setAsking] = useState<{ readonly to: string | null } | null>(null);
  // Whoever is told about the saved record usually goes there at once, before the guard is taken down.
  const saved = useRef(false);
  const close = (): void => {
    if (dirty) setAsking({ to: null });
    else onClose();
  };
  useNavGuard(open && dirty, (to) => {
    if (saved.current) return false;
    setAsking({ to });
    return true;
  });
  const name = title ?? word(form.row === undefined ? 'newOne' : 'editOne', { name: named(form.object.label.one) });
  return (
    <>
      <Drawer open={open} onClose={close} title={name} subtitle={subtitle}>
        {instead !== undefined ? instead : open ? (
          <RecordForm
            {...form}
            nested
            onDirty={(next) => {
              saved.current = false;
              setDirty(next);
            }}
            onCancel={close}
            onSaved={(row) => {
              saved.current = true;
              setDirty(false);
              form.onSaved(row);
            }}
          />
        ) : null}
      </Drawer>
      <LeaveDialog
        open={asking !== null}
        onStay={() => setAsking(null)}
        onLeave={() => {
          const to = asking?.to ?? null;
          setAsking(null);
          setDirty(false);
          onClose();
          if (to !== null) window.setTimeout(() => router.go(to), 0);
        }}
      />
    </>
  );
}

export interface FieldsDrawerProps {
  readonly open: boolean;
  readonly title: string;
  /** What the values are for, in one sentence. */
  readonly subtitle?: Maybe<string>;
  readonly fields: readonly Field[];
  readonly groups?: ObjectDefinition['groups'];
  /** The stored values, or null when nothing was stored yet. */
  readonly load: () => Promise<Row | null>;
  /** What the fields start with when nothing was stored yet. */
  readonly initial?: Maybe<Row>;
  /** `row` is what was read last, null the first time; `changes` are the fields that differ from it. */
  readonly save: (row: Row | null, changes: Row) => Promise<SaveResult>;
  readonly onSaved: (row: Row) => void;
  readonly onClose: () => void;
}

/** Values that are no record of the registry: settings, the details of the own company. The same form,
 *  with the same protection of unsaved work and the same way out of a conflict. */
export function FieldsDrawer({ open, title, subtitle, fields, groups, load, initial, save, onSaved, onClose }: FieldsDrawerProps): ReactElement {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reader = useRef(load);
  reader.current = load;
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    setRow(undefined);
    setProblem(null);
    reader.current().then(
      (found) => { if (current) setRow(found); },
      (error: unknown) => { if (current) setProblem(problemOf(error, 'load')); },
    );
    return () => { current = false; };
  }, [open, round]);
  const object = useMemo<ObjectDefinition>(() => {
    const label = { en: title, de: title };
    return { id: 'values', path: '', label: { one: label, many: label }, title: () => title, fields, ...(groups === undefined ? {} : { groups }), permissions: { read: '' }, views: [{ id: 'all', label, columns: [] }] };
  }, [title, fields, groups]);
  const waiting = row !== undefined ? undefined : problem === null ? <Skeleton height={240} /> : <ErrorState message={problem} onRetry={() => setRound((before) => before + 1)} />;
  return <FormDrawer open={open} title={title} subtitle={subtitle} instead={waiting} object={object} row={row ?? undefined} initial={initial} save={save} onSaved={onSaved} onClose={onClose} />;
}

/** Creates the record a lookup did not find, without leaving the form that needs it. */
function QuickCreate({ to, search, onClose, onCreated }: { readonly to: string; readonly search: string; readonly onClose: () => void; readonly onCreated: (option: LookupOption) => void }): ReactElement {
  const { registry, can } = useBusiness();
  const object = registry.get(to);
  const initial = useMemo(() => {
    const texts = formFields(object, {}, can, true).filter((field) => field.type === 'text');
    const name = texts.find((field) => field.required === true) ?? texts[0];
    return name === undefined || search === '' ? {} : { [name.id]: search };
  }, [object, can, search]);
  return <FormDrawer open object={object} initial={initial} onClose={onClose} onSaved={(row) => onCreated({ id: String(row['id']), label: object.title(row) })} />;
}
