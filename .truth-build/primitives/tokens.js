'use client';
const durationVar = (token) => `var(--ottili-motion-duration-${token})`;
const densityVar = (token) => `var(--ottili-density-${token})`;
/** Resolve a motion duration token to its CSS variable. */
export function duration(token) {
    return durationVar(token);
}
/** Resolve a density token to its CSS variable. */
export function density(token) {
    return densityVar(token);
}
/** The CSS variable holding the current reduced-motion preference. */
export const MOTION_REDUCE_VAR = 'var(--ottili-motion-reduced)';
