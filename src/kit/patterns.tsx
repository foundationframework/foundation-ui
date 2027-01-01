// The Ottili kit — patterns: the pieces every admin and record screen needs beyond the basic
// controls. Breadcrumbs, a timeline for an audit trail, a banner for a degraded or read-only
// state, a spinner, a disclosure, a radio group, a date field, a file field, the bar of a bulk
// selection and the list of keyboard shortcuts. Same rules as the components: tokens only, the
// keyboard works, assistive technology hears what the eye sees, every word is the product's or
// the kit's (`label`).
import { useId, useRef, useState, type DragEvent, type ReactElement, type ReactNode } from 'react';

import { label } from './config.js';
import { Link } from './core.js';
import { Button, Icon, Kbd, Modal, Skeleton, cx } from './components.js';
import { formatBytes } from './files/logic.js';

type Maybe<T> = T | undefined;

// ------------------------------------------------------------------ spinner

/** A spinning ring with an accessible name; for a wait that has no shape to skeleton. */
export function Spinner({ size = 16, label: text }: { readonly size?: number; readonly label?: Maybe<string> }): ReactElement {
  return (
    <span className="ok-spinner" role="status" style={{ width: size, height: size }}>
      <span className="ok-visually-hidden">{text ?? label('loading')}</span>
    </span>
  );
}

