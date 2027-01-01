// The help surface: the in-memory documentation index and the panel that reads it.
//
// Runs in node (`node --test`) against the built `dist/`, the pattern every reconciliation suite
// in this repository uses: the pure index logic directly, the component through a react-dom/server
// render, which also proves the accessibility contract at the markup level (landmark role, named
// region, named input) without a browser.
//
// The negative controls matter more than the happy path here. A docs search that always returns
// nothing looks exactly like a docs search over an empty corpus from the outside, and v1 shipped
// one that did.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  DEFAULT_HELP_PANEL_LABELS,
  HelpPanel,
  createDocsIndex,
  formatShortcut,
  resolveRouteHelp,
  searchDocs,
} from '../dist/index.js';

const ENTRIES = [
  {
    id: 'billing.invoices',
    title: 'Invoices',
    summary: 'Every invoice a company has been issued.',
    body: 'An invoice is issued per billing period. Each invoice lists the line items that make up the charge.',
    href: '/docs/billing/invoices',
    routeIds: ['one.hq.billing.invoices', 'one.hq.billing'],
    category: 'billing',
    order: 2,
  },
  {
    id: 'billing.export',
    title: 'Exporting invoices',
    summary: 'CSV and PDF export of an invoice list.',
    body: 'Exporting an invoice list produces a CSV. The export runs in the background.',
    href: '/docs/billing/export',
    routeIds: ['one.hq.billing.invoices'],
    category: 'billing',
    order: 1,
  },
  {
    id: 'entities.list',
    title: 'The entity list',
    summary: 'How the entity list filters and sorts.',
    body: 'The entity list shows every row the actor may read. Sorting is server-side.',
    href: '/docs/entities/list',
    routeIds: ['one.hq.entities'],
    category: 'entities',
  },
];

const index = createDocsIndex(ENTRIES);

test('the index is frozen and reports a duplicate id instead of resolving it silently', () => {
  const withDuplicate = createDocsIndex([
    { id: 'a.one', title: 'First', body: 'one' },
    { id: 'a.one', title: 'Second', body: 'two' },
  ]);
  assert.deepEqual(withDuplicate.duplicateIds, ['a.one']);
  assert.equal(withDuplicate.entries.length, 1);
  assert.equal(withDuplicate.entries[0].title, 'First');
  assert.equal(Object.isFrozen(withDuplicate), true);
  assert.equal(Object.isFrozen(withDuplicate.entries), true);
  assert.equal(index.duplicateIds.length, 0);
  assert.equal(index.size, 3);
});

test('an empty query matches nothing; a one-character one is a prefix, not a search', () => {
  // The index is a search over terms and does not decide when a reader has finished typing — that
  // is the panel's rule, and the assertion below is where it is enforced.
  assert.deepEqual(index.search(''), []);
  assert.deepEqual(index.search('   '), []);
  assert.deepEqual(searchDocs(ENTRIES, ''), []);
  assert.deepEqual(searchDocs(ENTRIES, '!?!'), []);
  assert.ok(index.search('invoice').length > 0);
});

test('every term must match, so "invoice csv" cannot return an article about neither', () => {
  const both = index.search('invoice csv');
  assert.deepEqual(
    both.map((hit) => hit.entry.id),
    ['billing.export'],
  );
  assert.deepEqual(index.search('invoice zebra'), []);
});

test('a title match outranks a body match, and ties break deterministically', () => {
  const hits = index.search('invoice');
  assert.equal(
    hits[0].entry.id,
    'billing.export',
    'title "Exporting invoices" beats body mentions',
  );
  // Every hit is ordered, so the same query renders the same list twice.
  assert.deepEqual(
    index.search('invoice').map((h) => h.entry.id),
    hits.map((h) => h.entry.id),
  );
  // Equal scores fall back to the title, then the id — never to insertion order.
  const tied = createDocsIndex([
    { id: 'z', title: 'Same', body: 'needle' },
    { id: 'a', title: 'Same', body: 'needle' },
  ]);
  assert.deepEqual(
    tied.search('needle').map((h) => h.entry.id),
    ['a', 'z'],
  );
});

test('keywords find an entry that does not contain the term', () => {
  const withKeyword = createDocsIndex([
    { id: 'k', title: 'Invoices', keywords: ['pdf'] },
    { id: 'j', title: 'Journal', body: 'pdf export' },
  ]);
  assert.deepEqual(
    withKeyword.search('pdf').map((h) => h.entry.id),
    ['k', 'j'],
  );
});

test('the snippet is a window around the match, and marks what it cut', () => {
  const body = `${'x'.repeat(200)}needle${'y'.repeat(200)}`;
  const hit = createDocsIndex([{ id: 'n', title: 'N', body }]).search('needle')[0];
  assert.ok(hit.snippet.includes('needle'));
  assert.ok(hit.snippet.startsWith('…'));
  assert.ok(hit.snippet.endsWith('…'));
  assert.ok(hit.snippet.length < body.length);
  const noBody = createDocsIndex([{ id: 's', title: 'Sum', summary: 'S' }]).search('sum')[0];
  assert.equal(noBody.snippet, '');
});

