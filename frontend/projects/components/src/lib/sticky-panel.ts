import { CdkScrollable } from '@angular/cdk/scrolling';
import { DestroyRef, Directive, ElementRef, afterNextRender, afterRenderEffect, inject, input, signal } from '@angular/core';
import { I18n } from 'core';

/** The first component of a panel with `stickyHeader`: of a box or of a section (their children are `lc-node`). */
const HEADER = ':scope > lc-box > .box > lc-node:first-child, :scope > lc-section > nz-card > .ant-card-body > .body > lc-node:first-child';

/**
 * Space left between the fixed component and the focused field, in pixels: its ring is seen whole, and Safari, which brings
 * the text cursor into view and not the box around it, does not leave the top of the box covered.
 */
const FOCUS_ROOM = 12;

/**
 * A child of a grid that stays in view while the page scrolls (`sticky`). The styles are in the grid; here is what CSS
 * cannot do: the panel can be reached and scrolled from the keyboard only while it has something to scroll, and the
 * focused field stops under the fixed first component, whose height is measured. As a `CdkScrollable`, the menus opened
 * from the panel follow its scroll.
 */
@Directive({
  selector: 'lc-node[lcStickyPanel]',
  hostDirectives: [CdkScrollable],
  host: {
    class: 'lc-sticky',
    '[class.with-header]': 'lcStickyPanel()',
    '[attr.tabindex]': 'scrolls() ? 0 : null',
    '[attr.role]': "scrolls() ? 'region' : null",
    '[attr.aria-label]': "scrolls() ? i18n.t('lc.stickyPanel') : null",
    '[style.scroll-padding-top.px]': 'covered() || null',
  },
})
export class StickyPanelDirective {
  /** Its first component stays at the top of the panel (`stickyHeader`). */
  readonly lcStickyPanel = input(false);
  protected readonly i18n = inject(I18n);
  protected readonly scrolls = signal(false);
  /** Height at the top of the panel where a focused field must not stop. */
  protected readonly covered = signal(0);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const sizes = new ResizeObserver(() => this.measure());
      // The content arrives and changes later (data, visibility): the elements to measure are looked up again.
      const observe = (): void => {
        sizes.disconnect();
        for (const el of [this.element, this.element.firstElementChild, this.header()]) if (el) sizes.observe(el);
      };
      const content = new MutationObserver(observe);
      content.observe(this.element, { childList: true, subtree: true });
      observe();
      destroyRef.onDestroy(() => {
        sizes.disconnect();
        content.disconnect();
      });
    });
  }

  private header(): HTMLElement | null {
    return this.lcStickyPanel() ? this.element.querySelector<HTMLElement>(HEADER) : null;
  }

  private measure(): void {
    // In a single column the panel has no scroll of its own: its content is as tall as itself.
    const scrolls = this.element.scrollHeight > this.element.clientHeight + 1;
    this.scrolls.set(scrolls);
    const header = scrolls ? this.header() : null;
    this.covered.set(header ? header.offsetHeight + FOCUS_ROOM : 0);
  }
}

/**
 * A list that a component draws under its own box (search results, suggestions): inside a sticky panel, whose scroll
 * would cut it, it goes to the top layer of the browser and follows the box. Elsewhere it stays where the styles put it.
 */
@Directive({ selector: '[lcFloatingList]' })
export class FloatingListDirective {
  /** The list is open. */
  readonly lcFloatingList = input.required<boolean>();
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const list = this.element;
      if (!this.lcFloatingList() || !list.closest('.lc-sticky') || typeof list.showPopover !== 'function') return;
      list.popover = 'manual';
      list.showPopover();
      const place = (): void => this.place();
      place();
      const sizes = new ResizeObserver(place);
      sizes.observe(list);
      window.addEventListener('scroll', place, { capture: true, passive: true });
      window.addEventListener('resize', place);
      onCleanup(() => {
        sizes.disconnect();
        window.removeEventListener('scroll', place, { capture: true });
        window.removeEventListener('resize', place);
        if (list.isConnected && list.matches(':popover-open')) list.hidePopover();
      });
    });
  }

  /** Under the box, or above it when there is no room below; never outside the window. */
  private place(): void {
    const list = this.element;
    const box = list.parentElement!.getBoundingClientRect();
    const height = list.offsetHeight;
    const above = box.bottom + 4 + height > window.innerHeight && box.top - 4 - height >= 0;
    const left = Math.max(8, Math.min(box.left, window.innerWidth - Math.max(list.offsetWidth, box.width) - 8));
    Object.assign(list.style, { position: 'fixed', margin: '0', inset: 'auto', minWidth: `${box.width}px`, left: `${left}px`, top: `${above ? box.top - 4 - height : box.bottom + 4}px` });
  }
}
