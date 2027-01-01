// @ottili/foundation-ui/kit/business — what every business screen is made of: the object registry,
// exact business numbers and the state of a list.
export { named, say, sayIn, words, type Language, type Words } from './words.js';
export {
  QUANTITY_DIGITS,
  RATE_DIGITS,
  currencyDigits,
  decimalText,
  formatCount,
  formatMinor,
  formatMinorShort,
  formatQuantity,
  formatRate,
  inputText,
  languageTag,
  parseMinor,
  parseQuantity,
  parseRate,
  parseScaled,
  type NumberProblem,
  type Parsed,
} from './values.js';
export {
  availableActions,
  createRegistry,
  defineObject,
  fieldOf,
  filterOperators,
  mayEdit,
  operatorsFor,
  visibleFields,
  type Action,
  type AvailableAction,
  type BoardSpec,
  type Can,
  type Duplicates,
  type Extension,
  type Field,
  type FieldType,
  type Filter,
  type FilterOperator,
  type Filterable,
  type Group,
  type ObjectDefinition,
  type Option,
  type PlainFieldType,
  type Registry,
  type Relation,
  type Row,
  type Sort,
  type StatusTone,
  type Tab,
  type View,
} from './registry.js';
export { differsFromView, narrowedBy, nextSort, readState, stateOfView, writeState, type ListState } from './view-state.js';
export { BUSINESS_WORDS, word as businessWord, type BusinessWord } from './labels.js';
export { addressLines, clockOf, countryName, fieldText, formatDay, formatMoment, isNumeric, momentOf, type Address, type RecordLink } from './field-text.js';
export { AddressInput, FieldInput, FieldValue, LookupInput, ScaledInput, type FieldInputProps, type LookupOption } from './fields.js';
export { DataGrid, columnsOf, type DataGridProps, type GridColumn } from './grid.js';
export { BusinessProvider, failedWith, problemOf, useBusiness, type BoardLane, type Business, type BusinessSource, type HistoryEntry, type ListRequest, type Page, type SaveResult, type Similar } from './source.js';
export { changesOf, checkFields, formFields, mergeConflict, sameValue, type Merge } from './form-logic.js';
export { FieldSet, FieldsDrawer, FormDrawer, LeaveDialog, RecordForm, type FieldsDrawerProps, type RecordFormProps } from './form.js';
export { DocumentPreview, DocumentSheet, type DocumentPreviewProps, type DocumentSheetProps, type SheetColumn, type SheetFact, type SheetRow } from './document.js';
export { LineItems, type LineItemsProps, type LineTotal } from './line-items.js';
export { afterSave, CLEAN as CLEAN_LINE, fillIn, isClean, toSend, typeInto, type LineDraft } from './line-logic.js';
export { StageBar, type StageSpec } from './stage-bar.js';
export { ProcessView, type ProcessStep } from './process-view.js';
export { useActions, type ActionRunner } from './actions.js';
export { collect, csvOf, download, EXPORT_LIMIT } from './export.js';
export { DisplayMenu, FilterBar, useViews, ViewBar } from './list-tools.js';
export { ObjectBoard, type ObjectBoardProps } from './object-board.js';
export { NoPermission, ObjectList, type ObjectListProps } from './object-list.js';
export { recordPath } from './paths.js';
export { MergeDialog, MergedNotice, SimilarNotice, SimilarRecords } from './duplicates.js';
export { useRecords, type Records } from './use-records.js';
export { ObjectRecord, RecordHistory, RecordPanel, RecordValue, RelatedRecords, useRecord, type LoadedRecord, type ObjectRecordProps, type SlotContext, type Slots } from './record.js';
