// The Ottili kit — flows: the multi-step wizard, unsaved changes, undo and the setup checklist.
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button, Icon, IconButton, cx } from './components.js';
import { label, useHotkey, useToast, IS_MAC } from './core.js';
import { ProgressRing } from './elements.js';
import { defer, sameValue, type Deferred } from './logic.js';
import { Collapse } from './motion.js';

// ------------------------------------------------------------------ stepper

export interface StepSpec {
  readonly id: string;
  readonly title: ReactNode;
}

/** Where a person is in a sequence. Finished steps can be gone back to when `onSelect` is given. */
export function Stepper({
  steps,
  current,
  onSelect,
  label: text,
}: {
  readonly steps: readonly StepSpec[];
  readonly current: number;
  readonly onSelect?: ((index: number) => void) | undefined;
  readonly label: string;
}): ReactElement {
  return (
    <nav className="ok-stepper" aria-label={text}>
      <ol className="ok-stepper__list">
        {steps.map((step, index) => {
          const state = index < current ? 'done' : index === current ? 'current' : 'ahead';
          const inner = (
            <>
              <span className="ok-stepper__dot" aria-hidden="true">
                {state === 'done' ? <Icon name="check" size={14} /> : index + 1}
              </span>
              <span className="ok-stepper__title">{step.title}</span>
              {state === 'done' ? (
                <span className="ok-visually-hidden">{label('stepDone')}</span>
              ) : null}
            </>
          );
          return (
            <li
              key={step.id}
              className={cx('ok-stepper__item', `ok-stepper__item--${state}`)}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              {state === 'done' && onSelect !== undefined ? (
                <button
                  type="button"
                  className="ok-stepper__step ok-stepper__step--button"
                  onClick={() => onSelect(index)}
                >
                  {inner}
                </button>
              ) : (
                <span className="ok-stepper__step">{inner}</span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="ok-stepper__count" aria-hidden="true">
        {label('stepOf', { current: current + 1, total: steps.length })}
      </p>
    </nav>
  );
}

// ------------------------------------------------------------------ wizard

export interface WizardStep extends StepSpec {
  readonly description?: ReactNode;
  readonly content: ReactNode;
  /** A message keeps the person on the step; null lets them go on. Checked before every "next". */
  readonly validate?: (() => string | null | Promise<string | null>) | undefined;
}

/**
 * A task in steps: one thing at a time, each checked before the next, finished once. Enter goes on.
 * The content of a step stays in the product's state, so going back loses nothing. A step's content
 * must not contain its own `<form>`.
 */
export function Wizard({
  steps,
  onFinish,
  onCancel,
  finishLabel,
  label: text,
  initialStep = 0,
  onStepChange,
}: {
  readonly steps: readonly WizardStep[];
  readonly onFinish: () => void | Promise<void>;
  readonly onCancel?: (() => void) | undefined;
  readonly finishLabel?: ReactNode;
  readonly label: string;
  readonly initialStep?: number | undefined;
  readonly onStepChange?: ((index: number) => void) | undefined;
}): ReactElement | null {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(initialStep, steps.length - 1)));
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const working = useRef(false);
  const titleId = useId();
  const at = Math.min(index, steps.length - 1);
  const step = steps[at];

  // The new step's title takes the focus, so it is read out; the first one does not steal it.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [at]);

  const show = (next: number): void => {
    moved.current = true;
    setDirection(next > at ? 'forward' : 'back');
    setError(null);
    setIndex(next);
    onStepChange?.(next);
  };

  const next = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (working.current || step === undefined) return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      const problem = (await step.validate?.()) ?? null;
      if (problem !== null) setError(problem);
      else if (at < steps.length - 1) show(at + 1);
      else await onFinish();
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message !== '' ? failure.message : label('errorTitle'),
      );
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  if (step === undefined) return null;
  return (
    <div className="ok-wizard">
      <Stepper steps={steps} current={at} label={text} onSelect={busy ? undefined : show} />
      <form
        className="ok-wizard__form"
        onSubmit={(event) => void next(event)}
        noValidate
        aria-labelledby={titleId}
      >
        <div key={step.id} className={cx('ok-wizard__step', `ok-wizard__step--${direction}`)}>
          <h2 id={titleId} ref={heading} tabIndex={-1} className="ok-wizard__title">
            {step.title}
          </h2>
          {step.description !== undefined ? (
            <p className="ok-wizard__desc">{step.description}</p>
          ) : null}
          <div className="ok-wizard__content">{step.content}</div>
        </div>
        <div role="alert" className="ok-wizard__error">
          {error === null ? null : (
            <>
              <Icon name="alert" size={14} /> {error}
            </>
          )}
        </div>
        <div className="ok-wizard__foot">
          {onCancel !== undefined ? (
            <Button variant="ghost" onClick={onCancel} disabled={busy}>
              {label('cancel')}
            </Button>
          ) : null}
          <span className="ok-grow" />
          {at > 0 ? (
            <Button onClick={() => show(at - 1)} disabled={busy}>
              {label('previous')}
            </Button>
          ) : null}
          <Button type="submit" variant="primary" loading={busy}>
            {at === steps.length - 1 ? (finishLabel ?? label('finish')) : label('next')}
          </Button>
        </div>
      </form>
    </div>
  );
}

// ------------------------------------------------------------------ unsaved changes

export interface Draft<T> {
  readonly value: T;
  readonly set: (next: T | ((current: T) => T)) => void;
  /** Change some fields of an object value. */
  readonly patch: (part: Partial<T>) => void;
  readonly dirty: boolean;
  /** Back to the saved value. */
  readonly reset: () => void;
}

/**
 * The editable copy of saved data. While the person has not changed anything it follows `saved`
 * (a reload shows up); once they have, their edits stay until saved or discarded.
 */
export function useDraft<T>(saved: T): Draft<T> {
  const [state, setState] = useState({ base: saved, value: saved });
  if (!sameValue(state.base, saved)) {
    setState((s) => ({ base: saved, value: sameValue(s.value, s.base) ? saved : s.value }));
  }
  const set = useCallback((next: T | ((current: T) => T)) => {
    setState((s) => ({
      ...s,
      value: typeof next === 'function' ? (next as (current: T) => T)(s.value) : next,
    }));
  }, []);
  const patch = useCallback(
    (part: Partial<T>) => set((current) => ({ ...current, ...part })),
    [set],
  );
  const reset = useCallback(() => setState((s) => ({ ...s, value: s.base })), []);
  return { value: state.value, set, patch, reset, dirty: !sameValue(state.value, state.base) };
}

/**
 * "You have unsaved changes": appears at the foot of the page while `dirty`, saves on ⌘S / Ctrl+S,
 * and the browser asks before the page is left.
 */
export function SaveBar({
  dirty,
  saving,
  error,
  onSave,
  onDiscard,
}: {
  readonly dirty: boolean;
  readonly saving?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
}): ReactElement {
  useEffect(() => {
    if (!dirty) return undefined;
    const ask = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);
  useHotkey(
    (event) => (IS_MAC ? event.metaKey : event.ctrlKey) && event.key.toLowerCase() === 's',
    (event) => {
      if (!dirty) return;
      event.preventDefault();
      if (saving !== true) onSave();
    },
  );
  return (
    <div className="ok-savebar-slot">
      <Collapse open={dirty}>
        <section className="ok-savebar" aria-label={label('unsaved')}>
          <span className="ok-savebar__text" role="status">
            {error ? (
              <>
                <Icon name="alert" size={15} /> {error}
              </>
            ) : dirty ? (
              label('unsaved')
            ) : (
              ''
            )}
          </span>
          <Button variant="ghost" size="sm" onClick={onDiscard} disabled={saving === true}>
            {label('discard')}
          </Button>
          <Button variant="primary" size="sm" onClick={onSave} loading={saving}>
            {label('save')}
          </Button>
        </section>
      </Collapse>
    </div>
  );
}

// ------------------------------------------------------------------ undo

export interface Undoable {
  /** What was done, in the past tense: "Invoice archived". */
  readonly message: string;
  /** Make it real. Runs when the time to undo is over. */
  readonly commit: () => unknown;
  /** Take the change back off the screen (also used when `commit` fails). */
  readonly undo: () => void;
  readonly delay?: number | undefined;
}

/**
 * "Done — Undo" instead of "Are you sure?". The product changes what is on screen first and hands
 * over how to make it real and how to take it back. What is still waiting is committed when the
 * page is closed or hidden for good.
 */
export function useUndo(): (action: Undoable) => void {
  const toast = useToast();
  const waiting = useRef(new Set<Deferred>());
  useEffect(() => {
    const set = waiting.current;
    const flush = (): void => {
      for (const item of set) item.flush();
      set.clear();
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
  return useCallback(
    ({ message, commit, undo, delay = 6000 }: Undoable) => {
      const fail = (failure: unknown): void => {
        undo();
        toast(failure instanceof Error ? failure.message : label('errorTitle'), { tone: 'danger' });
      };
      const item = defer(() => {
        waiting.current.delete(item);
        try {
          void Promise.resolve(commit()).catch(fail);
        } catch (failure) {
          fail(failure);
        }
      }, delay);
      waiting.current.add(item);
      toast(message, {
        timeout: delay,
        action: {
          label: label('undo'),
          onSelect: () => {
            if (!item.cancel()) return;
            waiting.current.delete(item);
            undo();
          },
        },
      });
    },
    [toast],
  );
}

// ------------------------------------------------------------------ checklist

export interface ChecklistItem {
  readonly id: string;
  readonly title: ReactNode;
  readonly body?: ReactNode;
  readonly done: boolean;
  readonly action?: { readonly label: string; readonly onSelect: () => void } | undefined;
}

/** What is left to set up, how far one is, and the way to the next thing. */
export function Checklist({
  title,
  items,
  onDismiss,
}: {
  readonly title: ReactNode;
  readonly items: readonly ChecklistItem[];
  readonly onDismiss?: (() => void) | undefined;
}): ReactElement {
  const done = items.filter((item) => item.done).length;
  const nextId = items.find((item) => !item.done)?.id ?? null;
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const openId = chosen === undefined ? nextId : chosen;
  const base = useId();
  const titleId = `${base}-title`;
  return (
    <section className="ok-checklist" aria-labelledby={titleId}>
      <header className="ok-checklist__head">
        <ProgressRing
          value={done}
          max={items.length}
          label={label('progressOf', { done, total: items.length })}
        />
        <div className="ok-grow">
          <h2 id={titleId} className="ok-checklist__title">
            {title}
          </h2>
          <p className="ok-checklist__sub">
            {done === items.length && items.length > 0
              ? label('allDone')
              : label('progressOf', { done, total: items.length })}
          </p>
        </div>
        {onDismiss !== undefined ? (
          <IconButton icon="close" size="sm" label={label('close')} onClick={onDismiss} />
        ) : null}
      </header>
      <ul className="ok-checklist__list">
        {items.map((item) => {
          const open = item.id === openId;
          const bodyId = `${base}-${item.id}`;
          return (
            <li
              key={item.id}
              className={cx('ok-checklist__item', item.done && 'ok-checklist__item--done')}
            >
              <button
                type="button"
                className="ok-checklist__row"
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={() => setChosen(open ? null : item.id)}
              >
                <span className="ok-checklist__mark" aria-hidden="true">
                  {item.done ? <Icon name="check" size={12} /> : null}
                </span>
                <span className="ok-grow">{item.title}</span>
                {item.done ? <span className="ok-visually-hidden">{label('stepDone')}</span> : null}
                <Icon name="chevron-down" size={14} className="ok-checklist__chevron" />
              </button>
              <Collapse open={open} id={bodyId}>
                <div className="ok-checklist__body">
                  {item.body !== undefined ? <div>{item.body}</div> : null}
                  {item.action !== undefined && !item.done ? (
                    <Button size="sm" variant="primary" onClick={item.action.onSelect}>
                      {item.action.label}
                    </Button>
                  ) : null}
                </div>
              </Collapse>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
