// The Ottili kit — the month calendar. Days are `YYYY-MM-DD` strings, so nothing shifts with a time
// zone. On a phone the month shows dots, and the chosen day's entries are listed below it.
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from 'react';

import { Button, IconButton, cx } from './components.js';
import { kitLocale, label } from './core.js';
import { addDays, addMonths, monthGrid, sameDayIn, today } from './logic.js';

export interface CalendarEvent {
  readonly id: string;
  readonly date: string;
  readonly title: string;
  /** Shown before the title, as written ("09:30"). */
  readonly time?: string | undefined;
  readonly tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info' | undefined;
}

const formats = (): {
  month: Intl.DateTimeFormat;
  weekday: Intl.DateTimeFormat;
  long: Intl.DateTimeFormat;
} => {
  const tag = kitLocale() === 'de' ? 'de-DE' : 'en-GB';
  return {
    month: new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    weekday: new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' }),
    long: new Intl.DateTimeFormat(tag, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  };
};
const utc = (day: string): Date => new Date(`${day}T00:00:00Z`);

export function Calendar({
  month,
  onMonthChange,
  events,
  onSelectEvent,
  onSelectDay,
  weekStart = 1,
  label: text,
  maxPerDay = 3,
}: {
  /** `YYYY-MM`. */
  readonly month: string;
  readonly onMonthChange: (month: string) => void;
  readonly events: readonly CalendarEvent[];
  readonly onSelectEvent?: ((event: CalendarEvent) => void) | undefined;
  readonly onSelectDay?: ((day: string) => void) | undefined;
  readonly weekStart?: 0 | 1 | undefined;
  readonly label: string;
  readonly maxPerDay?: number | undefined;
}): ReactElement {
  const now = today();
  const format = formats();
  const weeks = monthGrid(month, weekStart);
  const [chosen, setChosen] = useState<string | null>(null);
  const day =
    chosen !== null && chosen.startsWith(month)
      ? chosen
      : now.startsWith(month)
        ? now
        : `${month}-01`;
  const grid = useRef<HTMLDivElement>(null);
  // The day to focus once it is on screen (it may be in a month not shown yet).
  const wanted = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (wanted.current === null) return;
    const button = grid.current?.querySelector<HTMLElement>(`[data-day="${wanted.current}"]`);
    if (button === null || button === undefined) return;
    wanted.current = null;
    button.focus();
  });
  const byDay = new Map<string, CalendarEvent[]>();
  for (const event of [...events].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))) {
    byDay.set(event.date, [...(byDay.get(event.date) ?? []), event]);
  }

  const go = (next: string, focus: boolean): void => {
    if (focus) wanted.current = next;
    setChosen(next);
    if (next.slice(0, 7) !== month) onMonthChange(next.slice(0, 7));
  };

  const keys = (event: ReactKeyboardEvent): void => {
    const column = weeks.flat().indexOf(day) % 7;
    const target =
      event.key === 'ArrowLeft'
        ? addDays(day, -1)
        : event.key === 'ArrowRight'
          ? addDays(day, 1)
          : event.key === 'ArrowUp'
            ? addDays(day, -7)
            : event.key === 'ArrowDown'
              ? addDays(day, 7)
              : event.key === 'Home'
                ? addDays(day, -column)
                : event.key === 'End'
                  ? addDays(day, 6 - column)
                  : event.key === 'PageUp'
                    ? sameDayIn(day, addMonths(month, -1))
                    : event.key === 'PageDown'
                      ? sameDayIn(day, addMonths(month, 1))
                      : null;
    if (target === null) return;
    event.preventDefault();
    go(target, true);
  };

  const title = format.month.format(utc(`${month}-01`));
  const ofDay = byDay.get(day) ?? [];
  return (
    <section className="ok-cal" aria-label={text}>
      <header className="ok-cal__head">
        <h2 className="ok-cal__title" aria-live="polite">
          {title}
        </h2>
        <Button size="sm" onClick={() => go(now, false)}>
          {label('today')}
        </Button>
        <IconButton
          icon="chevron-left"
          size="sm"
          label={label('previousMonth')}
          onClick={() => onMonthChange(addMonths(month, -1))}
        />
        <IconButton
          icon="chevron-right"
          size="sm"
          label={label('nextMonth')}
          onClick={() => onMonthChange(addMonths(month, 1))}
        />
      </header>
      <div className="ok-cal__grid" role="grid" aria-label={title} ref={grid} key={month}>
        <div className="ok-cal__row" role="row">
          {(weeks[0] ?? []).map((d) => (
            <div key={d} className="ok-cal__weekday" role="columnheader">
              {format.weekday.format(utc(d))}
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} className="ok-cal__row" role="row">
            {week.map((d) => {
              const list = byDay.get(d) ?? [];
              const outside = !d.startsWith(month);
              return (
                <div
                  key={d}
                  role="gridcell"
                  aria-selected={d === day}
                  className={cx(
                    'ok-cal__day',
                    outside && 'ok-cal__day--outside',
                    d === now && 'ok-cal__day--today',
                    d === day && 'ok-cal__day--chosen',
                  )}
                >
                  <button
                    type="button"
                    className="ok-cal__number"
                    data-day={d}
                    tabIndex={d === day ? 0 : -1}
                    aria-label={`${format.long.format(utc(d))}${list.length > 0 ? `, ${label('entries', { count: list.length })}` : ''}`}
                    aria-current={d === now ? 'date' : undefined}
                    onClick={() => {
                      go(d, false);
                      onSelectDay?.(d);
                    }}
                    onKeyDown={keys}
                  >
                    {Number(d.slice(8))}
                  </button>
                  {list.length > 0 ? (
                    <span className="ok-cal__dots" aria-hidden="true">
                      {list.slice(0, 3).map((e) => (
                        <span
                          key={e.id}
                          className={cx(
                            'ok-cal__dot',
                            e.tone !== undefined && `ok-cal__dot--${e.tone}`,
                          )}
                        />
                      ))}
                    </span>
                  ) : null}
                  <div className="ok-cal__events">
                    {list.slice(0, maxPerDay).map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        className={cx(
                          'ok-cal__event',
                          e.tone !== undefined && `ok-cal__event--${e.tone}`,
                        )}
                        title={e.title}
                        onClick={() => onSelectEvent?.(e)}
                      >
                        {e.time !== undefined ? (
                          <span className="ok-cal__time">{e.time}</span>
                        ) : null}
                        <span className="ok-truncate">{e.title}</span>
                      </button>
                    ))}
                    {list.length > maxPerDay ? (
                      <button type="button" className="ok-cal__more" onClick={() => go(d, false)}>
                        {label('moreEntries', { count: list.length - maxPerDay })}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="ok-cal__agenda">
        <h3 className="ok-cal__agenda-title">{format.long.format(utc(day))}</h3>
        {ofDay.length === 0 ? (
          <p className="ok-muted">{label('noEntries')}</p>
        ) : (
          <ul>
            {ofDay.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className={cx(
                    'ok-cal__event',
                    e.tone !== undefined && `ok-cal__event--${e.tone}`,
                  )}
                  onClick={() => onSelectEvent?.(e)}
                >
                  {e.time !== undefined ? <span className="ok-cal__time">{e.time}</span> : null}
                  <span>{e.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
