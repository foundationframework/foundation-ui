'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./forms"
//
// The composite form controls: the ones built out of several primitives and a keyboard contract.

import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent as ReactChangeEvent,
  type FormEvent as ReactFormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { classNames as cx, Checkbox, Glyph, IconButton } from './primitives.js';
import { Icon } from './icons.js';
import { useUi } from './theme.js';
import { closeOverlay, openOverlay } from './behaviour.js';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  type Localization,
} from '@ottili/foundation-core/i18n';
import { textDirection } from '@ottili/foundation-core/locale';
import {
  calendarMonth,
  minorUnitsToText,
  parseIsoDate,
  parseMinorUnits,
  shiftMonth,
} from './calendar.js';

import type { FilterCondition, FilterExpression, FilterOperator } from '@ottili/foundation-contracts/saved-view';
import { EMPTY_FILTER } from '@ottili/foundation-contracts/saved-view';
import {
  appendChild,
  createCondition,
  createGroup,
  defaultOperatorFor,
  isCondition,
  isGroup,
  isUnaryOperator,
  operatorsFor,
  removeChild,
  replaceChild,
  setConditionField,
  setConditionOperator,
  setConditionValue,
  toggleGroupKind,
  toggleNot,
} from './filter-tree.js';

export const MODULE_ID = 'ottili.foundation.ui/forms' as const;

/**
 * The localization a form input formats with.
 *
 * When the Ui context carries a resolved `localization` (the company's locale/timezone/currency,
 * the way TASK-0012's consumer wires it through `@ottili/foundation-core/locale`
 * `resolveActiveLocale`), that is used verbatim. Otherwise one is derived from the Ui locale —
 * patched with the caller's `currency` where the input is money-denominated. Either way all
 * formatting flows through exactly one formatter: `@ottili/foundation-core/i18n`.
 */
function effectiveLocalization(
  ui: { readonly locale: string; readonly localization?: Localization },
  currency?: string,
): Localization {
  const base = ui.localization ?? { locale: ui.locale, timezone: 'UTC', currency: 'USD' };
  return currency === undefined ? base : { ...base, currency };
}

/**
 * The decimal separator the active locale uses, derived from the single number formatter.
 *
 * No component calls `Intl` directly; this asks `formatNumber` how `1.5` reads and reads the
 * separator it puts between the digits.
 */
function decimalSeparatorFor(local: Localization): '.' | ',' {
  return formatNumber(1.5, local).includes(',') ? ',' : '.';
}

interface FieldShellProps {
  readonly id: string;
  readonly labelKey: string;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean | undefined;
  readonly required?: boolean | undefined;
}

/**
 * A labelled field with the chapter-55 error association, in one place.
 *
 * Every input family member renders a visible `<label>` (named by `id`), and the error — when
 * present — appears as a `role="alert"` paragraph whose id is threaded to the control via
 * `aria-describedby`, and the control is flagged `aria-invalid` and the field carries a
 * `--invalid` class. `aria-invalid` reflects the caller's `invalid` flag OR the presence of an
 * error message, which is the WCAG 2.2 rule: a message with no invalid state is a message that
 * never gets announced.
 */
function fieldShell(
  props: FieldShellProps,
  renderControl: (ids: { readonly describeId: string | undefined; readonly invalid: boolean }) => ReactNode,
  translate: (key: string, values?: Readonly<Record<string, string | number>>) => string,
): ReactElement {
  const errorId = props.errorKey === undefined ? undefined : `${props.id}-error`;
  const invalid = props.invalid === true || props.errorKey !== undefined;
  return createElement(
    'div',
    { className: cx('ottili-field', invalid && 'ottili-field--invalid') },
    createElement(
      'label',
      { className: 'ottili-field__label', htmlFor: props.id, id: `${props.id}-label` },
      translate(props.labelKey),
      props.required === true
        ? createElement(
            'span',
            { className: 'ottili-field__required' },
            ` ${translate('foundation.form.required')}`,
          )
        : null,
    ),
    renderControl({ describeId: errorId, invalid }),
    props.errorKey === undefined
      ? null
      : createElement(
          'p',
          { className: 'ottili-field__error', id: errorId, role: 'alert' },
          translate(props.errorKey),
        ),
  );
}

/** Today's ISO date, in the component's local timezone. */
function todayIso(supplied?: string): string {
  if (supplied !== undefined) return supplied;
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export function SearchField(props: {
  readonly id: string;
  readonly placeholderKey?: string;
  readonly shortcut?: string;
  /** Controlled query value when `onChange` is provided. */
  readonly value?: string;
  /** Called on each edit; makes the input controlled. */
  readonly onChange?: (value: string) => void;
  /** Called when the user submits (Enter), e.g. to run a SearchProvider. */
  readonly onSubmit?: () => void;
  readonly action?: ReactNode;
}): ReactElement {
  const { translate } = useUi();
  const controlled = props.onChange !== undefined;
  return createElement(
    'div',
    { className: 'ottili-search' },
    createElement(
      'span',
      {
        className: 'ottili-icon',
        'data-icon': 'search',
        'aria-hidden': 'true',
      },
      createElement(Icon, { name: 'search', size: 16 }),
    ),
    createElement('input', {
      id: props.id,
      type: 'search',
      className: 'ottili-search__input',
      'aria-label': translate('foundation.form.search'),
      placeholder: props.placeholderKey === undefined ? undefined : translate(props.placeholderKey),
      ...(controlled
        ? { value: props.value ?? '', onChange: (e: { target: { value: string } }) => props.onChange?.(e.target.value) }
        : { defaultValue: props.value }),
      onKeyDown:
        props.onSubmit === undefined
          ? undefined
          : (e: KeyboardEvent) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                props.onSubmit?.();
              }
            },
    }),
    props.shortcut === undefined
      ? null
      : createElement(
          'kbd',
          { className: 'ottili-search__shortcut', 'aria-hidden': 'true' },
          props.shortcut,
        ),
    props.action,
  );
}

/**
 * A company switcher.
 *
 * A combobox, not a link list: the current company is the value, and the value is announced.
 * Rendering the switcher as a menu of links is what makes a screen reader user unable to answer
 * "which company am I looking at" without leaving the page.
 */
export function CompanySwitcher(props: {
  readonly id: string;
  readonly current: string;
  readonly companies: readonly {
    readonly id: string;
    readonly name: string;
    readonly environment?: string;
  }[];
  readonly open?: boolean;
}): ReactElement {
  const { translate } = useUi();
  const listId = `${props.id}-list`;
  return createElement(
    'div',
    { className: 'ottili-switcher' },
    createElement(
      'button',
      {
        type: 'button',
        id: props.id,
        className: 'ottili-switcher__trigger',
        'aria-haspopup': 'listbox',
        'aria-expanded': props.open === true ? 'true' : 'false',
        // `aria-haspopup` already says what opens. Adding `aria-controls` on top of it is a
        // relationship no checker can confirm — a popup named by `aria-haspopup` may not exist
        // until it opens — so the wiring this component's own script needs lives in a data
        // attribute instead. See `controllerFor` in ./behaviour.
        'data-ottili-controls': listId,
        'aria-label': `${translate('foundation.navigation.company_switcher')}: ${props.current}`,
      },
      createElement(
        'span',
        {
          className: 'ottili-icon',
          'data-icon': 'company',
          'aria-hidden': 'true',
        },
        createElement(Icon, { name: 'company', size: 16 }),
      ),
      props.current,
    ),
    createElement(
      'ul',
      {
        role: 'listbox',
        id: listId,
        className: 'ottili-switcher__list',
        'aria-label': translate('foundation.navigation.company_switcher'),
        hidden: props.open !== true,
      },
      ...props.companies.map((company) =>
        createElement(
          'li',
          {
            key: company.id,
            role: 'option',
            'aria-selected': company.name === props.current ? 'true' : 'false',
            className: cx(
              'ottili-switcher__option',
              company.name === props.current && 'is-current',
            ),
            tabIndex: -1,
          },
          company.name,
          company.environment === undefined
            ? null
            : createElement('span', { className: 'ottili-switcher__env' }, company.environment),
        ),
      ),
    ),
  );
}

const PAD2 = (n: number): string => (n < 10 ? `0${n}` : String(n));

/** The `yyyy-mm-dd` prefix of a value, or `undefined` when it has none. */
function datePartOf(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match === null ? undefined : (match[1] ?? undefined);
}

/** `yyyy-mm` from a value or today's date; the month the calendar cursor sits in. */
function cursorMonthOf(value: string | undefined, today: string): string {
  const day = datePartOf(value);
  if (day !== undefined) return day.slice(0, 7);
  return today.slice(0, 7);
}

