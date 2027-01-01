'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./upload"
//
// The accessible multipart / resumable upload surface (SoT §25.2, §47.3; Blueprint ch. 42, 56).
//
// Ported from v1's `packages/foundation/ui/src/upload/` (types.ts, UploadDropzone.tsx,
// UploadList.tsx, UploadWidget.tsx). v1 was four files; this repo consolidates upload into one
// module the way the rest of `foundation-ui` consolidates per-surface files, and adapts v1's JSX
// + `ott-*` classes to this repo's `createElement` + `ottili-*` + i18n-via-`useUi()` conventions.
// The behaviour contract is unchanged: a real drop-zone button (keyboard reachable, opens the
// picker on Enter/Space) per ch. 56's "drag/drop always has a keyboard equivalent", a
// roving-tabindex upload list with ARIA live regions, and a widget that owns the per-file
// lifecycle against a host-supplied `UploadHandler`.
//
// The one deliberate change beyond the port: upload *progress/error* states are presented through
// this repo's `FeatureStateView`/`LoadingLayout` (TASK-0010) instead of a bespoke progress
// chrome, while per-file rows keep their WAI-ARIA `role="progressbar"` (still required per row).

import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent as ReactChangeEvent,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from 'react';
import { classNames as cx } from './primitives.js';
import { useUi } from './theme.js';
import { FeatureStateView, LoadingLayout } from './states.js';

export const MODULE_ID = 'ottili.foundation.ui/upload' as const;

/** The lifecycle of a single file in the widget's queue. */
export type UploadStatus = 'queued' | 'uploading' | 'paused' | 'failed' | 'done' | 'canceled';

/** One row the upload list renders. */
export interface UploadItem {
  readonly id: string;
  readonly name: string;
  readonly sizeBytes?: number;
  readonly status: UploadStatus;
  /** 0–100, mirrors a `role="progressbar"` value. */
  readonly progress: number;
  readonly error?: string;
  /** Whether this item may pause / resume / retry (a resumable backend is in play). */
  readonly resumable?: boolean;
}

/** The transport contract a host `UploadHandler` receives for one file. */
export interface UploadProgressContext {
  readonly signal: AbortSignal;
  readonly onProgress: (loadedBytes: number, totalBytes: number | null) => void;
}

/**
 * A host-supplied executor for one file. The widget owns the lifecycle (queue, pause, retry,
 * remove, cancel) and calls this per file; a product wires it to its real upload transport.
 */
export type UploadHandler = (file: File, context: UploadProgressContext) => Promise<void>;

/**
 * The catalogue key (not the English word) displayed for each status, so the list is translated
 * through `translate()` exactly like every other string in this package.
 */
export const UPLOAD_STATUS_LABEL: Readonly<Record<UploadStatus, string>> = Object.freeze({
  queued: 'foundation.upload.status.queued',
  uploading: 'foundation.upload.status.uploading',
  paused: 'foundation.upload.status.paused',
  failed: 'foundation.upload.status.failed',
  done: 'foundation.upload.status.done',
  canceled: 'foundation.upload.status.canceled',
});

/**
 * UploadDropzone — SoT §25.2, §47.3, upload-accessibility contract.
 *
 * The drop zone is a *real* button (keyboard reachable, opens the picker on Enter/Space) with a
 * visually-hidden, labelled file input beside it — the contract requires both "the drop zone is
 * a real button" and "the file input is labelled". Drag-and-drop is an enhancement: it never
 * replaces the keyboard path, so a screen-reader or keyboard-only user has an equivalent action.
 *
 * Ported from v1 `upload/UploadDropzone.tsx`; changed to this repo's Button/`ottili-*`/i18n
 * conventions (v1 used a raw `ott-button` class and literal English copy), and the label is
 * associated with both the real button and the labelled hidden picker it opens.
 */
export interface UploadDropzoneProps {
  readonly id: string;
  readonly labelKey?: string;
  readonly hintKey?: string;
  readonly multiple?: boolean;
  /** `accept` attribute forwarded to the file input. */
  readonly accept?: string | undefined;
  readonly disabled?: boolean;
  /** Whether the backend supports resumable (pause/resume/retry) uploads. */
  readonly resumable?: boolean;
  /** Called with the picked or dropped files. */
  readonly onFiles: (files: File[]) => void;
}

