// The Ottili kit — the rules behind its flows and boards, without React, so they can be tested
// (and used by a server) as they are.

/** Same content: plain objects, arrays, primitives and dates; key order does not matter. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date)
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (a instanceof Set || b instanceof Set)
    return (
      a instanceof Set &&
      b instanceof Set &&
      a.size === b.size &&
      [...a].every((item) => b.has(item))
    );
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => sameValue(left[key], right[key]));
}

export interface Deferred {
  /** Do not run it. False when it already ran. */
  readonly cancel: () => boolean;
  /** Run it now instead of later. */
  readonly flush: () => void;
  readonly pending: () => boolean;
}

/** `run`, later — unless it is cancelled first. It runs at most once. */
export function defer(run: () => void, ms: number): Deferred {
  let waiting = true;
  const fire = (): void => {
    if (!waiting) return;
    waiting = false;
    clearTimeout(id);
    run();
  };
  const id = setTimeout(fire, ms);
  return {
    cancel: () => {
      if (!waiting) return false;
      waiting = false;
      clearTimeout(id);
      return true;
    },
    flush: fire,
    pending: () => waiting,
  };
}

/**
 * The list after moving one item to `column` at `index` (counted among the items already in that
 * column, the moved one left out). The order of the whole list is the order within each column.
 */
export function moveItem<T>(
  items: readonly T[],
  key: string,
  column: string,
  index: number,
  of: {
    readonly key: (item: T) => string;
    readonly column: (item: T) => string;
    readonly withColumn: (item: T, column: string) => T;
  },
): T[] {
  const moved = items.find((item) => of.key(item) === key);
  if (moved === undefined) return [...items];
  const rest = items.filter((item) => of.key(item) !== key);
  const inColumn = rest.filter((item) => of.column(item) === column);
  const at = Math.max(0, Math.min(index, inColumn.length));
  const next = of.column(moved) === column ? moved : of.withColumn(moved, column);
  // Before the item now at that place; at the end of the column, after its last item.
  const before = inColumn[at];
  const last = inColumn[inColumn.length - 1];
  const position =
    before !== undefined
      ? rest.indexOf(before)
      : last !== undefined
        ? rest.indexOf(last) + 1
        : rest.length;
  return [...rest.slice(0, position), next, ...rest.slice(position)];
}

// ------------------------------------------------------------------ calendar days
// A day is `YYYY-MM-DD`, a month `YYYY-MM`. All arithmetic is in UTC: a day has no time zone.

const pad = (n: number): string => String(n).padStart(2, '0');
const toDate = (day: string): Date => {
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
export const dayOf = (date: Date): string =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** Today where the person is. */
export function today(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(day: string, count: number): string {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return dayOf(date);
}

/** The month `count` months away. */
export function addMonths(month: string, count: number): string {
  const [y = 1970, m = 1] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + count, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** The same day of another month, or that month's last day when it is shorter. */
export function sameDayIn(day: string, month: string): string {
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const wanted = `${month}-${day.slice(8, 10)}`;
  return wanted > last ? last : wanted;
}

/** The weeks a month view shows, whole weeks starting on `weekStart` (0 Sunday, 1 Monday). */
export function monthGrid(month: string, weekStart: 0 | 1 = 1): string[][] {
  const first = `${month}-01`;
  const lead = (toDate(first).getUTCDay() - weekStart + 7) % 7;
  const after = `${addMonths(month, 1)}-01`;
  const weeks: string[][] = [];
  let day = addDays(first, -lead);
  while (day < after) {
    const week: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      week.push(day);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** A tag as typed: trimmed, inner spaces single; null when empty or already there. */
export function cleanTag(text: string, existing: readonly string[]): string | null {
  const tag = text.replace(/\s+/g, ' ').trim();
  if (tag === '') return null;
  return existing.some((item) => item.toLowerCase() === tag.toLowerCase()) ? null : tag;
}
