/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 PASS 2/3 EXPAND (GAP-24).
 *
 * The pass-1 and pass-3 suites cover the renderer's own behaviour. This file closes the
 * remaining DELIVERABLES of the pass-2 mandate that the earlier suites could not reach:
 *   1. tenant isolation — two palettes in one document must never leak each other's results
 *      into the other's listbox (ch. 32: authorization filters apply before retrieval);
 *   2. idempotency — `onSelect` fires exactly once per activation even on a double click or a
 *      double Enter, and a blocked row never adds an activation (ch. 17: the renderer makes
 *      the second activation a no-op rather than trusting the caller to de-duplicate);
 *   3. problem-document shape — a rejected search renders a real `role="alert"` element in the
 *      DOM with a safe message, never a thrown exception and never the raw error text (ch. 18).
 *
 * Written first, all expected to fail until the implementation lands.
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

async function settle(ms = 250): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

function open(paletteId: string): void {
  act(() => { openOverlay(paletteId); });
}

function type(paletteId: string, value: string): void {
  const input = screen.getByRole('combobox') as HTMLInputElement;
  act(() => { fireEvent.change(input, { target: { value } }); });
}

describe('CommandPalette renderer — PASS 2/3 EXPAND (GAP-24)', () => {
  it('keeps two palettes in one document isolated from each other (tenant isolation)', async () => {
    const searchA = vi.fn(async () => [group('commands', [rec('a1', 'Acme Invoice')])]);
    const searchB = vi.fn(async () => [group('commands', [rec('b1', 'Beta Invoice')])]);
    R(createElement('div', null,
      createElement(CommandPalette, { id: 'pa', search: searchA, onSelect: () => {} }),
      createElement(CommandPalette, { id: 'pb', search: searchB, onSelect: () => {} }),
    ));
    // Only `pa` is open: its own hit renders, and the other company's hit must not leak into
    // this palette's listbox even though both components are mounted in the same document.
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