export function UploadDropzone(props: UploadDropzoneProps): ReactElement {
  const { translate } = useUi();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const label = translate(props.labelKey ?? 'foundation.upload.dropzone_label');
  const hintId = `${props.id}-hint`;

  const emit = (list: FileList | null): void => {
    if (!list || list.length === 0) return;
    props.onFiles(Array.from(list));
  };

  const openPicker = (): void => inputRef.current?.click();

  return createElement(
    'div',
    {
      className: cx(
        'ottili-upload-dropzone',
        dragging && 'ottili-upload-dropzone--active',
        props.disabled === true && 'ottili-upload-dropzone--disabled',
      ),
      'data-ottili-dropzone': 'true',
      onDragOver: (event: ReactDragEvent<HTMLDivElement>): void => {
        if (props.disabled === true) return;
        event.preventDefault();
        setDragging(true);
      },
      onDragLeave: (): void => setDragging(false),
      onDrop: (event: ReactDragEvent<HTMLDivElement>): void => {
        event.preventDefault();
        setDragging(false);
        if (props.disabled === true) return;
        emit(event.dataTransfer.files);
      },
    },
    createElement(
      'button',
      {
        type: 'button',
        id: props.id,
        className: 'ottili-button ottili-button--primary ottili-upload-dropzone__button',
        disabled: props.disabled === true,
        onClick: openPicker,
        'aria-describedby': hintId,
      },
      label,
    ),
    // Visually hidden but labelled and not aria-hidden: the button is the keyboard entry point
    // and opens this picker, satisfying both contract clauses without a second, invisible tab
    // stop a screen-reader user would have to discover. `tabIndex={-1}` keeps the hidden input
    // itself out of the tab order while the real button is the tab stop.
    createElement('input', {
      ref: (node: HTMLInputElement | null): void => {
        inputRef.current = node;
      },
      id: `${props.id}-picker`,
      type: 'file',
      multiple: props.multiple === true,
      accept: props.accept,
      className: 'ottili-visually-hidden ottili-upload-dropzone__input',
      tabIndex: -1,
      'aria-label': `${label} (${translate('foundation.upload.picker_label')})`,
      onChange: (event: ReactChangeEvent<HTMLInputElement>): void => {
        emit(event.target.files);
        // Reset so choosing the same file again re-fires `onChange` on a later selection.
        event.target.value = '';
      },
    }),
    createElement(
      'p',
      { id: hintId, className: 'ottili-upload-dropzone__hint' },
      translate(props.hintKey ?? 'foundation.upload.dropzone_hint'),
      props.resumable === true
        ? createElement(
            'span',
            { className: 'ottili-upload-dropzone__resumable' },
            ` ${translate('foundation.upload.resumable_hint')}`,
          )
        : null,
    ),
  );
}

export interface UploadListProps {
  readonly id: string;
  readonly items: readonly UploadItem[];
  /** Whether pause/resume/retry are offered (resumable backend). */
  readonly resumable?: boolean;
  /** Visible-row cap before the "+N more" summary appears. */
  readonly highDensityThreshold?: number;
  readonly onTogglePause?: (id: string) => void;
  readonly onRetry?: (id: string) => void;
  readonly onRemove?: (id: string) => void;
  readonly onCancel?: (id: string) => void;
}

/**
 * UploadList — SoT §25.2, upload-accessibility contract.
 *
 * Renders the in-flight uploads as an ARIA `list` of `listitem` rows with a roving tabindex:
 * exactly one row is in the tab order, and Arrow/Home/End move focus between rows (wrapping),
 * Space pauses/resumes, Enter retries a failed upload, Delete removes, Escape cancels. Each row
 * exposes an accessible name of "filename, status" and a `progressbar` with aria-value*. Two live
 * regions announce progress (polite) and failures (assertive). Above the high-density threshold
 * the list caps visible rows and offers a "+N more uploads" summary that expands on demand.
 *
 * Ported from v1 `upload/UploadList.tsx`; row actions are text-labelled buttons with catalogue
 * keys (v1 used `IconButton` with text glyphs) so each control's accessible name is explicit.
 */
