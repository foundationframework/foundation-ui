'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "."
//
// The DOM renderer for the Ottili Foundation design system (workstream E).
//
// It renders the semantics that `@ottili/foundation-design` defines and nothing else: no
// product copy, no domain logic, no state machine of its own. The keyboard and focus behaviour
// lives in `./behaviour`, which has no framework in it, so the browser conformance run exercises
// the same code the shipped page does.

export const FOUNDATION_PACKAGE_ID = '@ottili/foundation-ui' as const;
export const FOUNDATION_PACKAGE_VERSION = '3.0.0-alpha.1' as const;
export const FOUNDATION_RUNTIME_SUPPORT = ['B', '-', 'S', '-'] as const;
export const MODULE_ID = 'ottili.foundation.ui/index' as const;

export {
  HeadingLevel,
  HeadingLevelRoot,
  UiProvider,
  useHeadingLevel,
  useUi,
  themeCss,
  themeStyleElement,
  themeAttributes,
  applyThemeKnobs,
  useThemeKnobs,
} from './theme.js';
export type { UiContextValue, UiProviderProps } from './theme.js';
export {
  applyResolvedThemeProfile,
  applyThemeProfile,
  createThemeProfileChannel,
  readSystemColourMode,
  useSystemColourMode,
  useThemeProfile,
  watchThemeProfile,
} from './theme-runtime.js';
export type {
  ThemeProfileChannel,
  ThemeProfileRead,
  UseThemeProfileOptions,
  WatchThemeProfileOptions,
} from './theme-runtime.js';

export {
  AccessibleNameMissing,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Chip,
  Combobox,
  Divider,
  Field,
  FieldLegend,
  Fieldset,
  FocusRing,
  Glyph,
  Grid,
  Heading,
  IconButton,
  initialsOf,
  Inline,
  Portal,
  Progress,
  RadioGroup,
  ScrollArea,
  Select,
  Skeleton,
  Spinner,
  SplitView,
  Stack,
  StatusPill,
  Switch,
  Textarea,
  TextInput,
  VisuallyHidden,
  classNames,
  passthrough,
} from './primitives.js';
export type {
  BorderToken,
  ButtonProps,
  ButtonVariant,
  CardProps,
  CardTone,
  ComboboxOption,
  ComboboxProps,
  ControlSize,
  FieldProps,
  FieldLegendProps,
  FieldsetProps,
  GridColumns,
  GlyphName,
  Intent,
  RadiusToken,
  ScrollAreaProps,
  SelectOption,
  SpaceToken,
  SplitRatio,
  SplitViewProps,
  StatusName,
  SurfaceToken,
  BoxProps,
  DividerProps,
  FocusRingProps,
  GridProps,
  InlineProps,
  PortalProps,
  StackProps,
  VisuallyHiddenProps,
  CardHeaderProps,
  SpinnerProps,
} from './primitives.js';

export {
  DEFAULT_HELP_PANEL_LABELS,
  HelpPanel,
  createDocsIndex,
  formatShortcut,
  resolveRouteHelp,
  searchDocs,
} from './help.js';
export type {
  DocsEntry,
  DocsHit,
  DocsIndex,
  DocsQueryOptions,
  HelpPanelLabels,
  HelpPanelProps,
  HelpShortcut,
} from './help.js';

export { FeatureStateView, LoadingLayout, StateBoundary, StatePanel } from './states.js';
export type { FeatureStateViewProps } from './states.js';

export {
  DegradedState,
  EmptyState,
  ErrorState,
  LockedState,
  OfflineState,
  PermissionState,
  JobProgressToast,
  ToastProvider,
  ToastViewport,
  UndoToast,
  useToast,
} from './feedback.js';
export type {
  ContentStateProps,
  DegradedStateProps,
  ErrorStateProps,
  JobProgressToastProps,
  LockedStateProps,
  PermissionStateProps,
  ToastContextValue,
  ToastTone,
  UndoToastProps,
} from './feedback.js';
export { DEFAULT_TOAST_DURATION_MS } from './feedback.js';
export {
  Accordion,
  AppFrame,
  AppShell,
  Breadcrumbs,
  Pagination,
  Segmented,
  Sidebar,
  Stepper,
  Tabs,
  TopBar,
  Tree,
} from './navigation.js';
export type {
  AccordionItem,
  AppFrameProps,
  AppShellProps,
  NavigationGroup,
  NavigationItem,
  SidebarVariant,
  StepperStep,
  TabDefinition,
  TreeNode,
} from './navigation.js';