/** Split a `yyyy-mm` cursor into parts, falling back to the current month when malformed. */
function splitYm(cursor: string): { readonly year: number; readonly month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(cursor);
  if (match === null) return { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
  return { year: Number(match[1]), month: Number(match[2]) };
}

/** Move a `yyyy-mm` cursor by `delta` months. */
function shiftYm(cursor: string, delta: number): string {
  const { year, month } = splitYm(cursor);
  const moved = shiftMonth(year, month, delta);
  return `${String(moved.year).padStart(4, '0')}-${PAD2(moved.month)}`;
}

/**
 * The roving day (tabIndex 0) for a calendar grid: the selected date when it is within the
 * visible month, otherwise the first of the visible month. One day always carries the tab stop
 * so Tab lands somewhere in the grid and the arrow keys take over (ch. 56).
 */
function rovingDateOf(cursor: string, value: string | undefined): string {
  const day = datePartOf(value);
  if (day !== undefined && day.startsWith(cursor)) return day;
  return `${cursor}-01`;
}

/**
 * Format one value for the live preview, or `''` when it cannot be represented as an instant.
 *
 * `formatDateTime` throws on an unparseable value so the caller decides what to render; here an
 * incomplete or malformed value shows no preview instead of crashing the field.
 */
function formatPreview(iso: string, local: Localization, options: Intl.DateTimeFormatOptions): string {
  if (iso.length === 0) return '';
  const withNoon = iso.length === 10 ? `${iso}T12:00:00` : iso;
  const probe = new Date(withNoon);
  if (Number.isNaN(probe.getTime()) || !Number.isFinite(probe.getTime())) return '';
  try {
    return formatDateTime(withNoon, local, options);
  } catch {
    return '';
  }
}

interface CalendarDialogProps {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string | undefined;
  readonly cursor: string;
  readonly roving: string;
  readonly today: string;
  readonly open: boolean;
  readonly onSelect: (date: string) => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly translate: (key: string, values?: Readonly<Record<string, string | number>>) => string;
}

/**
 * The calendar popover shared by DatePicker and DateTimePicker.
 *
 * A labelled `role="dialog"` on a `dropdown` layer (so Escape closes it, ADR-0021's keyboard
 * side), containing a month header the user flips with prev/next buttons and a `role="grid"`
 * whose day buttons carry `data-ottili-day` for the roving keyboard contract in `./behaviour`.
 * The weekday row is `columnheader`, each week a `row`, so a grid cell's position is announced
 * rather than guessed. Hidden-until-open via React state, reconciled with the behaviour
 * module's own `closeOverlay` (Escape/outside-click) by a hidden-attribute observer in the
 * caller.
 */
function calendarDialog(props: CalendarDialogProps): ReactElement {
  const { year, month } = splitYm(props.cursor);
  const monthData = calendarMonth(year, month, {
    selected: datePartOf(props.value),
    today: props.today,
  });
  return createElement(
    'div',
    {
      id: props.id,
      role: 'dialog',
      'aria-label': props.translate(props.labelKey),
      className: 'ottili-datepicker__popover',
      'data-ottili-layer': 'dropdown',
      hidden: props.open === false,
    },
    createElement(
      'header',
      { className: 'ottili-datepicker__header' },
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-datepicker__nav',
          'aria-label': props.translate('foundation.form.previous_month'),
          onClick: props.onPrev,
        },
        createElement(Glyph, { name: 'chevron-left' }),
      ),
      createElement(
        'div',
        { className: 'ottili-datepicker__month', 'aria-live': 'polite' },
        monthData.title,
      ),
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-datepicker__nav',
          'aria-label': props.translate('foundation.form.next_month'),
          onClick: props.onNext,
        },
        createElement(Glyph, { name: 'chevron-right' }),
      ),
    ),
    createElement(
      'div',
      {
        role: 'grid',
        className: 'ottili-datepicker__grid',
        'aria-label': monthData.title,
        'data-ottili-behaviour': 'calendar',
      },
      createElement(
        'div',
        { role: 'row', className: 'ottili-datepicker__weekdays' },
        ...props.translate('foundation.form.weekday_header').split(' ').map((day, index) =>
          createElement(
            'span',
            { key: `${day}-${index}`, role: 'columnheader', className: 'ottili-datepicker__weekday' },
            day,
          ),
        ),
      ),
      ...monthData.days.map((week, weekIndex) =>
        createElement(
          'div',
          { key: `w${weekIndex}`, role: 'row', className: 'ottili-datepicker__week' },
          ...week.map((day) =>
            createElement(
              'span',
              { key: day.date, role: 'gridcell' },
              createElement(
                'button',
                {
                  type: 'button',
                  className: cx(
                    'ottili-datepicker__day',
                    day.selected === true && 'is-selected',
                    day.today === true && 'is-today',
                    day.outside === true && 'is-outside',
                  ),
                  'data-ottili-day': day.date,
                  'aria-pressed': day.selected === true ? 'true' : 'false',
                  'aria-current': day.today === true ? 'date' : undefined,
                  tabIndex: day.date === props.roving ? 0 : -1,
                  onClick: () => props.onSelect(day.date),
                },
                String(day.day),
              ),
            ),
          ),
        ),
      ),
    ),
    createElement('p', { className: 'ottili-datepicker__hint' }, props.translate('foundation.form.calendar_hint')),
  );
}

/**
 * Open/close state for a calendar popover that reconciles React with the behaviour module.
 *
 * `openOverlay`/`closeOverlay` in `./behaviour` flip the popover's `hidden` (Escape and
 * outside-click close it from there, without React running). A hidden-attribute observer keeps
 * React's `open` state in agreement, so a later re-render never re-opens a calendar the user
 * just dismissed.
 */
function useCalendarOpen(popoverId: string): readonly [boolean, (open: boolean, anchor: Element) => void] {
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  useEffect(() => {
    const popover = document.getElementById(popoverId);
    if (popover === null) return;
    const sync = (): void => {
      const next = !popover.hasAttribute('hidden');
      if (next !== openRef.current) {
        openRef.current = next;
        setOpen(next);
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(popover, { attributes: true, attributeFilter: ['hidden'] });
    return () => observer.disconnect();
  }, [popoverId]);
  const commit = useCallback(
    (nextOpen: boolean, anchor: Element): void => {
      openRef.current = nextOpen;
      setOpen(nextOpen);
      if (nextOpen) openOverlay(popoverId, anchor);
      else closeOverlay(popoverId);
    },
    [popoverId],
  );
  return [open, commit];
}

/**
 * Focus the calendar popover's roving day once it is open.
 *
 * The focus is issued from `useEffect` — after React has committed the render that removed the
 * popover's `hidden` — instead of immediately or in a `requestAnimationFrame`, where a still
 * `hidden` node silently refuses focus (a hidden element cannot receive focus). Land the screen
 * reader and keyboard on a real, visible day so the arrow keys drive the grid. Re-focusing on a
 * `roving` change also follows an ArrowLeft/Right or prev/next-month flip onto the new roving day.
 */
function useCalendarFocus(open: boolean, popoverId: string, roving: string): void {
  useEffect(() => {
    if (!open) return;
    const popover = document.getElementById(popoverId);
    if (popover === null || popover.hasAttribute('hidden')) return;
    const rovingEl = popover.querySelector(`[data-ottili-day="${roving}"]`);
    if (rovingEl instanceof HTMLElement) rovingEl.focus();
  }, [open, popoverId, roving]);
}

export interface DatePickerProps {
  readonly id: string;
  readonly labelKey: string;
  readonly value?: string;
  readonly onValueChange: (value: string) => void;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly today?: string;
}

/**
 * A labelled date input with a keyboard-navigable calendar popover.
 *
 * Ported from v1 `ottili-platform/packages/foundation/ui/src/forms/DatePicker.tsx` (SoT §47.3).
 * Where v1 pinned the browser's native `type="date"`, v2 formats through the single
 * `@ottili/foundation-core/i18n` `formatDateTime` and drives the calendar from the roving
 * keyboard contract in `./behaviour`, so there is exactly one formatter and the popover is
 * keyboard-operable on any engine. The value is `yyyy-mm-dd`; the error is associated via
 * `aria-describedby` (ch. 55).
 */
export function DatePicker(props: DatePickerProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const { id, labelKey, value, onValueChange, errorKey, required, disabled, today } = props;
  const local = effectiveLocalization(ui);
  const resolvedToday = todayIso(today);
  const [cursor, setCursor] = useState(() => cursorMonthOf(value, resolvedToday));
  const roving = rovingDateOf(cursor, value);
  const popoverId = `${id}-popover`;
  const [open, commitOpen] = useCalendarOpen(popoverId);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useCalendarFocus(open, popoverId, roving);

  const openCalendar = useCallback(
    (anchor: Element): void => {
      commitOpen(true, anchor);
      setCursor(cursorMonthOf(value, resolvedToday));
    },
    [value, resolvedToday, commitOpen],
  );


  return fieldShell(
    { id, labelKey, errorKey, required },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        { className: 'ottili-datepicker' },
        createElement('input', {
          id,
          type: 'text',
          inputMode: 'numeric',
          className: 'ottili-input',
          dir: textDirection(local.locale),
          'aria-invalid': invalid ? 'true' : undefined,
          'aria-describedby': describeId,
          autoComplete: 'off',
          value: value ?? '',
          onChange: (event) => onValueChange(event.currentTarget.value),
          disabled,
        }),
        createElement(
          'span',
          { className: 'ottili-visually-hidden', id: `${id}-format` },
          translate('foundation.form.date_format'),
        ),
        createElement(
          'button',
          {
            type: 'button',
            ref: triggerRef,
            className: 'ottili-datepicker__trigger',
            'aria-label': translate('foundation.form.choose_date'),
            'aria-haspopup': 'dialog',
            'aria-expanded': open ? 'true' : 'false',
            'data-ottili-controls': popoverId,
            disabled,
            onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
              if (open) commitOpen(false, event.currentTarget);
              else openCalendar(event.currentTarget);
            },
          },
          createElement(Icon, { name: 'calendar', size: 18 }),
        ),
        calendarDialog({
          id: popoverId,
          labelKey,
          value,
          cursor,
          roving,
          today: resolvedToday,
          open,
          translate,
          onSelect: (date) => {
            onValueChange(date);
            commitOpen(false, triggerRef.current ?? document.body);
          },
          onPrev: () => setCursor((current) => shiftYm(current, -1)),
          onNext: () => setCursor((current) => shiftYm(current, 1)),
        }),
      ),
    translate,
  );
}

