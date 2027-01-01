// The Ottili kit — Files: the full-screen viewer. Images, video and audio from a URL, PDF in the
// browser's own viewer, text and Markdown from text, and words plus a download for everything else.
// Previous and next by button, arrow key, Home/End and swipe. It fetches nothing: the product hands
// it each file's content (`contentFor`) and is asked for it (`onRequestContent`).
import {
  cloneElement,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';

import { Button, Icon, IconButton, cx } from '../components.js';
import { label } from '../core.js';
import { Markdown } from '../content.js';
import { useExit } from '../motion.js';
import { Spinner } from '../patterns.js';
import { canDownload, currentVersion, fileBytes, formatBytes, previewKind } from './logic.js';
import { filesWord } from './labels.js';
import type { FileRecord } from './types.js';
import { FileGlyph, FileStateBadge, KIND_WORD, recordKind } from './visuals.js';

/** What the product knows about a file's bytes. `url` for media and PDF, `text` for text. */
export type FileContent =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly url?: string | undefined; readonly text?: string | undefined }
  | { readonly state: 'error'; readonly message?: string | undefined };

/** Longer texts are cut: a viewer is for reading, not for a million lines. */
const MAX_TEXT = 200_000;
const SWIPE_PX = 60;

export interface FileViewerProps {
  /** The files to page through, in the order shown. */
  readonly files: readonly FileRecord[];
  /** The file shown; `null` (or an id not in `files`) closes the viewer. */
  readonly fileId: string | null;
  readonly onShow: (fileId: string) => void;
  readonly onClose: () => void;
  readonly contentFor?: ((file: FileRecord) => FileContent | undefined) | undefined;
  /** Asked once for each shown file that has no content yet. */
  readonly onRequestContent?: ((file: FileRecord) => void) | undefined;
  readonly onDownload?: ((file: FileRecord) => void) | undefined;
  readonly onDetails?: ((file: FileRecord) => void) | undefined;
}

