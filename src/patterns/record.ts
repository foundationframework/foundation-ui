'use client';
// @ottili/foundation-ui/patterns — the record page pieces.
//
// RecordHeaderCard, the right-rail cards (Details, Next steps, Notes), TaskList and
// ActivityTimeline. RecordPage composes them; a product can also use them one by one.

import { createElement, useState, type ReactElement, type ReactNode } from 'react';
import { classNames as cx } from '../classnames.js';
import { Icon } from '../icons.js';
import { useUi } from '../theme.js';
import { Avatar, StatusPill, type StatusName } from '../primitives.js';
import type { Localization } from '@ottili/foundation-core/i18n';
import { DateCell, EntityTile, displayInstant } from '../data.js';

export interface KeyFact {
  readonly id: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly detail?: ReactNode;
}

export interface RecordHeaderCardProps {
  readonly name: string;
  /** Industry, location — short facts under the name. */
  readonly meta?: readonly ReactNode[];
  readonly logo?: ReactNode;
  readonly favourite?: boolean;
  readonly onFavouriteChange?: (favourite: boolean) => void;
  /** Up to three key-fact boxes. */
  readonly facts?: readonly KeyFact[];
  /** The primary action (one). */
  readonly primaryAction?: ReactNode;
  /** Secondary actions (two or three small buttons and a menu). */
  readonly secondaryActions?: ReactNode;
  readonly status?: ReactNode;
}

/** The record's header card: identity on the left, key facts in the middle, actions on the right. */
export function RecordHeaderCard(props: RecordHeaderCardProps): ReactElement {
  const { translate } = useUi();
  const [favourite, setFavourite] = useState(props.favourite === true);
  return createElement(
    'section',
    { className: 'ottili-record-header' },
    createElement(
      'div',
      { className: 'ottili-record-header__identity' },
      createElement(EntityTile, { name: props.name, logo: props.logo, size: 'lg' }),
      createElement(
        'div',
        { className: 'ottili-record-header__text' },
        createElement(
          'div',
          { className: 'ottili-record-header__title-row' },
          createElement('h1', { className: 'ottili-record-header__name' }, props.name),
          props.onFavouriteChange === undefined && props.favourite === undefined
            ? null
            : createElement(
                'button',
                {
                  type: 'button',
                  className: cx('ottili-record-header__star', favourite && 'is-on'),
                  'aria-pressed': favourite ? 'true' : 'false',
                  'aria-label': translate(favourite ? 'foundation.pattern.unfavourite' : 'foundation.pattern.favourite'),
                  onClick: () => {
                    setFavourite(!favourite);
                    props.onFavouriteChange?.(!favourite);
                  },
                },
                createElement(Icon, { name: favourite ? 'star-filled' : 'star', size: 20 }),
              ),
          props.status ?? null,
        ),
        props.meta === undefined || props.meta.length === 0
          ? null
          : createElement(
              'p',
              { className: 'ottili-record-header__meta' },
              ...props.meta.map((part, index) =>
                createElement('span', { key: index, className: 'ottili-record-header__meta-part' }, part),
              ),
            ),
      ),
    ),
    props.facts === undefined || props.facts.length === 0
      ? null
      : createElement(
          'dl',
          { className: 'ottili-record-header__facts' },
          ...props.facts.slice(0, 3).map((fact) =>
            createElement(
              'div',
              { key: fact.id, className: 'ottili-record-header__fact' },
              createElement('dt', null, fact.label),
              createElement('dd', null, fact.value),
              fact.detail === undefined ? null : createElement('dd', { className: 'ottili-record-header__fact-detail' }, fact.detail),
            ),
          ),
        ),
    props.primaryAction === undefined && props.secondaryActions === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-record-header__actions' },
          props.primaryAction ?? null,
          props.secondaryActions === undefined ? null : createElement('div', { className: 'ottili-record-header__secondary' }, props.secondaryActions),
        ),
  );
}

export interface TaskItem {
  readonly id: string;
  readonly title: string;
  readonly secondary?: ReactNode;
  /** ISO date. */
  readonly due?: string;
  readonly status?: StatusName;
  readonly done?: boolean;
}

