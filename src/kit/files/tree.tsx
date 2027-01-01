// The Ottili kit — Files: the folders as a tree (the ARIA tree pattern: arrows move, Right opens,
// Left closes or goes up, Home and End, Enter shows the folder). Folders are drop targets; holding a
// drag over a closed one opens it. The trash sits below the tree.
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Icon, cx } from '../components.js';
import { folderInTrash, folderPath } from './logic.js';
import { filesWord } from './labels.js';
import type { FolderRecord } from './types.js';

export interface FolderTreeProps {
  readonly folders: readonly FolderRecord[];
  /** The folder shown; `null` is the top level. */
  readonly current: string | null;
  readonly trash: boolean;
  readonly onOpen: (folderId: string | null) => void;
  /** Absent: there is no trash entry. */
  readonly onTrash?: (() => void) | undefined;
  /** The drop target under a drag (a folder id or `__root__`). */
  readonly dropKey?: string | null | undefined;
  readonly onMenu?: ((folderId: string, x: number, y: number) => void) | undefined;
}

const ROOT = '__root__';
const HOVER_OPEN_MS = 600;

export function FolderTree({
  folders,
  current,
  trash,
  onOpen,
  onTrash,
  dropKey,
  onMenu,
}: FolderTreeProps): ReactElement {
  const pathIds = (): string[] => folderPath(folders, current).map((folder) => folder.folder_id);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(pathIds().slice(0, -1)));
  const [focused, setFocused] = useState<string | null>(null);
  const tree = useRef<HTMLUListElement>(null);
  const live = folders.filter((folder) => !folderInTrash(folder));
  const childrenOf = (id: string | null): FolderRecord[] =>
    live
      .filter((folder) => folder.parent_folder_id === id)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const set = (id: string, on: boolean): void =>
    setOpen((before) => {
      const next = new Set(before);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  // Showing a folder opens the way to it.
  useEffect(() => {
    const parents = pathIds().slice(0, -1);
    if (parents.length > 0) setOpen((before) => new Set([...before, ...parents]));
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  // A drag resting on a closed folder opens it.
  useEffect(() => {
    if (dropKey === null || dropKey === undefined || dropKey === ROOT) return undefined;
    const timer = window.setTimeout(() => set(dropKey, true), HOVER_OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [dropKey]);

  const visible: { id: string; parent: string }[] = [{ id: ROOT, parent: ROOT }];
  const collect = (parent: string | null): void => {
    for (const folder of childrenOf(parent)) {
      visible.push({ id: folder.folder_id, parent: parent ?? ROOT });
      if (open.has(folder.folder_id)) collect(folder.folder_id);
    }
  };
  collect(null);

  const selected = trash ? null : (current ?? ROOT);
  const tabStop =
    focused !== null && visible.some((node) => node.id === focused)
      ? focused
      : selected !== null && visible.some((node) => node.id === selected)
        ? selected
        : ROOT;

  const focusNode = (id: string): void => {
    setFocused(id);
    tree.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLLIElement>, id: string): void => {
    if (event.target !== event.currentTarget) return;
    const at = visible.findIndex((node) => node.id === id);
    const node = visible[at];
    const hasChildren = id !== ROOT && childrenOf(id).length > 0;
    let to: string | undefined;
    if (event.key === 'ArrowDown') to = visible[at + 1]?.id;
    else if (event.key === 'ArrowUp') to = visible[at - 1]?.id;
    else if (event.key === 'Home') to = ROOT;
    else if (event.key === 'End') to = visible[visible.length - 1]?.id;
    else if (event.key === 'ArrowRight') {
      if (hasChildren && !open.has(id)) set(id, true);
      else if (hasChildren || id === ROOT) to = visible[at + 1]?.id;
    } else if (event.key === 'ArrowLeft') {
      if (hasChildren && open.has(id)) set(id, false);
      else if (id !== ROOT) to = node?.parent;
    } else if (event.key === 'Enter' || event.key === ' ') onOpen(id === ROOT ? null : id);
    else if (
      onMenu !== undefined &&
      id !== ROOT &&
      (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))
    ) {
      const box = event.currentTarget.getBoundingClientRect();
      onMenu(id, box.left + 32, box.top + 24);
    } else return;
    event.preventDefault();
    event.stopPropagation();
    if (to !== undefined) focusNode(to);
  };

  const row = (id: string, name: string, level: number, children: ReactNode): ReactElement => {
    const hasChildren = id !== ROOT && childrenOf(id).length > 0;
    const expanded = id === ROOT ? true : open.has(id);
    return (
      <li
        key={id}
        role="treeitem"
        aria-level={level}
        aria-expanded={id === ROOT ? live.length > 0 || undefined : hasChildren ? expanded : undefined}
        aria-selected={selected === id}
        aria-label={name}
        data-node={id}
        tabIndex={tabStop === id ? 0 : -1}
        className="ok-files-tree__item"
        onFocus={(event) => {
          if (event.target === event.currentTarget) setFocused(id);
        }}
        onKeyDown={(event) => onKeyDown(event, id)}
      >
        <div
          className={cx('ok-files-tree__row', dropKey === id && 'ok-files__drop')}
          data-folder-target={id}
          style={{ paddingInlineStart: `calc(var(--ottili-kit-space-4) * ${Math.max(0, level - 2)})` }}
          onClick={() => {
            setFocused(id);
            onOpen(id === ROOT ? null : id);
          }}
          onContextMenu={(event) => {
            if (onMenu === undefined || id === ROOT) return;
            event.preventDefault();
            onMenu(id, event.clientX, event.clientY);
          }}
        >
          {hasChildren ? (
            <span
              className="ok-files-tree__toggle"
              aria-hidden="true"
              onClick={(event) => {
                event.stopPropagation();
                set(id, !expanded);
              }}
            >
              <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={14} />
            </span>
          ) : (
            <span className="ok-files-tree__toggle" aria-hidden="true" />
          )}
          <Icon name={id === ROOT ? 'home' : 'folder'} size={16} />
          <span className="ok-files-tree__name" title={name}>
            {name}
          </span>
        </div>
        {children}
      </li>
    );
  };

  const branch = (folder: FolderRecord, level: number): ReactElement => {
    const children = childrenOf(folder.folder_id);
    return row(
      folder.folder_id,
      folder.name,
      level,
      open.has(folder.folder_id) && children.length > 0 ? (
        <ul role="group">{children.map((child) => branch(child, level + 1))}</ul>
      ) : null,
    );
  };

  return (
    <div className="ok-files-tree">
      <ul ref={tree} role="tree" aria-label={filesWord('folders')}>
        {row(
          ROOT,
          filesWord('allFiles'),
          1,
          live.length > 0 ? (
            <ul role="group">{childrenOf(null).map((folder) => branch(folder, 2))}</ul>
          ) : null,
        )}
      </ul>
      {onTrash !== undefined ? (
        <button
          type="button"
          className="ok-files-tree__row ok-files-tree__trash"
          aria-current={trash ? 'page' : undefined}
          onClick={onTrash}
        >
          <span className="ok-files-tree__toggle" aria-hidden="true" />
          <Icon name="trash" size={16} />
          <span className="ok-files-tree__name">{filesWord('trash')}</span>
        </button>
      ) : null}
    </div>
  );
}
