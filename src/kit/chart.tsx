// The Ottili kit — charts over time: bars (stacked or single), lines, areas.
//
// The rules: one y axis; thin marks with rounded data ends anchored on the
// baseline; a 2px surface gap between stacked segments; a crosshair and a
// tooltip with the exact values on hover and on keyboard focus (arrow keys);
// a legend whenever there are two series or more; a table view for every
// chart. Colours are roles of the theme (`--ottili-kit-series-n`), never hex.
import { useEffect, useId, useMemo, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactElement } from 'react';

import { Empty, Skeleton, cx } from './components.js';
import { label } from './core.js';

/** Round numbers for an axis: 0, 2k, 4k, 6k — never 0, 1.37k, 2.74k. */
function niceTicks(max: number, min = 0, count = 4): number[] {
  if (!Number.isFinite(max - min) || max - min <= 0) return [0, 1];
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let i = Math.floor(min / step); i <= Math.ceil(max / step); i += 1) ticks.push(Number((i * step).toPrecision(12)));
  return ticks;
}

/** The measured width of the chart's box (a callback ref: the box exists only once data arrived). */
function useWidth(): [(node: HTMLElement | null) => void, number] {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (node === null) return undefined;
    setWidth(Math.max(240, Math.floor(node.getBoundingClientRect().width)));
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(Math.max(240, Math.floor(entry.contentRect.width)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, width];
}

/** A bar with rounded top corners (the data end), square at the baseline. */
const barPath = (x: number, y: number, w: number, h: number, r: number): string => {
  if (h <= 0) return '';
  const radius = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + radius}Q${x},${y} ${x + radius},${y}H${x + w - radius}Q${x + w},${y} ${x + w},${y + radius}V${y + h}Z`;
};

/** The same bar below the baseline: rounded at the bottom, square at the baseline. */
const barPathDown = (x: number, y: number, w: number, h: number, r: number): string => {
  const radius = Math.min(r, w / 2, h);
  return `M${x},${y}V${y + h - radius}Q${x},${y + h} ${x + radius},${y + h}H${x + w - radius}Q${x + w},${y + h} ${x + w},${y + h - radius}V${y}Z`;
};

export interface ChartRow {
  readonly label: string;
  readonly tooltipLabel?: string | undefined;
  readonly [key: string]: string | number | undefined;
}

export interface ChartSeries {
  readonly key: string;
  readonly label: string;
  /** A CSS custom property name, e.g. `--ottili-kit-series-1`. */
  readonly color: string;
}

export function TimeChart({
  data,
  series,
  type = 'bar',
  format = String,
  axisFormat,
  height = 240,
  loading,
  emptyText,
  caption,
  stacked = true,
  totalLabel,
  periodLabel,
}: {
  readonly data: readonly ChartRow[] | null;
  readonly series: readonly ChartSeries[];
  readonly type?: 'bar' | 'area' | 'line';
  readonly format?: (value: number) => string;
  readonly axisFormat?: ((value: number) => string) | undefined;
  readonly height?: number;
  readonly loading?: boolean | undefined;
  readonly emptyText: string;
  readonly caption: string;
  readonly stacked?: boolean;
  readonly totalLabel?: string | undefined;
  readonly periodLabel?: string | undefined;
}): ReactElement {
  const [box, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  const pad = { top: 12, right: 8, bottom: 26, left: 52 };
  const innerW = Math.max(10, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const rows = data ?? [];
  const value = (row: ChartRow | undefined, key: string): number => Number(row?.[key] ?? 0);

  const totals = useMemo(() => rows.map((row) => series.reduce((sum, s) => sum + value(row, s.key), 0)), [rows, series]);
  // What is above zero and what is below it stack apart: a month may have more credit notes than invoices.
  const [min, max] = useMemo(() => {
    const values = rows.map((row) => series.map((s) => value(row, s.key)));
    const ends = type === 'bar' && stacked ? values.flatMap((list) => [list.reduce((sum, v) => sum + Math.max(0, v), 0), list.reduce((sum, v) => sum + Math.min(0, v), 0)]) : values.flat();
    return [Math.min(0, ...ends), Math.max(0, ...ends)];
  }, [rows, series, type, stacked]);
  const ticks = niceTicks(max, min);
  const low = ticks[0] ?? 0;
  const top = ticks[ticks.length - 1] ?? 1;
  const y = (v: number): number => pad.top + innerH - ((v - low) / (top - low || 1)) * innerH;
  const n = rows.length;
  const band = n > 0 ? innerW / n : innerW;
  const xCenter = (i: number): number => pad.left + band * i + band / 2;

  if (loading === true) {
    return (
      <div className="ok-chart" style={{ height }} aria-busy="true">
        <Skeleton height={height - 10} radius={8} />
      </div>
    );
  }
  if (n === 0 || (max === 0 && min === 0)) {
    return (
      <div className="ok-chart ok-chart--empty" style={{ height }}>
        <Empty icon="bar-chart" title={emptyText} compact />
      </div>
    );
  }

  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 64))));
  const barWidth = Math.max(2, Math.min(36, band * 0.62));
  const onMove = (event: ReactMouseEvent<SVGSVGElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - rect.left - pad.left) / band);
    setActive(index >= 0 && index < n ? index : null);
  };
  const onKey = (event: ReactKeyboardEvent<SVGSVGElement>): void => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setActive((i) => (i === null ? 0 : Math.min(n - 1, i + 1)));
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setActive((i) => (i === null ? n - 1 : Math.max(0, i - 1)));
    }
    if (event.key === 'Escape') setActive(null);
  };
  const linePath = (key: string): string => rows.map((row, i) => `${i === 0 ? 'M' : 'L'}${xCenter(i).toFixed(1)},${y(value(row, key)).toFixed(1)}`).join('');
  const areaPath = (key: string): string => `${linePath(key)}L${xCenter(n - 1).toFixed(1)},${y(0)}L${xCenter(0).toFixed(1)},${y(0)}Z`;
  const activeRow = active === null ? undefined : rows[active];
  const flip = active !== null && xCenter(active) + 200 > width;
  const tipLeft = active === null ? 0 : flip ? Math.max(8, xCenter(active) - 200) : Math.min(Math.max(xCenter(active) + 14, 8), width - 190);

  return (
    <figure className="ok-chart" ref={box} aria-labelledby={titleId}>
      <figcaption id={titleId} className="ok-visually-hidden">
        {caption}
      </figcaption>
      <svg height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={caption} tabIndex={0} onMouseMove={onMove} onMouseLeave={() => setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
        <g className="ok-chart__grid">
          {ticks.map((tick) => (
            <line key={tick} x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} />
          ))}
        </g>
        <g className="ok-chart__axis">
          {ticks.map((tick) => (
            <text key={tick} x={pad.left - 8} y={y(tick) + 4} textAnchor="end">
              {(axisFormat ?? format)(tick)}
            </text>
          ))}
          {rows.map((row, i) =>
            i % every === 0 ? (
              <text key={i} x={xCenter(i)} y={height - 6} textAnchor={xCenter(i) + 30 > width ? 'end' : xCenter(i) - 30 < 0 ? 'start' : 'middle'}>
                {row.label}
              </text>
            ) : null,
          )}
        </g>
        {active !== null && type === 'bar' ? <rect x={pad.left + band * active} y={pad.top} width={band} height={innerH} fill="var(--ottili-kit-bg-muted)" rx="4" /> : null}
        {type === 'bar' ? (
          <g>
            {rows.map((row, i) => {
              const base = { up: 0, down: 0 };
              return series.map((s, si) => {
                const v = value(row, s.key);
                if (v === 0) return null;
                const down = v < 0;
                const side = down ? 'down' : 'up';
                const from = stacked ? base[side] : 0;
                const yTop = y(down ? from : from + v);
                const yBottom = y(down ? from + v : from);
                if (stacked) base[side] += v;
                const isEnd = !stacked || series.slice(si + 1).every((next) => (down ? value(row, next.key) >= 0 : value(row, next.key) <= 0));
                const gap = from === 0 ? 0 : 2;
                const w = stacked ? barWidth : barWidth / series.length;
                const x = stacked ? xCenter(i) - barWidth / 2 : xCenter(i) - barWidth / 2 + w * si;
                const h = Math.max(1, yBottom - yTop - gap);
                const start = down ? yTop + gap : yTop;
                return (
                  <path
                    key={`${i}-${s.key}`}
                    className={cx('ok-chart__bar ok-chart__grow', down && 'ok-chart__grow--down')}
                    style={{ animationDelay: `${Math.min(i * 12, 300)}ms` }}
                    data-dim={active !== null && active !== i ? 'true' : 'false'}
                    d={!isEnd ? `M${x},${start}h${w}v${h}h${-w}Z` : down ? barPathDown(x, start, w, h, 4) : barPath(x, start, w, h, 4)}
                    fill={`var(${s.color})`}
                  />
                );
              });
            })}
          </g>
        ) : (
          <g>
            {series.map((s) => (
              <g key={s.key}>
                {type === 'area' ? <path d={areaPath(s.key)} fill={`var(${s.color})`} opacity="0.12" /> : null}
                <path d={linePath(s.key)} className="ok-chart__line ok-chart__draw" stroke={`var(${s.color})`} style={{ '--ottili-kit-len': `${Math.ceil(innerW * 2.4)}` } as CSSProperties} />
              </g>
            ))}
          </g>
        )}
        <line className="ok-chart__baseline" x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} />
        {active !== null && type !== 'bar' ? (
          <g>
            <line className="ok-chart__cross" x1={xCenter(active)} x2={xCenter(active)} y1={pad.top} y2={pad.top + innerH} />
            {series.map((s) => (
              <circle key={s.key} className="ok-chart__dot" cx={xCenter(active)} cy={y(value(activeRow, s.key))} r="4.5" fill={`var(${s.color})`} />
            ))}
          </g>
        ) : null}
        <rect x={pad.left} y={pad.top} width={innerW} height={innerH} fill="transparent" />
      </svg>
      {active !== null && activeRow !== undefined ? (
        <div className="ok-chart__tip" role="status" style={{ left: tipLeft, top: 8 }}>
          <div className="ok-chart__tip-title">{activeRow.tooltipLabel ?? activeRow.label}</div>
          {series.map((s) => (
            <div key={s.key} className="ok-chart__tip-row">
              <span className="ok-swatch" style={{ background: `var(${s.color})` }} />
              {s.label}
              <strong>{format(value(activeRow, s.key))}</strong>
            </div>
          ))}
          {series.length > 1 && stacked && type === 'bar' && totalLabel !== undefined ? (
            <div className="ok-chart__tip-row ok-chart__tip-total">
              {totalLabel}
              <strong>{format(totals[active] ?? 0)}</strong>
            </div>
          ) : null}
        </div>
      ) : null}
      {series.length > 1 ? (
        <div className="ok-legend ok-mt-8">
          {series.map((s) => (
            <span key={s.key} className="ok-legend__item">
              <span className="ok-swatch" style={{ background: `var(${s.color})` }} />
              {s.label}
            </span>
          ))}
        </div>
      ) : null}
      <details className="ok-chart-table">
        <summary>{label('table')}</summary>
        <div className="ok-table-wrap">
          <table className="ok-table ok-table--compact">
            <thead>
              <tr>
                <th>{periodLabel ?? ''}</th>
                {series.map((s) => (
                  <th key={s.key} className="ok-num">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  <td>{row.tooltipLabel ?? row.label}</td>
                  {series.map((s) => (
                    <td key={s.key} className="ok-num">
                      {format(value(row, s.key))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export { Sparkline } from './spark.js';
export { BarList, type BarRow } from './bars.js';
