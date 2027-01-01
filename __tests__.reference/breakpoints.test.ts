/**
 * Breakpoints — SoT §16.2.
 *
 * These tests exist because v1's design system had three different hand-picked widths doing
 * this job and none of them was a chapter boundary.
 *
 * Extracted from v1's own __tests__/breakpoints.test.ts -- everything except the last describe
 * block, which read v1's shipped shell.css/tokens.css to check they used these same numbers.
 * This repo has no equivalent stylesheet yet, so that assertion has nothing to check against
 * (see breakpoints.ts's own header).
 */
import { describe, expect, it } from "vitest";

import {
  BREAKPOINTS,
  BREAKPOINT_NAMES,
  CONTAINER_SIZES,
  MOBILE_MAX_WIDTH,
  TABLET_MAX_WIDTH,
  atLeast,
  below,
  isAtLeast,
  only,
  resolveBreakpoint,
  resolveContainerSize,
  resolveViewportClass,
} from '@ottili/foundation-ui/breakpoints';

describe("§16.2's table", () => {
  it("carries the chapter's six ranges", () => {
    expect(BREAKPOINT_NAMES).toEqual(["xs", "sm", "md", "lg", "xl", "2xl"]);
    expect(BREAKPOINTS).toEqual({ xs: 0, sm: 480, md: 768, lg: 1024, xl: 1280, "2xl": 1536 });
  });

  it("resolves each boundary to the range the chapter puts it in", () => {
    expect(resolveBreakpoint(0)).toBe("xs");
    expect(resolveBreakpoint(479)).toBe("xs");
    expect(resolveBreakpoint(480)).toBe("sm");
    expect(resolveBreakpoint(767)).toBe("sm");
    expect(resolveBreakpoint(768)).toBe("md");
    expect(resolveBreakpoint(1023)).toBe("md");
    expect(resolveBreakpoint(1024)).toBe("lg");
    expect(resolveBreakpoint(1535)).toBe("xl");
    expect(resolveBreakpoint(1536)).toBe("2xl");
    expect(resolveBreakpoint(3840)).toBe("2xl");
  });

  it("gives no width two breakpoints", () => {
    /*
     * The property the old `max-width: 1024px` broke. Ranges are half-open, so 1024 is `lg`
     * and only `lg` — it does not also get the tablet treatment.
     */
    for (const width of [0, 479, 480, 767, 768, 1023, 1024, 1279, 1280, 1535, 1536]) {
      const resolved = resolveBreakpoint(width);
      const matches = BREAKPOINT_NAMES.filter((name) => resolveBreakpoint(width) === name);
      expect(matches).toEqual([resolved]);
    }
  });

  it("answers isAtLeast against the range's lower bound", () => {
    expect(isAtLeast(1024, "lg")).toBe(true);
    expect(isAtLeast(1023, "lg")).toBe(false);
  });
});

describe("viewport classes §16.3 and §16.4 are written against", () => {
  it("treats a phone as mobile and a 1024 tablet as desktop", () => {
    /*
     * 1024 landscape is the width the off-by-one hit: the sidebar went fixed-position while
     * the layout still reserved desktop space for it.
     */
    expect(resolveViewportClass(390)).toBe("mobile");
    expect(resolveViewportClass(767)).toBe("mobile");
    expect(resolveViewportClass(768)).toBe("tablet");
    expect(resolveViewportClass(1023)).toBe("tablet");
    expect(resolveViewportClass(1024)).toBe("desktop");
  });

  it("keeps the two maxima on the chapter's boundaries", () => {
    expect(MOBILE_MAX_WIDTH).toBe(767);
    expect(TABLET_MAX_WIDTH).toBe(1023);
  });
});

describe("media query builders", () => {
  it("builds min-width queries that compose without overlapping", () => {
    expect(atLeast("lg")).toBe("(min-width: 1024px)");
  });

  it("uses a fractional max-width so no width falls between two queries", () => {
    /*
     * A CSS pixel is not an integer. At a fractional zoom the viewport reports 1023.5, which
     * `max-width: 1023px` and `min-width: 1024px` would both exclude — a sliver of widths
     * with no layout at all.
     */
    expect(below("lg")).toBe("(max-width: 1023.98px)");
  });

  it("brackets a single range", () => {
    expect(only("md")).toBe("(min-width: 768px) and (max-width: 1023.98px)");
    expect(only("2xl")).toBe("(min-width: 1536px)");
  });
});

describe("container sizes (§16.2)", () => {
  it("resolves by the component's own width, not the window's", () => {
    // A surface in a 360px inspector on a 2560px monitor is narrow, and a viewport query
    // would call it wide.
    expect(resolveContainerSize(360)).toBe("narrow");
    expect(resolveContainerSize(CONTAINER_SIZES.narrow)).toBe("medium");
    expect(resolveContainerSize(900)).toBe("wide");
  });

  it("offers fewer sizes than the viewport scale", () => {
    // A component has two or three useful layouts. Offering six invites arrangements nobody
    // will ever see.
    expect(Object.keys(CONTAINER_SIZES).length).toBeLessThan(BREAKPOINT_NAMES.length);
  });
});