export interface DateTimePickerProps {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly today?: string;
}

const ISO_SPLIT = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;

/**
 * A labelled date-and-time input: a date field with a keyboard-navigable calendar popover and a
 * native time field, plus a formatted preview.
 *
 * Ported from v1 `ottili-platform/packages/foundation/ui/src/forms/DateTimePicker.tsx`
 * (SoT §47.3). v1 used the native `datetime-local` input; v2 keeps the same `yyyy-mm-ddThh:mm`
 * contract but routes display through `@ottili/foundation-core/i18n` `formatDateTime` (the one
 * formatter) and a `yyyy-mm-dd`-shaped date field plus `type="time"` field, so the value is
 * keyboard-typed and the calendar stays keyboard-operable. The error is associated via
 * `aria-describedby` (ch. 55).
 */
export function DateTimePicker(props: DateTimePickerProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const { id, labelKey, value, onValueChange, errorKey, required, disabled, today } = props;
  const local = effectiveLocalization(ui);
  const resolvedToday = todayIso(today);
  const match = ISO_SPLIT.exec(value);
  const datePart = match === null ? '' : (match[1] ?? '');
  const timePart = match === null ? '' : (match[2] ?? '');
  const [cursor, setCursor] = useState(() => cursorMonthOf(datePart || undefined, resolvedToday));
  const roving = rovingDateOf(cursor, datePart || undefined);
  const popoverId = `${id}-popover`;
  const [open, commitOpen] = useCalendarOpen(popoverId);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useCalendarFocus(open, popoverId, roving);
  const preview = value === '' ? '' : formatPreview(value, local, { dateStyle: 'medium', timeStyle: 'short' });

  const openCalendar = useCallback(
    (anchor: Element): void => {
      setCursor(cursorMonthOf(datePart || undefined, resolvedToday));
      commitOpen(true, anchor);
    },
    [datePart, resolvedToday, commitOpen],
  );

  return fieldShell(
    { id, labelKey, errorKey, required },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        { className: 'ottili-datetime' },
        createElement(
          'div',
          { className: 'ottili-datetime__fields' },
          createElement('input', {
            id,
            type: 'text',
            inputMode: 'numeric',
            className: 'ottili-input',
            dir: textDirection(local.locale),
            'aria-invalid': invalid ? 'true' : undefined,
            'aria-describedby': describeId,
            autoComplete: 'off',
            value: datePart,
            placeholder: translate('foundation.form.date_placeholder'),
            onChange: (event: ReactChangeEvent<HTMLInputElement>) => {
              const date = event.currentTarget.value;
              onValueChange(parseIsoDate(date) !== null ? `${date}T${timePart || '00:00'}` : date);
            },
            disabled,
          }),
          createElement(
            'span',
            { className: 'ottili-visually-hidden', id: `${id}-format` },
            translate('foundation.form.datetime_format'),
          ),
          createElement('label', { className: 'ottili-visually-hidden', htmlFor: `${id}-time` }, translate('foundation.form.time')),
          createElement('input', {
            id: `${id}-time`,
            type: 'time',
            className: 'ottili-input ottili-datetime__time',
            value: timePart,
            'aria-invalid': invalid ? 'true' : undefined,
            'aria-describedby': describeId,
            onChange: (event: ReactChangeEvent<HTMLInputElement>) => {
              const time = event.currentTarget.value;
              onValueChange(`${datePart || resolvedToday}T${time || '00:00'}`);
            },
            disabled,
          }),
          createElement(
            'button',
            {
              type: 'button',
              ref: triggerRef,
              className: 'ottili-datepicker__trigger',
              'aria-label': translate('foundation.form.choose_datetime'),
              'aria-haspopup': 'dialog',
              'aria-expanded': open ? 'true' : 'false',
              'data-ottili-controls': popoverId,
              disabled,
            onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
              if (open) commitOpen(false, event.currentTarget);
              else openCalendar(event.currentTarget);
            },
            },
            createElement(Icon, { name: 'calendar', size: 18 }),
          ),
        ),
        createElement(
          'p',
          { className: 'ottili-datetime__preview', 'data-date-time-preview': preview },
          preview,
        ),
        calendarDialog({
          id: popoverId,
          labelKey,
          value: datePart || undefined,
          cursor,
          roving,
          today: resolvedToday,
          open,
          translate,
          onSelect: (date) => {
            onValueChange(`${date}T${timePart || '00:00'}`);
            commitOpen(false, triggerRef.current ?? document.body);
          },
          onPrev: () => setCursor((current) => shiftYm(current, -1)),
          onNext: () => setCursor((current) => shiftYm(current, 1)),
        }),
      ),
    translate,
  );
}

export interface TimezoneOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface TimezonePickerProps {
  readonly id: string;
  readonly labelKey: string;
  readonly options: readonly TimezoneOption[];
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly placeholderKey?: string;
}

/**
 * A labelled select of timezones.
 *
 * Ported from v1 `ottili-platform/packages/foundation/ui/src/forms/TimezonePicker.tsx`
 * (SoT §47.3). Callers supply the options (raw labels are data, not copy — a company filters to
 * its own zones and names them in its own words); the control is a native `<select>` so the
 * keyboard contract is the platform's. The error is associated via `aria-describedby` (ch. 55).
 */
export function TimezonePicker(props: TimezonePickerProps): ReactElement {
  const { translate } = useUi();
  const { id, labelKey, options, value, onValueChange, errorKey, required, disabled, placeholderKey } = props;
  return fieldShell(
    { id, labelKey, errorKey, required },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        { className: 'ottili-timezone' },
        createElement(
          'select',
          {
            id,
            className: 'ottili-select',
            'aria-invalid': invalid ? 'true' : undefined,
            'aria-describedby': describeId,
            value,
            onChange: (event: ReactChangeEvent<HTMLSelectElement>) => onValueChange(event.currentTarget.value),
            disabled,
          },
          placeholderKey === undefined
            ? null
            : createElement(
                'option',
                { value: '', disabled: true },
                translate(placeholderKey),
              ),
          ...options.map((option) =>
            createElement(
              'option',
              { key: option.value, value: option.value, disabled: option.disabled === true },
              option.label,
            ),
          ),
        ),
      ),
    translate,
  );
}

export interface ColorPickerProps {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly disabled?: boolean;
}

/**
 * A labelled colour input with a visible hex swatch.
 *
 * Ported from v1 `ottili-platform/packages/foundation/ui/src/forms/ColorPicker.tsx` (SoT §47.3).
 * The native `type="color"` input carries the value (`#rrggbb`); a swatch beside it shows the
 * chosen hex as text so the choice is reported in text, not just as a colour patch. The error is
 * associated via `aria-describedby` (ch. 55).
 */
export function ColorPicker(props: ColorPickerProps): ReactElement {
  const { translate } = useUi();
  const { id, labelKey, value, onValueChange, errorKey, required, disabled } = props;
  return fieldShell(
    { id, labelKey, errorKey, required },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        { className: 'ottili-color' },
        createElement('input', {
          id,
          type: 'color',
          className: 'ottili-color__input',
          value: /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000',
          'aria-invalid': invalid ? 'true' : undefined,
          'aria-describedby': describeId,
          onChange: (event) => onValueChange(event.currentTarget.value),
          disabled,
        }),
        createElement(
          'span',
          { className: 'ottili-color__swatch', 'aria-hidden': 'true' },
          createElement('span', { className: 'ottili-color__chip', style: { background: value } }),
          createElement('span', { className: 'ottili-color__value' }, value),
        ),
      ),
    translate,
  );
}

