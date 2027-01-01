// Fields that know the flow's data: a value picker, the condition builder, the trigger's settings,
// retries and timeouts, and a short explanation of every step type.
import { useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  Button,
  Field,
  IconButton,
  Input,
  Segmented,
  Switch,
  Textarea,
  cx,
} from '../components.js';
import {
  MINUTE_STEPS,
  OPERATORS,
  PREDICATE,
  RETRY_CLASSES,
  WEEKDAYS,
  formatCondition,
  formatRecurrence,
  formatReference,
  fromOperand,
  isReference,
  needsOperand,
  parseCondition,
  parseRecurrence,
  referencePath,
  referencesIn,
  toOperand,
  type ConditionOperator,
  type DataRef,
  type Frequency,
  type PredicateManifest,
  type Recurrence,
  type TriggerManifest,
} from './data.js';
import { feLabel, isLabelKey, localized, type FlowEditorLabel } from './labels.js';
import type { FlowNode, FlowPoll, FlowTrigger, FlowWebhook } from './types.js';

/** The label of a key made at run time, or the fallback. */
export const labelFor = (key: string, fallback: string): string =>
  isLabelKey(key) ? feLabel(key as FlowEditorLabel) : fallback;

export type ReferenceTitle = (nodeId: string) => string;

function RefOptions({
  refs,
  titleOf,
  asPath,
}: {
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly asPath?: boolean | undefined;
}): ReactElement {
  const groups = [...new Set(refs.map((entry) => entry.node))];
  return (
    <>
      {groups.map((node) => (
        <optgroup
          key={node ?? ''}
          label={node === null ? feLabel('fromTrigger') : `${titleOf(node)} (${node})`}
        >
          {refs
            .filter((entry) => entry.node === node)
            .map((entry) => {
              const rest = entry.path.split('.').slice(node === null ? 2 : 2);
              return (
                <option key={entry.ref} value={entry.ref}>
                  {asPath === true
                    ? entry.path
                    : rest.length === 0
                      ? feLabel('wholeOutput')
                      : rest.join('.')}
                  {entry.type === undefined ? '' : ` · ${entry.type}`}
                </option>
              );
            })}
        </optgroup>
      ))}
    </>
  );
}

/** "Use data": puts a reference in place of what a field holds. */
export function DataSelect({
  refs,
  titleOf,
  onPick,
  label,
}: {
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly onPick: (ref: string) => void;
  readonly label: string;
}): ReactElement | null {
  if (refs.length === 0) return null;
  return (
    <select
      className="ok-select ok-select--sm ok-fe-data"
      data-fe-data=""
      aria-label={label}
      value=""
      onChange={(event) => {
        if (event.target.value !== '') onPick(event.target.value);
      }}
    >
      <option value="">{feLabel('useData')}</option>
      <RefOptions refs={refs} titleOf={titleOf} />
    </select>
  );
}

/** A text that may instead be one value of the run. */
export function ValueField({
  label,
  value,
  onValue,
  refs,
  titleOf,
  disabled,
  multiline,
  required,
  hint,
  error,
}: {
  readonly label: string;
  readonly value: string;
  readonly onValue: (value: string) => void;
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly disabled?: boolean | undefined;
  readonly multiline?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly hint?: string | undefined;
  readonly error?: string | null | undefined;
}): ReactElement {
  const id = useId();
  const shared = {
    id,
    disabled: disabled === true,
    value,
    spellCheck: false,
  };
  // A reference is the whole value: text around it is not filled in.
  const mixed = value.includes('{{') && !isReference(value.trim());
  return (
    <div className="ok-fe-value">
      <Field
        label={label}
        htmlFor={id}
        required={required}
        hint={hint}
        error={error ?? (mixed ? feLabel('problem_expression_error') : null)}
      >
        {multiline === true ? (
          <Textarea {...shared} rows={3} onChange={(event) => onValue(event.target.value)} />
        ) : (
          <Input {...shared} size="sm" onChange={(event) => onValue(event.target.value)} />
        )}
      </Field>
      {disabled === true ? null : (
        <DataSelect
          refs={refs}
          titleOf={titleOf}
          label={`${feLabel('useData')}: ${label}`}
          onPick={onValue}
        />
      )}
    </div>
  );
}

