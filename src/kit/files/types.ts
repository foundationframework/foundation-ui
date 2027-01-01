// The Ottili kit — Files: the record shapes the Files API publishes. They mirror
// `services/gateway/src/domains/files.mjs` (FILE, FOLDER, QUOTA, versionView) field for field, so a
// product passes what the API answered and nothing is renamed on the way.

/** `files.state` in the index: a draft has no bytes yet; quarantined and deleted are not served. */
export type FileState = 'draft' | 'available' | 'quarantined' | 'deleted' | 'purged';

/** The scanner's verdict on one version. Nothing is served before it is `clean`. */
export type ScanState = 'pending' | 'scanning' | 'clean' | 'infected' | 'failed' | 'skipped';

/** The derived preview of a file (`none` and `unsupported` are answers, not gaps). */
export type PreviewState = 'none' | 'pending' | 'ready' | 'unsupported' | 'failed';

export interface FileScan {
  readonly state: ScanState;
  readonly scanner: string;
  readonly scanner_version: string;
  readonly decided_at: string;
  readonly signature?: string | null | undefined;
  readonly reason?: string | null | undefined;
}

export interface FilePreview {
  readonly state: PreviewState;
  readonly media_type?: string | null | undefined;
  readonly width?: number | null | undefined;
  readonly height?: number | null | undefined;
  readonly generated_at?: string | null | undefined;
}

/** One stored version of a file (`versions[]` of a file record). */
export interface FileVersion {
  readonly version: number;
  readonly digest: string;
  readonly byte_size: number;
  readonly media_type: string;
  readonly scan: FileScan;
  readonly created_by: string;
  readonly created_at: string;
  readonly quarantined_at?: string | null | undefined;
  readonly released_at?: string | null | undefined;
}

/** A file, as `GET /v2/files/{file_id}` and the file routes publish it. */
export interface FileRecord {
  readonly file_id: string;
  readonly company_id: string;
  readonly state: FileState;
  readonly name: string;
  /** The folder the file is listed in; `null` (or absent) is the root. */
  readonly folder_id?: string | null | undefined;
  readonly current_version: number | null;
  readonly versions: readonly FileVersion[];
  readonly preview?: FilePreview | null | undefined;
  readonly created_by: string;
  readonly created_at: string;
  readonly updated_at?: string | undefined;
  /** Set when the file is in the trash; `null` or absent otherwise. */
  readonly deleted_at?: string | null | undefined;
  readonly revision: string;
}

/** A folder, as `GET /v2/files/folders` publishes it. There is no path member: the tree is `parent_folder_id`. */
export interface FolderRecord {
  readonly folder_id: string;
  readonly company_id: string;
  /** `null` is the root. */
  readonly parent_folder_id: string | null;
  readonly name: string;
  readonly created_by: string;
  readonly created_at: string;
  readonly updated_at?: string | undefined;
  /** Set when the folder is in the trash. */
  readonly deleted_at?: string | null | undefined;
  readonly revision: string;
}

/** The company's Files quota, as `GET /v2/files/quota` publishes it. All sizes are bytes. */
export interface FileQuota {
  readonly company_id: string;
  readonly soft_limit_bytes: number;
  readonly hard_limit_bytes: number;
  readonly used_bytes: number;
  readonly reserved_bytes: number;
  readonly remaining_bytes: number;
  readonly max_file_bytes: number;
  readonly overage_bytes: number;
  /** `ok`, or `hard` once the hard limit is reached. */
  readonly state: 'ok' | 'hard';
  readonly updated_at?: string | null | undefined;
}

/** What the browser acts on: a file or a folder, by its id. */
export interface ItemRef {
  readonly kind: 'file' | 'folder';
  readonly id: string;
}

/** The kind a file is shown as: an icon, a word, a colour family. */
export type FileKind =
  | 'image'
  | 'pdf'
  | 'video'
  | 'audio'
  | 'sheet'
  | 'doc'
  | 'archive'
  | 'code'
  | 'other';

export type SortBy = 'name' | 'size' | 'date';
export type SortDirection = 'asc' | 'desc';

export type UploadState = 'waiting' | 'uploading' | 'processing' | 'done' | 'failed' | 'cancelled';

/** One upload in the queue. The product owns these; `UploadQueue` only shows them and asks. */
export interface UploadItem {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly state: UploadState;
  /** 0 to 1, while uploading. */
  readonly progress?: number | undefined;
  /** A sentence for the person, when `state` is `failed`. */
  readonly error?: string | undefined;
}
