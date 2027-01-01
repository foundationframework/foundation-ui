/**
 * Filter expression tree editing — Blueprint ch. 42 (Filter builder).
 *
 * Pure functions over the `FilterExpression` tree type that `@ottili/foundation-core/saved-view`
 * evaluates (`evaluateFilter`). The FilterBuilder UI in `./forms` is a thin layer over these;
 * there is exactly one filter model (a `FilterExpression`), never a second one invented for the
 * UI. These functions only reshape the tree — they never evaluate it, because evaluation is
 * already `@ottili/foundation-core/saved-view`'s job and it is tested there (ch. 42's "the
 * operator set is already real and tested").
 *
 * Ported concept from v1's `ottili-platform/packages/foundation/ui/src/forms/` filter-builder
 * UI, but v1 had a parallel in-UI filter model; this repo deliberately composes the tested
 * `FilterExpression` model instead. No direct v1 source file — new pure logic added for the port.
 */
import type { FilterCondition, FilterExpression, FilterOperator } from '@ottili/foundation-contracts/saved-view';
import { EMPTY_FILTER } from '@ottili/foundation-contracts/saved-view';

export type GroupKind = 'and' | 'or';

export type FilterGroup = { kind: GroupKind; children: readonly FilterExpression[] };

export function isGroup(expression: FilterExpression): expression is FilterGroup {
  return expression.kind === 'and' || expression.kind === 'or';
}

export function isCondition(expression: FilterExpression): expression is { kind: 'condition' } & FilterCondition {
  return expression.kind === 'condition';
}

/** An empty group of the requested kind — the start of a filter branch. */
export function createGroup(kind: GroupKind, children: readonly FilterExpression[] = []): FilterGroup {
  return { kind, children };
}

/** A condition leaf at the given field, using its field's default operator. */
export function createCondition(condition: FilterCondition): FilterExpression {
  return { kind: 'condition', ...condition };
}

/** The empty filter the builder starts from (matches `EMPTY_FILTER` semantics exactly). */
export const EMPTY_GROUP: FilterExpression = EMPTY_FILTER;

/** Flip an and/or group between its two kinds, keeping its children. */
export function toggleGroupKind(expression: FilterExpression): FilterExpression {
  if (!isGroup(expression)) return expression;
  return { kind: expression.kind === 'and' ? 'or' : 'and', children: expression.children };
}

/** Replace one child of a group with a new subtree; returns the group unchanged when out-of-range. */
export function replaceChild(parent: FilterExpression, index: number, child: FilterExpression): FilterExpression {
  if (!isGroup(parent)) return parent;
  const children = [...parent.children];
  if (index < 0 || index >= children.length) return parent;
  children[index] = child;
  return { kind: parent.kind, children };
}

/** Append a child to a group; returns the group unchanged when it is not a group. */
export function appendChild(parent: FilterExpression, child: FilterExpression): FilterExpression {
  if (!isGroup(parent)) return parent;
  return { kind: parent.kind, children: [...parent.children, child] };
}

/** Remove one child of a group; returns the group unchanged when the index is out-of-range. */
export function removeChild(parent: FilterExpression, index: number): FilterExpression {
  if (!isGroup(parent)) return parent;
  return { kind: parent.kind, children: parent.children.filter((_, i) => i !== index) };
}

/** Wrap a subtree in `not`, or unwrap it when it already is a `not` node. */
export function toggleNot(expression: FilterExpression): FilterExpression {
  if (expression.kind === 'not') return expression.child;
  return { kind: 'not', child: expression };
}

/** Update the field on a condition leaf. Drops any value that belonged to the old field. */
export function setConditionField(expression: FilterExpression, field: string): FilterExpression {
  if (!isCondition(expression)) return expression;
  return { kind: 'condition', field, operator: expression.operator };
}

/** Update the operator on a condition leaf. Drops the value, which makes sense per operator. */
export function setConditionOperator(expression: FilterExpression, operator: FilterOperator): FilterExpression {
  if (!isCondition(expression)) return expression;
  return { kind: 'condition', field: expression.field, operator };
}

/** Update the operand on a condition leaf (the operator determines whether a value is read). */
export function setConditionValue(expression: FilterExpression, value: unknown): FilterExpression {
  if (!isCondition(expression)) return expression;
  return { kind: 'condition', field: expression.field, operator: expression.operator, value };
}

/** Operators a field of the given type can use. */
export const OPERATORS_BY_TYPE: Readonly<Record<string, readonly FilterOperator[]>> = Object.freeze({
  text: Object.freeze(['eq', 'neq', 'contains', 'starts_with', 'in', 'not_in', 'is_null', 'is_not_null'] as const),
  number: Object.freeze(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'is_null', 'is_not_null'] as const),
  date: Object.freeze(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'is_null', 'is_not_null'] as const),
  select: Object.freeze(['eq', 'neq', 'in', 'not_in', 'is_null', 'is_not_null'] as const),
});

const DEFAULT_OPERATORS: readonly FilterOperator[] = [
  'eq', 'neq', 'contains', 'starts_with', 'in', 'not_in', 'is_null', 'is_not_null',
];

export function operatorsFor(type: string): readonly FilterOperator[] {
  return OPERATORS_BY_TYPE[type] ?? DEFAULT_OPERATORS;
}

export const DEFAULT_OPERATOR_BY_TYPE: Readonly<Record<string, FilterOperator>> = Object.freeze({
  text: 'contains',
  number: 'eq',
  date: 'eq',
  select: 'eq',
});

export function defaultOperatorFor(type: string): FilterOperator {
  return DEFAULT_OPERATOR_BY_TYPE[type] ?? 'eq';
}

/** True when the operator reads no operand at all. */
export function isUnaryOperator(operator: FilterOperator): boolean {
  return operator === 'is_null' || operator === 'is_not_null';
}