export {
  AlertDialog,
  Banner,
  CommandPalette,
  ContextMenu,
  Dialog,
  Drawer,
  Inspector,
  Menu,
  Popover,
  Sheet,
  Toast,
  Tooltip,
  TypeConfirmDialog,
  focusTrap,
  useFocusTrap,
  composeHandlers,
  paletteMessage,
  usePaletteShortcut,
} from './overlays.js';
export type {
  AlertDialogProps,
  CommandPaletteProps,
  DialogProps,
  InspectorProps,
  InspectorSection,
  MenuItem,
  PaletteMessage,
  SheetProps,
  TooltipProps,
  TypeConfirmDialogProps,
} from './overlays.js';

export {
  ActivityFeed,
  BoardView,
  CalendarView,
  CodeBlock,
  DataTable,
  DataGrid,
  DefinitionList,
  Diff,
  FilterChips,
  JsonViewer,
  Kanban,
  KeyValue,
  KpiCard,
  List,
  Metric,
  Status,
  Table,
  TableToolbar,
  Timeline,
  TreeGrid,
  WorkbookColumnFilter,
  WorkbookGrid,
} from './data.js';
export type {
  CalendarViewProps,
  CodeBlockProps,
  Column,
  DataGridBulkAction,
  DataGridColumn,
  DataGridLabels,
  DataGridPaginationState,
  DataGridProps,
  DataGridSortDirection,
  DataTableProps,
  DiffLine,
  DiffLineKind,
  DiffProps,
  JsonNode,
  JsonViewerProps,
  KanbanCard,
  KanbanColumn,
  KanbanMoveRequest,
  KanbanMoveVerdict,
  KanbanProps,
  KeyValueItem,
  KeyValueProps,
  ListItem,
  ListProps,
  MetricDirection,
  MetricProps,
  MetricSentiment,
  StatusProps,
  TableProps,
  TimelineEntry,
  TreeGridNode,
  TreeGridProps,
  SortDirection,
  WorkbookCellChange,
  WorkbookColumnFilterProps,
  WorkbookEditAction,
  WorkbookGridProps,
  WorkbookOperationState,
  WorkbookOperationStatus,
  WorkbookSort,
  WorkbookSortDirection,
} from './data.js';
export {
  DEFAULT_DATA_GRID_LABELS,
  buildJsonNodes,
  computeDiff,
  resolveSentiment,
  splitLines,
  visibleJsonNodes,
} from './data.js';

export { BarChart, ChartLegend, ChartTable, LineChart, Sparkline, UptimeStrip } from './charts.js';
export type { ChartProps, UptimeDay } from './charts.js';

export {
  attach,
  closeOverlay,
  isContextMenuChord,
  isDisclosureChord,
  openContextMenuAt,
  openOverlay,
  setTooltipVisible,
} from './behaviour.js';

export {
  CodeEditorAdapter,
  ColorPicker,
  CompanySwitcher,
  CurrencyInput,
  DatePicker,
  DateTimePicker,
  FileInput,
  FilterBuilder,
  Form,
  MultiSelect,
  NumberInput,
  PermissionMatrix,
  RichTextEditorAdapter,
  SearchField,
  Slider,
  TagInput,
  TimezonePicker,
} from './forms.js';
export type {
  CodeEditorAdapterProps,
  CodeEditorValue,
  ColorPickerProps,
  CurrencyInputProps,
  DatePickerProps,
  DateTimePickerProps,
  FileInputProps,
  FilterBuilderProps,
  FilterField,
  FormProps,
  MultiSelectOption,
  MultiSelectProps,
  NumberInputProps,
  PermissionRow,
  RichTextEditorAdapterProps,
  RichTextEditorValue,
  TimezoneOption,
  TimezonePickerProps,
} from './forms.js';

export {
  ButtonGroup,
  LinkButton,
  MenuButton,
  SplitButton,
  Toggle,
  ToggleGroup,
} from './actions.js';
export type {
  ButtonGroupProps,
  LinkButtonProps,
  MenuButtonProps,
  SplitButtonProps,
  ToggleGroupProps,
  ToggleItem,
  ToggleProps,
} from './actions.js';

