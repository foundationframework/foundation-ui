/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 PASS 3/3 EXPAND (GAP-24).
 *
 * Pass 1 shipped the happy path; pass 2 the cross-group keyboard walk, the virtualized
 * window, the office-consent blocked row and the i18n override contract. This pass covers
 * what neither could reach from a static render: the live-region announcement contract of
 * the empty result, the exact DOM placement of the no-result message (a sibling of the
 * listbox, never a child — the `aria-required-children` fix), the `aria-activedescendant`
 * invariant across the whole flattened list, the double-activation idempotency guard at the
 * behaviour boundary, and the recents-only contract.
 *
 * Written first; all expected to fail until the implementation lands.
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

describe('CommandPalette renderer — PASS 3/3 EXPAND (GAP-24)', () => {
  it('announces an empty result through a live region, never a listbox child', async () => {
    const search = vi.fn(async () => [] as SearchGroup[]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'zzz');
    const status = await screen.findByRole('status');
    expect(status).toBeTruthy();
    // The listbox must own no non-option child: the status paragraph is a sibling, not inside it.
    const listbox = screen.getByRole('listbox');
    expect(listbox.contains(status)).toBe(false);
    // And the status is not an alert: an empty search is a transition, not a failure.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps aria-activedescendant in sync as the flattened list changes', async () => {
    const search = vi.fn(async () => [
      group('pages', [rec('p1', 'Page One', 'pages')]),
      group('commands', [rec('c1', 'Create Invoice'), rec('c2', 'Delete Invoice')]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'invoice');
    await settle();
    const input = screen.getByRole('combobox') as HTMLElement;
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-p1');
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-c1');
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-c2');
    // Wrapping walks back to the first result overall, not the first in the current group.
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    expect(input.getAttribute('aria-activedescendant')).toBe('p-option-p1');
  });

  it('fires onSelect exactly once per activation and never for a blocked row (idempotency)', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [
      group('commands', [
        rec('blocked', 'Blocked row', 'commands', { state: 'approval_pending', approval_id: 'apr_1' }),
        rec('ok', 'Open Invoice', 'commands'),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'invoice');
    await settle();
    const input = screen.getByRole('combobox');
    // The blocked row is first in the flat list; Enter on it must not call onSelect.
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).not.toHaveBeenCalled();
    // Move to the actionable row and activate it: the first real activation.
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
    // A second Enter on the same row is a no-op: the activatedRef guard blocks re-activation.
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
    // Moving back to the blocked row and pressing Enter must not add a second activation.
    act(() => { fireEvent.keyDown(input, { key: 'ArrowDown' }); });
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('shows recents when the query is empty and hides them once the actor types', async () => {
    const search = vi.fn(async () => [group('commands', [rec('a', 'Create Invoice')])]);
    R(createElement(CommandPalette, {
      id: 'p',
      search,
      onSelect: () => {},
      recents: [rec('r1', 'Recent Thing')],
    }));
    open('p');
    expect(await screen.findByText('Recent Thing')).toBeTruthy();
    expect(screen.queryByText('Create Invoice')).toBeNull();
    expect(search).not.toHaveBeenCalled();
    type('p', 'invoice');
    await settle();
    expect(await screen.findByText('Create Invoice')).toBeTruthy();
    expect(screen.queryByText('Recent Thing')).toBeNull();
    expect(search).toHaveBeenCalled();
  });
});
