// The overview: every node as a small block and the visible part as a frame. Pointer only; the
// keyboard has "fit to view" and moves the view with the node it works on.
import { memo, useRef, type PointerEvent, type ReactElement } from 'react';
import { boundsOf, type Rect, type View } from './geometry.js';
import { feLabel } from './labels.js';
import type { FlowPosition } from './types.js';

export interface MinimapNode extends Rect {
  readonly id: string;
  readonly category: string;
  readonly selected: boolean;
}

const WIDTH = 168;
const HEIGHT = 108;

const Block = memo(function Block({
  x,
  y,
  width,
  height,
  category,
  selected,
}: Omit<MinimapNode, 'id'>): ReactElement {
  return (
    <rect
      className="ok-fe-mini__node"
      data-category={category}
      data-selected={selected || undefined}
      x={x}
      y={y}
      width={width}
      height={height}
      rx={12}
    />
  );
});

export function Minimap({
  nodes,
  view,
  size,
  onCentre,
}: {
  readonly nodes: readonly MinimapNode[];
  readonly view: View;
  readonly size: { readonly width: number; readonly height: number };
  /** Put this world point in the middle of the canvas. */
  readonly onCentre: (point: FlowPosition) => void;
}): ReactElement | null {
  const dragging = useRef(false);
  const visible: Rect = {
    x: -view.x / view.zoom,
    y: -view.y / view.zoom,
    width: size.width / view.zoom,
    height: size.height / view.zoom,
  };
  const all = boundsOf([...nodes, visible]);
  if (all === null || nodes.length === 0) return null;
  const pad = 40;
  const box = {
    x: all.x - pad,
    y: all.y - pad,
    width: all.width + 2 * pad,
    height: all.height + 2 * pad,
  };
  const centre = (event: PointerEvent<SVGSVGElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(rect.width / box.width, rect.height / box.height);
    const left = rect.left + (rect.width - box.width * scale) / 2;
    const top = rect.top + (rect.height - box.height * scale) / 2;
    onCentre({
      x: box.x + (event.clientX - left) / scale,
      y: box.y + (event.clientY - top) / scale,
    });
  };
  return (
    <svg
      className="ok-fe-mini"
      data-fe-own=""
      role="img"
      aria-label={feLabel('minimap')}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        centre(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current) centre(event);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
    >
      {nodes.map((node) => (
        <Block
          key={node.id}
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
          category={node.category}
          selected={node.selected}
        />
      ))}
      <rect
        className="ok-fe-mini__view"
        x={visible.x}
        y={visible.y}
        width={visible.width}
        height={visible.height}
        rx={16}
      />
    </svg>
  );
}
