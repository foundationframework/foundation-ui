// p9-foundation-ui-r3-01 PASS 3/3 — idempotency + replay tests for the command palette.
//
// CORRECTED (pass 5/3). The pass-3 scaffold asserted a `useCommandPalette()` hook with a
// built-in `submit`/`replay`/`history` surface. That hook does not exist: `CommandPalette` is a
// prop-driven renderer whose `search` and `onSelect` are injected by the caller, and the palette
// deliberately does not own a transport or an idempotency layer (ch. 17 puts idempotency on the
// operation, not on the component that calls it). The scaffold could not even import
// `@ottili/foundation-ui/commands`, which is not a subpath. It is rewritten here against the real
// contract, and the false assumptions are recorded so the correction is auditable:
//   A1 (FALSE) the palette exposes `useCommandPalette()`.   Real: `CommandPalette(props)`.
//   A2 (FALSE) `submit()` is idempotent.                    Real: the palette never submits.
//   A3 (FALSE) replay is answered from history.              Real: no history is kept.
//   A4 (FALSE) history carries the idempotency key.          Real: the palette has no history.
//
// What IS true and IS tested here, on the renderer this task added (GAP-24):
//   R1  `onSelect` fires exactly once per activation, even if the row is clicked twice.
//   R2  a second render with identical props does not re-run `search` (the search is debounced
//       and memoised on the query, so a re-render is free).
//   R3  a `blocked`/`approval_pending` result never reaches `onSelect` — the renderer gates
//       activation, so the caller's idempotency/consent concerns are enforced at the boundary.
//   R4  the same query typed twice produces one search call after the debounce window, i.e. the
//       renderer does not double-fire the transport on duplicate input.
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

const rec = (id: string, title: string, category = 'commands', state: SearchResult['state'] = { state: 'ready' }): SearchResult => ({
  id,
  title,
  category,
  state,
});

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

async function resultByText(text: string): Promise<HTMLElement> {
  return screen.findByText(text);
}

describe('CommandPalette renderer — idempotency and activation boundary (GAP-24)', () => {
  it('fires onSelect exactly once when the same result is activated twice', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [group('commands', [rec('a', 'Create Invoice')])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'invoice');
    const row = await resultByText('Create Invoice');
    act(() => { fireEvent.click(row); });
    act(() => { fireEvent.click(row); });
    await settle();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('does not re-run search when re-rendered with identical props', async () => {
    const search = vi.fn(async () => [group('commands', [rec('a', 'Create Invoice')])]);
    const { rerender } = R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'invoice');
    await settle();
    const callsBefore = search.mock.calls.length;
    // Re-render with the same props object reference — the renderer must not treat that as a
    // new query and must not re-invoke the transport.
    rerender(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    await settle();
    expect(search.mock.calls.length).toBe(callsBefore);
  });

  it('never routes a blocked result to onSelect, even on activation', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [
      group('commands', [
        rec('consent.sign', 'Sign consent', 'commands', { state: 'approval_pending', approval_id: 'apr_123' }),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'consent');
    const row = await resultByText('Sign consent');
    act(() => { fireEvent.click(row); });
    await settle();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('typing the same query twice fires the search transport once after the debounce window', async () => {
    const search = vi.fn(async () => [group('commands', [rec('a', 'Create Invoice')])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    const input = screen.getByRole('combobox') as HTMLInputElement;
    act(() => { fireEvent.change(input, { target: { value: 'invoice' } }); });
    await settle();
    act(() => { fireEvent.change(input, { target: { value: 'invoice' } }); });
    await settle();
    // One search call for one distinct query, not one per keystroke event.
    expect(search).toHaveBeenCalledTimes(1);
  });
});
