import { afterEveryRender, afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, output, signal, untracked } from '@angular/core';
import { codeMessage, firstFocusable, formRules, I18n, isRequired, NO_PROBLEM, pointerSegments, RemoteChecks, rowsOf, runSteps, transformValue, type CompiledRule, type FieldCheck, type FieldError, type FormFields, type ScreenRuntime, type Scope, type StepOptions } from 'core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { ActionDefinition, FieldActionDefinition, FieldDefinition, FormNode } from 'schema';
import { BusyComponent } from './busy.component';
import { FieldControlComponent } from './field-control.component';
import { labelInControl } from './file-field.component';
import { IconComponent } from './icon.component';
import { confirmsOnPick, emptyAsNull, inlineText, isEmptyValue, isInlineType, isMultiLine, isToggle, isUnsaved, mustChoose, sameValue, type OpenField } from './inline-edit';
import { LookupComponent } from './lookup.component';
import { MarkdownComponent } from './markdown.component';
import { checkValue, personalValues, repeaterRows, validationEnv } from './field-validation';
import { dataItems, itemValue, screenItems, withItemValue, type FormItem, ownValues } from './form-fields';
import { nextId } from './shared';

/** Fields whose value changes at every key. */
const TYPED: ReadonlySet<FieldDefinition['type']> = new Set(['text', 'number', 'textarea', 'richtext']);

/**
 * Form: initial values come from the `source` data source (if it returns an object); actions receive `form` in the scope,
 * the whole record, and `formFields`, only the values of the fields of the form ({@link ownValues}).
 * The fields are checked with their rules and with the rules of the form across fields (`validation`) after the first
 * submit attempt: errors block the actions, warnings only inform. Remote rules run while the user types, their outcome
 * shows as soon as it is known, and the form waits for those in progress before sending. Field errors returned by the
 * service (Problem with `errors`) go to their fields, or to the cells of a repeater, until those change.
 * With `fieldsFrom` more fields come from a data source, after those of the screen: their labels and options are data,
 * shown as they are; their values sit in the object `into` when it is given. The actions wait for those fields.
 * The fields sit in a grid (`columns`, `span`) or, with `layout: "flow"`, one after the other while they fit: a field
 * with `width` takes that width, one without it a whole line (its input at most 560px), one with `width: "full"` the
 * whole line with no limit.
 * With `edit: "inline"` the fields show their values as text (a heading with `display: "heading"`, formatted text for
 * richtext, `emptyText` when empty); a click, Enter or Space opens the editor of that field only, focused. Single-line
 * fields are confirmed with ✓ or Enter, multi-line ones with Save or Ctrl+Enter, a select or a lookup (opened with its
 * list) by choosing a value; ✕, Cancel or Escape restore the value. Confirming checks the field, then runs `onSave`
 * with `field` and `value`: an error keeps the editor open. A field that cannot be changed (readOnlyIf) is only text.
 * With `drafts` more fields stay open together, each with its own ✓ and ✕, and a reload of the source never touches the
 * text not saved yet: when the saved value has changed under it, a notice asks which of the two stays before saving.
 * Checkboxes and switches stay controls: every change runs `onSave` at once and goes back if it fails.
 * A field with `onChange` runs its steps after every change made by the user (free text when leaving it). A `set` step on
 * `form.<field>` writes a field as if the user had typed it, from the steps of the form or, with the id of the form,
 * from anywhere on the screen: an inline form opens the editor of that field with the new value.
 * The `fieldsFrom` data source sees the values of the form as `form`, and reloads when its resolved request changes.
 */
