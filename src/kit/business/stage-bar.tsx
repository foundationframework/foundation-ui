// The Ottili kit — Business: the stages a record passes and where it stands. One click moves it; on a
// phone the same choice is a list. What a stage means is the product's business.
import { useState, type ReactElement } from 'react';
import { cx, Select } from '../components.js';
import { Spinner } from '../patterns.js';

type Maybe<T> = T | undefined;

export interface StageSpec {
  readonly id: string;
  readonly label: string;
}

export function StageBar({ stages, current, onSelect, label }: {
  /** In their order, the first one first. */
  readonly stages: readonly StageSpec[];
  readonly current: string | null;
  /** Leave out where the stage cannot be changed. Resolves when the server has answered. */
  readonly onSelect?: Maybe<(id: string) => Promise<unknown>>;
  /** What the row of stages is: "Stage of this deal". */
  readonly label: string;
}): ReactElement {
  const [going, setGoing] = useState<string | null>(null);
  const at = stages.findIndex((stage) => stage.id === current);
  const select = (next: string): void => {
    if (onSelect === undefined || going !== null || next === current) return;
    setGoing(next);
    void onSelect(next).finally(() => setGoing(null));
  };
  return (
    <div className="ok-stages" role="group" aria-label={label} aria-busy={going !== null}>
      <ol className="ok-stages__list">
        {stages.map((stage, index) => (
          <li key={stage.id} className={cx('ok-stages__stage', index < at && 'is-past', index === at && 'is-current')}>
            <button type="button" aria-current={index === at ? 'step' : undefined} disabled={onSelect === undefined || going !== null} onClick={() => select(stage.id)}>
              {going === stage.id ? <Spinner size={13} /> : null}
              <span className="ok-truncate">{stage.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="ok-stages__select">
        <Select label={label} value={going ?? current ?? ''} disabled={onSelect === undefined || going !== null} onChange={select} options={stages.map((stage) => ({ value: stage.id, label: stage.label }))} />
      </div>
    </div>
  );
}