export interface CurrencyInputProps {
  readonly id: string;
  readonly labelKey: string;
  /** The amount in integer minor units (cents) — never a float dollar amount. */
  readonly value?: number;
  readonly onValueChange: (value: number) => void;
  readonly currency?: string;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly disabled?: boolean;
}

/**
 * A labelled money input that round-trips through integer minor units.
 *
 * Ported from v1 `ottili-platform/packages/foundation/ui/src/forms/CurrencyInput.tsx`
 * (SoT §47.3). v1 kept the value as a string; v2 consumes and emits integer minor units (cents)
 * to match `@ottili/foundation-core/i18n` `formatMoney`'s contract — a monetary amount that has
 * been through a float is an amount through a rounding decision nobody made deliberately. The
 * visible field is decimal text (parsed to minor units by `parseMinorUnits`), and a visually
 * hidden live readout re-formats the committed minor units with `formatMoney` so every render
 * goes through the one money formatter. The error is associated via `aria-describedby` (ch. 55).
 */
export function CurrencyInput(props: CurrencyInputProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const { id, labelKey, value = 0, onValueChange, currency, errorKey, required, disabled } = props;
  const local =
    currency === undefined ? effectiveLocalization(ui) : effectiveLocalization(ui, (currency === 'USD' ? 'USD' : currency) as string);
  const decimal = decimalSeparatorFor(local);
  return fieldShell(
    { id, labelKey, errorKey, required },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        { className: 'ottili-currency', dir: textDirection(local.locale) },
        createElement(
          'span',
          { className: 'ottili-currency__symbol', 'aria-hidden': 'true' },
          formatMoney(1, local).replace(/[\d.,\s\u00a0]/g, '').trim() || '¤',
        ),
        createElement('input', {
          id,
          type: 'text',
          inputMode: 'decimal',
          className: 'ottili-input ottili-currency__input',
          'aria-invalid': invalid ? 'true' : undefined,
          'aria-describedby': describeId,
          defaultValue: value === 0 ? '' : minorUnitsToText(value, 2, decimal),
          onChange: (event) => {
            const parsed = parseMinorUnits(event.currentTarget.value, 2);
            onValueChange(parsed === null ? 0 : parsed.minorUnits);
          },
          disabled,
        }),
        createElement(
          'span',
          { className: 'ottili-visually-hidden', 'aria-live': 'polite', 'data-currency-formatted': 'true' },
          formatMoney(value, local),
        ),
      ),
    translate,
  );
}

export interface NumberInputProps {
  readonly id: string;
  readonly labelKey: string;
  readonly value?: string;
  readonly onValueChange: (value: string) => void;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly placeholderKey?: string;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly disabled?: boolean;
}

/**
 * A labelled number input with a formatted live readout.
 *
 * Ported from v1 `ottili-platform/packages/foundation/ui/src/forms/NumberInput.tsx` (SoT §47.3).
 * Kept as a native `type="number"` so keyboard entry and the platform input spinner work for
 * free; the value stays a string (parsing is the caller's job, matching v1). A visually hidden,
 * polite live readout re-formats the value with `@ottili/foundation-core/i18n` `formatNumber`
 * when it parses, so there is exactly one number formatter. The error is associated via
 * `aria-describedby` (ch. 55).
 */
export function NumberInput(props: NumberInputProps): ReactElement {
  const ui = useUi();
  const { translate } = ui;
  const { id, labelKey, value = '', onValueChange, min, max, step, placeholderKey, errorKey, required, disabled } = props;
  const local = effectiveLocalization(ui);
  const numeric = value.trim() === '' ? Number.NaN : Number(value);
  const readout = Number.isFinite(numeric) ? formatNumber(numeric, local) : '';
  return fieldShell(
    { id, labelKey, errorKey, required },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        { className: 'ottili-number', dir: textDirection(local.locale) },
        createElement('input', {
          id,
          type: 'number',
          className: 'ottili-input',
          'aria-invalid': invalid ? 'true' : undefined,
          'aria-describedby': describeId,
          value,
          min,
          max,
          step,
          placeholder: placeholderKey === undefined ? undefined : translate(placeholderKey),
          onChange: (event) => onValueChange(event.currentTarget.value),
          disabled,
        }),
        createElement(
          'span',
          { className: 'ottili-visually-hidden', 'aria-live': 'polite', 'data-number-formatted': 'true' },
          readout,
        ),
      ),
    translate,
  );
}

/**
 * A slider paired with a number field.
 *
 * Both, always. A slider alone cannot express 0.31 with a keyboard in fewer than thirty key
 * presses, and a number field alone loses the coarse adjustment the slider is good at — the
 * Flows inspector in the supplied images shows the pair for exactly this reason.
 */
export function Slider(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    { className: 'ottili-slider' },
    createElement('input', {
      id: props.id,
      type: 'range',
      className: 'ottili-slider__track',
      min: props.min,
      max: props.max,
      step: props.step,
      defaultValue: props.value,
      'aria-label': translate(props.labelKey),
    }),
    createElement('input', {
      type: 'number',
      className: 'ottili-slider__number',
      min: props.min,
      max: props.max,
      step: props.step,
      defaultValue: props.value,
      'aria-label': `${translate(props.labelKey)} (${translate('foundation.form.field')})`,
    }),
  );
}

export function TagInput(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly tags: readonly string[];
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    { className: 'ottili-taginput' },
    createElement(
      'ul',
      { className: 'ottili-taginput__tags', 'aria-label': translate(props.labelKey) },
      ...props.tags.map((tag) =>
        createElement(
          'li',
          { key: tag, className: 'ottili-chip' },
          createElement('span', { className: 'ottili-chip__label' }, tag),
          createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-chip__remove',
              'aria-label': `${translate('foundation.action.delete')}: ${tag}`,
            },
            createElement(Glyph, { name: 'cross' }),
          ),
        ),
      ),
    ),
    createElement('input', {
      id: props.id,
      type: 'text',
      className: 'ottili-taginput__input',
      'aria-label': translate(props.labelKey),
    }),
  );
}

export interface PermissionRow {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly grants: Readonly<Record<string, boolean | 'inherited'>>;
}

/**
 * The permission matrix.
 *
 * A real `role="grid"` with row and column headers, because that is what lets a screen reader
 * answer "what does this checkbox control" — in a matrix of eighty checkboxes, an unlabelled one
 * is indistinguishable from the seventy-nine around it.
 */
