'use client';
// @ottili/foundation-ui — subpath "./theme-runtime"
//
// Putting a theme profile on a page, and keeping it there when it changes.
//
// `theme.ts` bridges a *resolved token set* to a document. This module bridges a *theme profile*
// (`@ottili/foundation-design/theme-profile`) to a document, and it is the half that makes a look
// live: apply is idempotent and exact (a second call replaces the first, it does not pile up on
// it), the system colour mode is followed without a reload, and a product can watch the Platform
// for a newer profile and apply it the moment it arrives.
//
// Every product — the Console, HQ, LD3 — uses these same functions, so "the look changed" means
// the same thing everywhere.

import { useLayoutEffect, useMemo, useSyncExternalStore, type RefObject } from 'react';
import {
  resolveThemeProfile,
  type ResolvedThemeProfile,
  type ThemeProfile,
  type ThemeProfileContext,
} from '@ottili/foundation-design/theme-profile';
import type { ThemeMode } from '@ottili/foundation-design/themes';

export const MODULE_ID = 'ottili.foundation.ui/theme-runtime' as const;

/* ---------------------------------------------------------------------------- system mode */

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** What the person's system prefers right now. `light` where there is no window to ask. */
export function readSystemColourMode(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function subscribeSystemColourMode(notify: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

/** The system colour mode, re-read when the person changes it. */
export function useSystemColourMode(): ThemeMode {
  return useSyncExternalStore(subscribeSystemColourMode, readSystemColourMode, () => 'light');
}

/* ------------------------------------------------------------------------------- applying */

interface Applied {
  readonly attributes: readonly string[];
  readonly properties: readonly string[];
}

/** What this module wrote on each element, so the next apply can take exactly that away. */
const APPLIED = new WeakMap<HTMLElement, Applied>();

function clear(element: HTMLElement): void {
  const previous = APPLIED.get(element);
  if (previous === undefined) return;
  for (const name of previous.attributes) element.removeAttribute(name);
  for (const name of previous.properties) element.style.removeProperty(name);
  APPLIED.delete(element);
}

/**
 * Write a resolved profile onto an element: `<html>` for a whole product, or any container for a
 * scoped preview. The attributes carry the closed choices (the stylesheet resolves them without
 * script); the accent is written with `style.setProperty`, which a strict CSP allows where an
 * inline style attribute is refused.
 *
 * Replaces whatever an earlier call wrote, and returns a function that removes everything this
 * call wrote.
 */
export function applyResolvedThemeProfile(
  element: HTMLElement,
  resolved: ResolvedThemeProfile,
): () => void {
  clear(element);
  for (const [name, value] of Object.entries(resolved.attributes)) element.setAttribute(name, value);
  for (const [name, value] of Object.entries(resolved.properties)) element.style.setProperty(name, value);
  APPLIED.set(element, {
    attributes: Object.keys(resolved.attributes),
    properties: Object.keys(resolved.properties),
  });
  return () => clear(element);
}

/** Resolve a profile against the live system mode and apply it to an element. */
export function applyThemeProfile(
  element: HTMLElement,
  profile: ThemeProfile,
  context: ThemeProfileContext = {},
): () => void {
  return applyResolvedThemeProfile(
    element,
    resolveThemeProfile(profile, { systemMode: readSystemColourMode(), ...context }),
  );
}

export interface UseThemeProfileOptions {
  readonly themeId?: string;
  readonly person?: ThemeProfileContext['person'];
}

/**
 * Keep a profile applied to an element while a component is mounted.
 *
 * `target` is a ref to a container (a preview pane), or the string `document` for the page itself.
 * A layout effect, so the first paint already has the look; the profile may change on every
 * keystroke of an editor and each change is one attribute write, not a re-render of the tree.
 *
 * Returns what was resolved, so a component can read the effective appearance (for instance to
 * tell the person which mode the brand pinned).
 */
export function useThemeProfile(
  target: RefObject<HTMLElement | null> | 'document',
  profile: ThemeProfile,
  options: UseThemeProfileOptions = {},
): ResolvedThemeProfile {
  const systemMode = useSystemColourMode();
  const { themeId, person } = options;
  const resolved = useMemo(
    () =>
      resolveThemeProfile(profile, {
        systemMode,
        ...(themeId === undefined ? {} : { themeId }),
        ...(person === undefined ? {} : { person }),
      }),
    [profile, systemMode, themeId, person],
  );
  useLayoutEffect(() => {
    const element =
      target === 'document'
        ? typeof document === 'undefined'
          ? null
          : document.documentElement
        : target.current;
    if (element === null) return undefined;
    return applyResolvedThemeProfile(element, resolved);
  }, [target, resolved]);
  return resolved;
}

/* -------------------------------------------------------------------------------- watching */

export interface ThemeProfileRead {
  /** The stored value of the winning layer; read with `readThemeProfile`. */
  readonly value: unknown;
  /** The settings revision of that value; `null` while nothing has been stored. */
  readonly revision: string | null;
}

export interface WatchThemeProfileOptions {
  /** Ask the Platform for the profile this product should show right now. */
  readonly read: () => Promise<ThemeProfileRead>;
  /** Called when the revision differs from the last one seen. */
  readonly onChange: (read: ThemeProfileRead) => void;
  /** The revision already applied, so the first poll does not announce what is on screen. */
  readonly revision?: string | null;
  /** How often to ask while the page is visible. Default 20 seconds. */
  readonly intervalMs?: number;
  readonly onError?: (error: unknown) => void;
}

/**
 * Watch the Platform for a newer profile.
 *
 * Polls while the page is visible, once immediately when it becomes visible again (a tab that sat
 * in the background for an hour must not show the old look for another interval), and when the
 * network returns. Never overlaps itself, and a failed read is reported and retried at the next
 * tick: a product whose settings read is down keeps the look it has.
 *
 * This is deliberately a pull. The Platform's realtime channel is the better transport once the
 * settings service publishes `foundation.settings.updated` to it; the watcher's contract (call
 * `onChange` when the revision moves) does not change when that happens.
 */
export function watchThemeProfile(options: WatchThemeProfileOptions): () => void {
  const interval = options.intervalMs ?? 20_000;
  let seen = options.revision ?? null;
  let stopped = false;
  let inFlight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (): void => {
    if (stopped) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => void poll(), interval);
  };

  const poll = async (): Promise<void> => {
    if (stopped || inFlight) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      schedule();
      return;
    }
    inFlight = true;
    try {
      const read = await options.read();
      if (!stopped && read.revision !== seen) {
        seen = read.revision;
        options.onChange(read);
      }
    } catch (error) {
      options.onError?.(error);
    } finally {
      inFlight = false;
      schedule();
    }
  };

  const wake = (): void => void poll();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);
  if (typeof window !== 'undefined') window.addEventListener('online', wake);
  schedule();

  return () => {
    stopped = true;
    if (timer !== null) clearTimeout(timer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', wake);
    if (typeof window !== 'undefined') window.removeEventListener('online', wake);
  };
}

/* ------------------------------------------------------------------------------ same origin */

export interface ThemeProfileChannel {
  /** Tell the other tabs of this origin that the stored profile changed. */
  readonly announce: () => void;
  /** Listen for another tab's announcement. Returns the unsubscribe. */
  readonly listen: (listener: () => void) => () => void;
  readonly close: () => void;
}

/**
 * A same-origin signal between tabs, so a tab that publishes a look does not leave the person's
 * other tabs on the old one until the next poll. Where `BroadcastChannel` does not exist the
 * channel is inert and the poll does the work.
 */
export function createThemeProfileChannel(name: string): ThemeProfileChannel {
  if (typeof BroadcastChannel === 'undefined') {
    return { announce: () => {}, listen: () => () => {}, close: () => {} };
  }
  const channel = new BroadcastChannel(name);
  return {
    announce: () => channel.postMessage('changed'),
    listen: (listener) => {
      const handler = (): void => listener();
      channel.addEventListener('message', handler);
      return () => channel.removeEventListener('message', handler);
    },
    close: () => channel.close(),
  };
}
