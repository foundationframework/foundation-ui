// The Ottili kit — Files: the small dialogs the browser and the details drawer share: a name (new
// folder, rename) and a move to a folder. Both are keyboard complete and say why a choice is refused.
import { useId, useMemo, useState, type ReactElement } from 'react';

import { Button, Field, Input, Modal } from '../components.js';
import { label } from '../core.js';
import { RadioGroup } from '../patterns.js';
import {
  MAX_NAME_LENGTH,
  canMoveFolderTo,
  folderInTrash,
  folderOf,
  nameProblem,
  type NameProblem,
} from './logic.js';
import { filesWord } from './labels.js';
import type { FileRecord, FolderRecord, ItemRef } from './types.js';

/** The sentence for a name that cannot be used. */
export function nameMessage(problem: NameProblem): string {
  switch (problem) {
    case 'empty':
      return filesWord('nameEmpty');
    case 'dot':
      return filesWord('nameDot');
    case 'separator':
      return filesWord('nameSeparator');
    case 'control':
      return filesWord('nameControl');
    case 'too-long':
      return filesWord('nameTooLong', { max: MAX_NAME_LENGTH });
    case 'taken':
      return filesWord('nameTaken');
  }
}

/**
 * A dialog that asks for a name. It refuses an empty name, a separator, a control character, a
 * dot-segment, a name longer than the index keeps, and a sibling that already has the name.
 */
export function NameDialog({
  title,
  initial = '',
  taken = [],
  submitLabel,
  onSubmit,
  onClose,
}: {
  readonly title: string;
  readonly initial?: string | undefined;
  /** The names of the other items in the same folder. */
  readonly taken?: readonly string[] | undefined;
  readonly submitLabel: string;
  readonly onSubmit: (name: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const [value, setValue] = useState(initial);
  const [touched, setTouched] = useState(false);
  const formId = useId();
  const inputId = useId();
  const problem = nameProblem(value, taken, initial);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{label('cancel')}</Button>
          <Button variant="primary" type="submit" form={formId}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setTouched(true);
          if (problem === null) onSubmit(value.trim());
        }}
      >
        <Field
          label={filesWord('nameLabel')}
          htmlFor={inputId}
          error={touched && problem !== null ? nameMessage(problem) : null}
        >
          <Input
            id={inputId}
            value={value}
            data-autofocus
            autoComplete="off"
            spellCheck={false}
            invalid={touched && problem !== null}
            onChange={(event) => {
              setValue(event.target.value);
              setTouched(true);
            }}
          />
        </Field>
      </form>
    </Modal>
  );
}

/** One folder of the tree, with how deep it sits. */
export interface FolderNode {
  readonly folder: FolderRecord;
  readonly depth: number;
}

/** The live folders as a tree, top down: each folder followed by its children. */
export function folderTree(folders: readonly FolderRecord[]): FolderNode[] {
  const live = folders.filter((folder) => !folderInTrash(folder));
  const out: FolderNode[] = [];
  const visit = (parent: string | null, depth: number, seen: Set<string>): void => {
    for (const folder of live.filter((candidate) => candidate.parent_folder_id === parent)) {
      if (seen.has(folder.folder_id)) continue;
      seen.add(folder.folder_id);
      out.push({ folder, depth });
      visit(folder.folder_id, depth + 1, seen);
    }
  };
  visit(null, 0, new Set());
  return out;
}

const ROOT = '__root__';

/**
 * Choose a folder to move items into. A folder cannot go into itself or into one of its own folders,
 * and an item already in the chosen folder is not moved there.
 */
export function MoveDialog({
  items,
  folders,
  files,
  title,
  onMove,
  onClose,
}: {
  readonly items: readonly ItemRef[];
  readonly folders: readonly FolderRecord[];
  /** The files of the company, so the dialog knows where each file lives. */
  readonly files: readonly FileRecord[];
  readonly title: string;
  /** `null` is the root. */
  readonly onMove: (targetFolderId: string | null) => void;
  readonly onClose: () => void;
}): ReactElement {
  const [choice, setChoice] = useState<string | null>(null);
  const groupName = useId();
  const tree = useMemo(() => folderTree(folders), [folders]);
  const fileById = useMemo(
    () => new Map(files.map((file) => [file.file_id, file] as const)),
    [files],
  );

  // Whether moving the items to `target` changes anything, and whether it is allowed at all.
  const refusal = (target: string | null): string | null => {
    const onlyFolders = items.filter((item) => item.kind === 'folder');
    for (const item of onlyFolders) {
      if (!canMoveFolderTo(folders, item.id, target)) return filesWord('moveSelf');
    }
    const everyAlreadyThere = items.every((item) => {
      if (item.kind === 'folder')
        return folders.find((folder) => folder.folder_id === item.id)?.parent_folder_id === target;
      const file = fileById.get(item.id);
      return file !== undefined && folderOf(file) === target;
    });
    return everyAlreadyThere ? filesWord('moveCurrent') : null;
  };

  const options = [
    {
      value: ROOT,
      label: filesWord('moveRoot'),
      ...(refusal(null) !== null ? { disabled: true, description: refusal(null) ?? '' } : {}),
    },
    ...tree.map(({ folder, depth }) => {
      const why = refusal(folder.folder_id);
      return {
        value: folder.folder_id,
        label: (
          <span style={{ paddingInlineStart: `calc(var(--ottili-kit-space-2) * ${depth})` }}>
            {folder.name}
          </span>
        ),
        ...(why !== null ? { disabled: true, description: why } : {}),
      };
    }),
  ];

  const chosen = choice === null || choice === ROOT ? null : choice;
  const blocked = choice === null || refusal(chosen) !== null;
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{label('cancel')}</Button>
          <Button
            variant="primary"
            disabled={blocked}
            onClick={() => {
              if (!blocked) onMove(chosen);
            }}
          >
            {filesWord('moveHere')}
          </Button>
        </>
      }
    >
      <RadioGroup
        legend={filesWord('moveHint')}
        hideLegend
        value={choice}
        onChange={setChoice}
        options={options}
        name={groupName}
      />
    </Modal>
  );
}
