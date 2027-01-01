// The Ottili kit — Files: the browser. A folder's files and folders, as a table or as tiles. Data
// comes in as props; every action goes out as a callback. Files can be dropped in from the desktop
// (they upload to the folder shown) and moved by dragging them onto a folder, or by the menu.
import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import {
  Alert,
  Button,
  ConfirmDialog,
  Drawer,
  Empty,
  ErrorState,
  Icon,
  IconButton,
  SearchInput,
  Segmented,
  cx,
} from '../components.js';
import { BulkBar } from '../patterns.js';
import type { ApiError } from '../api.js';
import { label } from '../core.js';
import { UploadConflictDialog, type ConflictChoice, type UploadConflict } from './conflicts.js';
import { MoveDialog, NameDialog } from './dialogs.js';
import { DateFilterMenu, KindFilterMenu, SortMenu } from './filters.js';
import { filesWord } from './labels.js';
import { Listing, type BrowserEntry } from './listing.js';
import { ActionMenu, type MenuEntry } from './menu.js';
import { filesRefusal, type FilesProblem } from './refusals.js';
import { FolderTree } from './tree.js';
import { recordKind } from './visuals.js';
import {
  canDownload,
  canMoveFolderTo,
  fileBytes,
  fileInTrash,
  folderInTrash,
  folderOf,
  folderPath,
  formatBytes,
  freeName,
  itemKey,
  matchesDate,
  matchesQuery,
  quotaLevel,
  sortEntries,
  splitUploads,
  timeOf,
  type DateRange,
  type KindFilter,
} from './logic.js';
import type {
  FileQuota,
  FileRecord,
  FolderRecord,
  ItemRef,
  SortBy,
  SortDirection,
} from './types.js';

export type { BrowserEntry } from './listing.js';

/** The drag data a browser item carries, between two places of the same browser. */
const DRAG_TYPE = 'application/x-ottili-files-item';
/** The drop target of the root (the top level), as an attribute value. */
const ROOT_TARGET = '__root__';

type Action = 'details' | 'open' | 'rename' | 'move' | 'download' | 'delete' | 'restore';
type Dialog =
  | { readonly kind: 'newFolder' }
  | { readonly kind: 'rename'; readonly entry: BrowserEntry }
  | { readonly kind: 'move'; readonly items: readonly ItemRef[]; readonly title: string }
  | { readonly kind: 'delete'; readonly items: readonly ItemRef[]; readonly title: string }
  | null;

export interface FileBrowserProps {
  /** The files to list (a folder's own, or all of them); `null` while they load. */
  readonly files: readonly FileRecord[] | null;
  /** Every folder of the company: the path, the children and the move dialog come from them. */
  readonly folders: readonly FolderRecord[];
  /** The folder shown; `null` is the top level. */
  readonly folderId: string | null;
  /** `files` shows what is in the folder; `trash` shows what was deleted, from every folder. */
  readonly mode?: 'files' | 'trash' | undefined;
  readonly onModeChange?: ((mode: 'files' | 'trash') => void) | undefined;
  readonly defaultView?: 'list' | 'grid' | undefined;
  readonly error?: ApiError | Error | null | undefined;
  readonly onRetry?: (() => void) | undefined;
  /** The company's quota: uploads stop when it is full, and files over the largest size are refused. */
  readonly quota?: FileQuota | null | undefined;
  /** The address of a thumbnail for a tile, when there is one. */
  readonly thumbnails?: ((file: FileRecord) => string | undefined) | undefined;
  readonly onOpenFolder: (folderId: string | null) => void;
  /** A file was opened; `siblings` are the files listed, in order, for a viewer to page through. */
  readonly onOpenFile?:
    | ((file: FileRecord, siblings: readonly FileRecord[]) => void)
    | undefined;
  /** Adds "Details" to a file's menu. */
  readonly onShowDetails?: ((file: FileRecord) => void) | undefined;
  /** New files for the folder shown. A file kept beside one of the same name arrives renamed. */
  readonly onUpload?: ((files: File[]) => void) | undefined;
  /**
   * A new version of a listed file (chosen when an upload has its name). The product initiates the
   * upload on that file with `base_version: file.current_version ?? 0`.
   */
  readonly onUploadVersion?: ((file: FileRecord, upload: File) => void) | undefined;
  /** What the API refused, shown in words until dismissed. */
  readonly problems?: readonly FilesProblem[] | undefined;
  readonly onDismissProblem?: ((id: string) => void) | undefined;
  readonly onCreateFolder?: ((name: string, parentFolderId: string | null) => void) | undefined;
  readonly onRename?: ((item: ItemRef, name: string) => void) | undefined;
  readonly onMove?:
    | ((items: readonly ItemRef[], targetFolderId: string | null) => void)
    | undefined;
  readonly onDelete?: ((items: readonly ItemRef[]) => void) | undefined;
  readonly onRestore?: ((items: readonly ItemRef[]) => void) | undefined;
  /** The Files API restores files only; set this when the product can restore folders too. */
  readonly restoreFolders?: boolean | undefined;
  readonly onDownload?: ((file: FileRecord) => void) | undefined;
  /** The folder tree beside the list (a sheet on narrow screens). On by default. */
  readonly tree?: boolean | undefined;
  /** Shown under the tree: the storage, for example. */
  readonly sidebarFooter?: ReactNode;
  /** The name of the table for assistive technology. */
  readonly label?: string | undefined;
}

