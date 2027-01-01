// The settings of what is selected: a form made from the node type's `input_schema`, the node's
// connections (the keyboard's way to make and remove them) and its problems.
import { useId, useState, type ReactElement } from 'react';
import {
  Button,
  Field,
  Icon,
  IconButton,
  Input,
  Json,
  Select,
  Switch,
  Textarea,
} from '../components.js';
import { TagInput } from '../elements.js';
import { TryStep, type StepTests } from './try-step.js';
import { CodeField } from './code-field.js';
import { HttpSettings } from './http-settings.js';
import { feLabel, isGerman, localized, portLabel, problemText, stateLabel } from './labels.js';
import {
  canConnect,
  connect,
  disconnect,
  manifestOf,
  nodeTypesOf,
  portKeyOf,
  portsOf,
  removeNodes,
  setCondition,
  setConfig,
  setOnError,
  updateNode,
} from './model.js';
import { idProblem, renameNode } from './refs.js';
import {
  callsAction,
  referencesAt,
  type DataRef,
  type PredicateManifest,
  type TriggerManifest,
} from './data.js';
import {
  ConditionField,
  DataSelect,
  MappingRows,
  NodeHelp,
  RunSettings,
  Section,
  TriggerSettings,
  ValueField,
  type ReferenceTitle,
} from './fields.js';
import { enumValue, fieldsOf, type FieldSpec } from './schema.js';
import type {
  ChangeMeta,
  FlowEdge,
  FlowGraph,
  FlowNode,
  FlowProblem,
  FlowSelection,
  NodeManifest,
  StepStates,
} from './types.js';

export interface FlowInspectorProps<S extends FlowGraph> {
  readonly spec: S;
  readonly nodeTypes: readonly NodeManifest[];
  readonly selection: FlowSelection;
  readonly problems?: readonly FlowProblem[] | undefined;
  readonly onChange?: ((next: S, meta?: ChangeMeta) => void) | undefined;
  readonly readOnly?: boolean | undefined;
  readonly stepStates?: StepStates | undefined;
  /** Event types of the registry, for the trigger and the payload's fields. */
  readonly triggers?: readonly TriggerManifest[] | undefined;
  /** Registered rules a condition may call. */
  readonly predicates?: readonly PredicateManifest[] | undefined;
  /** The tries of single steps; without it there is no "Try this step". */
  readonly tests?: StepTests | null | undefined;
  readonly onSelect?: ((next: FlowSelection) => void) | undefined;
  readonly onDelete?: ((ids: readonly string[]) => void) | undefined;
  readonly onDuplicate?: ((ids: readonly string[]) => void) | undefined;
}

/** The id is what references use; it is renamed as a whole, and everything follows. */
function IdField({
  spec,
  id,
  onRename,
}: {
  readonly spec: FlowGraph;
  readonly id: string;
  readonly onRename: (to: string) => void;
}): ReactElement {
  const field = useId();
  const [text, setText] = useState(id);
  const problem = idProblem(spec, id, text);
  const commit = (): void => {
    if (text !== id && problem === null) onRename(text);
    else setText(id);
  };
  return (
    <Field
      label={feLabel('renameId')}
      htmlFor={field}
      error={problem === null ? null : feLabel(problem === 'taken' ? 'idTaken' : 'idFormat')}
    >
      <Input
        id={field}
        size="sm"
        data-fe-id=""
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape' && text !== id) {
            event.stopPropagation();
            setText(id);
          }
        }}
      />
    </Field>
  );
}

/** A text kept while it does not parse, so half-typed JSON is not thrown away. */
function JsonField({
  label,
  value,
  disabled,
  onValue,
}: {
  readonly label: string;
  readonly value: unknown;
  readonly disabled: boolean;
  readonly onValue: (value: unknown) => void;
}): ReactElement {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  return (
    <Field label={label} htmlFor={id} error={bad ? feLabel('jsonInvalid') : null}>
      <Textarea
        id={id}
        mono
        rows={5}
        disabled={disabled}
        invalid={bad}
        value={text ?? (value === undefined ? '' : JSON.stringify(value, null, 2))}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          try {
            onValue(next.trim() === '' ? undefined : JSON.parse(next));
            setBad(false);
          } catch {
            setBad(true);
          }
        }}
        onBlur={() => {
          if (!bad) setText(null);
        }}
      />
    </Field>
  );
}

