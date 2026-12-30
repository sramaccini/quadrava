import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal } from '@angular/core';
import type { FormattedValue } from 'core';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { TONE_COLORS } from './shared';

/**
 * The badge of a table cell. A long text does not widen the column: it is shortened with «…» at a maximum width, and the
 * tooltip then shows it whole (screen readers always read the whole text).
 */
@Component({
  selector: 'lc-badge',
  imports: [NzTagModule, NzTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: inline-block; vertical-align: middle; }
    nz-tag { display: block; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `,
  template: `<nz-tag [nzColor]="color()" nz-tooltip [nzTooltipTitle]="cut() ? value().text : null">{{ value().text }}</nz-tag>`,
  host: { '(pointerenter)': 'measure()' },
})
export class BadgeComponent {
  readonly value = input.required<FormattedValue>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly color = computed(() => TONE_COLORS[this.value().tone ?? 'neutral']);
  protected readonly cut = signal(false);

  /** Checked when the pointer reaches the badge, before the tooltip opens (it opens on mouseenter, after pointerenter). */
  protected measure(): void {
    const tag = this.host.nativeElement.querySelector('nz-tag');
    this.cut.set(!!tag && tag.scrollWidth > tag.clientWidth);
  }
}