/** A task list: checkbox, title with context, due date, status pill, row menu. One line per task. */
export function TaskList(props: {
  readonly label: string;
  readonly tasks: readonly TaskItem[];
  readonly onToggle?: (id: string, done: boolean) => void;
  readonly rowMenu?: (task: TaskItem) => ReactNode;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'ul',
    { className: 'ottili-task-list', 'aria-label': props.label },
    ...props.tasks.map((task) =>
      createElement(
        'li',
        { key: task.id, className: cx('ottili-task-list__item', task.done === true && 'is-done') },
        createElement('input', {
          type: 'checkbox',
          className: 'ottili-task-list__check',
          defaultChecked: task.done === true,
          'aria-label': translate('foundation.pattern.task_done', { name: task.title }),
          onChange: (event: { target: { checked: boolean } }) => props.onToggle?.(task.id, event.target.checked),
        }),
        createElement(
          'span',
          { className: 'ottili-task-list__text' },
          createElement('span', { className: 'ottili-task-list__title' }, task.title),
          task.secondary === undefined ? null : createElement('span', { className: 'ottili-task-list__secondary' }, task.secondary),
        ),
        task.due === undefined ? null : createElement(DateCell, { value: task.due }),
        task.status === undefined ? null : createElement(StatusPill, { status: task.status }),
        props.rowMenu === undefined ? null : props.rowMenu(task),
      ),
    ),
  );
}

export interface TimelineEvent {
  readonly id: string;
  readonly actor: string;
  readonly text: ReactNode;
  /** ISO instant; formatted in the company locale. */
  readonly at: string;
}

/** The activity timeline: connected dots, avatars, actor, what happened, when. */
export function ActivityTimeline(props: {
  readonly label: string;
  readonly events: readonly TimelineEvent[];
  /** "Now" for "Today, 09:42" / "Yesterday, 16:33"; defaults to the clock. */
  readonly now?: number;
}): ReactElement {
  const { localization } = useUi();
  return createElement(
    'ol',
    { className: 'ottili-activity-timeline', 'aria-label': props.label },
    ...props.events.map((event) => {
      const when = relativeDayTime(event.at, localization, props.now ?? Date.now());
      return createElement(
        'li',
        { key: event.id, className: 'ottili-activity-timeline__item' },
        createElement('span', { className: 'ottili-activity-timeline__dot', 'aria-hidden': 'true' }),
        createElement(Avatar, { name: event.actor }),
        createElement(
          'div',
          { className: 'ottili-activity-timeline__body' },
          createElement('span', { className: 'ottili-activity-timeline__actor' }, event.actor),
          createElement('span', { className: 'ottili-activity-timeline__text' }, event.text),
        ),
        createElement('time', { className: 'ottili-activity-timeline__time', dateTime: when.dateTime }, when.text),
      );
    }),
  );
}

export interface NoteItem {
  readonly id: string;
  readonly author: string;
  /** ISO instant. */
  readonly at: string;
  readonly text: ReactNode;
  /** Pinned notes render on the amber note card. */
  readonly pinned?: boolean;
}

/** Notes, newest first; a pinned note is the amber card. */
export function NoteList(props: { readonly label: string; readonly notes: readonly NoteItem[] }): ReactElement {
  const { localization } = useUi();
  return createElement(
    'ul',
    { className: 'ottili-note-list', 'aria-label': props.label },
    ...props.notes.map((note) => {
      const when = displayInstant(note.at, localization, { dateStyle: 'medium' });
      return createElement(
        'li',
        { key: note.id, className: cx('ottili-note', note.pinned === true && 'ottili-note--pinned') },
        createElement(
          'p',
          { className: 'ottili-note__meta' },
          createElement('time', { dateTime: when.dateTime }, when.text),
          ' · ',
          note.author,
        ),
        createElement('p', { className: 'ottili-note__text' }, note.text),
      );
    }),
  );
}

/**
 * "Today, 09:42", "Yesterday, 16:33", else the medium date and time — in the company locale and
 * time zone. The day words come from Intl.RelativeTimeFormat, so they are never hard-coded.
 */
export function relativeDayTime(
  iso: string,
  localization: Localization | undefined,
  now: number,
): { readonly text: string; readonly dateTime: string | undefined } {
  const at = Date.parse(iso);
  if (Number.isNaN(at) || localization === undefined) return displayInstant(iso, localization);
  const dayKey = (t: number): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone: localization.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(at))) / 86_400_000);
  if (days !== 0 && days !== 1) return displayInstant(iso, localization);
  const word = new Intl.RelativeTimeFormat(localization.locale, { numeric: 'auto' }).format(-days, 'day');
  const time = new Intl.DateTimeFormat(localization.locale, { timeZone: localization.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(at));
  const capital = word.charAt(0).toLocaleUpperCase(localization.locale) + word.slice(1);
  return { text: `${capital}, ${time}`, dateTime: new Date(at).toISOString() };
}
