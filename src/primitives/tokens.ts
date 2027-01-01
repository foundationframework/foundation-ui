'use client';
// @ottili/foundation-ui — internal module `./primitives/tokens`
//
// The one place a primitive resolves a design token to a CSS custom property. Every primitive
// reads through here rather than spelling `var(--ottili-*)` inline, because the property name is
// the contract: rename a token in the design layer and this file is the single spot that breaks,
// not twenty components that each guessed a slightly different kebab form.
//
// No v1 source: v1 spelled its tokens as a `theme` object passed down; v2's generative theme
// exposes them as custom properties, and this module is the adapter.

/** The motion duration tokens, in milliseconds. */
export type DurationToken = 'instant' | 'fast' | 'base' | 'slow' | 'persistent';

/** The density tokens that scale a control's padding and target. */
export type DensityToken = 'compact' | 'comfortable' | 'spacious';

const durationVar = (token: DurationToken): string => `var(--ottili-motion-duration-${token})`;
const densityVar = (token: DensityToken): string => `var(--ottili-density-${token})`;

/** Resolve a motion duration token to its CSS variable. */
export function duration(token: DurationToken): string {
  return durationVar(token);
}

/** Resolve a density token to its CSS variable. */
export function density(token: DensityToken): string {
  return densityVar(token);
}

/** The CSS variable holding the current reduced-motion preference. */
export const MOTION_REDUCE_VAR = 'var(--ottili-motion-reduced)';
