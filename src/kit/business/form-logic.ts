// The Ottili kit — Business: the rules of a form without the form. No React, no HTTP.
import { isEmpty } from './field-text.js';
import { word } from './labels.js';
import { mayEdit, type Can, type Field, type ObjectDefinition, type Row } from './registry.js';

/** Values compare by content: an address or a list of tags is a new object after every keystroke. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Readonly<Record<string, unknown>>;
  const right = b as Readonly<Record<string, unknown>>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) => sameValue(left[key], right[key]));
}

/** The fields this person fills in right now. */
export function formFields(object: ObjectDefinition, values: Row, can: Can, creating: boolean): Field[] {
  return object.fields.filter(
    (field) => (field.permission === undefined || can(field.permission)) && mayEdit(object, field, can, creating, values) && field.when?.(values) !== false,
  );
}

/** Only what differs, and only what the form shows. The name of a reference is for the eye, not for the server. */
export function changesOf(fields: readonly Field[], base: Row, values: Row): Row {
  const changes: Record<string, unknown> = {};
  for (const field of fields) if (!sameValue(base[field.id], values[field.id])) changes[field.id] = values[field.id] ?? null;
  return changes;
}

/** What can be said without asking the server. Everything else is the server's answer. */
export function checkFields(fields: readonly Field[], values: Row): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const field of fields) {
    const value = values[field.id];
    if (isEmpty(typeof value === 'string' ? value.trim() : value)) {
      if (field.required === true && field.type !== 'boolean') problems[field.id] = word('required');
    } else if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) problems[field.id] = word('notAnEmail');
    else if (field.type === 'url' && !/^https?:\/\/[^\s]+$/i.test(String(value))) problems[field.id] = word('notAUrl');
  }
  return problems;
}

export interface Merge {
  /** My values on top of the newest record. */
  readonly values: Row;
  /** Changed by the other person only: taken over. */
  readonly theirs: readonly string[];
  /** Changed by both, differently: someone has to choose. */
  readonly clashes: readonly string[];
}

/** Two people changed one record. `base` is what I started from, `latest` what is stored now. */
export function mergeConflict(fields: readonly Field[], base: Row, mine: Row, latest: Row): Merge {
  const values: Record<string, unknown> = { ...latest };
  const theirs: string[] = [];
  const clashes: string[] = [];
  for (const field of fields) {
    const id = field.id;
    const iChanged = !sameValue(base[id], mine[id]);
    const theyChanged = !sameValue(base[id], latest[id]);
    if (iChanged) {
      values[id] = mine[id] ?? null;
      if (field.type === 'reference' && field.labelField !== undefined) values[field.labelField] = mine[field.labelField] ?? null;
      if (theyChanged && !sameValue(mine[id], latest[id])) clashes.push(id);
    } else if (theyChanged) theirs.push(id);
  }
  return { values, theirs, clashes };
}
