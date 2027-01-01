// The Ottili kit — Business: running a step of the owning module, on one record or on many. A step
// that needs something asks for it first; one that cannot be undone asks whether it should happen.
import { useId, useState, type FormEvent, type ReactElement } from 'react';

import { Button, Modal } from '../components.js';
import { useToast } from '../core.js';
import { FieldSet } from './form.js';
import { checkFields } from './form-logic.js';
import { word } from './labels.js';
import type { Action, ObjectDefinition, Row } from './registry.js';
import { problemOf, useBusiness, type SaveResult } from './source.js';
import { say } from './words.js';
import { firstRefused, useAim } from './use-aim.js';

export interface ActionRunner {
  readonly start: (action: Action, rows: readonly Row[]) => void;
  readonly running: string | null;
  readonly dialog: ReactElement | null;
}

const reasonOf = (result: SaveResult): string | null => {
  if (result.ok) return null;
  if (result.kind === 'conflict') return word('changedMeanwhile');
  if (result.kind === 'invalid') return [result.message, ...Object.values(result.fields)].filter(Boolean).join(' ') || word('checkFields');
  return result.message;
};

/** `onDone` gets the records as they are afterwards; the ones that failed are left out. */
export function useActions(object: ObjectDefinition, onDone: (rows: readonly Row[], action: Action) => void): ActionRunner {
  const { source } = useBusiness();
  const toast = useToast();
  const [open, setOpen] = useState<{ readonly action: Action; readonly rows: readonly Row[] } | null>(null);
  const [running, setRunning] = useState<string | null>(null);

  /** Returns what the dialog has to show, or null when it can close. */
  const run = async (action: Action, rows: readonly Row[], input: Row): Promise<SaveResult | null> => {
    setRunning(action.id);
    const done: Row[] = [];
    let refused: SaveResult | null = null;
    let failed = 0;
    // One after the other: each record is its own decision of the server, and none hides another.
    for (const row of rows) {
      let result: SaveResult;
      try {
        result = await source.run(object, action, row, input);
      } catch (error) {
        result = { ok: false, kind: 'failed', message: problemOf(error) };
      }
      if (result.ok) done.push(result.row);
      else {
        failed += 1;
        refused ??= result;
      }
    }
    setRunning(null);
    const name = say(action.label);
    if (done.length > 0) onDone(done, action);
    if (rows.length === 1) {
      if (refused === null) toast(action.done === undefined ? word('done', { action: name }) : say(action.done), { tone: 'success' });
      return refused;
    }
    if (refused === null) toast(word('bulkDone', { action: name, count: done.length }), { tone: 'success' });
    else toast(word('bulkPartly', { action: name, count: done.length, failed }), { tone: 'danger', detail: reasonOf(refused) ?? undefined });
    return null;
  };

  const start = (action: Action, rows: readonly Row[]): void => {
    if (running !== null || rows.length === 0) return;
    if (action.input !== undefined || action.confirm !== undefined) {
      setOpen({ action, rows });
      return;
    }
    void run(action, rows, {}).then((refused) => {
      const reason = refused === null ? null : reasonOf(refused);
      if (reason !== null) toast(reason, { tone: 'danger' });
    });
  };
  const dialog = open === null ? null : <ActionDialog key={open.action.id} object={object} {...open} onClose={() => setOpen(null)} run={(input) => run(open.action, open.rows, input)} />;
  return { start, running, dialog };
}

function ActionDialog({ object, action, rows, run, onClose }: {
  readonly object: ObjectDefinition;
  readonly action: Action;
  readonly rows: readonly Row[];
  readonly run: (input: Row) => Promise<SaveResult | null>;
  readonly onClose: () => void;
}): ReactElement {
  const prefix = useId();
  const input = action.input ?? [];
  // What the record already says is the proposal: nobody types it a second time.
  const [values, setValues] = useState<Row>(() => (rows.length === 1 && rows[0] !== undefined ? { ...rows[0], ...action.proposal?.(rows[0]) } : {}));
  const [problems, setProblems] = useState<Readonly<Record<string, string>>>({});
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { keep, aim } = useAim();
  const fields = input.filter((field) => field.when?.(values) !== false);
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const wrong = { ...checkFields(fields, values), ...typed };
    setProblems(wrong);
    if (Object.keys(wrong).length > 0) {
      aim(firstRefused(prefix, fields, wrong));
      return;
    }
    keep();
    setBusy(true);
    setMessage(null);
    const refused = await run(Object.fromEntries(fields.map((field) => [field.id, values[field.id] ?? null])));
    if (refused === null) {
      onClose();
      return;
    }
    setBusy(false);
    if (!refused.ok && refused.kind === 'invalid' && Object.keys(refused.fields).some((id) => fields.some((field) => field.id === id))) {
      setProblems(refused.fields);
      setMessage(refused.message ?? word('checkFields'));
      aim(firstRefused(prefix, fields, refused.fields));
    } else {
      setMessage(reasonOf(refused));
      aim();
    }
  };
  const name = say(action.label);
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={action.confirm === undefined ? name : say(action.confirm.title)}
      description={action.confirm === undefined ? undefined : say(action.confirm.body)}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>{word('cancel')}</Button>
          <Button type="submit" form={prefix} variant={action.kind === 'danger' ? 'danger' : 'primary'} loading={busy}>{name}</Button>
        </>
      }
    >
      <form id={prefix} className="ok-form" noValidate onSubmit={(event) => void submit(event)}>
        <FieldSet
          object={{ groups: object.groups ?? [] }}
          fields={fields}
          values={values}
          problems={{ ...problems, ...typed }}
          disabled={busy}
          prefix={prefix}
          onChange={(field, changes, problem) => {
            setMessage(null); // it spoke about the values as they were
            setValues((before) => ({ ...before, ...changes }));
            const without = (before: Readonly<Record<string, string>>): Readonly<Record<string, string>> => {
              const { [field.id]: _gone, ...rest } = before;
              return rest;
            };
            setProblems(without);
            setTyped((before) => (problem === null ? without(before) : { ...before, [field.id]: problem }));
          }}
        />
        {message === null ? null : <p className="ok-form__message" role="alert">{message}</p>}
      </form>
    </Modal>
  );
}
