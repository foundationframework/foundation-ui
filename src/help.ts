'use client';
// @ottili/foundation-ui — the help surface and the documentation index behind it.
//
// Two things live here and they are here together on purpose.
//
// The docs index is *content Foundation does not own*. Chapter 12 gives every capability exactly
// one accountable owner, and the documentation of a product belongs to that product: Foundation
// cannot ship a corpus, and a product cannot ship a search box. So the index is built from entries
// the product hands over (`createDocsIndex`), kept in memory, and queried synchronously. There is
// no network call anywhere in this file, and that is the point — help has to work on the train,
// from the cached build, and while everything else is failing.
//
// v1 had the opposite shape and it was worse in a way that only showed up in the consumer: every
// product passed `async () => []` as its docs search, with a comment explaining that search
// "belongs to the documentation service". The honest placeholder became the permanent answer, and
// the Help panel shipped for a year with a search box that always returned nothing.
//
// The panel is page-aware because the *route* is what it is given. Help for "whatever page this
// is" is only contextual if something resolves the current route to the articles that document
// it, and `resolveRouteHelp` is that resolution: an entry declares the route ids it documents, so
// a route with no mapping says so instead of guessing an article from its name.

import { createElement, type ReactElement, type ReactNode } from 'react';

import { classNames as cx } from './classnames.js';
import { SearchField } from './forms.js';

export const MODULE_ID = 'ottili.foundation.ui/help' as const;

// --------------------------------------------------------------------------- the index

export interface DocsEntry {
  /** Stable within a product; the key the panel and any consumer link on. */
  readonly id: string;
  readonly title: string;
  /** One line, shown in the result list. */
  readonly summary?: string;
  /** The searchable body. */
  readonly body?: string;
  /** Extra terms that should find this entry but need not appear in it. */
  readonly keywords?: readonly string[];
  /** Where the article lives. The host owns routing; this module never builds a URL itself. */
  readonly href?: string;
  /** The route ids this article documents. Contextual help is this and nothing else. */
  readonly routeIds?: readonly string[];
  readonly category?: string;
  /** Sorts the page-aware list. Absent sorts after present, then by title. */
  readonly order?: number;
}

export interface DocsHit {
  readonly entry: DocsEntry;
  readonly score: number;
  /** A window of the body around the first match. Empty when the entry has no body. */
  readonly snippet: string;
}

export interface DocsQueryOptions {
  readonly limit?: number;
  /** Restricts results to one product's documentation. */
  readonly product?: string;
  readonly category?: string;
}

export interface DocsIndex {
  readonly size: number;
  readonly entries: readonly DocsEntry[];
  /**
   * Ids that appeared more than once in the input, first-wins.
   *
   * Reported rather than resolved silently: two files declaring `getting-started` means one of
   * them is not reachable, and an index that quietly dropped one would hide that.
   */
  readonly duplicateIds: readonly string[];
  search(query: string, options?: DocsQueryOptions): readonly DocsHit[];
  forRoute(routeId: string): readonly DocsEntry[];
}

const TOKEN_SPLIT = /[^\p{L}\p{N}]+/u;

function terms(text: string): readonly string[] {
  return text
    .toLowerCase()
    .split(TOKEN_SPLIT)
    .filter((term) => term.length > 0);
}

/** A window of `body` around the first matched term, with ellipses where it was cut. */
function snippetAround(body: string, termsToFind: readonly string[], radius = 60): string {
  const lower = body.toLowerCase();
  let at = -1;
  let length = 0;
  for (const term of termsToFind) {
    const found = lower.indexOf(term);
    if (found !== -1 && (at === -1 || found < at)) {
      at = found;
      length = term.length;
    }
  }
  if (at === -1) return body.slice(0, radius * 2);
  const start = Math.max(0, at - radius);
  const end = Math.min(body.length, at + length + radius);
  return `${start > 0 ? '…' : ''}${body.slice(start, end).trim()}${end < body.length ? '…' : ''}`;
}

/**
 * Build an in-memory index from the entries a product provides.
 *
 * Pure and synchronous, and frozen: the index is a value, so it can be built once at module scope
 * or once per company and handed down. Duplicate ids keep the first entry and are reported.
 */