test('limit and category narrow the result set; a limit of zero returns nothing', () => {
  assert.equal(index.search('invoice', { limit: 1 }).length, 1);
  assert.deepEqual(index.search('invoice', { limit: 0 }), []);
  assert.deepEqual(index.search('e', { limit: 0 }), []);
  const onlyEntities = index.search('list', { category: 'entities' });
  assert.deepEqual(
    onlyEntities.map((h) => h.entry.id),
    ['entities.list'],
  );
});

test('page-aware help resolves a route to the articles that document it, in declared order', () => {
  assert.deepEqual(
    resolveRouteHelp(index, 'one.hq.billing.invoices').map((e) => e.id),
    ['billing.export', 'billing.invoices'],
  );
  assert.deepEqual(
    resolveRouteHelp(index, 'one.hq.entities').map((e) => e.id),
    ['entities.list'],
  );
  // An unknown route answers "nothing", never a guess from the route's name.
  assert.deepEqual(resolveRouteHelp(index, 'one.hq.unknown'), []);
  assert.deepEqual(resolveRouteHelp(index, null), []);
  assert.deepEqual(resolveRouteHelp(index, ''), []);
});

test('Mod is the platform modifier, resolved rather than passed through', () => {
  assert.equal(formatShortcut('Mod+K'), 'Ctrl+K');
  assert.equal(formatShortcut('Mod+K', 'mac'), '⌘+K');
  assert.equal(formatShortcut('Mod+Shift+P', 'mac'), '⌘+Shift+P');
  assert.equal(formatShortcut('Mod+Shift+P', 'other'), 'Ctrl+Shift+P');
  assert.equal(formatShortcut('Escape'), 'Escape');
});

const panel = (props) =>
  renderToStaticMarkup(createElement(HelpPanel, { routeId: null, index, query: '', ...props }));

test('the panel is a named complementary region', () => {
  const html = panel({ routeId: 'one.hq.entities' });
  assert.ok(html.includes('role="complementary"'));
  assert.ok(html.includes(`aria-label="${DEFAULT_HELP_PANEL_LABELS.help}"`));
});

test('the panel lists the current route’s articles and says so when the route has none', () => {
  const withArticle = panel({ routeId: 'one.hq.billing.invoices' });
  assert.ok(withArticle.includes('data-docs-entry="billing.export"'));
  assert.ok(withArticle.includes('data-docs-entry="billing.invoices"'));
  assert.ok(withArticle.includes('href="/docs/billing/export"'));
  const without = panel({ routeId: 'one.hq.nowhere' });
  assert.ok(without.includes(DEFAULT_HELP_PANEL_LABELS.noArticle));
  assert.ok(!without.includes('data-docs-entry="entities.list"'));
});

test('the search needs two characters, then reports hits, then reports none', () => {
  const typing = panel({ query: 'i' });
  assert.ok(typing.includes(DEFAULT_HELP_PANEL_LABELS.keepTyping));
  // The single letter would match half the corpus; the panel refuses to show it anyway.
  assert.ok(!typing.includes('data-docs-entry='));
  // An empty query is silence, not an announcement — the only status on the page is the one the
  // route itself produced.
  assert.ok(!panel({ routeId: 'one.hq.entities', query: '' }).includes('role="status"'));
  const hits = panel({ query: 'invoice' });
  assert.ok(hits.includes(`aria-label="${DEFAULT_HELP_PANEL_LABELS.resultsLabel}"`));
  assert.ok(hits.includes('data-docs-entry="billing.export"'));
  assert.ok(panel({ query: 'zebra' }).includes(DEFAULT_HELP_PANEL_LABELS.noResults));
});

test('the search input carries the controlled value and is named', () => {
  const html = panel({ query: 'invoice' });
  assert.ok(html.includes('id="ottili-help-query"'));
  assert.ok(html.includes('type="search"'));
  assert.ok(html.includes('value="invoice"'));
  assert.ok(/aria-label="[^"]+"/.test(html));
});

test('shortcuts resolve Mod for the reader’s platform', () => {
  const shortcuts = [{ keys: 'Mod+K', label: 'Command palette' }];
  assert.ok(panel({ shortcuts, platform: 'mac' }).includes('⌘+K'));
  assert.ok(panel({ shortcuts }).includes('Ctrl+K'));
  assert.ok(!panel({}).includes('ottili-help__shortcuts'));
});

test('support id and the declared help/status URLs render only when supplied', () => {
  const bare = panel({});
  assert.ok(!bare.includes('ottili-help__footer'));
  const full = panel({
    helpUrl: 'https://help.ottili.one/product',
    statusUrl: 'https://status.ottili.one',
    supportId: 'sup_123',
  });
  assert.ok(full.includes('href="https://help.ottili.one/product"'));
  assert.ok(full.includes('href="https://status.ottili.one"'));
  assert.ok(full.includes('data-support-id="sup_123"'));
});

test('labels are overridable without losing the defaults for the rest', () => {
  const html = panel({ labels: { help: 'Hilfe' } });
  assert.ok(html.includes('aria-label="Hilfe"'));
  assert.ok(html.includes(DEFAULT_HELP_PANEL_LABELS.searchLabel));
});

test('onOpenEntry takes over navigation, so an href is not demanded of the host', () => {
  const noop = () => {};
  const html = panel({ routeId: 'one.hq.entities', onOpenEntry: noop });
  assert.ok(html.includes('<button'));
  assert.ok(!html.includes('href="/docs/entities/list"'));
});
