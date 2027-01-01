/**
 * Command surface and renderer — task p9-foundation-ui-r3-09 (GAP-24), pass 7.
 *
 * Written first; every test below fails until the implementation lands.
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

describe('CommandSurface — pass 7 EXPAND', () => {
  it('renders a loading state when results are still arriving', () => {
    R(createElement(CommandSurface, {
      results: [], contributions: [], snapshot: snap([]), consents: [],
      onApprove: () => {}, onWithdraw: () => {}, onActivate: () => {},
      translate: createTranslator({ 'foundation.command_surface.loading': 'Loading commands' }),
      loading: true,
    }));
    expect(screen.getByText('Loading commands')).toBeTruthy();
  });
});