export function createDocsIndex(entries: readonly DocsEntry[]): DocsIndex {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const kept: DocsEntry[] = [];
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      duplicates.add(entry.id);
      continue;
    }
    seen.add(entry.id);
    kept.push(entry);
  }
  const frozen = Object.freeze([...kept]);

  const byRoute = new Map<string, DocsEntry[]>();
  for (const entry of frozen) {
    for (const routeId of entry.routeIds ?? []) {
      const bucket = byRoute.get(routeId);
      if (bucket === undefined) byRoute.set(routeId, [entry]);
      else bucket.push(entry);
    }
  }

  const search = (query: string, options: DocsQueryOptions = {}): readonly DocsHit[] => {
    const wanted = terms(query);
    if (wanted.length === 0) return Object.freeze([]);
    const limit = options.limit ?? 8;
    if (limit <= 0) return Object.freeze([]);
    const hits: DocsHit[] = [];
    for (const entry of frozen) {
      if (options.product !== undefined && !entry.id.startsWith(options.product)) continue;
      if (options.category !== undefined && entry.category !== options.category) continue;
      const title = entry.title.toLowerCase();
      const summary = (entry.summary ?? '').toLowerCase();
      const body = entry.body ?? '';
      const bodyLower = body.toLowerCase();
      const keywords = (entry.keywords ?? []).map((keyword) => keyword.toLowerCase());
      const category = (entry.category ?? '').toLowerCase();
      let score = 0;
      let matched = true;
      for (const term of wanted) {
        let termScore = 0;
        if (title === query.trim().toLowerCase()) termScore += 10;
        if (title.includes(term)) termScore += 6;
        if (keywords.some((keyword) => keyword === term)) termScore += 5;
        if (category === term) termScore += 3;
        if (summary.includes(term)) termScore += 2;
        if (bodyLower.includes(term)) termScore += 1;
        if (termScore === 0) {
          matched = false;
          break;
        }
        score += termScore;
      }
      if (!matched) continue;
      hits.push(
        Object.freeze({
          entry,
          score,
          snippet: body.length > 0 ? snippetAround(body, wanted) : '',
        }),
      );
    }
    hits.sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      const byTitle = a.entry.title.localeCompare(b.entry.title);
      return byTitle !== 0 ? byTitle : a.entry.id.localeCompare(b.entry.id);
    });
    return Object.freeze(hits.slice(0, limit));
  };

  const forRoute = (routeId: string): readonly DocsEntry[] =>
    Object.freeze(
      [...(byRoute.get(routeId) ?? [])].sort((a, b) => {
        const left = a.order ?? Number.POSITIVE_INFINITY;
        const right = b.order ?? Number.POSITIVE_INFINITY;
        if (left !== right) return left - right;
        return a.title.localeCompare(b.title);
      }),
    );

  return Object.freeze({
    size: frozen.length,
    entries: frozen,
    duplicateIds: Object.freeze([...duplicates].sort()),
    search,
    forRoute,
  });
}

/** The functional form of `DocsIndex.search`, for callers that hold entries but no index. */
export function searchDocs(
  entries: readonly DocsEntry[],
  query: string,
  options?: DocsQueryOptions,
): readonly DocsHit[] {
  return createDocsIndex(entries).search(query, options);
}

/**
 * The articles that document one route, in the order they asked to appear.
 *
 * An empty list for an unknown route is the answer, not a fallback: guessing an article from a
 * route's name sends somebody to a page about something else, which is worse than saying that
 * this page has no article yet.
 */
export function resolveRouteHelp(index: DocsIndex, routeId: string | null): readonly DocsEntry[] {
  if (routeId === null || routeId.length === 0) return Object.freeze([]);
  return index.forRoute(routeId);
}

// ---------------------------------------------------------------------------- the panel

/**
 * `Mod` is the platform's own modifier.
 *
 * A shortcut rendered as `Mod+K` tells a macOS user to press a key their keyboard does not have,
 * and one rendered as `Ctrl+K` tells a Windows user the same. The panel therefore resolves it
 * rather than passing the string through, which is what v1 did with a runtime `navigator` read
 * inside the component; here the caller decides and the default is the neutral one.
 */