export function PermissionMatrix(props: {
  readonly id: string;
  readonly columns: readonly { readonly id: string; readonly label: string }[];
  readonly rows: readonly PermissionRow[];
  readonly readOnly?: boolean;
}): ReactElement {
  const { translate } = useUi();
  // One table per group, each captioned with its group name.
  //
  // The alternative — one table with `scope="colgroup"` banner rows — produces header cells that
  // head no data cells, and it asks a screen-reader user to remember which banner they last
  // passed while reading row four hundred. A caption is announced with the table it belongs to.
  const groups: { readonly group: string; readonly rows: PermissionRow[] }[] = [];
  for (const row of props.rows) {
    const last = groups.at(-1);
    if (last !== undefined && last.group === row.group) last.rows.push(row);
    else groups.push({ group: row.group, rows: [row] });
  }
  return createElement(
    'div',
    {
      className: 'ottili-matrix',
      id: props.id,
      role: 'group',
      'aria-label': translate('foundation.form.permission_matrix'),
    },
    ...groups.map((group) =>
      createElement(
        'table',
        { key: group.group, className: 'ottili-matrix__table' },
        createElement('caption', { className: 'ottili-matrix__caption' }, group.group),
        createElement(
          'thead',
          null,
          createElement(
            'tr',
            null,
            createElement('th', { scope: 'col' }, translate('foundation.form.permission_subject')),
            ...props.columns.map((column) =>
              createElement('th', { key: column.id, scope: 'col' }, column.label),
            ),
          ),
        ),
        createElement(
          'tbody',
          null,
          ...group.rows.map((row) =>
            createElement(
              'tr',
              { key: row.id },
              createElement('th', { scope: 'row' }, row.label),
              ...props.columns.map((column) => {
                const grant = row.grants[column.id];
                return createElement(
                  'td',
                  { key: column.id },
                  grant === 'inherited'
                    ? createElement(
                        'span',
                        { className: 'ottili-matrix__inherited' },
                        createElement(Glyph, { name: 'dash' }),
                        createElement(
                          'span',
                          { className: 'ottili-visually-hidden' },
                          translate('foundation.form.permission_inherited'),
                        ),
                      )
                    : createElement(Checkbox, {
                        id: `${props.id}-${row.id}-${column.id}`,
                        // The name has to say which permission on which subject. "Permissions"
                        // repeated across sixty checkboxes names none of them.
                        label: `${row.label} \u2013 ${column.label}`,
                        labelHidden: true,
                        checked: grant === true,
                        disabled: props.readOnly === true,
                      }),
                );
              }),
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * A stepper.
 *
 * An ordered list with the current step marked by `aria-current`, and completed steps saying so
 * in text rather than only with a tick. The visual tick is decorative; "completed" is the
 * information.
 */
export function Stepper(props: {
  readonly steps: readonly {
    readonly id: string;
    readonly label: string;
    readonly state: 'complete' | 'current' | 'upcoming';
  }[];
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'ol',
    { className: 'ottili-stepper', 'aria-label': translate('foundation.form.stepper') },
    ...props.steps.map((step, index) =>
      createElement(
        'li',
        {
          key: step.id,
          className: cx('ottili-stepper__step', `is-${step.state}`),
          'aria-current': step.state === 'current' ? 'step' : undefined,
        },
        createElement(
          'span',
          { className: 'ottili-stepper__marker', 'aria-hidden': 'true' },
          step.state === 'complete' ? createElement(Glyph, { name: 'check' }) : String(index + 1),
        ),
        createElement('span', { className: 'ottili-stepper__label' }, step.label),
        createElement(
          'span',
          { className: 'ottili-visually-hidden' },
          ` (${translate(`foundation.status.${step.state === 'complete' ? 'succeeded' : step.state === 'current' ? 'running' : 'queued'}`)})`,
        ),
      ),
    ),
  );
}

export function IconAction(props: {
  readonly labelKey: string;
  readonly icon: string;
}): ReactElement {
  return createElement(IconButton, { labelKey: props.labelKey, icon: props.icon });
}


// --- MultiSelect (ported from v1 forms/MultiSelect.tsx, SoT §47.3) -------------------------
//
// Ported from `ottili-platform/packages/foundation/ui/src/forms/MultiSelect.tsx`. Changes:
// v1 rendered each option as a wrapped `Checkbox` and owned open/close via document listeners;
// this repo's `Checkbox` primitive is presentational-only (ADR-0021, no `onChange`, uses
// `defaultChecked`), so the port uses the ARIA listbox pattern instead — a `role="combobox"`
// trigger showing removable chips and a `role="listbox"` with `aria-multiselectable` whose
// options carry `aria-selected`. Keyboard add/remove (ArrowDown/Up + Enter/Space toggles,
// Escape closes) and chip removal give the tag-editing behaviour the spec requires. Label,
// placeholder and error-surfacing follow the shared `fieldShell` (ch. 55).
export interface MultiSelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface MultiSelectProps {
  readonly id: string;
  readonly labelKey: string;
  readonly options: readonly MultiSelectOption[];
  readonly value: readonly string[];
  readonly onValueChange: (value: string[]) => void;
  readonly placeholderKey?: string;
  readonly disabled?: boolean;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly required?: boolean;
}

export function MultiSelect(props: MultiSelectProps): ReactElement {
  const { translate } = useUi();
  const { id, labelKey, options, value, onValueChange, placeholderKey, disabled, errorKey, required } = props;
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  const toggle = useCallback(
    (optionValue: string) => {
      onValueChange(
        value.includes(optionValue)
          ? value.filter((entry) => entry !== optionValue)
          : [...value, optionValue],
      );
    },
    [value, onValueChange],
  );

  // Re-clamp the active option whenever the option set changes, so the roving tab stop never
  // points past the last option.
  useEffect(() => {
    if (!open || options.length === 0) return;
    setActive((current) => (current < 0 || current >= options.length ? 0 : current));
  }, [open, options.length]);

  // Focus the active option once it is rendered, so arrow keys move a visible focus (ch. 56).
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list === null) return;
    const optionEl = list.querySelector<HTMLElement>(`[data-ottili-option-index="${active}"]`);
    if (optionEl !== null) optionEl.focus();
  }, [open, active]);

  const optionAt = (index: number): MultiSelectOption | undefined => options[index];
  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (disabled === true) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (open) setActive((current) => (current + 1) % Math.max(options.length, 1));
        else setOpen(true);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (open) setActive((current) => (current <= 0 ? options.length - 1 : current - 1));
        else setOpen(true);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (open) {
          const option = optionAt(active);
          if (option !== undefined && option.disabled !== true) toggle(option.value);
        } else {
          setOpen(true);
        }
        break;
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
      default:
        break;
    }
  };

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>): void => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActive((current) => (current + 1) % Math.max(options.length, 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActive((current) => (current <= 0 ? options.length - 1 : current - 1));
        break;
      case 'Home':
        event.preventDefault();
        setActive(0);
        break;
      case 'End':
        event.preventDefault();
        setActive(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        {
          const option = optionAt(active);
          if (option !== undefined && option.disabled !== true) toggle(option.value);
        }
        break;
      case 'Escape':
        event.preventDefault();
        setOpen(false);
        break;
      default:
        break;
    }
  };

  const selectedLabels = options
    .filter((option) => value.includes(option.value))
    .map((option) => option.label);
  const removeByLabel = (label: string): void => {
    const option = options.find((entry) => entry.label === label);
    if (option !== undefined) toggle(option.value);
  };
  const placeholder = placeholderKey === undefined ? '' : translate(placeholderKey);

  return fieldShell(
    { id, labelKey, errorKey, required },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        { className: 'ottili-multiselect' },
        createElement(
          'div',
          {
            id,
            role: 'combobox',
            'aria-expanded': open ? 'true' : 'false',
            'aria-haspopup': 'listbox',
            'aria-controls': open ? listId : undefined,
            'aria-invalid': invalid ? 'true' : undefined,
            'aria-labelledby': `${id}-label`,
            'aria-describedby': describeId,
            'aria-disabled': disabled === true ? 'true' : undefined,
            className: cx('ottili-multiselect__trigger', value.length > 0 && 'has-value'),
            tabIndex: disabled === true ? -1 : 0,
            onClick: () => {
              if (disabled !== true) setOpen((current) => !current);
            },
            onKeyDown: onTriggerKeyDown,
          },
          value.length === 0
            ? createElement('span', { className: 'ottili-multiselect__placeholder' }, placeholder)
            : selectedLabels.map((label) =>
                createElement(
                  'span',
                  { key: label, className: 'ottili-chip ottili-multiselect__chip' },
                  createElement('span', { className: 'ottili-chip__label' }, label),
                  createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'ottili-chip__remove',
                      'aria-label': translate('foundation.form.multiselect_remove', { label }),
                      onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
                        event.stopPropagation();
                        removeByLabel(label);
                      },
                    },
                    createElement(Glyph, { name: 'cross' }),
                  ),
                ),
              ),
          createElement(
            'span',
            { className: 'ottili-multiselect__caret', 'aria-hidden': 'true' },
            createElement(Glyph, { name: 'caret-down' }),
          ),
        ),
        open
          ? createElement(
              'ul',
              {
                ref: listRef,
                id: listId,
                role: 'listbox',
                'aria-multiselectable': 'true',
                'aria-label': translate(labelKey),
                className: 'ottili-multiselect__list',
                onKeyDown: onListKeyDown,
              },
              ...options.map((option, index) => {
                const checked = value.includes(option.value);
                return createElement(
                  'li',
                  {
                    key: option.value,
                    role: 'option',
                    'aria-selected': checked ? 'true' : 'false',
                    'aria-disabled': option.disabled === true ? 'true' : undefined,
                    'data-ottili-option-index': String(index),
                    'data-active': index === active || undefined,
                    tabIndex: index === active ? 0 : -1,
                    onMouseEnter: () => setActive(index),
                    onMouseDown: (event: ReactMouseEvent<HTMLLIElement>) => {
                      event.preventDefault();
                      if (option.disabled !== true) toggle(option.value);
                    },
                  },
                  createElement(
                    'span',
                    { className: 'ottili-multiselect__mark', 'aria-hidden': 'true' },
                    checked ? createElement(Glyph, { name: 'check' }) : null,
                  ),
                  createElement('span', { className: 'ottili-multiselect__option-label' }, option.label),
                );
              }),
            )
          : null,
      ),
    translate,
  );
}

// --- FilterBuilder (thin UI over foundation-core/saved-view, Blueprint ch. 42) --------------
//
// A UI for building the `FilterExpression` tree that `@ottili/foundation-core/saved-view`
// evaluates. There is exactly one filter model — a `FilterExpression` from
// `@ottili/foundation-contracts/saved-view` with the full operator set — and this component is
// a controlled editor over it (the tree-editing functions live in `./filter-tree`). No second
// filter model is invented. No v1 source file: v1 had a parallel in-UI filter model; this repo
// composes the tested `FilterExpression` model instead, and this UI is new.
export interface FilterField {
  readonly id: string;
  readonly label: string;
  readonly type: 'text' | 'number' | 'date' | 'select';
  /** Required when `type === 'select'`; the values a select operator picks from. */
  readonly options?: readonly { readonly value: string; readonly label: string }[];
}