/** Rows of placeholder cells for a hand-written table while it loads. */
export function TableSkeleton({ rows = 5, columns = 5 }: { readonly rows?: number; readonly columns?: number }): ReactElement {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} aria-hidden="true">
          {Array.from({ length: columns }, (__, column) => (
            <td key={column}>
              <Skeleton width={column === 0 ? '70%' : `${40 + ((row + column) % 3) * 15}%`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ breadcrumbs

export interface Crumb {
  readonly label: ReactNode;
  /** Without `to` the crumb is the current page. */
  readonly to?: Maybe<string>;
}

/** Where the page sits: links back up, the last crumb is the page itself (`aria-current`). */
export function Breadcrumbs({ items }: { readonly items: readonly Crumb[] }): ReactElement | null {
  if (items.length === 0) return null;
  return (
    <nav className="ok-breadcrumbs" aria-label={label('breadcrumb')}>
      <ol>
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={index}>
              {item.to !== undefined && !last ? <Link to={item.to}>{item.label}</Link> : <span aria-current={last ? 'page' : undefined}>{item.label}</span>}
              {last ? null : <Icon name="chevron-right" size={12} className="ok-breadcrumbs__sep" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ------------------------------------------------------------------ timeline

export interface TimelineEntry {
  readonly id: string;
  /** What happened, as a sentence ("Ada invited bob@example.com"). */
  readonly title: ReactNode;
  /** When, already formatted for the reader (the page knows the time zone). */
  readonly when: ReactNode;
  /** The machine time, for `<time dateTime>`. */
  readonly at?: Maybe<string>;
  readonly icon?: Maybe<string>;
  readonly tone?: Maybe<'success' | 'warning' | 'danger' | 'info' | 'neutral'>;
  /** Who did it (actor chain), the outcome, the reference — small print under the title. */
  readonly meta?: Maybe<ReactNode>;
  /** More: a diff, the receipt, a link. */
  readonly detail?: Maybe<ReactNode>;
}

/**
 * A chronological list — an audit trail, the history of a record, the steps of a run. Newest first
 * is the caller's order; the list does not sort. An empty trail shows `empty`, which should say why.
 */
export function Timeline({ entries, empty, label: text, loading }: {
  readonly entries: readonly TimelineEntry[];
  readonly empty?: Maybe<ReactNode>;
  readonly label?: Maybe<string>;
  readonly loading?: Maybe<boolean>;
}): ReactElement {
  if (loading === true && entries.length === 0) {
    return (
      <div className="ok-trail" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="ok-trail__item" key={index} aria-hidden="true">
            <span className="ok-trail__mark" />
            <div className="ok-trail__body">
              <Skeleton width="60%" />
              <Skeleton width="30%" height={11} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (entries.length === 0 && empty !== undefined) return <>{empty}</>;
  return (
    <ol className="ok-trail" aria-label={text ?? label('activity')}>
      {entries.map((entry) => (
        <li className="ok-trail__item" key={entry.id}>
          <span className={cx('ok-trail__mark', entry.tone !== undefined && `ok-trail__mark--${entry.tone}`)} aria-hidden="true">
            {entry.icon !== undefined ? <Icon name={entry.icon} size={12} /> : null}
          </span>
          <div className="ok-trail__body">
            <div className="ok-trail__head">
              <span className="ok-trail__title">{entry.title}</span>
              {entry.at !== undefined ? (
                <time className="ok-trail__when" dateTime={entry.at}>
                  {entry.when}
                </time>
              ) : (
                <span className="ok-trail__when">{entry.when}</span>
              )}
            </div>
            {entry.meta !== undefined ? <div className="ok-trail__meta">{entry.meta}</div> : null}
            {entry.detail !== undefined ? <div className="ok-trail__detail">{entry.detail}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

// ------------------------------------------------------------------ banner

/**
 * A strip across the top of a page or a card for a state of the whole: degraded (part of the data
 * is missing), read-only (a support view, a locked setting), maintenance, a plan limit. It says what
 * is the case and, with `action`, what to do; it is not a toast and does not go away by itself.
 */
export function Banner({ tone = 'info', title, children, action, icon, onDismiss }: {
  readonly tone?: 'info' | 'warning' | 'danger' | 'success' | 'degraded' | 'read-only';
  readonly title: ReactNode;
  readonly children?: ReactNode;
  readonly action?: Maybe<ReactNode>;
  readonly icon?: Maybe<string>;
  readonly onDismiss?: Maybe<() => void>;
}): ReactElement {
  const icons = { info: 'info', warning: 'alert', danger: 'x-circle', success: 'check-circle', degraded: 'degraded', 'read-only': 'read-only' } as const;
  return (
    <div className={`ok-banner ok-banner--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon ?? icons[tone]} size={16} />
      <div className="ok-grow">
        <p className="ok-banner__title">{title}</p>
        {children !== undefined ? <div className="ok-banner__body">{children}</div> : null}
      </div>
      {action !== undefined ? <div className="ok-row ok-row--nowrap">{action}</div> : null}
      {onDismiss !== undefined ? (
        <button type="button" className="ok-banner__close" onClick={onDismiss} aria-label={label('close')}>
          <Icon name="close" size={14} />
        </button>
      ) : null}
    </div>
  );
}

/** The degraded state of a page whose parts answered unevenly: what is shown is real, the rest is named. */
export function DegradedNotice({ missing, onRetry }: { readonly missing?: Maybe<ReactNode>; readonly onRetry?: Maybe<() => void> }): ReactElement {
  return (
    <Banner
      tone="degraded"
      title={label('degradedTitle')}
      action={onRetry !== undefined ? <Button size="sm" icon="refresh" onClick={onRetry}>{label('retry')}</Button> : undefined}
    >
      {missing ?? label('degradedBody')}
    </Banner>
  );
}

// ------------------------------------------------------------------ disclosure

/** A section that opens and closes; several of them are an accordion. Native `<details>`, so it works without script. */
export function Disclosure({ title, children, defaultOpen = false, meta }: {
  readonly title: ReactNode;
  readonly children: ReactNode;
  readonly defaultOpen?: boolean;
  readonly meta?: Maybe<ReactNode>;
}): ReactElement {
  return (
    <details className="ok-disclosure" open={defaultOpen || undefined}>
      <summary className="ok-disclosure__summary">
        <Icon name="chevron-right" size={14} className="ok-disclosure__chevron" />
        <span className="ok-grow">{title}</span>
        {meta !== undefined ? <span className="ok-disclosure__meta">{meta}</span> : null}
      </summary>
      <div className="ok-disclosure__body">{children}</div>
    </details>
  );
}

/** A list of disclosures sharing one frame. */
export function Accordion({ items }: { readonly items: readonly { readonly id: string; readonly title: ReactNode; readonly content: ReactNode; readonly meta?: ReactNode; readonly defaultOpen?: boolean }[] }): ReactElement {
  return (
    <div className="ok-accordion">
      {items.map((item) => (
        <Disclosure key={item.id} title={item.title} meta={item.meta} defaultOpen={item.defaultOpen === true}>
          {item.content}
        </Disclosure>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ radio group

export interface RadioOption {
  readonly value: string;
  readonly label: ReactNode;
  readonly description?: Maybe<ReactNode>;
  readonly disabled?: Maybe<boolean>;
}

/** One choice of several, each with a sentence; a `fieldset` with its legend. */
export function RadioGroup({ legend, value, onChange, options, name, hideLegend }: {
  readonly legend: ReactNode;
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly RadioOption[];
  readonly name?: Maybe<string>;
  readonly hideLegend?: Maybe<boolean>;
}): ReactElement {
  const generated = useId();
  const group = name ?? generated;
  return (
    <fieldset className="ok-radio-group">
      <legend className={hideLegend === true ? 'ok-visually-hidden' : 'ok-field__label'}>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className={cx('ok-check', option.disabled === true && 'ok-check--disabled')}>
          <input type="radio" name={group} value={option.value} checked={value === option.value} disabled={option.disabled === true} onChange={() => onChange(option.value)} />
          <span className="ok-check__text">
            <span className="ok-check__title">{option.label}</span>
            {option.description !== undefined ? <span className="ok-check__desc">{option.description}</span> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

// ------------------------------------------------------------------ date

/**
 * A date (or date and time) field. The browser's own picker: it is keyboard-complete, speaks the
 * reader's language and knows their calendar — a hand-made grid would be all three worse. The value
 * is the ISO form (`2026-11-07`, `2026-11-07T09:30`), never a formatted string.
 */
export function DateInput({ value, onChange, withTime, min, max, id, invalid, size, disabled, 'aria-label': ariaLabel }: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly withTime?: Maybe<boolean>;
  readonly min?: Maybe<string>;
  readonly max?: Maybe<string>;
  readonly id?: Maybe<string>;
  readonly invalid?: Maybe<boolean>;
  readonly size?: Maybe<'sm'>;
  readonly disabled?: Maybe<boolean>;
  readonly 'aria-label'?: Maybe<string>;
}): ReactElement {
  return (
    <input
      type={withTime === true ? 'datetime-local' : 'date'}
      className={cx('ok-input', 'ok-input--date', size === 'sm' && 'ok-input--sm')}
      value={value}
      min={min}
      max={max}
      id={id}
      disabled={disabled}
      aria-invalid={invalid === true || undefined}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

// ------------------------------------------------------------------ file

/**
 * Choose a file, by button or by dropping it. It checks size and type before anything is sent and
 * says why it refused; the upload itself is the caller's (a signed URL, a form post).
 */
export function FileInput({ onFile, accept, maxBytes, file, onClear, id, disabled, hint }: {
  readonly onFile: (file: File) => void;
  /** As the `accept` attribute: `.csv,text/csv`, `image/*`. */
  readonly accept?: Maybe<string>;
  readonly maxBytes?: Maybe<number>;
  /** The file chosen so far (shown with a remove button). */
  readonly file?: Maybe<{ readonly name: string; readonly size: number } | null>;
  readonly onClear?: Maybe<() => void>;
  readonly id?: Maybe<string>;
  readonly disabled?: Maybe<boolean>;
  readonly hint?: Maybe<ReactNode>;
}): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const accepts = (candidate: File): boolean => {
    if (accept === undefined || accept.trim() === '') return true;
    return accept.split(',').map((part) => part.trim().toLowerCase()).some((rule) => {
      if (rule.startsWith('.')) return candidate.name.toLowerCase().endsWith(rule);
      if (rule.endsWith('/*')) return candidate.type.toLowerCase().startsWith(rule.slice(0, -1));
      return candidate.type.toLowerCase() === rule;
    });
  };
  const take = (candidate: File | undefined): void => {
    if (candidate === undefined) return;
    if (!accepts(candidate)) return setProblem(label('fileWrongType'));
    if (maxBytes !== undefined && candidate.size > maxBytes) return setProblem(label('fileTooLarge'));
    setProblem(null);
    onFile(candidate);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setOver(false);
    if (disabled !== true) take(event.dataTransfer.files[0]);
  };
  if (file !== undefined && file !== null) {
    return (
      <div className="ok-file ok-file--chosen">
        <Icon name="file" size={16} />
        <span className="ok-grow ok-truncate">{file.name}</span>
        <span className="ok-small ok-muted ok-tnum">{formatBytes(file.size)}</span>
        {onClear !== undefined ? <Button size="sm" variant="ghost" icon="close" aria-label={label('removeFile')} onClick={onClear} /> : null}
      </div>
    );
  }
  return (
    <div
      className={cx('ok-file', over && 'ok-file--over', disabled === true && 'ok-file--disabled')}
      onDragOver={(event) => {
        event.preventDefault();
        if (disabled !== true) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <Icon name="upload" size={18} />
      <div className="ok-file__text">
        <Button size="sm" onClick={() => input.current?.click()} disabled={disabled}>
          {label('chooseFile')}
        </Button>
        <span className="ok-muted">{label('dropFile')}</span>
      </div>
      {maxBytes !== undefined || hint !== undefined ? (
        <span className="ok-small ok-muted">
          {hint}
          {hint !== undefined && maxBytes !== undefined ? ' · ' : null}
          {maxBytes !== undefined ? label('maxSize', { size: formatBytes(maxBytes) }) : null}
        </span>
      ) : null}
      {problem !== null ? (
        <span className="ok-field__error" role="alert">
          {problem}
        </span>
      ) : null}
      <input ref={input} id={id} type="file" className="ok-visually-hidden" tabIndex={-1} aria-label={label('chooseFile')} accept={accept} disabled={disabled} onChange={(event) => take(event.target.files?.[0])} />
    </div>
  );
}

// ------------------------------------------------------------------ bulk selection

/** The bar over a table while rows are selected: how many, what can be done with them, and clear. */
export function BulkBar({ count, onClear, children }: { readonly count: number; readonly onClear: () => void; readonly children: ReactNode }): ReactElement | null {
  if (count === 0) return null;
  return (
    <div className="ok-bulk" role="region" aria-label={label('selected', { count })}>
      <span className="ok-bulk__count" aria-live="polite">
        {label('selected', { count })}
      </span>
      <div className="ok-row">{children}</div>
      <Button size="sm" variant="ghost" onClick={onClear}>
        {label('clearSelection')}
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------ shortcuts

export interface Shortcut {
  readonly keys: readonly string[];
  readonly label: ReactNode;
}

/** The keyboard shortcuts of a product, grouped; opened with `?` by the product. */
export function ShortcutsDialog({ open, onClose, groups }: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly groups: readonly { readonly title: ReactNode; readonly items: readonly Shortcut[] }[];
}): ReactElement | null {
  return (
    <Modal open={open} onClose={onClose} title={label('shortcuts')}>
      <div className="ok-stack">
        {groups.map((group, index) => (
          <section key={index} className="ok-stack ok-stack--sm">
            <h3 className="ok-eyebrow">{group.title}</h3>
            <dl className="ok-shortcuts">
              {group.items.map((item, at) => (
                <div className="ok-shortcuts__row" key={at}>
                  <dt>{item.label}</dt>
                  <dd>
                    {item.keys.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
