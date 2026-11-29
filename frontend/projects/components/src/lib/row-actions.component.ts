import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18n, type ScreenRuntime, type Scope } from 'core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { RowActionDefinition, Step } from 'schema';
import { IconComponent } from './icon.component';
import { rowLink, type RowLink } from './shared';

/**
 * Actions of a row (table and datatable): the first `inline` visible actions are buttons, the others are in the «⋯» menu.
 * Visibility, enablement and texts are evaluated with the row in `row`; running the steps is up to the host component
 * (`run`). An action with `href` is a link to that path of the application (a disabled one opens nothing).
 */
@Component({
  selector: 'lc-row-actions',
  imports: [IconComponent, NzButtonModule, NzDropdownModule, NzMenuModule, NzTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .actions { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .more { padding-inline: 6px; }
    lc-icon.lead { margin-inline-end: 6px; }
    lc-icon.trail { margin-inline-start: 6px; }
  `,
  template: `
    <div class="actions">
      @for (action of split().inline; track $index) {
        <span nz-tooltip [nzTooltipTitle]="action.tooltip ? runtime().text(action.tooltip, rowScope()) : null">
          @if (address(action); as to) {
            <a nz-button nzSize="small" [href]="to.url" [attr.target]="to.external ? '_blank' : null" [attr.rel]="to.external ? 'noopener noreferrer' : null">@if (action.icon) {<lc-icon class="lead" [name]="action.icon" />}{{ runtime().text(action.label, rowScope()) }}@if (to.external) {<lc-icon class="trail" name="external" />}</a>
          } @else {
            <button nz-button nzSize="small" type="button" [disabled]="busy() || !runtime().isEnabled(action, rowScope()) || !action.onClick" (click)="emit(action)">
              @if (action.icon) {
                <lc-icon class="lead" [name]="action.icon" />
              }
              {{ runtime().text(action.label, rowScope()) }}
            </button>
          }
        </span>
      }
      @if (split().menu.length) {
        <button nz-button nzSize="small" nzType="text" class="more" type="button" nz-dropdown nzTrigger="click" nzPlacement="bottomRight" [nzDropdownMenu]="rowMenu"
          [disabled]="busy()" [attr.aria-label]="i18n.t('lc.moreActions')" aria-haspopup="menu">
          <lc-icon name="more" />
        </button>
        <nz-dropdown-menu #rowMenu="nzDropdownMenu">
          <ul nz-menu>
            @for (action of split().menu; track $index) {
              @if (address(action); as to) {
                <li nz-menu-item class="lc-row-action" nz-tooltip nzTooltipPlacement="left" [nzTooltipTitle]="action.tooltip ? runtime().text(action.tooltip, rowScope()) : null">
                  <a [href]="to.url" [attr.target]="to.external ? '_blank' : null" [attr.rel]="to.external ? 'noopener noreferrer' : null">@if (action.icon) {<lc-icon class="lead" [name]="action.icon" />}{{ runtime().text(action.label, rowScope()) }}@if (to.external) {<lc-icon class="trail" name="external" />}</a>
                </li>
              } @else {
                <li nz-menu-item class="lc-row-action" [nzDisabled]="!runtime().isEnabled(action, rowScope()) || !action.onClick" (click)="runtime().isEnabled(action, rowScope()) && emit(action)"
                  nz-tooltip nzTooltipPlacement="left" [nzTooltipTitle]="action.tooltip ? runtime().text(action.tooltip, rowScope()) : null">
                  @if (action.icon) {
                    <lc-icon class="lead" [name]="action.icon" />
                  }
                  {{ runtime().text(action.label, rowScope()) }}
                </li>
              }
            }
          </ul>
        </nz-dropdown-menu>
      }
    </div>
  `,
})
export class RowActionsComponent {
  readonly actions = input.required<readonly RowActionDefinition[]>();
  /** How many visible actions to show as buttons; if missing, all. */
  readonly inline = input<number | undefined>(undefined);
  readonly row = input.required<Record<string, unknown>>();
  readonly runtime = input.required<ScreenRuntime>();
  readonly scope = input<Scope>({});
  readonly busy = input(false);
  readonly run = output<{ onClick: Step[] }>();

  protected readonly i18n = inject(I18n);
  protected readonly rowScope = computed<Scope>(() => ({ ...this.scope(), row: this.row() }));
  protected readonly split = computed(() => {
    const visible = this.actions().filter((action) => this.runtime().isVisible(action, this.rowScope()));
    const inline = this.inline();
    if (inline === undefined || visible.length <= inline) return { inline: visible, menu: [] as RowActionDefinition[] };
    return { inline: visible.slice(0, inline), menu: visible.slice(inline) };
  });

  /** Link of an enabled action with `href` or `externalHref`; null for the actions with steps, a disabled one or one that does not resolve. */
  protected address(action: RowActionDefinition): RowLink | null {
    return this.runtime().isEnabled(action, this.rowScope()) ? rowLink(this.runtime(), action, this.rowScope()) : null;
  }

  protected emit(action: RowActionDefinition): void {
    if (action.onClick) this.run.emit({ onClick: action.onClick });
  }
}
