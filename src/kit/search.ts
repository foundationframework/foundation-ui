// The Ottili kit — how the command palette finds things. Plain TypeScript.
//
// Relevance, highest first: a title that starts with the query, a title that
// holds it, an extra word (the English name in a German interface, a synonym),
// the query's letters in order and close together, and last the description.
// The groups stay together, ordered by their best result.

/** Does the text hold the query's letters in order, close together? The indices that matched, or null. */
export function fuzzy(text: string, query: string): number[] | null {
  if (query === '') return [];
  const haystack = text.toLowerCase();
  const needle = query.toLowerCase().trim();
  const direct = haystack.indexOf(needle);
  if (direct >= 0) return Array.from({ length: needle.length }, (_, i) => direct + i);
  const letters = needle.replace(/\s+/g, '');
  // Letters in order only count when they stay close: "mem" must not find "Zum Modus System".
  if (letters.length < 3) return null;
  const hits: number[] = [];
  let from = 0;
  for (const char of letters) {
    const at = haystack.indexOf(char, from);
    if (at < 0) return null;
    hits.push(at);
    from = at + 1;
  }
  const first = hits[0] ?? 0;
  const last = hits[hits.length - 1] ?? 0;
  return last - first + 1 <= letters.length * 2 ? hits : null;
}

export interface Searchable {
  readonly group: string;
  readonly title: string;
  readonly sub?: string | undefined;
  readonly keywords?: string | undefined;
}

export type Ranked<T> = T & { readonly hits: readonly number[]; readonly score: number };

/** The score of one entry for a query (0: no match). */
export function scoreOf(entry: Searchable, query: string): { readonly score: number; readonly hits: readonly number[] } {
  const needle = query.trim().toLowerCase();
  if (needle === '') return { score: 0, hits: [] };
  const title = entry.title.toLowerCase();
  const at = title.indexOf(needle);
  const hits = fuzzy(entry.title, needle);
  const keyword = (entry.keywords ?? '').toLowerCase();
  const score = at === 0 ? 100 : at > 0 ? 80 : keyword.includes(needle) ? 70 : hits !== null ? 50 : entry.sub !== undefined && fuzzy(entry.sub, needle) !== null ? 20 : 0;
  return { score, hits: hits ?? [] };
}

/** The entries that match a query, most relevant first, each group kept together. */
export function rank<T extends Searchable>(entries: readonly T[], query: string, limit = 50): readonly Ranked<T>[] {
  const scored: Ranked<T>[] = [];
  for (const entry of entries) {
    const { score, hits } = scoreOf(entry, query);
    if (score > 0) scored.push({ ...entry, hits, score });
  }
  const best = new Map<string, number>();
  for (const entry of scored) best.set(entry.group, Math.max(best.get(entry.group) ?? 0, entry.score));
  scored.sort((a, b) => (best.get(b.group) ?? 0) - (best.get(a.group) ?? 0) || (a.group === b.group ? b.score - a.score : a.group.localeCompare(b.group)));
  return scored.slice(0, limit);
}