export function formatShortcut(keys: string, platform: 'mac' | 'other' = 'other'): string {
  return keys.replace(/\bMod\b/g, platform === 'mac' ? '⌘' : 'Ctrl');
}

export interface HelpPanelLabels {
  readonly help: string;
  readonly aboutThisPage: string;
  readonly noArticle: string;
  readonly searchLabel: string;
  readonly resultsLabel: string;
  readonly keepTyping: string;
  readonly noResults: string;
  readonly shortcuts: string;
  readonly support: string;
}

export const DEFAULT_HELP_PANEL_LABELS: HelpPanelLabels = Object.freeze({
  help: 'Help',
  aboutThisPage: 'About this page',
  noArticle: 'This page has no dedicated article yet.',
  searchLabel: 'Search documentation',
  resultsLabel: 'Documentation results',
  keepTyping: 'Keep typing to search.',
  noResults: 'No results.',
  shortcuts: 'Keyboard shortcuts',
  support: 'Support',
});

export interface HelpShortcut {
  /** In `Mod+…` notation; rendered through `formatShortcut`. */
  readonly keys: string;
  readonly label: string;
}

export interface HelpPanelProps {
  /**
   * The route the reader is on, or null when there is none. This is what makes help contextual:
   * the panel never guesses a page from the URL bar.
   */
  readonly routeId: string | null;
  readonly index: DocsIndex;
  /** Controlled query. `onQueryChange` is what makes it controlled. */
  readonly query: string;
  readonly onQueryChange?: (query: string) => void;
  /** Called instead of following `href` when the host owns navigation. */
  readonly onOpenEntry?: (entry: DocsEntry) => void;
  /** Resolves `Mod` for the reader's platform. Defaults to the neutral `Ctrl`. */
  readonly platform?: 'mac' | 'other';
  readonly shortcuts?: readonly HelpShortcut[];
  /** The customization-declared help and status URLs (`help_url`, `status_url`). */
  readonly helpUrl?: string;
  readonly statusUrl?: string;
  /** An id a reader can quote to support. Rendered verbatim; never generated. */
  readonly supportId?: string | null;
  readonly limit?: number;
  readonly labels?: Partial<HelpPanelLabels>;
  readonly className?: string;
}

/** Below this the query is a prefix being typed, not a search. */
const MIN_QUERY_LENGTH = 2;

function entryLink(
  entry: DocsEntry,
  props: HelpPanelProps,
  labels: HelpPanelLabels,
  onOpen?: (entry: DocsEntry) => void,
): ReactNode {
  const text = entry.title;
  if (props.onOpenEntry !== undefined) {
    return createElement(
      'button',
      {
        type: 'button',
        className: 'ottili-help__link',
        'data-docs-entry': entry.id,
        onClick: () => onOpen?.(entry),
      },
      text,
    );
  }
  return createElement(
    'a',
    {
      className: 'ottili-help__link',
      href: entry.href ?? '#',
      'data-docs-entry': entry.id,
      ...(entry.href === undefined ? {} : { rel: 'noreferrer' }),
    },
    text,
  );
}

/**
 * The help panel: what this page is, the documentation, and the way out.
 *
 * Deliberately controlled and deliberately synchronous. A panel that fetches its own help is a
 * panel that shows an empty state on a bad network, and help is exactly what somebody opens on a
 * bad network. Everything it renders is already in memory by the time it is asked for.
 */