function ConfigField({
  field,
  value,
  disabled,
  missing,
  refs,
  titleOf,
  onValue,
}: {
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly field: FieldSpec;
  readonly value: unknown;
  readonly disabled: boolean;
  readonly missing: boolean;
  readonly onValue: (value: unknown) => void;
}): ReactElement {
  const id = useId();
  const error = missing ? feLabel('requiredField') : null;
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  if (field.kind === 'json')
    return <JsonField label={field.title} value={value} disabled={disabled} onValue={onValue} />;
  if (field.kind === 'boolean') {
    return (
      <div className="ok-fe-switch">
        <Switch
          id={id}
          label={field.title}
          checked={value === true}
          disabled={disabled}
          onChange={onValue}
        />
      </div>
    );
  }
  const control =
    field.kind === 'enum' ? (
      <Select
        id={id}
        label={field.title}
        value={text}
        disabled={disabled}
        invalid={missing}
        options={[
          ...(field.required && text !== '' ? [] : [{ value: '', label: '—' }]),
          ...(field.options ?? []),
        ]}
        onChange={(next) => onValue(next === '' ? undefined : next)}
      />
    ) : field.kind === 'list' ? (
      <TagInput
        id={id}
        label={field.title}
        disabled={disabled}
        value={Array.isArray(value) ? (value as string[]) : []}
        onChange={(next: readonly string[]) => onValue([...next])}
      />
    ) : field.kind === 'long' || field.kind === 'expression' ? (
      <Textarea
        id={id}
        mono={field.kind === 'expression'}
        rows={field.kind === 'long' ? 4 : 2}
        disabled={disabled}
        invalid={missing}
        value={text}
        onChange={(event) => onValue(event.target.value === '' ? undefined : event.target.value)}
      />
    ) : (
      <Input
        id={id}
        type={field.kind === 'string' ? 'text' : 'number'}
        min={field.min}
        max={field.max}
        step={field.kind === 'integer' ? 1 : undefined}
        disabled={disabled}
        invalid={missing}
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          onValue(next === '' ? undefined : field.kind === 'string' ? next : Number(next));
        }}
      />
    );
  const hint =
    field.description ??
    (field.kind === 'expression'
      ? feLabel('expressionHint')
      : field.kind === 'list'
        ? feLabel('listHint')
        : undefined);
  const referable = field.kind === 'string' || field.kind === 'long' || field.kind === 'expression';
  return (
    <div className="ok-fe-value">
      <Field label={field.title} htmlFor={id} required={field.required} hint={hint} error={error}>
        {control}
      </Field>
      {referable && !disabled ? (
        <DataSelect
          refs={refs}
          titleOf={titleOf}
          label={`${feLabel('useData')}: ${field.title}`}
          onPick={onValue}
        />
      ) : null}
    </div>
  );
}

