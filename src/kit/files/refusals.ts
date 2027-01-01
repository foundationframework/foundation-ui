// The Ottili kit — Files: what the Files API refuses, in words. The codes are the reason codes of
// `services/gateway/src/domains/files.mjs`; a code the module does not know is shown with its name,
// never swallowed.
import { filesWord, type FilesWord } from './labels.js';

const WORDS: Readonly<Record<string, FilesWord>> = {
  folder_not_empty: 'refusedFolderNotEmpty',
  folder_name_taken: 'refusedNameTaken',
  folder_name_invalid: 'refusedNameInvalid',
  file_name_invalid: 'refusedNameInvalid',
  folder_cycle: 'refusedCycle',
  folder_not_writable: 'refusedNotWritable',
  file_not_writable: 'refusedNotWritable',
  folder_not_found: 'refusedGone',
  file_not_found: 'refusedGone',
  version_not_found: 'refusedGone',
  file_permission_denied: 'refusedPermission',
  permission_denied: 'refusedPermission',
  file_quarantined: 'refusedQuarantined',
  scan_not_clean: 'refusedNotChecked',
  version_conflict: 'refusedVersionConflict',
  too_many_versions: 'refusedTooManyVersions',
  too_large: 'refusedTooLarge',
  upload_too_large: 'refusedTooLarge',
  object_byte_size_exceeded: 'refusedTooLarge',
  quota_exceeded: 'quotaFull',
  media_type_mismatch: 'refusedType',
  media_type_not_allowed: 'refusedType',
  digest_mismatch: 'refusedDamaged',
  size_mismatch: 'refusedDamaged',
  session_expired: 'refusedExpired',
  grant_expired: 'refusedExpired',
  grant_redeemed: 'refusedExpired',
  legal_hold: 'refusedLegalHold',
  retention_not_elapsed: 'refusedRetention',
  dependency_unavailable: 'refusedUnavailable',
  object_write_failed: 'refusedUnavailable',
  object_read_failed: 'refusedUnavailable',
  object_store_unknown: 'refusedUnavailable',
};

/** A refusal the product got back, to be shown by the browser. */
export interface FilesProblem {
  readonly id: string;
  /** The API's reason code. */
  readonly code: string;
  /** The name of the file or folder it was about. */
  readonly name?: string | undefined;
}

/** The sentence for a reason code, with the item's name in front when there is one. */
export function filesRefusal(code: string, name?: string): string {
  const word = WORDS[code];
  const text =
    word === undefined ? filesWord('refusedUnknown', { code }) : filesWord(word);
  return name === undefined ? text : filesWord('refusedAbout', { name, text });
}
