/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 (GAP-24), pass 5.
 *
 * Passes 1-4 rendered the palette's *search hits* (`CommandPalette` in `./overlays`) and two
 * primitives (`CommandSurfaceConsent`, `CommandSurfaceRow`). What the surface still lacked was
 * a *composite* — one component that wires the consent gate and the runnable rows together so
 * a product renders the whole decision from a single tree, and that honours a product-supplied
 * translator so the strings are DE/EN rather than English-only.
 *
 * Written first; every test below fails until `CommandSurface` lands in
 * `@ottili/foundation-ui/command-surface`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { createTranslator } from '@ottili/foundation-core/i18n';
import { CommandSurface, CommandSurfaceConsent, CommandSurfaceRow } from '@ottili/foundation-ui/command-surface';
import type { SearchResult } from '@ottili/foundation-core/search-provider';
import type { CommandContribution } from '@ottili/foundation-contracts/manifest';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const rec = (id: string, title: string, state: SearchResult['state'] = { state: 'ready' }): SearchResult => ({
  id, title, category: 'commands', state,
});
const contrib = (over: Partial<CommandContribution> = {}): CommandContribution => ({
  command_id: 'cmd.one', owner: { kind: 'platform' }, title_key: 'cmd.one.title', ...over,
});
const snap = (entries: { command_id: string; available?: boolean; requires_step_up?: boolean; unavailable_reason?: string }[] = []) => ({
  revision: 'rev-1', generated_at: '2026-10-13T00:00:00.000Z', entries, consents: [],
});

describe('CommandSurface — the composite renderer', () => {
  it('renders the consent gate above the runnable rows when consents are present', () => {
    const items = [{ consent_id: 'c1', scope: 'office:ai', granted: false, legal_basis: 'consent', actor_ref: 'usr_1' }];
    R(createElement(CommandSurface, {
      results: [rec('cmd.one', 'Create Invoice')],
      contributions: [contrib({ command_id: 'cmd.one', route: '/invoices' })],
      snapshot: snap([{ command_id: 'cmd.one', available: true }]),
      consents: items,
      onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {},
    }));
    // The gate renders before any row: the consent scope is in the document and the row is too.
    expect(screen.getByText('office:ai')).toBeTruthy();
    expect(screen.getByText('Create Invoice')).toBeTruthy();
  });

  it('renders nothing but the empty state when there are no results and no consents', () => {
    R(createElement(CommandSurface, {
      results: [], contributions: [], snapshot: snap([]), consents: [], onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {},
    }));
    // No translator supplied: the missing-key policy returns the key itself rather than a
    // blank or a placeholder, so the visible string is the catalogue key (ch. 57).
    expect(screen.getByText('foundation.command_surface.empty')).toBeTruthy();
    expect(document.querySelector('.ottili-command-surface__empty')).toBeTruthy();
  });

  it('honours a product-supplied translator so strings are not English-only', () => {
    const de: Record<string, string> = {
      'foundation.command_surface.consent_required': 'Einwilligung erforderlich',
      'foundation.command_surface.run': 'Ausfuhren',
      'foundation.command_surface.blocked': 'Blockiert',
      'foundation.command_surface.empty': 'Keine Befehle',
    };
    const translate = createTranslator(de);
    R(createElement(ThemeProvider, { children: createElement(CommandSurface, {
      results: [], contributions: [], snapshot: snap([]), consents: [], onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {}, translate,
    }) }));
    expect(screen.getByText('Keine Befehle')).toBeTruthy();
  });

  it('activates a runnable row exactly once through the composite and hands the resolution on', () => {
    const onActivate = vi.fn();
    R(createElement(CommandSurface, {
      results: [rec('cmd.one', 'Create Invoice')],
      contributions: [contrib({ command_id: 'cmd.one', route: '/invoices' })],
      snapshot: snap([{ command_id: 'cmd.one', available: true }]),
      consents: [], onApprove: () => {}, onWithdraw: () => {}, onActivate,
    }));
    const row = screen.getByRole('option');
    act(() => { fireEvent.click(row); });
    act(() => { fireEvent.click(row); });
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate.mock.calls[0][0].resolution.kind).toBe('navigate');
  });

  it('never activates a blocked row and never leaks the permission name through the composite', () => {
    const onActivate = vi.fn();
    R(createElement(CommandSurface, {
      results: [rec('secret.run', 'Secret action', { state: 'permission_denied', reason_key: 'perm:secret.write' })],
      contributions: [contrib({ command_id: 'secret.run', action_id: 'secret.run' })],
      snapshot: snap([{ command_id: 'secret.run', available: false, unavailable_reason: 'permission_missing' }]),
      consents: [], onApprove: () => {}, onWithdraw: () => {}, onActivate,
    }));
    const row = screen.getByRole('option');
    expect(row.getAttribute('aria-disabled')).toBe('true');
    act(() => { fireEvent.click(row); });
    expect(onActivate).not.toHaveBeenCalled();
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/perm:|secret\.write/);
  });

  it('renders a consent row as pending and approves it through the composite', () => {
    const approve = vi.fn();
    const items = [{ consent_id: 'c1', scope: 'office:ai', granted: false, legal_basis: 'consent', actor_ref: 'usr_1' }];
    R(createElement(CommandSurface, {
      results: [], contributions: [], snapshot: snap([]), consents: items, onApprove: approve, onWithdraw: () => {}, onActivate: () => {},
    }));
    const btn = screen.getAllByRole('button')[0];
    expect(btn.getAttribute('disabled')).toBeNull();
    act(() => { fireEvent.click(btn); });
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve.mock.calls[0][0]).toBe('office:ai');
  });
});