export function UploadList(props: UploadListProps): ReactElement {
  const { translate } = useUi();
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);

  const overflow = Math.max(0, props.items.length - (props.highDensityThreshold ?? 12));
  const visible =
    expanded || overflow === 0 ? props.items : props.items.slice(0, props.highDensityThreshold ?? 12);
  const safeFocused = Math.min(focusedIndex, Math.max(0, visible.length - 1));

  // Announced status transitions through the live regions (progress polite, errors assertive).
  const prevStatus = useRef<Map<string, UploadStatus>>(new Map());
  const [polite, setPolite] = useState('');
  const [assertive, setAssertive] = useState('');

  useEffect(() => {
    for (const item of props.items) {
      const before = prevStatus.current.get(item.id);
      if (before === item.status) continue;
      if (item.status === 'done') setPolite(translate('foundation.upload.complete', { name: item.name }));
      else if (item.status === 'failed')
        setAssertive(
          `${translate('foundation.upload.failed', { name: item.name })}${item.error ? ` ${item.error}` : ''}`,
        );
      else if (item.status === 'paused') setPolite(translate('foundation.upload.paused', { name: item.name }));
      else if (item.status === 'uploading' && before === 'paused')
        setPolite(translate('foundation.upload.resumed', { name: item.name }));
      else if (item.status === 'canceled') setPolite(translate('foundation.upload.canceled', { name: item.name }));
      prevStatus.current.set(item.id, item.status);
    }
    // Drop remembered statuses for rows that no longer exist.
    const ids = new Set(props.items.map((item) => item.id));
    for (const key of [...prevStatus.current.keys()]) {
      if (!ids.has(key)) prevStatus.current.delete(key);
    }
  }, [props.items, translate]);

  const moveFocus = (next: number): void => {
    const count = visible.length;
    if (count === 0) return;
    const wrapped = ((next % count) + count) % count;
    setFocusedIndex(wrapped);
    rowRefs.current[wrapped]?.focus();
  };

  // Acts on the row that actually received the key, not on the last-tracked index.
  const onRowKeyDown = (event: ReactKeyboardEvent<HTMLLIElement>, id: string): void => {
    const count = visible.length;
    if (count === 0) return;
    const currentIndex = visible.findIndex((entries) => entries.id === id);
    const item = visible[currentIndex];
    if (!item) return;
    const onRow = event.target === event.currentTarget;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveFocus(currentIndex + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveFocus(currentIndex - 1);
        break;
      case 'Home':
        event.preventDefault();
        moveFocus(0);
        break;
      case 'End':
        event.preventDefault();
        moveFocus(count - 1);
        break;
      case ' ':
      case 'Spacebar':
        if (
          onRow &&
          props.resumable === true &&
          (item.status === 'uploading' || item.status === 'paused')
        ) {
          event.preventDefault();
          props.onTogglePause?.(item.id);
        }
        break;
      case 'Enter':
        if (onRow && props.resumable === true && item.status === 'failed') {
          event.preventDefault();
          props.onRetry?.(item.id);
        }
        break;
      case 'Delete':
      case 'Backspace':
        if (onRow) {
          event.preventDefault();
          props.onRemove?.(item.id);
        }
        break;
      case 'Escape':
        if (onRow) {
          event.preventDefault();
          props.onCancel?.(item.id);
        }
        break;
    }
  };

  if (props.items.length === 0) {
    return createElement(
      'p',
      { className: 'ottili-upload-list__empty', 'data-empty': 'true' },
      translate('foundation.upload.empty'),
    );
  }

  return createElement(
    'div',
    {
      className: cx('ottili-upload-list', overflow > 0 && 'ottili-upload-list--dense'),
      'data-upload-list': props.id,
    },
    createElement(
      'div',
      { className: 'ottili-visually-hidden', 'aria-live': 'polite', 'data-testid': 'upload-progress-live' },
      polite,
    ),
    createElement(
      'div',
      { className: 'ottili-visually-hidden', 'aria-live': 'assertive', 'data-testid': 'upload-errors-live' },
      assertive,
    ),
    createElement(
      'ul',
      { className: 'ottili-upload-list__items', role: 'list', 'aria-label': translate('foundation.upload.list_label') },
      ...visible.map((item, index) => {
        const statusLabel = translate(UPLOAD_STATUS_LABEL[item.status]);
        return createElement(
          'li',
          {
            key: item.id,
            ref: (node: HTMLLIElement | null): void => {
              rowRefs.current[index] = node;
            },
            role: 'listitem',
            tabIndex: index === safeFocused ? 0 : -1,
            className: 'ottili-upload-row',
            'data-status': item.status,
            'data-upload-item': item.id,
            'aria-label': `${item.name}, ${statusLabel}${item.error ? `, ${item.error}` : ''}`,
            onKeyDown: (event: ReactKeyboardEvent<HTMLLIElement>): void => onRowKeyDown(event, item.id),
          },
          createElement('span', { className: 'ottili-upload-row__name' }, item.name),
          createElement('span', { className: 'ottili-upload-row__status' }, statusLabel),
          createElement(
            'div',
            {
              className: 'ottili-upload-row__progress',
              role: 'progressbar',
              'aria-valuemin': 0,
              'aria-valuemax': 100,
              'aria-valuenow': Math.round(item.progress),
              'aria-label': `${translate('foundation.upload.progress_label')} ${item.name}`,
            },
            createElement('span', {
              className: 'ottili-upload-row__progress-fill',
              style: { width: `${item.progress}%` },
              'aria-hidden': 'true',
            }),
            createElement(
              'span',
              { className: 'ottili-upload-row__progress-text' },
              `${Math.round(item.progress)}%`,
            ),
          ),
          createElement(
            'span',
            { className: 'ottili-upload-row__actions' },
            ...rowActions(translate, item, props),
          ),
        );
      }),
    ),
    overflow > 0 && !expanded
      ? createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-button ottili-button--ghost ottili-upload-list__more',
            onClick: (): void => setExpanded(true),
            'data-upload-more': 'true',
          },
          `+${overflow} ${translate('foundation.upload.more')}`,
        )
      : null,
  );
}

