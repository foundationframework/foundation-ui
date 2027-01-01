// @ottili/foundation-ui/kit/files — the shared Files interface of Ottili Platform. Presentational:
// data comes in as props, actions go out as callbacks. Load `kit-files.css` after `kit.css`.
export type {
  FileKind,
  FileQuota,
  FileRecord,
  FileScan,
  FileState,
  FileVersion,
  FilePreview,
  FolderRecord,
  ItemRef,
  PreviewState,
  ScanState,
  SortBy,
  SortDirection,
  UploadItem,
  UploadState,
} from './types.js';
export {
  MAX_NAME_LENGTH,
  canDownload,
  canMoveFolderTo,
  currentVersion,
  fileBytes,
  fileInTrash,
  fileKind,
  folderInTrash,
  folderOf,
  folderPath,
  formatBytes,
  itemKey,
  matchesQuery,
  nameProblem,
  quotaLevel,
  quotaShare,
  sortEntries,
  splitUploads,
  timeOf,
  type NameProblem,
  acceptsFile,
  freeName,
  previewKind,
  type PreviewKind,
  matchesDate,
  type DateRange,
  type KindFilter,
  type QuotaLevel,
  type SortableEntry,
  type UploadProblem,
  type Uploadable,
} from './logic.js';
export { filesWord, type FilesWord } from './labels.js';
export { FileBrowser, type BrowserEntry, type FileBrowserProps } from './browser.js';
export { NameDialog, MoveDialog, folderTree, nameMessage, type FolderNode } from './dialogs.js';
export { UploadQueue, type UploadQueueProps } from './uploads.js';
export { FileDetails, type FileDetailsProps } from './details.js';
export { StorageQuota, type StorageQuotaProps } from './quota.js';
export { FileViewer, type FileContent, type FileViewerProps } from './viewer.js';
export { FolderTree, type FolderTreeProps } from './tree.js';
export { filesRefusal, type FilesProblem } from './refusals.js';
export { UploadConflictDialog, type ConflictChoice, type UploadConflict } from './conflicts.js';
export {
  FilePicker,
  FileAttachField,
  type FilePickerProps,
  type FileAttachFieldProps,
} from './picker.js';
