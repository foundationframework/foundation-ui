/** Field and form accessibility — SoT §14-19, §30-32, §40-48 — task p9-foundation-ui-r3-06.
 *
 * PASS 3/3 TEST+FIX (task p9-foundation-ui-r3-01): the pass-2 file carried three tests and left
 * the field shell's association contract unproven. This file now also proves, per field family:
 *   - the visible `<label>` is the accessible name (htmlFor <-> id round trip),
 *   - the error paragraph is announced (role=alert) and threaded to the control via
 *     aria-describedby, and only when an error is actually present,
 *   - aria-invalid mirrors the error presence (WCAG 2.2: a message with no invalid state is a
 *     message nobody hears),
 *   - the required marker is announced as a requirement, never as decoration,
 *   - the form-level summary is reachable by a skip link and its items link back to the field.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '@ottili/foundation-ui/theme';
import { FormErrorSummary, Form, SearchField } from '@ottili/foundation-ui/forms';
import { Checkbox, Field, TextInput } from '@ottili/foundation-ui/primitives';

const R = (e) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

describe('Field + TextInput association (SoT §30-32, §55)', () => {
  it('names the control by its visible label and links label <-> control (htmlFor/id)', () => {
    const c = R(
      createElement(
        Field,
        {
          id: 'name',
          labelKey: 'foundation.form.field',
          children: (ids) =>
            createElement(TextInput, {
              id: ids.inputId,
              labelledBy: ids.labelledBy,
              describedBy: ids.describedBy,
              invalid: ids.invalid,
            }),
        },
      ),
    );
    const label = c.container.querySelector('label[for="name"]');
    expect(label).toBeTruthy();
    expect(label?.id).toBe('name-label');
    const input = c.container.querySelector('input#name') as HTMLInputElement;
    expect(input?.getAttribute('aria-labelledby')).toBe('name-label');
    expect(input?.getAttribute('aria-describedby')).toBeNull();
    expect(input?.getAttribute('aria-invalid')).toBeNull();
  });

  it('threads the error to the control via aria-describedby and sets aria-invalid only with an error', () => {
    const c = R(
      createElement(
        Field,
        {
          id: 'email',
          labelKey: 'foundation.form.field',
          errorKey: 'foundation.form.invalid',
          children: (ids) =>
            createElement(TextInput, {
              id: ids.inputId,
              labelledBy: ids.labelledBy,
              describedBy: ids.describedBy,
              invalid: ids.invalid,
            }),
        },
      ),
    );
    const input = c.container.querySelector('input#email') as HTMLInputElement;
    const error = c.container.querySelector('p#email-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(input?.getAttribute('aria-describedby')).toBe('email-error');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(c.container.querySelector('.ottili-field--invalid')).toBeTruthy();
  });

  it('keeps aria-describedby empty when there is no error (no orphan alert region)', () => {
    const c = R(
      createElement(
        Field,
        {
          id: 'clean',
          labelKey: 'foundation.form.field',
          children: (ids) =>
            createElement(TextInput, {
              id: ids.inputId,
              labelledBy: ids.labelledBy,
              describedBy: ids.describedBy,
              invalid: ids.invalid,
            }),
        },
      ),
    );
    expect(c.container.querySelector('input#clean')?.getAttribute('aria-describedby')).toBeNull();
    expect(c.container.querySelector('p#clean-error')).toBeNull();
    expect(c.container.querySelectorAll('[role=alert]').length).toBe(0);
  });

  it('announces the required marker as a requirement, never as decoration', () => {
    const c = R(
      createElement(
        Field,
        {
          id: 'req',
          labelKey: 'foundation.form.field',
          required: true,
          children: (ids) =>
            createElement(TextInput, { id: ids.inputId, labelledBy: ids.labelledBy }),
        },
      ),
    );
    const marker = c.container.querySelector('.ottili-field__required');
    expect(marker?.textContent?.trim()).toBe('Required');
    expect(c.container.querySelector('label[for="req"]')?.textContent).toContain('Required');
  });
});

describe('FormErrorSummary reachability (SoT §40.48, §14.18)', () => {
  it('links every item back to its field so a skip lands on the control', () => {
    R(
      createElement(FormErrorSummary, {
        id: 'fs',
        headingKey: 'foundation.form.form_invalid',
        errorKeys: ['email_err', 'name_err'],
        fieldIds: { email_err: 'email', name_err: 'name' },
      }),
    );
    const links = document.querySelectorAll('.ottili-form__error-link');
    expect(links.length).toBe(2);
    expect(links[0]?.getAttribute('href')).toBe('#email');
    expect(links[1]?.getAttribute('href')).toBe('#name');
  });

  it('renders nothing but the heading when there are no errors (no stray list)', () => {
    R(
      createElement(FormErrorSummary, {
        id: 'empty',
        headingKey: 'foundation.form.form_invalid',
        errorKeys: [],
      }),
    );
    expect(document.querySelector('#empty h2')).toBeTruthy();
    expect(document.querySelector('#empty ul')).toBeNull();
    expect(document.querySelectorAll('.ottili-form__error-link').length).toBe(0);
  });
});

describe('Form (SoT §40.48)', () => {
  it('exposes a labelled form so a skip link can land on it (role=form, aria-labelledby)', () => {
    R(
      createElement(Form, {
        id: 'f',
        labelKey: 'foundation.form.field',
        values: { a: 'x' },
        initialValues: { a: 'x' },
        onSubmit: () => {},
        children: null,
      }),
    );
    const form = document.querySelector('form[role=form]') as HTMLFormElement;
    expect(form?.getAttribute('aria-labelledby')).toBe('f-heading');
    expect(document.querySelector('#f-heading')?.textContent).toBe('Field');
  });

  it('blocks submit and shows the summary only after an invalid attempt (never on mount)', () => {
    const submitted = vi.fn();
    R(
      createElement(Form, {
        id: 'f2',
        values: { a: 'x' },
        initialValues: { a: 'y' },
        errorsRead: () => ({ a: 'foundation.form.invalid' }),
        onSubmit: submitted,
        children: null,
      }),
    );
    expect(document.querySelector('[role=alert]')).toBeNull();
    const submit = document.querySelector('button[type=submit]') as HTMLButtonElement;
    const form = document.querySelector('form[role=form]') as HTMLFormElement;
    act(() => { fireEvent.submit(form); });
    expect(submitted).not.toHaveBeenCalled();
    expect(document.querySelector('[role=alert]')).toBeTruthy();
    expect(document.querySelector('.ottili-form__error-list li')?.textContent).toBe('Check this value');
  });

  it('announces the dirty/clean state in a status region (role=status)', () => {
    R(
      createElement(Form, {
        id: 'f3',
        values: { a: 'x' },
        initialValues: { a: 'y' },
        onSubmit: () => {},
        children: null,
      }),
    );
    const status = document.querySelector('[role=status]') as HTMLElement;
    expect(status?.getAttribute('data-form-dirty')).toBe('true');
    expect(status?.className).toContain('is-dirty');
  });
});

describe('SearchField naming (SoT §14.19)', () => {
  it('is named by an aria-label from the catalogue, never by placeholder alone', () => {
    R(createElement(SearchField, { id: 'q' }));
    const input = document.querySelector('input[type=search]') as HTMLInputElement;
    expect(input?.getAttribute('aria-label')).toBe('Search');
    expect(input?.id).toBe('q');
  });
});
