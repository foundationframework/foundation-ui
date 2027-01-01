# FORMS v2 — COMPONENT CONTRACT

**Package:** `@ottili/foundation-ui` (subpath `./forms`)
**Job:** PLT-W1-56 · **Task:** TASK-0002 (component contract)
**Status:** normative spec for every component, hook and utility shipped by this job.

This document is the single source reviewers use to derive the test list. Where the document
and the code disagree, the code is truth and this document is wrong — record the disagreement
in `docs/gaps/PLT-W1-56.md`.

## 1. Scope and public surface

The forms layer is a set of *primitives* wired by the product. It is **not** a form builder
DSL: there is no `<Form schema={...}>` meta-component. A product writes:

```tsx
<form>
  <Field name="iban">
    <Label>IBAN</Label>
    <TextInput {...field.props} />
    <Hint>Die IBAN Ihres Kontos.</Hint>
    <Error>{field.error}</Error>
  </Field>
</form>
```

The engine (`validation.ts`) is a collection of hooks; the fields are real DOM elements with
masking, formatting and locale awareness layered on top.

### 1.1 Public API (exported from `./forms`)

| Export | Kind | Module |
|---|---|---|
| `Field`, `Label`, `Hint`, `Error`, `Fieldset`, `FieldLegend` | component | `fields` |
| `TextInput`, `Textarea`, `NumberInput`, `MoneyInput`, `PasswordInput` | component | `fields` |
| `Checkbox`, `CheckboxGroup`, `Radio`, `RadioGroup`, `Switch` | component | `fields` |
| `FieldArray`, `useFieldArray` | component / hook | `fields` |
| `DatePicker`, `TimePicker`, `DateTimePicker`, `DateRangePicker` | component | `pickers` |
| `Select`, `Combobox`, `Multiselect`, `AsyncSelect`, `AsyncCombobox`, `AsyncMultiselect` | component | `selects` |
| `FileDropzone` | component | `dropzone` |
| `maskIban`, `maskVatId`, `maskGermanPostcode`, `maskGermanPhone`, `unmask` | function | `masks` |
| `defineForm`, `useSubmit`, `useDirty`, `useUnsavedChangesGuard`, `useDraftAutosave`, `useField`, `useFormState`, `validateField`, `validateForm`, `formatValidationErrors` | hook / function | `validation` |
| `FormErrorSummary`, `useErrorSummaryFocus` | component / hook | `error-summary` |

### 1.2 Internal (not exported)

- `messages.de.ts` / `messages.en.ts` — catalogue and `createFormTranslator`/`FALLBACK_FORM_TRANSLATOR`.
- `docs/CONTRACT.md` — this document.
- Anything prefixed `_` or annotated `@internal`.

### 1.3 Breaking-change communication

Breaking changes ship as a changeset entry in `.changeset/` whose filename starts with
`forms-`. The entry states the old signature, the new one, the migration path and the version
bump (major). No breaking change lands without one.

## 2. Design tokens consumed

Every component consumes tokens from `@ottili/foundation-design/tokens` (the `PLATFORM_TOKENS`
set resolved through `useUi()`). No component hard-codes a colour, spacing, radius, elevation or
motion value.

| token group | consumed by | how |
|---|---|---|
| colour | all | `color-*` CSS custom properties on the wrapper class |
| spacing | all | `space-*` for padding/gap between field parts |
| typography | Label, Hint, Error, FieldLegend | `font-*` and `text-*` |
| radius | TextInput, Textarea, Select, FileDropzone, Checkbox | `radius-*` on the control surface |
| elevation | FileDropzone (drag-over state), Combobox menu | `elevation-*` |
| motion | Combobox/Menu open, Error summary reveal | `duration-*` + `motion-*` curves, **respects `prefers-reduced-motion`** |
| density | all | `density-*` maps to the target-size and spacing scale |

### 2.1 Token contract per component

**Field / Label / Hint / Error**
- colour: `color.text`, `color.muted`, `color.danger` (error), `color.border`
- spacing: `space.xs` (Hint↔Error), `space.sm` (Label↔control)
- typography: `text.label` (Label), `text.body` (Hint, Error)
- radius: none
- elevation: none
- motion: none
- density: `density.form` → target 24×24 px minimum for the control, 44×44 px recommended