function rowActions(
  translate: (key: string, values?: Readonly<Record<string, string | number>>) => string,
  item: UploadItem,
  props: UploadListProps,
): ReactElement[] {
  const buttons: ReactElement[] = [];
  const canToggle = props.resumable === true && (item.status === 'uploading' || item.status === 'paused');
  const canRetry = props.resumable === true && item.status === 'failed';

  if (canToggle) {
    buttons.push(
      createElement(
        'button',
        {
          type: 'button',
          key: 'toggle',
          className: 'ottili-upload-row__action',
          'aria-label': translate('foundation.upload.toggle_pause', { name: item.name }),
          onClick: (): void => props.onTogglePause?.(item.id),
        },
        item.status === 'paused' ? translate('foundation.upload.resume') : translate('foundation.upload.pause'),
      ),
    );
  }
  if (canRetry) {
    buttons.push(
      createElement(
        'button',
        {
          type: 'button',
          key: 'retry',
          className: 'ottili-upload-row__action',
          'aria-label': translate('foundation.upload.retry_label', { name: item.name }),
          onClick: (): void => props.onRetry?.(item.id),
        },
        translate('foundation.upload.retry'),
      ),
    );
  }
  buttons.push(
    createElement(
      'button',
      {
        type: 'button',
        key: 'remove',
        className: 'ottili-upload-row__action',
        'aria-label': translate('foundation.upload.remove', { name: item.name }),
        onClick: (): void => props.onRemove?.(item.id),
      },
      translate('foundation.upload.remove_short'),
    ),
  );
  return buttons;
}

/**
 * UploadWidget — SoT §25.2, upload-accessibility contract.
 *
 * The self-contained multipart / resumable upload surface: a drop zone plus the accessible
 * upload list. It owns the per-file lifecycle (queue → uploading → paused/failed/done) and, when
 * the host supplies `onUploadFile`, drives each file through it with progress and an
 * AbortController for pause and cancel. Without a handler it runs in preview mode (files are
 * captured and shown as "Queued") so the accessible surface exists even before a transport is
 * wired in.
 *
 * The aggregate presentation is routed through `FeatureStateView`/`LoadingLayout` (TASK-0010)
 * instead of bespoke progress chrome: while a batch uploads a compact loading state shows the
 * overall percent, on failure the shared `failed` panel (an assertive `role="alert"`) offers
 * retry of the failed rows, and when idle or complete the surface carries `data-upload-surface-state="ready"`.
 * The drop zone and list stay on screen in every state so per-file actions (pause/retry/remove)
 * remain reachable. Ported from v1 `upload/UploadWidget.tsx`.
 */
export interface UploadWidgetProps {
  readonly id: string;
  readonly resumable?: boolean;
  readonly multiple?: boolean;
  /** `accept` attribute forwarded to the file input. */
  readonly accept?: string | undefined;
  readonly disabled?: boolean;
  /** Host executor for one file; omitted → preview mode (items stay "Queued"). */
  readonly onUploadFile?: UploadHandler;
  /** Visible-row cap before the "+N more" summary appears. */
  readonly highDensityThreshold?: number;
}

