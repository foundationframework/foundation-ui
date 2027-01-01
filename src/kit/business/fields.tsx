// The Ottili kit — Business: how a field looks and how it is edited, by its type. The registry says
// what a field is; this file is the only place that turns the type into something on the screen.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { cx, Icon, IconButton, Input, Select, StatusDot, Switch, Textarea } from '../components.js';
import { useDebounced } from '../core.js';
import { TagInput } from '../elements.js';
import { DateInput } from '../patterns.js';
import { addressLines, clockOf, countryName, currencyOf, fieldText, isEmpty, momentOf, optionOf, unitOf, type Address, type RecordLink } from './field-text.js';
import { word, type BusinessWord } from './labels.js';
import type { Field, Row } from './registry.js';
import { currencyDigits, inputText, parseScaled, QUANTITY_DIGITS, RATE_DIGITS, type NumberProblem } from './values.js';
import { say } from './words.js';

type Maybe<T> = T | undefined;

// ------------------------------------------------------------------ show

/** The value of a field. An empty one is a quiet dash that a screen reader calls "Not set". */
export function FieldValue({ field, row, plain }: {
  readonly field: Field;
  readonly row: Row;
  /** One line without links, for a cell of a grid. */
  readonly plain?: Maybe<boolean>;
}): ReactElement {
  const value = row[field.id];
  const text = fieldText(field, row);
  if (text === '') {
    return (
      <span className="ok-faint">
        <span aria-hidden="true">—</span>
        <span className="ok-visually-hidden">{word('none')}</span>
      </span>
    );
  }
  if (plain === true && ['email', 'phone', 'url', 'longtext', 'address'].includes(field.type)) return <>{text}</>;
  switch (field.type) {
    case 'status':
      return <StatusDot tone={optionOf(field, value)?.tone ?? 'neutral'}>{text}</StatusDot>;
    case 'money':
    case 'quantity':
    case 'rate':
    case 'number':
      return <span className={cx('ok-figure', Number(value) < 0 && 'ok-figure--negative')}>{text}</span>;
    case 'email':
      return <a className="ok-link" href={`mailto:${text}`}>{text}</a>;
    case 'phone':
      return <a className="ok-link" href={`tel:${text.replace(/[^\d+]/g, '')}`}>{text}</a>;
    case 'url':
      return /^https?:\/\//i.test(text) ? <a className="ok-link" href={text} target="_blank" rel="noreferrer noopener">{text.replace(/^https?:\/\//i, '')}</a> : <>{text}</>;
    case 'longtext':
      return <span className="ok-prewrap">{text}</span>;
    case 'address':
      return (
        <address className="ok-address">
          {addressLines(value as Address).map((line, index) => (
            <span key={index}>{line}</span>
          ))}
        </address>
      );
    default:
      return <>{text}</>;
  }
}

// ------------------------------------------------------------------ numbers

const PROBLEM: Readonly<Record<NumberProblem, BusinessWord>> = { not_a_number: 'notANumber', too_precise: 'tooPrecise', too_large: 'tooLarge' };
export const numberProblem = (problem: NumberProblem): string => word(PROBLEM[problem]);

interface ControlProps {
  readonly id?: Maybe<string>;
  readonly label?: Maybe<string>;
  readonly describedBy?: Maybe<string>;
  readonly invalid?: Maybe<boolean>;
  readonly disabled?: Maybe<boolean>;
  readonly size?: Maybe<'sm'>;
}

/**
 * An exact number: the value is an integer with `digits` decimals. It takes what a person types or
 * pastes, says at once when it cannot be stored, and tidies the text when the field is left.
 */
