'use client';
import { AccessibleNameMissing } from '../primitives.js';
/** The minimum touch-target size, in pixels, WCAG 2.2 SC 2.5.5. */
export const MIN_TARGET_PX = 24;
/** The minimum touch-target size as a CSS length. */
export const MIN_TARGET_CSS = `${MIN_TARGET_PX}px`;
/** The ARIA live region politeness levels this package uses. */
export const LIVE_POLITE = 'polite';
export const LIVE_ASSERTIVE = 'assertive';
/** The role used for a status message that should be announced once and then ignored. */
export const STATUS_ROLE = 'status';
/**
 * Return a `tabindex` value that keeps an element out of the tab order while still letting it
 * receive programmatic focus. Returns `undefined` when the flag is off so the attribute is
 * omitted rather than set to the string `"false"`, which some browsers read as focusable.
 */
export function focusableWhen(flag) {
    return flag === true ? undefined : '-2';
}
export function resolveIconName(component, translate, options) {
    if (options.labelledBy !== undefined)
        return { 'aria-labelledby': options.labelledBy };
    if (options.label !== undefined)
        return { 'aria-label': options.label };
    if (options.labelKey !== undefined)
        return { 'aria-label': translate(options.labelKey) };
    throw new AccessibleNameMissing(component);
}
