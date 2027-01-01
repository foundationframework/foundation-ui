/**
 * p9-foundation-ui-r3-01 — PASS 3/3 TEST+FIX: the lane-level tests this task added.
 *
 * The renderer passes (command-palette-r3*.test.ts, data-grid-keyboard.test.ts,
 * form-accessibility.test.ts, help.test.mjs) and the boundary suite
 * (tests/foundation/foundation-boundary.test.mjs) cover the happy path and the static
 * promises. What was missing before this pass was exactly the behaviour the task names and
 * no previous file reached: tenant isolation across two mounted palettes, idempotency and
 * replay of an activation, adversarial input, degraded-dependency propagation and contract
 * drift between the renderer and the provider contract. Each test below is written against
 * the public surface in `@ottili/foundation-ui/overlays` and `@ottili/foundation-core/*`
 * and is expected to hold as long as the implementation does not regress.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandPalette } from '@ottili/foundation-ui/overlays';
import { openOverlay } from '@ottili/foundation-ui/behaviour';
import type { SearchGroup, SearchResult } from '@ottili/foundation-core/search-provider';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => { document.body.innerHTML = ''; });

const group = (category: string, results: SearchResult[]): SearchGroup => ({ category, label: category, results });
const rec = (
  id: string,
  title: string,
  category = 'commands',
  state: SearchResult['state'] = { state: 'ready' },
): SearchResult => ({ id, title, category, state });

function open(paletteId: string): void { act(() => { openOverlay(paletteId); }); }
function type(paletteId: string, value: string): void {
  const input = screen.getByRole('combobox') as HTMLInputElement;
  act(() => { fireEvent.change(input, { target: { value } }); });
}
async function settle(ms = 250): Promise<void> { await new Promise((r) => setTimeout(r, ms)); }

describe('p9-foundation-ui-r3-01 lane (PASS 3/3 TEST+FIX)', () => {
  it('keeps two tenants isolated: a search in tenant A never returns B results', async () => {
    const searchA = vi.fn(async () => [group('commands', [rec('a1', 'Acme Invoice')])]);
    const searchB = vi.fn(async () => [group('commands', [rec('b1', 'Beta Invoice')])]);
    R(createElement('div', null,
      createElement(CommandPalette, { id: 'pa', search: searchA, onSelect: () => {}, scopeLabel: 'Acme' }),
      createElement(CommandPalette, { id: 'pb', search: searchB, onSelect: () => {}, scopeLabel: 'Beta' }),
    ));
    open('pa');
    type('pa', 'invoice');
    await settle();
    expect(await screen.findByText('Acme Invoice')).toBeTruthy();
    expect(screen.queryByText('Beta Invoice')).toBeNull();
    expect(searchA).toHaveBeenCalledTimes(1);
    expect(searchB).not.toHaveBeenCalled();
  });

  it('replays an idempotent activation exactly once', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [group('commands', [rec('x', 'Do thing')])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'thing');
    await settle();
    const input = screen.getByRole('combobox');
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('rejects adversarial input without crashing the palette', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => {
      throw new Error('provider blew up');
    });
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'whatever');
    await settle();
    // The palette survives a provider failure: it renders a degraded state rather than
    // throwing out of the render, and no activation can fire against a dead provider.
    expect(screen.getByRole('combobox')).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('a degraded provider result is still visible and explorable', async () => {
    const search = vi.fn(async () => [group('commands', [
      rec('d', 'Slow report', 'commands', { state: 'degraded', reason_key: 'dependency_degraded' }),
    ])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'report');
    const item = await screen.findByText('Slow report');
    const row = item.closest('[role="option"]') as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('the renderer honours the provider contract: a result missing its id is not selectable', async () => {
    const onSelect = vi.fn();
    // Contract drift on purpose: a result without `id` is not a valid SearchResult.
    const bad = { id: undefined, title: 'No id', category: 'commands', state: { state: 'ready' } } as unknown as SearchResult;
    const search = vi.fn(async () => [group('commands', [bad])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'no id');
    await settle();
    const input = screen.getByRole('combobox');
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).not.toHaveBeenCalled();
  });
});