/** Named members, each a text or a value of the run: action inputs, transform and child-flow maps. */
export function MappingRows({
  label,
  entries,
  onChange,
  refs,
  titleOf,
  disabled,
  nameProblem,
}: {
  readonly label: string;
  readonly entries: Readonly<Record<string, string>>;
  readonly onChange: (next: Readonly<Record<string, string>>) => void;
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly disabled: boolean;
  readonly nameProblem?: RegExp | undefined;
}): ReactElement {
  const [name, setName] = useState('');
  const fits = (nameProblem ?? /^[a-z][a-z0-9_]{0,27}$/).test(name) && !(name in entries);
  const id = useId();
  const add = (): void => {
    if (!fits) return;
    onChange({ ...entries, [name]: '' });
    setName('');
  };
  return (
    <div className="ok-fe-mapping" role="group" aria-label={label}>
      {Object.entries(entries).map(([key, value]) => (
        <div className="ok-fe-mapping__row" key={key}>
          <ValueField
            label={key}
            value={value}
            refs={refs}
            titleOf={titleOf}
            disabled={disabled}
            onValue={(next) => onChange({ ...entries, [key]: next })}
          />
          {disabled ? null : (
            <IconButton
              size="sm"
              icon="close"
              label={feLabel('removeInput', { name: key })}
              onClick={() => {
                const { [key]: _gone, ...rest } = entries;
                onChange(rest);
              }}
            />
          )}
        </div>
      ))}
      {disabled ? null : (
        <div className="ok-fe-mapping__add">
          <Input
            id={id}
            size="sm"
            aria-label={feLabel('newInputName')}
            placeholder={feLabel('newInputName')}
            spellCheck={false}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                add();
              }
            }}
          />
          <Button size="sm" icon="plus" disabled={!fits} onClick={add}>
            {feLabel('add')}
          </Button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ conditions

const OTHER = '__other';

/** Choose a value of the run, or write its path. */
function RefPicker({
  value,
  onValue,
  refs,
  titleOf,
  disabled,
}: {
  readonly value: string;
  readonly onValue: (ref: string) => void;
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly disabled: boolean;
}): ReactElement {
  const id = useId();
  const listed = refs.some((entry) => entry.ref === value);
  const [other, setOther] = useState(value !== '' && !listed);
  const custom = other || (value !== '' && !listed);
  const path = referencePath(value)?.join('.') ?? value;
  return (
    <Field label={feLabel('conditionValue')} htmlFor={id}>
      <select
        id={id}
        className="ok-select ok-select--sm"
        data-fe-condition=""
        disabled={disabled}
        value={custom ? OTHER : value}
        onChange={(event) => {
          setOther(event.target.value === OTHER);
          if (event.target.value !== OTHER) onValue(event.target.value);
        }}
      >
        <option value="">{feLabel('chooseValue')}</option>
        <RefOptions refs={refs} titleOf={titleOf} asPath />
        <option value={OTHER}>{feLabel('otherPath')}</option>
      </select>
      {custom ? (
        <Input
          size="sm"
          className="ok-fe-mono"
          aria-label={feLabel('valuePath')}
          placeholder="trigger.payload.total"
          spellCheck={false}
          disabled={disabled}
          value={path}
          onChange={(event) => {
            const text = event.target.value;
            onValue(
              /^(steps|trigger)\.[\w.]+$/.test(text) ? formatReference(text.split('.')) : text,
            );
          }}
        />
      ) : null}
    </Field>
  );
}

interface Draft {
  readonly left: string;
  readonly op: ConditionOperator;
  readonly operand: string;
}

const draftOf = (value: string): Draft => {
  const parsed = parseCondition(value);
  return parsed.condition === undefined
    ? { left: '', op: '==', operand: '' }
    : {
        left: parsed.condition.left,
        op: parsed.condition.op,
        operand: fromOperand(parsed.condition.right),
      };
};

/** Whether the builder can show a condition without losing any of it. */
const buildable = (value: string): boolean =>
  value.trim() === '' || parseCondition(value).condition !== undefined;

function ConditionBuilder({
  value,
  onValue,
  refs,
  titleOf,
  disabled,
}: {
  readonly value: string;
  readonly onValue: (value: string) => void;
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly disabled: boolean;
}): ReactElement {
  const [draft, setDraft] = useState(() => draftOf(value));
  // Undo and other outside changes replace what is being built.
  const written = useRef(value);
  if (written.current !== value) {
    written.current = value;
    setDraft(draftOf(value));
  }
  const opId = useId();
  const operandId = useId();
  const type = refs.find((entry) => entry.ref === draft.left)?.type;
  const put = (next: Draft): void => {
    setDraft(next);
    const right = toOperand(next.operand, type);
    const text =
      next.left === ''
        ? ''
        : formatCondition({ left: next.left, op: next.op, right: right ?? next.operand });
    written.current = text;
    onValue(text);
  };
  return (
    <div className="ok-fe-builder">
      <RefPicker
        value={draft.left}
        refs={refs}
        titleOf={titleOf}
        disabled={disabled}
        onValue={(left) => put({ ...draft, left })}
      />
      <Field label={feLabel('conditionOperator')} htmlFor={opId}>
        <select
          id={opId}
          className="ok-select ok-select--sm"
          disabled={disabled}
          value={draft.op}
          onChange={(event) => put({ ...draft, op: event.target.value as ConditionOperator })}
        >
          {OPERATORS.map((op) => (
            <option key={op} value={op}>
              {feLabel(OPERATOR_LABEL[op])}
            </option>
          ))}
        </select>
      </Field>
      {needsOperand(draft.op) ? (
        <ValueField
          label={feLabel('conditionOperand')}
          value={draft.operand}
          refs={refs}
          titleOf={titleOf}
          disabled={disabled}
          onValue={(operand) => put({ ...draft, operand })}
        />
      ) : null}
      {draft.left === '' ? null : (
        <code className="ok-fe-preview" data-fe-preview="">
          {value}
        </code>
      )}
    </div>
  );
}

const OPERATOR_LABEL: Readonly<Record<ConditionOperator, FlowEditorLabel>> = {
  truthy: 'opTruthy',
  not_empty: 'opNotEmpty',
  '==': 'opEq',
  '!=': 'opNe',
  '<': 'opLt',
  '<=': 'opLte',
  '>': 'opGt',
  '>=': 'opGte',
  contains: 'opContains',
};

/** What is wrong with a condition as it stands, in words; `null` when it is sound. */
export function conditionMessage(
  value: string,
  refs: readonly DataRef[],
  predicates: readonly PredicateManifest[] = [],
): string | null {
  const text = value.trim();
  if (text === '') return feLabel('problem_condition_missing');
  const rule = PREDICATE.exec(text);
  if (rule !== null) {
    const found = predicates.find((entry) => entry.predicate_id === rule[1]);
    if (found === undefined) return predicates.length === 0 ? null : feLabel('unknownRule');
    const given = [
      ...(rule[2] as string).matchAll(
        /([A-Za-z_]\w*)=(\{\{[^{}]*\}\}|'[^']*'|"[^"]*"|-?\d+(\.\d+)?|true|false|null)/g,
      ),
    ].map((entry) => entry[1]);
    const missing = ruleInputs(found).filter((name) => !given.includes(name));
    return missing.length === 0 ? null : feLabel('ruleNeeds', { names: missing.join(', ') });
  }
  const parsed = parseCondition(text);
  if (parsed.problem !== undefined)
    return labelFor(`problem_condition_${parsed.problem}`, parsed.problem);
  const unknown = referencesIn(text).find(
    (used) =>
      used.includes('steps.') &&
      !refs.some((entry) => entry.node !== null && used.includes(`steps.${entry.node}`)),
  );
  return unknown === undefined ? null : feLabel('problem_reference_not_upstream');
}

function ruleInputs(rule: PredicateManifest): readonly string[] {
  const schema = rule.input_schema ?? {};
  const required = schema['required'];
  if (Array.isArray(required)) return required as string[];
  return Object.keys((schema['properties'] as object | undefined) ?? {});
}

/** The condition of a path: built from parts, or written out; checked as it changes. */
export function ConditionField({
  value,
  onValue,
  refs,
  titleOf,
  predicates = [],
  disabled,
}: {
  readonly value: string;
  readonly onValue: (value: string) => void;
  readonly refs: readonly DataRef[];
  readonly titleOf: ReferenceTitle;
  readonly predicates?: readonly PredicateManifest[] | undefined;
  readonly disabled: boolean;
}): ReactElement {
  const id = useId();
  const [written, setWritten] = useState(!buildable(value));
  const free = written || !buildable(value);
  const message = conditionMessage(value, refs, predicates);
  return (
    <div className="ok-fe-condition">
      <Segmented
        size="sm"
        label={feLabel('condition')}
        value={free ? 'write' : 'build'}
        options={[
          { value: 'build', label: feLabel('conditionBuild') },
          { value: 'write', label: feLabel('conditionWrite') },
        ]}
        onChange={(mode) => setWritten(mode === 'write')}
      />
      {free ? (
        <>
          <Field label={feLabel('condition')} htmlFor={id} hint={feLabel('conditionHint')}>
            <Textarea
              id={id}
              mono
              rows={3}
              data-fe-condition=""
              disabled={disabled}
              value={value}
              onChange={(event) => onValue(event.target.value)}
            />
          </Field>
          {disabled ? null : (
            <DataSelect
              refs={refs}
              titleOf={titleOf}
              label={`${feLabel('useData')}: ${feLabel('condition')}`}
              onPick={(ref) => onValue(value.trim() === '' ? ref : `${value.trimEnd()} ${ref}`)}
            />
          )}
          {disabled || predicates.length === 0 ? null : (
            <select
              className="ok-select ok-select--sm"
              aria-label={feLabel('useRule')}
              value=""
              onChange={(event) => {
                const rule = predicates.find((entry) => entry.predicate_id === event.target.value);
                if (rule === undefined) return;
                const args = ruleInputs(rule).map((name) => `${name}=''`);
                onValue([`predicate:${rule.predicate_id}`, ...args].join(' '));
              }}
            >
              <option value="">{feLabel('useRule')}</option>
              {predicates.map((rule) => (
                <option key={rule.predicate_id} value={rule.predicate_id}>
                  {localized(rule.title, rule.predicate_id)}
                </option>
              ))}
            </select>
          )}
        </>
      ) : (
        <ConditionBuilder
          value={value}
          onValue={onValue}
          refs={refs}
          titleOf={titleOf}
          disabled={disabled}
        />
      )}
      {message === null ? (
        <p className="ok-fe-check" data-ok="true" role="status">
          {feLabel('conditionSound')}
        </p>
      ) : (
        <p className="ok-fe-check" role="status">
          {message}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ trigger

const RECURRENCE: Recurrence = {
  frequency: 'DAILY',
  interval: 15,
  hour: 9,
  minute: 0,
  days: ['MO'],
  monthDay: 1,
};

const two = (value: number): string => String(value).padStart(2, '0');

function NumberSelect({
  label,
  value,
  values,
  disabled,
  onValue,
}: {
  readonly label: string;
  readonly value: number;
  readonly values: readonly number[];
  readonly disabled: boolean;
  readonly onValue: (value: number) => void;
}): ReactElement {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <select
        id={id}
        className="ok-select ok-select--sm"
        disabled={disabled}
        value={value}
        onChange={(event) => onValue(Number(event.target.value))}
      >
        {values.map((entry) => (
          <option key={entry} value={entry}>
            {entry}
          </option>
        ))}
      </select>
    </Field>
  );
}

function ScheduleSettings({
  schedule,
  disabled,
  onChange,
}: {
  readonly schedule: NonNullable<FlowTrigger['schedule']>;
  readonly disabled: boolean;
  readonly onChange: (next: NonNullable<FlowTrigger['schedule']>) => void;
}): ReactElement {
  const ids = [useId(), useId(), useId()] as const;
  const parsed = parseRecurrence(schedule.rrule);
  const rule = parsed ?? RECURRENCE;
  const put = (change: Partial<Recurrence>): void => {
    const next = { ...rule, ...change };
    // A week without a day cannot be scheduled; it starts on Monday until others are chosen.
    if (next.days.length === 0) next.days = RECURRENCE.days;
    onChange({ ...schedule, rrule: formatRecurrence(next) });
  };
  return (
    <>
      <Field
        label={feLabel('rhythm')}
        htmlFor={ids[0]}
        error={parsed === null ? feLabel('problem_trigger_rrule_unsupported') : null}
      >
        <select
          id={ids[0]}
          className="ok-select ok-select--sm"
          disabled={disabled}
          value={parsed === null ? '' : rule.frequency}
          onChange={(event) => put({ frequency: event.target.value as Frequency })}
        >
          {parsed === null ? <option value="">{schedule.rrule}</option> : null}
          {(['MINUTELY', 'HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY'] as const).map((entry) => (
            <option key={entry} value={entry}>
              {labelFor(`freq_${entry}`, entry)}
            </option>
          ))}
        </select>
      </Field>
      {rule.frequency === 'MINUTELY' ? (
        <NumberSelect
          label={feLabel('everyMinutes')}
          value={rule.interval}
          values={MINUTE_STEPS}
          disabled={disabled}
          onValue={(interval) => put({ interval })}
        />
      ) : null}
      {rule.frequency === 'WEEKLY' ? (
        <div className="ok-fe-days" role="group" aria-label={feLabel('weekdays')}>
          {WEEKDAYS.map((day) => (
            <button
              key={day}
              type="button"
              className="ok-fe-day"
              disabled={disabled}
              aria-pressed={rule.days.includes(day)}
              onClick={() => {
                const days = rule.days.includes(day)
                  ? rule.days.filter((entry) => entry !== day)
                  : WEEKDAYS.filter((entry) => entry === day || rule.days.includes(entry));
                if (days.length > 0) put({ days });
              }}
            >
              {labelFor(`day_${day}`, day)}
            </button>
          ))}
        </div>
      ) : null}
      {rule.frequency === 'MONTHLY' ? (
        <NumberSelect
          label={feLabel('dayOfMonth')}
          value={rule.monthDay}
          values={Array.from({ length: 28 }, (_, index) => index + 1)}
          disabled={disabled}
          onValue={(monthDay) => put({ monthDay })}
        />
      ) : null}
      {rule.frequency === 'HOURLY' ? (
        <NumberSelect
          label={feLabel('atMinute')}
          value={rule.minute}
          values={Array.from({ length: 60 }, (_, index) => index)}
          disabled={disabled}
          onValue={(minute) => put({ minute })}
        />
      ) : null}
      {rule.frequency === 'DAILY' || rule.frequency === 'WEEKLY' || rule.frequency === 'MONTHLY' ? (
        <Field label={feLabel('atTime')} htmlFor={ids[1]}>
          <Input
            id={ids[1]}
            size="sm"
            type="time"
            disabled={disabled}
            value={`${two(rule.hour)}:${two(rule.minute)}`}
            onChange={(event) => {
              const [hour, minute] = event.target.value.split(':').map(Number);
              if (hour !== undefined && minute !== undefined) put({ hour, minute });
            }}
          />
        </Field>
      ) : null}
      <Field label={feLabel('timezone')} htmlFor={ids[2]} hint={feLabel('missedOnce')}>
        <Input
          id={ids[2]}
          size="sm"
          spellCheck={false}
          disabled={disabled}
          placeholder={feLabel('exampleTimezone')}
          value={schedule.timezone}
          onChange={(event) => onChange({ ...schedule, timezone: event.target.value })}
        />
      </Field>
    </>
  );
}

const KINDS = ['manual', 'event', 'schedule', 'webhook', 'poll'] as const;
const VERIFY = ['token', 'bearer', 'hmac_sha256', 'stripe', 'signature'] as const;
const SIGNED = new Set<string>(['bearer', 'hmac_sha256', 'stripe']);
const LOGINS = ['bearer', 'basic', 'header', 'query'] as const;

/** Keeps only the members that belong to the chosen kind of start. */
export function triggerOfKind(trigger: FlowTrigger, kind: string): FlowTrigger {
  const { event_type, schedule, filter, webhook, poll, dedupe_key: _key, ...rest } = trigger;
  if (kind === 'webhook') return { ...rest, kind, webhook: webhook ?? { verify: 'token' } };
  if (kind === 'poll')
    return { ...rest, kind, poll: poll ?? { url: '', id: 'id', every_seconds: 300 } };
  if (kind === 'event')
    return {
      ...rest,
      kind,
      event_type: event_type ?? '',
      ...(filter === undefined ? {} : { filter }),
    };
  if (kind === 'schedule')
    return {
      ...rest,
      kind,
      schedule: schedule ?? {
        rrule: formatRecurrence(RECURRENCE),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        misfire_policy: 'run_once',
      },
    };
  return { ...rest, kind };
}

/** A member set to text, or left out when the text is empty. */
function withText<T extends object>(value: T, name: string, text: string): T {
  const next: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  if (text === '') delete next[name];
  else next[name] = text;
  return next as T;
}

function TextSetting({
  label,
  value,
  hint,
  placeholder,
  disabled,
  onValue,
}: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly disabled: boolean;
  readonly onValue: (text: string) => void;
}): ReactElement {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input
        id={id}
        size="sm"
        spellCheck={false}
        autoComplete="off"
        placeholder={placeholder}
        disabled={disabled}
        value={value}
        onChange={(event) => onValue(event.target.value)}
      />
    </Field>
  );
}

function ChoiceSetting({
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
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}

function WebhookSettings({
  webhook,
  disabled,
  onChange,
}: {
  readonly webhook: FlowWebhook;
  readonly disabled: boolean;
  readonly onChange: (next: FlowWebhook) => void;
}): ReactElement {
  return (
    <>
      <ChoiceSetting
        label={feLabel('webhookVerify')}
        value={webhook.verify}
        options={VERIFY.map((entry) => [entry, labelFor(`verify_${entry}`, entry)])}
        disabled={disabled}
        onValue={(verify) =>
          onChange({ ...(SIGNED.has(verify) ? webhook : withText(webhook, 'signed_with', '')), verify })
        }
      />
      {SIGNED.has(webhook.verify) ? (
        <TextSetting
          label={feLabel('secretName')}
          hint={feLabel('secretNameHint')}
          value={webhook.signed_with ?? ''}
          disabled={disabled}
          onValue={(text) => onChange(withText(webhook, 'signed_with', text))}
        />
      ) : null}
      <ChoiceSetting
        label={feLabel('webhookAnswer')}
        value={webhook.respond ?? 'accepted'}
        options={[
          ['accepted', feLabel('answerAccepted')],
          ['result', feLabel('answerResult')],
        ]}
        disabled={disabled}
        onValue={(respond) =>
          onChange(withText(webhook, 'respond', respond === 'accepted' ? '' : respond))
        }
      />
      {webhook.respond === 'result' ? (
        <TextSetting
          label={feLabel('answerStep')}
          hint={feLabel('answerStepHint')}
          value={webhook.response_node ?? ''}
          disabled={disabled}
          onValue={(text) => onChange(withText(webhook, 'response_node', text))}
        />
      ) : null}
    </>
  );
}

function PollSettings({
  poll,
  disabled,
  onChange,
}: {
  readonly poll: FlowPoll;
  readonly disabled: boolean;
  readonly onChange: (next: FlowPoll) => void;
}): ReactElement {
  const login = poll.login;
  return (
    <>
      <TextSetting
        label={feLabel('pollUrl')}
        placeholder={feLabel('exampleUrl')}
        value={poll.url}
        disabled={disabled}
        onValue={(url) => onChange({ ...poll, url })}
      />
      <ChoiceSetting
        label={feLabel('pollEvery')}
        value={String(poll.every_seconds ?? 300)}
        options={[...new Set([60, 300, 900, 3600, 86400, poll.every_seconds ?? 300])]
          .sort((a, b) => a - b)
          .map((seconds) => [
            String(seconds),
            seconds % 3600 === 0
              ? feLabel('everyHours', { count: seconds / 3600 })
              : feLabel('pollMinutes', { count: Math.round(seconds / 60) }),
          ])}
        disabled={disabled}
        onValue={(seconds) => onChange({ ...poll, every_seconds: Number(seconds) })}
      />
      <TextSetting
        label={feLabel('pollItems')}
        hint={feLabel('pollItemsHint')}
        placeholder="data"
        value={poll.items ?? ''}
        disabled={disabled}
        onValue={(text) => onChange(withText(poll, 'items', text))}
      />
      <TextSetting
        label={feLabel('pollId')}
        hint={feLabel('pollIdHint')}
        placeholder="id"
        value={poll.id ?? ''}
        disabled={disabled}
        onValue={(text) => onChange(withText(poll, 'id', text))}
      />
      <ChoiceSetting
        label={feLabel('login')}
        value={login?.type ?? ''}
        options={[
          ['', feLabel('loginNone')],
          ...LOGINS.map((entry) => [entry, labelFor(`login_${entry}`, entry)] as const),
        ]}
        disabled={disabled}
        onValue={(type) => {
          const { login: _was, ...rest } = poll;
          onChange(type === '' ? (rest as FlowPoll) : { ...poll, login: { type, using: login?.using ?? '' } });
        }}
      />
      {login === undefined ? null : (
        <TextSetting
          label={feLabel('secretName')}
          hint={feLabel('secretNameHint')}
          value={login.using}
          disabled={disabled}
          onValue={(using) => onChange({ ...poll, login: { ...login, using } })}
        />
      )}
    </>
  );
}

/** When a run starts. Only the kinds the service can run are offered. */
export function TriggerSettings({
  trigger,
  triggers = [],
  disabled,
  onChange,
}: {
  readonly trigger: FlowTrigger;
  readonly triggers?: readonly TriggerManifest[] | undefined;
  readonly disabled: boolean;
  readonly onChange: (next: FlowTrigger) => void;
}): ReactElement {
  const ids = [useId(), useId(), useId(), useId()] as const;
  const kind = trigger.kind ?? 'manual';
  const events = triggers.filter((entry) => entry.kind === undefined || entry.kind === 'event');
  return (
    <>
      <Field label={feLabel('startsWhen')} htmlFor={ids[0]}>
        <select
          id={ids[0]}
          className="ok-select ok-select--sm"
          data-fe-trigger=""
          disabled={disabled}
          value={kind}
          onChange={(event) => onChange(triggerOfKind(trigger, event.target.value))}
        >
          {(KINDS as readonly string[]).includes(kind) ? null : (
            <option value={kind}>{kind}</option>
          )}
          {KINDS.map((entry) => (
            <option key={entry} value={entry}>
              {labelFor(`kind_${entry}`, entry)}
            </option>
          ))}
        </select>
      </Field>
      {kind === 'event' ? (
        <>
          <Field label={feLabel('eventType')} htmlFor={ids[1]}>
            <Input
              id={ids[1]}
              size="sm"
              list={ids[3]}
              spellCheck={false}
              disabled={disabled}
              value={trigger.event_type ?? ''}
              onChange={(event) => onChange({ ...trigger, event_type: event.target.value })}
            />
            <datalist id={ids[3]}>
              {events.map((entry) => (
                <option key={entry.trigger_type} value={entry.event_type ?? entry.trigger_type}>
                  {localized(entry.title, entry.trigger_type)}
                </option>
              ))}
            </datalist>
          </Field>
          <Field label={feLabel('eventFilter')} htmlFor={ids[2]} hint={feLabel('eventFilterHint')}>
            <Input
              id={ids[2]}
              size="sm"
              className="ok-fe-mono"
              spellCheck={false}
              disabled={disabled}
              value={trigger.filter ?? ''}
              onChange={(event) => {
                const { filter: _old, ...rest } = trigger;
                onChange(
                  event.target.value === '' ? rest : { ...rest, filter: event.target.value },
                );
              }}
            />
          </Field>
        </>
      ) : null}
      {kind === 'webhook' && trigger.webhook !== undefined ? (
        <WebhookSettings
          webhook={trigger.webhook}
          disabled={disabled}
          onChange={(webhook) => onChange({ ...trigger, webhook })}
        />
      ) : null}
      {kind === 'poll' && trigger.poll !== undefined ? (
        <PollSettings
          poll={trigger.poll}
          disabled={disabled}
          onChange={(poll) => onChange({ ...trigger, poll })}
        />
      ) : null}
      {kind === 'schedule' && trigger.schedule !== undefined ? (
        <ScheduleSettings
          schedule={trigger.schedule}
          disabled={disabled}
          onChange={(schedule) => onChange({ ...trigger, schedule })}
        />
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ retries, timeout, undo

/** A whole number or nothing. */
function WholeField({
  label,
  value,
  min,
  max,
  disabled,
  hint,
  onValue,
}: {
  readonly label: string;
  readonly value: number | undefined;
  readonly min: number;
  readonly max?: number | undefined;
  readonly disabled: boolean;
  readonly hint?: string | undefined;
  readonly onValue: (value: number | undefined) => void;
}): ReactElement {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input
        id={id}
        size="sm"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        disabled={disabled}
        value={value ?? ''}
        onChange={(event) => {
          const next = Math.floor(Number(event.target.value));
          onValue(
            event.target.value === '' || !Number.isFinite(next)
              ? undefined
              : Math.max(min, Math.min(max ?? next, next)),
          );
        }}
      />
    </Field>
  );
}

export function RunSettings({
  node,
  disabled,
  undo,
  onChange,
}: {
  readonly node: FlowNode;
  readonly disabled: boolean;
  /** Whether the node has effects, so it must say how they are undone. */
  readonly undo: boolean;
  readonly onChange: (next: FlowNode) => void;
}): ReactElement {
  const retry = node.retry;
  const compensation = node.compensation;
  const actionId = useId();
  const put = <K extends 'retry' | 'timeout_seconds' | 'compensation'>(
    key: K,
    value: FlowNode[K] | undefined,
  ): void => {
    const next = { ...node };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(next);
  };
  return (
    <>
      <div className="ok-fe-switch">
        <Switch
          checked={retry !== undefined}
          disabled={disabled}
          label={feLabel('retry')}
          onChange={(on) =>
            put(
              'retry',
              on
                ? { max_attempts: 3, backoff: 'exponential_jitter', retry_on: ['timeout'] }
                : undefined,
            )
          }
        />
      </div>
      {retry === undefined ? null : (
        <>
          <WholeField
            label={feLabel('attempts')}
            value={retry.max_attempts}
            min={1}
            max={10}
            disabled={disabled}
            hint={feLabel('attemptsHint')}
            onValue={(max) => put('retry', { ...retry, max_attempts: max ?? 1 })}
          />
          <fieldset className="ok-fe-checks" disabled={disabled}>
            <legend>{feLabel('retryOn')}</legend>
            {RETRY_CLASSES.map((entry) => (
              <label key={entry}>
                <input
                  type="checkbox"
                  checked={retry.retry_on.includes(entry)}
                  onChange={(event) => {
                    const on = event.target.checked
                      ? [...retry.retry_on, entry]
                      : retry.retry_on.filter((other) => other !== entry);
                    // The spec requires at least one reason.
                    if (on.length > 0) put('retry', { ...retry, retry_on: on });
                  }}
                />
                <span>{labelFor(`retry_${entry}`, entry)}</span>
              </label>
            ))}
          </fieldset>
        </>
      )}
      <WholeField
        label={feLabel('timeout')}
        value={node.timeout_seconds}
        min={1}
        disabled={disabled}
        hint={feLabel('timeoutHint')}
        onValue={(seconds) => put('timeout_seconds', seconds)}
      />
      {undo ? (
        <Field label={feLabel('undoAction')} htmlFor={actionId} hint={feLabel('undoActionHint')}>
          <Input
            id={actionId}
            size="sm"
            spellCheck={false}
            disabled={disabled}
            placeholder={feLabel('cannotUndo')}
            value={
              compensation !== undefined && 'action_id' in compensation
                ? compensation.action_id
                : ''
            }
            onChange={(event) =>
              put(
                'compensation',
                event.target.value === ''
                  ? { unsupported: true }
                  : { action_id: event.target.value },
              )
            }
          />
        </Field>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ help

/** What a step of this type does, folded away. */
export function NodeHelp({
  type,
  description,
}: {
  readonly type: string;
  readonly description?: string | undefined;
}): ReactElement {
  const own = labelFor(`help_${type}`, '');
  return (
    <details className={cx('ok-fe-help')}>
      <summary>{feLabel('howItWorks')}</summary>
      {description === undefined || description === '' ? null : <p>{description}</p>}
      <p>{own === '' ? feLabel('help_action') : own}</p>
    </details>
  );
}

export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className="ok-fe-inspector__section" aria-label={title}>
      <h3 className="ok-fe-group">{title}</h3>
      {children}
    </section>
  );
}
