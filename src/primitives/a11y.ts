'use client';
// @ottili/foundation-ui — internal module `./primitives/a11y`
//
// The accessibility helpers every primitive shares. Kept in a leaf so a component that only needs
// `resolveIconName` does not pull in `./overlays`, and so the rules are proven in one place rather
// than re-derived per component — a per-component derivation is how two buttons end up with
// different answers to "what is this control called?".
//
// No v1 source: v1's primitives each inlined their own naming logic; this consolidates it.

import { type ReactNode } from 'react';
import { AccessibleNameMissing } from '../primitives.js';

/** The minimum touch-target size, in pixels, WCAG 2.2 SC 2.5.5. */
export const MIN_TARGET_PX = 24;

/** The minimum touch-target size as a CSS length. */
export const MIN_TARGET_CSS = `${MIN_TARGET_PX}px`;

/** The ARIA live region politeness levels this package uses. */
export const LIVE_POLITE = 'polite' as const;
export const LIVE_ASSERTIVE = 'assertive' as const;

/** The role used for a status message that should be announced once and then ignored. */
export const STATUS_ROLE = 'status' as const;

/** The ARIA live region politeness levels this package uses. */
export type LivePoliteness = 'polite' | 'assertive';

/**
 * The keyboard map every interactive role publishes. A component that does not publish one is
 * not interactive: the contract exists so a reviewer can read the map and derive the test list
 * without opening the component.
 */
export interface KeyboardMap {
  readonly [key: string]: string;
}

/**
 * Return a `tabindex` value that keeps an element out of the tab order while still letting it
 * receive programmatic focus. Returns `undefined` when the flag is off so the attribute is
 * omitted rather than set to the string `"false"`, which some browsers read as focusable.
 */
export function focusableWhen(flag: boolean | undefined): string | undefined {
  return flag === true ? undefined : '-2';
}

/**
 * Build an accessible name for an icon-only control from a message key.
 *
 * The component never renders the label visibly: an icon button that shows its label is a button
 * with text, which is a different component. The name lives in `aria-label` and the visible glyph
 * is `aria-hidden`, which is the pattern the WAI-ARIA Authoring Practices prescribe for
 * icon-only buttons (see the "Accessible Name" computation rules).
 */
export interface IconNameOptions {
  readonly labelKey?: string;
  readonly label?: string;
  readonly labelledBy?: string;
}

export function resolveIconName(
  component: string,
  translate: (key: string) => string,
  options: IconNameOptions,
): { readonly 'aria-label'?: string; readonly 'aria-labelledby'?: string } {
  if (options.labelledBy !== undefined) return { 'aria-labelledby': options.labelledBy };
  if (options.label !== undefined) return { 'aria-label': options.label };
  if (options.labelKey !== undefined) return { 'aria-label': translate(options.labelKey) };
  throw new AccessibleNameMissing(component);
}