export function UploadWidget(props: UploadWidgetProps): ReactElement {
  const { translate } = useUi();
  const [items, setItems] = useState<readonly UploadItem[]>([]);
  const files = useRef<Map<string, File>>(new Map());
  const controllers = useRef<Map<string, AbortController>>(new Map());

  const patch = useCallback((id: string, changes: Partial<UploadItem>): void => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }, []);

  const runUpload = useCallback(
    async (item: UploadItem): Promise<void> => {
      const file = files.current.get(item.id);
      if (!file || !props.onUploadFile) {
        if (!props.onUploadFile) patch(item.id, { status: 'queued' });
        return;
      }
      const controller = new AbortController();
      controllers.current.set(item.id, controller);
      patch(item.id, { status: 'uploading', progress: 0 });
      try {
        await props.onUploadFile(file, {
          signal: controller.signal,
          onProgress: (loaded, total): void => {
            const percent = total ? Math.round((loaded / total) * 100) : 0;
            patch(item.id, { progress: percent });
          },
        });
        patch(item.id, { status: 'done', progress: 100 });
      } catch (error) {
        if (controller.signal.aborted) return; // pause / cancel handled by the caller
        patch(item.id, {
          status: 'failed',
          error: error instanceof Error ? error.message : translate('foundation.upload.generic_error'),
        });
      } finally {
        controllers.current.delete(item.id);
      }
    },
    [patch, props.onUploadFile, translate],
  );

  const addFiles = useCallback(
    (picked: File[]): void => {
      const created: readonly UploadItem[] = picked.map((file) => {
        const id = `${props.id}-${Math.random().toString(36).slice(2)}`;
        files.current.set(id, file);
        return {
          id,
          name: file.name,
          sizeBytes: file.size,
          status: props.onUploadFile ? 'uploading' : 'queued',
          progress: 0,
          resumable: props.resumable ?? true,
        };
      });
      setItems((prev) => [...prev, ...created]);
      if (props.onUploadFile) created.forEach((item) => void runUpload(item));
    },
    [props.id, props.onUploadFile, props.resumable, runUpload],
  );

  const handleTogglePause = useCallback(
    (id: string): void => {
      const item = items.find((entry) => entry.id === id);
      if (!item) return;
      if (item.status === 'uploading') {
        controllers.current.get(id)?.abort();
        patch(id, { status: 'paused' });
      } else if (item.status === 'paused') {
        patch(id, { status: 'uploading', progress: 0 });
        void runUpload({ ...item, status: 'paused' });
      }
    },
    [items, patch, runUpload],
  );

  const drop = useCallback((id: string): void => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    files.current.delete(id);
    setItems((prev) => prev.filter((entry) => entry.id !== id));
  }, []);

  const nowLoading = items.some((item) => item.status === 'uploading');
  const failedIds = items.filter((item) => item.status === 'failed').map((item) => item.id);
  const overallPercent =
    items.length === 0
      ? 0
      : Math.round(items.reduce((sum, item) => sum + item.progress, 0) / items.length);

  const retryFailed = useCallback((): void => {
    failedIds.forEach((id) => {
      const item = items.find((entry) => entry.id === id);
      if (item) void runUpload({ ...item, status: 'failed' });
    });
  }, [failedIds, items, runUpload]);

  const working = createElement(
    'div',
    { className: 'ottili-upload', role: 'group', 'aria-label': translate('foundation.upload.group_label') },
    createElement(UploadDropzone, {
      id: `${props.id}-dropzone`,
      resumable: props.resumable ?? true,
      multiple: props.multiple !== false,
      accept: props.accept,
      disabled: props.disabled === true,
      onFiles: addFiles,
    }),
    createElement(UploadList, {
      id: `${props.id}-list`,
      items,
      resumable: props.resumable ?? true,
      highDensityThreshold: props.highDensityThreshold ?? 12,
      onTogglePause: handleTogglePause,
      onRetry: (id: string): void => {
        const item = items.find((entry) => entry.id === id);
        if (item) void runUpload({ ...item, status: 'failed' });
      },
      onRemove: drop,
      onCancel: drop,
    }),
  );

  // The aggregate progress/error presentation, driven by the same `FeatureState` vocabulary the
  // rest of the package uses (TASK-0010 / ch. 42) rather than bespoke chrome. A `failed` batch
  // surfaces through the shared `FeatureStateView` failed panel (an assertive, screen-reader
  // announced alert with a retry action bound to the failed rows); while a batch uploads the
  // shared `LoadingLayout` shows the overall percent. The working surface (drop zone + list)
  // stays mounted beside either so per-file actions remain reachable in every state.
  return createElement(
    'div',
    {
      'data-upload-surface-state': failedIds.length > 0 ? 'failed' : nowLoading ? 'loading' : 'ready',
      className: 'ottili-upload ottili-upload--surface',
    },
    failedIds.length > 0 && !nowLoading
      ? createElement(FeatureStateView, {
          state: { state: 'failed', request_id: '', retryable: true },
          description: translate('foundation.upload.failed_summary'),
          onRetry: retryFailed,
          compact: true,
        })
      : nowLoading
        ? createElement(
            LoadingLayout,
            {
              labelKey: 'foundation.upload.uploading_surface',
              percent: overallPercent,
              children: createElement('div', { className: 'ottili-upload__loading-inline' }),
            },
          )
        : null,
    working,
  );
}