export function FlowInspector<S extends FlowGraph>(props: FlowInspectorProps<S>): ReactElement {
  const {
    spec,
    nodeTypes,
    selection,
    problems = [],
    onChange,
    readOnly = false,
    stepStates,
    triggers,
    predicates,
    tests,
    onSelect,
    onDelete,
    onDuplicate,
  } = props;
  const editable = !readOnly && onChange !== undefined;
  const types = nodeTypesOf(nodeTypes);
  const titleOf = (id: string): string => {
    const node = spec.nodes.find((entry) => entry.id === id);
    return node === undefined ? id : localized(manifestOf(node, types)?.title, node.type);
  };
  const emit = (next: S, meta?: ChangeMeta): void => {
    if (next !== spec) onChange?.(next, meta);
  };

  const problemList = (
    list: readonly FlowProblem[],
    fields: readonly FieldSpec[] = [],
  ): ReactElement | null =>
    list.length === 0 ? null : (
      <ul className="ok-fe-inspector__problems" aria-label={feLabel('problems')}>
        {list.map((problem, index) => (
          <li key={`${problem.code}-${index}`} data-severity={problem.severity}>
            <Icon name="alert" size={14} />
            <span>
              {problemText(problem, fields.find((field) => field.name === problem.field)?.title)}
            </span>
          </li>
        ))}
      </ul>
    );

  /** Settings of the flow as a whole; reachable with its start selected or with nothing. */
  const flowSettings = (): ReactElement | null => {
    const failure = (spec as { failure?: { partial_failure_policy?: string } }).failure;
    const policy = failure?.partial_failure_policy;
    return policy === undefined ? null : (
      <Section title={feLabel('flowSettings')}>
        <Field label={feLabel('onFailure')} htmlFor="fe-on-failure">
          <select
            id="fe-on-failure"
            className="ok-select ok-select--sm"
            disabled={!editable}
            value={policy}
            onChange={(event) =>
              emit({
                ...spec,
                failure: { ...failure, partial_failure_policy: event.target.value },
              } as S)
            }
          >
            {['stop', 'compensate'].includes(policy) ? null : (
              <option value={policy}>{policy}</option>
            )}
            <option value="stop">{feLabel('failStop')}</option>
            <option value="compensate">{feLabel('failCompensate')}</option>
          </select>
        </Field>
      </Section>
    );
  };

  const renderEdge = (edge: FlowEdge): ReactElement => {
    const source = spec.nodes.find((entry) => entry.id === edge.from.node_id);
    const manifest = source === undefined ? undefined : manifestOf(source, types);
    const branches = source?.type === 'condition' || source?.type === 'branch';
    const key = source === undefined ? 'next' : portKeyOf(source, manifest, edge);
    const port =
      source === undefined
        ? undefined
        : portsOf(source, manifest, spec.edges).find((entry) => entry.key === key);
    return (
      <div className="ok-fe-inspector" key={`edge-${edge.id}`}>
        <p className="ok-fe-inspector__title">{feLabel('connection')}</p>
        <dl className="ok-fe-facts">
          <dt>{feLabel('from')}</dt>
          <dd>{titleOf(edge.from.node_id)}</dd>
          <dt>{feLabel('to')}</dt>
          <dd>{titleOf(edge.to.node_id)}</dd>
          {port === undefined || port.kind === 'next' ? null : (
            <>
              <dt>{feLabel('port')}</dt>
              <dd>{portLabel(port)}</dd>
            </>
          )}
        </dl>
        {problemList(problems.filter((problem) => problem.edge_id === edge.id))}
        {!branches ? null : edge.condition === undefined ? (
          <>
            <p className="ok-fe-inspector__note">{feLabel('defaultPath')}</p>
            {editable ? (
              <Button size="sm" icon="filter" onClick={() => emit(setCondition(spec, edge.id, ''))}>
                {feLabel('addCondition')}
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <ConditionField
              key={edge.id}
              value={edge.condition}
              refs={referencesAt(spec, types, edge.from.node_id, triggers)}
              titleOf={titleOf}
              predicates={predicates}
              disabled={!editable}
              onValue={(condition) =>
                emit(setCondition(spec, edge.id, condition), {
                  coalesce: `condition:${edge.id}`,
                })
              }
            />
            {editable ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => emit(setCondition(spec, edge.id, undefined))}
              >
                {feLabel('makeDefault')}
              </Button>
            ) : null}
          </>
        )}
        {editable ? (
          <div className="ok-fe-inspector__actions">
            <Button
              size="sm"
              icon="trash"
              variant="danger-ghost"
              onClick={() => {
                emit(disconnect(spec, edge.id));
                onSelect?.({ nodes: [], edge: null });
              }}
            >
              {feLabel('deleteConnection')}
            </Button>
          </div>
        ) : null}
      </div>
    );
  };

  const renderNode = (node: FlowNode): ReactElement => {
    const manifest = manifestOf(node, types);
    const fields = fieldsOf(manifest?.input_schema, isGerman());
    const own = problems.filter((problem) => problem.node_id === node.id);
    const missing = new Set(
      own.filter((problem) => problem.code === 'config_missing').map((problem) => problem.field),
    );
    const known = new Set(fields.map((field) => field.name));
    const ports = portsOf(node, manifest, spec.edges);
    const incoming = spec.edges.filter((entry) => entry.to.node_id === node.id);
    const state =
      stepStates === undefined
        ? undefined
        : stepStates instanceof Map
          ? (stepStates.get(node.id) as string | undefined)
          : (stepStates as Record<string, string>)[node.id];
    const row = (entry: FlowEdge, other: string, prefix: string): ReactElement => (
      <li key={entry.id}>
        <button
          type="button"
          className="ok-fe-link"
          onClick={() => onSelect?.({ nodes: [], edge: entry.id })}
        >
          {prefix === '' ? null : <span className="ok-fe-link__port">{prefix}</span>}
          <span>{titleOf(other)}</span>
        </button>
        {editable ? (
          <IconButton
            size="sm"
            icon="close"
            label={feLabel('removeConnection', { name: titleOf(other) })}
            onClick={() => emit(disconnect(spec, entry.id))}
          />
        ) : null}
      </li>
    );
    const refs = referencesAt(spec, types, node.id, triggers);
    const action = callsAction(node, manifest);
    const product = action && manifest?.action_id !== undefined;
    const configless = ['branch', 'condition', 'parallel', 'end'].includes(node.type);
    const runs =
      !configless &&
      !['trigger', 'join', 'approval', 'error_handler', 'transform'].includes(node.type);
    const mapping = node.input_mapping ?? {};
    const putMapping = (next: Readonly<Record<string, string>>): void =>
      emit(
        updateNode(spec, node.id, (was) => {
          const { input_mapping: _old, ...kept } = was;
          return Object.keys(next).length === 0 ? kept : { ...kept, input_mapping: { ...next } };
        }),
        { coalesce: `input:${node.id}` },
      );
    const configFields = fields.map((field) => (
      <ConfigField
        key={field.name}
        field={field}
        value={node.config[field.name]}
        disabled={!editable}
        missing={missing.has(field.name)}
        refs={refs}
        titleOf={titleOf}
        onValue={(value) => {
          const typed =
            field.kind === 'enum' && typeof value === 'string'
              ? enumValue(manifest?.input_schema, field.name, value)
              : value;
          emit(setConfig(spec, node.id, field.name, typed), {
            coalesce: `config:${node.id}:${field.name}`,
          });
        }}
      />
    ));
    const other = (shown: ReadonlySet<string>): ReactElement | null => {
      const left = Object.fromEntries(
        Object.entries(node.config).filter(([name]) => !shown.has(name)),
      );
      return Object.keys(left).length === 0 ? null : (
        <div>
          <p className="ok-fe-inspector__note">{feLabel('otherConfig')}</p>
          <Json value={left} />
        </div>
      );
    };
    const rows = (
      label: string,
      entries: Readonly<Record<string, string>>,
      onChange: (next: Readonly<Record<string, string>>) => void,
    ): ReactElement => (
      <MappingRows
        label={label}
        entries={entries}
        onChange={onChange}
        refs={refs}
        titleOf={titleOf}
        disabled={!editable}
      />
    );
    const settings = (): ReactElement | null => {
      if (node.type === 'trigger')
        return (
          <>
            <Section title={feLabel('settings')}>
              <TriggerSettings
                trigger={spec.trigger}
                triggers={triggers}
                disabled={!editable}
                onChange={(trigger) =>
                  emit({ ...spec, trigger }, { coalesce: `trigger:${trigger.kind ?? ''}` })
                }
              />
              {fields.length === 0 ? null : configFields}
            </Section>
            {flowSettings()}
          </>
        );
      if (node.type === 'end') return null;
      if (node.type === 'http')
        return (
          <Section title={feLabel('settings')}>
            <HttpSettings
              key={node.id}
              config={node.config}
              refs={refs}
              titleOf={titleOf}
              disabled={!editable}
              onConfig={(config) =>
                emit(
                  updateNode(spec, node.id, (was) => ({ ...was, config })),
                  { coalesce: `config:${node.id}` },
                )
              }
            />
          </Section>
        );
      if (node.type === 'code')
        return (
          <Section title={feLabel('settings')}>
            <CodeSettings
              code={String(node.config['code'] ?? '')}
              disabled={!editable}
              onCode={(code) =>
                emit(
                  updateNode(spec, node.id, (was) => ({ ...was, config: { ...was.config, code } })),
                  { coalesce: `code:${node.id}` },
                )
              }
            />
            {rows(feLabel('codeInputs'), mapping, (next) =>
              emit(
                updateNode(spec, node.id, (was) => ({ ...was, input_mapping: { ...next } })),
                { coalesce: `inputs:${node.id}` },
              ),
            )}
          </Section>
        );
      if (configless) return other(new Set());
      if (product) {
        // The Action reads `input_mapping`; a member of the same name in `config` never reaches it.
        const stray = fields.filter((field) => node.config[field.name] !== undefined);
        const extra = Object.fromEntries(
          Object.entries(mapping).filter(([name]) => !known.has(name)),
        );
        if (fields.length === 0 && Object.keys(mapping).length === 0 && !editable) return null;
        return (
          <Section title={feLabel('inputs')}>
            {stray.length === 0 || !editable ? null : (
              <Button
                size="sm"
                icon="arrow-right"
                onClick={() =>
                  emit(
                    updateNode(spec, node.id, (was) => {
                      const config = { ...was.config };
                      const inputs = { ...was.input_mapping };
                      for (const field of stray) {
                        inputs[field.name] ??= String(config[field.name]);
                        delete config[field.name];
                      }
                      return { ...was, config, input_mapping: inputs };
                    }),
                  )
                }
              >
                {feLabel('moveToInputs')}
              </Button>
            )}
            {fields.map((field) => (
              <ValueField
                key={field.name}
                label={field.title}
                value={mapping[field.name] ?? ''}
                required={field.required}
                multiline={field.kind === 'long'}
                disabled={!editable}
                refs={refs}
                titleOf={titleOf}
                error={missing.has(field.name) ? feLabel('requiredField') : null}
                onValue={(value) => {
                  const { [field.name]: _old, ...rest } = mapping;
                  putMapping(value === '' ? rest : { ...mapping, [field.name]: value });
                }}
              />
            ))}
            {Object.keys(extra).length === 0 && fields.length > 0
              ? null
              : rows(feLabel('inputs'), extra, (next) =>
                  putMapping({
                    ...Object.fromEntries(
                      Object.entries(mapping).filter(([name]) => known.has(name)),
                    ),
                    ...next,
                  }),
                )}
          </Section>
        );
      }
      if (node.type === 'transform') {
        const mappings = (node.config['mappings'] ?? {}) as Record<string, unknown>;
        return (
          <Section title={feLabel('mappings')}>
            {rows(
              feLabel('mappings'),
              Object.fromEntries(
                Object.entries(mappings).map(([name, value]) => [name, String(value)]),
              ),
              (next) =>
                emit(setConfig(spec, node.id, 'mappings', next), {
                  coalesce: `mappings:${node.id}`,
                }),
            )}
          </Section>
        );
      }
      const open = node.type === 'action' || node.type === 'subflow';
      return (
        <>
          {fields.length === 0 && Object.keys(node.config).length === 0 ? null : (
            <Section title={feLabel('settings')}>
              {configFields}
              {fields.length === 0 ? (
                <JsonField
                  label={feLabel('configJson')}
                  value={node.config}
                  disabled={!editable}
                  onValue={(value) => {
                    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
                      emit(
                        updateNode(spec, node.id, (was) => ({
                          ...was,
                          config: value as Record<string, unknown>,
                        })),
                        { coalesce: `config:${node.id}` },
                      );
                    }
                  }}
                />
              ) : (
                other(known)
              )}
            </Section>
          )}
          {open || node.input_mapping !== undefined ? (
            <Section title={feLabel('inputs')}>
              {rows(feLabel('inputs'), mapping, putMapping)}
            </Section>
          ) : null}
        </>
      );
    };
    return (
      <div className="ok-fe-inspector" key={`node-${node.id}`}>
        <div>
          <p className="ok-fe-inspector__title">
            {localized(manifest?.title, feLabel('unknownType'))}
          </p>
          {editable ? null : (
            <p className="ok-fe-inspector__note">
              {feLabel('nodeId')}: <code>{node.id}</code>
            </p>
          )}
          <NodeHelp
            type={node.type}
            description={
              manifest?.description === undefined ? undefined : localized(manifest.description)
            }
          />
          {state === undefined ? null : (
            <p className="ok-fe-inspector__note">{stateLabel(state as never)}</p>
          )}
        </div>
        {problemList(own, fields)}
        {editable ? (
          <IdField
            key={node.id}
            spec={spec}
            id={node.id}
            onRename={(to) => {
              emit(renameNode(spec, node.id, to));
              onSelect?.({ nodes: [to], edge: null });
            }}
          />
        ) : null}

        {settings()}
        {tests && node.type !== 'trigger' && node.type !== 'end' ? (
          <Section title={feLabel('tryStep')}>
            <TryStep nodeId={node.id} tests={tests} />
          </Section>
        ) : null}
        {runs ? (
          <Section title={feLabel('whenFails')}>
            <RunSettings
              node={node}
              disabled={!editable}
              undo={node.compensation !== undefined}
              onChange={(next) =>
                emit(
                  updateNode(spec, node.id, () => next),
                  { coalesce: `run:${node.id}` },
                )
              }
            />
          </Section>
        ) : null}

        <section className="ok-fe-inspector__section" aria-label={feLabel('connections')}>
          <h3 className="ok-fe-group">{feLabel('connections')}</h3>
          {ports.map((port) => {
            const out = spec.edges.filter(
              (entry) =>
                entry.from.node_id === node.id && portKeyOf(node, manifest, entry) === port.key,
            );
            const targets = spec.nodes.filter(
              (entry) => canConnect(spec, types, node.id, port.key, entry.id).ok,
            );
            const label = portLabel(port);
            return (
              <div key={port.key} className="ok-fe-port-block">
                <p className="ok-fe-inspector__note">
                  {port.kind === 'next' ? feLabel('outgoing') : label}
                </p>
                {out.length === 0 ? (
                  <p className="ok-fe-inspector__note">{feLabel('none')}</p>
                ) : (
                  <ul className="ok-fe-links">
                    {out.map((entry) => row(entry, entry.to.node_id, ''))}
                  </ul>
                )}
                {editable && targets.length > 0 ? (
                  <Select
                    size="sm"
                    label={
                      port.kind === 'next'
                        ? feLabel('connectTo')
                        : feLabel('connectPortTo', { port: label })
                    }
                    value=""
                    options={[
                      { value: '', label: feLabel('connectTo') },
                      ...targets.map((entry) => ({
                        value: entry.id,
                        label: `${titleOf(entry.id)} (${entry.id})`,
                      })),
                    ]}
                    onChange={(target) => emit(connect(spec, types, node.id, port.key, target))}
                  />
                ) : null}
              </div>
            );
          })}
          {node.type === 'trigger' ? null : (
            <div className="ok-fe-port-block">
              <p className="ok-fe-inspector__note">{feLabel('incoming')}</p>
              {incoming.length === 0 ? (
                <p className="ok-fe-inspector__note">{feLabel('none')}</p>
              ) : (
                <ul className="ok-fe-links">
                  {incoming.map((entry) => row(entry, entry.from.node_id, ''))}
                </ul>
              )}
            </div>
          )}
          {node.type === 'end' ||
          node.type === 'trigger' ||
          (!editable && node.on_error === undefined) ? null : (
            <Field label={feLabel('onError')} htmlFor={`fe-err-${node.id}`}>
              <Select
                id={`fe-err-${node.id}`}
                size="sm"
                disabled={!editable}
                value={node.on_error ?? ''}
                options={[
                  { value: '', label: feLabel('onErrorNone') },
                  ...spec.nodes
                    .filter((entry) => entry.id !== node.id && entry.type !== 'trigger')
                    .map((entry) => ({
                      value: entry.id,
                      label: `${titleOf(entry.id)} (${entry.id})`,
                    })),
                ]}
                onChange={(target) =>
                  emit(setOnError(spec, node.id, target === '' ? undefined : target))
                }
              />
            </Field>
          )}
        </section>

        {editable ? (
          <div className="ok-fe-inspector__actions">
            <Button
              size="sm"
              icon="copy"
              disabled={node.type === 'trigger'}
              onClick={() => onDuplicate?.([node.id])}
            >
              {feLabel('duplicate')}
            </Button>
            <Button
              size="sm"
              icon="trash"
              variant="danger-ghost"
              disabled={removeNodes(spec, [node.id]) === spec}
              onClick={() => onDelete?.([node.id])}
            >
              {feLabel('delete')}
            </Button>
          </div>
        ) : null}
      </div>
    );
  };

  const edge =
    selection.edge === null ? undefined : spec.edges.find((entry) => entry.id === selection.edge);
  if (edge !== undefined) return renderEdge(edge);
  const node =
    selection.nodes.length === 1
      ? spec.nodes.find((entry) => entry.id === selection.nodes[0])
      : undefined;
  if (node !== undefined) return renderNode(node);
  if (selection.nodes.length > 1) {
    return (
      <div className="ok-fe-inspector">
        <p className="ok-fe-inspector__title">
          {feLabel('nodesSelected', { count: selection.nodes.length })}
        </p>
        {editable ? (
          <div className="ok-fe-inspector__actions">
            <Button size="sm" icon="copy" onClick={() => onDuplicate?.(selection.nodes)}>
              {feLabel('duplicate')}
            </Button>
            <Button
              size="sm"
              icon="trash"
              variant="danger-ghost"
              onClick={() => onDelete?.(selection.nodes)}
            >
              {feLabel('delete')}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="ok-fe-inspector">
      <p className="ok-fe-inspector__note">{feLabel('nothingSelected')}</p>
      {flowSettings()}
    </div>
  );
}

function CodeSettings({
  code,
  disabled,
  onCode,
}: {
  readonly code: string;
  readonly disabled: boolean;
  readonly onCode: (code: string) => void;
}): ReactElement {
  const id = useId();
  return (
    <Field label={feLabel('codeLabel')} htmlFor={id} hint={feLabel('codeHint')}>
      <CodeField id={id} value={code} disabled={disabled} onValue={onCode} />
    </Field>
  );
}
