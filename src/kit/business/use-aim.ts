// Where the cursor goes after a refusal. While a form saves its controls are disabled, and a disabled
// control loses the focus: without this the person is thrown out of the form at the moment they are
// asked to correct something.
import { useCallback, useEffect, useRef, useState } from 'react';

type Target = () => HTMLElement | null | undefined;

export interface Aim {
  /** Call before the controls are disabled: remembers where the person was. */
  readonly keep: () => void;
  /** Call together with the state that enables the controls again. Without a target the person returns to where they were. */
  readonly aim: (target?: Target) => void;
}

export function useAim(): Aim {
  const before = useRef<HTMLElement | null>(null);
  const [next, setNext] = useState<{ readonly target: Target | undefined } | null>(null);
  // After the commit, not after a frame: only then the control is certain to be enabled again.
  useEffect(() => {
    if (next !== null) (next.target?.() ?? before.current)?.focus();
  }, [next]);
  return {
    keep: useCallback(() => { before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }, []),
    aim: useCallback((target?: Target) => setNext({ target }), []),
  };
}

/** The control of the first field that was refused. */
export const firstRefused = (prefix: string, fields: readonly { readonly id: string }[], refused: Readonly<Record<string, string>>): Target => () => {
  const first = fields.find((field) => refused[field.id] !== undefined);
  return first === undefined ? null : document.getElementById(`${prefix}-${first.id}`);
};
