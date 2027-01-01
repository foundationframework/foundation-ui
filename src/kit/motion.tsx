// The Ottili kit — motion. Every duration comes from the motion tokens of `kit-tokens.css`, so a
// person who asked for reduced motion (system setting or `data-motion="reduced"`) gets none, in
// CSS and in the script-driven animations alike.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';

export type MotionSpeed = 'fast' | 'normal' | 'slow';

const FALLBACK: Readonly<Record<MotionSpeed, number>> = { fast: 120, normal: 200, slow: 320 };

/** A CSS time (`200ms`, `0.2s`) in milliseconds; null when it is not one. */
export function parseDuration(text: string): number | null {
  const match = /^\s*(-?\d*\.?\d+)(ms|s)\s*$/.exec(text);
  if (match === null) return null;
  return Number(match[1]) * (match[2] === 's' ? 1000 : 1);
}

/** How long a movement takes right now: the token's value, 0 when motion is reduced. */
export function motionMs(speed: MotionSpeed = 'normal'): number {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return 0;
  const value = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(`--ottili-kit-${speed}`);
  return parseDuration(value) ?? FALLBACK[speed];
}

/**
 * Keeps a thing on screen for the length of its exit. `open` turning false gives
 * `leaving` for one motion duration, then `mounted` becomes false.
 */
export function usePresence(
  open: boolean,
  speed: MotionSpeed = 'normal',
): { readonly mounted: boolean; readonly leaving: boolean } {
  const [state, setState] = useState({ open, leaving: false });
  // Adjusted while rendering (not in an effect), so there is no frame without the leaving element.
  if (state.open !== open) setState({ open, leaving: !open && motionMs(speed) > 0 });
  const leaving = state.open === open && state.leaving;
  useEffect(() => {
    if (!leaving) return undefined;
    const id = window.setTimeout(
      () => setState((s) => ({ ...s, leaving: false })),
      motionMs(speed),
    );
    return () => window.clearTimeout(id);
  }, [leaving, speed]);
  return { mounted: open || leaving || (state.open && !open), leaving };
}

/**
 * The exit of an overlay: while open, `content` is what the caller renders; while leaving, it is
 * what the caller rendered last (the data behind it is often already gone). `root` is the outermost
 * element of `content`: it is made inert for the way out.
 */
export function useExit(
  open: boolean,
  root: RefObject<HTMLElement | null>,
  content: ReactElement | null,
): {
  readonly view: ReactElement | null;
  readonly leaving: boolean;
} {
  const { mounted, leaving } = usePresence(open);
  const last = useRef<ReactElement | null>(null);
  if (open) last.current = content;
  useLayoutEffect(() => {
    if (root.current !== null) root.current.inert = leaving;
  }, [root, leaving]);
  return { view: mounted ? (open ? content : last.current) : null, leaving };
}

/** A part of a page that opens and closes with its height. */
export function Collapse({
  open,
  children,
  id,
}: {
  readonly open: boolean;
  readonly children: ReactNode;
  readonly id?: string | undefined;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current !== null) ref.current.inert = !open;
  }, [open]);
  return (
    <div ref={ref} id={id} className="ok-collapse" data-open={open ? 'true' : 'false'}>
      <div className="ok-collapse__inner">{children}</div>
    </div>
  );
}

/** Children that arrive one after another (the first twelve; the rest together). */
export function Stagger({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string | undefined;
}): ReactElement {
  return (
    <div className={className === undefined ? 'ok-stagger' : `ok-stagger ${className}`}>
      {children}
    </div>
  );
}

const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/**
 * A number that counts to its new value. The first render shows the value itself (a server, a
 * test and a screenshot see the truth); `fromZero` counts up on arrival.
 */
export function AnimatedNumber({
  value,
  format = String,
  fromZero = false,
}: {
  readonly value: number;
  readonly format?: ((value: number) => string) | undefined;
  readonly fromZero?: boolean | undefined;
}): ReactElement {
  const [shown, setShown] = useState(value);
  const from = useRef(fromZero ? 0 : value);
  useLayoutEffect(() => {
    const start = from.current;
    const ms = motionMs('slow') * 2;
    if (start === value || ms === 0 || !Number.isFinite(value)) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    let frame = 0;
    let began: number | null = null;
    setShown(start);
    const step = (now: number): void => {
      began ??= now;
      const t = Math.min(1, (now - began) / ms);
      const next = t === 1 ? value : start + (value - start) * easeOut(t);
      from.current = next;
      // Whole numbers stay whole on the way.
      setShown(
        t < 1 && Number.isInteger(value) && Number.isInteger(start) ? Math.round(next) : next,
      );
      if (t < 1) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [value]);
  return (
    <span className="ok-tnum">
      <span aria-hidden="true">{format(shown)}</span>
      <span className="ok-visually-hidden">{format(value)}</span>
    </span>
  );
}

/**
 * Elements that moved glide to their new place, new ones fade in (the FLIP technique). Put the ref
 * on a container and `data-flip="<stable id>"` on the things inside it.
 */
export function useFlip<T extends HTMLElement = HTMLDivElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  const places = useRef<Map<string, { x: number; y: number }> | null>(null);
  const run = useCallback(() => {
    const root = ref.current;
    if (root === null) return;
    const origin = root.getBoundingClientRect();
    const next = new Map<string, { x: number; y: number }>();
    const ms = motionMs('slow');
    const easing = 'cubic-bezier(0.16, 1, 0.3, 1)';
    for (const element of root.querySelectorAll<HTMLElement>('[data-flip]')) {
      const key = element.dataset['flip'] ?? '';
      const rect = element.getBoundingClientRect();
      // Relative to the container, so scrolling the page is not a movement.
      const place = { x: rect.left - origin.left, y: rect.top - origin.top };
      next.set(key, place);
      if (places.current === null || ms === 0 || typeof element.animate !== 'function') continue;
      const before = places.current.get(key);
      if (before === undefined) {
        element.animate(
          [
            { opacity: 0, transform: 'scale(0.96)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: ms, easing },
        );
      } else if (Math.abs(before.x - place.x) > 1 || Math.abs(before.y - place.y) > 1) {
        element.animate(
          [
            { transform: `translate(${before.x - place.x}px, ${before.y - place.y}px)` },
            { transform: 'none' },
          ],
          { duration: ms, easing },
        );
      }
    }
    places.current = next;
  }, []);
  useLayoutEffect(run);
  return ref;
}
