'use client';
// @ottili/foundation-ui — subpath "./data-grid/cursors"
//
// Keyset (a.k. "seek") pagination cursors.
//
// Offset pagination breaks under concurrent writes: the row at offset 50 is a different row after
// a delete, so page 3 silently shows a duplicate. A keyset cursor encodes the sort columns of
// the last row of the previous page, so the server can ask "give me the next 50 rows whose sort
// key is greater than this" — stable no matter what else is happening to the table. The cursor
// is base64url of JSON so it is opaque to the client, URL-safe, and carries no secret.
//
// The cursor is *not* a page number and must never be interpreted as one.

import type { DataGridKeysetCursor, DataGridSort, DataGridSortDirection } from './types.js';

const PREFIX = 'k1.';

function encode(obj: DataGridKeysetCursor): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return PREFIX + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decode(token: string): DataGridKeysetCursor {
  if (typeof token !== 'string' || !token.startsWith(PREFIX)) {
    throw new TypeError(`not a keyset cursor: ${String(token)}`);
  }
  const payload = token.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
  const pad = '='.repeat((4 - (payload.length % 4)) % 4);
  const binary = atob(payload + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const obj = JSON.parse(new TextDecoder().decode(bytes)) as DataGridKeysetCursor;
  if (obj === null || typeof obj !== 'object' || !('values' in obj) || !('direction' in obj)) {
    throw new TypeError('cursor payload is not a keyset cursor object');
  }
  return obj;
}

/**
 * Serialise a cursor for transport. The result is a stable string for the same input.
 */
export function keysetCursorToString(cursor: DataGridKeysetCursor): string {
  return encode(cursor);
}

/**
 * Parse a cursor produced by `keysetCursorToString`. Throws on malformed input rather than
 * returning null — a corrupt cursor is a programming error, not a missing page.
 */
export function parseKeysetCursor(token: string): DataGridKeysetCursor {
  return decode(token);
}

/**
 * Build a cursor from the last visible row and the active sort. The cursor carries every sort
 * column of that row, so a multi-column sort advances correctly.
 */
export function makeKeysetCursor(
  row: Record<string, unknown>,
  sort: DataGridSort | null,
): DataGridKeysetCursor | null {
  if (sort === null) return null;
  const value = row[sort.columnId];
  if (value === undefined || value === null) return null;
  return { values: { [sort.columnId]: value }, direction: sort.direction };
}

/**
 * Compare two rows against a sort for keyset advancement.
 *
 * Returns:
 * - `0` — equal on the sort key; the caller must keep scanning for a strictly greater row.
 * - `+1` — `a` sorts after `b` (a is the later row).
 * - `-1` — `a` sorts before `b`.
 */
export function compareKeyset(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  sort: DataGridSort,
): number {
  const av = a[sort.columnId];
  const bv = b[sort.columnId];
  if (av === null || av === undefined) return sort.direction === 'asc' ? -1 : 1;
  if (bv === null || bv === undefined) return sort.direction === 'asc' ? 1 : -1;
  if (av < bv) return sort.direction === 'asc' ? -1 : 1;
  if (av > bv) return sort.direction === 'asc' ? 1 : -1;
  return 0;
}

/**
 * Render a cursor token for display/debugging. Never contains secrets.
 */
export function cursorDebug(token: string): string {
  try {
    return JSON.stringify(decode(token));
  } catch {
    return `<invalid cursor: ${String(token)}>`;
  }
}

export type { DataGridSortDirection };
