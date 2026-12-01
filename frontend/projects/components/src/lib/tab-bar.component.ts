import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { Authorization, I18n, tabBarParts, type ScreenRuntime } from 'core';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { NavigationTab, NavigationTabBar } from 'schema';
import { IconComponent } from './icon.component';

/** An item of the bar as drawn: label, screen with its parameters and address, and whether it is the screen shown. */
export interface DrawnTab {
  readonly id: string;
  readonly label: string;
  readonly icon?: string;
  readonly screen: string;
  readonly params: Record<string, unknown>;
  readonly href: string | null;
  readonly current: boolean;
}

/**
 * The items of a bar of links that the screen shows (`tabBar`), resolved on that screen: those the user may not see
 * (`requires`, `visibleIf`, an empty label) are left out; the item of the screen shown, with its parameters (or
 * whatever they are, with `currentBy: "screen"`), is the current one.
 */
export function drawTabs(tabs: readonly NavigationTab[], runtime: ScreenRuntime, can: (permission: string) => boolean): DrawnTab[] {
  return tabs.flatMap((tab): DrawnTab[] => {
    if ((tab.requires && !can(tab.requires)) || !runtime.isVisible(tab)) return [];
    const label = runtime.text(tab.label);
    if (!label.trim()) return [];
    const resolved = runtime.resolveValue(tab.params ?? {});
    const params = resolved && typeof resolved === 'object' ? (resolved as Record<string, unknown>) : {};
    const current =
      tab.screen === runtime.definition.screen && (tab.currentBy === 'screen' || Object.entries(params).every(([key, value]) => String(runtime.params[key] ?? '') === String(value ?? '')));
    return [{ id: tab.id, label, icon: tab.icon, screen: tab.screen, params, href: runtime.screenLink(tab.screen, params), current }];
  });
}

/**
 * The bar of links between screens that belong together (the pages of a project), under the title of the screen: a
 * navigation landmark with a link for each item, the current one marked with `aria-current="page"`. A link opens its
 * screen in the application; with a modifier key or the middle button the browser opens its address.
 *
 * A bar with a menu (`more`) ends with a «…» button, the icon alone, named `moreLabel` («More» if absent) for screen
 * readers and the tooltip, and marked as current when the screen shown is one of its items. As a menu button:
 * `aria-haspopup` and `aria-expanded`; opening moves the focus to the first item, arrows, Home and End move among the
 * items, Enter or Space open one, Esc closes and gives the focus back to the button.
 */
