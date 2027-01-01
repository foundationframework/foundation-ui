// The Ottili kit — components. Every one is built on the tokens of `kit.css`
// and on nothing else; every interactive one works with the keyboard and
// announces itself to assistive technology.
import {
  Children,
  cloneElement,
  Component,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon as FoundationIcon } from '../icons.js';

import { label, registerIcon, useCopy, type ApiError } from './core.js';
import { hueOf, initials, percent } from './format.js';
import { useExit } from './motion.js';
import { Sparkline } from './spark.js';

type Maybe<T> = T | undefined;

export function Icon({ name, size = 16, label: text, className }: { readonly name: string; readonly size?: number; readonly label?: Maybe<string>; readonly className?: Maybe<string> }): ReactElement {
  return <FoundationIcon name={name as never} size={size as never} {...(text !== undefined ? { label: text } : {})} {...(className !== undefined ? { className } : {})} />;
}
registerIcon((props) => <Icon {...props} />);

export const cx = (...parts: readonly (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

// ------------------------------------------------------------------ buttons

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger' | 'danger-ghost' | 'dark';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: Maybe<ButtonVariant>;
  readonly size?: Maybe<'sm' | 'lg'>;
  readonly icon?: Maybe<string>;
  readonly iconRight?: Maybe<string>;
  readonly loading?: Maybe<boolean>;
  readonly block?: Maybe<boolean>;
  /** On a phone only the icon shows; the text stays the accessible name. For buttons in the app header. */
  readonly compact?: Maybe<boolean>;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size, icon, iconRight, loading = false, block = false, compact = false, className, children, type = 'button', disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx('ok-btn', variant !== 'default' && `ok-btn--${variant}`, size && `ok-btn--${size}`, block && 'ok-btn--block', compact && icon !== undefined && 'ok-btn--compact', (children === undefined || children === null) && 'ok-btn--icon', className)}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="ok-btn__spinner" aria-hidden="true" /> : icon !== undefined ? <Icon name={icon} size={size === 'sm' ? 14 : 16} /> : null}
      {children}
      {iconRight !== undefined ? <Icon name={iconRight} size={14} /> : null}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly icon: string;
  readonly label: string;
  readonly size?: Maybe<'sm'>;
  readonly badge?: Maybe<ReactNode>;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({ icon, label: text, size, className, badge, ...rest }, ref) {
  return (
    <Tooltip label={text}>
      <button ref={ref} type="button" aria-label={text} className={cx('ok-icon-btn', size === 'sm' && 'ok-icon-btn--sm', className)} {...rest}>
        <Icon name={icon} size={size === 'sm' ? 15 : 18} />
        {badge !== undefined && badge !== null && badge !== 0 ? <span className="ok-dot-badge">{badge}</span> : null}
      </button>
    </Tooltip>
  );
});

export const Kbd = ({ children }: { readonly children: ReactNode }): ReactElement => <kbd className="ok-kbd">{children}</kbd>;

// ------------------------------------------------------------------ form controls

export function Field({ label: text, hint, error, children, htmlFor, optional, required, className }: {
  readonly label?: Maybe<ReactNode>;
  readonly hint?: Maybe<ReactNode>;
  readonly error?: Maybe<string | null>;
  readonly children: ReactNode;
  readonly htmlFor?: Maybe<string>;
  readonly optional?: Maybe<boolean>;
  readonly required?: Maybe<boolean>;
  readonly className?: Maybe<string>;
}): ReactElement {
  const errorId = useId();
  const child = isValidElement(children) && error ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, { 'aria-describedby': errorId }) : children;
  return (
    <div className={cx('ok-field', className)}>
      {text !== undefined ? (
        <label className="ok-field__label" htmlFor={htmlFor}>
          {text}
          {required === true ? <span className="ok-field__required" aria-hidden="true">*</span> : null}
          {optional === true ? <span className="ok-faint ok-field__optional">{label('optional')}</span> : null}
        </label>
      ) : null}
      {child}
      {error ? (
        <span className="ok-field__error" role="alert" id={errorId}>
          <Icon name="alert" size={13} />
          {error}
        </span>
      ) : hint !== undefined ? (
        <span className="ok-field__hint">{hint}</span>
      ) : null}
    </div>
  );
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  readonly size?: Maybe<'sm'>;
  readonly invalid?: Maybe<boolean>;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, size, invalid, ...rest }, ref) {
  return <input ref={ref} className={cx('ok-input', size === 'sm' && 'ok-input--sm', className)} aria-invalid={invalid === true || undefined} {...rest} />;
});

export function SearchInput({ value, onChange, placeholder, label: text, className, size, ...rest }: Omit<InputProps, 'onChange' | 'value'> & {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label?: Maybe<string>;
}): ReactElement {
  return (
    <div className={cx('ok-input-group', className)}>
      <span className="ok-input-group__icon">
        <Icon name="search" size={14} />
      </span>
      <Input type="search" size={size} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={text ?? placeholder} {...rest} />
    </div>
  );
}

