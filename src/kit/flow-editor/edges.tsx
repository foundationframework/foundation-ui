// The connections: curves in one SVG under the nodes, each memoised on its own end points.
import { memo, type ReactElement } from 'react';
import { edgePath } from './geometry.js';

export type EdgeTone = 'default' | 'selected' | 'active' | 'done' | 'skipped' | 'error';

export const EDGE_TONES: readonly EdgeTone[] = [
  'default',
  'selected',
  'active',
  'done',
  'skipped',
  'error',
];

export interface EdgeLineProps {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly tone: EdgeTone;
  /** Prefix of the arrowhead markers of this canvas. */
  readonly marker: string;
  readonly hot: boolean;
}

export const EdgeLine = memo(function EdgeLine({
  id,
  x1,
  y1,
  x2,
  y2,
  tone,
  marker,
  hot,
}: EdgeLineProps): ReactElement {
  const d = edgePath({ x: x1, y: y1 }, { x: x2 - 7, y: y2 });
  return (
    <g className="ok-fe-edge" data-tone={tone} data-hot={hot || undefined}>
      <path className="ok-fe-edge__hit" d={d} data-fe-edge={id} />
      <path className="ok-fe-edge__line" d={d} markerEnd={`url(#${marker}-${tone})`} />
      {tone === 'active' ? <path className="ok-fe-edge__flow" d={d} /> : null}
    </g>
  );
});

/** One arrowhead per tone: a marker cannot take its colour from the line that uses it. */
export function EdgeMarkers({ prefix }: { readonly prefix: string }): ReactElement {
  return (
    <defs>
      {EDGE_TONES.map((tone) => (
        <marker
          key={tone}
          id={`${prefix}-${tone}`}
          viewBox="0 0 10 10"
          refX="1"
          refY="5"
          markerWidth="9"
          markerHeight="9"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path className="ok-fe-arrow" data-tone={tone} d="M 0 1 L 9 5 L 0 9 z" />
        </marker>
      ))}
    </defs>
  );
}
