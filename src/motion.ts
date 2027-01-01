'use client';
// @ottili/foundation-ui — motion (root export)
//
// The JavaScript half of DESIGN_BRIEF §6. The CSS half (overlay entrances, press feedback, the
// sliding tab indicator, toast and list entrances) lives in styles.css and needs no code. What
// lives here is the motion that depends on knowing *what changed*: a number going from one value
// to another, a list item moving, a list becoming a record, an action that can still be undone.
//
// Rules every helper follows:
//   - Only `transform` and `opacity` are animated (the number ticker changes text, not layout:
//     its digits are tabular, so no width changes while it counts).
//   - Durations come from the motion tokens (90 / 140 / 220 / 320 ms); nothing runs longer.
//   - Reduced motion is one question, `prefersReducedMotion()`: the OS setting, the document's
//     `data-ottili-motion="reduced"`, or the company's `minimal` motion style. When it says yes,
//     every helper jumps to the end state.
//   - Animations go through the Web Animations API or the View Transitions API, never through an
//     inline `style` attribute, so a strict CSP is satisfied.

import {
  createElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';

/** Motion durations in milliseconds; the same numbers as the `motion.*` tokens. */
export const MOTION = Object.freeze({ fast: 90, normal: 140, slow: 220, enter: 220, emphasis: 320 });

/** The standard and emphasized curves, as WAAPI easing strings (the `--ottili-ease-*` tokens). */
export const EASING = Object.freeze({
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  emphasizedOut: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
  emphasizedIn: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
});

/** The one source of truth for reduced motion. */
export function prefersReducedMotion(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.documentElement.getAttribute('data-ottili-motion') === 'reduced') return true;
  if (document.documentElement.getAttribute('data-ottili-motion-style') === 'minimal') return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ------------------------------------------------------------------- number transitions */

/**
 * A number that counts to its new value instead of jumping (KPI tiles, totals).
 *
 * The animated text is `aria-hidden`; assistive technology reads only the settled value from a
 * visually hidden twin, so a screen reader hears "312.400 €" once, not forty intermediate figures.
 */
export function AnimatedNumber(props: {
  readonly value: number;
  readonly format: (value: number) => string;
  readonly duration?: number;
  readonly className?: string;
}): ReactElement {
  const { value, format } = props;
  const duration = Math.min(props.duration ?? MOTION.emphasis, MOTION.emphasis);
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (from.current === value || prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number): void => {
      const t = Math.min(1, (now - start) / duration);
      // emphasized-out: fast start, gentle settle
      const eased = 1 - (1 - t) ** 3;
      setShown(origin + (value - origin) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      from.current = value;
    };
  }, [value, duration]);
  return createElement(
    'span',
    { className: ['ottili-number-transition', props.className].filter(Boolean).join(' ') },
    createElement('span', { 'aria-hidden': 'true', className: 'ottili-number-transition__shown' }, format(shown)),
    createElement('span', { className: 'ottili-visually-hidden' }, format(value)),
  );
}

/* ------------------------------------------------------------------------ list reordering */

/**
 * FLIP for a list: items that move slide from their old place to their new one; items that are
 * new fade and rise in. Mark items with `data-ottili-flip="<stable key>"` inside the container.
 *
 * Measures in a layout effect (before paint) and animates with WAAPI `transform` only.
 */
export function useFlipList(container: RefObject<HTMLElement | null>, dependency: unknown): void {
  const positions = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const root = container.current;
    if (root === null) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('[data-ottili-flip]'));
    const next = new Map<string, DOMRect>();
    for (const item of items) next.set(item.dataset.ottiliFlip ?? '', item.getBoundingClientRect());
    const reduced = prefersReducedMotion() || typeof root.animate !== 'function';
    if (!reduced && positions.current.size > 0) {
      for (const item of items) {
        const key = item.dataset.ottiliFlip ?? '';
        const before = positions.current.get(key);
        const after = next.get(key)!;
        if (before === undefined) {
          item.animate(
            [
              { opacity: 0, transform: 'translateY(6px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: MOTION.slow, easing: EASING.emphasizedOut },
          );
          continue;
        }
        const dx = before.left - after.left;
        const dy = before.top - after.top;
        if (dx === 0 && dy === 0) continue;
        item.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: MOTION.slow,
          easing: EASING.standard,
        });
      }
    }
    positions.current = next;
  }, [container, dependency]);
}

/* ------------------------------------------------------------------ skeleton to content */

