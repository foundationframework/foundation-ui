// The Ottili kit — Files: pick a file from Ottili Files, from any product. `FilePicker` is the
// dialog; `FileAttachField` is the form field that uses it. Both are controlled: the product hands in
// the files and folders and gets the picked records back. Only a file that can be served (available
// and checked clean) can be picked.
import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';

import {
  Button,
  Empty,
  ErrorState,
  Icon,
  IconButton,
  Modal,
  SearchInput,
  Skeleton,
  cx,
} from '../components.js';
import type { ApiError } from '../api.js';
import { label } from '../core.js';
import { date } from '../format.js';
import {
  acceptsFile,
  canDownload,
  fileBytes,
  fileInTrash,
  folderInTrash,
  folderOf,
  folderPath,
  formatBytes,
  matchesQuery,
  sortEntries,
  timeOf,
} from './logic.js';
import { filesWord } from './labels.js';
import type { FileRecord, FolderRecord } from './types.js';
import { FileGlyph, FileStateBadge, recordKind } from './visuals.js';

export interface FilePickerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** The files to choose from (all of them, or the folder's own); `null` while loading. */
  readonly files: readonly FileRecord[] | null;
  readonly folders: readonly FolderRecord[];
  /** The picked records, in the order they were picked. The picker closes itself afterwards. */
  readonly onPick: (files: readonly FileRecord[]) => void;
  readonly multiple?: boolean | undefined;
  /** What may be picked: kinds (`'image'`), media types (`'image/'`) or extensions (`'.pdf'`). */
  readonly accept?: readonly string[] | undefined;
  /** Picked when the dialog opens. */
  readonly initialSelected?: readonly string[] | undefined;
  /** Told when a folder is opened, for a product that loads files folder by folder. */
  readonly onFolderChange?: ((folderId: string | null) => void) | undefined;
  /** Adds "Upload from device"; the product uploads and then lists the new files. */
  readonly onUpload?: ((files: File[], folderId: string | null) => void) | undefined;
  readonly thumbnails?: ((file: FileRecord) => string | undefined) | undefined;
  readonly error?: ApiError | Error | null | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly title?: string | undefined;
  readonly confirmLabel?: string | undefined;
}

export function FilePicker(props: FilePickerProps): ReactElement | null {
  // Every opening starts fresh: the folder, the search and the choice.
  return props.open ? <PickerDialog {...props} /> : null;
}