export { UploadDropzone, UploadList, UploadWidget, UPLOAD_STATUS_LABEL } from './upload.js';
export type {
  UploadDropzoneProps,
  UploadHandler,
  UploadItem,
  UploadListProps,
  UploadProgressContext,
  UploadStatus,
  UploadWidgetProps,
} from './upload.js';

export {
  ApprovalItem,
  AvatarStack,
  CoachMark,
  CommentThread,
  Composer,
  DiffView,
  DonutChart,
  Dropzone,
  FileList,
  FlowCanvas,
  FlowInspector,
  FlowNodeCard,
  Gauge,
  Heatmap,
  ListRow,
  LogStream,
  NotificationCentre,
  Transcript,
} from './surfaces.js';
export type { FlowNode } from './surfaces.js';

export {
  CommandSurface,
  CommandSurfaceConsent,
  CommandSurfaceRow,
} from './command-surface.js';
export type {
  CommandSurfaceAction,
  CommandSurfaceConsentProps,
  CommandSurfaceLabels,
  CommandSurfaceProps,
} from './command-surface.js';
export type { OfficeConsentItem } from '@ottili/foundation-core/office-consent-provider';

export { officeWorkbookResponsesToSheets, officeWorkbookToSheets } from './office-workbook.js';
export type {
  OfficeCellLike,
  OfficeCellResponseLike,
  OfficeSheetLike,
  OfficeSheetResponseLike,
  OfficeWorkbookToSheetsOptions,
  WorkbookCellValue,
  WorkbookColumn,
  WorkbookSheet,
} from './office-workbook.js';

export {
  Actions,
  Activity,
  Attachments,
  Audit,
  Comments,
  FieldGroup,
  RecordHeader,
  RecordView,
  RelatedList,
} from './records.js';
export type {
  ActionsProps,
  ActivityProps,
  AttachmentEntry,
  AttachmentsProps,
  AuditProps,
  CommentEntry,
  CommentsProps,
  FieldGroupProps,
  RecordAction,
  RecordActionBlockedState,
  RecordColumnConfiguration,
  RecordFieldKind,
  RecordHeaderProps,
  RecordTabId,
  RecordViewProps,
  RelatedListProps,
} from './records.js';

export {
  ActivityTimeline,
  ApprovalCard,
  ErrorBoundary,
  JobProgress,
  MissingIntegrationState,
  ProductLockState,
  SearchBox,
  SessionExpiredView,
  ShareHandoffStatus,
  DEFAULT_SHARE_HANDOFF_LABELS,
  SHARE_HANDOFF_IN_FLIGHT_STATES,
  shareHandoffNeedsAttention,
  shareLinkUsableDespiteHandoff,
} from './platform.js';
export type {
  ActivityTimelineEvent,
  ActivityTimelineProps,
  ApprovalCardProps,
  ErrorBoundaryPresentation,
  ErrorBoundaryProps,
  JobProgressProps,
  MissingIntegrationStateProps,
  ProductLockStateProps,
  SearchBoxProps,
  SessionExpiredViewProps,
  ShareHandoffDependency,
  ShareHandoffDependencyState,
  ShareHandoffReason,
  ShareHandoffSeverity,
  ShareHandoffState,
  ShareHandoffStatusLabels,
  ShareHandoffStatusProps,
  ShareHandoffView,
} from './platform.js';

export {
  ArtifactReference,
  CostUsage,
  PlanPreview,
  TerminalView,
  TERMINAL_DEFAULT_OVERSCAN,
  TERMINAL_DEFAULT_ROW_HEIGHT,
  TERMINAL_DEFAULT_VIEWPORT_HEIGHT,
  needsAcknowledgment,
} from './execution.js';
export type {
  ArtifactReferenceProps,
  CostUsageProps,
  PlanPreviewProps,
  ProposedEffect,
  ProposedEffectKind,
  TerminalViewProps,
} from './execution.js';

export {
  ActionPreflightPanel,
  MODULE_ID as ACTION_PREFLIGHT_MODULE_ID,
  preflightEffectsToProposedEffects,
  savedViewDiffHunks,
} from './action-preflight.js';
export type {
  ActionPreflightAiContext,
  ActionPreflightPanelProps,
  AffectedSavedView,
  ReauthorizeRequest,
} from './action-preflight.js';

// Motion primitives (`motion.ts`). Re-exported from the root barrel, as the design does.
export { AnimatedNumber, Reveal, transitionToRecord, useFlipList, useOptimisticUndo } from './motion.js';
