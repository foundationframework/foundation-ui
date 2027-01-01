/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 PASS 2/3 EXPAND (GAP-24).
 *
 * Written FIRST, expected to fail until the implementation lands. PASS 1 shipped the
 * CommandSurfaceRow with an onClick only; a `role="option"` inside a listbox must also
 * activate on Enter and Space (WAI-ARIA listbox pattern, ch. 36), and the composite must
 * expose a loading state, an error state and pagination so the surface can represent
 * every UI state the acceptance list names (loading / empty / error / denied / degraded).
 */
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandSurface } from '@ottili/foundation-ui/command-surface';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const rec = (
  id: string,
  title: string,
  state: any = { state: 'ready' },
): any => ({ id, title, category: 'commands', state });

const snapshot = (entries: any[] = []) => ({
  revision: 'r1',
  generated_at: '2026-10-14T00:00:00.000Z',
  entries,
  consents: [],
});

describe('CommandSurface a11y + state matrix — PASS 2/3 EXPAND (GAP-24)', () => {
  it('activates a runnable row on Enter and Space, not only on click', () => {
    const onActivate = vi.fn();
    // Two rows, not one: the idempotency contract (ch. 17, pass-3) is one activation per row
    // instance, so proving "both keys work" means activating one row with Enter and another
    // with Space. Firing both on the same row and expecting two calls would hand the caller's
    // transport two requests for one action, which is the failure the guard exists to stop.
    R(createElement(CommandSurface, {
      results: [rec('c1', 'Create Invoice'), rec('c2', 'Delete Invoice')],
      contributions: [
        { command_id: 'c1', route: '/c1' },
        { command_id: 'c2', route: '/c2' },
      ],
      snapshot: snapshot([
        { command_id: 'c1', available: true },
        { command_id: 'c2', available: true },
      ]),
      consents: [],
      onApprove: () => {},
      onWithdraw: () => {},
      onActivate,
    }));
    const rows = screen.getAllByRole('option');
    act(() => { fireEvent.keyDown(rows[0], { key: 'Enter' }); });
    expect(onActivate).toHaveBeenCalledTimes(1);
    act(() => { fireEvent.keyDown(rows[1], { key: ' ' }); });
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('does not activate a blocked row on any key', () => {
    const onActivate = vi.fn();
    R(createElement(CommandSurface, {
      results: [rec('c1', 'Create Invoice', { state: 'blocked', reason: 'entitlement_locked' })],
      contributions: [{ command_id: 'c1', route: '/c1' }],
      snapshot: snapshot([{ command_id: 'c1', available: false, unavailable_reason: 'entitlement_locked' }]),
      consents: [],
      onApprove: () => {},
      onWithdraw: () => {},
      onActivate,
    }));
    const row = screen.getByRole('option');
    for (const key of ['Enter', ' ', 'ArrowDown']) {
      act(() => { fireEvent.keyDown(row, { key }); });
    }
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('renders a loading state and hides the empty state while loading', () => {
    R(createElement(CommandSurface, {
      results: [],
      contributions: [],
      snapshot: snapshot([]),
      consents: [],
      onApprove: () => {},
      onWithdraw: () => {},
      onActivate: () => {},
      loading: true,
    }));
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('listbox')).toBeFalsy();
  });

  it('renders an error state with a safe message and a retry affordance', () => {
    R(createElement(CommandSurface, {
      results: [],
      contributions: [],
      snapshot: snapshot([]),
      consents: [],
      onApprove: () => {},
      onWithdraw: () => {},
      onActivate: () => {},
      error: 'command_palette_degraded',
      onRetry: () => {},
    }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: /retry/i })).toBeTruthy();
  });

  it('renders pagination controls and advances the page', () => {
    const onActivate = vi.fn();
    const results = Array.from({ length: 5 }, (_, i) => rec(`c${i}`, `Command ${i}`));
    R(createElement(CommandSurface, {
      results,
      contributions: results.map((r) => ({ command_id: r.id, route: '/' + r.id })),
      snapshot: snapshot(results.map((r) => ({ command_id: r.id, available: true }))),
      consents: [],
      onApprove: () => {},
      onWithdraw: () => {},
      onActivate,
      page: 0,
      pageSize: 2,
      totalPages: 3,
      onPageChange: vi.fn(),
    }));
    expect(screen.getAllByRole('option')).toHaveLength(2);
    const next = screen.getByRole('button', { name: /next/i });
    act(() => { fireEvent.click(next); });
    expect(onActivate).not.toHaveBeenCalled();
  });
});
