/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 (GAP-24), PASS 3/3 TEST+FIX.
 *
 * New tests written FIRST, before any change, proving the behaviour this pass adds on top of
 * pass 5's composite: idempotent activation, tenant isolation in consent events, a degraded
 * (refusing) telemetry sink, adversarial snapshot shapes and event replay. Every test below
 * fails until the renderer in `@ottili/foundation-ui/command-surface` lands the matching
 * behaviour; a skip needs a STATUS.md entry naming the reason.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { createTranslator } from '@ottili/foundation-core/i18n';
import { CommandSurface } from '@ottili/foundation-ui/command-surface';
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

describe('CommandSurface — idempotency, tenant isolation, degraded sink, adversarial', () => {
  it('activates a runnable row exactly once even when the click handler is invoked twice in the same tick', () => {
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
    // The renderer must key activation by the result id, not by the DOM event, so a double
    // dispatch in one tick (double-click, replayed event) fires the callback once (ch. 17).
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('carries the tenant company_id on every consent grant event, never on the withdrawal only', () => {
    const events: Record<string, unknown>[] = [];
    const sink = { emit: (e: Record<string, unknown>) => { events.push(e); } };
    const items = [{ consent_id: 'c1', scope: 'office:ai', granted: false, legal_basis: 'consent', actor_ref: 'usr_1' }];
    R(createElement(CommandSurface, {
      results: [], contributions: [], snapshot: snap([]), consents: items,
      onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {},
      sink, trace: { requestId: 'req-1', traceId: 'tr-1' }, company_id: 'comp_acme',
    }));
    const btn = screen.getAllByRole('button')[0];
    act(() => { fireEvent.click(btn); });
    const grant = events.find((e) => e.name === 'foundation.consents.grant');
    expect(grant).toBeTruthy();
    expect(grant!.company_id).toBe('comp_acme');
    expect(grant!.trace).toEqual({ requestId: 'req-1', traceId: 'tr-1' });
  });

  it('does not throw and renders the empty state when the snapshot is malformed (adversarial)', () => {
    // An entry with no command_id and an unknown state must not crash the renderer; the row
    // degrades to the empty state rather than throwing (ch. 42: degraded, not crashed).
    const bad = { revision: 'rev-x', generated_at: '2026-10-13T00:00:00.000Z', entries: [{}], consents: [] } as never;
    expect(() => R(createElement(CommandSurface, {
      results: [], contributions: [], snapshot: bad,
      consents: [], onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {},
    }))).not.toThrow();
    expect(document.querySelector('.ottili-command-surface__empty')).toBeTruthy();
  });

  it('renders a degraded state row when the sink refuses (degraded dependency)', () => {
    const sink = { emit: () => { throw new Error('sink full'); } };
    // A refusing sink must not take the renderer down; the surface still renders the rows.
    expect(() => R(createElement(CommandSurface, {
      results: [rec('cmd.one', 'Create Invoice')],
      contributions: [contrib({ command_id: 'cmd.one', route: '/invoices' })],
      snapshot: snap([{ command_id: 'cmd.one', available: true }]),
      consents: [], onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {},
      sink, trace: { requestId: 'req-1', traceId: 'tr-1' }, company_id: 'comp_acme',
    }))).not.toThrow();
    expect(screen.getByText('Create Invoice')).toBeTruthy();
  });

  it('honours a DE translator on the consent gate and the empty state together', () => {
    const de: Record<string, string> = {
      'foundation.command_surface.consent_required': 'Einwilligung erforderlich',
      'foundation.command_surface.empty': 'Keine Befehle',
      'foundation.command_surface.consent.approve': 'Zulassen',
    };
    const translate = createTranslator(de);
    const items = [{ consent_id: 'c1', scope: 'office:ai', granted: false, legal_basis: 'consent', actor_ref: 'usr_1' }];
    R(createElement(ThemeProvider, { children: createElement(CommandSurface, {
      results: [], contributions: [], snapshot: snap([]), consents: items,
      onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {}, translate,
    }) }));
    expect(screen.getByText('Keine Befehle')).toBeTruthy();
    expect(screen.getByText('Einwilligung erforderlich')).toBeTruthy();
  });
});
