// The Ottili kit — Files: the menu of an item, opened at a point (the right mouse button, the menu
// key) or under a button. On a phone it is a sheet at the bottom. Arrows, Home, End and Escape work
// and the focus goes back where it came from.
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';

import { MenuItem } from '../components.js';

export interface MenuEntry {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly danger?: boolean | undefined;
  readonly onSelect: () => void;
}

export function ActionMenu({
  x,
  y,
  label,
  items,
  onClose,
}: {
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly items: readonly MenuEntry[];
  readonly onClose: () => void;
}): ReactElement {
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const node = panel.current;
    if (node === null) return;
    const left = Math.max(8, Math.min(x, window.innerWidth - node.offsetWidth - 8));
    const top = y + node.offsetHeight > window.innerHeight - 8 ? y - node.offsetHeight : y;
    setPosition({ left, top: Math.max(8, top) });
  }, [x, y]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onDown = (event: PointerEvent): void => {
      if (!panel.current?.contains(event.target as Node)) close.current();
    };
    const onScroll = (): void => close.current();
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', onScroll);
      // Give the focus back unless the chosen action has already moved it (a dialog).
      if (document.activeElement === null || document.activeElement === document.body)
        previous?.focus({ preventScroll: true });
      else if (panel.current?.contains(document.activeElement)) previous?.focus();
    };
  }, []);

  return createPortal(
    <>
      <div className="ok-files-menu__scrim" aria-hidden="true" />
      <div
        ref={panel}
        className="ok-files-menu"
        role="menu"
        aria-label={label}
        style={{ left: position.left, top: position.top }}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          const nodes = [
            ...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
          ];
          const at = nodes.indexOf(document.activeElement as HTMLElement);
          const next =
            event.key === 'ArrowDown'
              ? (at + 1) % nodes.length
              : event.key === 'ArrowUp'
                ? (at - 1 + nodes.length) % nodes.length
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? nodes.length - 1
                    : -1;
          if (next >= 0) {
            event.preventDefault();
            nodes[next]?.focus();
          }
          if (event.key === 'Escape' || event.key === 'Tab') {
            event.preventDefault();
            event.stopPropagation();
            close.current();
          }
        }}
      >
        <p className="ok-files-menu__title" aria-hidden="true">
          {label}
        </p>
        {items.map((item) => (
          <MenuItem
            key={item.id}
            icon={item.icon}
            danger={item.danger === true}
            onSelect={() => {
              close.current();
              item.onSelect();
            }}
          >
            {item.label}
          </MenuItem>
        ))}
      </div>
    </>,
    document.body,
  );
}