export function MoneyInput({ value, onChange, ...rest }: Omit<InputProps, 'onChange' | 'value'> & { readonly value: string; readonly onChange: (value: string) => void }): ReactElement {
  return (
    <div className="ok-input-group ok-input-group--prefix">
      <span className="ok-input-group__prefix">$</span>
      <Input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0.00" {...rest} />
    </div>
  );
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { readonly mono?: Maybe<boolean>; readonly invalid?: Maybe<boolean> }>(function Textarea({ className, mono, invalid, ...rest }, ref) {
  return <textarea ref={ref} className={cx('ok-textarea', mono === true && 'ok-textarea--mono', className)} aria-invalid={invalid === true || undefined} {...rest} />;
});

export interface Option {
  readonly value: string;
  readonly label: string;
  readonly disabled?: Maybe<boolean>;
  readonly description?: Maybe<string>;
}

export function Select({ value, onChange, options, className, size, label: text, id, disabled, invalid }: {
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly Option[];
  readonly className?: Maybe<string>;
  readonly size?: Maybe<'sm'>;
  readonly label?: Maybe<string>;
  readonly id?: Maybe<string>;
  readonly disabled?: Maybe<boolean>;
  readonly invalid?: Maybe<boolean>;
}): ReactElement {
  return (
    <select
      id={id}
      className={cx('ok-select', size === 'sm' && 'ok-select--sm', className)}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      aria-label={text}
      disabled={disabled}
      aria-invalid={invalid === true || undefined}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/**
 * A searchable choice from a long list (time zones, countries): a field that
 * filters as one types, arrow keys to move, Enter to take.
 */
export function Combobox({ value, onChange, options, placeholder, id, invalid, emptyText, describedBy }: {
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly Option[];
  readonly placeholder?: Maybe<string>;
  readonly id?: Maybe<string>;
  readonly invalid?: Maybe<boolean>;
  readonly emptyText: string;
  readonly describedBy?: Maybe<string>;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = options.find((option) => option.value === value) ?? null;
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === '') return options.slice(0, 200);
    return options.filter((option) => option.label.toLowerCase().includes(needle) || option.value.toLowerCase().includes(needle)).slice(0, 200);
  }, [options, query]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent): void => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const take = (option: Option): void => {
    onChange(option.value);
    setOpen(false);
    setQuery('');
  };
  const onKey = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(matches.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      const option = matches[active];
      if (option !== undefined) take(option);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };
  return (
    <div className="ok-combo" ref={wrap}>
      <div className="ok-input-group">
        <span className="ok-input-group__icon">
          <Icon name="search" size={14} />
        </span>
        <input
          id={id}
          className="ok-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={invalid === true || undefined}
          aria-describedby={describedBy}
          aria-activedescendant={open && matches[active] !== undefined ? `${listId}-${active}` : undefined}
          value={open ? query : selected?.label ?? value ?? ''}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery('');
            setActive(Math.max(0, matches.findIndex((option) => option.value === value)));
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKey}
        />
      </div>
      {open ? (
        <ul className="ok-combo__list" role="listbox" id={listId} ref={list}>
          {matches.length === 0 ? <li className="ok-combo__empty">{emptyText}</li> : null}
          {matches.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              className={cx('ok-combo__option', index === active && 'ok-combo__option--active')}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => {
                event.preventDefault();
                take(option);
              }}
            >
              <span className="ok-grow ok-truncate">{option.label}</span>
              {option.value === value ? <Icon name="check" size={14} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Switch({ checked, onChange, label: text, disabled, id, describedBy }: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label?: Maybe<ReactNode>;
  readonly disabled?: Maybe<boolean>;
  readonly id?: Maybe<string>;
  readonly describedBy?: Maybe<string>;
}): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked ? 'true' : 'false'}
      aria-disabled={disabled === true ? 'true' : undefined}
      aria-describedby={describedBy}
      className="ok-switch"
      onClick={() => {
        if (disabled !== true) onChange(!checked);
      }}
    >
      <span className="ok-switch__track">
        <span className="ok-switch__thumb" />
      </span>
      {text !== undefined ? <span>{text}</span> : null}
    </button>
  );
}

export function Checkbox({ checked, onChange, title, description, disabled, name, type = 'checkbox', value }: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly title: ReactNode;
  readonly description?: Maybe<ReactNode>;
  readonly disabled?: Maybe<boolean>;
  readonly name?: Maybe<string>;
  readonly type?: 'checkbox' | 'radio';
  readonly value?: Maybe<string>;
}): ReactElement {
  return (
    <label className={cx('ok-check', disabled === true && 'ok-check--disabled')}>
      <input type={type} name={name} value={value} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ok-check__text">
        <span className="ok-check__title">{title}</span>
        {description !== undefined ? <span className="ok-check__desc">{description}</span> : null}
      </span>
    </label>
  );
}

