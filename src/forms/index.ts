'use client';
// @ottili/foundation-ui — subpath "./forms"
//
// v2 form primitives and the form engine. Built BESIDE the v1 composite layer in `../forms.ts`
// (which keeps the composites: DatePicker, MultiSelect, Form, FormErrorSummary, …). This module
// exports the primitives a product wires its own forms with: labelled field parts, the masked
// inputs, the pickers, the async/virtualised selects, the file dropzone, the validation engine
// and the error summary.
//
// SSR-safe: no window/document at import time, no module-load side effects, tree-shakeable
// named exports, no global state. German copy first, English second (see messages.de.ts).

export {
  Field,
  Label,
  Hint,
  Error,
  Fieldset,
  FieldLegend,
  TextInput,
  Textarea,
  NumberInput,
  MoneyInput,
  PasswordInput,
  Checkbox,
  CheckboxGroup,
  Radio,
  RadioGroup,
  Switch,
  FieldArray,
  useFieldArray,
} from './fields.js';
export type {
  FieldProps,
  LabelProps,
  HintProps,
  ErrorProps,
  FieldsetProps,
  FieldLegendProps,
  TextInputProps,
  TextareaProps,
  NumberInputProps,
  MoneyInputProps,
  PasswordInputProps,
  CheckboxProps,
  CheckboxGroupProps,
  RadioProps,
  RadioGroupProps,
  SwitchProps,
  FieldArrayProps,
} from './fields.js';

export {
  DatePicker,
  TimePicker,
  DateTimePicker,
  DateRangePicker,
} from './pickers.js';
export type {
  DatePickerProps,
  TimePickerProps,
  DateTimePickerProps,
  DateRangePickerProps,
} from './pickers.js';

export {
  Select,
  Combobox,
  Multiselect,
  AsyncSelect,
  AsyncCombobox,
  AsyncMultiselect,
} from './selects.js';
export type {
  SelectProps,
  ComboboxProps,
  MultiselectProps,
  AsyncSelectProps,
  AsyncComboboxProps,
  AsyncMultiselectProps,
  SelectOption,
} from './selects.js';

export { FileDropzone } from './dropzone.js';
export type { FileDropzoneProps, FileDropzoneFile } from './dropzone.js';

export {
  maskIban,
  maskVatId,
  maskGermanPostcode,
  maskGermanPhone,
  unmask,
} from './masks.js';
export type { MaskResult } from './masks.js';

export {
  defineForm,
  useSubmit,
  useDirty,
  useUnsavedChangesGuard,
  useDraftAutosave,
  useField,
  useFormState,
  validateField,
  validateForm,
  formatValidationErrors,
} from './validation.js';
export type {
  FormSchema,
  FieldSchema,
  FieldErrors,
  FormState,
  SubmitResult,
  ValidationIssue,
} from './validation.js';

export { FormErrorSummary, useErrorSummaryFocus } from './error-summary.js';
export type { FormErrorSummaryProps, ErrorSummaryItem } from './error-summary.js';
