// The Ottili kit — the small line beside a number. On its own, so both the charts and the KPI use it
// without importing each other.
import { type ReactElement } from 'react';

/** A small line beside a number: the shape, not the values. */
export function Sparkline({
  values,
  color = '--ottili-kit-series-1',
}: {
  readonly values: readonly number[];
  readonly color?: string;
}): ReactElement {
  const list = values.map(Number);
  if (list.length < 2 || list.every((v) => v === 0))
    return <svg className="ok-kpi__spark" aria-hidden="true" />;
  const max = Math.max(...list) || 1;
  const w = 72;
  const h = 22;
  const step = w / (list.length - 1);
  const d = list
    .map(
      (v, i) =>
        `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`,
    )
    .join('');
  return (
    <svg className="ok-kpi__spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={`${d}L${w},${h}L0,${h}Z`} fill={`var(${color})`} opacity="0.12" />
      <path
        d={d}
        fill="none"
        stroke={`var(${color})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