**TextInput / Textarea / NumberInput / MoneyInput / PasswordInput**
- colour: `color.background`, `color.text`, `color.border`, `color.border-focus`, `color.danger`
- spacing: `space.sm` padding inside the control
- typography: `text.input`
- radius: `radius.md`
- elevation: none (flat)
- motion: none
- density: min target 24×24 px, height `density.form`

**Checkbox / Radio / Switch**
- colour: `color.background`, `color.border`, `color.primary` (checked), `color.text`
- spacing: `space.sm` between control and label
- typography: `text.label`
- radius: `radius.sm` (Switch track), `radius.xs` (Radio/Checkbox mark)
- elevation: none
- motion: `duration.fast` for state transition
- density: min target 24×24 px

**DatePicker / TimePicker / DateTimePicker / DateRangePicker**
- colour: `color.background`, `color.text`, `color.border`, `color.primary` (selected), `color.primary-contrast`
- spacing: `space.sm` grid padding, `space.xs` cell gap
- typography: `text.label`, `text.mono` (time digits)
- radius: `radius.md`
- elevation: `elevation.lg` (calendar panel)
- motion: `duration.medium`, respects reduced motion
- density: min target 24×24 px for nav buttons and cells

**Select / Combobox / Multiselect**
- colour: `color.background`, `color.text`, `color.border`, `color.primary`, `color.primary-contrast`
- spacing: `space.sm` menu padding, `space.xs` option gap
- typography: `text.input`, `text.body`
- radius: `radius.md`
- elevation: `elevation.lg`
- motion: `duration.medium`
- density: min target 24×24 px, virtualised rows at `density.form` height

**FileDropzone**
- colour: `color.background`, `color.border`, `color.border-focus`, `color.danger`, `color.primary`
- spacing: `space.lg` inner padding, `space.md` between zones
- typography: `text.body`, `text.label`
- radius: `radius.md`
- elevation: `elevation.sm` (drag-over lifts to `elevation.md`)
- motion: `duration.medium`
- density: min target 24×24 px for remove buttons

**FieldArray**
- colour: `color.text`, `color.border`, `color.muted`
- spacing: `space.sm` between items, `space.md` between groups
- typography: `text.body`
- radius: `radius.sm`
- elevation: none
- motion: `duration.fast`
- density: min target 24×24 px for add/remove controls

## 3. Accessibility contract (WAI-ARIA Authoring Practices 1.2)

Every interactive component in this package follows the ARIA authoring pattern named below. The
keyboard map in §5 is the complete, normative map — there are no hidden shortcuts. Focus moves in
DOM order; every programmatic focus change is paired with a focus restoration point so a dialog
that opens returns focus to its trigger and a dialog that is dismissed returns it to the next
focusable in the dialog. Live regions announce state changes (validation errors, async results,
upload progress) through `@ottili/foundation-ui/accessibility`'s `useLiveRegion`.

### 3.1 Minimum target sizes and density
- Every clickable control (buttons, nav arrows, cells, row actions, checkbox/radio, combobox
  option) has a minimum touch target of **24 × 24 px**; the density token `density.form` raises
  the recommended target to 44 × 44 px on desktop.
- Icons that are the *only* interactive element of a control carry an accessible name via
  `aria-label`; an icon with visible text neighbour uses that text as the name.
- Under `forced-colors: active` the component reads its palette from the `color-*` tokens, which
  are bound to the system colours; no component hard-codes a `background`/`foreground` that would
  break the high-contrast mode.
- Under `prefers-reduced-motion: reduce` every `duration-*` animation collapses to `0ms`; the
  calendar month switch and the combobox menu fade become an instant swap, never a motion the
  user cannot opt out of.

### 3.2 RTL safety
- All spacing is applied through logical CSS properties (`margin-inline`, `padding-inline`,
  `text-align: start`) so a Hebrew or Arabic locale mirrors without a second code path.
- Direction-dependent assets (chevrons, calendar nav) are chosen from the active `dir` rather
  than hard-coded left/right.

## 4. Internationalisation contract

