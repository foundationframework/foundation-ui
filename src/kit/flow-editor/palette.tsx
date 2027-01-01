// The node list: searchable, grouped by category. A node type is added by pressing it, or dragged
// onto the canvas with a mouse or pen (a finger scrolls the list and taps).
import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, SearchInput } from '../components.js';
import { nodeIcon } from './glyphs.js';
import { categoryLabel, feLabel, localized } from './labels.js';
import { groupNodeTypes } from './popups.js';
import type { FlowPosition, NodeManifest } from './types.js';

export interface FlowPaletteProps {
  readonly nodeTypes: readonly NodeManifest[];
  readonly onAdd: (type: NodeManifest) => void;
  /** A type is being dragged over this screen point; `null` when the drag ends. */
  readonly onDrag?: ((type: NodeManifest | null, client?: FlowPosition) => void) | undefined;
  readonly onDrop?: ((type: NodeManifest, client: FlowPosition) => void) | undefined;
}

export function FlowPalette({ nodeTypes, onAdd, onDrag, onDrop }: FlowPaletteProps): ReactElement {
  const [query, setQuery] = useState('');
  const [ghost, setGhost] = useState<{ type: NodeManifest; at: FlowPosition } | null>(null);
  const press = useRef<{
    type: NodeManifest;
    id: number;
    start: FlowPosition;
    dragging: boolean;
  } | null>(null);
  const dragged = useRef(false);
  const groups = useMemo(() => groupNodeTypes(nodeTypes, query), [nodeTypes, query]);

  const end = (): void => {
    press.current = null;
    setGhost(null);
    onDrag?.(null);
  };
  const down = (event: PointerEvent<HTMLButtonElement>, type: NodeManifest): void => {
    dragged.current = false;
    if (event.pointerType === 'touch' || event.button !== 0 || onDrop === undefined) return;
    press.current = {
      type,
      id: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      dragging: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent): void => {
    const current = press.current;
    if (current === null || current.id !== event.pointerId) return;
    const at = { x: event.clientX, y: event.clientY };
    if (!current.dragging && Math.hypot(at.x - current.start.x, at.y - current.start.y) < 5) return;
    current.dragging = true;
    setGhost({ type: current.type, at });
    onDrag?.(current.type, at);
  };
  const up = (event: PointerEvent): void => {
    const current = press.current;
    if (current === null || current.id !== event.pointerId) return;
    if (current.dragging) {
      dragged.current = true;
      onDrop?.(current.type, { x: event.clientX, y: event.clientY });
    }
    end();
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && press.current !== null) {
      dragged.current = true;
      end();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('.ok-fe-type')];
    const index = items.indexOf(event.target as HTMLElement);
    const next = items[event.key === 'ArrowDown' ? index + 1 : index - 1];
    if (next === undefined) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div className="ok-fe-palette" onKeyDown={keyDown}>
      <SearchInput
        size="sm"
        value={query}
        onChange={setQuery}
        placeholder={feLabel('searchNodes')}
      />
      <p className="ok-fe-palette__hint">{feLabel('paletteHint')}</p>
      <div
        className="ok-fe-palette__list"
        role="group"
        aria-label={feLabel('palette')}
        tabIndex={-1}
      >
        {groups.length === 0 ? <p className="ok-fe-palette__hint">{feLabel('noNodes')}</p> : null}
        {groups.map((group) => (
          <div key={group.category} role="group" aria-label={categoryLabel(group.category)}>
            <h3 className="ok-fe-group">{categoryLabel(group.category)}</h3>
            {group.types.map((type) => (
              <button
                key={type.node_type}
                type="button"
                className="ok-fe-type"
                data-fe-type={type.node_type}
                title={localized(type.description) || undefined}
                onPointerDown={(event) => down(event, type)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={end}
                onClick={() => {
                  if (dragged.current) dragged.current = false;
                  else onAdd(type);
                }}
              >
                <span className="ok-fe-type__icon" data-category={type.category}>
                  <Icon name={nodeIcon(type.node_type, type)} size={14} />
                </span>
                <span className="ok-fe-type__title">{localized(type.title)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {ghost === null
        ? null
        : createPortal(
            <div
              className="ok-fe-drag"
              style={{ left: ghost.at.x, top: ghost.at.y }}
              aria-hidden="true"
            >
              <span className="ok-fe-type__icon" data-category={ghost.type.category}>
                <Icon name={nodeIcon(ghost.type.node_type, ghost.type)} size={14} />
              </span>
              {localized(ghost.type.title)}
            </div>,
            document.body,
          )}
    </div>
  );
}
