// The whole editor: tools, node list, canvas, settings and problems, with undo and redo. It is
// controlled: `spec` in, every change out through `onChange`; saving and publishing are the
// product's buttons in `actions`.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Badge, Button, Drawer, Icon, IconButton, cx } from '../components.js';
import { label } from '../config.js';
import type { PredicateManifest, TriggerManifest } from './data.js';
import { FlowCanvas, NOTHING_SELECTED, type FlowCanvasHandle } from './canvas.js';
import { ToolButton } from './glyphs.js';
import {
  emptyHistory,
  record,
  redo as redoStep,
  undo as undoStep,
  type FlowHistory,
} from './history.js';
import { useStepTests } from './try-step.js';
import { FlowInspector } from './inspector.js';
import { feLabel, isGerman, localized, problemText } from './labels.js';
import { manifestOf, nodeTypesOf, problemsOf, removeNodes } from './model.js';
import { duplicateNodes } from './refs.js';
import { FlowPalette } from './palette.js';
import { fieldsOf } from './schema.js';
import type {
  ChangeMeta,
  FlowFinding,
  FlowGraph,
  FlowMode,
  FlowNode,
  FlowProblem,
  FlowSelection,
  NodeManifest,
  StepStates,
  StepTester,
} from './types.js';
import { useSize } from './use-canvas.js';

export interface FlowEditorProps<S extends FlowGraph> {
  readonly spec: S;
  readonly onChange?: ((next: S) => void) | undefined;
  readonly nodeTypes: readonly NodeManifest[];
  /** The server's findings (`/validate`); the editor adds what it can see itself. */
  readonly findings?: readonly FlowFinding[] | undefined;
  /** `view` changes nothing; `run` shows `stepStates` and changes nothing. */
  readonly mode?: FlowMode | undefined;
  readonly stepStates?: StepStates | undefined;
  /** Save, publish and the like, at the end of the tool bar. */
  readonly actions?: ReactNode;
  readonly height?: number | string | undefined;
  /** Change it to forget the undo history (another flow was loaded). Default: `spec.flow_id`. */
  readonly historyKey?: string | undefined;
  readonly summarize?: ((node: FlowNode, type: NodeManifest | undefined) => string) | undefined;
  readonly className?: string | undefined;
  /** The registry's event types (`/registry/triggers`): names and payload fields. */
  readonly triggers?: readonly TriggerManifest[] | undefined;
  /** Registered rules (`/registry/predicates`) a condition may call. */
  readonly predicates?: readonly PredicateManifest[] | undefined;
  /** Runs one step of the draft (`POST /v2/flows/specs/test-step`); adds "Try this step". */
  readonly testStep?: StepTester | undefined;
}

