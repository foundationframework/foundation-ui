'use client';
// @ottili/foundation-ui/patterns — PipelineStrip and StageStepper.
//
// One component for every staged process the products have: HQ deals and customers, LD3 content
// (draft → review → verified → published), Alran runs (queued → running → review → done). The
// strip is configuration; the product brings stages and items, the Foundation brings the look.

import { createElement, useState, type ReactElement, type ReactNode } from 'react';
import { classNames as cx } from '../classnames.js';
import { Icon } from '../icons.js';
import { useUi } from '../theme.js';
import { EntityTile } from '../data.js';

/** The semantic tone of a stage header. Status hues, never the company accent. */
export type StageTone = 'neutral' | 'info' | 'insight' | 'success' | 'warning' | 'danger';

export interface PipelineStage {
  readonly id: string;
  readonly label: string;
  readonly tone?: StageTone;
  readonly count: number;
  /** The stage's sum, already formatted (`Intl`), e.g. "42.300 €". */
  readonly sum?: string;
  /** The top items of the stage; the strip shows them, a list shows the rest. */
  readonly items?: readonly {
    readonly id: string;
    readonly name: string;
    readonly secondary?: ReactNode;
    readonly logo?: ReactNode;
    readonly href?: string;
  }[];
}

export interface PipelineStripProps {
  readonly stages: readonly PipelineStage[];
  /** Accessible name of the strip, e.g. "Customers by stage". */
  readonly label: string;
  /** How many items each stage shows. */
  readonly itemsPerStage?: number;
  readonly collapsible?: boolean;
  readonly defaultCollapsed?: boolean;
  /** Number the stage headers ("1. Lead"). */
  readonly numbered?: boolean;
  readonly onStageSelect?: (stageId: string) => void;
}

export function PipelineStrip(props: PipelineStripProps): ReactElement {
  const { translate } = useUi();
  const [collapsed, setCollapsed] = useState(props.defaultCollapsed === true);
  const limit = props.itemsPerStage ?? 2;
  return createElement(
    'section',
    { className: cx('ottili-pipeline', collapsed && 'is-collapsed'), 'aria-label': props.label },
    // Collapsible strips get a header row: the label is visible there and the toggle sits at its
    // end, never floating over the content above.
    props.collapsible === true
      ? createElement(
          'div',
          { className: 'ottili-pipeline__header' },
          createElement('h2', { className: 'ottili-pipeline__title' }, props.label),
          createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-pipeline__toggle',
              'aria-expanded': collapsed ? 'false' : 'true',
              'aria-label': translate(collapsed ? 'foundation.pattern.expand' : 'foundation.pattern.collapse'),
              onClick: () => setCollapsed((c) => !c),
            },
            createElement(Icon, { name: collapsed ? 'chevron-down' : 'chevron-up', size: 16 }),
          ),
        )
      : null,
    createElement(
      'ol',
      { className: 'ottili-pipeline__stages' },
      ...props.stages.map((stage, index) =>
        createElement(
          'li',
          { key: stage.id, className: cx('ottili-pipeline__stage', `ottili-pipeline__stage--${stage.tone ?? 'neutral'}`) },
          createElement(
            props.onStageSelect === undefined ? 'div' : 'button',
            {
              className: 'ottili-pipeline__head',
              ...(props.onStageSelect === undefined
                ? {}
                : { type: 'button', onClick: () => props.onStageSelect?.(stage.id) }),
            },
            createElement(
              'span',
              { className: 'ottili-pipeline__label' },
              props.numbered === true ? `${index + 1}. ${stage.label}` : stage.label,
            ),
            createElement(
              'span',
              { className: 'ottili-pipeline__summary' },
              stage.sum === undefined
                ? String(stage.count)
                : translate('foundation.pattern.stage_summary', { count: stage.count, sum: stage.sum }),
            ),
          ),
          collapsed || stage.items === undefined || stage.items.length === 0
            ? null
            : createElement(
                'ul',
                { className: 'ottili-pipeline__items' },
                ...stage.items.slice(0, limit).map((item) =>
                  createElement(
                    'li',
                    { key: item.id, className: 'ottili-pipeline__item' },
                    createElement(EntityTile, { name: item.name, logo: item.logo, size: 'sm' }),
                    createElement(
                      'span',
                      { className: 'ottili-pipeline__item-text' },
                      item.href === undefined
                        ? createElement('span', { className: 'ottili-pipeline__item-name' }, item.name)
                        : createElement('a', { className: 'ottili-pipeline__item-name', href: item.href }, item.name),
                      item.secondary === undefined
                        ? null
                        : createElement('span', { className: 'ottili-pipeline__item-secondary' }, item.secondary),
                    ),
                  ),
                ),
                stage.items.length > limit
                  ? createElement(
                      'li',
                      { key: 'more', className: 'ottili-pipeline__more' },
                      translate('foundation.pattern.more_in_stage', { count: stage.items.length - limit }),
                    )
                  : null,
              ),
          index < props.stages.length - 1
            ? createElement(
                'span',
                { className: 'ottili-pipeline__chevron', 'aria-hidden': 'true' },
                createElement(Icon, { name: 'chevron-right', size: 16 }),
              )
            : null,
        ),
      ),
    ),
  );
}

export type StageState = 'done' | 'current' | 'upcoming' | 'lost';

export interface StageStepperProps {
  readonly label: string;
  readonly steps: readonly { readonly id: string; readonly label: string; readonly state: StageState }[];
}

/** The record page's process bar: done, current, upcoming and lost, with connectors. */
export function StageStepper(props: StageStepperProps): ReactElement {
  const { translate } = useUi();
  return createElement(
    'ol',
    { className: 'ottili-stage-stepper', 'aria-label': props.label },
    ...props.steps.map((step, index) =>
      createElement(
        'li',
        {
          key: step.id,
          className: cx('ottili-stage-stepper__step', `is-${step.state}`),
          'aria-current': step.state === 'current' ? 'step' : undefined,
        },
        createElement(
          'span',
          { className: 'ottili-stage-stepper__marker', 'aria-hidden': 'true' },
          step.state === 'done'
            ? createElement(Icon, { name: 'check', size: 16 })
            : step.state === 'lost'
              ? createElement(Icon, { name: 'close', size: 16 })
              : String(index + 1),
        ),
        createElement('span', { className: 'ottili-stage-stepper__label' }, step.label),
        step.state === 'done' || step.state === 'lost' || step.state === 'current'
          ? createElement(
              'span',
              { className: 'ottili-visually-hidden' },
              ` (${translate(step.state === 'done' ? 'foundation.pattern.stage_done' : step.state === 'lost' ? 'foundation.pattern.stage_lost' : 'foundation.pattern.stage_current')})`,
            )
          : null,
      ),
    ),
  );
}
