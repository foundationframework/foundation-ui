// The settings of an HTTP step: method and address, then parameters, headers, content, login and
// pages — and reading all of it from a pasted cURL command.
import { useEffect, useId, useState, type ReactElement, type ReactNode } from 'react';
import { Button, Field, IconButton, Input, Segmented, Switch, Textarea } from '../components.js';
import { TagInput } from '../elements.js';
import { parseCurl, type HttpConfig } from './curl.js';
import { DataSelect, ValueField, labelFor } from './fields.js';
import { feLabel } from './labels.js';
import type { DataRef } from './data.js';

type ReferenceTitle = (id: string) => string;

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'] as const;
const LOGINS = ['bearer', 'basic', 'header', 'query'] as const;
const PAGES = ['page', 'offset', 'cursor', 'next_url', 'link'] as const;
type Part = 'query' | 'headers' | 'body' | 'login' | 'pages' | 'more';

const text = (value: unknown): string =>
  value === undefined || value === null
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);

/** A config without the members that are empty. */
export function tidy(config: HttpConfig): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(config).filter(
      ([, value]) =>
        value !== undefined &&
        value !== '' &&
        value !== false &&
        !(typeof value === 'object' && value !== null && Object.keys(value).length === 0),
    ),
  );
}

interface Row {
  readonly name: string;
  readonly value: unknown;
}

const rowsOf = (entries: Readonly<Record<string, unknown>>): readonly Row[] =>
  Object.entries(entries).map(([name, value]) => ({ name, value }));
const entriesOf = (rows: readonly Row[]): Record<string, unknown> =>
  Object.fromEntries(rows.filter((row) => row.name !== '').map((row) => [row.name, row.value]));

/** Name and value, one row each; a row without a name is kept on screen until it has one. */
export function KeyValueRows({
  label,
  entries,
  refs,
  titleOf,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly entries: Readonly<Record<string, unknown>>;
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly disabled: boolean;
  readonly onChange: (next: Record<string, unknown>) => void;
}): ReactElement {
  const [rows, setRows] = useState<readonly Row[]>(() => rowsOf(entries));
  const stored = JSON.stringify(entries);
  useEffect(() => {
    // Changed from outside (undo, a pasted command): show what is stored.
    setRows((was) => (JSON.stringify(entriesOf(was)) === stored ? was : rowsOf(entries)));
  }, [stored]);
  const set = (next: readonly Row[]): void => {
    setRows(next);
    onChange(entriesOf(next));
  };
  const at = (index: number, patch: Partial<Row>): void =>
    set(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div className="ok-fe-kv" role="group" aria-label={label}>
      {rows.map((row, index) => (
        <div className="ok-fe-kv__row" key={index}>
          <Input
            size="sm"
            aria-label={`${feLabel('kvName')} ${index + 1}`}
            placeholder={feLabel('kvName')}
            spellCheck={false}
            disabled={disabled}
            value={row.name}
            onChange={(event) => at(index, { name: event.target.value })}
          />
          <Input
            size="sm"
            className="ok-fe-mono"
            aria-label={`${feLabel('kvValue')} ${row.name || index + 1}`}
            placeholder={feLabel('kvValue')}
            spellCheck={false}
            disabled={disabled}
            value={text(row.value)}
            onChange={(event) => at(index, { value: event.target.value })}
          />
          {disabled ? null : (
            <IconButton
              size="sm"
              icon="close"
              label={feLabel('removeInput', { name: row.name || String(index + 1) })}
              onClick={() => set(rows.filter((_, i) => i !== index))}
            />
          )}
          {disabled || refs.length === 0 ? null : (
            <DataSelect
              refs={refs}
              titleOf={titleOf}
              label={`${feLabel('useData')}: ${row.name || index + 1}`}
              onPick={(ref) => at(index, { value: ref })}
            />
          )}
        </div>
      ))}
      {disabled ? null : (
        <Button size="sm" icon="plus" onClick={() => setRows([...rows, { name: '', value: '' }])}>
          {feLabel('kvAdd')}
        </Button>
      )}
    </div>
  );
}

