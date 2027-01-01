// PLT-W1-55 contract conformance (TASK-0002, hardened in TASK-0003).
//
// Renders the real primitives through a real `UiProvider` with `react-dom/server` and asserts
// on the static markup. No React internals are patched, so the harness cannot drift when a
// concurrent `pnpm install` swaps the `react` symlink between CJS and ESM — the earlier
// version patched `React.useContext` and went from 16/16 to 9/16 with no change to a single
// line of component code (docs/gaps/PLT-W1-55.md G-007).
//
// The components are the real ones from `src/`, called with real props, reading the real
// Foundation EN catalogue through `createTranslator`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createElement } = require('react');
const { render } = await import('./_provider.mjs');

import {
  Alert, Avatar, Badge, Box, Cluster, Divider, Grid, Heading,
  Icon, IconButton, Inline, Kbd, Link, Spinner, Stack, Tag, Text,
  VisuallyHidden,
} from '../../src/primitives.js';
import { EmptyState } from '../../src/feedback.js';

const T = (type, props = {}, children) =>
  children === undefined ? createElement(type, props) : createElement(type, props, children);
const R = (el) => render(el);

test('IconButton has an accessible name and a hidden glyph', () => {
  const html = R(T(IconButton, { labelKey: 'foundation.action.close', icon: 'cross' }));
  assert.match(html, /aria-label="Close"/);
  assert.match(html, /ottili-icon[^"]*"/);
  assert.match(html, /aria-hidden="true"/);
});

test('Link renders an anchor with a min target size', () => {
  const html = R(T(Link, { href: '/x', labelKey: 'foundation.action.close' }));
  assert.match(html, /<a /);
  assert.match(html, /href="\/x"/);
  assert.match(html, /min-height:24px/);
});

test('Heading uses the heading-level context (h2 by default)', () => {
  const html = R(T(Heading, { children: 'Title' }));
  assert.match(html, /<h2>/);
});

test('Badge maps intent to a tone class', () => {
  const html = R(T(Badge, { intent: 'danger', children: 'x' }));
  assert.match(html, /ottili-badge--danger/);
});

test('Avatar announces its name and shows initials', () => {
  const html = R(T(Avatar, { name: 'Ada Lovelace' }));
  assert.match(html, /ottili-visually-hidden">Ada Lovelace/);
  assert.match(html, /aria-hidden="true">AL</);
});

test('Spinner is a live region when labelled', () => {
  const html = R(T(Spinner, { labelKey: 'foundation.state.loading.title' }));
  assert.match(html, /role="status"/);
  assert.match(html, /class="ottili-spinner/);
});

test('Alert is a polite live region by default', () => {
  const html = R(T(Alert, { titleKey: 'foundation.state.empty.title' }));
  assert.match(html, /role="status"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /class="ottili-alert/);
});

test('Tag renders a label and a removable dismiss', () => {
  const html = R(T(Tag, { children: 'foo', removable: true, removeLabelKey: 'foundation.action.close' }));
  assert.match(html, /ottili-tag__label">foo<\//);
  assert.match(html, /aria-label="Close"/);
});

test('Divider exposes a separator role', () => {
  const html = R(T(Divider, {}));
  assert.match(html, /<hr /);
  assert.match(html, /role="separator"/);
});

test('Cluster wraps items as a unit', () => {
  const html = R(T(Cluster, { children: T('a', { href: '#' }, 'a') }));
  assert.match(html, /class="ottili-cluster/);
});

test('Kbd renders a keyboard shortcut', () => {
  const html = R(T(Kbd, { children: 'Ctrl+S' }));
  assert.match(html, /<kbd[^>]*>/);
  assert.match(html, /Ctrl\+S/);
});

test('VisuallyHidden keeps content in the accessibility tree', () => {
  const html = R(T(VisuallyHidden, { children: 'label' }));
  assert.match(html, /class="ottili-visually-hidden"[^>]*>label<\//);
});

test('Icon has an accessible name', () => {
  const html = R(T(Icon, { name: 'check', labelKey: 'foundation.action.close' }));
  assert.match(html, /aria-label="Close"/);
  assert.match(html, /ottili-icon[^"]*"/);
});

test('EmptyState renders the empty state panel with a live region', () => {
  const html = R(T(EmptyState, { titleKey: 'foundation.state.empty.title' }));
  assert.match(html, /data-ottili-state="empty"/);
  assert.match(html, /role="status"/);
  assert.match(html, /aria-live="polite"/);
});

test('Stack and Grid render their hooks', () => {
  assert.match(R(T(Stack, { children: 'a' })), /class="ottili-stack/);
  assert.match(R(T(Grid, { children: 'a' })), /class="ottili-grid/);
  assert.match(R(T(Inline, { children: 'a' })), /class="ottili-inline/);
  assert.match(R(T(Box, { children: 'a' })), /class="ottili-box/);
});

test('Text renders its type class', () => {
  assert.match(R(T(Text, { children: 'x' })), /ottili-text--base/);
});
