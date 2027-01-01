// The Ottili kit — page templates. The screens every product has, complete with their loading,
// empty, error and no-result states, so a product writes what is its own: the data, the columns,
// the words.
import { useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';

import {
  Button,
  Card,
  DataTable,
  Empty,
  ErrorState,
  Icon,
  Kpi,
  PageHeader,
  Pagination,
  SearchInput,
  Tabs,
  tabId,
  cx,
  type Column,
  type TabSpec,
  type TableSort,
} from './components.js';
import { label, type ApiError } from './core.js';
import { Grid, RecordLayout, SplitView, Toolbar } from './layout.js';
import { Stagger } from './motion.js';
import { Breadcrumbs, BulkBar, type Crumb } from './patterns.js';

// ------------------------------------------------------------------ a list

export interface ListPageProps<Row> {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  /** The page's main action ("New invoice"). */
  readonly actions?: ReactNode;
  readonly search?:
    | {
        readonly value: string;
        readonly onChange: (value: string) => void;
        readonly placeholder?: string | undefined;
      }
    | undefined;
  /** Chips or selects beside the search. */
  readonly filters?: ReactNode;
  /** At the end of the toolbar (export, view). */
  readonly tools?: ReactNode;
  readonly columns: readonly Column<Row>[];
  /** Null while nothing has arrived yet. */
  readonly rows: readonly Row[] | null;
  readonly rowKey: (row: Row) => string;
  readonly loading?: boolean | undefined;
  readonly error?: ApiError | Error | null | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onRowClick?: ((row: Row) => void) | undefined;
  /** What the screen says before there is anything, and how to make the first one. */
  readonly empty: {
    readonly title: ReactNode;
    readonly body?: ReactNode;
    readonly actions?: ReactNode;
    readonly icon?: string | undefined;
  };
  /** Given when a search or filter narrows the list: "nothing matches" instead of "nothing yet". */
  readonly filtered?: { readonly active: boolean; readonly onReset: () => void } | undefined;
  readonly sort?: TableSort | null | undefined;
  readonly onSort?: ((next: TableSort) => void) | undefined;
  readonly selected?: ReadonlySet<string> | undefined;
  readonly onSelectionChange?: ((next: ReadonlySet<string>) => void) | undefined;
  /** The actions for the selected rows. */
  readonly bulkActions?: ReactNode;
  readonly page?:
    | {
        readonly offset: number;
        readonly limit: number;
        readonly total: number;
        readonly onChange: (offset: number) => void;
      }
    | undefined;
}

/** Title, search and filters, the table, its pages. On a phone the rows become cards. */
export function ListPage<Row>(props: ListPageProps<Row>): ReactElement {
  const { rows, filtered, search, selected, onSelectionChange } = props;
  const narrowed = filtered?.active === true;
  const failed = props.error !== null && props.error !== undefined && rows === null;
  const nothing = rows !== null && rows.length === 0 && props.loading !== true;
  const title = typeof props.title === 'string' ? props.title : label('table');
  return (
    <>
      <PageHeader title={props.title} subtitle={props.subtitle} actions={props.actions} />
      {failed ? (
        <ErrorState
          error={props.error}
          onRetry={props.onRetry}
          message={props.error?.message ?? ''}
        />
      ) : nothing && !narrowed ? (
        <Card>
          <Empty
            icon={props.empty.icon ?? 'inbox'}
            title={props.empty.title}
            body={props.empty.body}
            actions={props.empty.actions}
          />
        </Card>
      ) : (
        <Card flush>
          {search !== undefined || props.filters !== undefined || props.tools !== undefined ? (
            <div className="ok-listpage__bar">
              <Toolbar label={label('filters')} end={props.tools}>
                {search !== undefined ? (
                  <SearchInput
                    value={search.value}
                    onChange={search.onChange}
                    placeholder={search.placeholder}
                    label={search.placeholder ?? label('search')}
                  />
                ) : null}
                {props.filters}
              </Toolbar>
            </div>
          ) : null}
          {selected !== undefined && onSelectionChange !== undefined ? (
            <BulkBar count={selected.size} onClear={() => onSelectionChange(new Set())}>
              {props.bulkActions}
            </BulkBar>
          ) : null}
          <DataTable
            label={title}
            stack
            columns={props.columns}
            rows={rows}
            rowKey={props.rowKey}
            loading={props.loading ?? rows === null}
            busy={props.loading === true && rows !== null}
            onRowClick={props.onRowClick}
            sort={props.sort}
            onSort={props.onSort}
            selected={selected}
            onSelectionChange={onSelectionChange}
            empty={
              <Empty
                compact
                icon="search"
                title={label('noResults')}
                actions={
                  filtered !== undefined ? (
                    <Button size="sm" onClick={filtered.onReset}>
                      {label('resetFilters')}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {props.page !== undefined ? <Pagination {...props.page} /> : null}
        </Card>
      )}
    </>
  );
}

// ------------------------------------------------------------------ one record

/** Way back, name and status, actions, the key facts, the body and the side column. */
export function DetailPage({
  breadcrumbs,
  title,
  status,
  subtitle,
  actions,
  tabs,
  facts,
  wide,
  children,
  side,
}: {
  readonly breadcrumbs?: readonly Crumb[] | undefined;
  readonly title: ReactNode;
  readonly status?: ReactNode;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly tabs?:
    | {
        readonly value: string;
        readonly onChange: (value: string) => void;
        readonly items: readonly TabSpec[];
      }
    | undefined;
  readonly facts?: ReactNode;
  /** What needs the whole width, above the body and the side: the lines of a document. */
  readonly wide?: ReactNode;
  readonly children: ReactNode;
  readonly side?: ReactNode;
}): ReactElement {
  const panel = useId();
  return (
    <RecordLayout
      panel={tabs === undefined ? undefined : { id: panel, labelledBy: tabId(panel, tabs.value) }}
      facts={facts}
      wide={wide}
      side={side}
      header={
        <div>
          {breadcrumbs !== undefined ? <Breadcrumbs items={breadcrumbs} /> : null}
          <PageHeader
            title={
              status === undefined ? (
                title
              ) : (
                <span className="ok-inline-title">
                  {title} {status}
                </span>
              )
            }
            subtitle={subtitle}
            actions={actions}
          />
          {tabs !== undefined ? (
            <Tabs
              label={typeof title === 'string' ? title : label('table')}
              value={tabs.value}
              onChange={tabs.onChange}
              tabs={tabs.items}
              panel={panel}
            />
          ) : null}
        </div>
      }
    >
      {children}
    </RecordLayout>
  );
}

// ------------------------------------------------------------------ the start page

/** Numbers first, then what needs doing: `main` beside `side`, arriving one after another. */
export function DashboardPage({
  title,
  subtitle,
  actions,
  stats,
  setup,
  main,
  side,
}: {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly stats?: readonly (ComponentProps<typeof Kpi> & { readonly id: string })[] | undefined;
  /** A `Checklist` while the product is still being set up. */
  readonly setup?: ReactNode;
  readonly main: ReactNode;
  readonly side?: ReactNode;
}): ReactElement {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} actions={actions} />
      <Stagger className="ok-dashboard">
        {stats !== undefined ? (
          <Grid min={200}>
            {stats.map(({ id, ...stat }) => (
              <Kpi key={id} {...stat} />
            ))}
          </Grid>
        ) : null}
        {setup}
        {side === undefined ? (
          <div className="ok-stack">{main}</div>
        ) : (
          <SplitView
            main={<div className="ok-stack">{main}</div>}
            side={<div className="ok-stack">{side}</div>}
          />
        )}
      </Stagger>
    </>
  );
}

// ------------------------------------------------------------------ reports

/**
 * Several reports under one roof: each its own tab (and its own address), one row of filters that
 * holds for everything below it. While new figures are on their way (`busy`) the old ones stay
 * readable instead of making room for placeholders.
 */
export function ReportPage({
  title,
  actions,
  tabs,
  filters,
  filtersLabel,
  busy,
  children,
}: {
  readonly title: string;
  readonly actions?: ReactNode;
  readonly tabs: { readonly value: string; readonly onChange: (value: string) => void; readonly items: readonly TabSpec[] };
  readonly filters?: ReactNode;
  readonly filtersLabel: string;
  readonly busy?: boolean | undefined;
  readonly children: ReactNode;
}): ReactElement {
  const panel = useId();
  return (
    <>
      <PageHeader title={title} actions={actions} />
      <Tabs label={title} value={tabs.value} onChange={tabs.onChange} tabs={tabs.items} panel={panel} />
      <div className="ok-report" role="tabpanel" id={panel} aria-labelledby={tabId(panel, tabs.value)} tabIndex={-1}>
        {filters === undefined || filters === null ? null : <Toolbar label={filtersLabel}>{filters}</Toolbar>}
        <div className="ok-report__body" aria-busy={busy === true ? true : undefined}>
          {children}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ outside the app frame

/**
 * A screen of its own, in the middle: signing in, accepting an invitation, setting something up.
 */
export function FocusScreen({
  mark,
  product,
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  /** The URL of the product's mark. */
  readonly mark?: string | undefined;
  readonly product: string;
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  /** For a wizard. */
  readonly wide?: boolean | undefined;
}): ReactElement {
  return (
    <main className="ok-login">
      <div className={cx('ok-login__card', wide === true && 'ok-login__card--wide')}>
        <div className="ok-login__brand">
          {mark !== undefined ? (
            <img className="ok-login__mark" src={mark} alt="" width="44" height="44" />
          ) : null}
          <span className="ok-login__product">{product}</span>
        </div>
        <div>
          <h1 className="ok-login__title">{title}</h1>
          {subtitle !== undefined ? <p className="ok-muted">{subtitle}</p> : null}
        </div>
        {children}
        {footer !== undefined ? <div className="ok-login__foot">{footer}</div> : null}
      </div>
    </main>
  );
}

export type StatusKind = 'notFound' | 'forbidden' | 'failed' | 'offline' | 'maintenance';

const STATUS: Readonly<
  Record<
    StatusKind,
    {
      readonly icon: string;
      readonly title:
        | 'notFoundTitle'
        | 'forbiddenTitle'
        | 'failedTitle'
        | 'offlineTitle'
        | 'maintenanceTitle';
      readonly body:
        | 'notFoundBody'
        | 'forbiddenBody'
        | 'failedBody'
        | 'offlineBody'
        | 'maintenanceBody';
    }
  >
> = {
  notFound: { icon: 'search', title: 'notFoundTitle', body: 'notFoundBody' },
  forbidden: { icon: 'lock', title: 'forbiddenTitle', body: 'forbiddenBody' },
  failed: { icon: 'alert', title: 'failedTitle', body: 'failedBody' },
  offline: { icon: 'wifi-off', title: 'offlineTitle', body: 'offlineBody' },
  maintenance: { icon: 'maintenance', title: 'maintenanceTitle', body: 'maintenanceBody' },
};

/** Why a page is not there, in words, with the way on. */
export function StatusScreen({
  kind,
  title,
  body,
  actions,
  children,
}: {
  readonly kind: StatusKind;
  readonly title?: ReactNode;
  readonly body?: ReactNode;
  readonly actions?: ReactNode;
  /** A support reference. */
  readonly children?: ReactNode;
}): ReactElement {
  const known = STATUS[kind];
  return (
    <div className="ok-status-screen">
      <span className="ok-status-screen__icon" aria-hidden="true">
        <Icon name={known.icon} size={26} />
      </span>
      <h1 className="ok-status-screen__title">{title ?? label(known.title)}</h1>
      <p className="ok-status-screen__body">{body ?? label(known.body)}</p>
      {actions !== undefined ? (
        <div className="ok-row ok-status-screen__actions">{actions}</div>
      ) : null}
      {children}
    </div>
  );
}