/** The drop target under a drag, if there is one: a folder row, a folder tile or a crumb. */
function targetUnder(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const direct = target.closest<HTMLElement>('[data-folder-target]');
  if (direct !== null) return direct.dataset['folderTarget'] ?? null;
  const row = target.closest('tr');
  return row?.querySelector<HTMLElement>('[data-folder-target]')?.dataset['folderTarget'] ?? null;
}

const hasType = (event: DragEvent<HTMLElement>, type: string): boolean =>
  Array.from(event.dataTransfer.types).includes(type);

export function FileBrowser({
  files,
  folders,
  folderId,
  mode = 'files',
  onModeChange,
  defaultView = 'list',
  error,
  onRetry,
  quota,
  thumbnails,
  onOpenFolder,
  onOpenFile,
  onShowDetails,
  onUpload,
  onUploadVersion,
  problems = [],
  onDismissProblem,
  onCreateFolder,
  onRename,
  onMove,
  onDelete,
  onRestore,
  restoreFolders = false,
  onDownload,
  tree = true,
  sidebarFooter,
  label: tableLabel,
}: FileBrowserProps): ReactElement {
  const [view, setView] = useState<'list' | 'grid'>(defaultView);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ by: SortBy; direction: SortDirection }>({
    by: 'name',
    direction: 'asc',
  });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog>(null);
  const [conflicts, setConflicts] = useState<readonly UploadConflict[]>([]);
  const [kindFilter, setKindFilter] = useState<KindFilter>(null);
  const [dateRange, setDateRange] = useState<DateRange>(null);
  const [sideOpen, setSideOpen] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [notices, setNotices] = useState<readonly string[]>([]);
  const [announce, setAnnounce] = useState('');
  const [menuAt, setMenuAt] = useState<{ entry: BrowserEntry; x: number; y: number } | null>(null);
  const dragging = useRef<readonly ItemRef[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const trash = mode === 'trash';
  const selectable =
    onDelete !== undefined ||
    onMove !== undefined ||
    onDownload !== undefined ||
    onRestore !== undefined;
  const uploadBlocked = quota !== null && quota !== undefined && quotaLevel(quota) === 'full';
  const canUpload = onUpload !== undefined && !trash;

  const entries = useMemo<BrowserEntry[]>(() => {
    const fileEntry = (file: FileRecord): BrowserEntry => ({
      kind: 'file',
      id: file.file_id,
      key: itemKey({ kind: 'file', id: file.file_id }),
      ref: { kind: 'file', id: file.file_id },
      name: file.name,
      bytes: fileBytes(file),
      time: trash ? timeOf(file.deleted_at) : timeOf(file.updated_at ?? file.created_at),
      file,
      parentId: folderOf(file),
    });
    const folderEntry = (folder: FolderRecord): BrowserEntry => ({
      count: trash
        ? undefined
        : folders.filter(
            (child) => child.parent_folder_id === folder.folder_id && !folderInTrash(child),
          ).length +
          (files ?? []).filter((file) => folderOf(file) === folder.folder_id && !fileInTrash(file))
            .length,
      kind: 'folder',
      id: folder.folder_id,
      key: itemKey({ kind: 'folder', id: folder.folder_id }),
      ref: { kind: 'folder', id: folder.folder_id },
      name: folder.name,
      bytes: 0,
      time: trash ? timeOf(folder.deleted_at) : timeOf(folder.updated_at ?? folder.created_at),
      folder,
      parentId: folder.parent_folder_id,
    });
    if (trash) {
      return [
        ...folders.filter(folderInTrash).map(folderEntry),
        ...(files ?? []).filter(fileInTrash).map(fileEntry),
      ];
    }
    const children = folders
      .filter((folder) => folder.parent_folder_id === folderId && !folderInTrash(folder))
      .map(folderEntry);
    const here = (files ?? [])
      .filter((file) => folderOf(file) === folderId && !fileInTrash(file))
      .map(fileEntry);
    return [...children, ...here];
  }, [files, folders, folderId, trash]);

  const shown = useMemo(
    () =>
      sortEntries(
        entries.filter(
          (entry) =>
            matchesQuery(entry.name, query) &&
            (kindFilter === null ||
              (entry.file === undefined ? 'folder' : recordKind(entry.file)) === kindFilter) &&
            matchesDate(entry.time, dateRange),
        ),
        sort.by,
        sort.direction,
      ),
    [entries, query, sort, kindFilter, dateRange],
  );
  const filtered = kindFilter !== null || dateRange !== null;
  const clearFilters = (): void => {
    setKindFilter(null);
    setDateRange(null);
  };
  const keys = useMemo(() => new Set(shown.map((entry) => entry.key)), [shown]);
  const chosen = useMemo(
    () => new Set([...selected].filter((key) => keys.has(key))),
    [selected, keys],
  );
  const chosenRefs = shown.filter((entry) => chosen.has(entry.key)).map((entry) => entry.ref);
  const path = folderPath(folders, trash ? null : folderId);
  const here = trash
    ? filesWord('trash')
    : path.length > 0
      ? (path[path.length - 1]?.name ?? '')
      : filesWord('allFiles');
  const siblingNames = entries
    .filter((entry) => entry.parentId === folderId)
    .map((entry) => entry.name);

  const open = (entry: BrowserEntry): void => {
    if (entry.kind === 'folder') {
      if (!trash) onOpenFolder(entry.id);
      return;
    }
    if (entry.file !== undefined)
      onOpenFile?.(
        entry.file,
        shown.flatMap((other) => (other.file === undefined ? [] : [other.file])),
      );
  };

  const done = (text: string): void => setAnnounce(text);

  const act = (action: Action, entry: BrowserEntry): void => {
    if (action === 'open') open(entry);
    if (action === 'details' && entry.file !== undefined) onShowDetails?.(entry.file);
    if (action === 'rename') setDialog({ kind: 'rename', entry });
    if (action === 'move')
      setDialog({
        kind: 'move',
        items: [entry.ref],
        title: filesWord('moveDialogTitle', { name: entry.name }),
      });
    if (action === 'delete')
      setDialog({
        kind: 'delete',
        items: [entry.ref],
        title: filesWord('deleteTitle', { name: entry.name }),
      });
    if (action === 'restore') {
      onRestore?.([entry.ref]);
      done(filesWord('announceRestored', { count: 1 }));
    }
    if (action === 'download' && entry.file !== undefined) onDownload?.(entry.file);
  };

  const upload = (picked: readonly File[]): void => {
    if (picked.length === 0) return;
    const { accepted, rejected } = splitUploads(picked, quota ?? null);
    const here = (files ?? []).filter(
      (file) => folderOf(file) === folderId && !fileInTrash(file),
    );
    const taken = [...here.map((file) => file.name), ...accepted.map((file) => file.name)];
    const clashing: UploadConflict[] = [];
    const fresh: File[] = [];
    for (const native of accepted) {
      const existing = here.find((file) => file.name === native.name);
      if (existing === undefined) {
        fresh.push(native);
        continue;
      }
      const name = freeName(native.name, taken);
      taken.push(name);
      clashing.push({
        upload: native,
        existing,
        freeName: name,
        canVersion:
          onUploadVersion !== undefined &&
          (existing.state === 'available' || existing.state === 'draft'),
      });
    }
    if (fresh.length > 0) onUpload?.(fresh);
    setConflicts(clashing);
    const messages = rejected.map(({ file, problem }) =>
      problem === 'too-large'
        ? filesWord('tooLarge', { name: file.name, size: formatBytes(quota?.max_file_bytes ?? 0) })
        : problem === 'over-quota'
          ? filesWord('overQuota', { name: file.name })
          : filesWord('quotaFull'),
    );
    setNotices([...new Set(messages)]);
  };

  const resolve = (choices: readonly ConflictChoice[]): void => {
    const both: File[] = [];
    conflicts.forEach((conflict, index) => {
      if (choices[index] === 'version') onUploadVersion?.(conflict.existing, conflict.upload);
      else if (choices[index] === 'both')
        both.push(
          new File([conflict.upload], conflict.freeName, {
            type: conflict.upload.type,
            lastModified: conflict.upload.lastModified,
          }),
        );
    });
    if (both.length > 0) onUpload?.(both);
    setConflicts([]);
  };

  /** Where a drag may go: a folder that is not one of the items, and not a folder inside one of them. */
  const mayDropOn = (target: string, items: readonly ItemRef[]): boolean => {
    const folderTarget = target === ROOT_TARGET ? null : target;
    if (items.some((item) => item.kind === 'folder' && item.id === folderTarget)) return false;
    if (
      !items.every(
        (item) => item.kind === 'file' || canMoveFolderTo(folders, item.id, folderTarget),
      )
    )
      return false;
    const alreadyThere = items.every((item) => {
      if (item.kind === 'folder')
        return (
          folders.find((folder) => folder.folder_id === item.id)?.parent_folder_id === folderTarget
        );
      const file = files?.find((candidate) => candidate.file_id === item.id);
      return file !== undefined && folderOf(file) === folderTarget;
    });
    return !alreadyThere;
  };

  const onDragOver = (event: DragEvent<HTMLElement>): void => {
    if (trash) return;
    if (hasType(event, 'Files')) {
      if (!canUpload || uploadBlocked) return;
      event.preventDefault();
      setOverlay(true);
      return;
    }
    if (hasType(event, DRAG_TYPE) && onMove !== undefined && dragging.current !== null) {
      const target = targetUnder(event.target);
      if (target !== null && mayDropOn(target, dragging.current)) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (dropKey !== target) setDropKey(target);
        return;
      }
      if (dropKey !== null) setDropKey(null);
    }
  };

  const onDrop = (event: DragEvent<HTMLElement>): void => {
    setOverlay(false);
    setDropKey(null);
    if (hasType(event, 'Files')) {
      if (canUpload && !uploadBlocked) {
        event.preventDefault();
        upload(Array.from(event.dataTransfer.files));
      }
      return;
    }
    if (hasType(event, DRAG_TYPE) && onMove !== undefined && dragging.current !== null) {
      const target = targetUnder(event.target);
      if (target !== null && mayDropOn(target, dragging.current)) {
        event.preventDefault();
        const items = dragging.current;
        const destination = target === ROOT_TARGET ? null : target;
        onMove(items, destination);
        done(
          filesWord('announceMoved', {
            count: items.length,
            location:
              destination === null
                ? filesWord('allFiles')
                : (folders.find((f) => f.folder_id === destination)?.name ?? ''),
          }),
        );
      }
    }
    dragging.current = null;
  };

  const startDrag = (event: DragEvent<HTMLElement>, entry: BrowserEntry): void => {
    const items = chosen.has(entry.key) ? chosenRefs : [entry.ref];
    dragging.current = items;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(items));
    event.dataTransfer.setData('text/plain', entry.name);
  };

  const endDrag = (): void => {
    dragging.current = null;
    setDropKey(null);
    setOverlay(false);
  };

  const restorable = (refs: readonly ItemRef[]): ItemRef[] =>
    refs.filter((ref) => ref.kind === 'file' || restoreFolders);

  const askDelete = (refs: readonly ItemRef[]): void => {
    const only = refs.length === 1 ? shown.find((e) => e.key === itemKey(refs[0]!)) : undefined;
    const known = only?.name ?? folders.find((f) => f.folder_id === refs[0]?.id)?.name;
    setDialog({
      kind: 'delete',
      items: refs,
      title:
        refs.length === 1 && known !== undefined
          ? filesWord('deleteTitle', { name: known })
          : filesWord('deleteTitleMany', { count: refs.length }),
    });
  };
  const askMove = (): void =>
    setDialog({
      kind: 'move',
      items: chosenRefs,
      title: filesWord('moveDialogTitleMany', { count: chosenRefs.length }),
    });
  const restoreChosen = (): void => {
    const refs = restorable(chosenRefs);
    onRestore?.(refs);
    done(filesWord('announceRestored', { count: refs.length }));
    setSelected(new Set());
  };
  const downloadable = shown.some(
    (entry) => chosen.has(entry.key) && entry.file !== undefined && canDownload(entry.file),
  );

  // The menu of a selection: what can be done with all of it.
  const bulkItems = (): MenuEntry[] => {
    const result: MenuEntry[] = [];
    const add = (id: string, icon: string, text: string, run: () => void, danger = false): void => {
      result.push({ id, icon, label: text, danger, onSelect: run });
    };
    if (onDownload !== undefined && downloadable)
      add('download', 'download', filesWord('download'), () => downloadChosen());
    if (!trash && onMove !== undefined) add('move', 'folder', filesWord('move'), askMove);
    if (trash && onRestore !== undefined && restorable(chosenRefs).length > 0)
      add('restore', 'refresh', filesWord('restore'), restoreChosen);
    if (!trash && onDelete !== undefined)
      add('delete', 'trash', filesWord('delete'), () => askDelete(chosenRefs), true);
    add('clear', 'close', label('clearSelection'), () => setSelected(new Set()));
    return result;
  };
  const several = (entry: BrowserEntry): boolean => chosen.size > 1 && chosen.has(entry.key);

  // What can be done with one entry here.
  const menuItems = (entry: BrowserEntry): MenuEntry[] => {
    if (several(entry)) return bulkItems();
    const items: { action: Action; icon: string; text: string; danger?: boolean }[] = [];
    if (entry.kind === 'file' || !trash)
      items.push({ action: 'open', icon: 'chevron-right', text: filesWord('open') });
    if (entry.file !== undefined && onShowDetails !== undefined)
      items.push({ action: 'details', icon: 'info', text: filesWord('details') });
    if (!trash && onRename !== undefined)
      items.push({ action: 'rename', icon: 'edit', text: filesWord('rename') });
    if (!trash && onMove !== undefined)
      items.push({ action: 'move', icon: 'folder', text: filesWord('move') });
    if (entry.file !== undefined && canDownload(entry.file) && onDownload !== undefined)
      items.push({ action: 'download', icon: 'download', text: filesWord('download') });
    if (trash && onRestore !== undefined && restorable([entry.ref]).length > 0)
      items.push({ action: 'restore', icon: 'refresh', text: filesWord('restore') });
    if (!trash && onDelete !== undefined)
      items.push({ action: 'delete', icon: 'trash', text: filesWord('delete'), danger: true });
    const result: MenuEntry[] = items.map((item) => ({
      id: item.action,
      icon: item.icon,
      label: item.text,
      danger: item.danger,
      onSelect: () => act(item.action, entry),
    }));
    if (selectable)
      result.push({
        id: 'select',
        icon: 'check',
        label: filesWord(chosen.has(entry.key) ? 'deselect' : 'select'),
        onSelect: () => {
          const next = new Set(chosen);
          if (next.has(entry.key)) next.delete(entry.key);
          else next.add(entry.key);
          setSelected(next);
        },
      });
    return result;
  };

  const downloadChosen = (): void => {
    for (const entry of shown) {
      if (chosen.has(entry.key) && entry.file !== undefined && canDownload(entry.file))
        onDownload?.(entry.file);
    }
  };

  const locationOf = (entry: BrowserEntry): string => {
    const names = folderPath(folders, entry.parentId).map((folder) => folder.name);
    return names.length === 0 ? filesWord('allFiles') : names.join(' / ');
  };

  function emptyState(): ReactNode {
    if (filtered && entries.length > 0 && query.trim() === '') {
      return (
        <Empty
          icon="filter"
          title={filesWord('noFilterTitle')}
          body={filesWord('noFilterBody')}
          actions={
            <Button size="sm" onClick={clearFilters}>
              {filesWord('clearFilters')}
            </Button>
          }
        />
      );
    }
    if (query.trim() !== '' && entries.length > 0) {
      return (
        <Empty
          icon="search"
          title={filesWord('noResultTitle', { query: query.trim() })}
          body={filesWord('noResultBody')}
          actions={
            <Button size="sm" onClick={() => setQuery('')}>
              {filesWord('clearSearch')}
            </Button>
          }
        />
      );
    }
    if (trash)
      return (
        <Empty
          icon="trash"
          title={filesWord('emptyTrashTitle')}
          body={filesWord('emptyTrashBody')}
        />
      );
    if (folderId !== null) {
      return (
        <Empty
          icon="folder"
          title={filesWord('emptyFolderTitle')}
          body={filesWord('emptyFolderBody')}
          actions={
            canUpload && !uploadBlocked ? (
              <Button
                size="sm"
                variant="primary"
                icon="upload"
                onClick={() => fileInput.current?.click()}
              >
                {filesWord('uploadFiles')}
              </Button>
            ) : null
          }
        />
      );
    }
    return (
      <Empty
        icon="folder"
        title={filesWord('emptyRootTitle')}
        body={filesWord('emptyRootBody')}
        actions={
          canUpload && !uploadBlocked ? (
            <Button
              size="sm"
              variant="primary"
              icon="upload"
              onClick={() => fileInput.current?.click()}
            >
              {filesWord('uploadFiles')}
            </Button>
          ) : null
        }
      />
    );
  }

  const showFolder = (id: string | null): void => {
    setSheet(false);
    setSelected(new Set());
    if (trash) onModeChange?.('files');
    onOpenFolder(id);
  };
  const folderMenu = (id: string, x: number, y: number): void => {
    const folder = folders.find((candidate) => candidate.folder_id === id);
    if (folder === undefined) return;
    setMenuAt({
      x,
      y,
      entry: {
        kind: 'folder',
        id,
        key: itemKey({ kind: 'folder', id }),
        ref: { kind: 'folder', id },
        name: folder.name,
        bytes: 0,
        time: 0,
        folder,
        parentId: folder.parent_folder_id,
      },
    });
  };
  const folderTreeView = (
    <>
      <FolderTree
        folders={folders}
        current={folderId}
        trash={trash}
        onOpen={showFolder}
        onTrash={
          onModeChange === undefined
            ? undefined
            : () => {
                setSheet(false);
                setSelected(new Set());
                onModeChange('trash');
              }
        }
        dropKey={dropKey}
        onMenu={folderMenu}
      />
      {sidebarFooter !== undefined ? (
        <div className="ok-files__side-foot">{sidebarFooter}</div>
      ) : null}
    </>
  );

  const content =
    error !== undefined && error !== null ? (
      <ErrorState
        error={error}
        message={filesWord('errorBody')}
        {...(onRetry !== undefined ? { onRetry } : {})}
      />
    ) : (
      <Listing
        entries={shown}
        loading={files === null}
        view={view}
        label={tableLabel ?? filesWord('title')}
        trash={trash}
        locationOf={locationOf}
        sort={sort}
        onSort={(by) =>
          setSort({ by, direction: sort.by === by && sort.direction === 'asc' ? 'desc' : 'asc' })
        }
        selected={chosen}
        onSelect={selectable ? setSelected : undefined}
        onOpen={open}
        onMenu={(entry, x, y) => setMenuAt({ entry, x, y })}
        onRename={
          onRename !== undefined && !trash
            ? (entry) => setDialog({ kind: 'rename', entry })
            : undefined
        }
        onDelete={
          onDelete !== undefined && !trash
            ? (entry) => askDelete(chosen.size > 0 ? chosenRefs : [entry.ref])
            : undefined
        }
        onUp={
          !trash && folderId !== null
            ? () => showFolder(path[path.length - 2]?.folder_id ?? null)
            : undefined
        }
        thumbnails={thumbnails}
        drag={
          onMove !== undefined && !trash
            ? { onStart: startDrag, onEnd: endDrag, dropKey }
            : undefined
        }
        empty={emptyState()}
      />
    );

  return (
    <section
      className="ok-files"
      aria-label={tableLabel ?? filesWord('title')}
      data-view={view}
      onDragOver={onDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOverlay(false);
          setDropKey(null);
        }
      }}
      onDrop={onDrop}
    >
      <header className="ok-files__head">
        {tree ? (
          <>
            <IconButton
              icon="sidebar"
              size="sm"
              className="ok-files__side-toggle ok-files__side-toggle--wide"
              label={filesWord(sideOpen ? 'hideFolders' : 'showFolders')}
              aria-pressed={sideOpen}
              onClick={() => setSideOpen(!sideOpen)}
            />
            <IconButton
              icon="sidebar"
              size="sm"
              className="ok-files__side-toggle ok-files__side-toggle--narrow"
              label={filesWord('showFolders')}
              aria-haspopup="dialog"
              onClick={() => setSheet(true)}
            />
          </>
        ) : null}
        <nav className="ok-files__path" aria-label={label('breadcrumb')}>
          <ol className="ok-files__crumbs">
            {trash ? null : (
              <li>
                <button
                  type="button"
                  className={cx('ok-files__crumb', dropKey === ROOT_TARGET && 'ok-files__drop')}
                  data-folder-target={ROOT_TARGET}
                  onClick={() => onOpenFolder(null)}
                  aria-current={folderId === null ? 'page' : undefined}
                >
                  {filesWord('allFiles')}
                </button>
              </li>
            )}
            {trash ? (
              <li aria-current="page" className="ok-files__crumb-current">
                {filesWord('trash')}
              </li>
            ) : (
              path.map((folder, index) => {
                const isLast = index === path.length - 1;
                return (
                  <li key={folder.folder_id}>
                    {isLast ? (
                      <span className="ok-files__crumb-current" aria-current="page">
                        {folder.name}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={cx(
                          'ok-files__crumb',
                          dropKey === folder.folder_id && 'ok-files__drop',
                        )}
                        data-folder-target={folder.folder_id}
                        onClick={() => onOpenFolder(folder.folder_id)}
                      >
                        {folder.name}
                      </button>
                    )}
                  </li>
                );
              })
            )}
          </ol>
        </nav>
        <div className="ok-files__actions">
          {trash && onModeChange !== undefined ? (
            <Button size="sm" icon="arrow-left" onClick={() => onModeChange('files')}>
              {filesWord('back')}
            </Button>
          ) : null}
          {onCreateFolder !== undefined && !trash ? (
            <Button size="sm" icon="folder-plus" onClick={() => setDialog({ kind: 'newFolder' })}>
              {filesWord('newFolder')}
            </Button>
          ) : null}
          {canUpload ? (
            <>
              <Button
                size="sm"
                variant="primary"
                icon="upload"
                disabled={uploadBlocked}
                onClick={() => fileInput.current?.click()}
              >
                {filesWord('upload')}
              </Button>
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  upload(Array.from(event.target.files ?? []));
                  event.target.value = '';
                }}
              />
            </>
          ) : null}
        </div>
      </header>

      <div className="ok-files__tools">
        <SearchInput
          className="ok-files__search"
          value={query}
          onChange={setQuery}
          placeholder={filesWord('search')}
          label={filesWord('search')}
        />
        <KindFilterMenu value={kindFilter} onChange={setKindFilter} />
        <DateFilterMenu value={dateRange} onChange={setDateRange} />
        <SortMenu sort={sort} onChange={setSort} />
        {filtered ? (
          <Button size="sm" variant="ghost" icon="close" onClick={clearFilters}>
            {filesWord('clearFilters')}
          </Button>
        ) : null}
        <div className="ok-files__view">
          <Segmented
            size="sm"
            label={filesWord('view')}
            value={view}
            onChange={(next) => setView(next === 'grid' ? 'grid' : 'list')}
            options={[
              { value: 'list', label: filesWord('listView'), icon: 'list' },
              { value: 'grid', label: filesWord('gridView'), icon: 'grid' },
            ]}
          />
        </div>
        {!tree && !trash && onModeChange !== undefined ? (
          <Button size="sm" variant="ghost" icon="trash" onClick={() => onModeChange('trash')}>
            {filesWord('trash')}
          </Button>
        ) : null}
      </div>

      <div className={cx('ok-files__body', tree && sideOpen && 'ok-files__body--side')}>
        {tree && sideOpen ? <aside className="ok-files__side">{folderTreeView}</aside> : null}
        <div className="ok-files__main">
      {uploadBlocked ? <Alert tone="warning">{filesWord('quotaFull')}</Alert> : null}
      {problems.map((problem) => (
        <Alert
          key={problem.id}
          tone="danger"
          {...(onDismissProblem !== undefined
            ? {
                action: (
                  <IconButton
                    icon="close"
                    size="sm"
                    label={label('close')}
                    onClick={() => onDismissProblem(problem.id)}
                  />
                ),
              }
            : {})}
        >
          {filesRefusal(problem.code, problem.name)}
        </Alert>
      ))}
      {notices.length > 0 ? (
        <Alert
          tone="warning"
          action={
            <IconButton
              icon="close"
              size="sm"
              label={label('close')}
              onClick={() => setNotices([])}
            />
          }
        >
          {notices.map((notice) => (
            <p key={notice} className="ok-files__notice">
              {notice}
            </p>
          ))}
        </Alert>
      ) : null}

      <BulkBar count={chosenRefs.length} onClear={() => setSelected(new Set())}>
        {onDownload !== undefined && downloadable ? (
          <Button size="sm" icon="download" onClick={() => downloadChosen()}>
            {filesWord('download')}
          </Button>
        ) : null}
        {onMove !== undefined && !trash ? (
          <Button size="sm" icon="folder" onClick={askMove}>
            {filesWord('move')}
          </Button>
        ) : null}
        {onRestore !== undefined && trash && restorable(chosenRefs).length > 0 ? (
          <Button size="sm" icon="refresh" onClick={restoreChosen}>
            {filesWord('restore')}
          </Button>
        ) : null}
        {onDelete !== undefined && !trash ? (
          <Button size="sm" variant="danger-ghost" icon="trash" onClick={() => askDelete(chosenRefs)}>
            {filesWord('delete')}
          </Button>
        ) : null}
      </BulkBar>

      {content}
        </div>
      </div>
      <Drawer open={sheet} onClose={() => setSheet(false)} title={filesWord('folders')}>
        <div className="ok-files__sheet" onDrop={(event) => event.stopPropagation()}>
          {folderTreeView}
        </div>
      </Drawer>

      {overlay ? (
        <div className="ok-files__overlay" aria-hidden="true">
          <div className="ok-files__overlay-card">
            <Icon name="upload" size={28} />
            <p>{filesWord('dropTitle', { location: here })}</p>
            <span className="ok-muted">{filesWord('dropHint')}</span>
          </div>
        </div>
      ) : null}

      <span className="ok-visually-hidden" role="status" aria-live="polite">
        {announce}
      </span>

      {conflicts.length > 0 ? (
        <UploadConflictDialog
          conflicts={conflicts}
          onResolve={resolve}
          onClose={() => setConflicts([])}
        />
      ) : null}

      {menuAt !== null ? (
        <ActionMenu
          x={menuAt.x}
          y={menuAt.y}
          label={
            several(menuAt.entry) ? label('selected', { count: chosen.size }) : menuAt.entry.name
          }
          items={menuItems(menuAt.entry)}
          onClose={() => setMenuAt(null)}
        />
      ) : null}

      {dialog?.kind === 'newFolder' && onCreateFolder !== undefined ? (
        <NameDialog
          title={filesWord('newFolderTitle')}
          submitLabel={filesWord('nameCreate')}
          taken={siblingNames}
          onClose={() => setDialog(null)}
          onSubmit={(name) => {
            onCreateFolder(name, trash ? null : folderId);
            setDialog(null);
            done(filesWord('announceCreated', { name }));
          }}
        />
      ) : null}
      {dialog?.kind === 'rename' && onRename !== undefined ? (
        <NameDialog
          title={filesWord('renameTitle', { name: dialog.entry.name })}
          initial={dialog.entry.name}
          submitLabel={filesWord('nameSave')}
          taken={entries
            .filter(
              (entry) => entry.key !== dialog.entry.key && entry.parentId === dialog.entry.parentId,
            )
            .map((entry) => entry.name)}
          onClose={() => setDialog(null)}
          onSubmit={(name) => {
            onRename(dialog.entry.ref, name);
            setDialog(null);
            done(filesWord('announceRenamed', { name }));
          }}
        />
      ) : null}
      {dialog?.kind === 'move' && onMove !== undefined ? (
        <MoveDialog
          title={dialog.title}
          items={dialog.items}
          folders={folders}
          files={files ?? []}
          onClose={() => setDialog(null)}
          onMove={(target) => {
            onMove(dialog.items, target);
            setDialog(null);
            setSelected(new Set());
            done(
              filesWord('announceMoved', {
                count: dialog.items.length,
                location:
                  target === null
                    ? filesWord('allFiles')
                    : (folders.find((f) => f.folder_id === target)?.name ?? ''),
              }),
            );
          }}
        />
      ) : null}
      {dialog?.kind === 'delete' && onDelete !== undefined ? (
        <DeleteDialog
          title={dialog.title}
          items={dialog.items}
          blocked={dialog.items.flatMap((item) => {
            if (item.kind !== 'folder') return [];
            const holds =
              folders.some((f) => f.parent_folder_id === item.id && !folderInTrash(f)) ||
              (files ?? []).some((f) => folderOf(f) === item.id && !fileInTrash(f));
            const folder = folders.find((f) => f.folder_id === item.id);
            return holds && folder !== undefined ? [folder] : [];
          })}
          onClose={() => setDialog(null)}
          onDelete={(items) => {
            onDelete(items);
            setDialog(null);
            setSelected(new Set());
            done(filesWord('announceDeleted', { count: items.length }));
          }}
        />
      ) : null}
    </section>
  );
}


