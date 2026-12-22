import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n, formatField, formatValue, runSteps, type FormatLabels, type FormattedValue, type ScreenRuntime, type Scope } from 'core';
import { BusyComponent } from './busy.component';
import { TableFooterComponent } from './table-footer.component';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { ActionDefinition, ColumnDefinition, DataColumnDefinition, ServerDataTableNode, SortSpec } from 'schema';
import { IconComponent } from './icon.component';
import { FormattedValueComponent } from './formatted-value.component';
import { RowActionsComponent } from './row-actions.component';
import { rowHighlight, type ResolvedHighlight } from './row-highlight';
import { TONE_COLORS, focusInside, nextId, parseIsoDate, toIsoDate, rowLink, type RowLink } from './shared';
import { firstRowsByValue, isActiveFilter, type ColumnFilter, type Row } from './table-data';

const DEFAULT_PAGE_SIZE = 20;
const TEXT_FILTER_DELAY_MS = 300;
type NzSortOrder = 'ascend' | 'descend' | null;

/** An active filter as the service receives it. */
export type ServerFilter = { field: string } & ColumnFilter;

/** Request the table passes to the data source in the `request` variable. */
export interface ServerTableRequest {
  /** Page (from 0) of the requested level: the rows, or the groups of the first level. */
  page: number;
  size: number;
  sort: SortSpec | null;
  filters: ServerFilter[];
  /** Chosen grouping columns, in order. */
  groupBy: string[];
  /** Group whose content is requested (empty = first level): with fewer values than groupBy subgroups are requested, otherwise rows. */
  groupPath: { field: string; value: unknown }[];
  /** If present only the distinct values of this column are requested (for the choice filter), with the other filters applied. */
  distinct?: string;
}

export interface ServerGroup {
  value: unknown;
  count: number;
  aggregates?: Record<string, number | null>;
}

/** A loaded level: the first one (empty key) or the content of an open group. */
interface Level {
  status: 'loading' | 'ready' | 'error';
  rows: Row[];
  groups: ServerGroup[];
  total: number;
  /** Last loaded page (inside a group pages are appended with «show more»). */
  page: number;
  totals?: Record<string, number | null>;
}

type Item =
  | { kind: 'group'; key: string; group: ServerGroup; field: string; level: number; path: { field: string; value: unknown }[] }
  | { kind: 'row'; row: Row; level: number }
  | { kind: 'more'; key: string; level: number; remaining: number; loading: boolean }
  | { kind: 'loading'; level: number }
  | { kind: 'error'; level: number };

function asLevel(data: unknown, page: number, previous?: Level): Level {
  const d = (data ?? {}) as { items?: unknown; groups?: unknown; total?: unknown; totals?: unknown };
  const rows = Array.isArray(d.items) ? (d.items as Row[]) : [];
  const groups = Array.isArray(d.groups) ? (d.groups as ServerGroup[]) : [];
  const total = typeof d.total === 'number' ? d.total : rows.length + groups.length;
  const totals = d.totals && typeof d.totals === 'object' ? (d.totals as Record<string, number | null>) : undefined;
  return previous ? { ...previous, status: 'ready', rows: [...previous.rows, ...rows], total, page } : { status: 'ready', rows, groups, total, page, totals };
}

/**
 * Datatable driven by the service, for very large tables: filters, sorting, grouping, totals and paging are
 * computed by the data source, and only what is visible stays in the browser. The component runs the data source with the
 * `request` variable (see `ServerTableRequest`) for the first level, for the content of every group the user
 * opens (rows in pages, with «show more») and for the values of the choice filters. Responses arriving out of order are
 * discarded; the `refresh` step on the data source repeats the requests.
 * With `selection` the keys of the chosen rows go to the state, and the rows themselves are remembered, so that the
 * selection stays across pages and groups (the bulk actions see them in `selection`); a change of the filters empties it.
 */
