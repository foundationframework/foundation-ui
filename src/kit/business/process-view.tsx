// The Ottili kit — Business: the way something takes through several documents, and how far it has
// come. It only informs; the steps themselves are taken with the buttons of the record.
import type { ReactElement } from 'react';
import { cx, Icon, Skeleton } from '../components.js';
import { Link } from '../core.js';
import { word } from './labels.js';

type Maybe<T> = T | undefined;

export interface ProcessStep {
  readonly id: string;
  /** What it is about: "Delivery", not "Deliver". */
  readonly title: string;
  readonly done: boolean;
  /** It ended here: refused or cancelled. Leave out the steps that will not come any more. */
  readonly stopped?: Maybe<boolean>;
  /** How far it is or when it happened, in a few words. */
  readonly note?: Maybe<string | null>;
  /** The documents of this step. */
  readonly links?: Maybe<readonly { readonly label: string; readonly href: string }[]>;
}

export function ProcessView({ label, steps, size = 4 }: {
  /** What takes this way: "Progress of this order". */
  readonly label: string;
  /** In their order. `null` while they are being asked for. */
  readonly steps: readonly ProcessStep[] | null;
  /** How many steps to keep room for while loading. */
  readonly size?: Maybe<number>;
}): ReactElement {
  if (steps === null) {
    return (
      <div className="ok-process" role="status" aria-label={label} aria-busy="true">
        <div className="ok-process__list">{Array.from({ length: size }, (_, index) => <div key={index} className="ok-process__step"><Skeleton height={44} /></div>)}</div>
      </div>
    );
  }
  // The first step that is not done is the one everybody waits for, whatever happened after it.
  const now = steps.some((step) => step.stopped === true) ? -1 : steps.findIndex((step) => !step.done);
  return (
    <ol className="ok-process ok-process__list" aria-label={label}>
      {steps.map((step, index) => {
        const state = step.stopped === true ? 'stopped' : step.done ? 'done' : index === now ? 'now' : 'ahead';
        return (
          <li key={step.id} className={cx('ok-process__step', `is-${state}`)} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="ok-process__dot" aria-hidden="true">{state === 'done' ? <Icon name="check" size={12} /> : state === 'stopped' ? <Icon name="close" size={12} /> : null}</span>
            <div className="ok-process__text">
              <span className="ok-process__title">{step.title}<span className="ok-visually-hidden">{`, ${word(state === 'done' ? 'stepIsDone' : state === 'stopped' ? 'stepIsStopped' : state === 'now' ? 'stepIsNow' : 'stepIsAhead')}`}</span></span>
              {step.links?.map((link) => <Link key={link.href} to={link.href} className="ok-process__link">{link.label}</Link>)}
              {step.note ? <span className="ok-process__note">{step.note}</span> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