export interface FilterBuilderProps {
  readonly id: string;
  readonly labelKey: string;
  readonly fields: readonly FilterField[];
  readonly value: FilterExpression;
  readonly onValueChange: (value: FilterExpression) => void;
  readonly errorKey?: string | undefined;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
}

type TranslateFn = (key: string, values?: Readonly<Record<string, string | number>>) => string;

export function FilterBuilder(props: FilterBuilderProps): ReactElement {
  const { translate } = useUi();
  const { id, labelKey, fields, value, onValueChange, errorKey, disabled } = props;
  return fieldShell(
    { id, labelKey, errorKey },
    ({ describeId, invalid }) =>
      createElement(
        'div',
        {
          className: 'ottili-filter-builder',
          'aria-describedby': describeId,
          'aria-invalid': invalid ? 'true' : undefined,
        },
        renderFilterNode({
          expression: value,
          onChange: onValueChange,
          fields,
          translate,
          path: 'root',
          isRoot: true,
          disabled: disabled === true,
        }),
      ),
    translate,
  );
}

interface RenderNodeOptions {
  readonly expression: FilterExpression;
  readonly onChange: (next: FilterExpression) => void;
  readonly fields: readonly FilterField[];
  readonly translate: TranslateFn;
  readonly path: string;
  readonly isRoot?: boolean;
  readonly disabled?: boolean | undefined;
  /** Called by a child to remove itself from its parent (absent for the root). */
  readonly onRemove?: (() => void) | undefined;
}

function renderFilterNode(opts: RenderNodeOptions): ReactNode {
  const { expression } = opts;
  if (expression.kind === 'not') {
    return createElement(
      'div',
      { className: 'ottili-filter-node ottili-filter-not', 'data-filter-path': opts.path },
      createElement(
        'div',
        { className: 'ottili-filter-not__label' },
        opts.translate('foundation.form.filter_not'),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-filter-node__unnot',
            'data-filter-unnot': opts.path,
            disabled: opts.disabled,
            'aria-label': opts.translate('foundation.form.filter_not'),
            onClick: () => opts.onChange(toggleNot(expression)),
          },
          opts.translate('foundation.form.filter_not'),
        ),
      ),
      renderFilterNode({
        expression: expression.child,
        onChange: (next) => opts.onChange({ kind: 'not', child: next }),
        fields: opts.fields,
        translate: opts.translate,
        path: `${opts.path}:not`,
        disabled: opts.disabled,
        onRemove: opts.onRemove,
      }),
    );
  }
  if (isGroup(expression)) {
    return renderGroup(opts, expression);
  }
  if (isCondition(expression)) {
    return renderCondition(opts, expression);
  }
  return null;
}

function renderGroup(opts: RenderNodeOptions, group: { kind: 'and' | 'or'; children: readonly FilterExpression[] }): ReactNode {
  const { translate, path, isRoot, disabled } = opts;
  return createElement(
    'div',
    {
      className: 'ottili-filter-group',
      'data-filter-path': path,
      'data-group-kind': group.kind,
      'data-group-root': isRoot === true ? 'true' : undefined,
    },
    createElement(
      'div',
      { className: 'ottili-filter-group__head' },
      createElement(
        'select',
        {
          className: 'ottili-select ottili-filter-group__kind',
          value: group.kind,
          disabled,
          'aria-label': translate('foundation.form.filter_builder'),
          onChange: () => opts.onChange(toggleGroupKind(group)),
        },
        createElement('option', { value: 'and' }, translate('foundation.form.filter_all')),
        createElement('option', { value: 'or' }, translate('foundation.form.filter_any')),
      ),
      isRoot !== true && opts.onRemove !== undefined
        ? createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-filter-node__remove',
              'data-filter-remove': path,
              disabled,
              'aria-label': translate('foundation.form.filter_remove'),
              onClick: opts.onRemove,
            },
            translate('foundation.form.filter_remove'),
          )
        : null,
    ),
    createElement(
      'ul',
      { className: 'ottili-filter-group__children' },
      ...group.children.map((child, index) =>
        createElement(
          'li',
          { key: `${path}:${index}`, className: 'ottili-filter-group__child' },
          renderFilterNode({
            expression: child,
            onChange: (next) => opts.onChange(replaceChild(group, index, next)),
            fields: opts.fields,
            translate,
            path: `${path}:${index}`,
            disabled,
            onRemove: () => opts.onChange(removeChild(group, index)),
          }),
        ),
      ),
    ),
    createElement(
      'div',
      { className: 'ottili-filter-group__foot' },
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-button ottili-button--secondary ottili-filter-group__add',
          'data-filter-add-condition': path,
          disabled,
          onClick: () => {
            const first = opts.fields[0];
            if (first === undefined) return;
            opts.onChange(
              appendChild(group, createCondition({ field: first.id, operator: defaultOperatorFor(first.type) })),
            );
          },
        },
        translate('foundation.form.filter_add_condition'),
      ),
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-button ottili-button--secondary ottili-filter-group__add',
          'data-filter-add-group': path,
          disabled,
          onClick: () => opts.onChange(appendChild(group, createGroup('and'))),
        },
        translate('foundation.form.filter_add_group'),
      ),
    ),
  );
}

function renderCondition(
  opts: RenderNodeOptions,
  condition: { kind: 'condition' } & FilterCondition,
): ReactNode {
  const { translate, path, disabled, onRemove } = opts;
  const field = opts.fields.find((candidate) => candidate.id === condition.field);
  const operators = operatorsFor(field?.type ?? 'text');
  const valueKey = `${condition.field}:${condition.operator}`;
  return createElement(
    'div',
    { className: 'ottili-filter-condition', 'data-filter-path': path, 'data-filter-condition': 'true' },
    createElement(
      'select',
      {
        className: 'ottili-select ottili-filter-condition__field',
        value: condition.field,
        disabled,
        'aria-label': translate('foundation.form.filter_field'),
        onChange: (event: ReactChangeEvent<HTMLSelectElement>) =>
          opts.onChange(setConditionField(condition, event.currentTarget.value)),
      },
      ...opts.fields.map((candidate) =>
        createElement('option', { key: candidate.id, value: candidate.id }, candidate.label),
      ),
    ),
    createElement(
      'select',
      {
        className: 'ottili-select ottili-filter-condition__operator',
        value: condition.operator,
        disabled,
        'aria-label': translate('foundation.form.filter_operator'),
        onChange: (event: ReactChangeEvent<HTMLSelectElement>) =>
          opts.onChange(setConditionOperator(condition, event.currentTarget.value as FilterOperator)),
      },
      ...operators.map((operator) =>
        createElement('option', { key: operator, value: operator }, translate(`foundation.form.op_${operator}`)),
      ),
    ),
    renderConditionValue({
      condition,
      field,
      onChange: (next) => opts.onChange(next),
      translate,
      keyBase: valueKey,
      disabled,
    }),
    createElement(
      'button',
      {
        type: 'button',
        className: 'ottili-filter-node__remove',
        'data-filter-remove': path,
        disabled,
        'aria-label': translate('foundation.form.filter_remove'),
        onClick: onRemove,
      },
      translate('foundation.form.filter_remove'),
    ),
    createElement(
      'button',
      {
        type: 'button',
        className: 'ottili-filter-node__not',
        'data-filter-not': path,
        disabled,
        'aria-label': translate('foundation.form.filter_not'),
        onClick: () => opts.onChange(toggleNot(condition)),
      },
      translate('foundation.form.filter_not'),
    ),
  );
}

