/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 (GAP-24), pass 12.
 *
 * Written FIRST, expected to fail until the implementation lands. The pass-11 regression sweep
 * found that the composite's consent gate had never been tested for its own landmark
 * semantics: it rendered `role="group"` with an `aria-label`, but nothing asserted that the
 * heading is *visible text* (not only an aria-label) and that the approve/withdraw buttons
 * carry accessible names. A gate whose only copy is an aria-label is invisible to a sighted
 * actor, which is the same defect class the pass-3 DE test caught for the blocked reason.
 *
 * The translator passed here is the real DE catalogue from `@ottili/foundation-design/messages`
 * (DE), not a hand-written fragment: the gate must resolve every label through the catalogue
 * the way a DE shell would, so "Zulassen" and "Entziehen" are what actually render.
 */
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { createTranslator } from '@ottili/foundation-core/i18n';
import { DE } from '@ottili/foundation-design/messages';
import { CommandSurfaceConsent } from '@ottili/foundation-ui/command-surface';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const de = createTranslator(DE);
const granted = (over: Partial<any> = {}) => ({
  consent_id: 'c1', scope: 'office:export', granted: true, legal_basis: 'consent',
  actor_ref: 'u1', company_ref: 'co-1', granted_at: '2026-10-13T00:00:00.000Z', ...over,
});
const ungranted = (over: Partial<any> = {}) => ({
  consent_id: 'c2', scope: 'office:import', granted: false, legal_basis: 'consent',
  actor_ref: 'u1', company_ref: 'co-1', ...over,
});

describe('CommandSurfaceConsent gate — pass 12 (GAP-24)', () => {
  it('renders a visible heading, not only an aria-label, so sighted actors read the gate', () => {
    R(createElement(CommandSurfaceConsent, {
      items: [granted()],
      onApprove: () => {},
      onWithdraw: () => {},
      translate: de,
    }));
    expect(screen.getByText('Einwilligung erforderlich')).toBeTruthy();
  });

  it('exposes the gate as a group landmark with an accessible name', () => {
    R(createElement(CommandSurfaceConsent, {
      items: [granted()],
      onApprove: () => {},
      onWithdraw: () => {},
      translate: de,
    }));
    const group = screen.getByRole('group');
    expect(group.getAttribute('aria-label')).toBe('Einwilligung erforderlich');
  });

  it('the approve button is labelled from the DE catalogue, not the English fallback', () => {
    R(createElement(CommandSurfaceConsent, {
      items: [ungranted()],
      onApprove: vi.fn(),
      onWithdraw: vi.fn(),
      translate: de,
    }));
    expect(screen.getByText('Zulassen')).toBeTruthy();
    expect(screen.queryByText('Allow')).toBeNull();
  });

  it('a granted record renders Withdraw (Entziehen) and a click fires onWithdraw once', () => {
    const onWithdraw = vi.fn();
    R(createElement(CommandSurfaceConsent, {
      items: [granted()],
      onApprove: () => {},
      onWithdraw,
      translate: de,
    }));
    expect(screen.getByText('Entziehen')).toBeTruthy();
    const btn = screen.getByText('Entziehen');
    expect(btn.getAttribute('aria-label')).toBe('Entziehen');
    act(() => { fireEvent.click(btn); });
    expect(onWithdraw).toHaveBeenCalledTimes(1);
    expect(onWithdraw).toHaveBeenCalledWith('office:export');
  });
});
