# Files — `@ottili/foundation-ui/kit/files`

The shared Files interface of Ottili Platform. Every product (Console, LD3, HQ, AI Platform) uses these
components instead of its own. They are presentational: data comes in as props, actions go out as
callbacks, nothing fetches. Load `kit.css` and then `kit-files.css` after it.

## Components

| Component                  | What it is                                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FileBrowser`              | The folder: breadcrumb, search, list or tiles, selection and bulk actions, row menus, drop-to-upload from the desktop, drag to move, trash with restore. |
| `UploadQueue`              | The panel of uploads: progress, state, cancel and retry. Announced politely.                                                                             |
| `FileDetails`              | A drawer with the preview, the metadata, the version history and the actions. Sharing is a slot.                                                         |
| `StorageQuota`             | The company's storage against its hard limit, with the warning and the full state in words.                                                              |
| `NameDialog`, `MoveDialog` | The dialogs for a name (new folder, rename) and for a move to a folder.                                                                                  |

Rules and types: `formatBytes`, `fileKind`, `sortEntries`, `nameProblem`, `splitUploads`, `quotaLevel`,
`folderPath`, `canMoveFolderTo`, `canDownload`, and the record types (`FileRecord`, `FolderRecord`,
`FileQuota`, `UploadItem`, `ItemRef`). `filesWord` gives the module's own words in English and German.

## Example

```tsx
import '@ottili/foundation-ui/kit-files.css';
import { FileBrowser, FileDetails, StorageQuota, UploadQueue } from '@ottili/foundation-ui/kit/files';

<FileBrowser
  files={files}                       // null while loading
  folders={folders}
  folderId={folderId}                 // null is the top level
  quota={quota}
  onOpenFolder={setFolderId}
  onOpenFile={setOpenFile}
  onUpload={(picked) => startUploads(picked, folderId)}
  onCreateFolder={(name, parent) => createFolder(name, parent)}
  onRename={(item, name) => rename(item, name)}
  onMove={(items, target) => move(items, target)}
  onDelete={(items) => remove(items)}
  onRestore={(items) => restore(items)}
  onDownload={(file) => download(file)}
/>
<UploadQueue uploads={uploads} onCancel={cancel} onRetry={retry} onClear={clearFinished} />
<StorageQuota quota={quota} />
```

The product owns the data and applies the actions; the browser only asks. Names are trimmed and checked
against the Files index's own rules (no `/` or `\`, no control character, not `.` or `..`, at most 256
characters, no sibling with the same name).

## Words and language

The module's words come from `labels.ts`, in English and German, following `configureKit({ locale })`. The
pseudo-locale is the English with `pseudo()` applied. The icon set has no image, video, audio or grid
glyph; the module uses the nearest glyph of the set for those kinds.
