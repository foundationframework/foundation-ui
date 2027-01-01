'use client';
// @ottili/foundation-ui — internal helper `./classnames`
//
// The one class-joiner every module in this package uses, kept in a leaf module so a component
// that needs it for its own output does not have to import the whole primitives module (which
// would make `./primitives/layout` and `./primitives` circular with each other).
//
// No v1 source: v1's `lib/cx.ts` was a one-liner each component duplicated; v2 consolidates it.
//
/** Join truthy class-name parts with a single space, dropping empty entries. */
export function classNames(
  ...parts: readonly (string | false | null | undefined)[]
): string {
  return parts.filter((p): p is string => typeof p === 'string' && p.length > 0).join(' ');
}
