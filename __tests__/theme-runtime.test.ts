// The theme runtime: putting a profile on an element, and keeping it current.
//
// What matters is what the DOM looks like *after a change*: a second profile must replace the
// first without leaving a trace of it (a stale accent or a stale `data-ottili-radius` is a page
// that looks half like one look and half like another), and a watcher must announce a newer
// revision once and never overlap itself.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, render } from '@testing-library/react';
import {
  DEFAULT_THEME_PROFILE,
  THEME_SETS,
  type ThemeProfile,
} from '@ottili/foundation-design';
import {
  applyThemeProfile,
  useThemeProfile,
  watchThemeProfile,
} from '../src/theme-runtime.js';

const profile = (setId: string, patch: Partial<ThemeProfile['knobs']> = {}, mode: ThemeProfile['mode'] = 'light'): ThemeProfile => {
  const set = THEME_SETS.find((candidate) => candidate.id === setId)!;
  return { ...DEFAULT_THEME_PROFILE, set: setId, mode, knobs: { ...set.knobs, ...patch } };
};

const attributes = (element: HTMLElement): Record<string, string> =>
  Object.fromEntries(Array.from(element.attributes).map((a) => [a.name, a.value]));

describe('applyThemeProfile', () => {
  let element: HTMLElement;
  beforeEach(() => {
    element = document.createElement('div');
    document.body.append(element);
  });
  afterEach(() => element.remove());

  it('writes the set, the knobs and the appearance as attributes', () => {
    applyThemeProfile(element, profile('ottili-ink', { radius: 'round' }, 'dark'));
    expect(element.getAttribute('data-ottili-set')).toBe('ottili-ink');
    expect(element.getAttribute('data-ottili-sidebar')).toBe('ink');
    expect(element.getAttribute('data-ottili-radius')).toBe('round');
    expect(element.getAttribute('data-ottili-mode')).toBe('dark');
    expect(element.getAttribute('data-ottili-theme')).toBe('ottili');
  });

  it('writes an accent through the CSSOM, and only the properties the accent owns', () => {
    applyThemeProfile(element, profile('ottili-standard', { accent: '#0f766e' }));
    const written = Array.from(element.style);
    expect(written.length).toBeGreaterThan(0);
    expect(written.every((name) => name.startsWith('--ottili-color-'))).toBe(true);
    expect(element.getAttribute('style')).toContain('--ottili-color-fill-brand');
  });

  it('replaces the previous profile completely: no stale attribute, no stale accent', () => {
    applyThemeProfile(element, profile('ottili-ink', { radius: 'round', accent: '#e11d48', density: 'compact' }, 'dark'));
    expect(element.style.length).toBeGreaterThan(0);

    applyThemeProfile(element, profile('ottili-standard'));
    expect(element.getAttribute('data-ottili-set')).toBe('ottili-standard');
    expect(element.hasAttribute('data-ottili-radius')).toBe(false);
    expect(element.hasAttribute('data-ottili-sidebar')).toBe(false);
    expect(element.getAttribute('data-ottili-density')).toBe('comfortable');
    expect(element.getAttribute('data-ottili-mode')).toBe('light');
    expect(element.style.length).toBe(0);
  });

  it('leaves attributes it did not write alone, and its cleanup removes only its own', () => {
    element.setAttribute('data-ottili-app', 'platform.console');
    element.style.setProperty('--product-own', '1');
    const remove = applyThemeProfile(element, profile('ottili-paper', { accent: '#0f766e' }));
    remove();
    expect(attributes(element)).toEqual({ 'data-ottili-app': 'platform.console', style: '--product-own: 1;' });
  });
});

describe('system colour mode', () => {
  const original = window.matchMedia;
  afterEach(() => {
    window.matchMedia = original;
  });

  function fakeMedia(initialDark: boolean) {
    let dark = initialDark;
    const listeners = new Set<() => void>();
    window.matchMedia = ((query: string) => ({
      get matches() {
        return query.includes('dark') ? dark : false;
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    })) as unknown as typeof window.matchMedia;
    return (next: boolean) => {
      dark = next;
      for (const listener of listeners) listener();
    };
  }

  function Probe(props: { readonly value: ThemeProfile }) {
    useThemeProfile('document', props.value);
    return null;
  }

  it('follows the system while the profile says so, and not otherwise', () => {
    const setSystemDark = fakeMedia(false);
    const { rerender, unmount } = render(createElement(Probe, { value: profile('ottili-standard', {}, 'system') }));
    expect(document.documentElement.getAttribute('data-ottili-mode')).toBe('light');

    act(() => setSystemDark(true));
    expect(document.documentElement.getAttribute('data-ottili-mode')).toBe('dark');

    // A brand that fixes light mode is not moved by the system.
    rerender(createElement(Probe, { value: profile('ottili-standard', {}, 'light') }));
    expect(document.documentElement.getAttribute('data-ottili-mode')).toBe('light');
    act(() => setSystemDark(false));
    act(() => setSystemDark(true));
    expect(document.documentElement.getAttribute('data-ottili-mode')).toBe('light');

    unmount();
    expect(document.documentElement.hasAttribute('data-ottili-set')).toBe(false);
  });
});

describe('watchThemeProfile', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const settle = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
  };

  it('announces a newer revision once, and not the one already on screen', async () => {
    const read = vi.fn().mockResolvedValue({ value: 'a', revision: 'rev:1' });
    const onChange = vi.fn();
    const stop = watchThemeProfile({ read, onChange, revision: 'rev:1', intervalMs: 1000 });

    await settle(1000);
    expect(read).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();

    read.mockResolvedValue({ value: 'b', revision: 'rev:2' });
    await settle(1000);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ value: 'b', revision: 'rev:2' });

    await settle(3000);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it('never overlaps itself, survives a failed read, and stops when told to', async () => {
    let release: (value: { value: unknown; revision: string | null }) => void = () => {};
    const read = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
      .mockRejectedValueOnce(new Error('platform down'))
      .mockResolvedValue({ value: 'c', revision: 'rev:3' });
    const onChange = vi.fn();
    const onError = vi.fn();
    const stop = watchThemeProfile({ read, onChange, onError, revision: null, intervalMs: 1000 });

    await settle(1000);
    expect(read).toHaveBeenCalledTimes(1);
    // The first read is still in flight: a visibility change must not start a second one.
    document.dispatchEvent(new Event('visibilitychange'));
    await settle(10);
    expect(read).toHaveBeenCalledTimes(1);

    release({ value: 'x', revision: null });
    await settle(1000);
    expect(onError).toHaveBeenCalledTimes(1);

    await settle(1000);
    expect(onChange).toHaveBeenCalledWith({ value: 'c', revision: 'rev:3' });

    stop();
    const calls = read.mock.calls.length;
    await settle(5000);
    expect(read.mock.calls.length).toBe(calls);
  });
});
