/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 PASS 2/3 EXPAND (GAP-24).
 *
 * Pass 1 shipped the palette's happy path. These tests cover what pass 1 could not reach from a
 * static render: cross-group keyboard walk, the virtualized window, the office-consent blocked
 * row's safe reason text, the i18n override contract, and the live-region announcement of an
 * empty result. Written first, all expected to fail until the implementation lands.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandPalette } from '@ottili/foundation-ui/overlays';
import { closeOverlay, openOverlay } from '@ottili/foundation-ui/behaviour';
import type { SearchGroup, SearchResult } from '@ottili/foundation-core/search-provider';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const group = (category: string, results: SearchResult[]): SearchGroup => ({
  category,
  label: category,
  results,
});

const rec = (
  id: string,
  title: string,
  category = 'commands',
  state: SearchResult['state'] = { state: 'ready' },
): SearchResult => ({ id, title, category, state });

function open(paletteId: string): void {
  act(() => { openOverlay(paletteId); });
}

function type(paletteId: string, value: string): void {
  const input = screen.getByRole('combobox') as HTMLInputElement;
  act(() => { fireEvent.change(input, { target: { value } }); });
}

async function settle(ms = 250): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

describe('CommandPalette renderer — PASS 2/3 EXPAND (GAP-24)', () => {
  it('walks the highlight across groups with ArrowDown and exposes aria-activedescendant', async () => {
    const search = vi.fn(async () => [
      group('pages', [rec('p1', 'Page One', 'pages')]),
      group('commands', [rec('c1', 'Create Invoice'), rec('c2', 'Delete Invoice')]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'invoice');
    await settle();
    // `aria-activedescendant` lives on the combobox (the WAI-ARIA combobox pattern), not on the
    // listbox it controls.
    const input = screen.getByRole('combobox') as HTMLElement;
    // flat[0] is the first result of the first group (pages), not the first of the group the
    // user typed into — the walk is over the flattened list, in render order.
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-p1');
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-c1');
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-c2');
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    // Wraps back to the first result overall, not the first in the current group.
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-p1');
  });

  it('renders a virtualized window when the result set outgrows the viewport', async () => {
    const results = Array.from({ length: 500 }, (_, i) => rec(`r${i}`, `Record ${i}`));
    const search = vi.fn(async () => [group('records', results)]);
    R(createElement(CommandPalette, {
      id: 'p',
      search,
      onSelect: () => {},
      virtualization: { rowHeight: 20, viewportHeight: 200, overscan: 0 },
    }));
    open('p');
    type('p', 'record');
    await settle();
    const html = document.body.innerHTML;
    expect(html).toContain('Record 0');
    expect(html).not.toContain('Record 499');
    expect(html).toContain('ottili-palette__spacer');
  });

  it('renders the office-consent blocked row with safe reason text, never the raw key', async () => {
    const search = vi.fn(async () => [
      group('commands', [
        rec('consent.sign', 'Sign consent', 'commands', { state: 'approval_pending', approval_id: 'apr_123' }),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'consent');
    const item = await screen.findByText('Sign consent');
    const row = item.closest('[role="option"]') as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.getAttribute('aria-disabled')).toBe('true');
    // The safe reason text is present; the raw approval id is not surfaced as a capability name.
    expect(row.textContent).toMatch(/consent|approval|pending/i);
    expect(row.textContent).not.toMatch(/approval_id|apr_123/);
  });

  it('honours per-caller i18n overrides for category headings and the listbox label', async () => {
    const search = vi.fn(async () => [group('commands', [rec('c1', 'Create Invoice')])]);
    R(createElement(CommandPalette, {
      id: 'p',
      search,
      onSelect: () => {},
      categoryLabels: { commands: 'Befehle' },
      uiLabels: { resultsLabel: 'Treffer' },
    }));
    open('p');
    type('p', 'invoice');
    await settle();
    expect(screen.getByText('Befehle')).toBeTruthy();
    expect(screen.getByRole('listbox').getAttribute('aria-label')).toBe('Treffer');
  });

  it('announces an empty result as a polite status, not as an alert', async () => {
    const search = vi.fn(async () => [] as SearchGroup[]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'zzzznotfound');
    await settle();
    const status = await screen.findByRole('status');
    expect(status).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // ---- deliverable 4: tenant isolation, idempotency and problem-document shape ----

  it('keeps two palettes in one document isolated from each other', async () => {
    const searchA = vi.fn(async () => [group('commands', [rec('a1', 'Acme Invoice')])]);
    const searchB = vi.fn(async () => [group('commands', [rec('b1', 'Beta Invoice')])]);
    R(createElement('div', null,
      createElement(CommandPalette, { id: 'pa', search: searchA, onSelect: () => {} }),
      createElement(CommandPalette, { id: 'pb', search: searchB, onSelect: () => {} }),
    ));
    // Only `pa` is open: its own hit renders, and the other company's hit must not leak into
    // this palette's listbox even though both components are mounted.
    open('pa');
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'invoice' } });
    await settle();
    expect(await screen.findByText('Acme Invoice')).toBeTruthy();
    expect(screen.queryByText('Beta Invoice')).toBeNull();
    // Closing pa and opening pb swaps the visible set without disturbing pa's state.
    act(() => { closeOverlay('pa'); });
    open('pb');
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'invoice' } });
    await settle();
    expect(await screen.findByText('Beta Invoice')).toBeTruthy();
    expect(screen.queryByText('Acme Invoice')).toBeNull();
  });

  it('fires onSelect exactly once per activation and never for a blocked row (idempotency)', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [
      group('commands', [
        rec('ok', 'Run me'),
        rec('blocked', 'Blocked row', 'commands', { state: 'approval_pending', approval_id: 'apr_1' }),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'run');
    await settle();
    const input = screen.getByRole('combobox');
    // flat[0] is 'ok' and activeIndex starts at 0, so Enter activates it directly.
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].id).toBe('ok');
    // Walk onto the blocked row and press Enter: a blocked row is not actionable, so the
    // callback is not called and the palette stays open.
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('renders a rejected search as a problem document with role="alert" and a safe message', async () => {
    const search = vi.fn(async () => { throw new Error('boom'); });
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'x');
    const alert = await screen.findByRole('alert');
    expect(alert).toBeTruthy();
    // The problem document is a real element in the DOM, not a thrown exception: the palette
    // stays open and the actor can still type and retry.
    expect(screen.getByRole('combobox')).toBeTruthy();
    expect(alert.textContent).not.toMatch(/boom|Error/);
  });
});
