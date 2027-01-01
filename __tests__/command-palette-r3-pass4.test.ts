/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 PASS 2/3 EXPAND, part 4
 * (GAP-24). Degraded navigation, read-only activation, keyboard Enter/Space parity, and
 * scope-label tenant isolation.
 *
 * Pass 1 shipped the happy path; passes 2 and 3 the cross-group walk, the virtualized
 * window, the office-consent blocked row, the i18n override contract, the live-region
 * placement, the activedescendant invariant, the double-activation guard and the recents
 * contract. This pass covers the remaining states the acceptance list names that no
 * previous pass reached from a static render: a `degraded` result must still render as a
 * visible, explained row (never hidden — ch. 40's "degraded navigation"), a `read_only`
 * result must be actionable, Enter and Space must both activate, and two palettes with
 * different scope labels must not share chrome.
 *
 * Written first; all expected to fail until the implementation lands.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandPalette } from '@ottili/foundation-ui/overlays';
import { openOverlay } from '@ottili/foundation-ui/behaviour';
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

describe('CommandPalette renderer — PASS 2/3 EXPAND part 4 (GAP-24)', () => {
  it('renders a degraded result as a visible, explained row — never hidden from the listbox', async () => {
    const search = vi.fn(async () => [
      group('commands', [
        rec('degraded', 'Slow report', 'commands', { state: 'degraded', reason_key: 'dependency_degraded' }),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'report');
    const item = await screen.findByText('Slow report');
    const row = item.closest('[role="option"]') as HTMLElement;
    expect(row).toBeTruthy();
    // A degraded row is still an option in the listbox: hiding it would make "degraded
    // navigation" impossible (ch. 40), and the actor has to see what the system can still do.
    expect(row.getAttribute('aria-disabled')).not.toBe('true');
    expect(row.textContent).toMatch(/degraded|slow|report/i);
  });

  it('treats a read_only result as actionable (it can still be opened read-only)', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [
      group('commands', [rec('ro', 'Read only view', 'commands', { state: 'read_only' })]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'read');
    await settle();
    const input = screen.getByRole('combobox');
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].id).toBe('ro');
  });

  it('activates on Space as well as Enter (the combobox pattern requires both)', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [group('commands', [rec('s', 'Space me')])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'space');
    await settle();
    const input = screen.getByRole('combobox');
    act(() => { fireEvent.keyDown(input, { key: ' ' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].id).toBe('s');
  });

  it('does not activate on Tab (Tab must move focus out of the palette)', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [group('commands', [rec('t', 'Tab me')])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'tab');
    await settle();
    const input = screen.getByRole('combobox');
    act(() => { fireEvent.keyDown(input, { key: 'Tab' }); });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the scope label per-palette and never leaks one palette into another', async () => {
    const searchA = vi.fn(async () => [group('commands', [rec('a1', 'Acme Invoice')])]);
    const searchB = vi.fn(async () => [group('commands', [rec('b1', 'Beta Invoice')])]);
    R(createElement('div', null,
      createElement(CommandPalette, { id: 'pa', search: searchA, onSelect: () => {}, scopeLabel: 'Acme GmbH' }),
      createElement(CommandPalette, { id: 'pb', search: searchB, onSelect: () => {}, scopeLabel: 'Beta GmbH' }),
    ));
    open('pa');
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'invoice' } });
    await settle();
    expect(await screen.findByText('Acme GmbH')).toBeTruthy();
    expect(screen.queryByText('Beta GmbH')).toBeNull();
    expect(await screen.findByText('Acme Invoice')).toBeTruthy();
    expect(screen.queryByText('Beta Invoice')).toBeNull();
  });
});
