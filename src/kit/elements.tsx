// The Ottili kit — small elements: progress ring, a group of people, tags, and a number that says
// how it changed.
import {
  useId,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Avatar, Icon, cx } from './components.js';
import { label } from './core.js';
import { cleanTag } from './logic.js';

/**
 * How far a running task is. `max` is null while nobody knows yet how much there is to do.
 * For a limit that fills up (storage, budget) use `Meter`: it warns before the limit is reached.
 */
export function ProgressBar({ value, max, label: text, detail }: {
  readonly value: number;
  readonly max: number | null;
  readonly label: string;
  /** What the numbers mean: "120 of 400 rows". */
  readonly detail?: string | undefined;
}): ReactElement {
  const share = max === null ? null : max > 0 ? Math.min(1, Math.max(0, value / max)) : 1;
  const percent = share === null ? undefined : Math.round(share * 100);
  return (
    <div className="ok-progress">
      <div className="ok-progress__text">
        <span className="ok-progress__label">{text}</span>
        {detail === undefined ? null : <span className="ok-progress__detail">{detail}</span>}
      </div>
      <div className={cx('ok-progress__track', share === null && 'ok-progress__track--open')} role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={detail}>
        <div className="ok-progress__fill" style={share === null ? undefined : { width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

/** How far something is, as a ring. */
export function ProgressRing({
  value,
  max = 100,
  size = 36,
  label: text,
  children,
}: {
  readonly value: number;
  readonly max?: number | undefined;
  readonly size?: number | undefined;
  readonly label: string;
  readonly children?: ReactNode;
}): ReactElement {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const stroke = Math.max(3, Math.round(size / 11));
  const radius = (size - stroke) / 2;
  const around = 2 * Math.PI * radius;
  return (
    <span
      className={cx('ok-ring', share === 1 && 'ok-ring--done')}
      style={{ width: size, height: size }}
      role="meter"
      aria-label={text}
      aria-valuenow={Math.round(share * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="ok-ring__track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
        />
        <circle
          className="ok-ring__fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          strokeDasharray={around}
          strokeDashoffset={around * (1 - share)}
        />
      </svg>
      <span className="ok-ring__inner">
        {children ?? (share === 1 ? <Icon name="check" size={Math.round(size * 0.42)} /> : null)}
      </span>
    </span>
  );
}

/** Several people on little space; the rest as a count. */
export function AvatarStack({
  people,
  max = 4,
  size = 26,
  label: text,
}: {
  readonly people: readonly {
    readonly id: string;
    readonly name: string;
    readonly src?: string | undefined;
  }[];
  readonly max?: number | undefined;
  readonly size?: number | undefined;
  readonly label: string;
}): ReactElement {
  const shown = people.length > max ? people.slice(0, max - 1) : people;
  const rest = people.length - shown.length;
  return (
    <span
      className="ok-avatars"
      role="img"
      aria-label={`${text}: ${people.map((p) => p.name).join(', ')}`}
    >
      {shown.map((person) => (
        <span key={person.id} className="ok-avatars__one" title={person.name} aria-hidden="true">
          <Avatar id={person.id} name={person.name} src={person.src} size={size} />
        </span>
      ))}
      {rest > 0 ? (
        <span className="ok-avatars__rest" style={{ width: size, height: size }} aria-hidden="true">
          +{rest}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Several short values in one field. Enter or a comma adds what is typed, Backspace in the empty
 * field takes the last one away. `suggestions` are offered by the browser while typing.
 */
export function TagInput({
  value,
  onChange,
  placeholder,
  suggestions,
  id,
  label: text,
  invalid,
  disabled,
}: {
  readonly value: readonly string[];
  readonly onChange: (next: string[]) => void;
  readonly placeholder?: string | undefined;
  readonly suggestions?: readonly string[] | undefined;
  readonly id?: string | undefined;
  readonly label: string;
  readonly invalid?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}): ReactElement {
  const [typed, setTyped] = useState('');
  const [said, setSaid] = useState('');
  const listId = useId();
  const add = (parts: readonly string[]): void => {
    const next = [...value];
    for (const part of parts) {
      const tag = cleanTag(part, next);
      if (tag !== null) next.push(tag);
    }
    setTyped('');
    if (next.length === value.length) return;
    setSaid(label('tagAdded', { name: next.slice(value.length).join(', ') }));
    onChange(next);
  };
  const remove = (tag: string): void => {
    setSaid(label('tagRemoved', { name: tag }));
    onChange(value.filter((item) => item !== tag));
  };
  const keys = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if ((event.key === 'Enter' || event.key === ',') && typed.trim() !== '') {
      event.preventDefault();
      add([typed]);
    } else if (event.key === 'Backspace' && typed === '') {
      const last = value[value.length - 1];
      if (last !== undefined) remove(last);
    }
  };
  return (
    <div
      className={cx(
        'ok-tags',
        invalid === true && 'ok-tags--invalid',
        disabled === true && 'ok-tags--disabled',
      )}
    >
      {value.map((tag) => (
        <span key={tag} className="ok-tag">
          <span className="ok-truncate">{tag}</span>
          <button
            type="button"
            className="ok-tag__remove"
            aria-label={label('removeTag', { name: tag })}
            disabled={disabled}
            onClick={() => remove(tag)}
          >
            <Icon name="close" size={11} />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="ok-tags__input"
        value={typed}
        aria-label={text}
        aria-invalid={invalid === true || undefined}
        placeholder={value.length === 0 ? placeholder : undefined}
        list={suggestions !== undefined ? listId : undefined}
        disabled={disabled}
        onChange={(event) => {
          // A pasted list splits at its commas and lines.
          const parts = event.target.value.split(/[,\n\t]/);
          if (parts.length > 1) add(parts);
          else setTyped(event.target.value);
        }}
        onKeyDown={keys}
        onBlur={() => add([typed])}
      />
      {suggestions !== undefined ? (
        <datalist id={listId}>
          {suggestions
            .filter((s) => !value.includes(s))
            .map((s) => (
              <option key={s} value={s} />
            ))}
        </datalist>
      ) : null}
      <span className="ok-visually-hidden" role="status">
        {said}
      </span>
    </div>
  );
}
