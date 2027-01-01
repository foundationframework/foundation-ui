// The Ottili kit — Business: the rules of the line editor without the table. No React, no HTTP.
import { isEmpty } from './field-text.js';
import { sameValue } from './form-logic.js';
import type { Field, Row } from './registry.js';

/** What a person did to one line and the server does not know yet. */
export interface LineDraft {
  readonly changes: Row;
  /** Text that is no number, by field. It is never sent. */
  readonly typed: Readonly<Record<string, string>>;
  /** What the server or the check says about a field. */
  readonly errors: Readonly<Record<string, string>>;
  /** What a chosen article brought along. The next article may replace it, unlike a person's own words. */
  readonly brought: Row;
  readonly message: string | null;
  readonly saving: boolean;
}
export const CLEAN: LineDraft = { changes: {}, typed: {}, errors: {}, brought: {}, message: null, saving: false };

/** Nothing left to send and nothing left to correct. */
export const isClean = (draft: LineDraft): boolean => Object.keys(draft.changes).length === 0 && Object.keys(draft.typed).length === 0;

const without = (record: Readonly<Record<string, string>>, ids: readonly string[]): Record<string, string> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => !ids.includes(id)));

/** One keystroke. A value that is back to what the server has is no change any more. */
export function typeInto(draft: LineDraft, saved: Row, changes: Row, field: string, problem: string | null): LineDraft {
  const next: Record<string, unknown> = { ...draft.changes, ...changes };
  for (const id of Object.keys(next)) if (sameValue(next[id], saved[id])) delete next[id];
  const typed = without(draft.typed, [field]);
  if (problem !== null) typed[field] = problem;
  return { ...draft, changes: next, typed, errors: without(draft.errors, Object.keys(changes)), message: null };
}

/** What a chosen article brings along: never over something the person wrote into the line. */
export function fillIn(draft: LineDraft, saved: Row, brought: Row, from: string): LineDraft {
  const changes: Record<string, unknown> = { ...draft.changes };
  const taken: Record<string, unknown> = {};
  for (const [id, value] of Object.entries(brought)) {
    const own = !isEmpty(changes[id]) && !(id in draft.brought && sameValue(changes[id], draft.brought[id]));
    if (id === from || own || draft.typed[id] !== undefined) continue;
    taken[id] = value;
    if (sameValue(value, saved[id])) delete changes[id];
    else changes[id] = value;
  }
  return { ...draft, changes, brought: taken, errors: without(draft.errors, Object.keys(taken)) };
}

/** The answer is there, but the person kept typing: only what differs from what was sent remains. */
export function afterSave(draft: LineDraft, sent: Row): LineDraft {
  const changes = Object.fromEntries(Object.entries(draft.changes).filter(([id, value]) => !(id in sent) || !sameValue(value, sent[id])));
  return { ...draft, changes, errors: {}, brought: {}, message: null, saving: false };
}

/** Only fields of the line go to the server; the name of a chosen article is for the eye. */
export const toSend = (fields: readonly Field[], changes: Row): Row =>
  Object.fromEntries(fields.filter((field) => field.readOnly !== true && field.id in changes).map((field) => [field.id, changes[field.id] ?? null]));
