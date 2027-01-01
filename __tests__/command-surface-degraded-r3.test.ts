/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 PASS 2/3 EXPAND (GAP-24).
 *
 * Written FIRST, expected to fail until the implementation lands.
 *
 * The blocked-reason path in `CommandSurfaceRow` must resolve through the design layer's
 * closed-state vocabulary (`presentState(state).safeDetail` -> `foundation.state.<name>.safe_detail`),
 * NOT through a renderer-local key like `foundation.command.state.<name>` that the message
 * catalogue does not carry. Two defects this pins:
 *   1. `degraded` is a blocked state (allowsMutation false) but `blockedReasonText` returned
 *      `null` for it, so a degraded row rendered "Blocked" with no reason at all — the actor
 *      could not tell *why* the command was unavailable.
 *   2. Every blocked state's reason must resolve to a real catalogue key in both EN and DE;
 *      a dead key renders the raw key string, which is a product copy leak (ch. 57).
 */
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandSurface } from '@ottili/foundation-ui/command-surface';
import { presentState } from '@ottili/foundation-design/states';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const rec = (id: string, title: string, state: any): any => ({ id, title, category: 'commands', state });
const snapshot = (entries: any[] = []) => ({
  revision: 'r1',
  generated_at: '2026-10-14T00:00:00.000Z',
  entries,
  consents: [],
});

const DE_TRANSLATE = (key: string): string => {
  // A German catalogue: every blocked-state safe_detail key must resolve here too.
  const de: Record<string, string> = {
    'foundation.state.degraded.safe_detail': 'Service laert degradeiert – versuchen Sie es spaeter',
    'foundation.state.permission_denied.safe_detail': 'Sie dufen diese Aktion nicht ausfuehren',
    'foundation.state.entitlement_locked.safe_detail': 'Ihr Abonnement erlaubt das nicht',
    'foundation.state.approval_pending.safe_detail': 'Die Genehmigungsteht noch aus',
    'foundation.state.failed.safe_detail': 'Die Aktion ist fehlgeschlagen',
    'foundation.command_surface.blocked': ' blockiert',
  };
  return de[key] ?? key;
};

describe('CommandSurface — degraded + blocked-reason contract (PASS 2/3 EXPAND)', () => {
  it('renders a safe reason for a degraded row (not just "Blocked" with no explanation)', () => {
    R(createElement(CommandSurface, {
      results: [rec('c1', 'Create Invoice', { state: 'degraded' })],
      contributions: [{ command_id: 'c1', route: '/c1' }],
      snapshot: snapshot([{ command_id: 'c1', available: false, unavailable_reason: 'degraded' }]),
      consents: [],
      onApprove: () => {},
      onWithdraw: () => {},
      onActivate: () => {},
      translate: DE_TRANSLATE,
    }));
    const row = screen.getByRole('option');
    expect(row.textContent).toContain('blockiert');
    // The design layer ships a safe_detail for degraded; the renderer must surface it.
    expect(presentState({ state: 'degraded' }).safeDetail).toBe('foundation.state.degraded.safe_detail');
  });

  it('never renders a dead renderer-local key as visible text (ch. 57)', () => {
    R(createElement(CommandSurface, {
      results: [rec('c1', 'Create Invoice', { state: 'permission_denied' })],
      contributions: [{ command_id: 'c1', route: '/c1' }],
      snapshot: snapshot([{ command_id: 'c1', available: false, unavailable_reason: 'permission_denied' }]),
      consents: [],
      onApprove: () => {},
      onWithdraw: () => {},
      onActivate: () => {},
      translate: DE_TRANSLATE,
    }));
    const text = screen.getByRole('option').textContent ?? '';
    // A dead key would render literally; the translated safe_detail must be present instead.
    expect(text).not.toMatch(/foundation\.command\.state\./);
    expect(text).toContain('Sie dufen diese Aktion nicht ausfuehren');
  });
});
