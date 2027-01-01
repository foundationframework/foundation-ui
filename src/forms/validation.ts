'use client';
// @ottili/foundation-ui — subpath "./forms/validation"
//
// The v2 form engine: schema definition, per-field + whole-form validation (sync and
// async), dirty tracking, the unsaved-changes guard, draft autosave and field arrays.
//
// Pure-logic helpers (`validateField`, `validateForm`, `formatValidationErrors`) are
// side-effect free and unit-testable without a DOM; the hooks are React-only and live
// below the `// --- hooks ---` marker. SSR-safe: no window/document at import time.

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useUi } from '../theme.js';
import { createFormTranslator, type FormTranslator, type Formality } from './messages.js';

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

export type Validator<T = unknown> = (value: T, allValues: Readonly<Record<string, unknown>>) => string | undefined | Promise<string | undefined>;

export interface FieldSchema<T = unknown> {
  readonly name: string;
  readonly label?: string;
  readonly required?: boolean;
  readonly validate?: Validator<T>;
  /** Async validator; the last response wins (stale responses are discarded). */
  readonly validateAsync?: Validator<T>;
  readonly debounceMs?: number;
  readonly mask?: (raw: string) => { display: string; value: string };
  readonly parse?: (raw: string) => T;
  readonly serialize?: (value: T) => string;
  readonly defaultValue?: T;
}

export interface FormSchema {
  readonly fields: ReadonlyArray<FieldSchema>;
  readonly formality?: Formality;
  readonly autosaveKey?: string;
}

export interface ValidationIssue {
  readonly field: string;
  readonly message: string;
}

export type FieldErrors = Record<string, string | undefined>;

export interface FormState<T = Record<string, unknown>> {
  readonly values: T;
  readonly errors: FieldErrors;
  readonly dirty: Record<string, boolean>;
  readonly touched: Record<string, boolean>;
  readonly pending: Record<string, boolean>;
  readonly submitting: boolean;
  readonly submitCount: number;
  readonly valid: boolean;
}

export interface SubmitResult<T = Record<string, unknown>> {
  readonly ok: boolean;
  readonly values?: T;
  readonly errors?: FieldErrors;
  readonly issue?: string;
}

// ---------------------------------------------------------------------------
// Pure-logic validation
// ---------------------------------------------------------------------------

/** A single validation rule. Returns the message key (or undefined) — never throws. */
export function validateField<T>(
  field: FieldSchema<T>,
  value: T,
  allValues: Readonly<Record<string, unknown>>,
): string | undefined {
  if (field.required) {
    const empty = value === undefined || value === null || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0);
    if (empty) return 'foundation.form.field_required';
  }
  if (field.validate === undefined) return undefined;
  try {
    const result = field.validate(value, allValues);
    if (result === undefined || result === null || result === '') return undefined;
    return typeof result === 'string' ? result : 'foundation.form.invalid';
  } catch {
    return 'foundation.form.invalid';
  }
}

/** Run every field's sync validator. Async validators are NOT run here. */
export function validateForm(schema: FormSchema, values: Record<string, unknown>): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of schema.fields) {
    const message = validateField(field, values[field.name], values);
    errors[field.name] = message;
  }
  return errors;
}

/** Build the list of `{field, message}` issues for the error summary. */
export function formatValidationErrors(
  errors: FieldErrors,
  translator: FormTranslator,
  labels: Readonly<Record<string, string>>,
): ValidationIssue[] {
  return Object.keys(errors)
    .filter((name) => errors[name] !== undefined && errors[name] !== '')
    .map((name) => ({ field: name, message: translator(errors[name] as string), label: labels[name] ?? name } as unknown as ValidationIssue & { label: string }) as ValidationIssue);
}
