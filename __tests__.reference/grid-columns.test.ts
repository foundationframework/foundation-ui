/**
 * DataGrid column state — order, width, pinning (mission §5).
 *
 * Ported from Foundation v1's data/grid-columns.ts unchanged (see that file's own header).
 * v1's own coverage was only indirect, through a component-rendering test this repo has not
 * ported; this file exercises the functions directly instead.
 */
import { describe, expect, it } from "vitest";

import {
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  applyColumnOrder,
  applyColumnPinning,
  clampColumnWidth,
  computeVirtualWindow,
  moveColumn,
  resolveColumnLayout,
  type LayoutColumn,
} from '@ottili/foundation-ui/grid-columns';

const columns: LayoutColumn[] = [{ id: "a" }, { id: "b" }, { id: "c" }];

describe("clampColumnWidth", () => {
  it("clamps to the min and max", () => {
    expect(clampColumnWidth(10)).toBe(MIN_COLUMN_WIDTH);
    expect(clampColumnWidth(5000)).toBe(MAX_COLUMN_WIDTH);
    expect(clampColumnWidth(200)).toBe(200);
  });

  it("falls back to the minimum for a non-finite value", () => {
    expect(clampColumnWidth(NaN)).toBe(MIN_COLUMN_WIDTH);
    expect(clampColumnWidth(Infinity)).toBe(MIN_COLUMN_WIDTH);
  });
});

describe("applyColumnOrder", () => {
  it("orders columns per a saved order", () => {
    expect(applyColumnOrder(columns, ["c", "a"]).map((c) => c.id)).toEqual(["c", "a", "b"]);
  });

  it("drops ids the grid no longer has", () => {
    expect(applyColumnOrder(columns, ["c", "gone", "a"]).map((c) => c.id)).toEqual(["c", "a", "b"]);
  });

  it("appends a new column the saved order never mentioned", () => {
    // A release adding a column must not make every saved layout drop it silently.
    expect(applyColumnOrder(columns, ["b"]).map((c) => c.id)).toEqual(["b", "a", "c"]);
  });

  it("returns the original list when no order is given", () => {
    expect(applyColumnOrder(columns, undefined)).toBe(columns);
  });
});

describe("moveColumn", () => {
  it("moves a column by delta", () => {
    expect(moveColumn(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
  });

  it("clamps rather than wraps at the start", () => {
    expect(moveColumn(["a", "b", "c"], "a", -5)).toEqual(["a", "b", "c"]);
  });

  it("clamps rather than wraps at the end", () => {
    expect(moveColumn(["a", "b", "c"], "c", 5)).toEqual(["a", "b", "c"]);
  });

  it("leaves the order alone for an unknown id", () => {
    const order = ["a", "b", "c"];
    expect(moveColumn(order, "missing", 1)).toBe(order);
  });
});

describe("applyColumnPinning", () => {
  it("puts pinned-start first and pinned-end last", () => {
    const pinned = applyColumnPinning(columns, { c: "start", a: "end" });
    expect(pinned.map((col) => col.id)).toEqual(["c", "b", "a"]);
  });

  it("returns the original list when nothing is pinned", () => {
    expect(applyColumnPinning(columns, undefined)).toBe(columns);
  });
});

describe("resolveColumnLayout", () => {
  it("hides columns marked hidden", () => {
    const resolved = resolveColumnLayout(columns, { hidden: { b: true } });
    expect(resolved.columns.map((c) => c.id)).toEqual(["a", "c"]);
  });

  it("computes cumulative start offsets for pinned-start columns", () => {
    const resolved = resolveColumnLayout(columns, {
      pinned: { a: "start", b: "start" },
      widths: { a: 100, b: 150 },
    });
    expect(resolved.startOffsets).toEqual({ a: 0, b: 100 });
  });

  it("computes cumulative end offsets right to left", () => {
    const resolved = resolveColumnLayout(columns, {
      pinned: { b: "end", c: "end" },
      widths: { b: 100, c: 150 },
    });
    // c is last, so it sits flush against the right edge.
    expect(resolved.endOffsets).toEqual({ c: 0, b: 150 });
  });

  it("falls back to the default width when none is stored", () => {
    const resolved = resolveColumnLayout(columns, { pinned: { a: "start" } }, 200);
    expect(resolved.startOffsets).toEqual({ a: 0 });
  });
});

describe("computeVirtualWindow", () => {
  it("windows around the scroll position with overscan", () => {
    const window_ = computeVirtualWindow({
      rowCount: 1000,
      rowHeight: 40,
      viewportHeight: 400,
      scrollTop: 800,
      overscan: 2,
    });
    // first visible row = 800/40 = 20, visible count = 400/40 = 10.
    expect(window_.startIndex).toBe(18);
    expect(window_.endIndex).toBe(32);
    expect(window_.paddingTop).toBe(18 * 40);
  });

  it("reserves the space of every row after the window, so the scrollbar stays truthful", () => {
    const window_ = computeVirtualWindow({
      rowCount: 100,
      rowHeight: 40,
      viewportHeight: 400,
      scrollTop: 0,
      overscan: 0,
    });
    expect(window_.paddingBottom).toBe((100 - 1 - window_.endIndex) * 40);
  });

  it("handles an empty grid without dividing by zero", () => {
    expect(computeVirtualWindow({ rowCount: 0, rowHeight: 40, viewportHeight: 400, scrollTop: 0 })).toEqual({
      startIndex: 0,
      endIndex: 0,
      paddingTop: 0,
      paddingBottom: 0,
    });
  });
});
