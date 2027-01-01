// Movement and measurement of the canvas.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { motionMs } from '../motion.js';
import type { View } from './geometry.js';
import type { FlowPosition } from './types.js';

type Positions = ReadonlyMap<string, FlowPosition>;

const ease = (t: number): number => 1 - (1 - t) ** 3;

/**
 * The positions to draw: when the target moves (arrange, undo, insert) nodes glide there, edges
 * with them. `settle` says "they are already there" (the end of a drag).
 */
export function useGlide(target: Positions): {
  readonly positions: Positions;
  readonly settle: (at: Positions) => void;
} {
  const shown = useRef(target);
  const [frame, setFrame] = useState<Positions | null>(null);
  useLayoutEffect(() => {
    const from = shown.current;
    const ms = motionMs('slow');
    const moved = [...target].some(([id, at]) => {
      const was = from.get(id);
      return was !== undefined && (Math.abs(was.x - at.x) > 1 || Math.abs(was.y - at.y) > 1);
    });
    if (!moved || ms === 0) {
      shown.current = target;
      setFrame(null);
      return undefined;
    }
    let raf = 0;
    let began: number | null = null;
    setFrame(from);
    const step = (now: number): void => {
      began ??= now;
      const t = Math.min(1, (now - began) / ms);
      if (t >= 1) {
        shown.current = target;
        setFrame(null);
        return;
      }
      const k = ease(t);
      const next = new Map(
        [...target].map(([id, at]) => {
          const was = from.get(id) ?? at;
          return [id, { x: was.x + (at.x - was.x) * k, y: was.y + (at.y - was.y) * k }] as const;
        }),
      );
      shown.current = next;
      setFrame(next);
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [target]);
  const settle = useCallback((at: Positions) => {
    shown.current = at;
  }, []);
  return { positions: frame ?? target, settle };
}

/** The view, settable at once or gliding. `ref` always holds the latest value. */
export function useView(initial: View): {
  readonly view: View;
  readonly ref: RefObject<View>;
  /** Where a running glide is heading; the view itself when nothing moves. */
  readonly goal: RefObject<View>;
  readonly set: (next: View, glide?: boolean) => void;
} {
  const [view, setView] = useState(initial);
  const ref = useRef(initial);
  const goal = useRef(initial);
  const raf = useRef(0);
  const set = useCallback((next: View, glide = false) => {
    window.cancelAnimationFrame(raf.current);
    goal.current = next;
    const from = ref.current;
    const ms = glide ? motionMs('slow') : 0;
    if (ms === 0) {
      ref.current = next;
      setView(next);
      return;
    }
    let began: number | null = null;
    const step = (now: number): void => {
      began ??= now;
      const t = Math.min(1, (now - began) / ms);
      const k = ease(t);
      const at =
        t === 1
          ? next
          : {
              x: from.x + (next.x - from.x) * k,
              y: from.y + (next.y - from.y) * k,
              zoom: from.zoom + (next.zoom - from.zoom) * k,
            };
      ref.current = at;
      setView(at);
      if (t < 1) raf.current = window.requestAnimationFrame(step);
    };
    raf.current = window.requestAnimationFrame(step);
  }, []);
  useEffect(() => () => window.cancelAnimationFrame(raf.current), []);
  return { view, ref, goal, set };
}

export function useSize(ref: RefObject<HTMLElement | null>): {
  readonly width: number;
  readonly height: number;
} {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const read = (): void => {
      const { clientWidth: width, clientHeight: height } = element;
      setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    read();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(pointer: coarse)');
    const read = (): void => setCoarse(query.matches);
    read();
    query.addEventListener?.('change', read);
    return () => query.removeEventListener?.('change', read);
  }, []);
  return coarse;
}