function renderConditionValue(opts: {
  readonly condition: { kind: 'condition' } & FilterCondition;
  readonly field: FilterField | undefined;
  readonly onChange: (next: FilterExpression) => void;
  readonly translate: TranslateFn;
  readonly keyBase: string;
  readonly disabled?: boolean | undefined;
}): ReactNode {
  const { condition, field, onChange, translate, keyBase, disabled } = opts;
  if (isUnaryOperator(condition.operator)) return null;
  const type = field?.type ?? 'text';

  if (condition.operator === 'between') {
    const range = Array.isArray(condition.value) ? condition.value : [undefined, undefined];
    return createElement(
      'span',
      { className: 'ottili-filter-condition__between' },
      valueInput(type, `${keyBase}:lo`, range[0], (raw) =>
        onChange(setConditionValue(condition, [coerceValue(type, raw), range[1]])),
        translate,
      ),
      valueInput(type, `${keyBase}:hi`, range[1], (raw) =>
        onChange(setConditionValue(condition, [range[0], coerceValue(type, raw)])),
        translate,
      ),
    );
  }
  if (condition.operator === 'in' || condition.operator === 'not_in') {
    const current = Array.isArray(condition.value) ? condition.value.join(', ') : '';
    return createElement('input', {
      key: `${keyBase}:in`,
      className: 'ottili-input ottili-filter-condition__value',
      type: 'text',
      defaultValue: current,
      disabled,
      'aria-label': translate('foundation.form.filter_value'),
      onBlur: (event) => onChange(setConditionValue(condition, splitList(event.currentTarget.value))),
    });
  }
  if (type === 'select') {
    return createElement(
      'select',
      {
        key: `${keyBase}:select`,
        className: 'ottili-select ottili-filter-condition__value',
        value: typeof condition.value === 'string' ? condition.value : '',
        disabled,
        'aria-label': translate('foundation.form.filter_value'),
        onChange: (event: ReactChangeEvent<HTMLSelectElement>) =>
          onChange(setConditionValue(condition, event.currentTarget.value)),
      },
      ...(field?.options ?? []).map((option) =>
        createElement('option', { key: option.value, value: option.value }, option.label),
      ),
    );
  }
  const currentText = typeof condition.value === 'string' || typeof condition.value === 'number' ? String(condition.value) : '';
  return createElement('input', {
    key: keyBase,
    className: 'ottili-input ottili-filter-condition__value',
    type: type === 'number' ? 'number' : type === 'date' ? 'date' : 'text',
    defaultValue: currentText,
    disabled,
    'aria-label': translate('foundation.form.filter_value'),
    onBlur: (event) => onChange(setConditionValue(condition, coerceValue(type, event.currentTarget.value))),
  });
}

function valueInput(
  type: FilterField['type'],
  key: string,
  current: unknown,
  onCommit: (raw: string) => void,
  translate: TranslateFn,
): ReactNode {
  return createElement('input', {
    key,
    className: 'ottili-input ottili-filter-condition__value',
    type: type === 'number' ? 'number' : type === 'date' ? 'date' : 'text',
    defaultValue: current === null || current === undefined ? '' : String(current),
    'aria-label': translate('foundation.form.filter_value'),
    onBlur: (event) => onCommit(event.currentTarget.value),
  });
}

function coerceValue(type: FilterField['type'], raw: string): unknown {
  if (type === 'number') return raw === '' ? '' : Number(raw);
  return raw;
}

/** Comma-separated list → array, dropping empty entries. */
function splitList(raw: string): readonly string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