export function FlowEditor<S extends FlowGraph>(props: FlowEditorProps<S>): ReactElement {
  const {
    spec,
    onChange,
    nodeTypes,
    findings,
    mode = 'edit',
    stepStates,
    actions,
    height,
    summarize,
    className,
    triggers,
    predicates,
    testStep,
  } = props;
  const tests = useStepTests(testStep);
  const historyKey = props.historyKey ?? (spec as { flow_id?: unknown }).flow_id?.toString() ?? '';
  const editable = mode === 'edit' && onChange !== undefined;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<FlowCanvasHandle>(null);
  const size = useSize(root);
  const layout =
    size.width === 0 || size.width >= 1040 ? 'wide' : size.width >= 640 ? 'medium' : 'phone';

  // ---------------------------------------------------------------- history

  const latest = useRef(spec);
  latest.current = spec;
  const history = useRef<{ key: string; value: FlowHistory }>({
    key: historyKey,
    value: emptyHistory(),
  });
  if (history.current.key !== historyKey)
    history.current = { key: historyKey, value: emptyHistory() };
  const [, setTick] = useState(0);
  const emit = useCallback(
    (next: S) => {
      latest.current = next;
      onChange?.(next);
      setTick((tick) => tick + 1);
    },
    [onChange],
  );
  const change = useCallback(
    (next: S, meta?: ChangeMeta) => {
      history.current.value = record(history.current.value, latest.current, meta?.coalesce ?? null);
      emit(next);
    },
    [emit],
  );
  const step = (direction: 'undo' | 'redo'): void => {
    if (!editable) return;
    const result = (direction === 'undo' ? undoStep : redoStep)(
      history.current.value,
      latest.current,
    );
    if (result === null) return;
    history.current.value = result.history;
    emit(result.spec);
    canvas.current?.announce(feLabel(direction === 'undo' ? 'undone' : 'redone'));
  };

  // ---------------------------------------------------------------- selection and panels

  const [chosen, setSelection] = useState<FlowSelection>(NOTHING_SELECTED);
  const selection = useMemo<FlowSelection>(() => {
    const nodes = chosen.nodes.filter((id) => spec.nodes.some((node) => node.id === id));
    const edge =
      chosen.edge !== null && spec.edges.some((entry) => entry.id === chosen.edge)
        ? chosen.edge
        : null;
    return nodes.length === chosen.nodes.length && edge === chosen.edge ? chosen : { nodes, edge };
  }, [chosen, spec]);
  const something = selection.nodes.length > 0 || selection.edge !== null;

  const [showPalette, setShowPalette] = useState(true);
  const [sheet, setSheet] = useState<'palette' | 'inspector' | 'problems' | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [selectArea, setSelectArea] = useState(false);
  const [copied, setCopied] = useState(false);
  const [maximised, setMaximised] = useState(false);
  // The settings open when the pointer is let go: a panel must not slide in under a drag.
  const [held, setHeld] = useState(false);
  const [docked, setDocked] = useState(false);
  useEffect(() => {
    if (!held) setDocked(something);
  }, [something, held]);
  useEffect(() => {
    if (!held) return undefined;
    const release = (): void => setHeld(false);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [held]);
  const inspectorOpen = docked && something && layout !== 'phone';
  const problems = useMemo(
    () => problemsOf(spec, nodeTypes, findings),
    [spec, nodeTypes, findings],
  );
  const types = useMemo(() => nodeTypesOf(nodeTypes), [nodeTypes]);
  const titleOf = (id: string): string => {
    const node = spec.nodes.find((entry) => entry.id === id);
    return node === undefined ? id : localized(manifestOf(node, types)?.title, node.type);
  };
  const fieldTitle = (problem: FlowProblem): string | undefined => {
    const node = spec.nodes.find((entry) => entry.id === problem.node_id);
    if (node === undefined || problem.field === undefined) return undefined;
    return fieldsOf(manifestOf(node, types)?.input_schema, isGerman()).find(
      (field) => field.name === problem.field,
    )?.title;
  };
  const hasTrigger = spec.nodes.some((node) => node.type === 'trigger');
  const addable = useMemo(
    () => nodeTypes.filter((type) => type.node_type !== 'trigger' || !hasTrigger),
    [nodeTypes, hasTrigger],
  );

  const openNode = (id: string): void => {
    setSelection({ nodes: [id], edge: null });
    if (layout === 'phone') setSheet('inspector');
    else {
      setDocked(true);
      // After the panel is there.
      window.setTimeout(
        () =>
          root.current
            ?.querySelector<HTMLElement>(
              '.ok-fe__inspector :is(input, textarea, select):not([disabled])',
            )
            ?.focus(),
        30,
      );
    }
  };

  /** A new "If" path: its condition is the next thing to write. */
  const openEdge = (id: string): void => {
    setSelection({ nodes: [], edge: id });
    if (layout === 'phone') setSheet('inspector');
    else {
      setDocked(true);
      window.setTimeout(
        () => root.current?.querySelector<HTMLElement>('[data-fe-condition]')?.focus(),
        60,
      );
    }
  };

  const onDelete = (ids: readonly string[]): void => {
    const next = removeNodes(latest.current, ids);
    if (next === latest.current) return;
    change(next);
    setSelection(NOTHING_SELECTED);
    setSheet(null);
    canvas.current?.focus();
    canvas.current?.announce(
      feLabel('deleted', { count: spec.nodes.length - next.nodes.length, key: 'Ctrl+Z' }),
    );
  };
  const onDuplicate = (ids: readonly string[]): void => {
    const copy = duplicateNodes(latest.current, ids, { x: 32, y: 48 });
    if (copy.ids.length === 0) return;
    change(copy.spec);
    setSelection({ nodes: copy.ids, edge: null });
    canvas.current?.announce(feLabel('duplicated', { count: copy.ids.length }));
  };

  const goTo = (problem: FlowProblem): void => {
    const edge = problem.edge_id;
    const node = problem.node_id;
    if (node !== undefined && spec.nodes.some((entry) => entry.id === node)) {
      setSelection({ nodes: [node], edge: null });
      canvas.current?.reveal(node, true);
    } else if (edge !== undefined) setSelection({ nodes: [], edge });
    setSheet(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    // A field keeps its own undo.
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === 'z') {
      event.preventDefault();
      step(event.shiftKey ? 'redo' : 'undo');
    } else if (mod && key === 'y') {
      event.preventDefault();
      step('redo');
    } else if (event.key === 'Escape' && !event.defaultPrevented && maximised) {
      event.preventDefault();
      setMaximised(false);
    }
  };

  // ---------------------------------------------------------------- drawing

  const errors = problems.filter((problem) => problem.severity === 'error').length;
  const countText =
    problems.length === 0
      ? feLabel('noProblems')
      : problems.length === 1
        ? feLabel('problemCountOne')
        : feLabel('problemCount', { count: problems.length });

  const problemList = (
    <ul className="ok-fe-problems__list">
      {errors > 0 && editable ? (
        <li className="ok-fe-inspector__note">{feLabel('saveBlocked')}</li>
      ) : null}
      {problems.map((problem, index) => (
        <li key={`${problem.code}-${problem.node_id ?? problem.edge_id ?? ''}-${index}`}>
          <button
            type="button"
            className="ok-fe-problems__item"
            data-severity={problem.severity}
            onClick={() => goTo(problem)}
          >
            <Icon name={problem.severity === 'error' ? 'x-circle' : 'alert'} size={14} />
            <span className="ok-visually-hidden">
              {feLabel(problem.severity === 'error' ? 'severity_error' : 'severity_warning')}:{' '}
            </span>
            <strong>
              {problem.node_id === undefined ? feLabel('flowProblem') : titleOf(problem.node_id)}
            </strong>
            <span>{problemText(problem, fieldTitle(problem))}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  const palette = (
    <FlowPalette
      nodeTypes={addable}
      onAdd={(type) => {
        canvas.current?.add(type);
        setSheet(null);
      }}
      {...(layout === 'phone'
        ? {}
        : {
            onDrag: (type, client) => canvas.current?.dragOver(type, client),
            onDrop: (type, client) => void canvas.current?.drop(type, client),
          })}
    />
  );
  // A request and code need more room than a few fields.
  const roomy =
    selection.nodes.length === 1 &&
    ['http', 'code'].includes(spec.nodes.find((node) => node.id === selection.nodes[0])?.type ?? '');
  const inspector = (
    <FlowInspector
      triggers={triggers}
      predicates={predicates}
      tests={tests}
      spec={spec}
      nodeTypes={nodeTypes}
      selection={selection}
      problems={problems}
      readOnly={!editable}
      stepStates={stepStates}
      onChange={editable ? change : undefined}
      onSelect={setSelection}
      onDelete={onDelete}
      onDuplicate={onDuplicate}
    />
  );

  return (
    <div
      ref={root}
      className={cx('ok-fe', maximised && 'ok-fe--max', className)}
      data-layout={layout}
      data-mode={mode}
      style={
        (height === undefined || maximised ? undefined : { height }) as CSSProperties | undefined
      }
      role="group"
      aria-label={feLabel('editor')}
      onKeyDown={onKeyDown}
    >
      <div className="ok-fe-bar" role="toolbar" aria-label={feLabel('toolbar')}>
        {editable && layout !== 'phone' ? (
          <ToolButton
            glyph="panel"
            label={feLabel('togglePalette')}
            pressed={showPalette}
            onClick={() => setShowPalette((was) => !was)}
          />
        ) : null}
        {editable && layout === 'phone' ? (
          <Button size="sm" variant="primary" icon="plus" onClick={() => setSheet('palette')}>
            {feLabel('add')}
          </Button>
        ) : null}
        {editable ? (
          <span className="ok-fe-bar__group">
            <ToolButton
              glyph="undo"
              label={feLabel('undo')}
              disabled={history.current.value.past.length === 0}
              onClick={() => step('undo')}
            />
            <ToolButton
              glyph="redo"
              label={feLabel('redo')}
              disabled={history.current.value.future.length === 0}
              onClick={() => step('redo')}
            />
            <ToolButton
              glyph="arrange"
              label={feLabel('autoLayout')}
              onClick={() => canvas.current?.autoLayout()}
            />
          </span>
        ) : (
          <Badge tone="outline">{mode === 'run' ? feLabel('runView') : feLabel('readOnly')}</Badge>
        )}
        <span className="ok-fe-bar__group">
          <ToolButton
            glyph={<Icon name="search" size={16} />}
            label={feLabel('findNode')}
            onClick={() => canvas.current?.find()}
          />
          {editable ? (
            <ToolButton
              glyph="area"
              label={feLabel('selectArea')}
              pressed={selectArea}
              onClick={() => setSelectArea((was) => !was)}
            />
          ) : null}
        </span>
        <span className="ok-fe-bar__group">
          <ToolButton
            glyph={<Icon name="minus" size={16} />}
            label={feLabel('zoomOut')}
            onClick={() => canvas.current?.zoomBy(1 / 1.2)}
          />
          {layout === 'phone' ? null : (
            <ToolButton
              glyph={<span className="ok-fe-tool__text">1:1</span>}
              label={feLabel('zoomReset')}
              onClick={() => canvas.current?.zoomTo(1)}
            />
          )}
          <ToolButton
            glyph={<Icon name="plus" size={16} />}
            label={feLabel('zoomIn')}
            onClick={() => canvas.current?.zoomBy(1.2)}
          />
          <ToolButton glyph="fit" label={feLabel('fit')} onClick={() => canvas.current?.fit()} />
          <ToolButton
            glyph={maximised ? 'shrink' : 'expand'}
            label={feLabel(maximised ? 'exitFullscreen' : 'fullscreen')}
            pressed={maximised}
            onClick={() => setMaximised((was) => !was)}
          />
        </span>
        <span className="ok-fe-bar__space" />
        <button
          type="button"
          className="ok-fe-count"
          data-severity={errors > 0 ? 'error' : problems.length > 0 ? 'warning' : 'none'}
          aria-expanded={layout === 'phone' ? sheet === 'problems' : showProblems}
          aria-label={countText}
          onClick={() =>
            layout === 'phone' ? setSheet('problems') : setShowProblems((was) => !was)
          }
        >
          <Icon name={problems.length === 0 ? 'check-circle' : 'alert'} size={14} />
          <span>{layout === 'phone' ? problems.length : countText}</span>
        </button>
        {actions === undefined ? null : <span className="ok-fe-bar__actions">{actions}</span>}
      </div>
      <div className="ok-fe__body">
        {editable && showPalette && layout !== 'phone' ? (
          <aside className="ok-fe__palette" aria-label={feLabel('palette')}>
            {palette}
          </aside>
        ) : null}
        <div className="ok-fe__stage">
          <div className="ok-fe__surface" onPointerDownCapture={() => setHeld(true)}>
            <FlowCanvas
              ref={canvas}
              spec={spec}
              nodeTypes={nodeTypes}
              onChange={editable ? change : undefined}
              readOnly={!editable}
              selection={selection}
              onSelectionChange={setSelection}
              problems={mode === 'run' ? undefined : problems}
              stepStates={stepStates}
              summarize={summarize}
              onOpenNode={openNode}
              onOpenEdge={openEdge}
              selectArea={selectArea}
              minimap={layout !== 'phone'}
            />
          </div>
          {showProblems && layout !== 'phone' ? (
            <section className="ok-fe-problems" aria-label={feLabel('problems')}>
              <header>
                <h3 className="ok-fe-group">{feLabel('problems')}</h3>
                <IconButton
                  size="sm"
                  icon="close"
                  label={label('close')}
                  onClick={() => setShowProblems(false)}
                />
              </header>
              {problems.length === 0 ? (
                <p className="ok-fe-inspector__note">{feLabel('noProblems')}</p>
              ) : (
                problemList
              )}
            </section>
          ) : null}
          {layout === 'phone' && something ? (
            <div className="ok-fe-selbar">
              <span>
                {selection.edge !== null
                  ? feLabel('connection')
                  : selection.nodes.length > 1
                    ? feLabel('nodesSelected', { count: selection.nodes.length })
                    : titleOf(selection.nodes[0] ?? '')}
              </span>
              <Button size="sm" icon="settings" onClick={() => setSheet('inspector')}>
                {feLabel('details')}
              </Button>
              {editable && selection.nodes.length > 0 ? (
                <>
                  <IconButton
                    icon="copy"
                    label={feLabel('copy')}
                    onClick={() => {
                      canvas.current?.copy(selection.nodes);
                      setCopied(true);
                    }}
                  />
                  {copied ? (
                    <IconButton
                      icon="file"
                      label={feLabel('paste')}
                      onClick={() => canvas.current?.paste()}
                    />
                  ) : null}
                </>
              ) : null}
              {editable && selection.nodes.length > 0 ? (
                <IconButton
                  icon="trash"
                  label={feLabel('delete')}
                  onClick={() => onDelete(selection.nodes)}
                />
              ) : null}
              <IconButton
                icon="close"
                label={feLabel('cancelConnect')}
                onClick={() => setSelection(NOTHING_SELECTED)}
              />
            </div>
          ) : null}
        </div>
        {inspectorOpen ? (
          <aside
            className="ok-fe__inspector"
            data-roomy={roomy || undefined}
            aria-label={feLabel('details')}
          >
            <IconButton
              className="ok-fe__inspector-close"
              size="sm"
              icon="close"
              label={label('close')}
              onClick={() => setSelection(NOTHING_SELECTED)}
            />
            {inspector}
          </aside>
        ) : null}
      </div>
      {layout === 'phone' ? (
        <>
          <Drawer
            open={sheet === 'palette'}
            onClose={() => setSheet(null)}
            title={feLabel('addNode')}
          >
            {palette}
          </Drawer>
          <Drawer
            open={sheet === 'inspector'}
            onClose={() => setSheet(null)}
            title={feLabel('details')}
          >
            {inspector}
          </Drawer>
          <Drawer
            open={sheet === 'problems'}
            onClose={() => setSheet(null)}
            title={feLabel('problems')}
          >
            {problems.length === 0 ? (
              <p className="ok-fe-inspector__note">{feLabel('noProblems')}</p>
            ) : (
              problemList
            )}
          </Drawer>
        </>
      ) : null}
      {editable ? null : (
        <span className="ok-visually-hidden">
          {feLabel(mode === 'run' ? 'runView' : 'readOnly')}
        </span>
      )}
    </div>
  );
}
