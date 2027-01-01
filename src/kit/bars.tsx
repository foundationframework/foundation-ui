// The Ottili kit — a ranking: what there is most of, longest bar first.
//
// Every value is written beside its bar, so there is nothing to hover and no
// second table to open. One hue: the length says how much, not the colour.
import { type ReactElement } from 'react';

import { Empty, Skeleton, cx } from './components.js';
import { Link } from './core.js';

type Maybe<T> = T | undefined;

export interface BarRow {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  /** The value as people read it; `format` is used when it is left out. */
  readonly text?: Maybe<string>;
  /** A second, quieter fact: how many invoices, which share. */
  readonly note?: Maybe<string>;
  /** Where the row leads. */
  readonly to?: Maybe<string>;
  /** What is no single thing: “12 more”, “without a customer”. It has no bar: a heap would dwarf what is ranked. */
  readonly rest?: Maybe<boolean>;
}

export function BarList({ rows, label, format = String, emptyText, loading, lines = 5 }: {
  readonly rows: readonly BarRow[] | null;
  readonly label: string;
  readonly format?: (value: number) => string;
  readonly emptyText: string;
  readonly loading?: Maybe<boolean>;
  /** How many lines to hold open while it loads. */
  readonly lines?: number;
}): ReactElement {
  if (loading === true || rows === null) {
    return (
      <div className="ok-bars" aria-busy="true" aria-label={label} role="group">
        {Array.from({ length: lines }, (_, index) => <Skeleton key={index} height={16} width={`${92 - index * 11}%`} />)}
      </div>
    );
  }
  if (rows.length === 0) return <Empty icon="bar-chart" title={emptyText} compact />;
  const measured = rows.filter((row) => row.rest !== true).map((row) => row.value);
  const top = Math.max(0, ...measured);
  const bottom = Math.min(0, ...measured);
  const span = top - bottom || 1;
  const zero = (-bottom / span) * 100;
  return (
    <ul className="ok-bars" aria-label={label}>
      {rows.map((row) => {
        const share = (Math.abs(row.value) / span) * 100;
        return (
          <li key={row.id} className={cx('ok-bars__row', row.rest === true && 'ok-bars__row--rest')}>
            <span className="ok-bars__label" title={row.label}>{row.to === undefined ? row.label : <Link to={row.to}>{row.label}</Link>}</span>
            <span className="ok-bars__track" aria-hidden="true">
              {row.value === 0 || row.rest === true ? null : <span className={cx('ok-bars__bar', row.value < 0 && 'ok-bars__bar--below')} style={{ insetInlineStart: `${row.value < 0 ? zero - share : zero}%`, width: `${share}%` }} />}
            </span>
            <span className="ok-bars__value">{row.text ?? format(row.value)}</span>
            {row.note === undefined ? null : <span className="ok-bars__note">{row.note}</span>}
          </li>
        );
      })}
    </ul>
  );
}
