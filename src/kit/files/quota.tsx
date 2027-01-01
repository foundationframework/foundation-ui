// The Ottili kit — Files: the storage quota of the company. Used of the limit, a warning near it, and
// a plain statement when it is full and uploads stop.
import { useId, type ReactElement } from 'react';

import { Alert, ErrorState, Meter, Skeleton } from '../components.js';
import type { ApiError } from '../api.js';
import { filesWord } from './labels.js';
import { formatBytes, quotaLevel } from './logic.js';
import type { FileQuota } from './types.js';

export interface StorageQuotaProps {
  /** The company's quota; `null` while it loads. */
  readonly quota: FileQuota | null;
  readonly error?: ApiError | Error | null | undefined;
  readonly onRetry?: (() => void) | undefined;
}

/** The storage in use against the hard limit, with the warning and the full state said in words. */
export function StorageQuota({ quota, error, onRetry }: StorageQuotaProps): ReactElement {
  const headingId = useId();
  if (error !== undefined && error !== null) {
    return (
      <section className="ok-files-quota" aria-labelledby={headingId}>
        <h2 id={headingId} className="ok-section-title">
          {filesWord('storage')}
        </h2>
        <ErrorState
          compact
          error={error}
          message={filesWord('storageError')}
          {...(onRetry !== undefined ? { onRetry } : {})}
        />
      </section>
    );
  }
  if (quota === null) {
    return (
      <section className="ok-files-quota" aria-labelledby={headingId} aria-busy="true">
        <h2 id={headingId} className="ok-section-title">
          {filesWord('storage')}
        </h2>
        <Skeleton height={10} />
      </section>
    );
  }
  const level = quotaLevel(quota);
  const committed = quota.used_bytes + quota.reserved_bytes;
  return (
    <section className="ok-files-quota" aria-labelledby={headingId} data-level={level}>
      <div className="ok-files-quota__head">
        <h2 id={headingId} className="ok-section-title">
          {filesWord('storage')}
        </h2>
        <span className="ok-small ok-tnum">
          {filesWord('storageUsed', {
            used: formatBytes(quota.used_bytes),
            limit: formatBytes(quota.hard_limit_bytes),
          })}
        </span>
      </div>
      <Meter value={committed} max={quota.hard_limit_bytes} label={filesWord('storage')} />
      <p className="ok-files-quota__meta ok-small ok-muted">
        {filesWord('storageFree', { free: formatBytes(quota.remaining_bytes) })}
        {' · '}
        {filesWord('storageLargest', { size: formatBytes(quota.max_file_bytes) })}
      </p>
      {quota.reserved_bytes > 0 ? (
        <p className="ok-files-quota__meta ok-small ok-muted">
          {filesWord('storageReserved', { size: formatBytes(quota.reserved_bytes) })}
        </p>
      ) : null}
      {level === 'warning' ? <Alert tone="warning">{filesWord('storageWarning')}</Alert> : null}
      {level === 'full' ? <Alert tone="danger">{filesWord('storageFull')}</Alert> : null}
    </section>
  );
}
