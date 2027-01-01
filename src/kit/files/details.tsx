// The Ottili kit — Files: the details of one file, in a drawer. A preview (an image when a URL is
// given, the type's icon otherwise), what the file is, its version history, and what can be done with
// it. Sharing is a slot: the product puts its own sharing controls there.
import { useId, useRef, useState, type ReactElement, type ReactNode } from 'react';

import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  Icon,
  IconButton,
  KeyValues,
  cx,
} from '../components.js';
import { date, dateTime } from '../format.js';
import { NameDialog } from './dialogs.js';
import {
  canDownload,
  currentVersion,
  fileBytes,
  fileKind,
  fileInTrash,
  formatBytes,
  previewKind,
} from './logic.js';
import { filesWord, type FilesWord } from './labels.js';
import { KIND_ICON, KIND_WORD } from './visuals.js';
import type { FileKind, FileRecord, FileVersion, ScanState } from './types.js';

const SCAN_WORD: Readonly<Record<ScanState, FilesWord>> = {
  clean: 'scanClean',
  infected: 'scanInfected',
  pending: 'scanPending',
  scanning: 'scanScanning',
  failed: 'scanFailed',
  skipped: 'scanSkipped',
};

export interface FileDetailsProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly file: FileRecord | null;
  /** Where the file is, as a path for a person ("Invoices / 2026"). */
  readonly location?: string | undefined;
  /** The name of the person who created it, when the product knows it. */
  readonly ownerName?: string | undefined;
  /** A preview address; an image is shown when the file is an image. */
  readonly previewUrl?: string | undefined;
  /** The names of the other items in the file's folder, so a rename can refuse a duplicate. */
  readonly siblingNames?: readonly string[] | undefined;
  readonly onDownload?: (() => void) | undefined;
  readonly onRename?: ((name: string) => void) | undefined;
  readonly onDelete?: (() => void) | undefined;
  readonly onRestore?: (() => void) | undefined;
  /** Opens the file in the viewer. */
  readonly onPreview?: (() => void) | undefined;
  /**
   * A new version from the device. The product initiates the upload on this file with
   * `base_version: file.current_version ?? 0`.
   */
  readonly onUploadVersion?: ((upload: File) => void) | undefined;
  /** Download one version (`download-url` takes a `version`). */
  readonly onDownloadVersion?: ((version: FileVersion) => void) | undefined;
  /**
   * Make an older version current. The Files API has no route for it: the product reads that
   * version's bytes and uploads them as a new one. Leave it out where the product cannot.
   */
  readonly onRestoreVersion?: ((version: FileVersion) => void) | undefined;
  /** The product's sharing controls. */
  readonly sharing?: ReactNode;
  readonly busy?: boolean | undefined;
}