// --- Form (ported from v1 forms/Form.tsx + composition/dirty state, SoT §47.3) -------------
//
// Ported from `ottili-platform/packages/foundation/ui/src/forms/Form.tsx` and extended. v1 Form
// was a bare semantic wrapper (an actions slot and preventDefault). This port keeps that contract
// and adds the composition primitive the inputs from TASK-0012 and this task plug into: a
// `values`/`initialValues` pair whose `dirty` flag is computed by structural (JSON) equality —
// the same rule `foundation-core/saved-view.ts` `diffView` and
// `foundation-dashboard/persistence.ts` `hasChanges` use — plus per-field validation-error
// surfacing and a submit that is blocked (onSubmit is not called) while the form is invalid.
export interface FormProps {
  readonly id?: string;
  /** A heading for the form; surfaced as the form's accessible name when `id` is set. */
  readonly labelKey?: string;
  readonly values: Readonly<Record<string, unknown>>;
  readonly initialValues: Readonly<Record<string, unknown>>;
  /** Validates `values` → a `{ field: errorMessageKey }` map. Absent means no form-level rule. */
  readonly errorsRead?: (values: Readonly<Record<string, unknown>>) => Readonly<Record<string, string>>;
  /** Called on a valid submit with the current values and dirty flag; not called while invalid. */
  readonly onSubmit?: (values: Readonly<Record<string, unknown>>, context: { readonly dirty: boolean }) => void;
  readonly submitLabelKey?: string;
  /** Extra controls placed in the right-aligned action slot (cancel, reset, ...). */
  readonly actions?: ReactNode;
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

const EMPTY_ERRORS: Readonly<Record<string, string>> = Object.freeze({});

/** Structural equality — matches `diffView` / `hasChanges`, so equal values never falsely dirty. */
function sameFormValues(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function Form(props: FormProps): ReactElement {
  const { translate } = useUi();
  const {
    id,
    labelKey,
    values,
    initialValues,
    errorsRead,
    onSubmit,
    submitLabelKey,
    actions,
    onDirtyChange,
    disabled,
    className,
    children,
  } = props;
  const dirty = !sameFormValues(values, initialValues);
  const errors = errorsRead?.(values) ?? EMPTY_ERRORS;
  const invalid = Object.keys(errors).length > 0;
  const [triedSubmit, setTriedSubmit] = useState(false);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const handleSubmit = (event: ReactFormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (invalid) {
      setTriedSubmit(true);
      return;
    }
    if (dirty) {
      setTriedSubmit(false);
      onSubmit?.(values, { dirty });
    }
  };

  const headingId = id === undefined ? undefined : `${id}-heading`;
  return createElement(
    'form',
    {
      role: 'form',
      noValidate: true,
      onSubmit: handleSubmit,
      className: cx('ottili-form', className ?? ''),
      'aria-labelledby': headingId,
    },
    id !== undefined && labelKey !== undefined
      ? createElement('h2', { id: headingId, className: 'ottili-form__heading' }, translate(labelKey))
      : null,
    children,
    triedSubmit && invalid
      ? createElement(
          'div',
          { role: 'alert', className: 'ottili-form__error-summary' },
          createElement('p', null, translate('foundation.form.form_invalid')),
          createElement(
            'ul',
            { className: 'ottili-form__error-list' },
            ...Object.keys(errors).map((field) =>
              createElement('li', { key: field }, translate(errors[field] ?? 'foundation.form.invalid')),
            ),
          ),
        )
      : null,
    createElement(
      'p',
      {
        role: 'status',
        className: cx('ottili-form__status', dirty ? 'is-dirty' : 'is-clean'),
        'data-form-dirty': dirty ? 'true' : 'false',
      },
      dirty ? translate('foundation.form.form_unsaved') : translate('foundation.form.form_clean'),
    ),
    createElement(
      'div',
      { className: 'ottili-form__actions' },
      createElement(
        'button',
        {
          type: 'submit',
          className: 'ottili-button ottili-button--primary ottili-form__submit',
          disabled: disabled === true || !dirty,
        },
        translate(submitLabelKey ?? 'foundation.form.form_submit'),
      ),
      actions,
    ),
  );
}

/**
 * CodeEditorAdapter — SoT §47.3.
 *
 * Foundation-owned contract for an embeddable code editor. It does not pull in a heavy
 * third-party editor (CodeMirror/Monaco): the component ships a safe, labelled fallback
 * `<textarea>`, and a product that has a real editor injects it through the `render` prop. The
 * textarea is labelled by `id` and the error, when present, is a `role="alert"` threaded via
 * `aria-describedby` (the ch. 55 association).
 *
 * Ported from v1 `forms/CodeEditorAdapter.tsx`; adapted to this repo's `createElement` +
 * caller-supplied `id` + `labelKey`/`errorKey` i18n conventions (v1 used `useId()` and literal
 * English label/error strings). The `render` contract is unchanged: a product owns the editor
 * dependency, so no extra npm dependency is added.
 */
/**
 * FormErrorSummary — SoT §40.48, §14.18.
 *
 * A form-level error summary that lists every errored field in one place. It is a separate
 * component from the per-field error (which lives inside  and is  on
 * its own) because a form can have errors the caller knows about before the first submit
 * attempt — a server response, a revalidation, a preflight — and mounting the summary only
 * when  is true hides those from keyboard and screen-reader users alike.
 *
 * The summary is  so it announces itself when it appears, and it is reachable
 * by a skip link (the shell owns skip links; this component only guarantees the landmark
 * exists and is labelled). Every listed item points back at its field through
 * -style  fragments so a user who follows the link lands on the
 * control, not the top of the form.
 */
export interface FormErrorSummaryProps {
  readonly id: string;
  /** A message key for the heading. */
  readonly headingKey: string;
  readonly errorKeys: readonly string[];
  /** When a key is also a field id, the summary links to it. */
  readonly fieldIds?: Readonly<Record<string, string>>;
}

export function FormErrorSummary(props: FormErrorSummaryProps): ReactElement {
  const { translate } = useUi();
  const headingId = `${props.id}-heading`;
  return createElement(
    'div',
    { id: props.id, role: 'alert', className: 'ottili-form__error-summary' },
    createElement(
      'h2', { id: headingId, className: 'ottili-form__error-summary__heading' },
      translate(props.headingKey),
    ),
    props.errorKeys.length === 0
      ? null
      : createElement(
          'ul',
          { className: 'ottili-form__error-list' },
          ...props.errorKeys.map((key) => {
            const fieldId = props.fieldIds?.[key];
            return createElement(
              'li',
              { key },
              fieldId === undefined
                ? translate(key)
                : createElement(
                    'a',
                    { href: `#${fieldId}`, className: 'ottili-form__error-link' },
                    translate(key),
                  ),
            );
          }),
        ),
  );
}

export interface CodeEditorValue {
  readonly value: string;
  readonly language: string;
}

export interface CodeEditorAdapterProps {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  /** Programming language the editor should highlight. */
  readonly language?: string;
  /** Optional custom renderer that owns the editor dependency. */
  readonly render?: (props: {
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly language: string;
    readonly id: string;
  }) => ReactNode;
  readonly placeholder?: string;
  readonly errorKey?: string;
  readonly labelHidden?: boolean;
  readonly disabled?: boolean;
}

export function CodeEditorAdapter(props: CodeEditorAdapterProps): ReactElement {
  const { translate } = useUi();
  const fallback = renderEditorFallback({
    id: props.id,
    labelKey: props.labelKey,
    value: props.value,
    onValueChange: props.onValueChange,
    errorKey: props.errorKey,
    labelHidden: props.labelHidden,
    disabled: props.disabled,
    placeholder: props.placeholder,
    spellCheck: false,
    autoComplete: 'off',
    wrapperClassName: 'ottili-editor-adapter',
    dataLanguage: props.language ?? 'plaintext',
    role: 'application',
  });

  if (props.render) {
    const rendered = props.render({
      value: props.value,
      onChange: props.onValueChange,
      language: props.language ?? 'plaintext',
      id: props.id,
    });
    return createElement(
      'div',
      {
        className: 'ottili-editor-adapter ottili-editor-adapter--custom',
        'data-language': props.language ?? 'plaintext',
        role: 'application',
        'aria-label': translate(props.labelKey),
      },
      rendered,
    );
  }
  return fallback;
}

/**
 * RichTextEditorAdapter — SoT §47.3.
 *
 * Foundation-owned contract for a rich text editor. Like `CodeEditorAdapter` it does not depend
 * on a rich-text library (Tiptap/Lexical): the fallback is a labelled `<textarea>`, and a product
 * with a real editor injects it through the `render` prop. The `format` contract (`html` |
 * `markdown`) is carried on the wrapper and passed to the renderer unchanged.
 *
 * Ported from v1 `forms/RichTextEditorAdapter.tsx`; same convention adaptations as
 * `CodeEditorAdapter` (caller-supplied `id`, `labelKey`/`errorKey` i18n, `createElement`).
 */
export interface RichTextEditorValue {
  /** Serialized HTML or markdown; contract is agreed with the backend. */
  readonly value: string;
  readonly format: 'html' | 'markdown';
}

export interface RichTextEditorAdapterProps {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  /** Output format the caller and backend expect. */
  readonly format?: RichTextEditorValue['format'];
  /** Optional custom renderer that owns the rich-text dependency. */
  readonly render?: (props: {
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly format: RichTextEditorValue['format'];
    readonly id: string;
  }) => ReactNode;
  readonly placeholder?: string;
  readonly errorKey?: string;
  readonly labelHidden?: boolean;
  readonly disabled?: boolean;
}

export function RichTextEditorAdapter(props: RichTextEditorAdapterProps): ReactElement {
  const { translate } = useUi();
  const format: RichTextEditorValue['format'] = props.format ?? 'html';
  const fallback = renderEditorFallback({
    id: props.id,
    labelKey: props.labelKey,
    value: props.value,
    onValueChange: props.onValueChange,
    errorKey: props.errorKey,
    labelHidden: props.labelHidden,
    disabled: props.disabled,
    placeholder: props.placeholder,
    wrapperClassName: 'ottili-richtext-adapter',
    dataLanguage: undefined,
    role: undefined,
  });

  if (props.render) {
    const rendered = props.render({
      value: props.value,
      onChange: props.onValueChange,
      format,
      id: props.id,
    });
    return createElement(
      'div',
      {
        className: 'ottili-richtext-adapter ottili-editor-adapter--custom',
        'data-format': format,
        role: 'application',
        'aria-label': translate(props.labelKey),
      },
      rendered,
    );
  }
  return fallback;
}

interface EditorFallbackOptions {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly errorKey?: string | undefined;
  readonly labelHidden?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly placeholder?: string | undefined;
  readonly wrapperClassName: string;
  readonly dataLanguage: string | undefined;
  readonly role: 'application' | undefined;
  readonly spellCheck?: boolean;
  readonly autoComplete?: string;
}

/**
 * The labelled fallback `<textarea>` shared by both editor adapters. A real editor is injected
 * through the `render` prop; everyone else (and every test) gets this safe, labelled textarea.
 */
function renderEditorFallback(options: EditorFallbackOptions): ReactElement {
  const { translate } = useUi();
  const errorId = `${options.id}-error`;
  const invalid = options.errorKey !== undefined;
  return createElement(
    'div',
    {
      className: cx(options.wrapperClassName, invalid && 'ottili-editor-adapter--invalid'),
      'data-language': options.dataLanguage,
      role: options.role,
    },
    createElement(
      'label',
      { className: options.labelHidden === true ? 'ottili-visually-hidden' : 'ottili-field__label', htmlFor: options.id },
      translate(options.labelKey),
    ),
    createElement('textarea', {
      id: options.id,
      className: 'ottili-textarea ottili-editor-adapter__textarea',
      value: options.value,
      onChange: (event: ReactChangeEvent<HTMLTextAreaElement>): void => options.onValueChange(event.target.value),
      placeholder: options.placeholder,
      disabled: options.disabled === true,
      'aria-invalid': invalid || undefined,
      'aria-describedby': options.errorKey === undefined ? undefined : errorId,
      spellCheck: options.spellCheck,
      autoComplete: options.autoComplete,
    }),
    options.errorKey === undefined
      ? null
      : createElement('p', { id: errorId, className: 'ottili-field__error', role: 'alert' }, translate(options.errorKey)),
  );
}

/**
 * FileInput — SoT §47.3.
 *
 * A styled file input that shows selected file names. Callers handle upload; this only captures
 * the `FileList` and reports it. The native `<input type="file">` is the real, keyboard-operable
 * control (a keyboard user Tab reaches it and Space/Enter opens the picker), so the keyboard-only
 * upload path is the input itself — no hidden surrogate to discover.
 *
 * Ported from v1 `forms/FileInput.tsx`; adapted to this repo's `createElement` + caller-supplied
 * `id` + `labelKey`/`errorKey` i18n conventions (v1 used `useId()` and literal English strings).
 */
export interface FileInputProps {
  readonly id: string;
  readonly labelKey: string;
  /** Called with the chosen `FileList`, or `null` when the input was cleared. */
  readonly onFilesChange: (files: FileList | null) => void;
  /** String shown before a file is selected. */
  readonly hint?: string;
  readonly errorKey?: string;
  readonly labelHidden?: boolean;
  readonly invalid?: boolean;
  readonly multiple?: boolean;
  readonly accept?: string;
  readonly disabled?: boolean;
}

export function FileInput(props: FileInputProps): ReactElement {
  const { translate } = useUi();
  const errorId = `${props.id}-error`;
  const [names, setNames] = useState<string[]>([]);

  const onChange = (event: ReactChangeEvent<HTMLInputElement>): void => {
    const files = event.target.files;
    setNames(files ? Array.from(files).map((file) => file.name) : []);
    props.onFilesChange(files);
  };

  return createElement(
    'div',
    { className: cx('ottili-field ottili-file-input', (props.invalid === true || props.errorKey !== undefined) && 'ottili-field--invalid') },
    createElement(
      'label',
      { className: props.labelHidden === true ? 'ottili-visually-hidden' : 'ottili-field__label', htmlFor: props.id },
      translate(props.labelKey),
    ),
    createElement(
      'div',
      { className: 'ottili-file-input__control' },
      createElement('input', {
        id: props.id,
        type: 'file',
        className: 'ottili-input ottili-file-input__input',
        multiple: props.multiple === true,
        accept: props.accept,
        disabled: props.disabled === true,
        'aria-invalid': (props.invalid === true || props.errorKey !== undefined) || undefined,
        'aria-describedby': props.errorKey === undefined ? undefined : errorId,
        onChange,
      }),
      createElement(
        'span',
        {
          className: 'ottili-file-input__name',
          'aria-hidden': names.length > 0 ? undefined : 'true',
        },
        names.length > 0 ? names.join(', ') : props.hint ?? translate('foundation.upload.no_file_chosen'),
      ),
    ),
    props.errorKey === undefined
      ? null
      : createElement('p', { id: errorId, className: 'ottili-field__error', role: 'alert' }, translate(props.errorKey)),
  );
}