export function FileViewer({
  files,
  fileId,
  onShow,
  onClose,
  contentFor,
  onRequestContent,
  onDownload,
  onDetails,
}: FileViewerProps): ReactElement | null {
  const index = files.findIndex((file) => file.file_id === fileId);
  const file = index < 0 ? null : (files[index] as FileRecord);
  const open = file !== null;
  const root = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const [source, setSource] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const content = file === null ? undefined : contentFor?.(file);
  const servable = file !== null && canDownload(file);
  const kind = file === null ? 'none' : previewKind(currentVersion(file)?.media_type, file.name);
  const wanted = servable && kind !== 'none' && content === undefined;

  useEffect(() => {
    if (wanted && file !== null) onRequestContent?.(file);
  }, [wanted, fileId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setZoomed(false);
    setSource(false);
  }, [fileId]);

  // Focus moves into the viewer and comes back to where it was.
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    root.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.({ preventScroll: true });
    };
  }, [open]);

  // Paging can remove the focused button; the focus stays in the viewer.
  useEffect(() => {
    if (open && root.current !== null && !root.current.contains(document.activeElement))
      root.current.focus();
  }, [open, fileId]);

  const go = (to: number): void => {
    const next = files[to];
    if (next !== undefined && to !== index) onShow(next.file_id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    // A dialog opened from here is another DOM tree: its keys are its own.
    if (!event.currentTarget.contains(event.target as Node)) return;
    const target = event.target as HTMLElement;
    const busy = target.closest('video, audio, input, textarea, select, .ok-files-viewer__text');
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === 'Tab') {
      const items = [
        ...event.currentTarget.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], video, audio, iframe, [tabindex="0"]',
        ),
      ];
      const first = items[0];
      const last = items[items.length - 1];
      if (first === undefined || last === undefined) return;
      if (event.shiftKey && (document.activeElement === first || target === event.currentTarget)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    } else if (busy !== null) return;
    else if (event.key === 'ArrowLeft') go(index - 1);
    else if (event.key === 'ArrowRight') go(index + 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(files.length - 1);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    // A player's own slider is not a swipe.
    const scrolls = (event.target as Element).closest('video, audio');
    swipe.current =
      event.pointerType === 'touch' && !zoomed && scrolls === null
        ? { x: event.clientX, y: event.clientY }
        : null;
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    const from = swipe.current;
    swipe.current = null;
    if (from === null) return;
    const dx = event.clientX - from.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(event.clientY - from.y) * 1.5) return;
    go(dx < 0 ? index + 1 : index - 1);
  };

  const fallback = (title: string, body: string, extra?: ReactElement): ReactElement => (
    <div className="ok-files-viewer__fallback">
      <FileGlyph kind={file === null ? 'other' : recordKind(file)} size="lg" />
      <h3>{title}</h3>
      <p>{body}</p>
      <div className="ok-files-viewer__fallback-actions">
        {extra}
        {file !== null && onDownload !== undefined && canDownload(file) ? (
          <Button variant="primary" icon="download" onClick={() => onDownload(file)}>
            {filesWord('download')}
          </Button>
        ) : null}
      </div>
    </div>
  );

  const stage = (): ReactElement => {
    if (file === null) return <></>;
    if (!servable) {
      if (file.state === 'quarantined')
        return fallback(filesWord('quarantineTitle'), filesWord('quarantineBody'));
      if (file.state === 'deleted' || file.state === 'purged')
        return fallback(filesWord('inTrashTitle'), filesWord('inTrashBody'));
      return fallback(filesWord('checkingBadge'), filesWord('notServableBody'));
    }
    if (kind === 'none') return fallback(filesWord('noPreviewTitle'), filesWord('noPreview'));
    if (content === undefined && onRequestContent === undefined)
      return fallback(filesWord('noPreviewTitle'), filesWord('noPreview'));
    if (content === undefined || content.state === 'loading')
      return (
        <div className="ok-files-viewer__fallback">
          <Spinner size={28} label={filesWord('loadingPreview')} />
        </div>
      );
    if (content.state === 'error')
      return fallback(
        filesWord('previewFailed'),
        content.message ?? filesWord('noPreview'),
        onRequestContent === undefined ? undefined : (
          <Button icon="refresh" onClick={() => onRequestContent(file)}>
            {label('retry')}
          </Button>
        ),
      );
    const { url, text } = content;
    const alt = filesWord('previewOf', { name: file.name });
    if (kind === 'image' && url !== undefined)
      return (
        <button
          type="button"
          className={cx('ok-files-viewer__image', zoomed && 'ok-files-viewer__image--zoomed')}
          aria-label={filesWord(zoomed ? 'zoomOut' : 'zoomIn')}
          aria-pressed={zoomed}
          onClick={() => setZoomed(!zoomed)}
        >
          <img src={url} alt={alt} draggable={false} />
        </button>
      );
    if (kind === 'video' && url !== undefined)
      return <video className="ok-files-viewer__video" src={url} controls aria-label={alt} />;
    if (kind === 'audio' && url !== undefined)
      return <audio className="ok-files-viewer__audio" src={url} controls aria-label={alt} />;
    if (kind === 'pdf' && url !== undefined) {
      // A browser without its own PDF viewer (most phones) would show an empty frame.
      if (typeof navigator !== 'undefined' && navigator.pdfViewerEnabled === false)
        return fallback(
          filesWord('pdfTitle'),
          filesWord('pdfBody'),
          <a className="ok-btn" href={url} target="_blank" rel="noreferrer noopener">
            <Icon name="external" size={16} />
            {filesWord('openNewTab')}
          </a>,
        );
      return <iframe className="ok-files-viewer__frame" src={url} title={alt} />;
    }
    if ((kind === 'markdown' || kind === 'text') && text !== undefined) {
      const cut = text.length > MAX_TEXT;
      const shown = cut ? text.slice(0, MAX_TEXT) : text;
      return (
        <div className="ok-files-viewer__text" tabIndex={0} role="document" aria-label={alt}>
          <div className="ok-files-viewer__paper">
            {kind === 'markdown' && !source ? (
              <Markdown source={shown} />
            ) : (
              <pre>{shown}</pre>
            )}
            {cut ? <p className="ok-muted ok-small">{filesWord('textCut')}</p> : null}
          </div>
        </div>
      );
    }
    return fallback(filesWord('noPreviewTitle'), filesWord('noPreview'));
  };

  const version = file === null ? undefined : currentVersion(file);
  const { view, leaving } = useExit(
    open,
    root,
    file === null ? null : (
      <div
        ref={root}
        className="ok-files-viewer"
        role="dialog"
        aria-modal="true"
        aria-label={filesWord('previewOf', { name: file.name })}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <header className="ok-files-viewer__head">
          <FileGlyph kind={recordKind(file)} />
          <div className="ok-files-viewer__title">
            <h2 title={file.name}>{file.name}</h2>
            <p>
              {filesWord(KIND_WORD[recordKind(file)])}
              {version === undefined ? '' : ` · ${formatBytes(fileBytes(file))}`}
              <FileStateBadge file={file} />
            </p>
          </div>
          <span className="ok-files-viewer__count" aria-live="polite">
            {filesWord('position', { at: index + 1, total: files.length })}
          </span>
          <div className="ok-files-viewer__actions">
            {kind === 'markdown' && content?.state === 'ready' ? (
              <IconButton
                icon="code"
                label={filesWord('showSource')}
                aria-pressed={source}
                onClick={() => setSource(!source)}
              />
            ) : null}
            {onDetails !== undefined ? (
              <IconButton icon="info" label={filesWord('details')} onClick={() => onDetails(file)} />
            ) : null}
            {onDownload !== undefined ? (
              <IconButton
                icon="download"
                label={filesWord('download')}
                disabled={!servable}
                onClick={() => onDownload(file)}
              />
            ) : null}
            <IconButton icon="close" label={label('close')} onClick={onClose} />
          </div>
        </header>
        <div
          className="ok-files-viewer__stage"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            swipe.current = null;
          }}
        >
          <div className="ok-files-viewer__content" key={file.file_id}>
            {stage()}
          </div>
        </div>
        {files.length > 1 ? (
          <nav className="ok-files-viewer__pager" aria-label={filesWord('pager')}>
            <IconButton
              icon="chevron-left"
              className="ok-files-viewer__prev"
              label={filesWord('previousFile')}
              disabled={index <= 0}
              onClick={() => go(index - 1)}
            />
            <IconButton
              icon="chevron-right"
              className="ok-files-viewer__next"
              label={filesWord('nextFile')}
              disabled={index >= files.length - 1}
              onClick={() => go(index + 1)}
            />
          </nav>
        ) : null}
      </div>
    ),
  );
  if (view === null) return null;
  return createPortal(
    cloneElement(view as ReactElement<{ 'data-leaving'?: string | undefined }>, {
      'data-leaving': leaving ? '' : undefined,
    }),
    document.body,
  );
}
