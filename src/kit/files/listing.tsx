// The Ottili kit — Files: the items of a folder, as a list or as tiles. It draws and reports; the
// browser decides what an action does. Selection: the checkbox, Ctrl/Cmd for one more, Shift for a
// range, a long press on touch. Keyboard: arrows move (Shift extends), Home and End, Space selects,
// Enter opens, F2 renames, Delete deletes, Ctrl/Cmd+A takes all, Escape lets go, the menu key or
// Shift+F10 opens the menu, Backspace goes up.
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Badge, Icon, IconButton, Skeleton, cx } from '../components.js';
import { label as kitLabel } from '../core.js';
import { date } from '../format.js';
import { useFlip } from '../motion.js';
import { formatBytes, itemKey } from './logic.js';
import { filesWord } from './labels.js';
import {
  FileGlyph,
  FileStateBadge,
  KIND_ICON,
  KIND_WORD,
  extensionLabel,
  recordKind,
  type VisualKind,
} from './visuals.js';
import type { FileRecord, FolderRecord, ItemRef, SortBy, SortDirection } from './types.js';

/** One row of the listing: a file or a folder, with what the list and the sort need. */
export interface BrowserEntry {
  readonly kind: 'file' | 'folder';
  readonly id: string;
  readonly key: string;
  readonly ref: ItemRef;
  readonly name: string;
  readonly bytes: number;
  readonly time: number;
  readonly file?: FileRecord | undefined;
  readonly folder?: FolderRecord | undefined;
  /** The folder the entry is in (`null` is the root). */
  readonly parentId: string | null;
  /** How many items a folder holds, as far as the browser knows. */
  readonly count?: number | undefined;
}

export interface ListingProps {
  readonly entries: readonly BrowserEntry[];
  /** Still loading: skeletons are shown. */
  readonly loading: boolean;
  readonly view: 'list' | 'grid';
  readonly label: string;
  readonly trash: boolean;
  /** The path of an entry, for the trash, where items come from everywhere. */
  readonly locationOf: (entry: BrowserEntry) => string;
  readonly sort: { readonly by: SortBy; readonly direction: SortDirection };
  readonly onSort: (by: SortBy) => void;
  readonly selected: ReadonlySet<string>;
  /** Absent: nothing can be selected. */
  readonly onSelect?: ((next: ReadonlySet<string>) => void) | undefined;
  readonly onOpen: (entry: BrowserEntry) => void;
  /** The menu of an entry, at a point of the screen. */
  readonly onMenu: (entry: BrowserEntry, x: number, y: number) => void;
  readonly onRename?: ((entry: BrowserEntry) => void) | undefined;
  /** Delete the selection, or the focused entry when nothing is selected. */
  readonly onDelete?: ((entry: BrowserEntry) => void) | undefined;
  readonly onUp?: (() => void) | undefined;
  readonly thumbnails?: ((file: FileRecord) => string | undefined) | undefined;
  /** Drag to move: the folder under the pointer is `dropKey`. */
  readonly drag?:
    | {
        readonly onStart: (event: DragEvent<HTMLElement>, entry: BrowserEntry) => void;
        readonly onEnd: () => void;
        readonly dropKey: string | null;
      }
    | undefined;
  readonly empty: ReactNode;
}

const LONG_PRESS_MS = 450;

const entryKind = (entry: BrowserEntry): VisualKind =>
  entry.file === undefined ? 'folder' : recordKind(entry.file);

const countText = (count: number | undefined): string =>
  count === undefined
    ? filesWord('folder')
    : count === 0
      ? filesWord('emptyShort')
      : count === 1
        ? filesWord('oneItem')
        : filesWord('items', { count });

const typeText = (entry: BrowserEntry): string =>
  entry.file === undefined ? filesWord('folder') : filesWord(KIND_WORD[recordKind(entry.file)]);

const sizeText = (entry: BrowserEntry): string =>
  entry.file === undefined ? countText(entry.count) : formatBytes(entry.bytes);

const when = (entry: BrowserEntry): string => (entry.time === 0 ? '—' : date(entry.time));

