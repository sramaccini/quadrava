import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Authorization, I18n, type ScreenRuntime } from 'core';
import type { NavigationTab } from 'schema';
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
 */
@Component({
  selector: 'lc-tab-bar',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; margin: 12px 0 -20px; }
    ul { display: flex; gap: 4px; margin: 0; padding: 0; list-style: none; overflow-x: auto; }
    a { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; white-space: nowrap; color: var(--lc-page-header-muted, #5d6b7a);
      border-bottom: 2px solid transparent; text-decoration: none; }
    a:hover { color: var(--lc-color-primary, #1677ff); }
    a[aria-current='page'] { color: var(--lc-color-primary, #1677ff); border-bottom-color: var(--lc-color-primary, #1677ff); font-weight: 600; }
  `,
  template: `
    @if (items().length) {
      <nav [attr.aria-label]="i18n.t('lc.screenTabs')">
        <ul>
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
        </ul>
      </nav>
    }
  `,
})
export class TabBarComponent {
  readonly runtime = input.required<ScreenRuntime>();
  readonly tabs = input.required<readonly NavigationTab[]>();

  protected readonly i18n = inject(I18n);
  private readonly authorization = inject(Authorization);
  protected readonly items = computed(() => drawTabs(this.tabs(), this.runtime(), (permission) => this.authorization.can(permission)));

  protected follow(event: MouseEvent, tab: DrawnTab): void {
    if (tab.href && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    event.preventDefault();
    this.runtime().navigate(tab.screen, tab.params);
  }
}