/**
 * Skeleton → content without a jump: both occupy the same box (the skeleton is shaped like the
 * content), and the content cross-fades in. `minBlockSize` is not needed when the skeleton
 * matches; the class keeps the box from collapsing between the two.
 */
export function Reveal(props: {
  readonly loading: boolean;
  readonly skeleton: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return createElement(
    'div',
    {
      className: ['ottili-reveal', props.className].filter(Boolean).join(' '),
      'aria-busy': props.loading ? 'true' : undefined,
    },
    props.loading
      ? createElement('div', { className: 'ottili-reveal__skeleton', key: 'skeleton' }, props.skeleton)
      : createElement('div', { className: 'ottili-reveal__content', key: 'content' }, props.children),
  );
}

/* ---------------------------------------------------------------- list → record transition */

interface ViewTransitionDocument {
  startViewTransition?: (update: () => void | Promise<void>) => { finished: Promise<void> };
}

/**
 * Navigate from a list row to its record with a shared-element transition (View Transitions
 * API): the row's `[data-ottili-vt="title"]` / `[data-ottili-vt="avatar"]` morph into the record
 * header's elements with the same markers. Without the API, or with reduced motion, `update`
 * simply runs.
 *
 * Names are assigned through the CSSOM just for the duration of the transition, so two rows on
 * the page never share a name and no inline style attribute is written.
 */
export function transitionToRecord(source: Element | null, update: () => void | Promise<void>): Promise<void> {
  const doc = (typeof document === 'undefined' ? undefined : document) as (Document & ViewTransitionDocument) | undefined;
  if (doc?.startViewTransition === undefined || prefersReducedMotion() || source === null) {
    return Promise.resolve(update());
  }
  const named: HTMLElement[] = [];
  const name = (root: ParentNode): void => {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-ottili-vt]'))) {
      el.style.setProperty('view-transition-name', `ottili-vt-${el.dataset.ottiliVt}`);
      named.push(el);
    }
  };
  name(source);
  const transition = doc.startViewTransition(async () => {
    for (const el of named.splice(0)) el.style.removeProperty('view-transition-name');
    await update();
    // the record header that the update rendered
    const target = doc.querySelector('[data-ottili-vt-target]');
    if (target !== null) name(target);
  });
  return transition.finished.finally(() => {
    for (const el of named.splice(0)) el.style.removeProperty('view-transition-name');
  });
}

/* --------------------------------------------------------------------- optimistic + undo */

export interface OptimisticAction<T> {
  /** Apply the change locally, now. */
  readonly apply: () => T;
  /** Put it back exactly as it was. */
  readonly revert: (applied: T) => void;
  /** Commit to the server; reject to revert. Called once the undo window has passed. */
  readonly commit: (applied: T) => Promise<void>;
}

export interface OptimisticState {
  /** True while the undo window is open. */
  readonly pending: boolean;
  readonly error: unknown;
}

/**
 * Optimistic UI with an undo window: the change shows immediately, the caller shows a toast with
 * "Undo", and only when the window closes is it committed. A failed commit reverts and reports.
 * Undo inside the window reverts without ever calling the server.
 */
export function useOptimisticUndo(windowMs = 5000): {
  readonly run: <T>(action: OptimisticAction<T>) => void;
  readonly undo: () => void;
  readonly state: OptimisticState;
} {
  const [state, setState] = useState<OptimisticState>({ pending: false, error: null });
  const current = useRef<{ timer: ReturnType<typeof setTimeout>; revert: () => void; flush: () => void } | null>(null);
  const undo = useCallback(() => {
    const active = current.current;
    if (active === null) return;
    clearTimeout(active.timer);
    active.revert();
    current.current = null;
    setState({ pending: false, error: null });
  }, []);
  const run = useCallback(
    <T,>(action: OptimisticAction<T>) => {
      // A second action closes the first one's window: it is committed now, never dropped.
      current.current?.flush();
      const applied = action.apply();
      setState({ pending: true, error: null });
      const flush = (): void => {
        if (current.current?.flush !== flush) return;
        clearTimeout(current.current.timer);
        current.current = null;
        action.commit(applied).then(
          () => setState((s) => (s.pending ? { pending: false, error: null } : s)),
          (error: unknown) => {
            action.revert(applied);
            setState({ pending: false, error });
          },
        );
      };
      current.current = { timer: setTimeout(flush, windowMs), revert: () => action.revert(applied), flush };
    },
    [windowMs],
  );
  // Leaving the screen commits what is still waiting; it does not silently undo it.
  useEffect(() => () => current.current?.flush(), []);
  return { run, undo, state };
}