@Component({
  selector: 'lc-tab-bar',
  imports: [IconComponent, NzDropdownModule, NzMenuModule, NzTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* On the lower edge of the header: down by the space the header leaves under its content. */
    :host { display: block; margin: 12px 0 calc(-1 * var(--lc-page-header-padding-bottom, 20px)); }
    ul.bar { display: flex; gap: 4px; margin: 0; padding: 0; list-style: none; overflow-x: auto; }
    .bar a { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; white-space: nowrap; color: var(--lc-page-header-muted, #5d6b7a);
      border-bottom: 2px solid transparent; text-decoration: none; }
    .bar a:hover { color: var(--lc-color-primary, #1677ff); }
    .bar a[aria-current='page'] { color: var(--lc-color-primary, #1677ff); border-bottom-color: var(--lc-color-primary, #1677ff); font-weight: 600; }
    .more { display: inline-flex; align-items: center; padding: 8px 12px; color: var(--lc-page-header-muted, #5d6b7a); background: none; border: 0;
      border-bottom: 2px solid transparent; cursor: pointer; font: inherit; }
    .more:hover, .more.current { color: var(--lc-color-primary, #1677ff); }
    .more.current { border-bottom-color: var(--lc-color-primary, #1677ff); }
    /* The link covers the whole row: the padding of the item moves onto it, so a click anywhere in the row opens it. */
    .menu li.ant-dropdown-menu-item { padding: 0; }
    .menu a { display: flex; align-items: center; gap: 8px; padding: 5px 12px; }
    .menu a[aria-current='page'] { font-weight: 600; }
  `,
  template: `
    @if (items().length || more().length) {
      <nav [attr.aria-label]="i18n.t('lc.screenTabs')">
        <ul class="bar">
          @for (tab of items(); track tab.id) {
            <li>
              <a [attr.href]="tab.href ?? '#'" [attr.aria-current]="tab.current ? 'page' : null" (click)="follow($event, tab)">
                @if (tab.icon) {
                  <lc-icon [name]="tab.icon" />
                }
                {{ tab.label }}
              </a>
            </li>
          }
          @if (more().length) {
            <li>
              <button
                #trigger
                type="button"
                class="more"
                [class.current]="moreCurrent()"
                nz-dropdown
                nzTrigger="click"
                nzPlacement="bottomRight"
                [nzDropdownMenu]="menu"
                aria-haspopup="menu"
                [attr.aria-expanded]="open()"
                [attr.aria-label]="moreLabel()"
                nz-tooltip
                [nzTooltipTitle]="moreLabel()"
                (nzVisibleChange)="visible($event)"
              >
                <lc-icon name="more" />
              </button>
            </li>
          }
        </ul>
      </nav>
    }
    <nz-dropdown-menu #menu="nzDropdownMenu">
      <ul #list nz-menu role="menu" class="menu" [attr.aria-label]="moreLabel()" (keydown)="key($event)">
        @for (tab of more(); track tab.id) {
          <li nz-menu-item role="none">
            <a role="menuitem" tabindex="-1" [attr.href]="tab.href ?? '#'" [attr.aria-current]="tab.current ? 'page' : null" (click)="follow($event, tab)">
              @if (tab.icon) {
                <lc-icon [name]="tab.icon" />
              }
              <span>{{ tab.label }}</span>
            </a>
          </li>
        }
      </ul>
    </nz-dropdown-menu>
  `,
})
export class TabBarComponent {
  readonly runtime = input.required<ScreenRuntime>();
  /** The bar: the list of its links, or its links with a menu at its end. */
  readonly tabs = input.required<NavigationTabBar>();

  protected readonly i18n = inject(I18n);
  private readonly authorization = inject(Authorization);
  private readonly parts = computed(() => tabBarParts(this.tabs()));
  private readonly can = (permission: string): boolean => this.authorization.can(permission);
  protected readonly items = computed(() => drawTabs(this.parts().items, this.runtime(), this.can));
  protected readonly more = computed(() => drawTabs(this.parts().more, this.runtime(), this.can));
  protected readonly moreCurrent = computed(() => this.more().some((tab) => tab.current));
  protected readonly moreLabel = computed(() => {
    const label = this.parts().moreLabel;
    const text = label ? this.runtime().text(label) : '';
    return text.trim() ? text : this.i18n.t('lc.screenTabsMore');
  });
  protected readonly open = signal(false);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild<ElementRef<HTMLUListElement>>('list');

  protected follow(event: MouseEvent, tab: DrawnTab): void {
    if (tab.href && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    event.preventDefault();
    this.runtime().navigate(tab.screen, tab.params);
  }

  /** Menu opened: the focus goes to the first item. Closed with the focus inside the menu (or lost): back to the button. */
  protected visible(open: boolean): void {
    this.open.set(open);
    if (open) {
      setTimeout(() => this.menuItems()[0]?.focus());
      return;
    }
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('.ant-dropdown')) this.trigger()?.nativeElement.focus();
  }

  /** Arrows, Home and End move among the items of the menu; Space opens the item with the focus, as Enter does. */
  protected key(event: KeyboardEvent): void {
    const items = this.menuItems();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number): void => {
      event.preventDefault();
      event.stopPropagation();
      items[(to + items.length) % items.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at < 0 ? items.length - 1 : at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === ' ' && at >= 0) {
      event.preventDefault();
      items[at].click();
    }
  }

  private menuItems(): HTMLElement[] {
    return [...(this.list()?.nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  }
}
