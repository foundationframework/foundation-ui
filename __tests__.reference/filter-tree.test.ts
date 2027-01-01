/**
 * Filter-expression tree editing (Blueprint ch. 42) — pure logic, exercised directly.
 *
 * These test the tree-shaping functions in `./filter-tree`, and the winning assertion for the
 * builder is that a nested and/or tree it produces is the EXACT shape
 * `@ottili/foundation-core/saved-view` `evaluateFilter` consumes. That is tested here at unit
 * level against the real `evaluateFilter`, and again in the browser harness against the mounted
 * FilterBuilder (`tests/browser/inputs2.spec.ts`).
 */
import { describe, expect, it } from 'vitest';

import { evaluateFilter } from '@ottili/foundation-core/saved-view';
import type { FilterExpression } from '@ottili/foundation-contracts/saved-view';
import {
  appendChild,
  createCondition,
  createGroup,
  defaultOperatorFor,
  isCondition,
  isGroup,
  isUnaryOperator,
  operatorsFor,
  removeChild,
  replaceChild,
  setConditionField,
  setConditionOperator,
  setConditionValue,
  toggleGroupKind,
  toggleNot,
} from '@ottili/foundation-ui/filter-tree';

interface Row {
  readonly status: string;
  readonly priority: number;
  readonly name: string;
}

const ROWS: readonly Row[] = [
  { status: 'active', priority: 3, name: 'Ada Lovelace' },
  { status: 'active', priority: 1, name: 'Charles Babbage' },
  { status: 'archived', priority: 5, name: 'Grace Hopper' },
];

describe('filter-tree building blocks', () => {
  it('creates an empty and/or group and a condition leaf', () => {
    const group = createGroup('and');
    expect(group).toEqual({ kind: 'and', children: [] });
    const condition = createCondition({ field: 'status', operator: 'eq', value: 'active' });
    expect(condition).toEqual({ kind: 'condition', field: 'status', operator: 'eq', value: 'active' });
    expect(isGroup(group)).toBe(true);
    expect(isGroup(condition)).toBe(false);
    expect(isCondition(condition)).toBe(true);
  });

  it('appends and removes children of a group', () => {
    const base = createGroup('and');
    const withA = appendChild(base, createCondition({ field: 'status', operator: 'eq', value: 'active' }));
    const withB = appendChild(withA, createCondition({ field: 'priority', operator: 'gte', value: 2 }));
    expect(isGroup(withB)).toBe(true);
    if (isGroup(withB)) expect(withB.children).toHaveLength(2);
    const removed = removeChild(withB, 0);
    expect(isGroup(removed)).toBe(true);
    if (isGroup(removed)) expect(removed.children).toHaveLength(1);
  });

  it('replaces one child of a group', () => {
    const group = appendChild(
      createGroup('or'),
      createCondition({ field: 'status', operator: 'eq', value: 'active' }),
    );
    const next = replaceChild(group, 0, createCondition({ field: 'status', operator: 'eq', value: 'archived' }));
    expect(next).toEqual({
      kind: 'or',
      children: [{ kind: 'condition', field: 'status', operator: 'eq', value: 'archived' }],
    });
  });

  it('toggles a group between and and or, keeping children', () => {
    const group = createGroup('and');
    const or = toggleGroupKind(group);
    expect(or.kind).toBe('or');
    expect(toggleGroupKind(or).kind).toBe('and');
  });

  it('wraps and unwraps a subtree in not', () => {
    const leaf = createCondition({ field: 'status', operator: 'eq', value: 'active' });
    const wrapped = toggleNot(leaf);
    expect(wrapped).toEqual({ kind: 'not', child: leaf });
    expect(toggleNot(wrapped)).toEqual(leaf);
  });

  it('sets field, operator and value on a condition', () => {
    const base = createCondition({ field: 'status', operator: 'eq', value: 'active' });
    expect(setConditionField(base, 'priority')).toEqual({
      kind: 'condition',
      field: 'priority',
      operator: 'eq',
    });
    expect(setConditionOperator(base, 'neq')).toEqual({
      kind: 'condition',
      field: 'status',
      operator: 'neq',
    });
    expect(setConditionValue(base, 'archived')).toEqual({
      kind: 'condition',
      field: 'status',
      operator: 'eq',
      value: 'archived',
    });
  });

  it('offers operators per field type and a sensible default', () => {
    expect(operatorsFor('number')).toContain('between');
    expect(operatorsFor('number')).not.toContain('starts_with');
    expect(operatorsFor('select')).not.toContain('gt');
    expect(operatorsFor('date')).toContain('between');
    expect(operatorsFor('date')).not.toContain('starts_with');
    expect(defaultOperatorFor('text')).toBe('contains');
    expect(defaultOperatorFor('number')).toBe('eq');
  });

  it('marks the unary (no-operand) operators', () => {
    expect(isUnaryOperator('is_null')).toBe(true);
    expect(isUnaryOperator('is_not_null')).toBe(true);
    expect(isUnaryOperator('eq')).toBe(false);
  });
});

describe('a nested and/or tree evaluates exactly as scheduled-view expects', () => {
  it('evaluates an and( condition, or(condition, condition) ) expression against fixture rows', () => {
    // status = active  AND  ( priority >= 2  OR  name contains "grace" )
    const statusActive = createCondition({ field: 'status', operator: 'eq', value: 'active' });
    const priorityGte = createCondition({ field: 'priority', operator: 'gte', value: 2 });
    const nameContains = createCondition({ field: 'name', operator: 'contains', value: 'grace' });

    const orChildren: readonly FilterExpression[] = [priorityGte, nameContains];
    const innerOr = createGroup('or', orChildren);
    const full = appendChild(
      appendChild(createGroup('and'), statusActive),
      innerOr,
    );

    expect(full).toEqual({
      kind: 'and',
      children: [
        { kind: 'condition', field: 'status', operator: 'eq', value: 'active' },
        {
          kind: 'or',
          children: [
            { kind: 'condition', field: 'priority', operator: 'gte', value: 2 },
            { kind: 'condition', field: 'name', operator: 'contains', value: 'grace' },
          ],
        },
      ],
    });

    const matched = ROWS.filter((row) => evaluateFilter(row, full));
    // Ada: active + priority 3 -> both children of the AND true -> matched.
    // Charles: active but priority 1 and name does not contain "grace" -> OR false -> not matched.
    // Grace: status is archived -> the AND's first child is false -> not matched.
    expect(matched).toEqual([ROWS[0]]);
  });
});
