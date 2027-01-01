'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./charts"
//
// Charts that are readable without seeing them.
//
// Every chart renders three things: the picture, a text description and the data table. The
// picture is `role="img"` with `aria-labelledby` pointing at the title and the description, and
// the table sits in a collapsed disclosure rather than being hidden with `aria-hidden` — a
// sighted keyboard user gets the numbers too, and a table that is only in the accessibility tree
// is a table nobody maintains.
//
// The description and the table are generated from the chart model, so they cannot describe a
// chart other than the one drawn.

import { createElement, useState, type ReactElement, type ReactNode } from 'react';
import { formatNumber, type Localization } from '@ottili/foundation-core/i18n';
import {
  buildChart,
  chartTable,
  describeChart,
  linePath,
  type ChartSpec,
} from '@ottili/foundation-design/chart';
import { classNames as cx } from './primitives.js';
import { useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/charts' as const;

const DASH: Readonly<Record<string, string | undefined>> = Object.freeze({
  solid: undefined,
  dashed: '6 4',
  dotted: '1 4',
  'dash-dot': '8 3 2 3',
  'long-dash': '12 5',
});

export interface ChartProps {
  readonly spec: ChartSpec;
  readonly showTable?: boolean;
}

function descriptionText(
  spec: ChartSpec,
  translate: (key: string, values?: Readonly<Record<string, string | number>>) => string,
  description: ReturnType<typeof describeChart>,
): string {
  const head = translate('foundation.chart.summary')
    .replace('{series}', String(description.seriesCount))
    .replace('{categories}', String(description.categoryCount))
    .replace('{first}', description.firstCategory ?? '—')
    .replace('{last}', description.lastCategory ?? '—');
  const parts = description.summaries.map((summary) =>
    translate('foundation.chart.series_summary')
      .replace('{label}', translate(summary.labelKey))
      .replace(
        '{first}',
        summary.first === null ? translate('foundation.chart.no_data') : String(summary.first),
      )
      .replace(
        '{last}',
        summary.last === null ? translate('foundation.chart.no_data') : String(summary.last),
      )
      .replace('{direction}', translate(`foundation.chart.direction_${summary.direction}`)),
  );
  void spec;
  return [head, ...parts].join(' ');
}

/**
 * The plot frame (v1): margins for the axes, horizontal gridlines at the scale's ticks with
 * locale-formatted values, and category labels under the plot — truncated with the full text as
 * a tooltip, never rotated (DESIGN_BRIEF §4). The series are drawn in the model's full-size
 * coordinate space and mapped into the inner box with one transform, with non-scaling strokes,
 * so the model, the description and the data table stay exactly what they were.
 */
const MARGIN = Object.freeze({ top: 12, right: 16, bottom: 30, left: 56 });
const FALLBACK_LOCALIZATION: Localization = { locale: 'en', timezone: 'UTC', currency: 'USD' };

interface PlotFrame {
  readonly transform: string;
  readonly toX: (x: number) => number;
  readonly toY: (y: number) => number;
  readonly axes: readonly ReactNode[];
}

function truncateLabel(label: string, maxChars: number): string {
  return label.length <= maxChars ? label : `${label.slice(0, Math.max(1, maxChars - 1))}\u2026`;
}

function plotFrame(
  model: ReturnType<typeof buildChart>,
  localization: Localization,
  options: { readonly bars?: boolean } = {},
): PlotFrame {
  const { width, height } = model.spec;
  const innerW = Math.max(1, width - MARGIN.left - MARGIN.right);
  const innerH = Math.max(1, height - MARGIN.top - MARGIN.bottom);
  const sx = innerW / width;
  const sy = innerH / height;
  const toX = (x: number): number => MARGIN.left + x * sx;
  const toY = (y: number): number => MARGIN.top + y * sy;
  const span = model.scale.max - model.scale.min || 1;
  const ticks = model.scale.ticks;
  const compact = Math.max(...ticks.map((t) => Math.abs(t))) >= 10000;
  const gridlines = ticks.map((tick, index) => {
    const y = toY(height - ((tick - model.scale.min) / span) * height);
    return createElement(
      'g',
      { key: `tick-${index}`, className: 'ottili-chart__tick' },
      createElement('line', {
        className: 'ottili-chart__gridline',
        x1: MARGIN.left,
        x2: width - MARGIN.right,
        y1: y,
        y2: y,
      }),
      createElement(
        'text',
        { className: 'ottili-chart__axis-label', x: MARGIN.left - 8, y, textAnchor: 'end', dominantBaseline: 'middle' },
        formatNumber(tick, localization, compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
      ),
    );
  });
  const count = model.categories.length;
  const slot = innerW / Math.max(1, options.bars ? count : Math.max(1, count - 1));
  const maxChars = Math.max(3, Math.floor(slot / 7));
  const step = slot < 28 ? Math.ceil(28 / slot) : 1;
  const labels = model.categories.map((category, index) => {
    if (index % step !== 0) return null;
    const x = options.bars
      ? MARGIN.left + (index + 0.5) * (innerW / Math.max(1, count))
      : toX(count === 1 ? width / 2 : (index / (count - 1)) * width);
    const text = truncateLabel(category, maxChars);
    return createElement(
      'text',
      {
        key: `cat-${index}`,
        className: 'ottili-chart__axis-label',
        x,
        y: height - MARGIN.bottom + 18,
        textAnchor: 'middle',
      },
      text === category ? null : createElement('title', null, category),
      text,
    );
  });
  return {
    transform: `translate(${MARGIN.left} ${MARGIN.top}) scale(${sx} ${sy})`,
    toX,
    toY,
    axes: [
      createElement('g', { key: 'grid', className: 'ottili-chart__grid', 'aria-hidden': 'true' }, ...gridlines),
      createElement('g', { key: 'x', className: 'ottili-chart__x-axis', 'aria-hidden': 'true' }, ...labels),
    ],
  };
}

function areaPath(points: readonly { readonly x: number; readonly y: number | null }[], bottom: number): string | null {
  const drawn = points.filter((p): p is { x: number; y: number } => p.y !== null);
  if (drawn.length < 2) return null;
  const first = drawn[0]!;
  const last = drawn[drawn.length - 1]!;
  return `M${first.x} ${bottom} ${drawn.map((p) => `L${p.x} ${p.y}`).join(' ')} L${last.x} ${bottom} Z`;
}

/**
 * A line or area chart.
 *
 * Series are distinguished by colour *and* dash pattern, taken from the token set rather than
 * chosen here. The chart never invents a colour: a chart that reached past the palette is a
 * chart whose fifth series is illegible for someone with deuteranopia and fine for whoever added
 * it.
 */
export function LineChart(props: ChartProps): ReactElement {
  const { translate, theme, localization } = useUi();
  const [hover, setHover] = useState<number | null>(null);
  const model = buildChart(props.spec);
  const description = describeChart(model);
  const text = descriptionText(props.spec, translate, description);
  const frame = plotFrame(model, localization ?? FALLBACK_LOCALIZATION);
  const { width, height } = props.spec;
  const hovered = hover === null ? null : model.categories[hover];

  return createElement(
    'figure',
    { className: 'ottili-chart', id: model.rootId },
    createElement(
      'figcaption',
      { className: 'ottili-chart__title', id: model.titleId },
      translate(props.spec.titleKey),
    ),
    createElement('p', { className: 'ottili-visually-hidden', id: model.descriptionId }, text),
    createElement(
      'svg',
      {
        className: 'ottili-chart__plot',
        role: 'img',
        'aria-labelledby': `${model.titleId} ${model.descriptionId}`,
        viewBox: `0 0 ${width} ${height}`,
        width,
        height,
        preserveAspectRatio: 'none',
        onMouseLeave: () => setHover(null),
      },
      ...frame.axes,
      createElement(
        'g',
        { className: 'ottili-chart__series-group', transform: frame.transform },
        ...model.series.flatMap((series) => {
          const token = theme.series[series.seriesIndex % theme.series.length];
          const area = props.spec.type === 'area' || model.series.length === 1 ? areaPath(series.points, height) : null;
          return [
            area === null
              ? null
              : createElement('path', {
                  key: `${series.key}-area`,
                  className: `ottili-chart__area ottili-chart__series--${series.seriesIndex % 8}`,
                  d: area,
                  fill: token?.color ?? 'currentColor',
                  'aria-hidden': 'true',
                }),
            createElement('path', {
              key: series.key,
              id: series.pathId,
              className: `ottili-chart__line ottili-chart__series--${series.seriesIndex % 8}`,
              d: linePath(series),
              fill: 'none',
              stroke: token?.color ?? 'currentColor',
              strokeWidth: 2.25,
              vectorEffect: 'non-scaling-stroke',
              strokeLinejoin: 'round',
              strokeLinecap: 'round',
              strokeDasharray:
                series.kind === 'projected' ? '4 4' : DASH[token?.dashPattern ?? 'solid'],
              'data-series': series.key,
            }),
          ];
        }),
      ),
      // points, a hover guide and the value bubble, drawn in screen space
      ...model.series.flatMap((series) =>
        series.points
          .map((point, index) =>
            point.y === null
              ? null
              : createElement('circle', {
                  key: `${series.key}-pt-${index}`,
                  className: `ottili-chart__point ottili-chart__series--${series.seriesIndex % 8}${hover === index ? ' is-active' : ''}`,
                  cx: frame.toX(point.x),
                  cy: frame.toY(point.y),
                  r: hover === index ? 5 : 3.5,
                  'aria-hidden': 'true',
                }),
          ),
      ),
      ...model.categories.map((category, index) => {
        const x = frame.toX(model.categories.length === 1 ? width / 2 : (index / (model.categories.length - 1)) * width);
        const band = (width - MARGIN.left - MARGIN.right) / Math.max(1, model.categories.length - 1);
        return createElement('rect', {
          key: `hit-${index}`,
          className: 'ottili-chart__hit',
          x: x - band / 2,
          y: MARGIN.top,
          width: band,
          height: height - MARGIN.top - MARGIN.bottom,
          fill: 'transparent',
          onMouseEnter: () => setHover(index),
          'aria-hidden': 'true',
        }, createElement('title', null, category));
      }),
      hovered === null || hovered === undefined || hover === null
        ? null
        : chartBubble(model, hover, frame, width, localization ?? FALLBACK_LOCALIZATION, translate),
    ),
    props.showTable === false ? null : createElement(ChartTable, { spec: props.spec }),
  );
}

/** The value bubble for one category: a guide line and the values of every series. */
function chartBubble(
  model: ReturnType<typeof buildChart>,
  index: number,
  frame: PlotFrame,
  width: number,
  localization: Localization,
  translate: (key: string) => string,
): ReactElement {
  const count = model.categories.length;
  const x = frame.toX(count === 1 ? width / 2 : (index / (count - 1)) * width);
  const lines = model.series
    .map((series) => {
      const value = series.points[index]?.raw.y;
      return value === null || value === undefined
        ? null
        : `${translate(series.labelKey)}: ${formatNumber(value, localization)}`;
    })
    .filter((line): line is string => line !== null);
  const boxWidth = Math.max(96, Math.max(...lines.map((l) => l.length), model.categories[index]!.length) * 7 + 20);
  const boxX = Math.min(Math.max(MARGIN.left, x - boxWidth / 2), width - MARGIN.right - boxWidth);
  return createElement(
    'g',
    { className: 'ottili-chart__bubble', 'aria-hidden': 'true', pointerEvents: 'none' },
    createElement('line', { className: 'ottili-chart__guide', x1: x, x2: x, y1: MARGIN.top, y2: frame.toY(model.spec.height) }),
    createElement('rect', { className: 'ottili-chart__bubble-box', x: boxX, y: MARGIN.top, width: boxWidth, height: 22 + lines.length * 18, rx: 8 }),
    createElement('text', { className: 'ottili-chart__bubble-title', x: boxX + 10, y: MARGIN.top + 16 }, model.categories[index]),
    ...lines.map((line, i) =>
      createElement('text', { key: i, className: 'ottili-chart__bubble-value', x: boxX + 10, y: MARGIN.top + 34 + i * 18 }, line),
    ),
  );
}

/** The bar variant. Shares the model, so the description and table are identical in kind. */
export function BarChart(props: ChartProps): ReactElement {
  const { translate, theme, localization } = useUi();
  const model = buildChart(props.spec);
  const text = descriptionText(props.spec, translate, describeChart(model));
  const frame = plotFrame(model, localization ?? FALLBACK_LOCALIZATION, { bars: true });
  const { width, height } = props.spec;
  const innerW = width - MARGIN.left - MARGIN.right;
  const slot = innerW / Math.max(1, model.categories.length);
  const groupWidth = slot * 0.62;
  const barWidth = Math.max(2, groupWidth / Math.max(1, model.series.length) - 2);
  const span = model.scale.max - model.scale.min || 1;
  const baseline = frame.toY(height - ((Math.max(model.scale.min, 0) - model.scale.min) / span) * height);

  return createElement(
    'figure',
    { className: 'ottili-chart', id: model.rootId },
    createElement(
      'figcaption',
      { className: 'ottili-chart__title', id: model.titleId },
      translate(props.spec.titleKey),
    ),
    createElement('p', { className: 'ottili-visually-hidden', id: model.descriptionId }, text),
    createElement(
      'svg',
      {
        className: 'ottili-chart__plot',
        role: 'img',
        'aria-labelledby': `${model.titleId} ${model.descriptionId}`,
        viewBox: `0 0 ${width} ${height}`,
        width,
        height,
      },
      ...frame.axes,
      ...model.series.flatMap((series) =>
        series.points.map((point, index) => {
          if (point.y === null) return null;
          const top = frame.toY(point.y);
          const x = MARGIN.left + index * slot + (slot - groupWidth) / 2 + series.seriesIndex * (barWidth + 2);
          return createElement(
            'rect',
            {
              key: `${series.key}-${index}`,
              id: `${series.pathId}-${index}`,
              className: `ottili-chart__bar ottili-chart__series--${series.seriesIndex % 8}`,
              x,
              y: Math.min(top, baseline),
              width: barWidth,
              height: Math.max(0, Math.abs(baseline - top)),
              rx: Math.min(6, barWidth / 3),
              fill: theme.series[series.seriesIndex % theme.series.length]?.color ?? 'currentColor',
            },
            createElement('title', null, `${point.raw.x}: ${formatNumber(point.raw.y ?? 0, localization ?? FALLBACK_LOCALIZATION)}`),
          );
        }),
      ),
    ),
    props.showTable === false ? null : createElement(ChartTable, { spec: props.spec }),
  );
}

/**
 * A sparkline.
 *
 * `aria-hidden`, deliberately: a sparkline always sits beside the number it summarises, and
 * announcing "chart, twelve points, rising" after the KPI value that already says "+12.5 %" is
 * repetition. The KPI card carries the meaning; the sparkline carries the shape.
 */
export function Sparkline(props: ChartProps): ReactElement {
  const { theme } = useUi();
  const model = buildChart(props.spec);
  const first = model.series[0];
  return createElement(
    'svg',
    {
      className: 'ottili-sparkline',
      'aria-hidden': 'true',
      focusable: 'false',
      viewBox: `0 0 ${props.spec.width} ${props.spec.height}`,
      width: props.spec.width,
      height: props.spec.height,
    },
    first === undefined
      ? null
      : createElement('path', {
          id: first.pathId,
          className: 'ottili-sparkline__line',
          d: linePath(first),
          fill: 'none',
          stroke: theme.series[0]?.color ?? 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
  );
}

export function ChartTable(props: { readonly spec: ChartSpec }): ReactElement {
  const { translate } = useUi();
  const model = buildChart(props.spec);
  const rows = chartTable(model);
  return createElement(
    'details',
    { className: 'ottili-chart__table' },
    createElement('summary', null, translate('foundation.chart.table')),
    createElement(
      'table',
      // The disclosure table has no visible caption; it gets an accessible name from the
      // catalogue so it is announced in context and passes the unnamed-table audit rule
      // (ch. 55). The label is the same string as the disclosure's summary, which is exactly
      // what the table holds.
      { id: model.tableId, 'aria-label': translate('foundation.chart.table') },
      createElement(
        'thead',
        null,
        createElement(
          'tr',
          null,
          createElement('th', { scope: 'col' }, translate('foundation.chart.legend')),
          ...model.series.map((series) =>
            createElement(
              'th',
              { key: series.key, scope: 'col' },
              translate(series.labelKey),
              series.kind === 'projected'
                ? createElement(
                    'span',
                    { className: 'ottili-chart__projected' },
                    ` (${translate('foundation.chart.projected')})`,
                  )
                : null,
            ),
          ),
        ),
      ),
      createElement(
        'tbody',
        null,
        ...rows.map((row) =>
          createElement(
            'tr',
            { key: row.category },
            createElement('th', { scope: 'row' }, row.category),
            ...row.values.map((value, index) =>
              createElement(
                'td',
                { key: index },
                value === null ? translate('foundation.chart.no_data') : String(value),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * The series legend, with a visibility toggle.
 *
 * Each entry shows the colour swatch and the dash pattern, because the legend is where the
 * second encoding channel earns its keep: someone who cannot separate two hues reads the dashes
 * here and then finds them in the plot.
 */
export function ChartLegend(props: {
  readonly series: readonly {
    readonly key: string;
    readonly labelKey: string;
    readonly index: number;
    readonly hidden?: boolean;
  }[];
}): ReactElement {
  const { translate, theme } = useUi();
  return createElement(
    'ul',
    { className: 'ottili-legend', 'aria-label': translate('foundation.chart.legend') },
    ...props.series.map((series) => {
      const token = theme.series[series.index % theme.series.length];
      return createElement(
        'li',
        { key: series.key },
        createElement(
          'button',
          {
            type: 'button',
            className: cx('ottili-legend__item', series.hidden === true && 'is-hidden'),
            'aria-pressed': series.hidden === true ? 'false' : 'true',
            'data-ottili-action': 'toggle-series',
            'data-series': series.key,
          },
          createElement('span', {
            // The colour comes from the series token class, not an inline style: inline style
            // attributes are refused by a strict CSP in server-rendered HTML.
            className: `ottili-legend__swatch ottili-chart__series--${series.index % 8}`,
            'aria-hidden': 'true',
            'data-dash': token?.dashPattern,
          }),
          translate(series.labelKey),
        ),
      );
    }),
  );
}

export type UptimeDay = 'operational' | 'degraded' | 'outage' | 'no_data';

/**
 * The uptime strip from the status page.
 *
 * `no_data` is a distinct value with its own colour and its own legend entry, never a gap that
 * looks operational. A status page that renders "we were not measuring" the same as "we were up"
 * is the exact claim workstream T forbids.
 */
export function UptimeStrip(props: {
  readonly labelKey: string;
  readonly days: readonly UptimeDay[];
}): ReactElement {
  const { translate } = useUi();
  const counts = props.days.reduce<Record<string, number>>((acc, day) => {
    acc[day] = (acc[day] ?? 0) + 1;
    return acc;
  }, {});
  const summary = Object.entries(counts)
    .map(([state, n]) => `${n} ${state}`)
    .join(', ');
  return createElement(
    'div',
    { className: 'ottili-uptime' },
    createElement(
      'div',
      {
        className: 'ottili-uptime__strip',
        role: 'img',
        'aria-label': `${translate(props.labelKey)}: ${summary}`,
      },
      ...props.days.map((day, index) =>
        createElement('span', {
          key: index,
          className: `ottili-uptime__day is-${day}`,
          'data-day-state': day,
        }),
      ),
    ),
  );
}