export function ScaledInput({ value, digits, keep = 0, suffix, onChange, id, label: name, describedBy, invalid, disabled, size }: ControlProps & {
  readonly value: number | null;
  readonly digits: number;
  /** Decimals that are always written: 2 for euros. */
  readonly keep?: number;
  readonly suffix?: Maybe<string | null>;
  readonly onChange: (value: number | null, problem: NumberProblem | null) => void;
}): ReactElement {
  const [text, setText] = useState(() => inputText(value, digits, keep));
  const last = useRef({ value, digits });
  const frame = useRef<HTMLSpanElement>(null);
  const arrived = useRef(false);
  useEffect(() => {
    // Only a value that came from elsewhere replaces what is being typed.
    if (last.current.value === value && last.current.digits === digits) return;
    last.current = { value, digits };
    arrived.current = true;
    setText(inputText(value, digits, keep));
  }, [value, digits, keep]);
  useLayoutEffect(() => {
    if (!arrived.current) return;
    arrived.current = false;
    // It appeared under the cursor: what is typed next replaces it instead of being added to it.
    const input = frame.current?.querySelector('input');
    if (input && input === document.activeElement) input.select();
  }, [text]);
  const parsed = parseScaled(text, digits);
  return (
    <span ref={frame} className={cx('ok-scaled', Boolean(suffix) && 'ok-scaled--suffix')}>
      <Input
        id={id}
        size={size}
        inputMode="decimal"
        autoComplete="off"
        className="ok-scaled__input"
        aria-label={name}
        aria-describedby={describedBy}
        invalid={invalid === true || !parsed.ok}
        disabled={disabled}
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const read = parseScaled(next, digits);
          if (read.ok) last.current = { value: read.value, digits };
          onChange(read.ok ? read.value : last.current.value, read.ok ? null : read.problem);
        }}
        onBlur={() => {
          if (parsed.ok) setText(inputText(parsed.value, digits, keep));
        }}
      />
      {suffix ? <span className="ok-scaled__suffix">{suffix}</span> : null}
    </span>
  );
}

// ------------------------------------------------------------------ lookup

export interface LookupOption {
  readonly id: string;
  readonly label: string;
  readonly hint?: Maybe<string | null>;
}

/**
 * A choice from records the server searches. It asks while one types, keeps the last answer on
 * screen until the next one is there, and can create the record that was not found.
 */
