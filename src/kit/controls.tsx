// The Ottili kit — choice controls and small triggers the products kept writing by hand: filter
// chips, action tiles, picture cards to choose a look, colour swatches, the avatar that opens the
// account menu, a button that reads like a link, and the hidden submit that lets Enter send a form.
// Every one is a real control: a role, a name, keyboard use, a focus ring.
import { useRef, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';

import { Link } from './core.js';
import { Avatar, Icon, cx } from './components.js';

type Maybe<T> = T | undefined;

// ------------------------------------------------------------------ filter chips

export interface ChipOption {
  readonly value: string;
  readonly label: ReactNode;
  readonly count?: Maybe<number>;
}

/**
 * Filter chips: one of several filters, or all of them (`value === null`). Each chip is a toggle
 * button (`aria-pressed`), so the screen reader says which filter is on.
 */
export function FilterChips({ value, onChange, options, label: text, allLabel }: {
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
  readonly options: readonly ChipOption[];
  readonly label: string;
  /** With a label, the first chip is "all" (value null). */
  readonly allLabel?: Maybe<ReactNode>;
}): ReactElement {
  return (
    <div className="ok-chips" role="group" aria-label={text}>
      {allLabel !== undefined ? (
        <button type="button" className="ok-chip-toggle" aria-pressed={value === null} onClick={() => onChange(null)}>
          {allLabel}
        </button>
      ) : null}
      {options.map((option) => (
        <button key={option.value} type="button" className="ok-chip-toggle" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
          {option.label}
          {option.count !== undefined ? <span className="ok-chip-toggle__count">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ action tiles

/** A tile that starts something: an icon, a title, a line under it. A link with `to`, a button with `onClick`. */
export function ActionTile({ icon, title, sub, to, onClick, disabled, testId }: {
  readonly icon: string;
  readonly title: ReactNode;
  readonly sub?: Maybe<ReactNode>;
  readonly to?: Maybe<string>;
  readonly onClick?: Maybe<() => void>;
  readonly disabled?: Maybe<boolean>;
  readonly testId?: Maybe<string>;
}): ReactElement {
  const body = (
    <>
      <span className="ok-tile__icon">
        <Icon name={icon} size={15} />
      </span>
      <span className="ok-tile__text">
        <span className="ok-tile__title">{title}</span>
        {sub !== undefined ? <span className="ok-tile__sub">{sub}</span> : null}
      </span>
      <Icon name="arrow-right" size={14} className="ok-tile__arrow" />
    </>
  );
  if (to !== undefined) {
    return (
      <Link to={to} className="ok-tile" data-testid={testId}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className="ok-tile" onClick={onClick} disabled={disabled} data-testid={testId}>
      {body}
    </button>
  );
}

/** A grid of action tiles. */
export const ActionTiles = ({ children }: { readonly children: ReactNode }): ReactElement => <div className="ok-tiles">{children}</div>;

// ------------------------------------------------------------------ picture cards and swatches

/** Arrow keys move the choice inside a radio group, as the platform's own radios do. */
function onArrows<T extends { readonly value: string; readonly disabled?: Maybe<boolean> }>(event: KeyboardEvent<HTMLElement>, options: readonly T[], value: string | null, onChange: (value: string) => void, refs: (HTMLButtonElement | null)[]): void {
  const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
  if (!keys.includes(event.key)) return;
  event.preventDefault();
  const enabled = options.map((option, index) => ({ option, index })).filter(({ option }) => option.disabled !== true);
  if (enabled.length === 0) return;
  const at = Math.max(0, enabled.findIndex(({ option }) => option.value === value));
  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
  const next = enabled[(at + step + enabled.length) % enabled.length]!;
  onChange(next.option.value);
  refs[next.index]?.focus();
}

export interface CardChoice {
  readonly value: string;
  readonly label: ReactNode;
  /** What the choice looks like (a miniature of the theme, of the layout…). */
  readonly preview?: Maybe<ReactNode>;
  readonly disabled?: Maybe<boolean>;
  readonly testId?: Maybe<string>;
}

/** One of a few choices shown as pictures (light, dark, system). A radio group with arrow keys. */
export function RadioCards({ value, onChange, options, label: text }: {
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly CardChoice[];
  readonly label: string;
}): ReactElement {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className="ok-radio-cards" role="radiogroup" aria-label={text} onKeyDown={(event) => onArrows(event, options, value, onChange, refs.current)}>
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={(node) => {
            refs.current[index] = node;
          }}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          tabIndex={value === option.value || (value === null && index === 0) ? 0 : -1}
          className="ok-radio-card"
          disabled={option.disabled === true}
          onClick={() => onChange(option.value)}
          data-testid={option.testId}
        >
          {option.preview !== undefined ? <span className="ok-radio-card__preview" aria-hidden="true">{option.preview}</span> : null}
          <span className="ok-radio-card__label">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/** A miniature of a theme for a theme picker: `light`, `dark` or `system` (half and half). */
export function ThemePreview({ theme }: { readonly theme: 'light' | 'dark' | 'system' }): ReactElement {
  return (
    <span className={`ok-theme-preview ok-theme-preview--${theme}`}>
      <span />
      <span />
      <span />
    </span>
  );
}

export interface SwatchChoice {
  readonly value: string;
  readonly label: string;
  /** The colour painted (a literal from the Foundation's brand data, or a token). */
  readonly swatch: string;
  readonly disabled?: Maybe<boolean>;
}

/** A colour chosen from swatches (a company's accent). A radio group with arrow keys; `busy` shows a spinner on one swatch. */
export function SwatchPicker({ value, onChange, options, label: text, busy, disabled }: {
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly SwatchChoice[];
  readonly label: string;
  readonly busy?: Maybe<string | null>;
  readonly disabled?: Maybe<boolean>;
}): ReactElement {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className="ok-color-choices" role="radiogroup" aria-label={text} onKeyDown={(event) => onArrows(event, options, value, onChange, refs.current)}>
      {options.map((option, index) => {
        const checked = value === option.value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (value === null && index === 0) ? 0 : -1}
            className="ok-color-choice"
            title={option.label}
            disabled={disabled === true || option.disabled === true}
            onClick={() => onChange(option.value)}
          >
            <span className="ok-color-choice__color" style={{ background: option.swatch }}>
              {checked ? <Icon name="check" size={14} /> : null}
              {busy === option.value ? <span className="ok-btn__spinner" /> : null}
            </span>
            <span className="ok-small">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ small triggers

/** The avatar in the header that opens the account menu. */
export function AvatarButton({ id, name, src, label: text, open, onClick, testId, size = 30 }: {
  readonly id: string;
  readonly name: string;
  readonly src?: Maybe<string>;
  readonly label: string;
  readonly open: boolean;
  readonly onClick: () => void;
  readonly testId?: Maybe<string>;
  readonly size?: number;
}): ReactElement {
  return (
    <button type="button" className="ok-avatar-btn" aria-label={text} aria-haspopup="dialog" aria-expanded={open} onClick={onClick} data-testid={testId}>
      <Avatar id={id} name={name} {...(src !== undefined ? { src } : {})} size={size} />
    </button>
  );
}

/** A button that reads like a link inside a sentence ("Use my time zone"). */
export function LinkButton({ children, onClick, disabled, className }: { readonly children: ReactNode; readonly onClick: () => void; readonly disabled?: Maybe<boolean>; readonly className?: Maybe<string> }): ReactElement {
  return (
    <button type="button" className={cx('ok-link-btn', className)} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

/** The invisible submit button that makes Enter send a form whose visible buttons sit outside it (a dialog footer). */
export const HiddenSubmit = (): ReactElement => <button type="submit" hidden tabIndex={-1} aria-hidden="true" />;
