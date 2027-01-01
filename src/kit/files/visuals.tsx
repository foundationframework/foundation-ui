// The Ottili kit — Files: how a file looks. One icon and one colour family per kind, the same in the
// list, the tiles, the tree, the viewer and the picker, and the badges that say what state a file is in.
import type { ReactElement } from 'react';

import { Badge, Icon, cx } from '../components.js';
import { currentVersion, fileKind } from './logic.js';
import { filesWord, type FilesWord } from './labels.js';
import type { FileKind, FileRecord } from './types.js';

export type VisualKind = FileKind | 'folder';

export const KIND_ICON: Readonly<Record<VisualKind, string>> = {
  folder: 'folder',
  image: 'image',
  pdf: 'document',
  video: 'video',
  audio: 'music',
  sheet: 'file-sheet',
  doc: 'note',
  archive: 'file-zip',
  code: 'code',
  other: 'file',
};

export const KIND_WORD: Readonly<Record<FileKind, FilesWord>> = {
  image: 'kindImage',
  pdf: 'kindPdf',
  video: 'kindVideo',
  audio: 'kindAudio',
  sheet: 'kindSheet',
  doc: 'kindDoc',
  archive: 'kindArchive',
  code: 'kindCode',
  other: 'kindOther',
};

/** The kind of a file record, from its current version's media type and its name. */
export const recordKind = (file: FileRecord): FileKind =>
  fileKind(currentVersion(file)?.media_type ?? null, file.name);

/** The extension as a short label ("PDF", "DOCX"), or '' when there is none worth showing. */
export function extensionLabel(name: string): string {
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot + 1) : '';
  return extension.length > 0 && extension.length <= 4 ? extension.toUpperCase() : '';
}

/** The small square with the kind's icon on its colour. Decorative: the kind is also said in words. */
export function FileGlyph({
  kind,
  size = 'md',
}: {
  readonly kind: VisualKind;
  readonly size?: 'sm' | 'md' | 'lg' | undefined;
}): ReactElement {
  return (
    <span
      className={cx('ok-files__glyph', `ok-files__glyph--${size}`, `ok-files__tone--${kind}`)}
      aria-hidden="true"
    >
      <Icon name={KIND_ICON[kind]} size={size === 'lg' ? 24 : size === 'sm' ? 14 : 18} />
    </span>
  );
}

/** What a person must know before using the file: held back, still arriving, not checked. */
export function FileStateBadge({ file }: { readonly file: FileRecord }): ReactElement | null {
  if (file.state === 'quarantined')
    return <Badge tone="danger">{filesWord('quarantinedBadge')}</Badge>;
  if (file.state === 'draft') return <Badge tone="info">{filesWord('stillStored')}</Badge>;
  const scan = currentVersion(file)?.scan.state;
  if (scan === 'pending' || scan === 'scanning')
    return <Badge tone="warning">{filesWord('checkingBadge')}</Badge>;
  if (scan === 'failed') return <Badge tone="danger">{filesWord('checkFailedBadge')}</Badge>;
  if (scan === 'skipped') return <Badge tone="outline">{filesWord('notCheckedBadge')}</Badge>;
  return null;
}