@Component({
  selector: 'lc-server-data-table',
  imports: [
    FormattedValueComponent, BusyComponent, TableFooterComponent, FormsModule, IconComponent, RowActionsComponent, NzAlertModule, NzButtonModule, NzCheckboxModule, NzDatePickerModule, NzDropdownModule, NzInputModule,
    NzSelectModule, NzTableModule, NzTagModule, NzTooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .cell-link { padding: 0; border: 0; background: none; font: inherit; color: var(--ant-primary-color, var(--lc-color-primary, #1f5fbf)); cursor: pointer; text-align: inherit; }
    .cell-link:hover, .cell-link:focus-visible { text-decoration: underline; }
    .cell-link:disabled { cursor: not-allowed; opacity: 0.6; }
    .cell-link lc-icon.external { margin-inline-start: 4px; }
    /* The title of a sortable column is a button: sorting works from the keyboard too (Enter, Space). */
    .lc-sort { padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: inherit; cursor: pointer; }
    /* The filter of a column is a button with a name; NG-ZORRO's own is a span that cannot take the focus. */
    .lc-filter-trigger { border: 0; background: transparent; font: inherit; }
    .lc-filter-trigger:hover { background: color-mix(in srgb, var(--lc-color-on-surface, #000) 6%, transparent); }
    .toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; padding-bottom: var(--lc-gap, 12px); }
    .toolbar label { color: var(--lc-color-muted, #5d6b7a); }
    .toolbar nz-select { min-width: 260px; }
    .count { color: var(--lc-color-muted, #5d6b7a); margin-left: auto; }
    .wrap { overflow-x: auto; overflow-y: hidden; }
    /* Selected rows: colours of the theme, readable also on hover (the default of the table may be dark). */
    tr.ant-table-row-selected > td { background: var(--lc-selected-row-bg, rgba(127, 127, 127, 0.12)); }
    tr.ant-table-row-selected:hover > td { background: var(--lc-selected-row-hover-bg, rgba(127, 127, 127, 0.18)); }
    .group-row > td { background: var(--lc-group-row-bg, rgba(127, 127, 127, 0.06)); font-weight: 500; }
    .group-label { display: inline-flex; align-items: center; gap: 6px; }
    .toggle { padding: 0 4px; }
    .group-count { color: var(--lc-color-muted, #5d6b7a); font-weight: 400; }
    .note-row > td { color: var(--lc-color-muted, #5d6b7a); }
    .totals td { font-weight: 600; }
    .kind { font-weight: 400; color: var(--lc-color-muted, #5d6b7a); margin-right: 4px; }
    .filter-panel { padding: 12px; background: var(--lc-color-surface, #fff); border-radius: var(--lc-radius, 6px); min-width: 220px; display: flex; flex-direction: column; gap: 8px; }
    .filter-panel .options { display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow-y: auto; }
    .filter-panel .range { display: flex; gap: 8px; }
    .filter-panel .range input { width: 110px; }
    .filter-panel .footer { display: flex; justify-content: flex-end; }
    .bulk { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding-bottom: var(--lc-gap, 12px); }
    .bulk .selected { color: var(--lc-color-muted, #5d6b7a); margin-right: 4px; }
    lc-icon.lead { margin-inline-end: 8px; }
    /* The selection checkboxes carry their name as hidden text: no space for it. */
    .select-box .ant-checkbox + span { padding: 0; }
    tr.lc-highlighted > td, tr.lc-highlighted:hover > td { background: var(--lc-highlight-bg); }
    tr.lc-highlighted > td:first-child { box-shadow: inset 4px 0 0 var(--lc-highlight-edge); }
    .mark { display: inline-flex; margin-inline-end: 6px; vertical-align: -0.125em; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
  template: `
    <div>
      @if (top()?.status === 'error') {
        <div role="alert"><nz-alert nzType="error" [nzMessage]="i18n.t('lc.loadFailed')" nzShowIcon /></div>
      } @else {
        @if (node().selection && node().bulkActions?.length) {
          <div class="bulk" role="toolbar" [attr.aria-label]="i18n.t('lc.actions')">
            <span class="selected" aria-live="polite">{{ i18n.t('lc.selectedRows', { n: selectedRows().length }) }}</span>
            @for (action of node().bulkActions; track $index) {
              @if (runtime().isVisible(action, bulkScope())) {
                <span nz-tooltip [nzTooltipTitle]="action.tooltip ? runtime().text(action.tooltip, bulkScope()) : null">
                  <button nz-button type="button" [nzLoading]="busy()" [disabled]="busy() || !runtime().isEnabled(action, bulkScope())" (click)="runBulk(action)">
                    @if (action.icon && !busy()) {
                      <lc-icon class="lead" [name]="action.icon" />
                    }
                    {{ runtime().text(action.label, bulkScope()) }}
                  </button>
                </span>
              }
            }
            @if (selectedKeys().length) {
              <button nz-button nzType="link" type="button" [disabled]="busy()" (click)="clearSelection()">{{ i18n.t('lc.clearSelection') }}</button>
            }
          </div>
        }
        <div class="toolbar">
          @if (groupable().length) {
            <label [for]="groupId">{{ i18n.t('lc.groupBy') }}</label>
            <nz-select [nzId]="groupId" nzMode="multiple" [nzMaxMultipleCount]="3" nzAllowClear [nzPlaceHolder]="i18n.t('lc.noGrouping')" [ngModel]="groupBy()" (ngModelChange)="setGroupBy($event)">
              @for (column of groupable(); track column.field) {
                <nz-option [nzValue]="column.field" [nzLabel]="label(column)" />
              }
            </nz-select>
          }
          @if (anyFilter()) {
            <button nz-button type="button" (click)="clearFilters()"><lc-icon name="close" />&nbsp;{{ i18n.t('lc.clearFilters') }}</button>
          }
          <span class="count" aria-live="polite">{{ countText() }}</span>
        </div>
        <lc-busy [busy]="top()?.status === 'loading' || refreshing()" [immediate]="refreshing()" [empty]="!items().length">
        <div class="wrap">
          <nz-table nzSize="middle" [nzData]="items()" [nzFrontPagination]="false" [nzShowPagination]="false" [nzNoResult]="empty">
            <thead>
              <tr>
                @if (node().selection) {
                  <th nzWidth="48px" class="ant-table-selection-column">
                    <label nz-checkbox class="select-box" [nzChecked]="allVisibleSelected()" [nzIndeterminate]="someVisibleSelected()" [nzDisabled]="!visibleRows().length" (nzCheckedChange)="selectVisible($event)"><span class="visually-hidden">{{ i18n.t('lc.selectVisible') }}</span></label>
                  </th>
                }
                @for (column of columns(); track column.field) {
                  <th
                    scope="col"
                    [nzAlign]="numeric(column) ? 'right' : 'left'"
                    [nzShowSort]="!!column.sortable"
                    [nzSortFn]="!!column.sortable"
                    [nzSortOrder]="order(column)"
                    (nzSortOrderChange)="setSort(column, $event)"
                    [attr.aria-sort]="ariaSort(column)"
                    [nzCustomFilter]="!!column.filter"
                  >
                    @if (column.sortable) {
                      <button type="button" class="lc-sort">{{ label(column) }}</button>
                    } @else {
                      {{ label(column) }}
                    }
                    @if (column.filter) {
                      <button
                        #trigger
                        type="button"
                        nz-th-extra
                        class="ant-table-filter-trigger lc-filter-trigger"
                        nz-dropdown
                        nzTrigger="click"
                        nzPlacement="bottomRight"
                        [nzClickHide]="false"
                        [nzDropdownMenu]="menu"
                        [nzVisible]="openFilter() === column.field"
                        (nzVisibleChange)="showFilter(column, $event, trigger)"
                        (click)="$event.stopPropagation()"
                        [class.active]="isFiltered(column)"
                        [class.ant-table-filter-open]="openFilter() === column.field"
                        aria-haspopup="dialog"
                        [attr.aria-expanded]="openFilter() === column.field"
                        [attr.aria-controls]="openFilter() === column.field ? filterPanelId(column) : null"
                        [attr.aria-label]="i18n.t('lc.filterColumn', { label: label(column) })"
                      >
                        <lc-icon name="filter" />
                        <!-- The menu is inside the button: a single node in the @if, so the button goes in the right place of the header (nz-th-extra). -->
                        <nz-dropdown-menu #menu="nzDropdownMenu">
                          <div class="filter-panel" role="group" [id]="filterPanelId(column)" [attr.aria-label]="i18n.t('lc.filterColumn', { label: label(column) })">
                            @switch (column.filter) {
                              @case ('text') {
                                <input nz-input type="search" [placeholder]="i18n.t('lc.filterContains')" [attr.aria-label]="i18n.t('lc.filterContains')" [ngModel]="textFilter(column)" (ngModelChange)="setTextFilter(column, $event)" />
                              }
                              @case ('select') {
                                <div class="options">
                                  @for (option of options()[column.field] ?? []; track $index) {
                                    <label nz-checkbox [ngModel]="isChosen(column, option)" (ngModelChange)="choose(column, option, $event)">{{ shownValue(column, option).text || '—' }}</label>
                                  } @empty {
                                    <span role="status">{{ i18n.t('lc.loading') }}</span>
                                  }
                                </div>
                              }
                              @case ('number') {
                                <div class="range">
                                  <input nz-input type="number" [placeholder]="i18n.t('lc.from')" [attr.aria-label]="i18n.t('lc.from')" [ngModel]="bound(column, 'from')" (ngModelChange)="setBound(column, 'from', $event)" />
                                  <input nz-input type="number" [placeholder]="i18n.t('lc.to')" [attr.aria-label]="i18n.t('lc.to')" [ngModel]="bound(column, 'to')" (ngModelChange)="setBound(column, 'to', $event)" />
                                </div>
                              }
                              @case ('date') {
                                <nz-range-picker [ngModel]="ranges()[column.field]" (ngModelChange)="setDates(column, $event)" />
                              }
                            }
                            <div class="footer">
                              <button nz-button nzSize="small" type="button" [disabled]="!isFiltered(column)" (click)="clearFilter(column)">{{ i18n.t('lc.reset') }}</button>
                            </div>
                          </div>
                        </nz-dropdown-menu>
                      </button>
                    }
                  </th>
                }
                @if (node().rowActions?.length) {
                  <th scope="col"><span class="visually-hidden">{{ i18n.t('lc.actions') }}</span></th>
                }
              </tr>
            </thead>
            <tbody>
              @for (item of items(); track $index) {
                @switch (item.kind) {
                  @case ('group') {
                    <tr class="group-row">
                      @if (node().selection) {
                        <td></td>
                      }
                      @for (column of columns(); track column.field; let first = $first) {
                        <td [nzAlign]="numeric(column) ? 'right' : 'left'">
                          @if (first) {
                            <span class="group-label" [style.padding-left.px]="item.level * 24">
                              <button nz-button nzType="text" nzSize="small" class="toggle" type="button" [attr.aria-expanded]="expanded().has(item.key)"
                                [attr.aria-label]="i18n.t('lc.toggleGroup', { label: groupLabel(item.field, item.group.value) })" (click)="toggleGroup(item.key, item.path)">
                                <lc-icon [name]="expanded().has(item.key) ? 'down' : 'right'" />
                              </button>
                              {{ groupLabel(item.field, item.group.value) }}
                              <span class="group-count">({{ countFormat(item.group.count) }})</span>
                            </span>
                          } @else if (column.aggregate) {
                            @if (column.aggregate !== 'sum') {
                              <span class="kind">{{ i18n.t('lc.aggregate.' + column.aggregate) }}</span>
                            }
                            {{ aggregateText(column, item.group.aggregates?.[column.field]) }}
                          }
                        </td>
                      }
                      @if (node().rowActions?.length) {
                        <td></td>
                      }
                    </tr>
                  }
                  @case ('row') {
                    @let mark = highlight(item.row);
                    <tr
                      [class.ant-table-row-selected]="isSelected(item.row)"
                      [class.lc-highlighted]="mark !== null"
                      [style.--lc-highlight-bg]="mark?.background"
                      [style.--lc-highlight-edge]="mark?.edge"
                    >
                      @if (node().selection) {
                        <td class="ant-table-selection-column">
                          <label nz-checkbox class="select-box" [nzChecked]="isSelected(item.row)" (nzCheckedChange)="toggleRow(item.row, $event)"><span class="visually-hidden">{{ rowName(item.row) }}</span></label>
                        </td>
                      }
                      @for (column of columns(); track column.field; let first = $first) {
                        <td [nzAlign]="numeric(column) ? 'right' : 'left'" [style.padding-left.px]="first && item.level ? 16 + item.level * 24 : null">
                          @if (first && mark) {
                            <span class="mark" role="img" [attr.aria-label]="mark.label" [attr.title]="mark.label" [style.color]="mark.mark"><lc-icon [name]="mark.icon" [filled]="true" /></span>
                          }
                          @if (cell(item.row, column); as view) {
                            @if (column.onClick) {
                              <button type="button" class="cell-link" [disabled]="busy()" (click)="run({ onClick: column.onClick }, item.row)">
                                @if (view.tone) {
                                  <nz-tag [nzColor]="color(view.tone)">{{ view.text }}</nz-tag>
                                } @else {
                                  <lc-formatted-value [value]="view" />
                                }
                              </button>
                            } @else if (link(column, item.row); as to) {
                              <a class="cell-link" [href]="to.url" [attr.target]="to.external ? '_blank' : null" [attr.rel]="to.external ? 'noopener noreferrer' : null">
                                @if (view.tone) {
                                  <nz-tag [nzColor]="color(view.tone)">{{ view.text }}</nz-tag>
                                } @else {
                                  <lc-formatted-value [value]="view" />
                                }
                              @if (to.external) {<lc-icon class="external" name="external" />}</a>
                            } @else if (view.tone) {
                              <nz-tag [nzColor]="color(view.tone)">{{ view.text }}</nz-tag>
                            } @else {
                              <lc-formatted-value [value]="view" />
                            }
                          }
                        </td>
                      }
                      @if (node().rowActions?.length) {
                        <td>
                          <lc-row-actions [actions]="node().rowActions!" [inline]="node().rowActionsInline" [row]="item.row" [runtime]="runtime()" [scope]="scope()" [busy]="busy()" (run)="run($event, item.row)" />
                        </td>
                      }
                    </tr>
                  }
                  @case ('more') {
                    <tr class="note-row">
                      <td [attr.colspan]="colspan()" [style.padding-left.px]="16 + item.level * 24">
                        <button nz-button nzSize="small" type="button" [nzLoading]="item.loading" (click)="loadMore(item.key)">{{ i18n.t('lc.showMore', { n: item.remaining }) }}</button>
                      </td>
                    </tr>
                  }
                  @case ('loading') {
                    <tr class="note-row"><td [attr.colspan]="colspan()" [style.padding-left.px]="16 + item.level * 24" role="status">{{ i18n.t('lc.loading') }}</td></tr>
                  }
                  @case ('error') {
                    <tr class="note-row"><td [attr.colspan]="colspan()" [style.padding-left.px]="16 + item.level * 24" role="alert">{{ i18n.t('lc.loadFailed') }}</td></tr>
                  }
                }
              }
            </tbody>
            @if (hasTotals() && top()?.totals) {
              <tfoot nzSummary>
                <tr class="totals">
                  @if (node().selection) {
                    <td></td>
                  }
                  @for (column of columns(); track column.field; let first = $first) {
                    <td [nzAlign]="numeric(column) ? 'right' : 'left'">
                      @if (column.aggregate) {
                        @if (column.aggregate !== 'sum') {
                          <span class="kind">{{ i18n.t('lc.aggregate.' + column.aggregate) }}</span>
                        }
                        {{ aggregateText(column, top()?.totals?.[column.field]) }}
                      } @else if (first) {
                        {{ i18n.t('lc.total') }}
                      }
                    </td>
                  }
                  @if (node().rowActions?.length) {
                    <td></td>
                  }
                </tr>
              </tfoot>
            }
          </nz-table>
        </div>
        </lc-busy>
        <ng-template #empty>
          @if (top()?.status !== 'loading') {
            <span role="status">{{ i18n.t('lc.noResults') }}</span>
          }
        </ng-template>
        @if ((top()?.total ?? 0) > pageSize() || node().refreshable) {
          <lc-table-footer
            [refreshable]="!!node().refreshable"
            [busy]="top()?.status === 'loading'"
            [page]="page()"
            [pageSize]="pageSize()"
            [total]="top()?.total ?? 0"
            (pageChange)="page.set($event)"
            (refresh)="reload()"
            (refreshingChange)="refreshing.set($event)"
          />
        }
      }
    </div>
  `,
})
export class ServerDataTableComponent {
  readonly node = input.required<ServerDataTableNode>();
  readonly runtime = input.required<ScreenRuntime>();
  readonly scope = input<Scope>({});

  /** «Refresh» button of the footer: it reloads the data source like the `refresh` step. */
  /** From the click on «Refresh» while its icon turns: the central spinner appears right away. */
  protected readonly refreshing = signal(false);

  protected reload(): void {
    void this.runtime().refresh(this.node().source);
  }

  protected readonly i18n = inject(I18n);
  protected readonly groupId = nextId('lc-server-table-group');

  /** Field of the column whose filter panel is open. */
  protected readonly openFilter = signal<string | null>(null);
  private readonly panelId = nextId('lc-filter');

  protected filterPanelId(column: DataColumnDefinition): string {
    return `${this.panelId}-${column.field}`;
  }

  /**
   * The filter panel of a column opens (Enter or a click on its button) with the focus on its first field, and closes with
   * Esc, a click outside or the button again; if the focus was in the panel, or lost, it goes back to the button.
   */
  protected showFilter(column: DataColumnDefinition, visible: boolean, trigger: HTMLElement): void {
    this.openFilter.set(visible ? column.field : null);
    const doc = trigger.ownerDocument;
    if (visible) {
      if (column.filter === 'select') void this.loadOptions(column);
      focusInside(doc, this.filterPanelId(column));
      return;
    }
    const active = doc.activeElement;
    if (!active || active === doc.body || active.closest('.filter-panel')) trigger.focus();
  }
  protected readonly busy = signal(false);
  private readonly labels = (): FormatLabels => ({ yes: this.i18n.t('lc.yes'), no: this.i18n.t('lc.no'), translate: (key, fallback) => this.i18n.t(key, {}, fallback) });

  protected readonly columns = computed(() => this.node().columns.filter((c) => this.runtime().isVisible(c, this.scope())));
  protected readonly groupable = computed(() => this.columns().filter((c) => c.groupable));
  private readonly byField = computed(() => new Map(this.node().columns.map((c) => [c.field, c] as const)));
  protected readonly pageSize = computed(() => this.node().pageSize ?? DEFAULT_PAGE_SIZE);
  protected readonly colspan = computed(() => this.columns().length + (this.node().selection ? 1 : 0) + (this.node().rowActions?.length ? 1 : 0));

  // User choices.
  protected readonly filters = signal<Record<string, ColumnFilter>>({});
  protected readonly sort = linkedSignal<SortSpec | null>(() => this.node().defaultSort ?? null);
  protected readonly groupBy = linkedSignal<string[]>(() => (this.node().groupBy ?? []).filter((f) => this.byField().get(f)?.groupable).slice(0, 3));
  /** Page of the first level: it goes back to the first when filters, sorting or groups change. */
  protected readonly page = linkedSignal<number>(() => (this.filters(), this.sort(), this.groupBy(), 0));

  // Loaded data: levels by group key ('' = first level), open groups, values of the choice filters.
  private readonly levels = signal<ReadonlyMap<string, Level>>(new Map());
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly options = signal<Record<string, unknown[]>>({});
  private readonly loadingMore = signal<ReadonlySet<string>>(new Set());
  private generation = 0;

  protected readonly top = computed(() => this.levels().get(''));
  protected readonly anyFilter = computed(() => Object.values(this.filters()).some((f) => isActiveFilter(f)));
  protected readonly hasTotals = computed(() => this.columns().some((c) => !!c.aggregate));
  private readonly activeFilters = computed<ServerFilter[]>(() =>
    Object.entries(this.filters())
      .filter(([, f]) => isActiveFilter(f))
      .map(([field, f]) => ({ field, ...f })),
  );

  protected readonly ranges = computed<Record<string, (Date | null)[]>>(() =>
    Object.fromEntries(
      this.columns()
        .filter((c) => c.filter === 'date')
        .map((c) => {
          const f = this.filters()[c.field];
          return [c.field, f?.kind === 'date' && (f.from || f.to) ? [parseIsoDate(f.from), parseIsoDate(f.to)] : []];
        }),
    ),
  );

  constructor() {
    // First level: at every change of filters, sorting, groups, page or refresh it starts over.
    effect(() => {
      const request = this.request(this.page(), []);
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions -- read only to track the refresh signal
      this.runtime().refreshCount()[this.node().source];
      untracked(() => void this.loadTop(request));
    });
    // The current request (without page) in the state, for other components.
    effect(() => {
      const bind = this.node().bind;
      const request = { sort: this.sort(), filters: this.activeFilters(), groupBy: this.groupBy() };
      if (bind) untracked(() => this.runtime().setState(bind, request));
    });
    // Other filters, other rows: the selection is emptied (not at the first run, which would clear a selection the screen set).
    let filtersBefore: string | null = null;
    effect(() => {
      const filters = JSON.stringify(this.activeFilters());
      const selection = this.node().selection;
      if (filtersBefore !== null && filters !== filtersBefore && selection) untracked(() => this.clearSelection());
      filtersBefore = filters;
    });
    inject(DestroyRef).onDestroy(() => this.textTimer && clearTimeout(this.textTimer));
  }

  // Selection.
  /** Field that identifies a row in the selection. */
  private readonly key = computed(() => this.node().selection?.key ?? 'id');
  /** Keys of the selected rows, from the screen state. */
  protected readonly selectedKeys = computed<unknown[]>(() => {
    const selection = this.node().selection;
    const value = selection ? this.runtime().getState(selection.bind) : null;
    return Array.isArray(value) ? value : [];
  });
  /** Rows chosen on other pages or in groups now closed, as they were when chosen. */
  private readonly remembered = signal<ReadonlyMap<unknown, Row>>(new Map());
  /** Rows drawn now, those of the open groups included. */
  protected readonly visibleRows = computed<Row[]>(() => this.items().flatMap((item) => (item.kind === 'row' ? [item.row] : [])));
  /** The highlighted rows (`highlight`), evaluated for the rows drawn now. */
  private readonly highlights = computed(() => {
    const highlight = this.node().highlight;
    const marks = new Map<Row, ResolvedHighlight>();
    if (!highlight) return marks;
    const label = this.i18n.t('lc.highlighted');
    for (const row of this.visibleRows()) {
      const mark = rowHighlight(this.runtime(), highlight, { ...this.scope(), row }, label);
      if (mark) marks.set(row, mark);
    }
    return marks;
  });

  protected highlight(row: Row): ResolvedHighlight | null {
    return this.highlights().get(row) ?? null;
  }
  /** The selected rows: the loaded version when the row is loaded, otherwise the one remembered. */
  protected readonly selectedRows = computed<Row[]>(() => {
    const key = this.key();
    const known = new Map(this.remembered());
    for (const level of this.levels().values()) for (const row of level.rows) known.set(row[key], row);
    return this.selectedKeys().flatMap((k) => (known.has(k) ? [known.get(k)!] : []));
  });
  protected readonly allVisibleSelected = computed(() => {
    const keys = new Set(this.selectedKeys());
    const rows = this.visibleRows();
    return rows.length > 0 && rows.every((row) => keys.has(row[this.key()]));
  });
  protected readonly someVisibleSelected = computed(() => {
    const keys = new Set(this.selectedKeys());
    return !this.allVisibleSelected() && this.visibleRows().some((row) => keys.has(row[this.key()]));
  });
  /** Bulk actions see the selected rows in `selection`. */
  protected readonly bulkScope = computed<Scope>(() => ({ ...this.scope(), selection: this.selectedRows() }));

  protected isSelected(row: Row): boolean {
    return this.node().selection ? this.selectedKeys().includes(row[this.key()]) : false;
  }

  /** Name of the checkbox of a row: «Select» and the value of the first column (or the key). */
  protected rowName(row: Row): string {
    const first = this.columns()[0];
    const text = first ? this.cell(row, first).text : '';
    return this.i18n.t('lc.selectRowNamed', { label: text || String(row[this.key()] ?? '') });
  }

  protected toggleRow(row: Row, checked: boolean): void {
    this.select([row], checked);
  }

  protected selectVisible(checked: boolean): void {
    this.select(this.visibleRows(), checked);
  }

  private select(rows: readonly Row[], checked: boolean): void {
    const selection = this.node().selection;
    if (!selection) return;
    const key = this.key();
    const values = new Set(rows.map((row) => row[key]));
    const keys = this.selectedKeys().filter((k) => !values.has(k));
    this.remembered.update((map) => {
      const next = new Map(map);
      for (const row of rows) {
        if (checked) next.set(row[key], row);
        else next.delete(row[key]);
      }
      return next;
    });
    this.runtime().setState(selection.bind, checked ? [...keys, ...values] : keys);
  }

  protected clearSelection(): void {
    const selection = this.node().selection;
    if (!selection) return;
    this.remembered.set(new Map());
    this.runtime().setState(selection.bind, []);
  }

  protected async runBulk(action: ActionDefinition): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await runSteps(this.runtime(), action.onClick, this.bulkScope());
    } finally {
      this.busy.set(false);
    }
  }

  private request(page: number, groupPath: ServerTableRequest['groupPath'], extra: Partial<ServerTableRequest> = {}): ServerTableRequest {
    return { page, size: this.pageSize(), sort: this.sort(), filters: this.activeFilters(), groupBy: this.groupBy(), groupPath, ...extra };
  }

  private async fetch(request: ServerTableRequest): Promise<{ ok: true; data: unknown } | { ok: false }> {
    const result = await this.runtime().query(this.node().source, { request }, this.scope());
    return result.ok ? { ok: true, data: result.data } : { ok: false };
  }

  /** Filters, sorting and groups of the last loaded view: if they do not change (new page, refresh) open groups stay open. */
  private lastShape = '';

  private async loadTop(request: ServerTableRequest): Promise<void> {
    const generation = ++this.generation;
    const shape = JSON.stringify({ sort: request.sort, filters: request.filters, groupBy: request.groupBy });
    const sameShape = shape === this.lastShape;
    this.lastShape = shape;
    const before = this.levels();
    const previous = before.get('');
    // While the new page arrives the previous rows stay visible (with the loading indicator).
    this.levels.set(new Map([...(sameShape ? before : []), ['', previous ? { ...previous, status: 'loading' } : { status: 'loading', rows: [], groups: [], total: 0, page: request.page }]]));
    if (!sameShape) this.expanded.set(new Set());
    const result = await this.fetch(request);
    if (generation !== this.generation) return;
    const top: Level = result.ok ? asLevel(result.data, request.page) : { status: 'error', rows: [], groups: [], total: 0, page: request.page };
    if (!sameShape) {
      this.remember(top.rows);
      this.levels.set(new Map([['', top]]));
      return;
    }
    // Same view: the content of the open groups is reloaded, up to where the user had got.
    this.setLevel('', top);
    const open = [...this.expanded()].filter((key) => before.has(key));
    await Promise.all(
      open.map(async (key) => {
        const loaded = before.get(key)!;
        const path = JSON.parse(key) as ServerTableRequest['groupPath'];
        const pages = loaded.page + 1;
        const res = await this.fetch(this.request(0, path, { size: this.pageSize() * pages }));
        if (generation !== this.generation) return;
        if (res.ok) this.setLevel(key, { ...asLevel(res.data, loaded.page) });
      }),
    );
  }

  protected async toggleGroup(key: string, path: ServerTableRequest['groupPath']): Promise<void> {
    const open = this.expanded().has(key);
    this.expanded.update((set) => {
      const next = new Set(set);
      if (open) next.delete(key);
      else next.add(key);
      return next;
    });
    if (open || this.levels().has(key)) return;
    const generation = this.generation;
    this.setLevel(key, { status: 'loading', rows: [], groups: [], total: 0, page: 0 });
    const result = await this.fetch(this.request(0, path));
    if (generation !== this.generation) return;
    this.setLevel(key, result.ok ? asLevel(result.data, 0) : { status: 'error', rows: [], groups: [], total: 0, page: 0 });
  }

  protected async loadMore(key: string): Promise<void> {
    const level = this.levels().get(key);
    if (!level || this.loadingMore().has(key)) return;
    const path = JSON.parse(key) as ServerTableRequest['groupPath'];
    const generation = this.generation;
    this.loadingMore.update((set) => new Set(set).add(key));
    const result = await this.fetch(this.request(level.page + 1, path));
    this.loadingMore.update((set) => {
      const next = new Set(set);
      next.delete(key);
      return next;
    });
    if (generation !== this.generation || !result.ok) return;
    this.setLevel(key, asLevel(result.data, level.page + 1, this.levels().get(key)));
  }

  private setLevel(key: string, level: Level): void {
    this.remember(level.rows);
    this.levels.update((map) => new Map(map).set(key, level));
  }

  /** Values proposed by a choice filter: the service gives them, with the other filters applied. */
  protected async loadOptions(column: DataColumnDefinition): Promise<void> {
    const others = this.activeFilters().filter((f) => f.field !== column.field);
    const result = await this.runtime().query(this.node().source, { request: { ...this.request(0, []), filters: others, groupBy: [], distinct: column.field } }, this.scope());
    const values = result.ok ? (result.data as { values?: unknown } | null)?.values : null;
    if (Array.isArray(values)) this.options.update((all) => ({ ...all, [column.field]: values }));
  }

  /** List to draw: open groups with their content, rows, «show more» and loading states. */
  protected readonly items = computed<Item[]>(() => {
    const out: Item[] = [];
    const fields = this.groupBy();
    const walk = (key: string, path: ServerTableRequest['groupPath'], depth: number): void => {
      const level = this.levels().get(key);
      if (!level) return;
      if (level.status === 'error') {
        out.push({ kind: 'error', level: depth });
        return;
      }
      if (level.status === 'loading' && key !== '') {
        out.push({ kind: 'loading', level: depth });
        return;
      }
      if (depth < fields.length) {
        for (const group of level.groups) {
          const childPath = [...path, { field: fields[depth], value: group.value }];
          const childKey = JSON.stringify(childPath);
          out.push({ kind: 'group', key: childKey, group, field: fields[depth], level: depth, path: childPath });
          if (this.expanded().has(childKey)) walk(childKey, childPath, depth + 1);
        }
        return;
      }
      for (const row of level.rows) out.push({ kind: 'row', row, level: depth });
      if (key !== '' && level.rows.length < level.total) {
        out.push({ kind: 'more', key, level: depth, remaining: level.total - level.rows.length, loading: this.loadingMore().has(key) });
      }
    };
    walk('', [], 0);
    return out;
  });

  protected readonly countText = computed(() => {
    const top = this.top();
    if (!top || top.status === 'error') return '';
    return this.groupBy().length ? this.i18n.t('lc.groupsCount', { n: top.total }) : this.i18n.t('lc.serverRowsCount', { n: top.total });
  });

  // Presentation.
  protected label(column: DataColumnDefinition): string {
    return this.runtime().text(column.label, this.scope()) || column.field;
  }
  protected format(value: unknown, column: ColumnDefinition): FormattedValue {
    return formatValue(value, column, this.i18n.intlLocale(), this.labels());
  }
  protected cell(row: Row, column: ColumnDefinition): FormattedValue {
    return formatField(row, column, this.i18n.intlLocale(), this.labels());
  }

  /**
   * Last loaded row for every value of the columns with `textField` or `toneField`: the options of a choice filter and
   * the headers of groups come from the service without rows, so they show what a loaded row with that value shows.
   */
  private readonly seen = new Map<string, Map<unknown, Row>>();

  private remember(rows: readonly Row[]): void {
    for (const [field, byValue] of firstRowsByValue(rows, this.node().columns)) {
      const known = this.seen.get(field) ?? new Map<unknown, Row>();
      // The latest load wins, so a text changed in the meantime shows up.
      for (const [value, row] of byValue) known.set(value, row);
      this.seen.set(field, known);
    }
  }

  /** A value without its row (filter option, group header): as the last loaded row with that value shows it. */
  protected shownValue(column: ColumnDefinition, value: unknown): FormattedValue {
    const row = this.seen.get(column.field)?.get(value);
    return row ? this.cell(row, column) : this.format(value, column);
  }
  /** Header of a group: the `groupLabel` of its column, with `value` and `text`, or «Label: text». */
  protected groupLabel(field: string, value: unknown): string {
    const column = this.byField().get(field);
    const text = (column ? this.shownValue(column, value).text : String(value ?? '')) || '—';
    if (column?.groupLabel !== undefined) return this.runtime().text(column.groupLabel, { ...this.scope(), value, text });
    return `${column ? this.label(column) : field}: ${text}`;
  }
  protected countFormat(n: number): string {
    return new Intl.NumberFormat(this.i18n.intlLocale()).format(n);
  }
  protected color(tone: NonNullable<FormattedValue['tone']>): string {
    return TONE_COLORS[tone];
  }

  /** Link of the value of a column with `href` or `externalHref`, with the row in `row`; null without one or when it does not resolve. */
  protected link(column: DataColumnDefinition, row: Row): RowLink | null {
    return rowLink(this.runtime(), column, { ...this.scope(), row });
  }
  protected numeric(column: ColumnDefinition): boolean {
    return column.format === 'number' || column.format === 'currency' || column.format === 'percent';
  }
  protected aggregateText(column: DataColumnDefinition, value: number | null | undefined): string {
    if (value === null || value === undefined) return '';
    const spec: ColumnDefinition =
      column.aggregate === 'count' ? { field: column.field, format: 'number', decimals: 0 } : this.numeric(column) ? column : { field: column.field, format: 'number' };
    return this.format(value, spec).text;
  }

  // Sorting.
  protected order(column: DataColumnDefinition): NzSortOrder {
    const sort = this.sort();
    if (!column.sortable || sort?.field !== column.field) return null;
    return sort.direction === 'asc' ? 'ascend' : 'descend';
  }
  protected ariaSort(column: DataColumnDefinition): string | null {
    if (!column.sortable) return null;
    const order = this.order(column);
    return order === 'ascend' ? 'ascending' : order === 'descend' ? 'descending' : 'none';
  }
  protected setSort(column: DataColumnDefinition, order: string | null): void {
    if (!order && this.sort()?.field !== column.field) return;
    this.sort.set(order === 'ascend' ? { field: column.field, direction: 'asc' } : order === 'descend' ? { field: column.field, direction: 'desc' } : null);
  }

  // Grouping.
  protected setGroupBy(fields: string[]): void {
    this.groupBy.set((fields ?? []).slice(0, 3));
  }

  // Filters.
  protected isFiltered(column: DataColumnDefinition): boolean {
    return isActiveFilter(this.filters()[column.field]);
  }
  private setFilter(column: DataColumnDefinition, filter: ColumnFilter): void {
    this.filters.update((all) => ({ ...all, [column.field]: filter }));
  }
  protected clearFilter(column: DataColumnDefinition): void {
    this.filters.update((all) => {
      const next = { ...all };
      delete next[column.field];
      return next;
    });
  }
  protected clearFilters(): void {
    this.filters.set({});
  }
  private textTimer: ReturnType<typeof setTimeout> | null = null;
  protected setTextFilter(column: DataColumnDefinition, text: string): void {
    if (this.textTimer) clearTimeout(this.textTimer);
    this.textTimer = setTimeout(() => this.setFilter(column, { kind: 'text', text }), TEXT_FILTER_DELAY_MS);
  }
  protected textFilter(column: DataColumnDefinition): string {
    const f = this.filters()[column.field];
    return f?.kind === 'text' ? f.text : '';
  }
  protected isChosen(column: DataColumnDefinition, value: unknown): boolean {
    const f = this.filters()[column.field];
    return f?.kind === 'select' && f.values.includes(value);
  }
  protected choose(column: DataColumnDefinition, value: unknown, checked: boolean): void {
    const f = this.filters()[column.field];
    const values = f?.kind === 'select' ? f.values.filter((v) => v !== value) : [];
    this.setFilter(column, { kind: 'select', values: checked ? [...values, value] : values });
  }
  protected bound(column: DataColumnDefinition, which: 'from' | 'to'): number | null {
    const f = this.filters()[column.field];
    return f?.kind === 'number' ? f[which] : null;
  }
  protected setBound(column: DataColumnDefinition, which: 'from' | 'to', raw: unknown): void {
    const f = this.filters()[column.field];
    const current = f?.kind === 'number' ? f : { kind: 'number' as const, from: null, to: null };
    const n = raw === '' || raw === null || raw === undefined ? null : Number(raw);
    this.setFilter(column, { ...current, [which]: n === null || Number.isNaN(n) ? null : n });
  }
  protected setDates(column: DataColumnDefinition, range: (Date | null)[] | null): void {
    const [from, to] = range ?? [];
    this.setFilter(column, { kind: 'date', from: toIsoDate(from ?? null), to: toIsoDate(to ?? null) });
  }

  /** Row action. If it changes the data, the sequence ends with `refresh` on the table's data source, which repeats the requests. */
  protected async run(action: Pick<ActionDefinition, 'onClick'>, row: Row): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await runSteps(this.runtime(), action.onClick, { ...this.scope(), row });
    } finally {
      this.busy.set(false);
    }
  }
}
