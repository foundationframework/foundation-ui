// The Ottili kit — Files: an upload whose name is already in the folder. For each one the person
// says: a new version of the file there, both (the new one gets a numbered name), or leave it out.
import { useId, useState, type ReactElement } from 'react';

import { Button, Modal, Select } from '../components.js';
import { label } from '../core.js';
import { date } from '../format.js';
import { currentVersion, fileBytes, formatBytes } from './logic.js';
import { filesWord } from './labels.js';
import type { FileRecord } from './types.js';
import { FileGlyph, recordKind } from './visuals.js';

export type ConflictChoice = 'version' | 'both' | 'skip';

export interface UploadConflict {
  readonly upload: File;
  readonly existing: FileRecord;
  /** The name the upload gets when both are kept. */
  readonly freeName: string;
  /** Whether a new version can be stored on the existing file. */
  readonly canVersion: boolean;
}

export function UploadConflictDialog({
  conflicts,
  onResolve,
  onClose,
}: {
  readonly conflicts: readonly UploadConflict[];
  /** One choice per conflict, in the same order. */
  readonly onResolve: (choices: readonly ConflictChoice[]) => void;
  /** Closed without a choice: none of the conflicting files is uploaded. */
  readonly onClose: () => void;
}): ReactElement {
  const id = useId();
  const [choices, setChoices] = useState<readonly ConflictChoice[]>(() =>
    conflicts.map((conflict) => (conflict.canVersion ? 'version' : 'both')),
  );
  const all = (choice: ConflictChoice): void =>
    setChoices(
      conflicts.map((conflict) => (choice === 'version' && !conflict.canVersion ? 'both' : choice)),
    );

  return (
    <Modal
      open
      onClose={onClose}
      title={
        conflicts.length === 1
          ? filesWord('conflictTitle')
          : filesWord('conflictTitleMany', { count: conflicts.length })
      }
      description={filesWord('conflictBody')}
      footer={
        <>
          <Button onClick={onClose}>{label('cancel')}</Button>
          <Button variant="primary" data-autofocus onClick={() => onResolve(choices)}>
            {filesWord('conflictContinue')}
          </Button>
        </>
      }
    >
      {conflicts.length > 1 ? (
        <div className="ok-files-conflicts__all" role="group" aria-label={filesWord('forAll')}>
          <span className="ok-small ok-muted">{filesWord('forAll')}</span>
          {conflicts.some((conflict) => conflict.canVersion) ? (
            <Button size="sm" onClick={() => all('version')}>
              {filesWord('choiceVersion')}
            </Button>
          ) : null}
          <Button size="sm" onClick={() => all('both')}>
            {filesWord('choiceBoth')}
          </Button>
          <Button size="sm" onClick={() => all('skip')}>
            {filesWord('choiceSkip')}
          </Button>
        </div>
      ) : null}
      <ul className="ok-files-conflicts">
        {conflicts.map((conflict, index) => {
          const { existing, upload } = conflict;
          const choice = choices[index] ?? 'skip';
          return (
            <li key={`${existing.file_id}-${index}`} className="ok-files-conflict">
              <FileGlyph kind={recordKind(existing)} />
              <span className="ok-files-conflict__main">
                <span className="ok-files-conflict__name" id={`${id}-${index}`}>
                  {upload.name}
                </span>
                <span className="ok-small ok-muted">
                  {filesWord('conflictSizes', {
                    there: formatBytes(fileBytes(existing)),
                    when: date(currentVersion(existing)?.created_at ?? existing.created_at),
                    here: formatBytes(upload.size),
                  })}
                </span>
                {choice === 'both' ? (
                  <span className="ok-small ok-muted">
                    {filesWord('conflictSavedAs', { name: conflict.freeName })}
                  </span>
                ) : null}
              </span>
              <Select
                size="sm"
                label={filesWord('conflictChoice', { name: upload.name })}
                value={choice}
                onChange={(next) =>
                  setChoices(
                    choices.map((old, at) => (at === index ? (next as ConflictChoice) : old)),
                  )
                }
                options={[
                  ...(conflict.canVersion
                    ? [{ value: 'version', label: filesWord('choiceVersion') }]
                    : []),
                  { value: 'both', label: filesWord('choiceBoth') },
                  { value: 'skip', label: filesWord('choiceSkip') },
                ]}
              />
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
