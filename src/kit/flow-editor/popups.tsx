// The two things that open over the canvas: the search that adds a node where it was asked for,
// and a node's menu. Both close on Escape and on a press outside, and hand the focus back.
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import { Icon, cx } from '../components.js';
import { fuzzy } from '../search.js';
import { nodeIcon } from './glyphs.js';
import { categoryLabel, feLabel, localized } from './labels.js';
import type { FlowPosition, NodeManifest } from './types.js';

export const CATEGORY_ORDER = [
  'trigger',
  'action',
  'integration',
  'control',
  'human',
  'data',
  'ai',
];

/** Node types that match, grouped by category in a fixed order. */
export function groupNodeTypes(
  types: readonly NodeManifest[],
  query: string,
): readonly { readonly category: string; readonly types: readonly NodeManifest[] }[] {
  const q = query.trim().toLowerCase();
  const usable = types.filter((type) => type.lifecycle !== 'retired');
  const texts = (type: NodeManifest): string[] => [
    type.title.en,
    type.title.de,
    type.node_type,
    categoryLabel(type.category),
  ];
  // Words that contain what was typed; only when none does, the looser match ("snd ml").
  const exact =
    q === ''
      ? usable
      : usable.filter((type) => texts(type).some((text) => text.toLowerCase().includes(q)));
  const matches =
    exact.length > 0
      ? exact
      : usable.filter((type) => texts(type).some((text) => fuzzy(q, text) !== null));
  const order = [
    ...CATEGORY_ORDER,
    ...new Set(
      matches.map((type) => type.category).filter((category) => !CATEGORY_ORDER.includes(category)),
    ),
  ];
  return order
    .map((category) => ({ category, types: matches.filter((type) => type.category === category) }))
    .filter((group) => group.types.length > 0);
}

/** Keep a popup inside its container: beside the point, flipped or pushed where there is no room. */
function usePlaced(
  ref: RefObject<HTMLElement | null>,
  at: FlowPosition,
  size: { readonly width: number; readonly height: number },
): FlowPosition {
  const [place, setPlace] = useState(at);
  useLayoutEffect(() => {
    const box = ref.current;
    if (box === null) return;
    const width = box.offsetWidth;
    const height = box.offsetHeight;
    setPlace({
      x: Math.max(8, Math.min(at.x, size.width - width - 8)),
      y: Math.max(8, Math.min(at.y, size.height - height - 8)),
    });
  }, [ref, at.x, at.y, size.width, size.height]);
  return place;
}

function useOutside(ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const down = (event: Event): void => {
      if (ref.current !== null && !ref.current.contains(event.target as Node)) close.current();
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [ref]);
}

