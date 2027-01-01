// The Ottili kit — Files: the upload queue. It lists uploads the product runs (with progress, state,
// cancel and retry); it does not upload anything itself. Changes to finished work are announced
// politely, once per upload, not on every progress tick.
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { Button, Icon, IconButton, cx } from '../components.js';
import { formatBytes } from './logic.js';
import { filesWord, type FilesWord } from './labels.js';
import type { UploadItem, UploadState } from './types.js';

const STATE_WORD: Readonly<Record<UploadState, FilesWord>> = {
  waiting: 'stateWaiting',
  uploading: 'stateUploading',
  processing: 'stateProcessing',
  done: 'stateDone',
  failed: 'stateFailed',
  cancelled: 'stateCancelled',
};

const STATE_ICON: Readonly<Record<UploadState, string>> = {
  waiting: 'clock',
  uploading: 'upload',
  processing: 'refresh',
  done: 'check-circle',
  failed: 'x-circle',
  cancelled: 'x-circle',
};

export interface UploadQueueProps {
  readonly uploads: readonly UploadItem[];
  /** Cancel a waiting, uploading or processing upload. */
  readonly onCancel?: ((id: string) => void) | undefined;
  /** Try a failed or cancelled upload again. */
  readonly onRetry?: ((id: string) => void) | undefined;
  /** Take the finished, failed and cancelled uploads off the list. */
  readonly onClear?: (() => void) | undefined;
  /** Whether the panel starts open. */
  readonly defaultOpen?: boolean | undefined;
}

const isActive = (state: UploadState): boolean =>
  state === 'waiting' || state === 'uploading' || state === 'processing';

/** The panel of uploads: how many are running, what is left, and each one's progress. */
export function UploadQueue({
  uploads,
  onCancel,
  onRetry,
  onClear,
  defaultOpen = true,
}: UploadQueueProps): ReactElement | null {
  const [open, setOpen] = useState(defaultOpen);
  const [said, setSaid] = useState('');
  const before = useRef(new Map<string, UploadState>());

  // Announce the transitions to a final state, once each.
  useEffect(() => {
    const previous = before.current;
    const messages: string[] = [];
    for (const upload of uploads) {
      const was = previous.get(upload.id);
      if (was === upload.state) continue;
      if (upload.state === 'done') messages.push(filesWord('announceDone', { name: upload.name }));
      if (upload.state === 'failed')
        messages.push(filesWord('announceFailed', { name: upload.name }));
      if (upload.state === 'cancelled' && was !== undefined)
        messages.push(filesWord('announceCancelled', { name: upload.name }));
    }
    before.current = new Map(uploads.map((upload) => [upload.id, upload.state] as const));
    if (messages.length > 0) setSaid(messages.join(' '));
  }, [uploads]);

  if (uploads.length === 0) return null;

  const running = uploads.filter((upload) => isActive(upload.state)).length;
  const finished = uploads.filter((upload) => upload.state === 'done').length;
  const removable = uploads.some((upload) => !isActive(upload.state));
  const panelId = 'ok-files-uploads-body';

  return (
    <section className="ok-files-uploads" aria-label={filesWord('uploadsTitle')}>
      <header className="ok-files-uploads__head">
        <h2 className="ok-section-title">{filesWord('uploadsTitle')}</h2>
        <span className="ok-files-uploads__summary ok-small ok-muted">
          {running > 0 ? filesWord('uploadsRunning', { count: running }) : null}
          {running > 0 ? ' · ' : null}
          {filesWord('uploadsDone', { done: finished, total: uploads.length })}
        </span>
        <div className="ok-files-uploads__tools">
          {removable && onClear !== undefined ? (
            <Button size="sm" variant="ghost" onClick={onClear}>
              {filesWord('uploadsClear')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            icon={open ? 'chevron-up' : 'chevron-down'}
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
          >
            {open ? filesWord('uploadsHide') : filesWord('uploadsShow')}
          </Button>
        </div>
      </header>

      {open ? (
        <ul id={panelId} className="ok-files-uploads__list">
          {uploads.map((upload) => {
            const percent = Math.round(Math.min(1, Math.max(0, upload.progress ?? 0)) * 100);
            return (
              <li
                key={upload.id}
                className={cx('ok-files-upload', `ok-files-upload--${upload.state}`)}
                data-state={upload.state}
              >
                <span className="ok-files-upload__icon" aria-hidden="true">
                  <Icon name={STATE_ICON[upload.state]} size={16} />
                </span>
                <div className="ok-files-upload__main">
                  <div className="ok-files-upload__row">
                    <span className="ok-files-upload__name ok-truncate">{upload.name}</span>
                    <span className="ok-files-upload__size ok-small ok-muted">
                      {formatBytes(upload.size)}
                    </span>
                  </div>
                  {upload.state === 'uploading' ? (
                    <div
                      className="ok-files-upload__bar"
                      role="progressbar"
                      aria-label={upload.name}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percent}
                    >
                      <span style={{ width: `${percent}%` }} />
                    </div>
                  ) : null}
                  <span className="ok-files-upload__state ok-small">
                    {filesWord(STATE_WORD[upload.state])}
                    {upload.state === 'uploading' ? ` · ${percent} %` : ''}
                    {upload.state === 'failed' && upload.error !== undefined
                      ? ` · ${upload.error}`
                      : ''}
                  </span>
                </div>
                <div className="ok-files-upload__tools">
                  {isActive(upload.state) && onCancel !== undefined ? (
                    <IconButton
                      icon="close"
                      size="sm"
                      label={filesWord('cancelUpload', { name: upload.name })}
                      onClick={() => onCancel(upload.id)}
                    />
                  ) : null}
                  {(upload.state === 'failed' || upload.state === 'cancelled') &&
                  onRetry !== undefined ? (
                    <IconButton
                      icon="refresh"
                      size="sm"
                      label={filesWord('retryUpload', { name: upload.name })}
                      onClick={() => onRetry(upload.id)}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="ok-visually-hidden" aria-live="polite" role="status">
        {said}
      </p>
    </section>
  );
}
