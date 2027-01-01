'use client';
// @ottili/foundation-ui — subpath "./patterns"
//
// The Ottili Standard signature patterns (DESIGN_BRIEF §2.7): page structure, KPI rows, pipeline
// strip, stage stepper, record page pieces, table card, form page pieces, evidence and AI
// workspace pieces. Built only from tokens and the components in this package; a product composes
// pages from these instead of writing layout CSS.

export const MODULE_ID = 'ottili.foundation.ui/patterns' as const;

export { DailyBriefing, KpiRow, PageGrid, PageHeader, SectionCard } from './patterns/page.js';
export type { DailyBriefingProps, PageHeaderProps, SectionCardProps } from './patterns/page.js';

export { PipelineStrip, StageStepper } from './patterns/pipeline.js';
export type { PipelineStage, PipelineStripProps, StageState, StageStepperProps, StageTone } from './patterns/pipeline.js';

export { ActivityTimeline, NoteList, RecordHeaderCard, TaskList } from './patterns/record.js';
export type { KeyFact, NoteItem, RecordHeaderCardProps, TaskItem, TimelineEvent } from './patterns/record.js';

export { FilterChip, RowActionsButton, TableActionCell, TableCard } from './patterns/table.js';
export type { FilterChipProps, TableActionCellProps, TableCardProps, TableCardTab } from './patterns/table.js';

export { AutosaveStatus, FormSection, LineItemsTable, quoteTotals, SummaryCard, useAutosave } from './patterns/form.js';
export type { AutosaveState, FormSectionProps, LineItemsTableProps, QuoteLine, QuoteTotals, SummaryCardProps } from './patterns/form.js';

export { ApprovalPrompt, ChatMessage, ClaimCard, EvidenceCompare, PlanChecklist, SourceCard, ToolCallCard } from './patterns/ai.js';
export type { ChatMessageProps, ClaimCardProps, Credibility, EvidenceSource, ToolCallCardProps, ToolEffect } from './patterns/ai.js';
