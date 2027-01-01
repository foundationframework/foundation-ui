/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 (GAP-24).
 *
 * The palette is a renderer over provider contracts. These tests exercise the renderer's own
 * behaviour — ranking, target resolution, blocked-state rendering, office-consent items —
 * rather than the server, which the probe in `docs/m1/lanes/p9-foundation-ui/probes/` covers.
 *
 * The palette is closed by default (its layer carries `hidden`); the behaviour bus owns open/close,
 * so the test opens it through `openOverlay` exactly like a trigger click would. Search is
 * debounced 160 ms, so assertions wait for the promise to settle.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandPalette } from '@ottili/foundation-ui/overlays';
import { openOverlay } from '@ottili/foundation-ui/behaviour';
import type { SearchGroup, SearchResult } from '@ottili/foundation-core/search-provider';
import type { CommandContribution } from '@ottili/foundation-contracts/manifest';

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

describe('CommandPalette renderer (GAP-24)', () => {
  it('renders the ranked results the provider returns, grouped by category', async () => {
    const search = vi.fn(async () => [
      group('commands', [rec('a', 'Create Invoice'), rec('b', 'Delete Invoice')]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'invoice');
    expect(await screen.findByText('Create Invoice')).toBeTruthy();
    expect(await screen.findByText('Delete Invoice')).toBeTruthy();
    expect(search).toHaveBeenCalled();
  });

  it('resolves a command target to exactly one kind — never two', async () => {
    const { commandTarget } = await import('@ottili/foundation-core/commands');
    const both: CommandContribution = {
      command_id: 'bad', owner: { kind: 'platform' }, title_key: 'bad',
      route: '/x', action_id: 'x.run',
    } as CommandContribution;
    const target = commandTarget(both);
    expect(target.kind).toBe('invalid');
    expect((target as { reason: string }).reason).toBe('ambiguous_target');
  });

  it('renders an office-consent item as a blocked, explained row rather than a runnable one', async () => {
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
    expect(row.textContent).toMatch(/consent|approval|pending/i);
  });

  it('does not leak permission or capability names into the blocked row', async () => {
    const search = vi.fn(async () => [
      group('commands', [
        rec('denied', 'Secret action', 'commands', { state: 'permission_denied', reason_key: 'perm:secret.write' }),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'secret');
    const item = await screen.findByText('Secret action');
    const row = item.closest('[role="option"]') as HTMLElement;
    const text = row?.textContent ?? '';
    expect(text).not.toMatch(/perm:|capability_id|secret\.write/);
  });

  it('announces search failure as an alert, not as a hint', async () => {
    const search = vi.fn(async () => { throw new Error('boom'); });
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'x');
    const alert = await screen.findByRole('alert');
    expect(alert).toBeTruthy();
  });
  it('renders recents when the query is empty and shows nothing until the actor types', async () => {
    const search = vi.fn(async () => [group('commands', [rec('a', 'Create Invoice')])]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {}, recents: [rec('r1', 'Recent Thing')] }));
    open('p');
    // No query yet: the recents row is the only option and the search provider is not called.
    expect(await screen.findByText('Recent Thing')).toBeTruthy();
    expect(screen.queryByText('Create Invoice')).toBeNull();
    expect(search).not.toHaveBeenCalled();
  });

  it('treats a result with no state as actionable and a denied/locked result as blocked', async () => {
    const search = vi.fn(async () => [
      group('commands', [
        rec('none', 'No state', 'commands', undefined),
        rec('locked', 'Locked row', 'commands', { state: 'entitlement_locked' }),
        rec('errored', 'Errored row', 'commands', { state: 'failed' }),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'row');
    await settle();
    const none = (await screen.findByText('No state')).closest('[role="option"]') as HTMLElement;
    expect(none.getAttribute('aria-disabled')).not.toBe('true');
    const locked = (await screen.findByText('Locked row')).closest('[role="option"]') as HTMLElement;
    expect(locked.getAttribute('aria-disabled')).toBe('true');
    const errored = (await screen.findByText('Errored row')).closest('[role="option"]') as HTMLElement;
    expect(errored.getAttribute('aria-disabled')).toBe('true');
  });

  it('survives hostile queries without throwing or leaking the query text', async () => {
    // Every value trims to a non-empty string, so the search provider is always called and the
    // palette always reaches the empty-result branch. Whitespace-only queries are deliberately
    // excluded: the component treats them as "no query" and shows recents instead.
    const hostile = ['x'.repeat(1000), '😀😀😀', '\u0000bad\u0000', 'a b c', '   x   '];
    const search = vi.fn(async () => [] as SearchGroup[]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    const input = screen.getByRole('combobox') as HTMLInputElement;
    for (const value of hostile) {
      act(() => { fireEvent.change(input, { target: { value } }); });
    }
    await settle();
    // The palette never throws on hostile input, renders a polite status for the empty result,
    // never an alert, and never surfaces the raw hostile payload as a capability name.
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body.innerHTML).not.toContain('\u0000');
    expect(document.body.innerHTML).not.toContain('😀');
  });

  it('does not duplicate results when the same query is typed twice (idempotent render)', async () => {
    let calls = 0;
    const search = vi.fn(async () => {
      calls += 1;
      return [group('commands', [rec('a', 'Create Invoice')])];
    });
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    const input = screen.getByRole('combobox') as HTMLInputElement;
    act(() => { fireEvent.change(input, { target: { value: 'invoice' } }); });
    await settle();
    // Typing the identical value again is a no-op at the React level (state bails out when
    // Object.is holds), so the provider is not re-called — the idempotency claim here is that
    // the row is rendered exactly once, never duplicated.
    act(() => { fireEvent.change(input, { target: { value: 'invoice' } }); });
    await settle();
    expect(await screen.findAllByText('Create Invoice')).toHaveLength(1);
    expect(calls).toBeGreaterThanOrEqual(1);
  });

  it('renders an empty provider result as a polite status, not as an alert', async () => {
    const search = vi.fn(async () => [] as SearchGroup[]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect: () => {} }));
    open('p');
    type('p', 'zzz');
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the palette open and usable after a blocked-row Enter (idempotency)', async () => {
    const onSelect = vi.fn();
    const search = vi.fn(async () => [
      group('commands', [
        rec('blocked', 'Blocked row', 'commands', { state: 'approval_pending', approval_id: 'apr_1' }),
      ]),
    ]);
    R(createElement(CommandPalette, { id: 'p', search, onSelect }));
    open('p');
    type('p', 'blocked');
    await settle();
    const input = screen.getByRole('combobox');
    act(() => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(onSelect).not.toHaveBeenCalled();
    // The palette stays open: the actor can still type.
    expect(screen.getByRole('combobox')).toBeTruthy();
  });
});