function CurlImport({ onImport }: { readonly onImport: (config: HttpConfig) => void }): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [command, setCommand] = useState('');
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const read = (): void => {
    const result = parseCurl(command);
    if (result === null) {
      setNote({ tone: 'error', text: feLabel('curlUnreadable') });
      return;
    }
    onImport(result.config);
    setOpen(false);
    setCommand('');
    setNote(result.secretRemoved ? { tone: 'ok', text: feLabel('curlSecretRemoved') } : null);
  };
  return (
    <div className="ok-fe-curl">
      <Button size="sm" icon="copy" aria-expanded={open} onClick={() => setOpen(!open)}>
        {feLabel('curlImport')}
      </Button>
      {open ? (
        <>
          <Field label={feLabel('curlCommand')} htmlFor={id}>
            <Textarea
              id={id}
              className="ok-fe-mono"
              rows={5}
              spellCheck={false}
              placeholder={'curl https://api.example.com/orders \\\n  -H "Accept: application/json"'}
              value={command}
              onChange={(event) => setCommand(event.target.value)}
            />
          </Field>
          <Button size="sm" variant="primary" disabled={command.trim() === ''} onClick={read}>
            {feLabel('curlRead')}
          </Button>
        </>
      ) : null}
      {note === null ? null : (
        <p className="ok-fe-curl__note" data-tone={note.tone} role="status">
          {note.text}
        </p>
      )}
    </div>
  );
}