export function QuickAdd({
  types,
  at,
  size,
  onPick,
  onClose,
}: {
  readonly types: readonly NodeManifest[];
  readonly at: FlowPosition;
  readonly size: { readonly width: number; readonly height: number };
  readonly onPick: (type: NodeManifest) => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const groups = useMemo(() => groupNodeTypes(types, query), [types, query]);
  const flat = groups.flatMap((group) => group.types);
  const chosen = Math.min(active, Math.max(0, flat.length - 1));
  const place = usePlaced(ref, at, size);
  useOutside(ref, onClose);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    ref.current?.querySelector(`[data-index="${chosen}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [chosen]);
  const keyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(
        (chosen + (event.key === 'ArrowDown' ? 1 : -1) + flat.length) % Math.max(1, flat.length),
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const type = flat[chosen];
      if (type !== undefined) onPick(type);
    } else if (event.key === 'Tab') {
      onClose();
    }
  };
  return (
    <div
      ref={ref}
      className="ok-fe-pop ok-fe-quick"
      data-fe-own=""
      role="dialog"
      aria-label={feLabel('addNode')}
      style={{ left: place.x, top: place.y }}
    >
      <div className="ok-fe-quick__search">
        <Icon name="search" size={14} />
        <input
          ref={input}
          className="ok-fe-quick__input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={flat.length > 0 ? `${listId}-${chosen}` : undefined}
          aria-label={feLabel('searchNodes')}
          placeholder={feLabel('searchNodes')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={keyDown}
        />
      </div>
      <div className="ok-fe-quick__list" role="listbox" id={listId} aria-label={feLabel('palette')}>
        {flat.length === 0 ? <p className="ok-fe-quick__none">{feLabel('noNodes')}</p> : null}
        {groups.map((group) => (
          <div key={group.category} role="group" aria-label={categoryLabel(group.category)}>
            <div className="ok-fe-group" aria-hidden="true">
              {categoryLabel(group.category)}
            </div>
            {group.types.map((type) => {
              const index = flat.indexOf(type);
              return (
                <div
                  key={type.node_type}
                  id={`${listId}-${index}`}
                  data-index={index}
                  data-fe-type={type.node_type}
                  className="ok-fe-type"
                  role="option"
                  aria-selected={index === chosen}
                  onPointerMove={() => setActive(index)}
                  onClick={() => onPick(type)}
                >
                  <span className="ok-fe-type__icon" data-category={type.category}>
                    <Icon name={nodeIcon(type.node_type, type)} size={14} />
                  </span>
                  <span className="ok-fe-type__title">{localized(type.title)}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface FindEntry {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly icon: string;
  readonly category: string;
}

/** Nodes whose name, id or kind holds the words; fuzzy only when nothing holds them. */
export function findNodes(entries: readonly FindEntry[], query: string): readonly FindEntry[] {
  const q = query.trim().toLowerCase();
  if (q === '') return entries;
  const texts = (entry: FindEntry): string[] => [entry.title, entry.id, entry.kind];
  const exact = entries.filter((entry) =>
    texts(entry).some((text) => text.toLowerCase().includes(q)),
  );
  return exact.length > 0
    ? exact
    : entries.filter((entry) => texts(entry).some((text) => fuzzy(q, text) !== null));
}

/** Jump to a node of this flow by name. */
export function FindNode({
  entries,
  at,
  size,
  onPick,
  onClose,
}: {
  readonly entries: readonly FindEntry[];
  readonly at: FlowPosition;
  readonly size: { readonly width: number; readonly height: number };
  readonly onPick: (id: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const found = useMemo(() => findNodes(entries, query), [entries, query]);
  const chosen = Math.min(active, Math.max(0, found.length - 1));
  const place = usePlaced(ref, at, size);
  useOutside(ref, onClose);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    ref.current?.querySelector(`[data-index="${chosen}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [chosen]);
  const keyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(
        (chosen + (event.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(1, found.length),
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = found[chosen];
      if (entry !== undefined) onPick(entry.id);
    } else if (event.key === 'Tab') {
      onClose();
    }
  };
  return (
    <div
      ref={ref}
      className="ok-fe-pop ok-fe-quick"
      data-fe-own=""
      role="dialog"
      aria-label={feLabel('findNode')}
      style={{ left: place.x, top: place.y }}
    >
      <div className="ok-fe-quick__search">
        <Icon name="search" size={14} />
        <input
          ref={input}
          className="ok-fe-quick__input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={found.length > 0 ? `${listId}-${chosen}` : undefined}
          aria-label={feLabel('findNode')}
          placeholder={feLabel('findNode')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={keyDown}
        />
      </div>
      <div
        className="ok-fe-quick__list"
        role="listbox"
        id={listId}
        aria-label={feLabel('findNode')}
      >
        {found.length === 0 ? <p className="ok-fe-quick__none">{feLabel('noNodes')}</p> : null}
        {found.map((entry, index) => (
          <div
            key={entry.id}
            id={`${listId}-${index}`}
            data-index={index}
            data-fe-found={entry.id}
            className="ok-fe-type"
            role="option"
            aria-selected={index === chosen}
            onPointerMove={() => setActive(index)}
            onClick={() => onPick(entry.id)}
          >
            <span className="ok-fe-type__icon" data-category={entry.category}>
              <Icon name={entry.icon} size={14} />
            </span>
            <span className="ok-fe-type__title">{entry.title}</span>
            <code className="ok-fe-type__id">{entry.id}</code>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface MenuEntry {
  readonly id: string;
  readonly label: string;
  readonly icon?: string | undefined;
  readonly danger?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  /** A heading above this entry. */
  readonly group?: string | undefined;
  /** Opens another list in the same place. */
  readonly items?: readonly MenuEntry[] | undefined;
  readonly run?: (() => void) | undefined;
}

export function FloatingMenu({
  label,
  entries,
  at,
  size,
  onClose,
}: {
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  readonly at: FlowPosition;
  readonly size: { readonly width: number; readonly height: number };
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<MenuEntry | null>(null);
  const place = usePlaced(ref, at, size);
  useOutside(ref, onClose);
  const items = sub?.items ?? entries;
  useEffect(() => {
    ref.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
      ?.focus({ preventScroll: true });
  }, [sub]);
  const keyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at_ = all.indexOf(document.activeElement as HTMLElement);
    const go = (index: number): void =>
      all[(index + all.length) % all.length]?.focus({ preventScroll: true });
    if (event.key === 'ArrowDown') go(at_ + 1);
    else if (event.key === 'ArrowUp') go(at_ - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(all.length - 1);
    else if (event.key === 'Escape' || (event.key === 'ArrowLeft' && sub !== null)) {
      if (sub !== null) setSub(null);
      else onClose();
    } else if (event.key === 'ArrowRight') {
      const entry = items[at_];
      if (entry?.items !== undefined) setSub(entry);
    } else if (event.key === 'Tab') onClose();
    else return;
    event.preventDefault();
  };
  return (
    <div
      ref={ref}
      className="ok-fe-pop ok-fe-menu"
      data-fe-own=""
      role="menu"
      aria-label={label}
      style={{ left: place.x, top: place.y }}
      onKeyDown={keyDown}
    >
      {items.map((entry) => (
        <div key={entry.id} role="none">
          {entry.group === undefined ? null : (
            <div className="ok-fe-group" role="presentation">
              {entry.group}
            </div>
          )}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={cx('ok-fe-menu__item', entry.danger === true && 'ok-fe-menu__item--danger')}
            aria-disabled={entry.disabled === true || undefined}
            aria-haspopup={entry.items !== undefined ? 'menu' : undefined}
            onClick={() => {
              if (entry.disabled === true) return;
              if (entry.items !== undefined) setSub(entry);
              else entry.run?.();
            }}
          >
            {entry.icon === undefined ? null : <Icon name={entry.icon} size={14} />}
            <span>{entry.label}</span>
            {entry.items === undefined ? null : <Icon name="chevron-right" size={14} />}
          </button>
        </div>
      ))}
    </div>
  );
}