/** The entry above or below the focused one, by where they are drawn. */
function neighbour(nodes: readonly HTMLElement[], from: HTMLElement, down: boolean): number {
  const here = from.getBoundingClientRect();
  let best = -1;
  let bestScore = Infinity;
  nodes.forEach((node, index) => {
    const box = node.getBoundingClientRect();
    const gap = down ? box.top - here.top : here.top - box.top;
    if (gap < 4) return;
    const score = gap * 1000 + Math.abs(box.left - here.left);
    if (score < bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return best;
}

export function Listing(props: ListingProps): ReactElement {
  const { entries, selected, onSelect, onOpen, onMenu, view } = props;
  const [focused, setFocused] = useState<string | null>(null);
  const [coarse, setCoarse] = useState(false);
  const anchor = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  const pressed = useRef(false);
  const touch = useRef(false);
  const tiles = useFlip<HTMLDivElement>();

  useEffect(() => {
    setCoarse(window.matchMedia?.('(pointer: coarse)').matches === true);
    return () => window.clearTimeout(press.current?.timer);
  }, []);

  const keys = entries.map((entry) => entry.key);
  const current = focused !== null && keys.includes(focused) ? focused : (keys[0] ?? null);
  const inside = useRef(false);
  const lastAt = useRef(0);
  if (focused !== null && keys.includes(focused)) lastAt.current = keys.indexOf(focused);

  // When the focused item goes away (deleted, moved, another folder), the focus stays in the list.
  const listed = keys.join();
  useEffect(() => {
    if (!inside.current) return undefined;
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      // A dialog that is closing still holds the focus for a moment; it has nowhere to give it back.
      if (active !== null && active !== document.body && active.closest('[data-leaving]') === null)
        return;
      const nodes = root.current?.querySelectorAll<HTMLElement>('[data-item]');
      nodes?.[Math.min(lastAt.current, nodes.length - 1)]?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [listed]);
  const focusWatch = {
    onFocus: (): void => {
      inside.current = true;
    },
    onBlur: (event: { relatedTarget: EventTarget | null; currentTarget: Element }): void => {
      const to = event.relatedTarget as Node | null;
      // A dialog or menu about one of these items is still a visit to the list.
      if (
        to !== null &&
        !event.currentTarget.contains(to) &&
        (to as Element).closest?.('[role="dialog"], [role="menu"]') === null
      )
        inside.current = false;
    },
  };

  const toggle = (key: string): void => {
    if (onSelect === undefined) return;
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    anchor.current = key;
    onSelect(next);
  };

  const range = (to: string): void => {
    if (onSelect === undefined) return;
    const from = keys.indexOf(anchor.current ?? current ?? to);
    const end = keys.indexOf(to);
    if (from < 0 || end < 0) return toggle(to);
    anchor.current = keys[from] ?? to;
    onSelect(new Set(keys.slice(Math.min(from, end), Math.max(from, end) + 1)));
  };

  const activate = (event: MouseEvent, entry: BrowserEntry): void => {
    if (pressed.current) {
      pressed.current = false;
      return;
    }
    setFocused(entry.key);
    if (onSelect !== undefined && event.shiftKey) return range(entry.key);
    if (onSelect !== undefined && (event.ctrlKey || event.metaKey)) return toggle(entry.key);
    if (touch.current && selected.size > 0) return toggle(entry.key);
    onOpen(entry);
  };

  const endPress = (): void => {
    window.clearTimeout(press.current?.timer);
    press.current = null;
  };

  const pointer = (entry: BrowserEntry) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>): void => {
      touch.current = event.pointerType === 'touch';
      pressed.current = false;
      endPress();
      if (!touch.current || onSelect === undefined) return;
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(() => {
          pressed.current = true;
          toggle(entry.key);
        }, LONG_PRESS_MS),
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>): void => {
      const start = press.current;
      if (start !== null && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10)
        endPress();
    },
    onPointerUp: endPress,
    onPointerCancel: endPress,
    onContextMenu: (event: MouseEvent<HTMLElement>): void => {
      event.preventDefault();
      // On touch the long press has already selected; a menu on top of it would be a second answer.
      if (touch.current) return;
      setFocused(entry.key);
      onMenu(entry, event.clientX, event.clientY);
    },
  });

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, entry: BrowserEntry): void => {
    // The controls inside an item (checkbox, menu button) keep their own keys.
    const own = event.target === event.currentTarget;
    const nodes = [...(root.current?.querySelectorAll<HTMLElement>('[data-item]') ?? [])];
    const at = keys.indexOf(entry.key);
    const move = (index: number): void => {
      const node = nodes[index];
      const key = keys[index];
      if (node === undefined || key === undefined) return;
      event.preventDefault();
      node.focus();
      setFocused(key);
      if (event.shiftKey) {
        if (anchor.current === null) anchor.current = entry.key;
        range(key);
      } else anchor.current = key;
    };
    const command = event.ctrlKey || event.metaKey;
    if (event.key === 'ArrowDown') move(neighbour(nodes, event.currentTarget, true));
    else if (event.key === 'ArrowUp' && !event.altKey)
      move(neighbour(nodes, event.currentTarget, false));
    else if (event.key === 'ArrowRight' && view === 'grid') move(at + 1);
    else if (event.key === 'ArrowLeft' && view === 'grid') move(at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(keys.length - 1);
    else if ((event.key === 'ArrowUp' && event.altKey) || event.key === 'Backspace') {
      if (command) props.onDelete?.(entry);
      else props.onUp?.();
      event.preventDefault();
    } else if (command && event.key.toLowerCase() === 'a' && onSelect !== undefined) {
      event.preventDefault();
      onSelect(new Set(keys));
    } else if (event.key === 'Escape' && selected.size > 0 && onSelect !== undefined) {
      event.preventDefault();
      onSelect(new Set());
    } else if (event.key === 'Delete' && props.onDelete !== undefined) {
      event.preventDefault();
      props.onDelete(entry);
    } else if (event.key === 'F2' && props.onRename !== undefined) {
      event.preventDefault();
      props.onRename(entry);
    } else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      onMenu(entry, box.left + 40, box.top + Math.min(box.height, 48));
    } else if (own && event.key === ' ' && onSelect !== undefined) {
      event.preventDefault();
      toggle(entry.key);
    } else if (own && event.key === 'Enter') {
      event.preventDefault();
      onOpen(entry);
    }
  };

  const draggable = props.drag !== undefined && !coarse;
  const dragProps = (entry: BrowserEntry) => ({
    draggable,
    onDragStart: draggable
      ? (event: DragEvent<HTMLElement>) => props.drag?.onStart(event, entry)
      : undefined,
    onDragEnd: props.drag?.onEnd,
  });
  const dropTarget = (entry: BrowserEntry): string | undefined =>
    entry.kind === 'folder' && !props.trash ? entry.id : undefined;

  const menuButton = (entry: BrowserEntry): ReactElement => (
    <IconButton
      icon="more"
      size="sm"
      label={filesWord('moreActions', { name: entry.name })}
      aria-haspopup="menu"
      tabIndex={entry.key === current ? 0 : -1}
      onClick={(event) => {
        event.stopPropagation();
        const box = event.currentTarget.getBoundingClientRect();
        onMenu(entry, box.right - 220, box.bottom + 4);
      }}
    />
  );

  const check = (entry: BrowserEntry): ReactElement => (
    <label className="ok-files__check-wrap" onClick={(event) => event.stopPropagation()}>
      <input
        type="checkbox"
        className="ok-files__check"
        checked={selected.has(entry.key)}
        tabIndex={entry.key === current ? 0 : -1}
        aria-label={filesWord('selectItem', { name: entry.name })}
        onChange={() => toggle(entry.key)}
      />
    </label>
  );

  if (!props.loading && entries.length === 0) return <>{props.empty}</>;

  const selecting = selected.size > 0;

  if (view === 'grid') {
    if (props.loading)
      return (
        <ul className="ok-files__tiles" aria-busy="true" aria-label={props.label}>
          {Array.from({ length: 6 }, (_, index) => (
            <li key={index} className="ok-files__tile-skeleton" aria-hidden="true" />
          ))}
        </ul>
      );
    const folders = entries.filter((entry) => entry.kind === 'folder');
    const files = entries.filter((entry) => entry.kind === 'file');

    const folderTile = (entry: BrowserEntry): ReactElement => (
      <li
        key={entry.key}
        data-flip={entry.key}
        className={cx(
          'ok-files__tile-item ok-files__tile-item--folder',
          selected.has(entry.key) && 'ok-files__tile-item--selected',
        )}
        {...dragProps(entry)}
      >
        {onSelect !== undefined ? check(entry) : null}
        <button
          type="button"
          data-item=""
          className={cx(
            'ok-files__tile ok-files__tile--folder',
            props.drag?.dropKey === entry.id && 'ok-files__drop',
          )}
          data-folder-target={dropTarget(entry)}
          tabIndex={entry.key === current ? 0 : -1}
          title={entry.name}
          onFocus={() => setFocused(entry.key)}
          onClick={(event) => activate(event, entry)}
          onKeyDown={(event) => onKeyDown(event, entry)}
          {...pointer(entry)}
        >
          <FileGlyph kind="folder" />
          <span className="ok-files__tile-body">
            <span className="ok-files__tile-name">{entry.name}</span>
            <span className="ok-files__tile-meta">
              {props.trash ? props.locationOf(entry) : countText(entry.count)}
            </span>
          </span>
        </button>
        <span className="ok-files__tile-menu">{menuButton(entry)}</span>
      </li>
    );

    const fileTile = (entry: BrowserEntry): ReactElement => {
      const file = entry.file as FileRecord;
      const kind = recordKind(file);
      const thumb = props.thumbnails?.(file);
      const extension = extensionLabel(entry.name);
      return (
        <li
          key={entry.key}
          data-flip={entry.key}
          className={cx(
            'ok-files__tile-item',
            selected.has(entry.key) && 'ok-files__tile-item--selected',
          )}
          {...dragProps(entry)}
        >
          {onSelect !== undefined ? check(entry) : null}
          <button
            type="button"
            data-item=""
            className="ok-files__tile"
            tabIndex={entry.key === current ? 0 : -1}
            title={entry.name}
            onFocus={() => setFocused(entry.key)}
            onClick={(event) => activate(event, entry)}
            onKeyDown={(event) => onKeyDown(event, entry)}
            {...pointer(entry)}
          >
            <span className={cx('ok-files__tile-media', `ok-files__tone--${kind}`)}>
              {thumb !== undefined ? (
                <img
                  className="ok-files__thumb"
                  src={thumb}
                  alt=""
                  loading="lazy"
                  draggable={false}
                />
              ) : (
                <span className="ok-files__tile-icon" aria-hidden="true">
                  <Icon name={KIND_ICON[kind]} size={24} />
                  {extension !== '' ? (
                    <span className="ok-files__tile-ext">{extension}</span>
                  ) : null}
                </span>
              )}
              <span className="ok-files__tile-badges">
                <FileStateBadge file={file} />
                {file.current_version !== null && file.current_version > 1 ? (
                  <Badge tone="outline">
                    {filesWord('versionShort', { version: file.current_version })}
                  </Badge>
                ) : null}
              </span>
            </span>
            <span className="ok-files__tile-body">
              <span className="ok-files__tile-name">{entry.name}</span>
              <span className="ok-files__tile-meta">
                <span>{formatBytes(entry.bytes)}</span>
                <span>{props.trash ? props.locationOf(entry) : when(entry)}</span>
              </span>
            </span>
          </button>
          <span className="ok-files__tile-menu">{menuButton(entry)}</span>
        </li>
      );
    };

    return (
      <div ref={tiles} className={cx('ok-files__grid', selecting && 'ok-files--selecting')}>
        <div ref={root} className="ok-files__grid-inner" {...focusWatch}>
          {folders.length > 0 ? (
            <ul
              className="ok-files__tiles ok-files__tiles--folders"
              aria-label={filesWord('folders')}
            >
              {folders.map(folderTile)}
            </ul>
          ) : null}
          {files.length > 0 ? (
            <ul className="ok-files__tiles" aria-label={props.label}>
              {files.map(fileTile)}
            </ul>
          ) : null}
        </div>
      </div>
    );
  }

  const header = (by: SortBy, text: string, className: string): ReactElement => (
    <th
      scope="col"
      className={className}
      aria-sort={
        props.sort.by === by
          ? props.sort.direction === 'asc'
            ? 'ascending'
            : 'descending'
          : 'none'
      }
    >
      <button type="button" className="ok-files__sort" onClick={() => props.onSort(by)}>
        {text}
        <Icon
          name={
            props.sort.by !== by ? 'sort' : props.sort.direction === 'asc' ? 'sort-asc' : 'sort-desc'
          }
          size={12}
        />
      </button>
    </th>
  );
  const allChosen = entries.length > 0 && entries.every((entry) => selected.has(entry.key));

  return (
    <div
      ref={root}
      className={cx('ok-files__list', selecting && 'ok-files--selecting')}
      {...focusWatch}
    >
      <table
        className="ok-files__table"
        role="grid"
        aria-label={props.label}
        aria-multiselectable={onSelect !== undefined || undefined}
        aria-busy={props.loading || undefined}
      >
        <thead>
          <tr>
            {onSelect !== undefined ? (
              <th scope="col" className="ok-files__col-check">
                <label className="ok-files__check-wrap">
                  <input
                    type="checkbox"
                    className="ok-files__check"
                    aria-label={filesWord('selectAllItems')}
                    checked={allChosen}
                    ref={(node) => {
                      if (node !== null) node.indeterminate = !allChosen && selecting;
                    }}
                    onChange={() => onSelect(allChosen ? new Set() : new Set(keys))}
                  />
                </label>
              </th>
            ) : null}
            {header('name', filesWord('columnName'), 'ok-files__col-name')}
            {props.trash ? (
              <th scope="col" className="ok-files__col-location">
                {filesWord('columnLocation')}
              </th>
            ) : (
              <th scope="col" className="ok-files__col-type">
                {filesWord('columnType')}
              </th>
            )}
            {header('size', filesWord('columnSize'), 'ok-files__col-size')}
            {header(
              'date',
              filesWord(props.trash ? 'columnDeleted' : 'columnModified'),
              'ok-files__col-date',
            )}
            <th scope="col" className="ok-files__col-menu">
              <span className="ok-visually-hidden">{filesWord('actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {props.loading
            ? Array.from({ length: 4 }, (_, index) => (
                <tr key={index} aria-hidden="true">
                  <td colSpan={onSelect !== undefined ? 6 : 5}>
                    <Skeleton width={`${70 - index * 9}%`} />
                  </td>
                </tr>
              ))
            : entries.map((entry) => (
                <tr
                  key={itemKey(entry.ref)}
                  data-item=""
                  className={cx(
                    'ok-files__row',
                    props.drag?.dropKey === entry.id && 'ok-files__drop',
                  )}
                  aria-selected={onSelect !== undefined ? selected.has(entry.key) : undefined}
                  tabIndex={entry.key === current ? 0 : -1}
                  onFocus={() => setFocused(entry.key)}
                  onClick={(event) => {
                    if ((event.target as Element).closest('button, input, label')) return;
                    activate(event, entry);
                  }}
                  // Shift+click would otherwise select the text of the rows.
                  onMouseDown={(event) => {
                    if (event.shiftKey) event.preventDefault();
                  }}
                  onKeyDown={(event) => onKeyDown(event, entry)}
                  {...pointer(entry)}
                  {...dragProps(entry)}
                >
                  {onSelect !== undefined ? (
                    <td className="ok-files__col-check">{check(entry)}</td>
                  ) : null}
                  <td className="ok-files__col-name">
                    <span className="ok-files__name" data-folder-target={dropTarget(entry)}>
                      <FileGlyph kind={entryKind(entry)} />
                      <span className="ok-files__name-main">
                        <span className="ok-files__name-line">
                          <span className="ok-files__name-text" title={entry.name}>
                            {entry.name}
                          </span>
                          {entry.file !== undefined ? <FileStateBadge file={entry.file} /> : null}
                        </span>
                        <span className="ok-files__name-sub">
                          {sizeText(entry)} · {when(entry)}
                        </span>
                      </span>
                    </span>
                  </td>
                  {props.trash ? (
                    <td className="ok-files__col-location">{props.locationOf(entry)}</td>
                  ) : (
                    <td className="ok-files__col-type">{typeText(entry)}</td>
                  )}
                  <td className="ok-files__col-size">{sizeText(entry)}</td>
                  <td className="ok-files__col-date">{when(entry)}</td>
                  <td className="ok-files__col-menu">{menuButton(entry)}</td>
                </tr>
              ))}
        </tbody>
      </table>
      <span className="ok-visually-hidden" aria-live="polite">
        {selecting ? kitLabel('selected', { count: selected.size }) : ''}
      </span>
    </div>
  );
}