export function HelpPanel(props: HelpPanelProps): ReactElement {
  const labels = { ...DEFAULT_HELP_PANEL_LABELS, ...props.labels };
  const articles = resolveRouteHelp(props.index, props.routeId);
  const query = props.query.trim();
  const hits =
    query.length < MIN_QUERY_LENGTH ? [] : props.index.search(query, { limit: props.limit ?? 8 });

  return createElement(
    'aside',
    {
      className: cx('ottili-help', props.className),
      role: 'complementary',
      'aria-label': labels.help,
    },
    createElement('h2', { className: 'ottili-help__title' }, labels.help),

    createElement(
      'section',
      { className: 'ottili-help__section', 'aria-labelledby': 'ottili-help-about' },
      createElement(
        'h3',
        { className: 'ottili-help__heading', id: 'ottili-help-about' },
        labels.aboutThisPage,
      ),
      articles.length === 0
        ? createElement('p', { className: 'ottili-help__hint', role: 'status' }, labels.noArticle)
        : createElement(
            'ul',
            { className: 'ottili-help__list' },
            articles.map((entry) =>
              createElement(
                'li',
                { className: 'ottili-help__item', key: entry.id },
                entryLink(entry, props, labels, props.onOpenEntry),
              ),
            ),
          ),
    ),

    createElement(
      'section',
      { className: 'ottili-help__section', 'aria-labelledby': 'ottili-help-search' },
      createElement(
        'h3',
        { className: 'ottili-help__heading', id: 'ottili-help-search' },
        labels.searchLabel,
      ),
      // `SearchField` names itself from the message catalogue (`foundation.form.search`) and the
      // section above is labelled by this heading, so no second label element is added here: an
      // `aria-label` and a `<label>` on the same input is a naming conflict, and the winner is the
      // one nobody reading the markup would predict.
      createElement(SearchField, {
        id: 'ottili-help-query',
        value: props.query,
        ...(props.onQueryChange === undefined ? {} : { onChange: props.onQueryChange }),
      }),
      query.length < MIN_QUERY_LENGTH
        ? query.length > 0
          ? createElement(
              'p',
              { className: 'ottili-help__hint', role: 'status' },
              labels.keepTyping,
            )
          : null
        : hits.length === 0
          ? createElement('p', { className: 'ottili-help__hint', role: 'status' }, labels.noResults)
          : createElement(
              'ul',
              { className: 'ottili-help__list', 'aria-label': labels.resultsLabel },
              hits.map((hit) =>
                createElement(
                  'li',
                  { className: 'ottili-help__item', key: hit.entry.id },
                  entryLink(hit.entry, props, labels, props.onOpenEntry),
                  hit.entry.summary === undefined
                    ? null
                    : createElement('span', { className: 'ottili-help__hint' }, hit.entry.summary),
                  hit.snippet === ''
                    ? null
                    : createElement('span', { className: 'ottili-help__snippet' }, hit.snippet),
                ),
              ),
            ),
    ),

    props.shortcuts !== undefined && props.shortcuts.length > 0
      ? createElement(
          'section',
          { className: 'ottili-help__section', 'aria-labelledby': 'ottili-help-shortcuts' },
          createElement(
            'h3',
            { className: 'ottili-help__heading', id: 'ottili-help-shortcuts' },
            labels.shortcuts,
          ),
          createElement(
            'dl',
            { className: 'ottili-help__shortcuts' },
            props.shortcuts.flatMap((shortcut) => [
              createElement(
                'dt',
                { className: 'ottili-help__shortcut', key: `k-${shortcut.keys}` },
                createElement(
                  'kbd',
                  { className: 'ottili-help__kbd' },
                  formatShortcut(shortcut.keys, props.platform),
                ),
              ),
              createElement(
                'dd',
                { className: 'ottili-help__shortcut-label', key: `l-${shortcut.keys}` },
                shortcut.label,
              ),
            ]),
          ),
        )
      : null,

    props.helpUrl === undefined && props.statusUrl === undefined && (props.supportId ?? '') === ''
      ? null
      : createElement(
          'footer',
          { className: 'ottili-help__footer' },
          props.helpUrl === undefined
            ? null
            : createElement(
                'a',
                { className: 'ottili-help__link', href: props.helpUrl, rel: 'noreferrer' },
                labels.help,
              ),
          props.statusUrl === undefined
            ? null
            : createElement(
                'a',
                { className: 'ottili-help__link', href: props.statusUrl, rel: 'noreferrer' },
                labels.support,
              ),
          props.supportId === undefined || props.supportId === null
            ? null
            : createElement(
                'span',
                { className: 'ottili-help__hint', 'data-support-id': props.supportId },
                `${labels.support}: ${props.supportId}`,
              ),
        ),
  );
}