- The component **never renders a hard-coded string**. Every label, hint, error, placeholder,
  empty-state and button title flows through the i18n runtime (`useI18n` / the translator built
  by `messages.ts`). A component that needs a string it does not own takes it as a prop; the
  prop default is the translator's own key, so a missing catalogue entry is visible as the raw
  key rather than a silent blank.
- Number, currency and date/time formatting goes through `Intl.NumberFormat` /
  `Intl.DateTimeFormat` with the **active locale**, never through a hand-rolled format string.
  `MoneyInput` formats in integer minor units (ISO 4217) and stores the minor-unit integer.
- The de/en catalogue pair is kept in lock-step: a key present in `de.json` but absent in
  `en.json` fails the i18n-gate. German copy is first, English second.
- Formality: validation messages come in neutral / formal (Sie) / informal (du) flavours; the
  engine picks the flavour from the form's formality setting, and a message with no pronoun is
  shared by all three.

## 5. Keyboard maps and states

### 5.1 TextInput / Textarea / NumberInput / MoneyInput / PasswordInput
| key | action |
|---|---|
| `Enter` (Textarea: `Shift+Enter`) | emit `onSubmit` / move to next field |
| `Tab` | native focus next (not intercepted) |
| `Escape` | clear the field (TextInput) or blur (Textarea) |
| `Home` / `End` | move cursor to start/end (native) |
| `ArrowUp/Down` | nudge the value ±1 on NumberInput/MoneyInput |

States: `default`, `hover`, `focus`, `disabled`, `readonly`, `error` (red border + aria-invalid), `loading` (async validation pending).

### 5.2 Checkbox / Radio / Switch
| key | action |
|---|---|
| `Space` | toggle the checked state |
| `Tab` | move between options in a group |
| `ArrowUp/Down/Left/Right` | move the focus between options in a group (roving tabindex) |
| `Enter` | toggle the checked state |

States: `unchecked`, `checked`, `indeterminate` (Checkbox only), `disabled`, `focus`, `error`.

### 5.3 Select / Combobox / Multiselect
| key | action |
|---|---|
| `Alt+Down` | open the menu (Select) |
| `Alt+Up` | close the menu |
| `Down` / `Up` | move highlight by one option |
| `Home` / `End` | move highlight to first/last option |
| `Enter` | select the highlighted option |
| `Escape` | close the menu, return focus to the control |
| `Tab` | close the menu, move to next focusable |
| `Type` (combobox) | filter the list by typed prefix |
| `Backspace` (multiselect) | remove the last selected item |

States: `closed`, `open`, `loading` (async fetch), `error`, `empty` (no matching options).

### 5.4 DatePicker / TimePicker / DateTimePicker / DateRangePicker
| key | action |
|---|---|
| `Alt+Down` | open the calendar panel |
| `Escape` | close the panel, restore focus |
| `Tab` | cycle between prev-month, grid, next-month, time (DateTimePicker) |
| `ArrowUp/Down/Left/Right` | move the highlighted date by one day |
| `PageUp` / `PageDown` | move by one month |
| `Shift+PageUp` / `Shift+PageDown` | move by one year |
| `Enter` / `Space` | select the highlighted date and close (single) / anchor the range (range) |

States: `closed`, `open`, `disabled`, `error`, `range-start`, `range-middle`, `range-end`.

### 5.5 FileDropzone
| key | action |
|---|---|
| `Enter` / `Space` | open the native file dialog when focus is on the drop area |
| `Tab` | move focus into the file list |
| `Delete` / `Backspace` | remove the focused file |
| `Escape` | clear the selection |

States: `idle`, `hover` (drag-over), `focus`, `uploading`, `error`, `empty`.

### 5.6 FieldArray
| key | action |
|---|---|
| `Tab` | move between items |
| `Enter` on the add button | append a new item |
| `Delete` on an item remove button | remove the item |

States: `empty`, `populated`, `dirty`.

### 5.7 Error summary / focus management
- `FormErrorSummary` renders a list of `<li>` items, each focusable via `Tab`. Pressing an item
  moves focus to the first invalid field of that item and announces the error through the live
  region. When the summary is dismissed (Escape / close button) focus returns to the trigger
  element that opened it, or to the form's first focusable control if there is none.
- The summary is announced by screen readers as `role="alert"` when it gains errors and
  `aria-live="polite"` for status changes.
