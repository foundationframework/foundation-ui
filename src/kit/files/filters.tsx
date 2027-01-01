// The Ottili kit — Files: the toolbar's choices: filter by kind and by date, and the sort order.
import type { ReactElement } from 'react';

import { Button, MenuItem, MenuLabel, MenuSeparator, Popover } from '../components.js';
import { filesWord, type FilesWord } from './labels.js';
import type { DateRange, KindFilter } from './logic.js';
import type { SortBy, SortDirection } from './types.js';
import { KIND_ICON, KIND_WORD } from './visuals.js';

const KINDS: readonly Exclude<KindFilter, null>[] = [
  'folder',
  'image',
  'pdf',
  'doc',
  'sheet',
  'video',
  'audio',
  'archive',
  'code',
  'other',
];

const RANGES: readonly [Exclude<DateRange, null>, FilesWord][] = [
  ['today', 'dateToday'],
  ['week', 'dateWeek'],
  ['month', 'dateMonth'],
  ['year', 'dateYear'],
];

export const kindFilterWord = (kind: Exclude<KindFilter, null>): string =>
  kind === 'folder' ? filesWord('folders') : filesWord(KIND_WORD[kind]);

function Choice<T>({
  name,
  icon,
  value,
  text,
  options,
  onChange,
}: {
  readonly name: string;
  readonly icon: string;
  readonly value: T;
  /** The chosen option in words, or null when nothing is chosen. */
  readonly text: string | null;
  readonly options: readonly { readonly value: T; readonly label: string; readonly icon?: string }[];
  readonly onChange: (value: T) => void;
}): ReactElement {
  return (
    <Popover
      label={name}
      trigger={({ toggle, open }) => (
        <Button
          size="sm"
          icon={icon}
          className={text === null ? 'ok-files__choice' : 'ok-files__choice ok-files__choice--on'}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={text === null ? name : `${name}: ${text}`}
          onClick={toggle}
        >
          {text ?? name}
        </Button>
      )}
    >
      {({ close }) => (
        <div role="menu" aria-label={name}>
          {options.map((option) => (
            <MenuItem
              key={String(option.value)}
              role="menuitemradio"
              {...(option.icon !== undefined ? { icon: option.icon } : {})}
              checked={option.value === value}
              onSelect={() => {
                onChange(option.value);
                close();
              }}
            >
              {option.label}
            </MenuItem>
          ))}
        </div>
      )}
    </Popover>
  );
}

export function KindFilterMenu({
  value,
  onChange,
}: {
  readonly value: KindFilter;
  readonly onChange: (value: KindFilter) => void;
}): ReactElement {
  return (
    <Choice<KindFilter>
      name={filesWord('columnType')}
      icon="filter"
      value={value}
      text={value === null ? null : kindFilterWord(value)}
      onChange={onChange}
      options={[
        { value: null, label: filesWord('allTypes') },
        ...KINDS.map((kind) => ({
          value: kind,
          label: kindFilterWord(kind),
          icon: KIND_ICON[kind],
        })),
      ]}
    />
  );
}

export function DateFilterMenu({
  value,
  onChange,
}: {
  readonly value: DateRange;
  readonly onChange: (value: DateRange) => void;
}): ReactElement {
  const chosen = RANGES.find(([range]) => range === value);
  return (
    <Choice<DateRange>
      name={filesWord('filterDate')}
      icon="calendar"
      value={value}
      text={chosen === undefined ? null : filesWord(chosen[1])}
      onChange={onChange}
      options={[
        { value: null, label: filesWord('dateAny') },
        ...RANGES.map(([range, word]) => ({ value: range, label: filesWord(word) })),
      ]}
    />
  );
}

export function SortMenu({
  sort,
  onChange,
}: {
  readonly sort: { readonly by: SortBy; readonly direction: SortDirection };
  readonly onChange: (next: { by: SortBy; direction: SortDirection }) => void;
}): ReactElement {
  const words: Record<SortBy, FilesWord> = {
    name: 'columnName',
    size: 'columnSize',
    date: 'columnModified',
  };
  return (
    <Popover
      label={filesWord('sortLabel')}
      trigger={({ toggle, open }) => (
        <Button
          size="sm"
          icon={sort.direction === 'asc' ? 'sort-asc' : 'sort-desc'}
          className="ok-files__choice"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`${filesWord('sortLabel')}: ${filesWord(words[sort.by])}, ${filesWord(sort.direction === 'asc' ? 'ascending' : 'descending')}`}
          onClick={toggle}
        >
          {filesWord(words[sort.by])}
        </Button>
      )}
    >
      {({ close }) => (
        <div role="menu" aria-label={filesWord('sortLabel')}>
          <MenuLabel>{filesWord('sortLabel')}</MenuLabel>
          {(['name', 'size', 'date'] as const).map((by) => (
            <MenuItem
              key={by}
              role="menuitemradio"
              checked={sort.by === by}
              onSelect={() => {
                onChange({ by, direction: sort.direction });
                close();
              }}
            >
              {filesWord(words[by])}
            </MenuItem>
          ))}
          <MenuSeparator />
          {(['asc', 'desc'] as const).map((direction) => (
            <MenuItem
              key={direction}
              role="menuitemradio"
              checked={sort.direction === direction}
              onSelect={() => {
                onChange({ by: sort.by, direction });
                close();
              }}
            >
              {filesWord(direction === 'asc' ? 'ascending' : 'descending')}
            </MenuItem>
          ))}
        </div>
      )}
    </Popover>
  );
}
