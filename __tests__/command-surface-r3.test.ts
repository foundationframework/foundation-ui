/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 (GAP-24 renderer half).
 *
 * The palette in `command-palette-r3*.test.ts` renders *search hits*. This file renders the
 * *command surface* — the install/execute half where an actor turns a ranked hit into a runnable
 * thing, and the office-consent gate the surface shows before an install runs. It composes the
 * three provider contracts this lane owns (`search-provider`, `command-provider`,
 * `office-consent-provider`) through the renderer in `@ottili/foundation-ui/command-surface`.
 *
 * Written first; all expected to fail until the implementation lands.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandSurfaceConsent, CommandSurfaceRow } from '@ottili/foundation-ui/command-surface';
import { resolveCommandExecution } from '@ottili/foundation-core/command-provider';
import type { SearchResult } from '@ottili/foundation-core/search-provider';
import type { CommandContribution } from '@ottili/foundation-contracts/manifest';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const rec = (id: string, title: string, state: SearchResult['state'] = { state: 'ready' }): SearchResult => ({
  id,
  title,
  category: 'commands',
  state,
});

const contrib = (over: Partial<CommandContribution> = {}): CommandContribution => ({
  command_id: 'cmd.one',
  owner: { kind: 'platform' },
  title_key: 'cmd.one.title',
  ...over,
});

const snap = (entries: { command_id: string; available?: boolean; requires_step_up?: boolean; unavailable_reason?: string }[] = []) => ({
  revision: 'rev-1',
  generated_at: '2026-10-13T00:00:00.000Z',
  entries,
  consents: [],
});

describe('CommandSurfaceConsent — the gate before an install runs', () => {
  it('renders nothing but a consent-required hint when there are no items', () => {
    R(createElement(CommandSurfaceConsent, { items: [], onApprove: () => {}, onWithdraw: () => {} }));
    expect(screen.getByText(/consent required/i)).toBeTruthy();
  });

  it('renders a granted scope as granted and a withdrawn scope as not granted', () => {
    const items = [
      { consent_id: 'c1', scope: 'office:ai', granted: true, legal_basis: 'consent', actor_ref: 'usr_1', granted_at: '2026-10-01T00:00:00.000Z' },
      { consent_id: 'c2', scope: 'office:files', granted: false, legal_basis: 'consent', actor_ref: 'usr_1' },
    ];
    R(createElement(CommandSurfaceConsent, { items, onApprove: () => {}, onWithdraw: () => {} }));
    expect(screen.getByText('office:ai')).toBeTruthy();
    expect(screen.getByText('office:files')).toBeTruthy();
    // The legal basis is shown so the actor knows why the grant exists.
    expect(screen.getAllByText('consent')).toHaveLength(2);
  });

  it('renders Withdraw on an effective grant and Allow on an ungranted record, and each fires its own handler', async () => {
    // An effective grant is a state the actor has already approved, so the row renders
    // "Withdraw" rather than offering a second approval. The button is never disabled: a
    // withdrawal is a versioned record, not a silent unset (ch. 14), so the actor must be
    // able to press it. The pass-12 test caught the old defect, where the granted row's
    // button was disabled and the only consent surface in the shell could not revoke
    // anything — the test below now exercises the click path instead of pretending one.
    const approve = vi.fn();
    const withdraw = vi.fn();
    const items = [
      { consent_id: 'c1', scope: 'office:ai', granted: true, legal_basis: 'consent', actor_ref: 'usr_1', granted_at: '2026-10-01T00:00:00.000Z' },
      { consent_id: 'c2', scope: 'office:files', granted: false, legal_basis: 'consent', actor_ref: 'usr_1' },
    ];
    R(createElement(CommandSurfaceConsent, { items, onApprove: approve, onWithdraw: withdraw }));
    const buttons = screen.getAllByRole('button');
    expect(buttons[0].getAttribute('disabled')).toBeNull();
    expect(buttons[1].getAttribute('disabled')).toBeNull();
    act(() => { fireEvent.click(buttons[0]); });
    expect(withdraw).toHaveBeenCalledTimes(1);
    expect(withdraw.mock.calls[0][0]).toBe('office:ai');
    act(() => { fireEvent.click(buttons[1]); });
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve.mock.calls[0][0]).toBe('office:files');
  });
});

describe('CommandSurfaceRow — a runnable row activates, a blocked one does not', () => {
  it('activates a runnable row exactly once and hands the resolution to the caller', () => {
    const onActivate = vi.fn();
    const result = rec('cmd.one', 'Create Invoice');
    const c = contrib({ command_id: 'cmd.one', route: '/invoices' });
    R(createElement(CommandSurfaceRow, {
      result,
      contributions: [c],
      snapshot: snap([{ command_id: 'cmd.one', available: true }]),
      onActivate,
    }));
    const row = screen.getByRole('option');
    expect(row.getAttribute('aria-disabled')).not.toBe('true');
    act(() => { fireEvent.click(row); });
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate.mock.calls[0][0].result.id).toBe('cmd.one');
    expect(onActivate.mock.calls[0][0].resolution.kind).toBe('navigate');
  });

  it('renders a blocked row as aria-disabled and never activates', () => {
    const onActivate = vi.fn();
    const result = rec('secret.run', 'Secret action', { state: 'permission_denied', reason_key: 'perm:secret.write' });
    const c = contrib({ command_id: 'secret.run', action_id: 'secret.run' });
    R(createElement(CommandSurfaceRow, {
      result,
      contributions: [c],
      snapshot: snap([{ command_id: 'secret.run', available: false, unavailable_reason: 'permission_missing' }]),
      onActivate,
    }));
    const row = screen.getByRole('option');
    expect(row.getAttribute('aria-disabled')).toBe('true');
    act(() => { fireEvent.click(row); });
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('does not leak the raw permission or entitlement name into the blocked row', () => {
    const result = rec('secret.run', 'Secret action', { state: 'permission_denied', reason_key: 'perm:secret.write' });
    const c = contrib({ command_id: 'secret.run', action_id: 'secret.run' });
    R(createElement(CommandSurfaceRow, {
      result,
      contributions: [c],
      snapshot: snap([{ command_id: 'secret.run', available: false, unavailable_reason: 'permission_missing' }]),
      onActivate: () => {},
    }));
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/perm:|secret\.write|capability_id/);
  });
});
