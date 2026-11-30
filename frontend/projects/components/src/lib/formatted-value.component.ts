import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FormattedValue } from 'core';
import { safeImageSrc } from './display.component';

/**
 * The text of a formatted value. A value with a `title` (the `relative` format: «3 days ago») shows it as a tooltip
 * and gives it to screen readers too, so the exact date is never only on hover. An `image` value is a small picture,
 * with the name of the file as its text; an address that is not allowed shows nothing. A `progress` value is a bar
 * with the number next to it: the number is the text read by screen readers, the bar only repeats it.
 */
@Component({
  selector: 'lc-formatted-value',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .thumb { display: block; height: 32px; max-width: 64px; object-fit: cover; border-radius: 4px; }
    .progress { display: inline-flex; align-items: center; gap: 8px; min-width: 120px; width: 100%; }
    .track { flex: 1; height: 8px; border-radius: 4px; background: var(--lc-color-border, #d9d9d9); overflow: hidden; }
    .fill { display: block; height: 100%; border-radius: 4px; background: var(--lc-color-primary, #1677ff); }
    .amount { min-width: 3.5em; text-align: end; font-variant-numeric: tabular-nums; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
  template: `
    @if (value().image !== undefined) {
      @if (src(); as s) {
        <img class="thumb" [src]="s" [alt]="value().text" loading="lazy" />
      }
    } @else if (value().progress !== undefined) {
      <span class="progress"><span class="track" aria-hidden="true"><span class="fill" [style.width.%]="value().progress"></span></span><span class="amount">{{ value().text }}</span></span>
    } @else if (value().title; as title) {
      <span [title]="title">{{ value().text }}</span><span class="visually-hidden"> ({{ title }})</span>
    } @else {
      {{ value().text }}
    }
  `,
})
export class FormattedValueComponent {
  readonly value = input.required<FormattedValue>();
  /** The address of an image cell, when it is allowed (same application, https or an embedded image). */
  protected readonly src = computed(() => safeImageSrc(this.value().image ?? ''));
}