@Component({
  selector: 'lc-form',
  imports: [BusyComponent, FieldControlComponent, IconComponent, LookupComponent, MarkdownComponent, NzAlertModule, NzFormModule, NzButtonModule, NzTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; container-type: inline-size; }
    form { max-width: 560px; }
    /* Repeatable rows need horizontal space. */
    form.wide { max-width: 880px; }
    form.grid { max-width: none; display: grid; grid-template-columns: repeat(var(--lc-form-columns), minmax(0, 1fr)); column-gap: 16px; }
    form.grid > nz-form-item { grid-column: span var(--lc-field-span, 1); }
    form.grid > .actions { grid-column: 1 / -1; }
    /* With little space (less than 600px) the grid goes back to one column. */
    @container (max-width: 600px) {
      form.grid { grid-template-columns: minmax(0, 1fr); }
      form.grid > nz-form-item { grid-column: auto; }
    }
    /* Flow: the fields with a width side by side while they fit, the others on a line of their own. */
    form.flow { max-width: none; display: flex; flex-wrap: wrap; align-items: flex-start; column-gap: 16px; }
    /* A column, so the item is as wide as the wider of label and input (a wrapping row would add them up). */
    form.flow > nz-form-item { flex: 0 1 auto; min-width: 0; flex-flow: column nowrap; }
    form.flow > nz-form-item.line { flex-basis: 100%; }
    form.flow > nz-form-item.line:not(.full) lc-field-control { max-width: 560px; }
    /* Actions under a field («Assign to me»): small links, not buttons that compete with those of the form. */
    .field-actions { display: flex; flex-wrap: wrap; gap: 0 12px; margin-top: 2px; }
    .field-actions button[nz-button] { height: auto; padding: 0; }
    form.flow > .actions { flex-basis: 100%; }
    /* The buttons wrap when they do not fit, instead of widening the page (WCAG 1.4.10, reflow). */
    .actions { display: flex; flex-wrap: wrap; gap: var(--lc-gap, 12px); }
    .actions lc-icon { margin-inline-end: 8px; }
    .actions:empty { display: none; }
    /* Inline editing: the value as text, a quiet background on hover and a ring on focus say it can be opened. */
    .view { min-height: 32px; padding: 4px 8px; margin-inline: -8px; border-radius: var(--lc-radius, 6px); overflow-wrap: anywhere; }
    .view.text { white-space: pre-wrap; }
    .view.editable { cursor: pointer; }
    .view.editable:hover { background: color-mix(in srgb, var(--lc-color-muted, #5d6b7a) 12%, transparent); }
    .view.editable:focus-visible { outline: 2px solid var(--lc-color-primary); outline-offset: 0; }
    .view.heading { font-size: 24px; font-weight: 600; line-height: 1.3; }
    .view .empty { color: var(--lc-color-muted, #5d6b7a); font-weight: normal; }
    .view.heading .empty { font-size: 16px; }
    .heading-editor ::ng-deep input { font-size: 20px; font-weight: 600; }
    .editor-actions { display: flex; gap: 8px; margin-top: 8px; }
    .editor-actions.icons { justify-content: flex-end; gap: 4px; }
    /* Drafts: what the user must know of a field with unsaved text, under its editor. */
    .draft-notice { margin-top: 8px; padding: 8px 12px; border: 1px solid var(--lc-color-border); border-inline-start: 3px solid var(--lc-color-primary); border-radius: var(--lc-radius, 6px); }
    .draft-value { max-height: 160px; overflow: auto; margin-block: 4px; overflow-wrap: anywhere; white-space: pre-wrap; user-select: text; }
    .draft-value.formatted { white-space: normal; }
    .draft-value:focus-visible { outline: 2px solid var(--lc-color-primary); outline-offset: 2px; }
    .draft-notice .editor-actions { flex-wrap: wrap; }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
  template: `
    @if (fieldsFailure(); as error) {
      <div role="alert"><nz-alert nzType="error" [nzMessage]="error" nzShowIcon /></div>
    }
    <lc-busy [busy]="fieldsLoading()">
    <form nz-form ngNoForm nzLayout="vertical" novalidate [class.grid]="!flow() && columns() > 1" [class.flow]="flow()" [class.wide]="hasRows()" [style.--lc-form-columns]="columns()" (submit)="$event.preventDefault()">
      @for (item of shownItems(); track item.key) {
        @let field = item.field;
        @let open = isOpen(item);
        @let lost = open && isLost(item);
        @if ((open && drafts()) || runtime().isVisible(field, fieldScope())) {
          <nz-form-item [attr.data-lc-input]="id + item.key" [attr.data-lc-required]="required(item) ? '' : null" [style.--lc-field-span]="span(field)" [class.line]="flow() && (!field.width || field.width === 'full')" [class.full]="field.width === 'full'">
            @let inlineField = inline() && isInlineType(field);
            @let inlineToggle = inline() && isToggle(field);
            @if (!labelInControl(field)) {
              <nz-form-label [class.sr-only]="inlineField && field.display === 'heading'" [nzFor]="id + item.key" [id]="id + item.key + '-label'" [nzRequired]="required(item)" [nzTooltipTitle]="field.tooltip ? runtime().text(field.tooltip, fieldScope()) : undefined" [nzTooltipIcon]="'question-circle'">{{ item.label ?? (runtime().text(field.label, fieldScope()) || field.name) }}</nz-form-label>
            }
            @let problem = shown(item);
            <nz-form-control
              [nzValidateStatus]="field.type === 'repeater' ? '' : problem.error ? 'error' : problem.pending ? 'validating' : problem.warning ? 'warning' : ''"
              [nzHasFeedback]="!!problem.pending"
              [nzErrorTip]="problem.error ?? undefined"
              [nzWarningTip]="problem.warning ?? undefined"
            >
              @if (inlineField && !open) {
                @let locked = readOnly(field);
                @let value = valueOf(item);
                <div
                  class="view"
                  [id]="id + item.key + '-view'"
                  [class.editable]="!locked"
                  [class.heading]="field.display === 'heading'"
                  [class.text]="field.type !== 'richtext'"
                  [attr.role]="locked ? null : 'button'"
                  [attr.tabindex]="locked ? null : 0"
                  [attr.aria-labelledby]="locked ? null : id + item.key + '-label ' + id + item.key + '-view'"
                  [attr.title]="locked ? null : i18n.t('lc.inline.edit', { label: item.label ?? (runtime().text(field.label, fieldScope()) || field.name) })"
                  (click)="locked ? null : edit(item)"
                  (keydown.enter)="locked ? null : edit(item, $event)"
                  (keydown.space)="locked ? null : edit(item, $event)"
                >
                  @if (isEmptyValue(value)) {
                    <span class="empty">{{ locked ? '—' : field.emptyText ? runtime().text(field.emptyText, fieldScope()) : i18n.t('lc.inline.empty') }}</span>
                  } @else if (field.type === 'richtext') {
                    <lc-markdown [source]="$any(value)" />
                  } @else if (field.type === 'lookup') {
                    <lc-lookup [textOnly]="true" [field]="field" [runtime]="runtime()" [scope]="fieldScope()" [value]="value" />
                  } @else {
                    {{ shownText(item, value) }}
                  }
                </div>
              } @else if (lost) {
                <div class="draft-notice" role="group" [attr.aria-labelledby]="id + item.key + '-label'" (keydown.escape)="cancel(item)">
                  <div role="alert">{{ i18n.t('lc.drafts.lost') }}</div>
                  <div class="draft-value" tabindex="0" role="group" [attr.aria-label]="i18n.t('lc.drafts.yours')">
                    @let typedValue = valueOf(item);
                    @if (field.type === 'lookup' && !isEmptyValue(typedValue)) {
                      <lc-lookup [textOnly]="true" [field]="field" [runtime]="runtime()" [scope]="fieldScope()" [value]="typedValue" />
                    } @else {{{ isEmptyValue(typedValue) ? i18n.t('lc.drafts.empty') : field.type === 'richtext' ? typedValue : shownText(item, typedValue) }}}
                  </div>
                  <div class="editor-actions">
                    <button nz-button nzSize="small" type="button" [id]="id + item.key + '-discard'" (click)="cancel(item)">{{ i18n.t('lc.drafts.discard') }}</button>
                  </div>
                </div>
              } @else {
              @let blocked = isBlocked(item);
              @let choose = open && !blocked && toChoose(item);
              <div [class.heading-editor]="inlineField && field.display === 'heading'" (keydown)="inlineField ? editorKey($event, item) : null" (focusout)="reportChange(item)">
              <lc-field-control
                [field]="field"
                [runtime]="runtime()"
                [scope]="fieldScope()"
                [value]="valueOf(item)"
                [disabled]="readOnly(field) || ((inlineField || inlineToggle) && blocked)"
                [openOnStart]="inlineField && confirmsOnPick(field)"
                [inputId]="id + item.key"
                [labelId]="id + item.key + '-label'"
                [labelText]="item.label"
                [optionLabels]="item.optionLabels"
                [invalid]="!!problem.error"
                [submitted]="submitted()"
                [summary]="problem.error ?? problem.warning"
                [cellErrors]="cellErrors()[item.key] ?? {}"
                [personal]="personal()"
                [remote]="remote()"
                [commitOn]="field.onChange && !(inlineField && drafts()) ? 'change' : 'input'"
                (valueChange)="inlineToggle ? toggle(item, $event) : inlineField ? changed(item, $event) : typed(item, $event)"
              />
              @if (inlineField) {
                @if (isMultiLine(field)) {
                  <div class="editor-actions">
                    <button nz-button nzType="primary" type="button" [nzLoading]="blocked" [disabled]="choose" (click)="save(item)">{{ i18n.t('lc.inline.save') }}</button>
                    <button nz-button type="button" [disabled]="blocked" (click)="cancel(item)">{{ i18n.t('lc.cancel') }}</button>
                  </div>
                } @else {
                  <div class="editor-actions icons">
                    @if (!confirmsOnPick(field) || (drafts() && !blocked && hasDraft(item))) {
                      <button nz-button nzSize="small" type="button" [nzLoading]="blocked" [disabled]="choose" [attr.aria-label]="i18n.t('lc.confirm')" (click)="save(item)">
                        @if (!blocked) {
                          <lc-icon name="check" />
                        }
                      </button>
                    }
                    <button nz-button nzSize="small" type="button" [disabled]="blocked" [attr.aria-label]="i18n.t('lc.cancel')" (click)="cancel(item)"><lc-icon name="close" /></button>
                  </div>
                }
                @if (choose) {
                  @let saved = savedValue(item);
                  @let long = isLong(saved);
                  <div class="draft-notice" role="group" [attr.aria-labelledby]="id + item.key + '-label'">
                    <!-- Read out as it appears; a long value is left out of it and can be reached with the keyboard. -->
                    <div [attr.role]="long ? null : 'alert'">
                      <div [attr.role]="long ? 'alert' : null">{{ i18n.t('lc.drafts.changed') }}</div>
                      <div class="draft-value" [class.formatted]="field.type === 'richtext'" [attr.tabindex]="long ? 0 : null" [attr.role]="long ? 'group' : null" [attr.aria-label]="long ? i18n.t('lc.drafts.saved') : null">
                        @if (isEmptyValue(saved)) {
                          <span class="empty">{{ i18n.t('lc.drafts.empty') }}</span>
                        } @else if (field.type === 'richtext') {
                          <lc-markdown [source]="$any(saved)" />
                        } @else if (field.type === 'lookup') {
                          <lc-lookup [textOnly]="true" [field]="field" [runtime]="runtime()" [scope]="fieldScope()" [value]="saved" />
                        } @else {{{ shownText(item, saved) }}}
                      </div>
                    </div>
                    <div class="editor-actions">
                      <button nz-button nzSize="small" type="button" (click)="keepMine(item)">{{ i18n.t('lc.drafts.keep') }}</button>
                      <button nz-button nzSize="small" type="button" (click)="cancel(item)">{{ i18n.t('lc.drafts.use') }}</button>
                    </div>
                  </div>
                }
              }
              </div>
              }
              @if (field.actions?.length && !open) {
                @let actionScope = fieldActionScope(item);
                <div class="field-actions" role="group" [attr.aria-labelledby]="labelInControl(field) ? null : id + item.key + '-label'">
                  @for (action of field.actions; track $index) {
                    @if (runtime().isVisible(action, actionScope)) {
                      <button
                        nz-button
                        nzType="link"
                        nzSize="small"
                        type="button"
                        [attr.title]="action.tooltip ? runtime().text(action.tooltip, actionScope) : null"
                        [disabled]="isBlocked(item) || fieldsLoading() || (action.onClick ? false : readOnly(field)) || !runtime().isEnabled(action, actionScope)"
                        (click)="runFieldAction(item, action)"
                      >
                        @if (action.icon) {
                          <lc-icon [name]="action.icon" />
                        }
                        {{ runtime().text(action.label, actionScope) }}
                      </button>
                    }
                  }
                </div>
              }
            </nz-form-control>
          </nz-form-item>
        }
      }
      <div class="actions">
        @for (action of node().actions ?? []; track $index) {
          @if (runtime().isVisible(action, fieldScope())) {
            <span nz-tooltip [nzTooltipTitle]="action.tooltip ? runtime().text(action.tooltip, fieldScope()) : null">
              <button nz-button nzType="primary" type="button" [nzLoading]="busy()" [disabled]="busy() || saving().size > 0 || fieldsLoading() || !runtime().isEnabled(action, fieldScope())" (click)="run(action)">
                @if (action.icon && !busy()) {
                  <lc-icon [name]="action.icon" />
                }
                {{ runtime().text(action.label, fieldScope()) }}
              </button>
            </span>
          }
        }
        @if (cancelLabel(); as cancel) {
          <button nz-button type="button" [disabled]="busy()" (click)="cancelled.emit()">{{ cancel }}</button>
        }
      </div>
    </form>
    </lc-busy>
  `,
})
export class FormComponent {
  /** A checkbox and a drop zone draw their label themselves. */
  protected readonly labelInControl = labelInControl;
  protected readonly isInlineType = isInlineType;
  protected readonly isMultiLine = isMultiLine;
  protected readonly confirmsOnPick = confirmsOnPick;
  protected readonly isToggle = isToggle;
  protected readonly isEmptyValue = isEmptyValue;
  readonly node = input.required<FormNode>();
  readonly runtime = input.required<ScreenRuntime>();
  readonly scope = input<Scope>({});
  /** If present, a button that cancels appears next to the actions (used by form windows). */
  readonly cancelLabel = input<string | null>(null);
  /** After an action: true if the steps succeeded. Not emitted if validation blocks the submit. */
  readonly completed = output<boolean>();
  readonly cancelled = output<void>();

  protected readonly i18n = inject(I18n);

  protected readonly id = nextId('lc-form') + '-';

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /**
   * After every render: the control of a required field says so (aria-required), and the control of a field with a
   * message (error or warning) points to it (aria-describedby), keeping any description of its own. The controls are drawn
   * by several components (inputs, selects, pickers): they are found by the id given to them. An attribute is written
   * only when it changes: some controls watch their own DOM, and a write would render them again.
   */
  private readonly ariaLinks = afterEveryRender(() => {
    const set = (element: HTMLElement, name: string, value: string | null): void => {
      if (element.getAttribute(name) === value) return;
      if (value === null) element.removeAttribute(name);
      else element.setAttribute(name, value);
    };
    for (const item of this.host.querySelectorAll<HTMLElement>('nz-form-item[data-lc-input]')) {
      const id = item.dataset['lcInput']!;
      const control = item.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
      if (!control) continue;
      set(control, 'aria-required', item.hasAttribute('data-lc-required') ? 'true' : null);
      const message = item.querySelector<HTMLElement>('.ant-form-item-explain-error, .ant-form-item-explain-warning');
      const own = (control.getAttribute('aria-describedby') ?? '').split(' ').filter((ref) => ref && ref !== id + '-message');
      if (message) set(message, 'id', id + '-message');
      const refs = message ? [...own, id + '-message'] : own;
      set(control, 'aria-describedby', refs.length ? refs.join(' ') : null);
    }
  });
  protected readonly values = signal<Record<string, unknown>>({});
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);

  /** Inline editing: the values as text, one field at a time opened (more than one with `drafts`). */
  protected readonly inline = computed(() => this.node().edit === 'inline');
  /** The unsaved text of an inline form is kept: when another field opens, and when the source is read again. */
  protected readonly drafts = computed(() => this.inline() && this.node().drafts === true);
  /** The fields being edited inline, by their key: one at most, without `drafts`. */
  private readonly editors = signal<Readonly<Record<string, OpenField>>>({});
  /** With `drafts`: keys of the fields being saved; the others can be used meanwhile. */
  protected readonly saving = signal<ReadonlySet<string>>(new Set());
  /** With `drafts`: fields whose `onChange` steps have not seen the last text typed; they run when it loses the focus. */
  private readonly unreported = new Set<string>();
  /** With `drafts`: where the values come from (screen and request), to tell a reload from another record. */
  private origin: { readonly runtime: ScreenRuntime; readonly request: string | null } | null = null;

  /** The form contains repeatable rows. */
  protected readonly hasRows = computed(() => this.node().fields.some((f) => f.type === 'repeater'));

  /** Fields one after the other by their width, instead of the grid. */
  protected readonly flow = computed(() => this.node().layout === 'flow');

  /** Columns of the grid (from 1 to 4). */
  protected readonly columns = computed(() => Math.min(4, Math.max(1, this.node().columns ?? 1)));

  /**
   * The data of the form's source. A computed of its own: the state of the screen's sources changes with every call and
   * lookup, and only new data of this source may replace what the user is typing.
   */
  private readonly sourceData = computed(() => {
    const source = this.node().source;
    return source ? this.runtime().source(source).data : null;
  });
  /** The data source of the fields that are data (`fieldsFrom`). */
  private readonly fieldsSource = computed(() => {
    const from = this.node().fieldsFrom;
    return from ? this.runtime().source(from.source) : null;
  });
  protected readonly fieldsLoading = computed(() => this.fieldsSource()?.status === 'loading');
  protected readonly fieldsFailure = computed(() => (this.fieldsSource()?.status === 'error' ? (this.fieldsSource()?.error ?? null) : null));
  /** The fields of the screen, then those of the data source. */
  protected readonly items = computed<FormItem[]>(() => {
    const node = this.node();
    const own = screenItems(node.fields);
    if (!node.fieldsFrom) return own;
    return [...own, ...dataItems(rowsOf(this.fieldsSource()?.data), node.fieldsFrom, new Set(node.fields.map((f) => f.name)))];
  });

  /** The fields drawn: those of the form, and those a reload took away while they had unsaved text, at their place. */
  protected readonly shownItems = computed<FormItem[]>(() => {
    const items = this.items();
    const gone = Object.values(this.editors()).filter((open) => !items.some((i) => i.key === open.item.key));
    if (!gone.length) return items;
    const out = [...items];
    for (const open of gone) out.splice(Math.min(open.index, out.length), 0, open.item);
    return out;
  });

  /** Columns taken by a field, never more than those of the grid. */
  protected span(field: FieldDefinition): number {
    return Math.min(this.columns(), Math.max(1, field.span ?? 1));
  }

  protected readonly fieldScope = computed<Scope>(() => ({
    ...this.scope(),
    form: this.values(),
    formFields: ownValues(this.values(), this.items(), this.node().fieldsFrom?.into),
  }));

  /** Rules of the form across fields, by the field they check. */
  private readonly crossRules = computed(() => formRules(this.node().validation));
  /** Remote checks of the fields, one set per runtime. */
  protected readonly remote = computed(() => new RemoteChecks(this.runtime()));
  private readonly env = computed(() => validationEnv(this.runtime(), this.i18n, this.fieldScope(), this.values(), this.node().fields, this.remote()));
  /** Values of the text fields, which a password should not contain. */
  protected readonly personal = computed(() => personalValues(this.node().fields, this.values()));
  /** Messages of the field errors returned by the service, by field, and by cell (`row/column`) for repeaters. */
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly cellErrors = signal<Record<string, Record<string, string>>>({});

  constructor() {
    inject(DestroyRef).onDestroy(() => this.remote().destroy());
    // Initial values declared in the form (once), then those of the data source when it arrives.
    effect(() => {
      const initial = this.node().initial;
      untracked(() => this.values.set(this.normalize({ ...this.empty(), ...((initial ? this.runtime().resolveValue(initial, this.scope()) : {}) as Record<string, unknown>) })));
    });
    effect(() => {
      const data = this.sourceData();
      if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
        untracked(() => this.load(this.normalize({ ...this.empty(), ...(data as Record<string, unknown>) })));
      }
    });
    // With `drafts`, a field open that can no longer be changed: without unsaved text it closes, with it the text stays.
    effect(() => {
      if (!this.drafts()) return;
      for (const open of Object.values(this.editors())) {
        if (!this.isLost(open.item)) continue;
        if (!this.hasDraft(open.item)) untracked(() => this.close(open.item));
        else if (this.hasFocus(open.item)) this.focusAfterRender(this.id + open.item.key + '-discard');
      }
    });
    // The `focus` step can reach a field of a form with an id.
    effect((onCleanup) => {
      const id = this.node().id;
      if (id) onCleanup(this.runtime().registerFieldFocus(id, (name) => untracked(() => this.focusField(name))));
    });
    // The `set` step can write its fields from anywhere on the screen with its id.
    effect((onCleanup) => {
      const id = this.node().id;
      if (id) onCleanup(this.runtime().registerForm(id, this.fields));
    });
    // The data source of the fields that are data reads the values of the form.
    effect((onCleanup) => {
      const source = this.node().fieldsFrom?.source;
      if (source) onCleanup(this.runtime().provideFormValues(source, () => this.values()));
    });
  }

  /**
   * The values of the source. With `drafts` the fields with unsaved text keep it and only learn the value saved now; a
   * text equal to it is no longer unsaved, and its editor closes. The answer to another request is another record: the
   * text typed for the one before does not belong to it.
   */
  private load(next: Record<string, unknown>): void {
    if (!this.drafts()) {
      this.values.set(next);
      return;
    }
    const origin = { runtime: this.runtime(), request: this.runtime().loadedRequest(this.node().source!) };
    const before = this.origin;
    this.origin = origin;
    if (before && (before.runtime !== origin.runtime || before.request !== origin.request)) {
      this.editors.set({});
      this.unreported.clear();
      this.serverErrors.set({});
      this.values.set(next);
      return;
    }
    const into = this.node().fieldsFrom?.into;
    const editors: Record<string, OpenField> = {};
    let values = next;
    for (const [key, open] of Object.entries(this.editors())) {
      const typed = this.valueOf(open.item);
      const saved = itemValue(next, open.item, into);
      if (this.saving().has(key)) {
        // Its save is in progress: what it finds here is decided at its end.
        values = withItemValue(values, open.item, into, typed);
        editors[key] = { ...open, saved };
      } else if (!isUnsaved(open, typed)) {
        editors[key] = { ...open, base: saved, saved };
      } else if (sameValue(typed, saved)) {
        this.unreported.delete(key);
        if (this.hasFocus(open.item)) this.focusAfterRender(this.id + key + '-view');
      } else {
        values = withItemValue(values, open.item, into, typed);
        editors[key] = { ...open, saved };
      }
    }
    this.editors.set(editors);
    this.values.set(values);
  }

  /** The editor of an inline field is open. */
  protected isOpen(item: FormItem): boolean {
    return item.key in this.editors();
  }

  /** The value of an open field that is saved now. */
  protected savedValue(item: FormItem): unknown {
    return this.editors()[item.key]?.saved;
  }

  /** An open field holds something not saved. */
  protected hasDraft(item: FormItem): boolean {
    const open = this.editors()[item.key];
    return !!open && isUnsaved(open, this.valueOf(item));
  }

  /** With `drafts`: the saved value changed under the text, and the user has not said which one stays. */
  protected toChoose(item: FormItem): boolean {
    const open = this.editors()[item.key];
    return this.drafts() && !!open && mustChoose(open, this.valueOf(item));
  }

  /** What the fields would see if nothing were being typed: the values with the saved ones of the open fields. */
  private readonly savedScope = computed<Scope>(() => {
    const into = this.node().fieldsFrom?.into;
    const form = Object.values(this.editors()).reduce((values, open) => withItemValue(values, open.item, into, open.saved), this.values());
    return { ...this.scope(), form, formFields: ownValues(form, this.items(), into) };
  });

  /**
   * With `drafts`: an open field is no longer on the form, or can no longer be changed. It depends on the saved values: a
   * status that locks its own field once closed can still be saved as closed.
   */
  protected isLost(item: FormItem): boolean {
    if (!this.drafts() || !isInlineType(item.field) || !this.isOpen(item) || this.isBlocked(item) || this.fieldsLoading()) return false;
    const now = this.items().find((i) => i.key === item.key);
    return !now || !this.runtime().isVisible(now.field, this.savedScope()) || this.runtime().isReadOnly(now.field, this.savedScope());
  }

  /** A save in progress blocks the whole form, with `drafts` only the field being saved. */
  protected isBlocked(item: FormItem): boolean {
    return this.busy() || this.saving().has(item.key);
  }

  private block(item: FormItem, on: boolean): void {
    if (!this.drafts()) {
      this.busy.set(on);
      return;
    }
    this.saving.update((keys) => {
      const next = new Set(keys);
      if (on) next.add(item.key);
      else next.delete(item.key);
      return next;
    });
  }

  /** A value too long to be read out with its notice. */
  protected isLong(value: unknown): boolean {
    return typeof value === 'string' && (value.length > 200 || value.split('\n').length > 4);
  }

  /** The notice of a changed value: the text stays, and can be saved over the value now shown. */
  protected keepMine(item: FormItem): void {
    this.editors.update((all) => (all[item.key] ? { ...all, [item.key]: { ...all[item.key], base: all[item.key].saved } } : all));
    this.focusAfterRender(this.id + item.key);
  }

  /** The fields of the form for the `set` step: its values, and a write as if the user had typed the value. */
  private readonly fields: FormFields = {
    values: () => untracked(() => this.values()),
    write: (key, value) => untracked(() => this.write(key, value)),
  };

  /** What the steps of the form know of it: where the field errors of a call go, and which form `form.<field>` writes. */
  private readonly stepOptions: StepOptions = { onFieldErrors: (errors) => this.placeServerErrors(errors), form: this.fields };

  /**
   * A `set` step on a field: it takes the value as typed, without saving. In an inline form the editor of the field opens
   * with the value (a checkbox or switch is saved at once, as a click); while another field is being saved (with `drafts`,
   * that field) the value is not written.
   */
  private write(key: string, value: unknown): boolean {
    const item = this.items().find((i) => i.key === key);
    if (!item) return false;
    if (this.inline() && isToggle(item.field)) {
      void this.toggle(item, value);
    } else if (this.inline() && isInlineType(item.field)) {
      if (!this.isOpen(item)) this.edit(item);
      if (this.isOpen(item) && !this.saving().has(item.key)) this.set(item, value);
    } else {
      this.set(item, value);
    }
    return true;
  }

  /** The `focus` step on a field: an inline field opens its editor, the others take the focus where they are. */
  private focusField(name: string): boolean {
    const item = this.items().find((i) => i.key === name || i.field.name === name);
    if (!item || !this.runtime().isVisible(item.field, this.fieldScope())) return false;
    const box = this.host.querySelector<HTMLElement>(`[data-lc-input="${CSS.escape(this.id + item.key)}"]`);
    if (!box) return false;
    box.scrollIntoView?.({ block: 'nearest' });
    if (this.inline() && isInlineType(item.field) && !this.readOnly(item.field) && !this.isOpen(item)) {
      this.edit(item);
      return true;
    }
    const target = box.querySelector<HTMLElement>(`[id="${CSS.escape(this.id + item.key)}"]`) ?? firstFocusable(box);
    target?.focus();
    return !!target;
  }

  /**
   * Every declared field exists in the values (null), and so does the object of the data fields: `form.field`
   * expressions do not fail before the data arrives.
   */
  private empty(): Record<string, unknown> {
    const into = this.node().fieldsFrom?.into;
    return { ...Object.fromEntries(this.node().fields.map((f) => [f.name, null])), ...(into ? { [into]: {} } : {}) };
  }

  /** Repeatable-rows fields start with at least `minRows` empty rows; the object of the data fields is an object. */
  private normalize(values: Record<string, unknown>): Record<string, unknown> {
    const out = { ...values };
    const into = this.node().fieldsFrom?.into;
    if (into && (out[into] === null || typeof out[into] !== 'object' || Array.isArray(out[into]))) out[into] = {};
    for (const field of this.node().fields) {
      if (field.type !== 'repeater') continue;
      const rows = repeaterRows(out[field.name]);
      while (rows.length < (field.minRows ?? 0)) {
        rows.push(Object.fromEntries((field.fields ?? []).map((f) => [f.name, f.type === 'checkbox' || f.type === 'switch' ? false : null])));
      }
      out[field.name] = rows;
    }
    return out;
  }

  protected readOnly(field: FieldDefinition): boolean {
    return this.runtime().isReadOnly(field, this.fieldScope());
  }

  protected valueOf(item: FormItem): unknown {
    return itemValue(this.values(), item, this.node().fieldsFrom?.into);
  }

  protected set(item: FormItem, raw: unknown): void {
    const field = item.field;
    // An emptied field that is not text (a number, a date, a choice) is null, as in the filter bar and the rows.
    const empty = emptyAsNull(field, raw);
    const value = field.type === 'number' && empty !== null && empty !== undefined ? Number(empty) : empty;
    this.values.update((current) => withItemValue(current, item, this.node().fieldsFrom?.into, value));
    // A field changed by the user is no longer the one the service rejected.
    if (item.key in this.serverErrors()) this.serverErrors.update(({ [item.key]: _, ...rest }) => rest);
    if (item.key in this.cellErrors()) this.cellErrors.update(({ [item.key]: _, ...rest }) => rest);
  }

  /** A change made by the user: the value, then the `onChange` steps of the field. */
  protected async typed(item: FormItem, raw: unknown): Promise<void> {
    this.set(item, raw);
    const steps = item.field.onChange;
    if (steps?.length) await runSteps(this.runtime(), steps, { ...this.fieldScope(), field: item.key, value: this.valueOf(item) }, this.stepOptions);
  }

  /** The rules of the form that concern an item: they name only the fields of the screen. */
  private rulesOf(item: FormItem): readonly CompiledRule[] | undefined {
    return item.label === null ? this.crossRules().get(item.field.name) : undefined;
  }

  /** The asterisk of the label: required, or required now by a conditional rule. */
  protected required(item: FormItem): boolean {
    return isRequired(item.field, this.env(), this.rulesOf(item));
  }

  /**
   * Error or warning of the field: after the first submit attempt; a remote check (running or done) as soon as it is
   * known; an error of the service until the field changes.
   */
  protected shown(item: FormItem): FieldCheck {
    const server = this.serverErrors()[item.key];
    if (server) return { error: server, warning: null };
    const check = this.check(item);
    const after = this.submitted() || !!this.editors()[item.key]?.tried;
    return after || check.pending || check.remote ? check : NO_PROBLEM;
  }

  private check(item: FormItem): FieldCheck {
    return checkValue(item.field, this.valueOf(item), this.env(), this.rulesOf(item));
  }

  /** The values with the `transform` of every field applied, the data fields included. */
  private transformed(values: Record<string, unknown>): Record<string, unknown> {
    const into = this.node().fieldsFrom?.into;
    return this.items().reduce((out, item) => {
      const value = itemValue(out, item, into);
      return value === undefined ? out : withItemValue(out, item, into, transformValue(item.field, value));
    }, values);
  }

  /**
   * Places the field errors of the service on the fields (and the cells of repeaters); returns how many it placed. A
   * path is placed only when it ends exactly on a visible field (`/email`), on a data field kept in `into`
   * (`/custom/customer`) or on a cell of a row that exists (`/lines/0/code`); any other path, deeper or unknown, is
   * left to the default message. With `errorPath` the values of the form sit below that path in the body (`/order`):
   * only the paths below it are read, without it. The errors already shown go away, except when `keep` says that other
   * fields are being saved on their own.
   */
  private placeServerErrors(errors: readonly FieldError[], keep = false): number {
    const fields: Record<string, string> = {};
    const cells: Record<string, Record<string, string>> = {};
    const into = this.node().fieldsFrom?.into;
    const prefix = this.node().errorPath ?? '';
    let placed = 0;
    for (const { path, code, params } of errors) {
      if (!path.startsWith(`${prefix}/`)) continue;
      const segments = pointerSegments(path.slice(prefix.length));
      const inData = into !== undefined && segments[0] === into && segments.length === 2;
      const [name, row, column, ...rest] = inData ? [`${into}.${segments[1]}`] : segments;
      const item = this.items().find((i) => i.key === name);
      if (!item || rest.length || !this.runtime().isVisible(item.field, this.fieldScope())) continue;
      const message = codeMessage(this.i18n, code, params);
      if (row === undefined) {
        fields[name] = message;
      } else if (item.field.type === 'repeater' && column !== undefined && this.isCell(item, row, column)) {
        cells[name] = { ...cells[name], [`${row}/${column}`]: message };
      } else {
        continue;
      }
      placed++;
    }
    this.serverErrors.update((shown) => (keep ? { ...shown, ...fields } : fields));
    this.cellErrors.update((shown) => (keep ? { ...shown, ...cells } : cells));
    return placed;
  }

  /** Whether `row` and `column` name a cell drawn by the repeater: a row that exists, a field of its rows. */
  private isCell(item: FormItem, row: string, column: string): boolean {
    return /^(0|[1-9]\d*)$/.test(row) && Number(row) < repeaterRows(this.valueOf(item)).length && (item.field.fields ?? []).some((f) => f.name === column);
  }

  /** Text of a value in the read view of an inline form. */
  protected shownText(item: FormItem, value: unknown): string {
    const labels = { yes: this.i18n.t('lc.yes'), no: this.i18n.t('lc.no'), translate: (key: string, fallback: string) => this.i18n.t(key, {}, fallback) };
    return inlineText(item.field, value, this.i18n.intlLocale(), labels, item.optionLabels);
  }

  /**
   * Opens the editor of a field and moves the focus into it. The one already open closes, unchanged; with `drafts` only
   * if it holds nothing to save.
   */
  protected edit(item: FormItem, event?: Event): void {
    event?.preventDefault();
    if (this.isBlocked(item)) return;
    for (const { item: other } of Object.values(this.editors())) {
      if (!this.drafts() || (!this.saving().has(other.key) && !this.hasDraft(other))) this.restore(other);
    }
    this.open(item);
    this.focusAfterRender(this.id + item.key);
  }

  private open(item: FormItem): void {
    const value = this.valueOf(item);
    const index = this.items().findIndex((i) => i.key === item.key);
    this.editors.update((all) => ({ ...all, [item.key]: { item, index, base: value, saved: value, tried: false } }));
  }

  private close(item: FormItem): void {
    this.unreported.delete(item.key);
    this.editors.update(({ [item.key]: _, ...rest }) => rest);
  }

  /** Keys of an open editor: Escape cancels; Enter confirms a single-line field, Ctrl+Enter (or ⌘+Enter) a multi-line one. */
  protected editorKey(event: KeyboardEvent, item: FormItem): void {
    if (event.key === 'Escape') {
      // With its list of options or its calendar open, Escape closes only that.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('.ant-select-open') || ((item.field.type === 'date' || item.field.type === 'datetime') && target?.ownerDocument.querySelector('.ant-picker-dropdown'))) return;
      event.preventDefault();
      event.stopPropagation();
      this.cancel(item);
      return;
    }
    if (event.key !== 'Enter' || event.defaultPrevented) return;
    // A single line confirms with Enter only from its text box: in a list of options Enter chooses.
    const textBox = event.target instanceof HTMLInputElement && (item.field.type === 'text' || item.field.type === 'number');
    if (isMultiLine(item.field) ? event.ctrlKey || event.metaKey : textBox) {
      event.preventDefault();
      // A text box applies its transform when it changes: done before saving.
      if (event.target instanceof HTMLInputElement) event.target.dispatchEvent(new Event('change'));
      void this.save(item);
    }
  }

  /**
   * A change in the editor of an inline field. A select or a lookup confirms at once (clearing it confirms null). A
   * change that arrives when the editor is closed is ignored: a text box removed after Escape still reports its text when
   * it loses the focus, and must not overwrite the value put back.
   */
  protected changed(item: FormItem, value: unknown): void {
    if (!this.isOpen(item)) return;
    // With `drafts` the form knows a text at every key, so that a reload keeps it: its steps wait for the end of the change.
    if (this.drafts() && item.field.onChange && TYPED.has(item.field.type)) {
      this.set(item, value);
      this.unreported.add(item.key);
      return;
    }
    void this.typed(item, value);
    if (confirmsOnPick(item.field)) void this.save(item);
  }

  /** The end of a change of text with `drafts`: the `onChange` steps of the field, once. */
  protected reportChange(item: FormItem): void {
    if (this.unreported.delete(item.key)) void this.typed(item, this.valueOf(item));
  }

  /**
   * A checkbox or switch of an inline form, or the value of an action under a field: the change is saved at once and goes
   * back if the checks or the steps fail.
   */
  protected async toggle(item: FormItem, value: unknown): Promise<void> {
    if (this.isBlocked(item)) return;
    if (!this.drafts()) for (const { item: other } of Object.values(this.editors())) this.restore(other);
    this.open(item);
    await this.typed(item, value);
    await this.save(item);
    if (this.isOpen(item)) this.restore(item);
  }

  protected cancel(item: FormItem): void {
    if (this.isBlocked(item)) return;
    this.restore(item);
    this.focusAfterRender(this.id + item.key + '-view');
  }

  /** Closes the editor of a field with its saved value: the one it had when it was opened or, with `drafts`, the one of now. */
  private restore(item: FormItem): void {
    this.values.update((current) => withItemValue(current, item, this.node().fieldsFrom?.into, this.savedValue(item)));
    if (item.key in this.serverErrors()) this.serverErrors.update(({ [item.key]: _, ...rest }) => rest);
    this.close(item);
  }

  /** Confirms an inline field: its checks, then `onSave` with `field` and `value`; the editor closes if they succeed. */
  protected async save(item: FormItem): Promise<void> {
    if (this.isBlocked(item) || !this.isOpen(item) || this.toChoose(item) || this.isLost(item)) return;
    this.reportChange(item);
    const drafts = this.drafts();
    const into = this.node().fieldsFrom?.into;
    this.editors.update((all) => ({ ...all, [item.key]: { ...all[item.key], tried: true } }));
    this.serverErrors.update(({ [item.key]: _, ...rest }) => (drafts ? rest : {}));
    this.values.update((values) => {
      const value = itemValue(values, item, into);
      return value === undefined ? values : withItemValue(values, item, into, emptyAsNull(item.field, transformValue(item.field, value)));
    });
    this.block(item, true);
    try {
      let check = this.check(item);
      for (let round = 0; round < 3 && check.pending; round++) {
        await this.remote().settle();
        check = this.check(item);
      }
      // A reload during the remote checks may have changed the saved value, or brought another record.
      if (check.error !== null || check.pending || !this.isOpen(item) || this.toChoose(item)) return;
      const value = this.valueOf(item);
      const steps = this.node().onSave;
      if (steps?.length && this.hasDraft(item)) {
        const options: StepOptions = drafts ? { ...this.stepOptions, onFieldErrors: (errors) => this.placeServerErrors(errors, true) } : this.stepOptions;
        const ok = await runSteps(this.runtime(), steps, { ...this.fieldScope(), field: item.key, value }, options);
        if (!this.isOpen(item)) return;
        // After a refused save, a reload may have brought the very same value: there is nothing left to save.
        if (!ok && !(drafts && !this.hasDraft(item))) return;
      }
      // The user may be typing in another field by now: the focus comes back only if it was here.
      const back = !drafts || this.hasFocus(item) || this.host.ownerDocument.activeElement === this.host.ownerDocument.body;
      // A reload during the save has the last word on the value: the service may have written it in its own way.
      if (this.toChoose(item)) this.restore(item);
      else this.close(item);
      if (back) this.focusAfterRender(this.id + item.key + '-view');
    } finally {
      this.block(item, false);
    }
  }

  /** The focus is in the field: its editor, its buttons, its notice. */
  private hasFocus(item: FormItem): boolean {
    return !!this.host.ownerDocument.activeElement?.closest(`[data-lc-input="${CSS.escape(this.id + item.key)}"]`);
  }

  private focusAfterRender(id: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`)?.focus(), { injector: this.injector });
  }

  /** What the expressions of the actions under a field see: the form, the name of the field and its value. */
  protected fieldActionScope(item: FormItem): Scope {
    return { ...this.fieldScope(), field: item.key, value: this.valueOf(item) };
  }

  /**
   * An action under a field: `value` goes into the field, as if the user had chosen it (in an inline form it is saved at
   * once, through `onSave`); `onClick` runs its steps.
   */
  protected async runFieldAction(item: FormItem, action: FieldActionDefinition): Promise<void> {
    if (this.isBlocked(item)) return;
    const scope = this.fieldActionScope(item);
    if (!action.onClick) {
      const value = this.runtime().resolveValue(action.value, scope);
      if (this.inline()) await this.toggle(item, value);
      else await this.typed(item, value);
      return;
    }
    this.block(item, true);
    try {
      await runSteps(this.runtime(), action.onClick, scope, this.stepOptions);
    } finally {
      this.block(item, false);
    }
  }

  protected async run(action: ActionDefinition): Promise<void> {
    if (this.busy() || this.saving().size || this.fieldsLoading()) return;
    this.submitted.set(true);
    this.serverErrors.set({});
    this.cellErrors.set({});
    // The steps receive the values as they are checked: after `transform` (usually already applied when leaving the field).
    this.values.update((values) => this.transformed(values));
    this.busy.set(true);
    try {
      // The remote checks still waiting for their pause start now, and the form waits for their outcome (a value changed
      // just before the click is scheduled by the check itself: one more round).
      const visible = this.items().filter((i) => this.runtime().isVisible(i.field, this.fieldScope()));
      let checks = visible.map((f) => this.check(f));
      for (let round = 0; round < 3 && checks.some((c) => c.pending); round++) {
        await this.remote().settle();
        checks = visible.map((f) => this.check(f));
      }
      if (checks.some((c) => c.error !== null || c.pending)) return;
      this.completed.emit(await runSteps(this.runtime(), action.onClick, this.fieldScope(), this.stepOptions));
    } finally {
      this.busy.set(false);
    }
  }
}
