/**
 * Breakpoints — SoT §16.2.
 *
 * ```
 * xs   0–479
 * sm   480–767
 * md   768–1023
 * lg   1024–1279
 * xl   1280–1535
 * 2xl  1536+
 * ```
 *
 * A contract rather than a comment, because v1's design system had three different hand-picked
 * numbers doing this job — `1024` and `720` in `shell.css`, `760` in `tokens.css` — and none of
 * them was a §16.2 boundary. Two consequences followed from that:
 *
 * **An off-by-one at the tablet boundary.** `@media (max-width: 1024px)` includes 1024, which
 * §16.2 puts in `lg`. At exactly 1024 CSS pixels the sidebar became a fixed-position drawer
 * while the rest of the layout still reserved desktop space for it — a real gap on a very
 * common viewport, and precisely the width a 1024×768 tablet reports in landscape.
 *
 * **`720` and `760` split the phone layout in two.** Between them the flow builder stacked
 * while the topbar had not yet compacted, which is a layout nobody designed and nobody would
 * have chosen.
 *
 * Ported from Foundation v1 (packages/foundation/ui/src/tokens/breakpoints.ts) unchanged -- a
 * real gap, no v2 equivalent found anywhere in foundation-ui or foundation-design. Only the
 * `BREAKPOINTS`/`Breakpoint` constant this file depends on is carried over from v1's
 * tokens.ts, inlined here rather than porting that whole file: tokens.ts's colour/spacing/
 * shadow tokens are superseded by v2's real generative colour-ramp theming
 * (`foundation-design/tokens.ts`'s `PLATFORM_SEEDS`/`rampFromSeed`), the same finding already
 * made for `extension-sdk`'s `product-accent.ts`. Breakpoints are a different, unrelated
 * concern (responsive layout, not colour) that v2 never built at all.
 *
 * Not ported: the CSS-file-reading test group at the bottom of v1's own
 * `__tests__/breakpoints.test.ts`, which asserted these numbers against v1's shipped
 * `shell.css`/`tokens.css`. This repo has no equivalent stylesheet yet -- that assertion has
 * nothing to check against until this package's real CSS is ported, not before.
 */

/** §16.2's ranges, in pixels, narrowest first. */
export const BREAKPOINTS = { xs: 0, sm: 480, md: 768, lg: 1024, xl: 1280, "2xl": 1536 } as const;
export type Breakpoint = keyof typeof BREAKPOINTS;

/** §16.2's ranges, narrowest first. The order the resolution below depends on. */
export const BREAKPOINT_NAMES = ["xs", "sm", "md", "lg", "xl", "2xl"] as const;

export type BreakpointName = Breakpoint;

/**
 * The widest breakpoint whose lower bound the width has reached.
 *
 * Ranges are half-open — `[min, next min)` — so 1023 is `md` and 1024 is `lg`, with no width
 * belonging to two. That sounds obvious and is exactly what the old `max-width: 1024px` got
 * wrong.
 */
export function resolveBreakpoint(width: number): BreakpointName {
  let current: BreakpointName = "xs";
  for (const name of BREAKPOINT_NAMES) {
    if (width >= BREAKPOINTS[name]) current = name;
  }
  return current;
}

/** Whether a width is in `name`'s range or a wider one. */
export function isAtLeast(width: number, name: BreakpointName): boolean {
  return width >= BREAKPOINTS[name];
}

/**
 * Layout classes §16.3 and §16.4 are written against.
 *
 * The chapter describes behaviour for "tablet" and "mobile" rather than for `md` and `sm`, and
 * mapping that once here beats every component deciding for itself which breakpoints count as
 * a tablet.
 */
export type ViewportClass = "mobile" | "tablet" | "desktop";

/** Phones: §16.4's single column, drawer navigation and fullscreen dialogs. */
export const MOBILE_MAX_WIDTH = BREAKPOINTS.md - 1; // 767

/** Tablets: §16.3's overlay sidebar and inspector. */
export const TABLET_MAX_WIDTH = BREAKPOINTS.lg - 1; // 1023

export function resolveViewportClass(width: number): ViewportClass {
  if (width <= MOBILE_MAX_WIDTH) return "mobile";
  if (width <= TABLET_MAX_WIDTH) return "tablet";
  return "desktop";
}

/**
 * A `min-width` media query for a breakpoint.
 *
 * Mobile-first direction even though §16.1 is desktop-first in *design*: `min-width` queries
 * compose without overlapping, which is the property that stops the off-by-one this module
 * exists to fix.
 */
export function atLeast(name: BreakpointName): string {
  return `(min-width: ${BREAKPOINTS[name]}px)`;
}

/**
 * A `max-width` media query covering everything below a breakpoint.
 *
 * Uses `.98px` rather than the integer below, because a CSS pixel is not an integer: a browser
 * at a fractional zoom level reports 1023.5, which `max-width: 1023px` and `min-width: 1024px`
 * both exclude, leaving a sliver of widths with no layout at all.
 */
export function below(name: BreakpointName): string {
  return `(max-width: ${BREAKPOINTS[name] - 0.02}px)`;
}

/** Exactly one breakpoint's range. */
export function only(name: BreakpointName): string {
  const index = BREAKPOINT_NAMES.indexOf(name);
  const next = BREAKPOINT_NAMES[index + 1];
  return next ? `${atLeast(name)} and ${below(next)}` : atLeast(name);
}

/**
 * Container-query sizes for reusable components — §16.2, *"Reusable Components nutzen
 * bevorzugt Container Queries."*
 *
 * The distinction the chapter is drawing: a viewport query asks how big the *window* is, and a
 * component inside a 360px inspector on a 2560px monitor needs the narrow layout anyway. Every
 * shared capability surface can be mounted in a page, a panel, an inspector or a widget slot,
 * so its own width is the only honest input.
 *
 * Deliberately fewer names than the viewport scale. A component has two or three useful
 * layouts, not six, and offering six invites arrangements nobody will ever see.
 */
export const CONTAINER_SIZES = {
  /** Inspector rail, narrow widget slot. */
  narrow: 380,
  /** Half a split view, a wide widget. */
  medium: 640,
} as const;

export type ContainerSize = keyof typeof CONTAINER_SIZES | "wide";

export function resolveContainerSize(width: number): ContainerSize {
  if (width < CONTAINER_SIZES.narrow) return "narrow";
  if (width < CONTAINER_SIZES.medium) return "medium";
  return "wide";
}