/** The file's details, its history and what can be done with it. */
export function FileDetails({
  open,
  onClose,
  file,
  location,
  ownerName,
  previewUrl,
  siblingNames = [],
  onDownload,
  onRename,
  onDelete,
  onRestore,
  onPreview,
  onUploadVersion,
  onDownloadVersion,
  onRestoreVersion,
  sharing,
  busy,
}: FileDetailsProps): ReactElement {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoring, setRestoring] = useState<FileVersion | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const historyId = useId();
  const shown = file !== null;
  const trash = file !== null && fileInTrash(file);
  const current = file === null ? undefined : currentVersion(file);
  const kind: FileKind = file === null ? 'other' : fileKind(current?.media_type ?? null, file.name);
  const downloadable = file !== null && canDownload(file);

  const history: readonly FileVersion[] =
    file === null ? [] : [...file.versions].sort((a, b) => b.version - a.version);
  const writable = file !== null && !trash && (file.state === 'available' || file.state === 'draft');

  const footer =
    file === null ? null : (
      <div className="ok-files-details__actions">
        {onPreview !== undefined ? (
          <Button icon="eye" onClick={onPreview}>
            {filesWord('open')}
          </Button>
        ) : null}
        {onDownload !== undefined ? (
          <Button
            variant="primary"
            icon="download"
            disabled={!downloadable || busy === true}
            onClick={onDownload}
          >
            {filesWord('download')}
          </Button>
        ) : null}
        {onRename !== undefined && !trash ? (
          <Button icon="edit" disabled={busy === true} onClick={() => setRenaming(true)}>
            {filesWord('rename')}
          </Button>
        ) : null}
        {onRestore !== undefined && trash ? (
          <Button icon="refresh" disabled={busy === true} onClick={onRestore}>
            {filesWord('restore')}
          </Button>
        ) : null}
        {onDelete !== undefined && !trash ? (
          <Button
            variant="danger-ghost"
            icon="trash"
            disabled={busy === true}
            onClick={() => setDeleting(true)}
          >
            {filesWord('delete')}
          </Button>
        ) : null}
      </div>
    );

  return (
    <Drawer
      open={open && shown}
      onClose={onClose}
      title={file?.name ?? ''}
      subtitle={file === null ? null : filesWord(KIND_WORD[kind])}
      footer={footer}
    >
      {file === null ? null : (
        <div className="ok-files-details">
          {file.state === 'quarantined' ? (
            <Alert tone="danger" title={filesWord('quarantineTitle')}>
              {filesWord('quarantineBody')}
            </Alert>
          ) : file.state === 'draft' ? (
            <Alert tone="info" title={filesWord('stillStored')}>
              {filesWord('processingBody')}
            </Alert>
          ) : null}

          <figure className="ok-files-details__preview">
            {previewUrl !== undefined && kind === 'image' ? (
              <img src={previewUrl} alt={filesWord('previewOf', { name: file.name })} />
            ) : (
              <span className="ok-files-details__icon" aria-hidden="true">
                <Icon name={KIND_ICON[kind]} size={40} />
              </span>
            )}
            {(previewUrl === undefined || kind !== 'image') &&
            (onPreview === undefined ||
              previewKind(current?.media_type, file.name) === 'none') ? (
              <figcaption className="ok-small ok-muted">{filesWord('noPreview')}</figcaption>
            ) : null}
          </figure>

          <KeyValues
            items={[
              {
                label: filesWord('columnType'),
                value: `${filesWord(KIND_WORD[kind])}${current?.media_type !== undefined ? ` · ${current.media_type}` : ''}`,
              },
              { label: filesWord('metaSize'), value: formatBytes(fileBytes(file)) },
              { label: filesWord('metaCreated'), value: date(file.created_at) },
              { label: filesWord('metaChanged'), value: date(file.updated_at ?? file.created_at) },
              ...(ownerName !== undefined
                ? [{ label: filesWord('metaOwner'), value: ownerName }]
                : []),
              { label: filesWord('location'), value: location ?? filesWord('allFiles') },
              ...(file.current_version !== null
                ? [
                    {
                      label: filesWord('metaVersion'),
                      value: filesWord('versionTitle', { version: file.current_version }),
                    },
                  ]
                : []),
            ]}
          />

          <section aria-labelledby={historyId} className="ok-files-details__history">
            <div className="ok-files-details__history-head">
              <h3 id={historyId} className="ok-section-title">
                {filesWord('versions')}
              </h3>
              {onUploadVersion !== undefined && writable ? (
                <>
                  <Button
                    size="sm"
                    icon="upload"
                    disabled={busy === true}
                    onClick={() => picker.current?.click()}
                  >
                    {filesWord('versionUpload')}
                  </Button>
                  <input
                    ref={picker}
                    type="file"
                    hidden
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(event) => {
                      const picked = event.target.files?.[0];
                      if (picked !== undefined) onUploadVersion(picked);
                      event.target.value = '';
                    }}
                  />
                </>
              ) : null}
            </div>
            {history.length === 0 ? (
              <p className="ok-small ok-muted">{filesWord('versionNone')}</p>
            ) : (
              <ol className="ok-files-versions" aria-label={filesWord('versions')}>
                {history.map((version) => {
                  const clean = version.scan.state === 'clean';
                  const isCurrent = version.version === file.current_version;
                  return (
                    <li
                      key={version.version}
                      className={cx(
                        'ok-files-version',
                        isCurrent && 'ok-files-version--current',
                      )}
                    >
                      <span className="ok-files-version__main">
                        <span className="ok-files-version__title">
                          {filesWord('versionTitle', { version: version.version })}
                          {isCurrent ? (
                            <Badge tone="accent">{filesWord('versionCurrent')}</Badge>
                          ) : null}
                        </span>
                        <span className="ok-small ok-muted">
                          <time dateTime={version.created_at}>{dateTime(version.created_at)}</time>
                          {` · ${formatBytes(version.byte_size)}`}
                        </span>
                        <span
                          className={cx(
                            'ok-small',
                            version.scan.state === 'infected' || version.scan.state === 'failed'
                              ? 'ok-files-version__bad'
                              : 'ok-muted',
                          )}
                        >
                          {filesWord(SCAN_WORD[version.scan.state])}
                        </span>
                      </span>
                      <span className="ok-files-version__tools">
                        {onDownloadVersion !== undefined && clean && !trash ? (
                          <IconButton
                            icon="download"
                            size="sm"
                            label={filesWord('versionDownload', { version: version.version })}
                            onClick={() => onDownloadVersion(version)}
                          />
                        ) : null}
                        {onRestoreVersion !== undefined && clean && writable && !isCurrent ? (
                          <IconButton
                            icon="history"
                            size="sm"
                            label={filesWord('versionRestore', { version: version.version })}
                            onClick={() => setRestoring(version)}
                          />
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {sharing !== undefined ? (
            <section className="ok-files-details__sharing">
              <h3 className="ok-section-title">{filesWord('sharing')}</h3>
              {sharing}
            </section>
          ) : null}
        </div>
      )}

      {renaming && file !== null && onRename !== undefined ? (
        <NameDialog
          title={filesWord('renameTitle', { name: file.name })}
          initial={file.name}
          taken={siblingNames}
          submitLabel={filesWord('nameSave')}
          onClose={() => setRenaming(false)}
          onSubmit={(name) => {
            setRenaming(false);
            onRename(name);
          }}
        />
      ) : null}
      {restoring !== null && onRestoreVersion !== undefined ? (
        <ConfirmDialog
          open
          tone="primary"
          title={filesWord('versionRestoreTitle', { version: restoring.version })}
          body={filesWord('versionRestoreBody')}
          confirmLabel={filesWord('restoreShort')}
          onClose={() => setRestoring(null)}
          onConfirm={() => {
            setRestoring(null);
            onRestoreVersion(restoring);
          }}
        />
      ) : null}
      {deleting && file !== null && onDelete !== undefined ? (
        <ConfirmDialog
          open
          title={filesWord('deleteTitle', { name: file.name })}
          body={filesWord('deleteBody')}
          confirmLabel={filesWord('deleteConfirm')}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false);
            onDelete();
          }}
        />
      ) : null}
    </Drawer>
  );
}