function PickerDialog({
  onClose,
  files,
  folders,
  onPick,
  multiple = false,
  accept,
  initialSelected = [],
  onFolderChange,
  onUpload,
  thumbnails,
  error,
  onRetry,
  title,
  confirmLabel,
}: FilePickerProps): ReactElement {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<readonly string[]>(initialSelected);
  const upload = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const groupName = useId();
  const searching = query.trim() !== '';

  const usable = (files ?? []).filter(
    (file) => !fileInTrash(file) && acceptsFile(file, accept),
  );
  const shownFiles = sortEntries(
    usable
      .filter((file) =>
        searching ? matchesQuery(file.name, query) : folderOf(file) === folderId,
      )
      .map((file) => ({ kind: 'file' as const, name: file.name, file })),
    'name',
    'asc',
  ).map((entry) => entry.file);
  const shownFolders = folders
    .filter(
      (folder) =>
        !folderInTrash(folder) &&
        (searching ? matchesQuery(folder.name, query) : folder.parent_folder_id === folderId),
    )
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const path = folderPath(folders, folderId);
  const chosen = picked.flatMap((id) => {
    const file = files?.find((candidate) => candidate.file_id === id);
    return file !== undefined && canDownload(file) && !fileInTrash(file) ? [file] : [];
  });

  const moved = useRef(false);
  const show = (id: string | null): void => {
    moved.current = true;
    setFolderId(id);
    setQuery('');
    onFolderChange?.(id);
  };
  // The button that opened the folder is gone; the focus goes to the new list.
  useEffect(() => {
    if (moved.current) list.current?.focus();
  }, [folderId]);

  const choose = (file: FileRecord, on: boolean): void =>
    setPicked(
      multiple
        ? on
          ? [...picked, file.file_id]
          : picked.filter((id) => id !== file.file_id)
        : [file.file_id],
    );
  const confirm = (records: readonly FileRecord[]): void => {
    if (records.length === 0) return;
    onPick(records);
    onClose();
  };

  const locationOf = (file: FileRecord): string => {
    const names = folderPath(folders, folderOf(file)).map((folder) => folder.name);
    return names.length === 0 ? filesWord('allFiles') : names.join(' / ');
  };

  let body: ReactNode;
  if (error !== undefined && error !== null)
    body = (
      <ErrorState
        error={error}
        message={filesWord('errorBody')}
        {...(onRetry !== undefined ? { onRetry } : {})}
      />
    );
  else if (files === null)
    body = (
      <div aria-busy="true" className="ok-files-picker__loading">
        {[72, 56, 64, 48].map((width) => (
          <Skeleton key={width} width={`${width}%`} height={20} />
        ))}
      </div>
    );
  else if (shownFiles.length === 0 && shownFolders.length === 0)
    body = (
      <Empty
        compact
        icon={searching ? 'search' : 'folder'}
        title={
          searching
            ? filesWord('noResultTitle', { query: query.trim() })
            : filesWord('pickerEmpty')
        }
      />
    );
  else
    body = (
      <ul className="ok-files-picker__items" aria-label={filesWord('files')}>
        {shownFolders.map((folder) => (
          <li key={folder.folder_id}>
            <button
              type="button"
              className="ok-files-picker__item"
              onClick={() => show(folder.folder_id)}
            >
              <span className="ok-files-picker__control" aria-hidden="true" />
              <FileGlyph kind="folder" />
              <span className="ok-files-picker__text">
                <span className="ok-files-picker__name">{folder.name}</span>
              </span>
              <Icon name="chevron-right" size={16} />
            </button>
          </li>
        ))}
        {shownFiles.map((file) => {
          const allowed = canDownload(file);
          const on = picked.includes(file.file_id) && allowed;
          const thumb = thumbnails?.(file);
          return (
            <li key={file.file_id}>
              <label
                className={cx(
                  'ok-files-picker__item',
                  on && 'ok-files-picker__item--on',
                  !allowed && 'ok-files-picker__item--off',
                )}
                onDoubleClick={() => {
                  if (allowed && !multiple) confirm([file]);
                }}
              >
                <span className="ok-files-picker__control">
                  <input
                    type={multiple ? 'checkbox' : 'radio'}
                    name={groupName}
                    className="ok-files__check"
                    checked={on}
                    disabled={!allowed}
                    onChange={(event) => choose(file, event.target.checked)}
                  />
                </span>
                {thumb !== undefined ? (
                  <img className="ok-files-picker__thumb" src={thumb} alt="" />
                ) : (
                  <FileGlyph kind={recordKind(file)} />
                )}
                <span className="ok-files-picker__text">
                  <span className="ok-files-picker__name">{file.name}</span>
                  <span className="ok-small ok-muted">
                    {formatBytes(fileBytes(file))} ·{' '}
                    {searching
                      ? locationOf(file)
                      : date(timeOf(file.updated_at ?? file.created_at))}
                  </span>
                </span>
                <FileStateBadge file={file} />
              </label>
            </li>
          );
        })}
      </ul>
    );

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={title ?? filesWord(multiple ? 'pickerTitleMany' : 'pickerTitle')}
      footer={
        <div className="ok-files-picker__foot">
          {onUpload !== undefined ? (
            <>
              <Button icon="upload" onClick={() => upload.current?.click()}>
                {filesWord('pickerUpload')}
              </Button>
              <input
                ref={upload}
                type="file"
                multiple={multiple}
                hidden
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const native = Array.from(event.target.files ?? []);
                  if (native.length > 0) onUpload(native, folderId);
                  event.target.value = '';
                }}
              />
            </>
          ) : null}
          <span className="ok-files-picker__count ok-small ok-muted" aria-live="polite">
            {chosen.length > 0 && multiple ? label('selected', { count: chosen.length }) : ''}
          </span>
          <Button onClick={onClose}>{label('cancel')}</Button>
          <Button variant="primary" disabled={chosen.length === 0} onClick={() => confirm(chosen)}>
            {confirmLabel ?? filesWord('pickerConfirm')}
          </Button>
        </div>
      }
    >
      <div className="ok-files-picker">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={filesWord('search')}
          label={filesWord('search')}
        />
        {searching ? null : (
          <nav aria-label={label('breadcrumb')}>
            <ol className="ok-files__crumbs ok-files-picker__crumbs">
              <li>
                <button
                  type="button"
                  className="ok-files__crumb"
                  aria-current={folderId === null ? 'page' : undefined}
                  onClick={() => show(null)}
                >
                  {filesWord('allFiles')}
                </button>
              </li>
              {path.map((folder) => (
                <li key={folder.folder_id}>
                  <button
                    type="button"
                    className="ok-files__crumb"
                    aria-current={folder.folder_id === folderId ? 'page' : undefined}
                    onClick={() => show(folder.folder_id)}
                  >
                    {folder.name}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div ref={list} className="ok-files-picker__list" tabIndex={-1}>
          {body}
        </div>
      </div>
    </Modal>
  );
}

export interface FileAttachFieldProps
  extends Omit<
    FilePickerProps,
    'open' | 'onClose' | 'onPick' | 'initialSelected' | 'title' | 'confirmLabel'
  > {
  readonly label: string;
  /** The attached files. */
  readonly value: readonly FileRecord[];
  readonly onChange: (next: readonly FileRecord[]) => void;
  readonly hint?: string | undefined;
  /** Why the field is not right, in words. */
  readonly invalid?: string | undefined;
  readonly disabled?: boolean | undefined;
}

export function FileAttachField({
  label: text,
  value,
  onChange,
  hint,
  invalid,
  disabled,
  ...picker
}: FileAttachFieldProps): ReactElement {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const noteId = useId();
  const multiple = picker.multiple === true;
  return (
    <div className="ok-files-attach" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="ok-files-attach__label">
        {text}
      </span>
      {value.length > 0 ? (
        <ul className="ok-files-attach__list">
          {value.map((file) => (
            <li key={file.file_id} className="ok-files-attach__file">
              <FileGlyph kind={recordKind(file)} size="sm" />
              <span className="ok-files-attach__name" title={file.name}>
                {file.name}
              </span>
              <span className="ok-small ok-muted">{formatBytes(fileBytes(file))}</span>
              <FileStateBadge file={file} />
              {disabled === true ? null : (
                <IconButton
                  icon="close"
                  size="sm"
                  label={filesWord('attachRemove', { name: file.name })}
                  onClick={() => onChange(value.filter((other) => other.file_id !== file.file_id))}
                />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button
          size="sm"
          icon="paperclip"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-describedby={hint !== undefined || invalid !== undefined ? noteId : undefined}
          onClick={() => setOpen(true)}
        >
          {filesWord(
            value.length === 0 ? 'attach' : multiple ? 'attachMore' : 'attachReplace',
          )}
        </Button>
      </div>
      {invalid !== undefined ? (
        <p id={noteId} className="ok-small ok-files-attach__error">
          {invalid}
        </p>
      ) : hint !== undefined ? (
        <p id={noteId} className="ok-small ok-muted ok-files-attach__hint">
          {hint}
        </p>
      ) : null}
      <FilePicker
        {...picker}
        open={open}
        onClose={() => setOpen(false)}
        initialSelected={value.map((file) => file.file_id)}
        onPick={onChange}
      />
    </div>
  );
}
