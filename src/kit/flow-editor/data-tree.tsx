// A value as a tree that opens: what a step got and put out. A member can be copied as the
// expression that names it.
import { useState, type ReactElement } from 'react';
import { Icon } from '../components.js';
import { feLabel } from './labels.js';
import { referenceTo } from './run-model.js';

type Path = readonly (string | number)[];
const CHILDREN = 100;

const preview = (value: unknown): string => {
  if (Array.isArray(value)) return `[ ${value.length} ]`;
  if (value !== null && typeof value === 'object') return `{ ${Object.keys(value).slice(0, 3).join(', ')}${Object.keys(value).length > 3 ? ', …' : ''} }`;
  return typeof value === 'string' ? `"${value}"` : String(value);
};

function Branch({
  name,
  value,
  path,
  node,
  onCopy,
  open: initially,
}: {
  readonly name: string;
  readonly value: unknown;
  readonly path: Path;
  readonly node: string | undefined;
  readonly onCopy: (expression: string) => void;
  readonly open: boolean;
}): ReactElement {
  const [open, setOpen] = useState(initially);
  const nested = value !== null && typeof value === 'object';
  const entries: readonly (readonly [string | number, unknown])[] = !nested
    ? []
    : Array.isArray(value)
      ? value.map((item, index) => [index, item] as const)
      : Object.entries(value);
  const type = value === null ? 'null' : Array.isArray(value) ? 'list' : typeof value;
  return (
    <li className="ok-fe-tree__item">
      <div className="ok-fe-tree__row">
        {nested ? (
          <button type="button" className="ok-fe-tree__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
            <span className="ok-fe-tree__name">{name}</span>
          </button>
        ) : (
          <span className="ok-fe-tree__name ok-fe-tree__name--leaf">{name}</span>
        )}
        <span className="ok-fe-tree__value" data-type={type}>
          {nested && open ? '' : preview(value)}
        </span>
        {node === undefined || path.length === 0 ? null : (
          <button
            type="button"
            className="ok-fe-tree__copy"
            aria-label={`${feLabel('copyReference')}: ${name}`}
            title={referenceTo(node, path)}
            onClick={() => onCopy(referenceTo(node, path))}
          >
            <Icon name="copy" size={12} />
          </button>
        )}
      </div>
      {nested && open ? (
        <ul className="ok-fe-tree__list">
          {entries.slice(0, CHILDREN).map(([key, child]) => (
            <Branch key={key} name={String(key)} value={child} path={[...path, key]} node={node} onCopy={onCopy} open={false} />
          ))}
          {entries.length > CHILDREN ? (
            <li className="ok-fe-tree__item ok-fe-tree__more">{feLabel('moreEntries', { count: entries.length - CHILDREN })}</li>
          ) : null}
        </ul>
      ) : null}
    </li>
  );
}

export function DataTree({
  value,
  node,
  label,
}: {
  readonly value: unknown;
  /** The step the value came from; with it each member can be copied as `{{ steps.… }}`. */
  readonly node?: string | undefined;
  readonly label: string;
}): ReactElement {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (expression: string): void => {
    setCopied(expression);
    void globalThis.navigator?.clipboard?.writeText(expression).catch(() => {});
  };
  const nested = value !== null && typeof value === 'object';
  const entries = nested ? Object.entries(value as Record<string, unknown>) : [['value', value] as const];
  return (
    <div className="ok-fe-tree" role="group" aria-label={label}>
      {entries.length === 0 ? (
        <p className="ok-fe-inspector__note">{feLabel('noData')}</p>
      ) : (
        <ul className="ok-fe-tree__list ok-fe-tree__list--root">
          {entries.slice(0, CHILDREN).map(([key, child]) => (
            <Branch key={key} name={key} value={child} path={[key]} node={node} onCopy={copy} open={entries.length <= 3} />
          ))}
        </ul>
      )}
      <p className="ok-fe-tree__copied" role="status">
        {copied === null ? '' : `${feLabel('copied')} ${copied}`}
      </p>
    </div>
  );
}