export function LookupInput({ value, load, onChange, onCreate, id, label: name, describedBy, invalid, disabled, size, autoFocus }: ControlProps & {
  readonly value: { readonly id: string; readonly label: string } | null;
  readonly load: (search: string, signal: AbortSignal) => Promise<readonly LookupOption[]>;
  readonly onChange: (option: LookupOption | null) => void;
  /** Opens the way to a new record; what was typed becomes its first value. */
  readonly onCreate?: Maybe<(search: string) => void>;
  readonly autoFocus?: Maybe<boolean>;
}): ReactElement {
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  /** `found` is the search the options answer. */
  const [state, setState] = useState<{ readonly options: readonly LookupOption[]; readonly found: string | null; readonly status: 'loading' | 'ready' | 'failed' }>({ options: [], found: null, status: 'loading' });
  /** Enter was pressed before the answer to the typed text was there. */
  const waiting = useRef(false);
  const [place, setPlace] = useState<{ left: number; top: number; width: number } | null>(null);
  const search = useDebounced(text.trim(), 180);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    if (!open) return undefined;
    const control = new AbortController();
    setState((before) => ({ ...before, status: 'loading' }));
    loader.current(search, control.signal).then(
      (options) => {
        if (control.signal.aborted) return;
        setState({ options, found: search, status: 'ready' });
        setActive(0);
      },
      () => {
        if (!control.signal.aborted) setState({ options: [], found: null, status: 'failed' });
      },
    );
    return () => control.abort();
  }, [open, search]);

  // The list is drawn above everything: inside a grid cell or a drawer it would be cut off.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = (): void => {
      const box = wrap.current?.getBoundingClientRect();
      if (box === undefined) return;
      const width = Math.max(box.width, 240);
      const below = window.innerHeight - box.bottom;
      const height = Math.min(document.getElementById(listId)?.offsetHeight ?? 280, 280);
      const top = below < height + 12 && box.top > height + 12 ? box.top - height - 4 : box.bottom + 4;
      setPlace({ left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)), top, width });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, listId, state]);
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  // While the answer to the last keystroke is still on its way, Enter must not take an old row.
  const settled = state.status === 'ready' && state.found === text.trim();
  const createIndex = onCreate !== undefined && state.status !== 'loading' ? state.options.length : -1;
  const count = state.options.length + (createIndex >= 0 ? 1 : 0);
  const close = (): void => {
    waiting.current = false;
    setOpen(false);
    setText('');
  };
  const take = (index: number): void => {
    if (index === createIndex) {
      const typed = text.trim();
      close();
      onCreate?.(typed);
      return;
    }
    const option = state.options[index];
    if (option === undefined) return;
    onChange(option);
    close();
  };
  useEffect(() => {
    // It is taken now if there is no doubt which one was meant; otherwise the list stays open.
    if (!settled || !waiting.current) return;
    waiting.current = false;
    const typed = text.trim().toLowerCase();
    const exact = state.options.findIndex((option) => option.label.toLowerCase() === typed);
    if (exact >= 0) take(exact);
    else if (state.options.length === 1) take(0);
  });
  const onKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      if (!open) setOpen(true);
      else if (count > 0) setActive((index) => (index + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      event.stopPropagation();
      if (settled) take(active);
      else waiting.current = text.trim() !== '';
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') close();
  };

  return (
    <div className="ok-lookup" ref={wrap}>
      <Input
        ref={input}
        id={id}
        size={size}
        role="combobox"
        autoComplete="off"
        autoFocus={autoFocus}
        aria-label={name}
        aria-describedby={describedBy}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && count > 0 ? `${listId}-${active}` : undefined}
        invalid={invalid}
        disabled={disabled}
        placeholder={open && value !== null ? value.label : word('choose')}
        value={open ? text : (value?.label ?? '')}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          waiting.current = false;
          setText(event.target.value);
          setOpen(true);
        }}
        onBlur={close}
        onKeyDown={onKey}
      />
      {value !== null && !open && disabled !== true ? (
        <IconButton
          icon="close"
          size="sm"
          className="ok-lookup__clear"
          label={word('clear', { field: name ?? value.label })}
          onClick={() => {
            onChange(null);
            input.current?.focus();
          }}
        />
      ) : (
        <span className="ok-lookup__icon"><Icon name="chevrons-up-down" size={14} /></span>
      )}
      {open
        ? createPortal(
            <div className="ok-lookup__panel" style={{ left: place?.left ?? -9999, top: place?.top ?? 0, width: place?.width }} onMouseDown={(event) => event.preventDefault()}>
              <ul className="ok-lookup__list" id={listId} role="listbox" aria-label={name ?? word('choose')} aria-busy={state.status === 'loading' || undefined}>
                {state.options.map((option, index) => (
                  <li
                    key={option.id}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={option.id === value?.id}
                    className={cx('ok-combo__option', index === active && 'ok-combo__option--active')}
                    onMouseMove={() => setActive(index)}
                    onClick={() => take(index)}
                  >
                    <span className="ok-grow ok-truncate">{option.label}</span>
                    {option.hint ? <span className="ok-lookup__hint ok-truncate">{option.hint}</span> : null}
                    {option.id === value?.id ? <Icon name="check" size={14} /> : null}
                  </li>
                ))}
                {createIndex >= 0 ? (
                  <li
                    id={`${listId}-${createIndex}`}
                    role="option"
                    aria-selected={false}
                    className={cx('ok-combo__option', 'ok-lookup__create', active === createIndex && 'ok-combo__option--active')}
                    onMouseMove={() => setActive(createIndex)}
                    onClick={() => take(createIndex)}
                  >
                    <Icon name="plus" size={14} />
                    <span className="ok-truncate">{text.trim() === '' ? word('createNew') : word('createNamed', { name: text.trim() })}</span>
                  </li>
                ) : null}
              </ul>
              {state.options.length === 0 ? (
                <p className="ok-lookup__note" role="status">
                  {word(state.status === 'loading' ? 'searching' : state.status === 'failed' ? 'searchFailed' : 'noMatches')}
                </p>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

// ------------------------------------------------------------------ address

/** ISO 3166-1 alpha-2, written as one string: the names come from the browser, in its language. */
const COUNTRY_CODES =
  'AD AE AF AG AI AL AM AO AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');

export function AddressInput({ value, onChange, id, label: name, disabled }: ControlProps & {
  readonly value: Address | null;
  readonly onChange: (value: Address | null) => void;
}): ReactElement {
  const own = useId();
  const base = id ?? own;
  const address = value ?? {};
  const set = (part: keyof Address, text: string): void => {
    const next = { ...address, [part]: text === '' ? null : text };
    onChange(Object.values(next).every((entry) => isEmpty(entry)) ? null : next);
  };
  const line = (part: keyof Address, key: BusinessWord, autoComplete: string, className?: string): ReactNode => (
    <label className={cx('ok-address-input__part', className)}>
      <span className="ok-address-input__label">{word(key)}</span>
      <Input id={part === 'line1' ? base : undefined} autoComplete={autoComplete} disabled={disabled} value={address[part] ?? ''} onChange={(event) => set(part, event.target.value)} />
    </label>
  );
  const countries = COUNTRY_CODES.map((code) => ({ value: code, label: countryName(code) })).sort((a, b) => a.label.localeCompare(b.label));
  return (
    <div className="ok-address-input" role="group" aria-label={name}>
      {line('line1', 'line1', 'address-line1', 'ok-address-input__part--full')}
      {line('line2', 'line2', 'address-line2', 'ok-address-input__part--full')}
      {line('postal_code', 'postalCode', 'postal-code')}
      {line('city', 'city', 'address-level2')}
      {line('region', 'region', 'address-level1')}
      <label className="ok-address-input__part">
        <span className="ok-address-input__label">{word('country')}</span>
        <Select value={address.country_code ?? ''} disabled={disabled} onChange={(code) => set('country_code', code)} options={[{ value: '', label: word('choose') }, ...countries]} />
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ edit

export interface FieldInputProps extends ControlProps {
  readonly field: Field;
  /** All values of the form: an amount takes its currency from here, a reference its name. */
  readonly values: Row;
  /** The changed fields: a chosen reference brings its name along. */
  readonly onChange: (changes: Row, problem: string | null) => void;
  /** Searches the object a reference points to. */
  readonly lookup?: Maybe<(object: string, search: string, signal: AbortSignal) => Promise<readonly LookupOption[]>>;
  /** What a kind of record is called, beside each match of a field that takes several kinds. */
  readonly kind?: Maybe<(object: string) => string>;
  readonly onCreate?: Maybe<(object: string, search: string) => void>;
  readonly autoFocus?: Maybe<boolean>;
  /** Set by the kit's `Field` when it shows an error. */
  readonly 'aria-describedby'?: Maybe<string>;
}

/** So many of each kind that every kind stays in sight. */
const OF_EACH_KIND = 5;
/** One search over several kinds of records. A kind that cannot be searched right now does not hide the others. */
async function ofEveryKind(kinds: readonly string[], search: (object: string) => Promise<readonly LookupOption[]>, nameOf: Maybe<(object: string) => string>): Promise<readonly LookupOption[]> {
  const answers = await Promise.allSettled(kinds.map(search));
  const refused = answers.find((answer) => answer.status === 'rejected');
  if (refused !== undefined && answers.every((answer) => answer.status === 'rejected')) throw refused.reason;
  return answers.flatMap((answer, index) => {
    const object = kinds[index] ?? '';
    return answer.status === 'rejected' ? [] : answer.value.slice(0, OF_EACH_KIND).map((option) => ({ id: `${object} ${option.id}`, label: option.label, hint: nameOf?.(object) ?? option.hint }));
  });
}

/** The control for a field. The words around it (label, help, error) are the form's. */
export function FieldInput({ field, values, onChange, lookup, kind, onCreate, autoFocus, 'aria-describedby': error, ...rest }: FieldInputProps): ReactElement {
  const control = { ...rest, describedBy: rest.describedBy ?? error };
  const value = values[field.id];
  const set = (next: unknown): void => onChange({ [field.id]: next }, null);
  const { id, label: name, describedBy, invalid, disabled, size } = control;
  const scaled = (digits: number, keep: number, suffix: string | null): ReactElement => (
    <ScaledInput
      {...control}
      digits={digits}
      keep={keep}
      suffix={suffix}
      value={typeof value === 'number' ? value : null}
      onChange={(next, problem) => onChange({ [field.id]: next }, problem === null ? null : numberProblem(problem))}
    />
  );
  const text = (type: string, autoComplete: string): ReactElement => (
    <Input id={id} type={type} size={size} autoComplete={autoComplete} autoFocus={autoFocus} aria-label={name} aria-describedby={describedBy} invalid={invalid} disabled={disabled} value={isEmpty(value) ? '' : String(value)} onChange={(event) => set(event.target.value === '' ? null : event.target.value)} />
  );
  switch (field.type) {
    case 'money': {
      const currency = currencyOf(field, values);
      return scaled(currencyDigits(currency), currencyDigits(currency), currency);
    }
    case 'quantity':
      return scaled(QUANTITY_DIGITS, 0, unitOf(field, values));
    case 'rate':
      return scaled(RATE_DIGITS, 0, '%');
    case 'number':
      return scaled(0, 0, null);
    case 'email':
      return text('email', 'email');
    case 'phone':
      return text('tel', 'tel');
    case 'url':
      return text('url', 'url');
    case 'longtext':
      return <Textarea id={id} rows={4} aria-label={name} aria-describedby={describedBy} invalid={invalid} disabled={disabled} value={isEmpty(value) ? '' : String(value)} onChange={(event) => set(event.target.value === '' ? null : event.target.value)} />;
    case 'date':
      return <DateInput id={id} size={size} aria-label={name} invalid={invalid} disabled={disabled} value={isEmpty(value) ? '' : String(value).slice(0, 10)} onChange={(next) => set(next === '' ? null : next)} />;
    case 'datetime':
      return <DateInput id={id} size={size} withTime aria-label={name} invalid={invalid} disabled={disabled} value={isEmpty(value) ? '' : clockOf(String(value))} onChange={(next) => set(momentOf(next))} />;
    case 'boolean':
      return <Switch id={id} checked={value === true} onChange={set} label={name ?? say(field.label)} disabled={disabled} describedBy={describedBy} />;
    case 'tags':
      return <TagInput id={id} value={Array.isArray(value) ? value.map(String) : []} onChange={(next) => set([...next])} label={name ?? say(field.label)} />;
    case 'address':
      return <AddressInput {...control} value={(value as Address | null | undefined) ?? null} onChange={set} />;
    case 'select':
    case 'status':
      return (
        <Select
          id={id}
          size={size}
          label={name}
          invalid={invalid}
          disabled={disabled}
          value={isEmpty(value) ? '' : String(value)}
          onChange={(next) => set(next === '' ? null : next)}
          options={[...(isEmpty(value) || field.required !== true ? [{ value: '', label: word('choose') }] : []), ...field.options.map((option) => ({ value: option.value, label: say(option.label) }))]}
        />
      );
    case 'reference': {
      const { to, labelField, creatable } = field;
      return (
        <LookupInput
          {...control}
          autoFocus={autoFocus}
          value={isEmpty(value) ? null : { id: String(value), label: fieldText(field, values) }}
          load={(search, signal) => (lookup === undefined ? Promise.resolve([]) : lookup(to, search, signal))}
          onChange={(option) => onChange({ [field.id]: option?.id ?? null, ...(labelField === undefined ? {} : { [labelField]: option?.label ?? null }) }, null)}
          onCreate={creatable === true && onCreate !== undefined ? (search) => onCreate(to, search) : undefined}
        />
      );
    }
    case 'record': {
      const link = isEmpty(value) ? null : (value as RecordLink);
      return (
        <LookupInput
          {...control}
          autoFocus={autoFocus}
          value={link === null ? null : { id: `${link.object} ${link.id}`, label: fieldText(field, values) }}
          load={(search, signal) => (lookup === undefined ? Promise.resolve([]) : ofEveryKind(field.to, (object) => lookup(object, search, signal), kind))}
          onChange={(option) => {
            const [object, ...rest] = option?.id.split(' ') ?? [];
            set(option === null || object === undefined ? null : ({ object, id: rest.join(' '), label: option.label } satisfies RecordLink));
          }}
        />
      );
    }
    default:
      return text('text', 'off');
  }
}
