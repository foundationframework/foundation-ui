/**
 * List / Kanban / Timeline / CalendarView pure logic — Blueprint ch. 42/47, SoT §47.5.
 *
 * v1 had no dedicated test file for these data-display components (its `oui/ui/__tests__`
 * covered them only indirectly, through component-rendering suites this repo has not ported), so
 * there was nothing to port. Following the repo's established pattern (see
 * `accessibility.test.ts` and `breakpoints.test.ts` for the precedent), the DOM-free pure logic
 * the components are built on is extracted as exported helpers and exercised here directly
 * against hand-built fixtures — the ordering the Timeline renders, the board-order construction
 * and optimistic move/rollback the Kanban uses, and the month-grid placement the CalendarView
 * performs. The DOM interaction contract for the same components is asserted separately, against
 * the real mounted components, in `tests/browser/data-displays.spec.ts`.
 */
import { describe, expect, it } from 'vitest';

import {
  compareIso,
  groupEventsByDay,
  kanbanApplyMove,
  kanbanOrder,
  sortTimelineEntries,
  type KanbanCard,
  type KanbanColumn,
  type KanbanMoveRequest,
  type TimelineEntry,
} from '@ottili/foundation-ui/data';

const cards: readonly KanbanCard[] = [
  { id: "card-a", title: "Alpha", columnId: "todo" },
  { id: "card-b", title: "Beta", columnId: "todo" },
  { id: "card-c", title: "Gamma", columnId: "doing" },
];

const columns: readonly KanbanColumn[] = [
  { id: "todo", title: "To do" },
  { id: "doing", title: "In progress" },
  { id: "done", title: "Done" },
];

describe("compareIso", () => {
  it("orders ISO-ish timestamps ascending (lexicographic on the canonical form)", () => {
    expect(compareIso("2026-09-19T14:30:00Z", "2026-09-20T08:15:00Z")).toBe(-1);
    expect(compareIso("2026-09-20T08:15:00Z", "2026-09-19T14:30:00Z")).toBe(1);
    expect(compareIso("2026-09-20T08:15:00Z", "2026-09-20T08:15:00Z")).toBe(0);
  });
});

describe("sortTimelineEntries", () => {
  const make = (timestamp: string, label: string): TimelineEntry => ({
    id: label,
    timestamp,
    label,
    status: "queued",
  });

  it("renders a shuffled fixture in chronological order regardless of caller ordering", () => {
    const out = sortTimelineEntries([
      make("2026-09-21T09:00:00Z", "Deployed"),
      make("2026-09-19T14:30:00Z", "Build queued"),
      make("2026-09-20T08:15:00Z", "Smoke tests"),
    ]);
    expect(out.map((e) => e.label)).toEqual(["Build queued", "Smoke tests", "Deployed"]);
  });

  it("is stable for equal timestamps and does not mutate the input array", () => {
    const a = make("2026-09-20T08:15:00Z", "first");
    const b = make("2026-09-20T08:15:00Z", "second");
    const input = [b, a];
    const out = sortTimelineEntries(input);
    // Equal timestamps keep their input relative order (stable sort): b stays before a.
    expect(out.map((e) => e.label)).toEqual(["second", "first"]);
    expect(input).toEqual([b, a]); // caller's array untouched
    expect(input).not.toBe(out);
  });
});

describe("kanbanOrder", () => {
  it("folds cards into columns by columnId when a column declares no cardIds", () => {
    expect(kanbanOrder(columns, cards)).toEqual({
      todo: ["card-a", "card-b"],
      doing: ["card-c"],
      done: [],
    });
  });

  it("prefers a column's declared cardIds over the card.columnId fold", () => {
    const declared: readonly KanbanColumn[] = [
      { id: "todo", title: "To do", cardIds: ["card-b", "card-a"] },
      { id: "doing", title: "In progress" },
      { id: "done", title: "Done" },
    ];
    expect(kanbanOrder(declared, cards).todo).toEqual(["card-b", "card-a"]);
    expect(kanbanOrder(declared, cards).done).toEqual([]);
  });
});

describe("kanbanApplyMove", () => {
  it("moves a card across columns and appends at the requested index (the keyboard path)", () => {
    const request: KanbanMoveRequest = {
      cardId: "card-a",
      fromColumnId: "todo",
      toColumnId: "doing",
      toIndex: 1,
    };
    expect(kanbanApplyMove(kanbanOrder(columns, cards), request)).toEqual({
      todo: ["card-b"],
      doing: ["card-c", "card-a"],
      done: [],
    });
  });

  it("clamps an out-of-range toIndex to the destination length and never mutates input", () => {
    const current = kanbanOrder(columns, cards);
    const request: KanbanMoveRequest = {
      cardId: "card-b",
      fromColumnId: "todo",
      toColumnId: "doing",
      toIndex: 99,
    };
    const next = kanbanApplyMove(current, request);
    expect(next.doing).toEqual(["card-c", "card-b"]);
    expect(next.todo).toEqual(["card-a"]);
    expect(current).toEqual({ todo: ["card-a", "card-b"], doing: ["card-c"], done: [] });
  });

  it("re-inserting into the source column respects toIndex (a within-column reorder)", () => {
    const request: KanbanMoveRequest = {
      cardId: "card-a",
      fromColumnId: "todo",
      toColumnId: "todo",
      toIndex: 1,
    };
    expect(kanbanApplyMove(kanbanOrder(columns, cards), request).todo).toEqual(["card-b", "card-a"]);
  });
});

describe("groupEventsByDay", () => {
  interface Event {
    readonly title: string;
    readonly date: string;
  }
  const events: readonly Event[] = [
    { title: "Design freeze", date: "2026-09-03" },
    { title: "Bug bash", date: "2026-09-17" },
    { title: "Release candidate", date: "2026-09-24" },
  ];
  const timingOf = (e: Event): string => e.date;

  it("buckets events into their ISO day cell", () => {
    const map = groupEventsByDay(events, timingOf);
    expect(map.get("2026-09-17")).toEqual([{ title: "Bug bash", date: "2026-09-17" }]);
    expect(map.get("2026-09-03")).toEqual([{ title: "Design freeze", date: "2026-09-03" }]);
    expect(map.get("2026-09-24")).toEqual([{ title: "Release candidate", date: "2026-09-24" }]);
  });

  it("groups same-day events together, preserving input order within the cell", () => {
    const sameDay = [
      { title: "one", date: "2026-09-17" },
      { title: "two", date: "2026-09-18" },
      { title: "three", date: "2026-09-17" },
    ];
    const map = groupEventsByDay(sameDay, timingOf);
    expect(map.get("2026-09-17")?.map((e) => e.title)).toEqual(["one", "three"]);
    expect(map.get("2026-09-18")?.map((e) => e.title)).toEqual(["two"]);
  });

  it("hides a date that has no events", () => {
    const map = groupEventsByDay(events, timingOf);
    expect(map.get("2026-09-10")).toBeUndefined();
  });
});
