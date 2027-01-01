// The Ottili kit — Business: where the records come from. A product hands the components one source;
// they never know an address, a header or a database. The server decides, the source only carries.
import { createContext, createElement, useContext, type ReactElement, type ReactNode } from 'react';

import { ApiError } from '../api.js';
import type { LookupOption } from './fields.js';
import { word } from './labels.js';
import type { Action, Can, Filter, ObjectDefinition, Registry, Row, Sort, View } from './registry.js';

export interface ListRequest {
  readonly search: string;
  readonly filters: readonly Filter[];
  readonly sort: Sort | null;
  /** Only records whose field `by` points to `id`: the invoices of one company. */
  readonly relation?: { readonly by: string; readonly id: string; /** The kind of the record pointed to, where `by` can point to several. */ readonly of?: string | undefined };
  /** Only the cards of this column of the object's board. */
  readonly column?: string;
  readonly cursor: string | null;
  readonly limit: number;
}
export interface Page {
  readonly rows: readonly Row[];
  /** Where the next page starts, or null at the end. */
  readonly next: string | null;
  readonly total?: number | null;
}

/**
 * How a change ended. `invalid` names fields in the reader's language; `conflict` brings the record
 * as it is now, because someone else was faster.
 */
export type SaveResult =
  | { readonly ok: true; readonly row: Row }
  | { readonly ok: false; readonly kind: 'invalid'; readonly fields: Readonly<Record<string, string>>; readonly message?: string }
  | { readonly ok: false; readonly kind: 'conflict'; readonly latest: Row }
  | { readonly ok: false; readonly kind: 'failed'; readonly message: string };

/** One thing that happened to a record, or around it: a step, a note, an email, a payment. */
export interface HistoryEntry {
  readonly id: string;
  /** ISO time. */
  readonly at: string;
  /** What happened, as a sentence in the reader's language. */
  readonly text: string;
  readonly who?: string | null;
  readonly detail?: string | null;
  readonly icon?: string;
  readonly tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  /** The record it is about, when that is another one: the invoice in a customer's history. */
  readonly record?: { readonly object: string; readonly id: string; readonly label: string };
}

/** A column of an object's board. */
export interface BoardLane {
  readonly id: string;
  readonly label: string;
  /** Takes no new cards and is only shown while something still stands in it. */
  readonly closed?: boolean;
}

/** A record that looks like another one. */
export interface Similar {
  readonly id: string;
  readonly label: string;
  /** What tells it apart: the city, the email. */
  readonly hint?: string;
  /** What is the same, in the reader's language: "Same VAT id". */
  readonly why?: string;
}

/** Every row has an `id`; one that can be changed also has a `revision`. */
export interface BusinessSource {
  readonly list: (object: ObjectDefinition, request: ListRequest, signal: AbortSignal) => Promise<Page>;
  readonly read: (object: ObjectDefinition, id: string, signal?: AbortSignal) => Promise<Row>;
  readonly lookup: (object: ObjectDefinition, search: string, signal: AbortSignal) => Promise<readonly LookupOption[]>;
  readonly create: (object: ObjectDefinition, values: Row) => Promise<SaveResult>;
  readonly update: (object: ObjectDefinition, row: Row, changes: Row) => Promise<SaveResult>;
  /** Runs a step of the owning module. `row` in the answer is the record afterwards. */
  readonly run: (object: ObjectDefinition, action: Action, row: Row, input: Row) => Promise<SaveResult>;
  /** The ids of the steps the server allows on this record. Without it the registry's `from` decides. */
  readonly allowed?: (object: ObjectDefinition, row: Row) => readonly string[] | undefined;
  /** What happened to a record, newest first. Without it a record shows no history. */
  readonly history?: (object: ObjectDefinition, row: Row, cursor: string | null, signal: AbortSignal) => Promise<{ readonly entries: readonly HistoryEntry[]; readonly next: string | null }>;
  /** Records that look like `values`, the closest first; a record is never like itself. For objects with `duplicates`. */
  readonly similar?: (object: ObjectDefinition, values: Row, signal: AbortSignal) => Promise<readonly Similar[]>;
  /** Makes one of two records. `row` in the answer is the one that stayed, as it is afterwards. */
  readonly merge?: (object: ObjectDefinition, kept: Row, gone: Row) => Promise<SaveResult>;
  /** For objects with a `board`: its columns in their order, and the step that puts a record into another one. */
  readonly board?: {
    readonly lanes: (object: ObjectDefinition, signal: AbortSignal) => Promise<readonly BoardLane[]>;
    readonly move: (object: ObjectDefinition, row: Row, lane: string) => Promise<SaveResult>;
  };
  /** Where a person's own views of a list are kept. Without it, views cannot be saved. */
  readonly views?: {
    readonly load: (object: ObjectDefinition) => Promise<readonly View[]>;
    /** Keeps the person's own views; those of others (`foreign`) are never handed back. */
    readonly store: (object: ObjectDefinition, views: readonly View[]) => Promise<void>;
    /** Whether this person may save views at all; without a word they may. */
    readonly writable?: boolean;
    /** Whether a view can be offered to the whole company. */
    readonly shareable?: boolean;
  };
}

export interface Business {
  readonly registry: Registry;
  readonly can: Can;
  readonly source: BusinessSource;
}

const Context = createContext<Business | null>(null);
export function BusinessProvider({ value, children }: { readonly value: Business; readonly children: ReactNode }): ReactElement {
  return createElement(Context.Provider, { value }, children);
}
export function useBusiness(): Business {
  const business = useContext(Context);
  if (business === null) throw new Error('kit/business: wrap the product in <BusinessProvider>');
  return business;
}

/** What to tell a person about an error that no one translated. Never the raw code. */
/** What went wrong, in words. `doing` picks the sentence when nothing more is known. */
export function problemOf(error: unknown, doing: 'save' | 'load' = 'save'): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return word('signedOut');
    if (error.status === 403) return word('notAllowed');
    if (error.status === 404) return word('gone');
    if (error.status === 409 || error.status === 412) return word('changedMeanwhile');
    if (error.status === 0) return word('offline');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return word('offline');
  return word(doing === 'load' ? 'loadFailed' : 'saveFailed');
}
export const failedWith = (error: unknown): SaveResult => ({ ok: false, kind: 'failed', message: problemOf(error) });
