// The Ottili kit — Files: the rules, without React, so a test (and a server) can use them as they are.
import { kitLocale } from '../config.js';
import type {
  FileKind,
  FileQuota,
  FileRecord,
  FileVersion,
  FolderRecord,
  ItemRef,
  SortBy,
  SortDirection,
} from './types.js';

/** The longest name the Files index stores (in characters, as the API counts them). */
export const MAX_NAME_LENGTH = 256;

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;

const tag = (): string => (kitLocale().startsWith('de') ? 'de-DE' : 'en-US');

/**
 * A size for a person: 512 B, 1.5 KB, 12 MB, 3.2 GB. Decimal units, as storage is sold; the decimal
 * separator follows the configured language.
 */
export function formatBytes(bytes: number): string {
  let value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  let unit = 0;
  while (value >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${new Intl.NumberFormat(tag(), { maximumFractionDigits: digits }).format(value)} ${BYTE_UNITS[unit]}`;
}

const SHEET_TYPES = new Set([
  'text/csv',
  'text/tab-separated-values',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.spreadsheet',
]);
const DOCUMENT_TYPES = new Set([
  'text/plain',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.presentation',
]);
const ARCHIVE_TYPES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'application/gzip',
  'application/x-gzip',
  'application/x-tar',
  'application/x-7z-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-bzip2',
]);
const CODE_TYPES = new Set([
  'application/json',
  'application/javascript',
  'application/xml',
  'application/x-sh',
  'application/sql',
  'application/yaml',
  'application/x-yaml',
]);
const EXTENSIONS: Readonly<Record<string, FileKind>> = {
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  avif: 'image',
  heic: 'image',
  bmp: 'image',
  tif: 'image',
  tiff: 'image',
  mp4: 'video',
  mov: 'video',
  webm: 'video',
  mkv: 'video',
  avi: 'video',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  flac: 'audio',
  m4a: 'audio',
  aac: 'audio',
  xlsx: 'sheet',
  xls: 'sheet',
  ods: 'sheet',
  csv: 'sheet',
  tsv: 'sheet',
  numbers: 'sheet',
  doc: 'doc',
  docx: 'doc',
  odt: 'doc',
  rtf: 'doc',
  txt: 'doc',
  md: 'doc',
  pages: 'doc',
  ppt: 'doc',
  pptx: 'doc',
  odp: 'doc',
  key: 'doc',
  zip: 'archive',
  tar: 'archive',
  gz: 'archive',
  tgz: 'archive',
  '7z': 'archive',
  rar: 'archive',
  bz2: 'archive',
  ts: 'code',
  tsx: 'code',
  js: 'code',
  jsx: 'code',
  mjs: 'code',
  cjs: 'code',
  json: 'code',
  py: 'code',
  go: 'code',
  rs: 'code',
  java: 'code',
  kt: 'code',
  c: 'code',
  h: 'code',
  cpp: 'code',
  hpp: 'code',
  cs: 'code',
  rb: 'code',
  php: 'code',
  css: 'code',
  scss: 'code',
  html: 'code',
  htm: 'code',
  xml: 'code',
  yaml: 'code',
  yml: 'code',
  sh: 'code',
  sql: 'code',
  toml: 'code',
  vue: 'code',
  svelte: 'code',
};

/**
 * The kind a file is shown as, from its media type and, when that says nothing useful
 * (`application/octet-stream`), from its extension.
 */
export function fileKind(mediaType: string | null | undefined, name: string): FileKind {
  const type = (mediaType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (type.startsWith('image/')) return 'image';
  if (type === 'application/pdf') return 'pdf';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (SHEET_TYPES.has(type)) return 'sheet';
  if (DOCUMENT_TYPES.has(type)) return 'doc';
  if (ARCHIVE_TYPES.has(type)) return 'archive';
  if (CODE_TYPES.has(type) || (type.startsWith('text/') && type !== 'text/plain')) return 'code';
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return EXTENSIONS[extension] ?? 'other';
}

/** One row of a listing, as the sort sees it. */
export interface SortableEntry {
  readonly kind: 'folder' | 'file';
  readonly name: string;
  readonly bytes?: number | undefined;
  /** Milliseconds since the epoch. */
  readonly time?: number | undefined;
}

/**
 * A listing in order: folders first, always, then the rest by the chosen key. Names compare
 * naturally ("Report 2" before "Report 10") and without case.
 */
export function sortEntries<T extends SortableEntry>(
  items: readonly T[],
  by: SortBy,
  direction: SortDirection,
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(tag(), { numeric: true, sensitivity: 'base' });
  return [...items].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    const delta =
      by === 'size'
        ? (a.bytes ?? 0) - (b.bytes ?? 0)
        : by === 'date'
          ? (a.time ?? 0) - (b.time ?? 0)
          : 0;
    if (delta !== 0) return delta * sign;
    return collator.compare(a.name, b.name) * (by === 'name' ? sign : 1);
  });
}

export type NameProblem = 'empty' | 'dot' | 'separator' | 'control' | 'too-long' | 'taken';

/**
 * Why a name cannot be used here, or null. The rules are the Files index's own: no separator and no
 * control character, not `.` or `..`, at most 256 characters, and no sibling with the same name.
 * The name is trimmed first; the product stores what this returns as valid.
 *
 * @param taken the names of the other items in the same folder
 * @param current the name the item has now, so renaming it to itself is not a duplicate
 */
export function nameProblem(
  name: string,
  taken: readonly string[] = [],
  current?: string,
): NameProblem | null {
  const value = name.trim();
  if (value === '') return 'empty';
  if (value === '.' || value === '..') return 'dot';
  if (value.includes('/') || value.includes('\\')) return 'separator';
  if ([...value].some((character) => character.charCodeAt(0) < 32)) return 'control';
  if ([...value].length > MAX_NAME_LENGTH) return 'too-long';
  const now = current?.trim();
  if (value !== now && taken.some((other) => other.trim() === value)) return 'taken';
  return null;
}

/** What is left of a quota for the next upload, and why a file may not be added. */
export type UploadProblem = 'too-large' | 'over-quota' | 'quota-full';

export interface Uploadable {
  readonly name: string;
  readonly size: number;
}

/**
 * Splits files into those that may be uploaded and those that may not, against the quota. Files
 * are counted in order: each accepted one takes its size from what is left for the next.
 */
export function splitUploads<T extends Uploadable>(
  files: readonly T[],
  quota: FileQuota | null,
): {
  readonly accepted: T[];
  readonly rejected: readonly { readonly file: T; readonly problem: UploadProblem }[];
} {
  const accepted: T[] = [];
  const rejected: { file: T; problem: UploadProblem }[] = [];
  let left = quota === null ? Infinity : quota.remaining_bytes;
  for (const file of files) {
    if (quota !== null && file.size > quota.max_file_bytes) {
      rejected.push({ file, problem: 'too-large' });
    } else if (quota !== null && (quota.state === 'hard' || left <= 0)) {
      rejected.push({ file, problem: 'quota-full' });
    } else if (file.size > left) {
      rejected.push({ file, problem: 'over-quota' });
    } else {
      accepted.push(file);
      left -= file.size;
    }
  }
  return { accepted, rejected };
}

export type QuotaLevel = 'ok' | 'warning' | 'full';

/**
 * How full the storage is for a person. `full` when the hard limit is reached (uploads are refused);
 * `warning` from the soft limit (or from 90 % of the hard limit when there is no soft one below it).
 */
export function quotaLevel(quota: FileQuota): QuotaLevel {
  if (quota.state === 'hard' || quota.remaining_bytes <= 0) return 'full';
  const committed = quota.used_bytes + quota.reserved_bytes;
  const warnAt =
    quota.soft_limit_bytes > 0 && quota.soft_limit_bytes < quota.hard_limit_bytes
      ? quota.soft_limit_bytes
      : quota.hard_limit_bytes * 0.9;
  return committed >= warnAt ? 'warning' : 'ok';
}

/** The share of the hard limit that is committed or reserved, from 0 to 1. */
export function quotaShare(quota: FileQuota): number {
  if (quota.hard_limit_bytes <= 0) return 0;
  return Math.min(
    1,
    Math.max(0, (quota.used_bytes + quota.reserved_bytes) / quota.hard_limit_bytes),
  );
}

/** The folders from the top down to `folderId` (inclusive); empty for the root or an unknown folder. */
export function folderPath(
  folders: readonly FolderRecord[],
  folderId: string | null,
): FolderRecord[] {
  const byId = new Map(folders.map((folder) => [folder.folder_id, folder] as const));
  const path: FolderRecord[] = [];
  const seen = new Set<string>();
  let at = folderId;
  while (at !== null && !seen.has(at)) {
    seen.add(at);
    const folder = byId.get(at);
    if (folder === undefined) break;
    path.unshift(folder);
    at = folder.parent_folder_id;
  }
  return path;
}

/** Whether a folder may be put in `targetFolderId`: not into itself and not into one of its own folders. */
export function canMoveFolderTo(
  folders: readonly FolderRecord[],
  folderId: string,
  targetFolderId: string | null,
): boolean {
  if (targetFolderId === folderId) return false;
  return !folderPath(folders, targetFolderId).some((folder) => folder.folder_id === folderId);
}

/** The folder a file is listed in; `null` is the root. */
export const folderOf = (file: FileRecord): string | null => file.folder_id ?? null;

/** Whether a file is in the trash (soft-deleted or purged). */
export const fileInTrash = (file: FileRecord): boolean =>
  file.state === 'deleted' || file.state === 'purged' || (file.deleted_at ?? null) !== null;

/** Whether a folder is in the trash. */
export const folderInTrash = (folder: FolderRecord): boolean =>
  (folder.deleted_at ?? null) !== null;

/** The version the file is served as, if it has one. */
export function currentVersion(file: FileRecord): FileVersion | undefined {
  if (file.current_version === null) return undefined;
  return file.versions.find((version) => version.version === file.current_version);
}

/** The size of the current version, or 0 for a file without bytes yet. */
export function fileBytes(file: FileRecord): number {
  return currentVersion(file)?.byte_size ?? 0;
}

/**
 * Whether the file can be downloaded now: it is available and its current version has been checked
 * clean. Nothing is served before that, whatever the state says.
 */
export function canDownload(file: FileRecord): boolean {
  return file.state === 'available' && currentVersion(file)?.scan.state === 'clean';
}

/** A file or folder's time, in milliseconds, for sorting and display; 0 when it has none. */
export function timeOf(iso: string | null | undefined): number {
  if (iso === undefined || iso === null) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** A case-insensitive "contains" search over names; an empty query matches everything. */
export function matchesQuery(name: string, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  return needle === '' || name.toLocaleLowerCase().includes(needle);
}

/** A stable key for an item in a selection or a list. */
export const itemKey = (item: ItemRef): string => `${item.kind}:${item.id}`;

/** What the type filter lets through; `null` lets everything through. */
export type KindFilter = FileKind | 'folder' | null;

/** How recent an item must be; `null` is any time. */
export type DateRange = 'today' | 'week' | 'month' | 'year' | null;

const DAY_MS = 86_400_000;

/**
 * Whether a time (milliseconds) is within the range, seen from `now`: today and this year by the
 * calendar of the reader, the week and the month as the last 7 and 30 days.
 */
export function matchesDate(time: number, range: DateRange, now: number = Date.now()): boolean {
  if (range === null) return true;
  if (time === 0) return false;
  const then = new Date(time);
  const today = new Date(now);
  if (range === 'today') return then.toDateString() === today.toDateString();
  if (range === 'year') return then.getFullYear() === today.getFullYear();
  return now - time <= (range === 'week' ? 7 : 30) * DAY_MS;
}

/** How the viewer can show a file; `none` when it cannot. */
export type PreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'markdown' | 'text' | 'none';

const TEXT_APPLICATIONS = new Set([
  'application/json',
  'application/xml',
  'application/javascript',
  'application/yaml',
  'application/x-yaml',
  'application/sql',
  'application/x-sh',
]);

export function previewKind(mediaType: string | null | undefined, name: string): PreviewKind {
  const type = (mediaType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (type === 'text/markdown' || extension === 'md' || extension === 'markdown') return 'markdown';
  if (type.startsWith('text/') || TEXT_APPLICATIONS.has(type)) return 'text';
  const kind = fileKind(mediaType, name);
  if (kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'pdf') return kind;
  if (kind === 'code' || extension === 'txt' || extension === 'csv' || extension === 'log')
    return 'text';
  return 'none';
}

/**
 * A name nobody in `taken` has, by numbering: "Report.pdf", "Report (2).pdf", "Report (3).pdf".
 * It stays within the longest name the index stores.
 */
export function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((other) => other.trim()));
  if (!used.has(name.trim())) return name;
  const dot = name.lastIndexOf('.');
  const base = [...(dot > 0 ? name.slice(0, dot) : name)];
  const extension = dot > 0 ? name.slice(dot) : '';
  for (let number = 2; ; number += 1) {
    const suffix = ` (${number})${extension}`;
    const candidate = `${base.slice(0, MAX_NAME_LENGTH - [...suffix].length).join('')}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
}

/**
 * Whether a file may be picked where only some files fit: a kind (`image`), a media type or a
 * family of them (`application/pdf`, `image/`) or an extension (`.csv`). No list takes everything.
 */
export function acceptsFile(file: FileRecord, accept?: readonly string[]): boolean {
  if (accept === undefined || accept.length === 0) return true;
  const type = (currentVersion(file)?.media_type ?? '').toLowerCase();
  const name = file.name.toLowerCase();
  const kind = fileKind(type, file.name);
  return accept.some((entry) => {
    const want = entry.toLowerCase();
    if (want.startsWith('.')) return name.endsWith(want);
    if (want.endsWith('/') || want.endsWith('/*')) return type.startsWith(want.replace('*', ''));
    return want.includes('/') ? type === want : kind === want;
  });
}