function Choice({
  label,
  value,
  options,
  disabled,
  onValue,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly (readonly [string, string])[];
  readonly disabled: boolean;
  readonly onValue: (value: string) => void;
}): ReactElement {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <select
        id={id}
        className="ok-select ok-select--sm"
        disabled={disabled}
        value={value}
        onChange={(event) => onValue(event.target.value)}
      >
        {options.map(([option, shown]) => (
          <option key={option} value={option}>
            {shown}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Plain({
  label,
  value,
  hint,
  disabled,
  type,
  onValue,
}: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string | undefined;
  readonly disabled: boolean;
  readonly type?: 'number' | undefined;
  readonly onValue: (value: string) => void;
}): ReactElement {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input
        id={id}
        size="sm"
        type={type}
        spellCheck={false}
        autoComplete="off"
        disabled={disabled}
        value={value}
        onChange={(event) => onValue(event.target.value)}
      />
    </Field>
  );
}

export function HttpSettings({
  config,
  refs,
  titleOf,
  disabled,
  onConfig,
}: {
  readonly config: Readonly<Record<string, unknown>>;
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly disabled: boolean;
  readonly onConfig: (next: Record<string, unknown>) => void;
}): ReactElement {
  const http = config as HttpConfig;
  const method = String(http.method ?? 'GET').toUpperCase();
  const [part, setPart] = useState<Part>(http.body === undefined ? 'query' : 'body');
  const set = (patch: Partial<Record<keyof HttpConfig, unknown>>): void =>
    onConfig(tidy({ ...http, ...patch } as HttpConfig));
  const login = http.login;
  const pages = http.pages;
  const reads = method === 'GET' || method === 'HEAD';
  const bodyMode =
    http.body === undefined ? 'none' : typeof http.body === 'string' ? 'raw' : http.form ? 'form' : 'json';
  const counted = (label: string, count: number): string => (count > 0 ? `${label} ${count}` : label);
  const size = (value: unknown): number =>
    typeof value === 'object' && value !== null ? Object.keys(value).length : 0;

  const panel = (): ReactNode => {
    if (part === 'query' || part === 'headers')
      return (
        <KeyValueRows
          key={part}
          label={feLabel(part === 'query' ? 'httpQuery' : 'httpHeaders')}
          entries={(http[part] ?? {}) as Record<string, unknown>}
          refs={refs}
          titleOf={titleOf}
          disabled={disabled}
          onChange={(next) => set({ [part]: next })}
        />
      );
    if (part === 'body')
      return reads ? (
        <p className="ok-fe-inspector__note">{feLabel('httpNoBody')}</p>
      ) : (
        <>
          <Segmented
            size="sm"
            label={feLabel('httpBody')}
            value={bodyMode}
            options={(['none', 'json', 'form', 'raw'] as const).map((mode) => ({
              value: mode,
              label: labelFor(`body_${mode}`, mode),
            }))}
            onChange={(mode) => {
              if (disabled) return;
              const fields = typeof http.body === 'object' && http.body !== null ? http.body : {};
              const next = { ...http, form: mode === 'form' } as Record<string, unknown>;
              if (mode === 'none') delete next['body'];
              else if (mode === 'raw') next['body'] = typeof http.body === 'string' ? http.body : ' ';
              else next['body'] = Object.keys(fields).length > 0 ? fields : { '': '' };
              const empty = next['body'];
              const kept = tidy(next as HttpConfig);
              onConfig(empty === undefined ? kept : { ...kept, body: empty });
            }}
          />
          {bodyMode === 'json' || bodyMode === 'form' ? (
            <KeyValueRows
              key={bodyMode}
              label={feLabel('httpBody')}
              entries={http.body as Record<string, unknown>}
              refs={refs}
              titleOf={titleOf}
              disabled={disabled}
              onChange={(next) => onConfig({ ...config, body: next })}
            />
          ) : null}
          {bodyMode === 'raw' ? (
            <ValueField
              label={feLabel('httpBodyText')}
              multiline
              value={String(http.body)}
              refs={refs}
              titleOf={titleOf}
              disabled={disabled}
              onValue={(body) => onConfig({ ...config, body })}
            />
          ) : null}
        </>
      );
    if (part === 'login')
      return (
        <>
          <Choice
            label={feLabel('login')}
            value={login?.['type'] ?? ''}
            options={[
              ['', feLabel('loginNone')],
              ...LOGINS.map((entry) => [entry, labelFor(`login_${entry}`, entry)] as const),
            ]}
            disabled={disabled}
            onValue={(type) =>
              set({ login: type === '' ? undefined : { type, using: login?.['using'] ?? '' } })
            }
          />
          {login === undefined ? null : (
            <>
              <Plain
                label={feLabel('secretName')}
                hint={feLabel('secretNameHint')}
                value={login['using'] ?? ''}
                disabled={disabled}
                onValue={(using) => set({ login: { ...login, using } })}
              />
              {login['type'] === 'basic' ? (
                <Plain
                  label={feLabel('loginUser')}
                  value={login['user'] ?? ''}
                  disabled={disabled}
                  onValue={(user) => set({ login: { ...login, user } })}
                />
              ) : null}
              {login['type'] === 'header' || login['type'] === 'query' ? (
                <Plain
                  label={feLabel(login['type'] === 'header' ? 'loginHeaderName' : 'loginParamName')}
                  value={login[login['type'] === 'header' ? 'header' : 'param'] ?? ''}
                  disabled={disabled}
                  onValue={(name) =>
                    set({ login: { ...login, [login['type'] === 'header' ? 'header' : 'param']: name } })
                  }
                />
              ) : null}
            </>
          )}
        </>
      );
    if (part === 'pages') {
      if (method !== 'GET') return <p className="ok-fe-inspector__note">{feLabel('httpPagesGet')}</p>;
      const kind = String(pages?.['type'] ?? '');
      const field = (name: string, label: string, type?: 'number'): ReactElement => (
        <Plain
          label={label}
          type={type}
          value={text(pages?.[name])}
          disabled={disabled}
          onValue={(value) => {
            const next: Record<string, unknown> = { ...pages };
            if (value === '') delete next[name];
            else next[name] = type === 'number' ? Number(value) : value;
            set({ pages: next });
          }}
        />
      );
      return (
        <>
          <Choice
            label={feLabel('httpPagesKind')}
            value={kind}
            options={[
              ['', feLabel('pages_none')],
              ...PAGES.map((entry) => [entry, labelFor(`pages_${entry}`, entry)] as const),
            ]}
            disabled={disabled}
            onValue={(type) => set({ pages: type === '' ? undefined : { ...pages, type } })}
          />
          {kind === '' ? null : (
            <>
              {field('items', feLabel('pollItems'))}
              {kind === 'page' || kind === 'offset' || kind === 'cursor'
                ? field('param', feLabel('httpPagesParam'))
                : null}
              {kind === 'cursor' ? field('cursor', feLabel('httpPagesCursor')) : null}
              {kind === 'next_url' ? field('next', feLabel('httpPagesNext')) : null}
              {field('max', feLabel('httpPagesMax'), 'number')}
            </>
          )}
        </>
      );
    }
    return (
      <>
        <Field label={feLabel('httpAccept')} hint={feLabel('httpAcceptHint')}>
          <TagInput
            label={feLabel('httpAccept')}
            value={(http.accept_status ?? []).map(String)}
            onChange={(next) =>
              set({ accept_status: next.map(Number).filter((n) => Number.isInteger(n) && n >= 100 && n < 600) })
            }
          />
        </Field>
        {method === 'POST' || method === 'PATCH' ? (
          <>
            <Switch
              label={feLabel('httpRepeatSafe')}
              checked={http.repeat_safe === true}
              disabled={disabled}
              onChange={(repeat_safe) => set({ repeat_safe })}
            />
            <p className="ok-fe-inspector__note">{feLabel('httpRepeatSafeHint')}</p>
          </>
        ) : null}
      </>
    );
  };

  return (
    <div className="ok-fe-http">
      {disabled ? null : <CurlImport onImport={(next) => onConfig(tidy(next))} />}
      <div className="ok-fe-http__line">
        <select
          className="ok-select ok-select--sm"
          aria-label={feLabel('httpMethod')}
          data-method={method}
          disabled={disabled}
          value={method}
          onChange={(event) => set({ method: event.target.value })}
        >
          {HTTP_METHODS.map((entry) => (
            <option key={entry} value={entry}>
              {entry}
            </option>
          ))}
        </select>
        <Input
          size="sm"
          className="ok-fe-mono"
          aria-label={feLabel('httpUrl')}
          placeholder={feLabel('exampleUrl')}
          spellCheck={false}
          disabled={disabled}
          value={text(http.url)}
          onChange={(event) => set({ url: event.target.value })}
        />
      </div>
      {disabled || refs.length === 0 ? null : (
        <DataSelect
          refs={refs}
          titleOf={titleOf}
          label={`${feLabel('useData')}: ${feLabel('httpUrl')}`}
          onPick={(ref) => set({ url: `${text(http.url)}${ref}` })}
        />
      )}
      <Segmented
        size="sm"
        label={feLabel('httpParts')}
        value={part}
        onChange={(next) => setPart(next as Part)}
        options={[
          { value: 'query', label: counted(feLabel('httpQuery'), size(http.query)) },
          { value: 'headers', label: counted(feLabel('httpHeaders'), size(http.headers)) },
          { value: 'body', label: counted(feLabel('httpBody'), http.body === undefined ? 0 : 1) },
          { value: 'login', label: counted(feLabel('login'), login ? 1 : 0) },
          { value: 'pages', label: counted(feLabel('httpPages'), pages ? 1 : 0) },
          { value: 'more', label: feLabel('httpMore') },
        ]}
      />
      <div className="ok-fe-http__panel">{panel()}</div>
    </div>
  );
}