/** Delete asks first. The API refuses a folder that holds anything, so those are named and left. */
function DeleteDialog({
  title,
  items,
  blocked,
  onDelete,
  onClose,
}: {
  readonly title: string;
  readonly items: readonly ItemRef[];
  readonly blocked: readonly FolderRecord[];
  readonly onDelete: (items: readonly ItemRef[]) => void;
  readonly onClose: () => void;
}): ReactElement {
  const rest = items.filter(
    (item) => item.kind !== 'folder' || !blocked.some((folder) => folder.folder_id === item.id),
  );
  const why =
    blocked.length === 1
      ? filesWord('folderNotEmptyOne', { name: blocked[0]?.name ?? '' })
      : filesWord('folderNotEmptyMany', { count: blocked.length });
  return (
    <ConfirmDialog
      open
      title={title}
      body={rest.length === 0 ? why : filesWord('deleteBody')}
      confirmLabel={rest.length === 0 ? label('close') : filesWord('deleteConfirm')}
      tone={rest.length === 0 ? 'primary' : 'danger'}
      onClose={onClose}
      onConfirm={() => (rest.length === 0 ? onClose() : onDelete(rest))}
    >
      {blocked.length > 0 && rest.length > 0 ? <Alert tone="warning">{why}</Alert> : null}
    </ConfirmDialog>
  );
}