/** A choice between a few options, all visible. */
export function Segmented({ value, onChange, options, label: text, size }: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly (Option & { readonly icon?: Maybe<string> })[];
  readonly label: string;
  readonly size?: Maybe<'sm'>;
}): ReactElement {
  return (
    <div className={cx('ok-seg', size === 'sm' && 'ok-seg--sm')} role="group" aria-label={text}>
      {options.map((option) => (
        <button key={option.value} type="button" className="ok-seg__btn" aria-pressed={value === option.value} onClick={() => onChange(option.value)} title={option.description}>
          {option.icon !== undefined ? <Icon name={option.icon} size={14} /> : null}
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The id a tab gets when `Tabs` knows its panel, for the panel's `aria-labelledby`. */
export const tabId = (panel: string, value: string): string => `${panel}-${value}`;

export interface TabSpec {
  readonly value: string;
  readonly label: string;
  readonly icon?: Maybe<string>;
  readonly count?: Maybe<number>;
}

/**
 * Keeps the chosen entry of a strip that is wider than the screen in sight. Only the strip moves, never the page.
 * The widths change once more when the typeface arrives, so the entries are watched and not only placed once.
 */
export function keepInView(strip: HTMLElement | null, chosen: string): (() => void) | undefined {
  const entry = strip?.querySelector(chosen) ?? null;
  if (strip === null || entry === null) return undefined;
  const reveal = (): void => {
    const outer = strip.getBoundingClientRect();
    const inner = entry.getBoundingClientRect();
    if (inner.right > outer.right) strip.scrollLeft += Math.ceil(inner.right - outer.right);
    else if (inner.left < outer.left) strip.scrollLeft -= Math.ceil(outer.left - inner.left);
  };
  reveal();
  const watch = new ResizeObserver(reveal);
  for (const element of [strip, ...strip.children]) watch.observe(element);
  return () => watch.disconnect();
}

/** `panel` is the id of the element with `role="tabpanel"` that shows the chosen tab; `tabId` names it. */
export function Tabs({ value, onChange, tabs, label: text, panel }: { readonly value: string; readonly onChange: (value: string) => void; readonly tabs: readonly TabSpec[]; readonly label: string; readonly panel?: Maybe<string> }): ReactElement {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const strip = useRef<HTMLDivElement | null>(null);
  useEffect(() => keepInView(strip.current, '[aria-selected="true"]'), [value, tabs.length]);
  const onKey = (event: ReactKeyboardEvent, index: number): void => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    refs.current[next]?.focus();
    const tab = tabs[next];
    if (tab !== undefined) onChange(tab.value);
  };
  return (
    <div ref={strip} className="ok-tabs" role="tablist" aria-label={text}>
      {tabs.map((tab, index) => (
        <button
          key={tab.value}
          ref={(node) => {
            refs.current[index] = node;
          }}
          type="button"
          role="tab"
          id={panel === undefined ? undefined : tabId(panel, tab.value)}
          aria-controls={panel !== undefined && value === tab.value ? panel : undefined}
          aria-selected={value === tab.value}
          tabIndex={value === tab.value ? 0 : -1}
          className="ok-tab"
          onClick={() => onChange(tab.value)}
          onKeyDown={(event) => onKey(event, index)}
        >
          {tab.icon !== undefined ? <Icon name={tab.icon} size={14} /> : null}
          {tab.label}
          {tab.count !== undefined ? <span className="ok-badge ok-badge--sm">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ display

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'outline';

export function Badge({ tone, dot, size, children, className, title }: {
  readonly tone?: Maybe<BadgeTone>;
  readonly dot?: Maybe<boolean>;
  readonly size?: Maybe<'sm'>;
  readonly children: ReactNode;
  readonly className?: Maybe<string>;
  readonly title?: Maybe<string>;
}): ReactElement {
  return (
    <span className={cx('ok-badge', tone && `ok-badge--${tone}`, size === 'sm' && 'ok-badge--sm', className)} title={title}>
      {dot === true ? <span className="ok-badge__dot" /> : null}
      {children}
    </span>
  );
}

export const Chip = ({ accent, children, title }: { readonly accent?: Maybe<boolean>; readonly children: ReactNode; readonly title?: Maybe<string> }): ReactElement => (
  <span className={cx('ok-chip', accent === true && 'ok-chip--accent')} title={title}>
    {children}
  </span>
);

/** A person or a company as a round mark: an image when there is one, else coloured initials. */
export function Avatar({ name, id, src, size = 32, square }: {
  readonly name: string | null | undefined;
  readonly id: string;
  readonly src?: Maybe<string | null>;
  readonly size?: number;
  readonly square?: Maybe<boolean>;
}): ReactElement {
  const hue = hueOf(id);
  const style = {
    width: size,
    height: size,
    fontSize: Math.max(10, Math.round(size * 0.38)),
    borderRadius: square === true ? Math.round(size * 0.28) : '50%',
    '--ottili-kit-avatar-hue': hue,
  } as CSSProperties;
  if (typeof src === 'string' && src !== '') {
    return <img className="ok-avatar" src={src} alt="" style={style} />;
  }
  return (
    <span className="ok-avatar" style={style} aria-hidden="true" data-hue={hue}>
      {initials(name ?? id)}
    </span>
  );
}

export function Card({ title, subtitle, actions, children, footer, flush, className, id, icon, as: Tag = 'section' }: {
  /** `section` (named by its title) by default; `div` for a card inside a section of its own. */
  readonly as?: 'section' | 'div' | 'article';
  readonly title?: Maybe<ReactNode>;
  readonly subtitle?: Maybe<ReactNode>;
  readonly actions?: Maybe<ReactNode>;
  readonly children?: ReactNode;
  readonly footer?: Maybe<ReactNode>;
  readonly flush?: Maybe<boolean>;
  readonly className?: Maybe<string>;
  readonly id?: Maybe<string>;
  readonly icon?: Maybe<string>;
}): ReactElement {
  return (
    <Tag className={cx('ok-card', className)} id={id} aria-label={Tag !== 'div' && typeof title === 'string' ? title : undefined}>
      {title !== undefined || actions !== undefined ? (
        <div className="ok-card__head">
          {icon !== undefined ? (
            <span className="ok-card__icon">
              <Icon name={icon} size={16} />
            </span>
          ) : null}
          <div className="ok-grow">
            {title !== undefined ? <h2 className="ok-section-title">{title}</h2> : null}
            {subtitle !== undefined ? <p className="ok-section-sub">{subtitle}</p> : null}
          </div>
          {actions !== undefined ? <div className="ok-row">{actions}</div> : null}
        </div>
      ) : null}
      <div className={flush === true ? 'ok-card__body--flush' : 'ok-card__body'}>{children}</div>
      {footer !== undefined ? <div className="ok-card__foot">{footer}</div> : null}
    </Tag>
  );
}

export function PageHeader({ title, subtitle, actions, children, eyebrow }: {
  readonly title: ReactNode;
  readonly subtitle?: Maybe<ReactNode>;
  readonly actions?: Maybe<ReactNode>;
  readonly children?: ReactNode;
  readonly eyebrow?: Maybe<ReactNode>;
}): ReactElement {
  return (
    <header className="ok-page-head">
      <div className="ok-page-head__text">
        {eyebrow !== undefined ? <p className="ok-eyebrow">{eyebrow}</p> : null}
        <h1 className="ok-page-title">{title}</h1>
        {subtitle !== undefined ? <p className="ok-page-sub">{subtitle}</p> : null}
        {children}
      </div>
      {actions !== undefined ? <div className="ok-page-actions">{actions}</div> : null}
    </header>
  );
}

/** A change with its direction: an arrow, the share, and whether that is good. */
function Delta({ value, goodWhen = 'up' }: { readonly value: number; readonly goodWhen?: 'up' | 'down' | undefined }): ReactElement {
  const direction = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  const tone = direction === 'flat' ? 'flat' : direction === goodWhen ? 'up' : 'down';
  return (
    <span className={cx('ok-delta', `ok-delta--${tone}`)}>
      {direction === 'flat' ? null : <Icon name={direction === 'up' ? 'trend-up' : 'trend-down'} size={13} />}
      <span className="ok-visually-hidden">{label('change')} </span>
      {value > 0 ? '+' : ''}
      {percent(value)}
    </span>
  );
}

export function Kpi({ label: text, value, foot, icon, loading, href, onClick, delta, trend }: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly foot?: Maybe<ReactNode>;
  readonly icon?: Maybe<string>;
  readonly loading?: Maybe<boolean>;
  readonly href?: Maybe<string>;
  readonly onClick?: Maybe<(event: ReactMouseEvent) => void>;
  /** The change as a share (0.12 is +12 %). `goodWhen: 'down'` for costs, errors and the like. */
  readonly delta?: Maybe<{ readonly value: number; readonly goodWhen?: 'up' | 'down' | undefined }>;
  /** The values behind the number, oldest first. */
  readonly trend?: Maybe<readonly number[]>;
}): ReactElement {
  const body = (
    <>
      <div className="ok-kpi__label" title={typeof text === 'string' ? text : undefined}>
        {icon !== undefined ? <Icon name={icon} size={14} /> : null}
        <span className="ok-truncate">{text}</span>
      </div>
      <div className="ok-kpi__value">{loading === true ? <Skeleton width={72} height={24} /> : value}</div>
      {foot !== undefined || delta !== undefined || trend !== undefined ? (
        <div className="ok-kpi__foot">
          <span className="ok-kpi__note">
            {delta !== undefined && loading !== true ? <Delta {...delta} /> : null}
            {foot}
          </span>
          {trend !== undefined && loading !== true ? <Sparkline values={trend} /> : null}
        </div>
      ) : null}
    </>
  );
  if (href !== undefined) {
    return (
      <a className="ok-kpi ok-kpi--link" href={href} onClick={onClick}>
        {body}
      </a>
    );
  }
  return <div className="ok-kpi">{body}</div>;
}

export interface Figure {
  readonly id: string;
  readonly label: string;
  readonly value: ReactNode;
  /** The unit, the period or the comparison, in a few words. */
  readonly foot?: Maybe<ReactNode>;
  readonly tone?: Maybe<'warning' | 'danger'>;
  readonly href?: Maybe<string>;
  readonly onClick?: Maybe<(event: ReactMouseEvent) => void>;
}

/** Two to five figures of one record in a single strip over the whole width; on a phone one short line each. For the figures of a whole area use `Kpi`. */
export function FigureStrip({ label: text, items, loading }: { readonly label: string; readonly items: readonly Figure[]; readonly loading?: Maybe<boolean> }): ReactElement {
  const base = useId();
  return (
    <section className="ok-figures" aria-label={text} aria-busy={loading === true ? true : undefined}>
      <dl className="ok-figures__list">
        {items.map(({ id, label: name, value, foot, tone, href, onClick }) => (
          <div key={id} className={cx('ok-figures__item', href !== undefined && 'ok-figures__item--link')}>
            <dt id={`${base}-${id}`} className="ok-figures__label">{name}</dt>
            <dd className={cx('ok-figures__value', tone !== undefined && loading !== true && `ok-figures__value--${tone}`)}>
              {loading === true ? <Skeleton width={88} height={20} />
                : href === undefined ? value : <a id={`${base}-${id}-value`} aria-labelledby={`${base}-${id} ${base}-${id}-value`} href={href} onClick={onClick}>{value}</a>}
            </dd>
            {foot !== undefined ? <dd className="ok-figures__foot">{loading === true ? <Skeleton width={64} height={12} /> : foot}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Meter({ value, max, tone, size, label: text }: { readonly value: number; readonly max: number; readonly tone?: Maybe<'warning' | 'danger'>; readonly size?: Maybe<'lg'>; readonly label: string }): ReactElement {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const automatic = share >= 0.9 ? 'danger' : share >= 0.75 ? 'warning' : null;
  const chosen = tone ?? automatic;
  return (
    <div className={cx('ok-meter', size === 'lg' && 'ok-meter--lg', chosen !== null && `ok-meter--${chosen}`)} role="meter" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={text}>
      <div className="ok-meter__fill" style={{ width: `${share * 100}%` }} />
    </div>
  );
}

export const Skeleton = ({ width = '100%', height = 14, radius, style }: { readonly width?: number | string; readonly height?: number; readonly radius?: Maybe<number>; readonly style?: Maybe<CSSProperties> }): ReactElement => (
  <span className="ok-skeleton" style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />
);

export function Empty({ icon = 'inbox', title, body, actions, compact }: {
  readonly icon?: string;
  readonly title: ReactNode;
  readonly body?: Maybe<ReactNode>;
  readonly actions?: Maybe<ReactNode>;
  readonly compact?: Maybe<boolean>;
}): ReactElement {
  return (
    <div className={cx('ok-empty', compact === true && 'ok-empty--compact')}>
      <span className="ok-empty__icon">
        <Icon name={icon} size={20} />
      </span>
      <p className="ok-empty__title">{title}</p>
      {body !== undefined ? <p className="ok-empty__body">{body}</p> : null}
      {actions !== undefined ? <div className="ok-empty__actions">{actions}</div> : null}
    </div>
  );
}

export function Alert({ tone = 'info', title, children, icon, action }: {
  readonly tone?: 'info' | 'warning' | 'danger' | 'success';
  readonly title?: Maybe<ReactNode>;
  readonly children?: ReactNode;
  readonly icon?: Maybe<string>;
  readonly action?: Maybe<ReactNode>;
}): ReactElement {
  const icons = { info: 'info', warning: 'alert', danger: 'x-circle', success: 'check-circle' } as const;
  return (
    <div className={`ok-alert ok-alert--${tone}`} role={tone === 'danger' ? 'alert' : 'note'}>
      <Icon name={icon ?? icons[tone]} size={16} />
      <div className="ok-grow">
        {title !== undefined ? <p className="ok-alert__title">{title}</p> : null}
        {children !== undefined ? <div className="ok-alert__body">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}

/** A failure of a part of a page: the sentence, the reference to quote to support, and a retry. */
export function ErrorState({ error, onRetry, message, title, compact }: {
  readonly error?: Maybe<ApiError | Error | null>;
  readonly onRetry?: Maybe<() => void>;
  readonly message: ReactNode;
  readonly title?: Maybe<ReactNode>;
  readonly compact?: Maybe<boolean>;
}): ReactElement {
  const reference = error !== null && error !== undefined && 'requestId' in error ? error.requestId : null;
  return (
    <div className={cx('ok-empty', compact === true && 'ok-empty--compact')} role="alert">
      <span className="ok-empty__icon ok-empty__icon--danger">
        <Icon name="alert" size={20} />
      </span>
      <p className="ok-empty__title">{title ?? label('errorTitle')}</p>
      <p className="ok-empty__body">{message}</p>
      {reference !== null ? <SupportReference id={reference} /> : null}
      {onRetry !== undefined ? (
        <div className="ok-empty__actions">
          <Button icon="refresh" size="sm" onClick={onRetry}>
            {label('retry')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------- error boundary

interface ErrorBoundaryState {
  readonly failed: boolean;
  readonly error: unknown;
}

/**
 * A page that throws while it renders must not take the whole app down with it: the boundary
 * stays inside the shell — the navigation keeps working, so the person can leave the broken page
 * — and shows the failure with a retry. Retry renders the subtree again; a consumer that keys the
 * boundary by route gets a fresh page for free. The caught error goes to `onError` for
 * observability and never on screen: an unrecognised error has no customer-safe sentence, so the
 * kit's own words stand in.
 */
export class ErrorBoundary extends Component<{
  readonly children: ReactNode;
  /** Observability: called once per caught error, after the boundary has the error in state. */
  readonly onError?: (error: unknown) => void;
  /** The kit's words for this subtree, when the product has better ones. */
  readonly title?: ReactNode;
  readonly message?: ReactNode;
}, ErrorBoundaryState> {
  constructor(props: { readonly children: ReactNode; readonly onError?: (error: unknown) => void; readonly title?: ReactNode; readonly message?: ReactNode }) {
    super(props);
    this.state = { failed: false, error: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { failed: true, error };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError?.(error);
  }

  private readonly retry = (): void => {
    this.setState({ failed: false, error: null });
  };

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <ErrorState
        error={this.state.error instanceof Error ? this.state.error : null}
        title={this.props.title ?? label('failedTitle')}
        message={this.props.message ?? label('failedBody')}
        onRetry={this.retry}
      />
    );
  }
}

/** The id to quote to support, copyable. */
export function SupportReference({ id }: { readonly id: string }): ReactElement {
  const copy = useCopy();
  return (
    <button type="button" className="ok-ref" onClick={() => void copy(id)} title={label('copy')}>
      <Icon name="copy" size={12} />
      {label('reference', { id: id.length > 13 ? id.slice(0, 13).toUpperCase() : id.toUpperCase() })}
    </button>
  );
}

export function CopyButton({ text, label: title = label('copy'), size = 'sm', variant = 'ghost' }: { readonly text: string; readonly label?: string; readonly size?: 'sm' | 'lg'; readonly variant?: ButtonVariant }): ReactElement {
  const copy = useCopy();
  const [done, setDone] = useState(false);
  return (
    <Button
      size={size}
      variant={variant}
      icon={done ? 'check' : 'copy'}
      aria-label={title}
      title={title}
      onClick={async () => {
        await copy(text);
        setDone(true);
        window.setTimeout(() => setDone(false), 1600);
      }}
    />
  );
}

export function CopyField({ value, label: text, masked = false }: { readonly value: string; readonly label: string; readonly masked?: boolean }): ReactElement {
  const [visible, setVisible] = useState(!masked);
  return (
    <div className="ok-copy-field" aria-label={text}>
      {/* A long value scrolls sideways; the region takes the focus so a keyboard can scroll it. */}
      <span className="ok-copy-field__value" data-secret={masked ? 'true' : undefined} tabIndex={0} role="textbox" aria-readonly="true" aria-label={text}>
        {visible ? value : '•'.repeat(Math.min(48, value.length))}
      </span>
      {masked ? <Button size="sm" variant="ghost" icon={visible ? 'eye-off' : 'eye'} aria-label={visible ? label('hide') : label('show')} onClick={() => setVisible((v) => !v)} /> : null}
      <CopyButton text={value} />
    </div>
  );
}

/** Pairs of a label and a value: tiles for a few key figures, `plain` without boxes for a list of facts inside a card. */
export function KeyValues({ items, columns = 2, plain = false }: { readonly items: readonly { readonly label: ReactNode; readonly value: ReactNode; readonly mono?: Maybe<boolean> }[]; readonly columns?: number; readonly plain?: boolean }): ReactElement {
  return (
    <dl className={cx('ok-kv-grid', plain && 'ok-kv-grid--plain')} style={plain ? undefined : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {items.map((item, index) => (
        <div className="ok-kv" key={index}>
          <dt className="ok-kv__label">{item.label}</dt>
          <dd className={cx('ok-kv__value', item.mono === true && 'ok-mono')}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Json({ value }: { readonly value: unknown }): ReactElement {
  return <pre className="ok-json">{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>;
}

/** A dot and a word for the state of a thing. */
export function StatusDot({ tone, children }: { readonly tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info'; readonly children: ReactNode }): ReactElement {
  return (
    <span className={`ok-status ok-status--${tone}`}>
      <span className="ok-status__dot" aria-hidden="true" />
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ tables

export interface Column<Row> {
  readonly id: string;
  readonly header: ReactNode;
  readonly cell: (row: Row) => ReactNode;
  readonly align?: Maybe<'left' | 'right' | 'center'>;
  readonly width?: Maybe<number | string>;
  readonly hideBelow?: Maybe<'md' | 'sm'>;
  /** The column can be sorted by (the table asks `onSort`; the rows come back sorted). */
  readonly sortable?: Maybe<boolean>;
  /** The column's name for "Sort by …" when `header` is not a string. */
  readonly sortLabel?: Maybe<string>;
}

/** The order a table is shown in. The server (or the page) sorts; the table only asks. */
export interface TableSort {
  readonly column: string;
  readonly direction: 'asc' | 'desc';
}

/** A checkbox without a visible label (the label is for assistive technology). */
function RowCheck({ checked, indeterminate, onChange, name }: { readonly checked: boolean; readonly indeterminate?: boolean; readonly onChange: (checked: boolean) => void; readonly name: string }): ReactElement {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current !== null) ref.current.indeterminate = indeterminate === true;
  }, [indeterminate]);
  return (
    <label className="ok-check ok-check--bare">
      <input ref={ref} type="checkbox" checked={checked} aria-label={name} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

/**
 * A table of rows. Loading shows skeleton rows, an empty list its empty state,
 * a failure its error state; a row with `onRowClick` opens with a click or
 * with Enter and is marked as interactive.
 */
export function DataTable<Row>({ columns, rows, rowKey, loading, empty, error, onRowClick, label: text, compact, busy, sort, onSort, selected, onSelectionChange, rowDisabled, stack }: {
  readonly columns: readonly Column<Row>[];
  readonly rows: readonly Row[] | null;
  readonly rowKey: (row: Row) => string;
  readonly loading?: Maybe<boolean>;
  readonly empty?: Maybe<ReactNode>;
  readonly error?: Maybe<ReactNode>;
  readonly onRowClick?: Maybe<(row: Row) => void>;
  readonly label: string;
  readonly compact?: Maybe<boolean>;
  readonly busy?: Maybe<boolean>;
  /** The current order; a sortable column's header asks `onSort` for the next one. */
  readonly sort?: Maybe<TableSort | null>;
  readonly onSort?: Maybe<(next: TableSort) => void>;
  /** The keys of the selected rows; with `onSelectionChange` the table has a checkbox column. */
  readonly selected?: Maybe<ReadonlySet<string>>;
  readonly onSelectionChange?: Maybe<(next: ReadonlySet<string>) => void>;
  /** A row that cannot be selected (the caller may not act on it). */
  readonly rowDisabled?: Maybe<(row: Row) => boolean>;
  /** On a phone each row becomes a card with its column names, instead of scrolling sideways. */
  readonly stack?: Maybe<boolean>;
}): ReactElement {
  const hide = (column: Column<Row>): string | undefined => (column.hideBelow === 'md' ? 'ok-hide-md' : column.hideBelow === 'sm' ? 'ok-hide-sm' : undefined);
  if (error !== undefined && error !== null) return <>{error}</>;
  if (loading !== true && rows !== null && rows.length === 0 && empty !== undefined) return <>{empty}</>;
  const selectable = onSelectionChange !== undefined && selected !== undefined;
  const choosable = (rows ?? []).filter((row) => rowDisabled?.(row) !== true).map(rowKey);
  const chosen = choosable.filter((key) => selected?.has(key) === true).length;
  const toggle = (key: string, on: boolean): void => {
    if (!selectable) return;
    const next = new Set(selected);
    if (on) next.add(key);
    else next.delete(key);
    onSelectionChange(next);
  };
  const ariaSort = (column: Column<Row>): 'ascending' | 'descending' | 'none' | undefined => {
    if (column.sortable !== true) return undefined;
    if (sort?.column !== column.id) return 'none';
    return sort.direction === 'asc' ? 'ascending' : 'descending';
  };
  // A stacked row is laid out with `display: block`, which drops the table semantics in some
  // browsers: the roles put them back.
  const role = (name: 'table' | 'rowgroup' | 'row' | 'columnheader' | 'cell'): string | undefined => (stack === true ? name : undefined);
  const cellName = (column: Column<Row>): string | undefined =>
    stack === true ? (column.sortLabel ?? (typeof column.header === 'string' ? column.header : undefined)) : undefined;
  return (
    <div className="ok-table-wrap" aria-busy={busy === true || undefined}>
      <table role={role('table')} className={cx('ok-table', compact === true && 'ok-table--compact', stack === true && 'ok-table--stack')} aria-label={text}>
        <thead role={role('rowgroup')}>
          <tr role={role('row')}>
            {selectable ? (
              <th role={role('columnheader')} className="ok-table__check">
                <RowCheck
                  name={label('selectAll')}
                  checked={choosable.length > 0 && chosen === choosable.length}
                  indeterminate={chosen > 0 && chosen < choosable.length}
                  onChange={(on) => onSelectionChange(on ? new Set([...(selected ?? []), ...choosable]) : new Set([...(selected ?? [])].filter((key) => !choosable.includes(key))))}
                />
              </th>
            ) : null}
            {columns.map((column) => (
              <th role={role('columnheader')} key={column.id} className={hide(column)} style={{ textAlign: column.align ?? 'left', width: column.width }} aria-sort={ariaSort(column)} scope="col">
                {column.sortable === true && onSort !== undefined ? (
                  <button
                    type="button"
                    className="ok-th-sort"
                    data-active={sort?.column === column.id || undefined}
                    title={label('sortBy', { column: column.sortLabel ?? (typeof column.header === 'string' ? column.header : column.id) })}
                    onClick={() => onSort({ column: column.id, direction: sort?.column === column.id && sort.direction === 'asc' ? 'desc' : 'asc' })}
                  >
                    {column.header}
                    <Icon name={sort?.column === column.id ? (sort.direction === 'asc' ? 'sort-asc' : 'sort-desc') : 'sort'} size={13} />
                    {sort?.column === column.id ? <span className="ok-visually-hidden">{label(sort.direction === 'asc' ? 'sortAscending' : 'sortDescending')}</span> : null}
                  </button>
                ) : (
                  column.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role={role('rowgroup')}>
          {loading === true && (rows === null || rows.length === 0)
            ? Array.from({ length: 4 }, (_, index) => (
                <tr role={role('row')} key={`s${index}`} aria-hidden="true">
                  {selectable ? <td role={role('cell')} className="ok-table__check" /> : null}
                  {columns.map((column, c) => (
                    <td role={role('cell')} data-label={cellName(column)} key={column.id} className={hide(column)}>
                      <Skeleton width={c === 0 ? '70%' : `${40 + ((index + c) % 3) * 15}%`} />
                    </td>
                  ))}
                </tr>
              ))
            : (rows ?? []).map((row) => (
                <tr role={role('row')}
                  key={rowKey(row)}
                  data-selected={selectable && selected.has(rowKey(row)) ? 'true' : undefined}
                  className={onRowClick !== undefined ? 'ok-row-click' : undefined}
                  tabIndex={onRowClick !== undefined ? 0 : undefined}
                  onClick={(event) => {
                    if (onRowClick === undefined) return;
                    if ((event.target as HTMLElement).closest('button, a, input, select, [role="menuitem"]')) return;
                    onRowClick(row);
                  }}
                  onKeyDown={(event) => {
                    if (onRowClick !== undefined && event.key === 'Enter' && event.target === event.currentTarget) onRowClick(row);
                  }}
                >
                  {selectable ? (
                    <td role={role('cell')} className="ok-table__check">
                      {rowDisabled?.(row) === true ? null : <RowCheck name={label('selectRow')} checked={selected.has(rowKey(row))} onChange={(on) => toggle(rowKey(row), on)} />}
                    </td>
                  ) : null}
                  {columns.map((column) => (
                    <td role={role('cell')} data-label={cellName(column)} key={column.id} className={hide(column)} style={{ textAlign: column.align ?? 'left' }}>
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ offset, limit, total, onChange }: { readonly offset: number; readonly limit: number; readonly total: number; readonly onChange: (offset: number) => void }): ReactElement | null {
  if (total === 0) return null;
  const from = offset + 1;
  const to = Math.min(total, offset + limit);
  return (
    <div className="ok-pager">
      <span>{label('pageRange', { from, to, total })}</span>
      {total <= limit ? null : (
        <div className="ok-row">
          <Button size="sm" icon="chevron-left" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
            {label('previous')}
          </Button>
          <Button size="sm" iconRight="chevron-right" disabled={to >= total} onClick={() => onChange(offset + limit)}>
            {label('next')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** A share of a total as a thin bar with its number. */
export function Share({ value, total, label: text }: { readonly value: number; readonly total: number; readonly label: string }): ReactElement {
  const share = total > 0 ? value / total : 0;
  return (
    <div className="ok-share">
      <div className="ok-share__bar">
        <div className="ok-share__fill" style={{ width: `${Math.max(share > 0 ? 2 : 0, share * 100)}%` }} />
      </div>
      <span className="ok-small ok-muted ok-tnum ok-share__label">{text}</span>
    </div>
  );
}

// ------------------------------------------------------------------ overlays

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The overlays that are open, the topmost last: Escape closes the topmost only. */
const overlayStack: object[] = [];

/** Keep the focus inside while open, close on Escape, give the focus back after. */
function useFocusTrap(open: boolean, ref: RefObject<HTMLElement | null>, onClose: (() => void) | undefined): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const token = {};
    overlayStack.push(token);
    const first = node?.querySelector<HTMLElement>('[data-autofocus]') ?? node?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? node)?.focus();
    const onEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || overlayStack[overlayStack.length - 1] !== token) return;
      event.preventDefault();
      event.stopPropagation();
      close.current?.();
    };
    document.addEventListener('keydown', onEscape);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab' || node === null) return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      const head = items[0];
      const tail = items[items.length - 1];
      if (head === undefined || tail === undefined) return;
      if (event.shiftKey && document.activeElement === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    node?.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      overlayStack.splice(overlayStack.indexOf(token), 1);
      document.removeEventListener('keydown', onEscape);
      node?.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous !== null && typeof previous.focus === 'function') previous.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

export function Modal({ open, onClose, title, description, children, footer, size, dismissable = true, testId }: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: ReactNode;
  readonly description?: Maybe<ReactNode>;
  readonly children?: ReactNode;
  readonly footer?: Maybe<ReactNode>;
  readonly size?: Maybe<'sm' | 'lg'>;
  readonly dismissable?: boolean;
  readonly testId?: Maybe<string>;
}): ReactElement | null {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(open, ref, dismissable ? onClose : undefined);
  const { view, leaving } = useExit(open, root, open ? (
    <div ref={root} className="ok-overlay-root">
      <div className="ok-backdrop" onClick={dismissable ? onClose : undefined} />
      <div ref={ref} className={cx('ok-modal', size && `ok-modal--${size}`)} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description !== undefined ? descId : undefined} tabIndex={-1} data-testid={testId}>
        <div className="ok-modal__head">
          <div className="ok-grow">
            <h2 id={titleId} className="ok-modal__title">
              {title}
            </h2>
            {description !== undefined ? (
              <p id={descId} className="ok-modal__desc">
                {description}
              </p>
            ) : null}
          </div>
          {dismissable ? <IconButton icon="close" label={label('close')} size="sm" onClick={onClose} /> : null}
        </div>
        <div className="ok-modal__body">{children}</div>
        {footer !== undefined ? <div className="ok-modal__foot">{footer}</div> : null}
      </div>
    </div>
  ) : null);
  if (view === null) return null;
  return createPortal(cloneElement(view as ReactElement<{ 'data-leaving'?: string | undefined }>, { 'data-leaving': leaving ? '' : undefined }), document.body);
}

export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel, tone = 'danger', busy, children }: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
  readonly title: ReactNode;
  readonly body: ReactNode;
  readonly confirmLabel: ReactNode;
  readonly tone?: 'danger' | 'primary';
  readonly busy?: Maybe<boolean>;
  readonly children?: ReactNode;
}): ReactElement | null {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{label('cancel')}</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={onConfirm} data-autofocus>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="ok-stack ok-stack--sm">
        <div className="ok-muted">{body}</div>
        {children}
      </div>
    </Modal>
  );
}

export function Drawer({ open, onClose, title, subtitle, children, actions, testId, footer, size }: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: ReactNode;
  readonly subtitle?: Maybe<ReactNode>;
  readonly children?: ReactNode;
  readonly actions?: Maybe<ReactNode>;
  readonly testId?: Maybe<string>;
  readonly footer?: Maybe<ReactNode>;
  readonly size?: Maybe<'lg'>;
}): ReactElement | null {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(open, ref, onClose);
  const { view, leaving } = useExit(open, root, open ? (
    <div ref={root} className="ok-drawer-root">
      <div className="ok-backdrop" onClick={onClose} />
      <aside ref={ref} className={cx('ok-drawer', size === 'lg' && 'ok-drawer--lg')} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-testid={testId}>
        <div className="ok-drawer__head">
          <div className="ok-grow" style={{ minWidth: 0 }}>
            <h2 id={titleId} className="ok-modal__title ok-truncate">
              {title}
            </h2>
            {subtitle !== undefined ? <div className="ok-modal__desc">{subtitle}</div> : null}
          </div>
          <div className="ok-row ok-row--nowrap">
            {actions}
            <IconButton icon="close" label={label('close')} size="sm" onClick={onClose} />
          </div>
        </div>
        <div className="ok-drawer__body">{children}</div>
        {footer !== undefined ? <div className="ok-drawer__foot">{footer}</div> : null}
      </aside>
    </div>
  ) : null);
  if (view === null) return null;
  return createPortal(cloneElement(view as ReactElement<{ 'data-leaving'?: string | undefined }>, { 'data-leaving': leaving ? '' : undefined }), document.body);
}

interface TriggerApi {
  readonly open: boolean;
  readonly toggle: () => void;
  readonly close: () => void;
}

/**
 * A floating panel next to its trigger. It closes on Escape, on a click
 * outside and gives the focus back; it flips to stay on screen.
 */
export function Popover({ trigger, children, align = 'start', width, label: text, className, open: controlled, onOpenChange }: {
  readonly trigger: (api: TriggerApi) => ReactElement;
  readonly children: ReactNode | ((api: { readonly close: () => void }) => ReactNode);
  readonly align?: 'start' | 'end';
  readonly width?: Maybe<number>;
  readonly label: string;
  readonly className?: Maybe<string>;
  readonly open?: Maybe<boolean>;
  readonly onOpenChange?: Maybe<(open: boolean) => void>;
}): ReactElement {
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = controlled ?? uncontrolled;
  const setOpen = useCallback(
    (value: boolean) => {
      if (onOpenChange !== undefined) onOpenChange(value);
      else setUncontrolled(value);
    },
    [onOpenChange],
  );
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  // Callers pass a new `onOpenChange` with every render; the panel must not start over because of it.
  const shut = useRef(setOpen);
  useLayoutEffect(() => {
    shut.current = setOpen;
  });

  useLayoutEffect(() => {
    if (!open || anchor.current === null) return undefined;
    const place = (): void => {
      const rect = anchor.current?.getBoundingClientRect();
      if (rect === undefined) return;
      const panelWidth = panel.current?.offsetWidth ?? width ?? 240;
      const panelHeight = panel.current?.offsetHeight ?? 200;
      let left = align === 'end' ? rect.right - panelWidth : rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - panelWidth - 8));
      let top = rect.bottom + 6;
      if (top + panelHeight > window.innerHeight - 8 && rect.top - panelHeight - 6 > 8) top = rect.top - panelHeight - 6;
      setPosition({ left, top });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align, width]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || anchor.current?.contains(target)) return;
      shut.current(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        shut.current(false);
        anchor.current?.querySelector<HTMLElement>('button, a')?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    const id = window.setTimeout(() => {
      const node = panel.current;
      // Whoever is already in the panel stays where they are.
      if (node === null || node.contains(document.activeElement)) return;
      (node.querySelector<HTMLElement>('[data-autofocus]') ?? node.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"], input, button'))?.focus();
    }, 10);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = (): void => setOpen(false);
  const { view, leaving } = useExit(open, panel, open ? (
    <div
      ref={panel}
      className={cx('ok-popover', align === 'end' && 'ok-popover--right', className)}
      style={{ left: position?.left ?? -9999, top: position?.top ?? -9999, width }}
      role="dialog"
      aria-label={text}
      onKeyDown={(event) => menuKeys(event, panel.current)}
    >
      {typeof children === 'function' ? children({ close }) : children}
    </div>
  ) : null);
  return (
    <>
      <span ref={anchor} className="ok-popover-anchor">
        {trigger({ open, toggle: () => setOpen(!open), close })}
      </span>
      {view === null ? null : createPortal(cloneElement(view as ReactElement<{ 'data-leaving'?: string | undefined }>, { 'data-leaving': leaving ? '' : undefined }), document.body)}
    </>
  );
}

/** Arrow keys move between the items of a menu. */
function menuKeys(event: ReactKeyboardEvent, node: HTMLElement | null): void {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || node === null) return;
  const items = [...node.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')];
  if (items.length === 0) return;
  event.preventDefault();
  const index = items.indexOf(document.activeElement as HTMLElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
  items[next]?.focus();
}

/** An entry of a menu: a button, or a link when `href` is set. */
export function MenuItem({ icon, children, onSelect, href, external, danger, checked, meta, role = 'menuitem', disabled }: {
  readonly icon?: Maybe<string>;
  readonly children: ReactNode;
  readonly onSelect?: Maybe<() => void>;
  readonly href?: Maybe<string>;
  readonly external?: Maybe<boolean>;
  readonly danger?: Maybe<boolean>;
  readonly checked?: Maybe<boolean>;
  readonly meta?: Maybe<ReactNode>;
  readonly role?: 'menuitem' | 'menuitemradio';
  readonly disabled?: Maybe<boolean>;
}): ReactElement {
  const content = (
    <>
      {icon !== undefined ? <Icon name={icon} size={15} /> : null}
      <span className="ok-grow ok-truncate">{children}</span>
      {meta !== undefined ? <span className="ok-menu__meta">{meta}</span> : null}
      {checked === true ? <Icon name="check" size={15} className="ok-menu__check" /> : null}
      {external === true ? <Icon name="external" size={13} /> : null}
    </>
  );
  const className = cx('ok-menu__item', danger === true && 'ok-menu__item--danger');
  if (href !== undefined) {
    return (
      <a role={role} className={className} href={href} target={external === true ? '_blank' : undefined} rel={external === true ? 'noreferrer noopener' : undefined} onClick={onSelect}>
        {content}
      </a>
    );
  }
  return (
    <button type="button" role={role} aria-checked={role === 'menuitemradio' ? checked === true : undefined} aria-disabled={disabled === true || undefined} className={className} onClick={disabled === true ? undefined : onSelect}>
      {content}
    </button>
  );
}

export const MenuLabel = ({ children }: { readonly children: ReactNode }): ReactElement => <div className="ok-menu__label">{children}</div>;
export const MenuSeparator = (): ReactElement => <div className="ok-menu__sep" role="separator" />;

/** A short explanation on hover and on keyboard focus. */
export function Tooltip({ label: text, children, side = 'bottom' }: { readonly label: Maybe<string>; readonly children: ReactElement; readonly side?: 'top' | 'bottom' }): ReactElement {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const id = useId();
  if (text === undefined || text === '') return children;
  const child = Children.only(children) as ReactElement<{
    onMouseEnter?: (e: ReactMouseEvent<HTMLElement>) => void;
    onMouseLeave?: (e: ReactMouseEvent<HTMLElement>) => void;
    onFocus?: (e: FocusEvent<HTMLElement>) => void;
    onBlur?: (e: FocusEvent<HTMLElement>) => void;
    'aria-describedby'?: string;
  }>;
  return (
    <>
      {cloneElement(child, {
        onMouseEnter: (e: ReactMouseEvent<HTMLElement>) => {
          child.props.onMouseEnter?.(e);
          setRect(e.currentTarget.getBoundingClientRect());
        },
        onMouseLeave: (e: ReactMouseEvent<HTMLElement>) => {
          child.props.onMouseLeave?.(e);
          setRect(null);
        },
        onFocus: (e: FocusEvent<HTMLElement>) => {
          child.props.onFocus?.(e);
          if (e.currentTarget.matches(':focus-visible')) setRect(e.currentTarget.getBoundingClientRect());
        },
        onBlur: (e: FocusEvent<HTMLElement>) => {
          child.props.onBlur?.(e);
          setRect(null);
        },
        ...(rect !== null ? { 'aria-describedby': id } : {}),
      })}
      {rect !== null
        ? createPortal(
            <div
              id={id}
              role="tooltip"
              className="ok-tooltip"
              style={{ left: Math.max(8, Math.min(rect.left + rect.width / 2 - 70, window.innerWidth - 290)), top: side === 'top' ? rect.top - 34 : rect.bottom + 6 }}
            >
              {text}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

// ------------------------------------------------------------------ code

/**
 * A small highlighter for the snippets a product shows (bash, JSON, JavaScript,
 * Python). Every match is held as a placeholder of private-use characters that
 * no later rule can match, and the placeholders become spans at the end.
 */
function highlight(code: string, lang: string): string {
  const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rules: [RegExp, string][] =
    lang === 'bash'
      ? [[/(#.*$)/gm, 'c'], [/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g, 's'], [/(\s-[A-Za-z]\b|\s--[a-z-]+)/g, 'p'], [/\b(curl)\b/g, 'k']]
      : lang === 'json'
        ? [[/("(?:[^"\\]|\\.)*")(?=\s*:)/g, 'p'], [/(:\s*)("(?:[^"\\]|\\.)*")/g, 's2'], [/\b(true|false|null)\b/g, 'k'], [/\b(-?\d+(?:\.\d+)?)\b/g, 'n']]
        : [[/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g, 's'], [/(\/\/.*$|#.*$)/gm, 'c'], [/\b(import|from|const|let|await|async|for|of|in|print|def|return|new|with|as|if|else|True|False|None)\b/g, 'k'], [/\b(\d+(?:\.\d+)?)\b/g, 'n']];
  const tokens: [string, string][] = [];
  const hold = (kind: string, value: string): string => {
    tokens.push([kind, value]);
    return `${String.fromCharCode(0xe100 + tokens.length - 1)}`;
  };
  let text = code;
  for (const [pattern, kind] of rules) {
    text = text.replace(pattern, (...m: string[]) => (kind === 's2' ? `${m[1] ?? ''}${hold('s', m[2] ?? '')}` : hold(kind, m[1] ?? m[0] ?? '')));
  }
  const restore = (value: string): string =>
    escape(value).replace(/(.)/g, (_whole, ch: string) => {
      const token = tokens[ch.charCodeAt(0) - 0xe100];
      return token === undefined ? '' : `<span class="tok-${token[0]}">${restore(token[1])}</span>`;
    });
  return restore(text);
}

/** One language of a multi-language code sample. */
export interface CodeSample {
  readonly lang: string;
  readonly label: string;
  readonly code: string;
}

/** A block of code with its language and a copy button; with `samples`, tabs for several languages. */
export function CodeBlock({ code = '', lang = 'bash', title, samples }: {
  readonly code?: string;
  readonly lang?: string;
  readonly title?: string | undefined;
  readonly samples?: Maybe<readonly CodeSample[]>;
}): ReactElement {
  const [active, setActive] = useState(samples?.[0]?.lang ?? lang);
  const current = samples !== undefined && samples.length > 0 ? samples.find((sample) => sample.lang === active) ?? samples[0]! : { lang, code, label: lang };
  return (
    <div className="ok-code">
      <div className="ok-code__bar">
        {samples !== undefined && samples.length > 0 ? (
          <div className="ok-code__tabs" role="tablist" aria-label={title ?? label('code')}>
            {samples.map((sample) => (
              <button key={sample.lang} type="button" role="tab" aria-selected={sample.lang === current.lang} className="ok-code__tab" onClick={() => setActive(sample.lang)}>
                {sample.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="ok-code__lang">{title ?? lang}</span>
        )}
        <CopyButton text={current.code} />
      </div>
      {/* A long line scrolls sideways: the region takes the focus so a keyboard can scroll it (WCAG 2.1.1). */}
      <pre tabIndex={0} aria-label={title ?? current.label ?? current.lang}>
        <code dangerouslySetInnerHTML={{ __html: highlight(current.code, current.lang === 'node' ? 'js' : current.lang) }} />
      </pre>
    </div>
  );
}
