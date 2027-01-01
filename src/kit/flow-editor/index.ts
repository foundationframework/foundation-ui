// @ottili/foundation-ui/kit/flow-editor — the node editor of Ottili Flows, shared by every product.
//
//   import { FlowEditor } from '@ottili/foundation-ui/kit/flow-editor';
//   import '@ottili/foundation-ui/kit.css';
//   import '@ottili/foundation-ui/kit-flow-editor.css';
//
// The modules without React (model, geometry, history, schema) are exported too, so a product can
// check, lay out or change a flow without drawing it.
export { FlowEditor, type FlowEditorProps } from './editor.js';
export {
  FlowCanvas,
  NOTHING_SELECTED,
  runTone,
  type FlowCanvasHandle,
  type FlowCanvasProps,
} from './canvas.js';
export { FlowPalette, type FlowPaletteProps } from './palette.js';
export { FlowInspector, type FlowInspectorProps } from './inspector.js';
export { useStepTests, TryStep, type StepTests } from './try-step.js';
export { parseCurl, shellWords, type CurlResult, type HttpConfig } from './curl.js';
export { HttpSettings, KeyValueRows, tidy, HTTP_METHODS } from './http-settings.js';
export { CodeField, highlight } from './code-field.js';
export { DataTree } from './data-tree.js';
export { FlowRunList, RunStrip, OutcomeBadge } from './runs.js';
export { FlowRunView, type FlowRunViewProps } from './run-view.js';
export { FlowOverview, FlowAlerts, type FlowOverviewItem, type FlowAlert } from './overview.js';
export {
  outcomeOf,
  decisionOf,
  shownOutcome,
  durationOf,
  shortDuration,
  timeline,
  stepStatesOf,
  successRate,
  referenceTo,
  reasonText,
  type Outcome,
  type Decision,
  type FlowRunStep,
  type FlowRunSummary,
  type FlowRunRecord,
} from './run-model.js';
export {
  type FlowPosition,
  type FlowNode,
  type FlowEdge,
  type FlowGraph,
  type FlowTrigger,
  type FlowWebhook,
  type FlowPoll,
  type StepTester,
  type StepTestResult,
  type LocalizedText,
  type NodeManifest,
  type OutPort,
  type ConnectRefusal,
  type ConnectCheck,
  type ProblemSeverity,
  type FlowFinding,
  type FlowProblem,
  type StepState,
  type StepStates,
  type FlowSelection,
  type ChangeMeta,
  type FlowMode,
} from './types.js';
export {
  type NodeTypes,
  nodeTypesOf,
  manifestOf,
  outcomesOf,
  portKeyOf,
  portsOf,
  edgesFromPort,
  canConnect,
  uniqueId,
  connect,
  reconnect,
  disconnect,
  setCondition,
  createNode,
  addNode,
  removable,
  removeNodes,
  canInsert,
  insertOnEdge,
  downstream,
  moveNodes,
  updateNode,
  setConfig,
  setOnError,
  validateFlow,
  mergeProblems,
  problemsOf,
} from './model.js';
export {
  NODE_WIDTH,
  NODE_HEAD,
  PORT_ROW,
  PORT_ROW_TOUCH,
  PORT_PAD,
  GRID,
  LAYER_GAP,
  ROW_GAP,
  ZOOM_MIN,
  ZOOM_MAX,
  type Rect,
  type View,
  nodeHeight,
  inputPoint,
  outputPoint,
  portPoint,
  edgePath,
  edgePoint,
  edgeDistance,
  snap,
  snapPoint,
  rectContains,
  rectsOverlap,
  rectBetween,
  boundsOf,
  nodeRects,
  clampZoom,
  toWorld,
  toScreen,
  zoomAt,
  fitView,
  openingView,
  freeSpot,
  autoLayout,
  positionsOf,
} from './geometry.js';
export {
  type GraphSnapshot,
  type FlowHistory,
  HISTORY_LIMIT,
  COALESCE_MS,
  emptyHistory,
  snapshotOf,
  record,
  undo,
  redo,
} from './history.js';
export { fieldsOf, enumValue, humanize, type FieldKind, type FieldSpec } from './schema.js';
export { feLabel, type FlowEditorLabel } from './labels.js';
export { findNodes, type FindEntry } from './popups.js';
export {
  REFERABLE_ID,
  copyNodes,
  duplicateNodes,
  idProblem,
  pasteNodes,
  renameNode,
  rewriteReferences,
  type FlowClip,
  type IdProblem,
  type PasteAt,
} from './refs.js';
export {
  MINUTE_STEPS,
  OPERATORS,
  RETRY_CLASSES,
  badFilterTerm,
  callsAction,
  formatCondition,
  formatRecurrence,
  isReference,
  parseCondition,
  parseRecurrence,
  referencesAt,
  schemaPaths,
  toOperand,
  upstreamOf,
  type Condition,
  type ConditionOperator,
  type DataRef,
  type Frequency,
  type PredicateManifest,
  type Recurrence,
  type TriggerManifest,
} from './data.js';
export { ConditionField, TriggerSettings, conditionMessage, triggerOfKind } from './fields.js';
