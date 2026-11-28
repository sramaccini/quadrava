import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n, inputHints, passwordStrength, resolveDateLimit, transformValue, valueTranslationKey, type RemoteChecks, type ScreenRuntime, type Scope } from 'core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import type { FieldDefinition, FieldWidth } from 'schema';
import { FileFieldComponent } from './file-field.component';
import { IconComponent } from './icon.component';
import { LookupComponent } from './lookup.component';
import { TagsFieldComponent } from './tags-field.component';
import { RepeaterComponent } from './repeater.component';
import { RichTextEditorComponent } from './rich-text-editor.component';
import { SuggestInputComponent } from './suggest-input.component';
import { parseIsoDate, parseIsoDateTime, parseIsoInstant, toIsoDate, toIsoDateTime, toIsoInstant } from './shared';

/** Sizes of an input (`width`), changed by the theme with `--lc-field-width-xs` … `-l`. */
const FIELD_WIDTHS: Record<Exclude<FieldWidth, 'full'>, string> = { xs: '6rem', s: '10rem', m: '18rem', l: '28rem' };

/**
 * The control of a field (without label or error message, which stay with the host): used by the form, the
 * `input` component and the filter bar. It emits the value as it comes from the control; conversions (numbers)
 * are up to the host. In the `filter` variant empty means «all»: `placeholder` text, one extra choice
 * in the radio buttons, and checkboxes or switches turned off emit `null` (no filter) instead of `false`.
 * The validation of the field shows here too: the keyboard and autocomplete of its format, the limits of numbers
 * (`min`, `max`, `step`) and of dates (days out of `minDate` / `maxDate` cannot be chosen); its `transform` is applied
 * when leaving the field. A password field has a button that shows its text and, for a new password, a strength meter
 * (segments and text, announced politely); the estimate never sends the password anywhere. A text field with `suggest`
 * proposes words from a data source while typing (`lc-suggest-input`). A value of a select, multiselect or radio
 * field that is not among its options (a status added by the service) is shown as it is, as one more option. With `width` the control takes one of the sizes
 * of the theme, never more than the room it has.
 */
@Component({
  selector: 'lc-field-control',
  imports: [FormsModule, LookupComponent, FileFieldComponent, IconComponent, RepeaterComponent, RichTextEditorComponent, SuggestInputComponent, TagsFieldComponent, NzButtonModule, NzInputModule, NzSelectModule, NzCheckboxModule, NzDatePickerModule, NzRadioModule, NzSwitchModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.sized]': '!!width()', '[style.--lc-field-width]': 'width()' },
  styles: `
    :host { display: block; }
    :host(.sized) { width: var(--lc-field-width); max-width: 100%; }
    /*
     * A field that cannot be changed (readOnlyIf) is read only, not unavailable: NG-ZORRO draws it disabled, with its
     * value in a pale grey (about 1.6:1). The value keeps the colour of the text (WCAG 1.4.3); the grey background and the
     * cursor still say it cannot be changed. The selectors match the specificity of NG-ZORRO's.
     */
    :host ::ng-deep .ant-select.ant-select-disabled .ant-select-selector,
    :host ::ng-deep .ant-select.ant-select-disabled .ant-select-selection-item,
    :host ::ng-deep .ant-select.ant-select-disabled .ant-select-selection-item-content,
    :host ::ng-deep .ant-picker.ant-picker-disabled .ant-picker-input > input[disabled],
    :host ::ng-deep .ant-radio-wrapper.ant-radio-wrapper-disabled span,
    :host ::ng-deep .ant-radio-button-wrapper.ant-radio-button-wrapper-disabled,
    :host ::ng-deep .ant-checkbox-wrapper.ant-checkbox-wrapper-disabled span,
    :host ::ng-deep .ant-input.ant-input-disabled,
    :host ::ng-deep .ant-input[disabled],
    :host ::ng-deep .ant-input-number.ant-input-number-disabled input {
      color: var(--lc-color-on-surface, rgba(0, 0, 0, 0.88));
      -webkit-text-fill-color: currentColor;
    }
    :host ::ng-deep .ant-select.ant-select-disabled .ant-select-selection-placeholder { color: var(--lc-color-muted, #5d6b7a); }
    nz-select, nz-date-picker { width: 100%; }
    .password { position: relative; }
    .password input { padding-right: 40px; }
    .password .reveal { position: absolute; right: 2px; top: 50%; transform: translateY(-50%); }
    .strength { margin-top: 6px; }
    .bars { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
    .bars span { height: 4px; border-radius: 2px; background: var(--lc-color-border, #d9d9d9); }
    .bars[data-score='0'] span.on, .bars[data-score='1'] span.on { background: var(--lc-color-danger, #c62828); }
    .bars[data-score='2'] span.on { background: var(--lc-color-warning, #ad6800); }
    .bars[data-score='3'] span.on, .bars[data-score='4'] span.on { background: var(--lc-color-success, #2e7d32); }
    .level, .advice { margin: 4px 0 0; font-size: 12px; color: var(--lc-color-muted, #5d6b7a); }
  `,
  template: `
    @let f = field();
    @switch (f.type) {
      @case ('select') {
        <nz-select [nzId]="inputId()" nzAllowClear [nzPlaceHolder]="placeholder()" [nzDisabled]="disabled()" [nzOpen]="openOnStart()" [ngModel]="selected()" (ngModelChange)="valueChange.emit($event)">
          @for (option of choices(); track option) {
            <nz-option [nzValue]="option" [nzLabel]="optionLabel(option)" />
          }
        </nz-select>
      }
      @case ('checkbox') {
        <label nz-checkbox [nzDisabled]="disabled()" [ngModel]="value() === true" (ngModelChange)="toggled($event)">
          {{ label() }}
        </label>
      }
      @case ('date') {
        <nz-date-picker [nzId]="inputId()" nzFormat="dd/MM/yyyy" [nzDisabled]="disabled()" [nzDisabledDate]="outOfRange()" [ngModel]="date()" (ngModelChange)="valueChange.emit(toIso($event))" />
      }
      @case ('datetime') {
        <nz-date-picker [nzId]="inputId()" [nzDisabled]="disabled()" [nzDisabledDate]="outOfRange()" [nzShowTime]="{ nzFormat: 'HH:mm' }" nzFormat="dd/MM/yyyy HH:mm" [ngModel]="date()" (ngModelChange)="valueChange.emit(toIsoTime($event))" />
      }
      @case ('textarea') {
        <textarea
          nz-input
          [id]="inputId()"
          [rows]="f.rows ?? 4"
          [value]="text()"
          [readonly]="disabled()"
          [attr.aria-invalid]="invalid()"
          (input)="typed($any($event.target).value, 'input')"
          (change)="typed($any($event.target).value, 'change')"
        ></textarea>
      }
      @case ('richtext') {
        <lc-rich-text-editor
          [inputId]="inputId()"
          [labelId]="labelId()"
          [value]="text() || null"
          [disabled]="disabled()"
          [invalid]="invalid()"
          [rows]="f.rows ?? 5"
          [commitOn]="commitOn()"
          (valueChange)="valueChange.emit($event)"
        />
      }
      @case ('radio') {
        @if (variant() === 'filter') {
          <nz-radio-group [attr.id]="inputId()" role="radiogroup" [attr.aria-label]="label()" [nzDisabled]="disabled()" [ngModel]="selected() ?? ''" (ngModelChange)="valueChange.emit($event)">
            <label nz-radio-button nzValue="">{{ placeholder() }}</label>
            @for (option of choices(); track option) {
              <label nz-radio-button [nzValue]="option">{{ optionLabel(option) }}</label>
            }
          </nz-radio-group>
        } @else {
          <nz-radio-group [attr.id]="inputId()" role="radiogroup" [attr.aria-label]="label()" [nzDisabled]="disabled()" [ngModel]="selected()" (ngModelChange)="valueChange.emit($event)">
            @for (option of choices(); track option) {
              <label nz-radio [nzValue]="option">{{ optionLabel(option) }}</label>
            }
          </nz-radio-group>
        }
      }
      @case ('switch') {
        <nz-switch [nzId]="inputId()" [nzDisabled]="disabled()" [ngModel]="value() === true" (ngModelChange)="toggled($event)" />
      }
      @case ('repeater') {
        <lc-repeater [field]="f" [runtime]="runtime()" [scope]="scope()" [value]="value()" [disabled]="disabled()" [submitted]="submitted()" [summary]="summary()" [labelId]="labelId()" [serverErrors]="cellErrors()" [remote]="remote()" (valueChange)="valueChange.emit($event)" />
      }
      @case ('file') {
        <lc-file-field [inputId]="inputId()" [field]="f" [runtime]="runtime()" [scope]="scope()" [value]="value()" [disabled]="disabled()" (valueChange)="valueChange.emit($event)" />
      }
      @case ('lookup') {
        <lc-lookup [inputId]="inputId()" [field]="f" [runtime]="runtime()" [scope]="scope()" [value]="value()" [disabled]="disabled()" [placeholder]="placeholder()" [openOnStart]="openOnStart()" (valueChange)="valueChange.emit($event)" />
      }
      @case ('multiselect') {
        <nz-select [nzId]="inputId()" nzMode="multiple" nzAllowClear [nzPlaceHolder]="placeholder()" [nzDisabled]="disabled()" [ngModel]="list()" (ngModelChange)="multiple($event)">
          @for (option of choices(); track option) {
            <nz-option [nzValue]="option" [nzLabel]="optionLabel(option)" />
          }
        </nz-select>
      }
      @case ('tags') {
        <lc-tags-field
          [inputId]="inputId()"
          [field]="f"
          [runtime]="runtime()"
          [scope]="scope()"
          [value]="value()"
          [disabled]="disabled()"
          [placeholder]="placeholder()"
          [optionLabel]="labelOf"
          [emptyAsNull]="variant() === 'filter'"
          (valueChange)="valueChange.emit($event)"
        />
      }
      @case ('password') {
        <div class="password">
          <input
            nz-input
            [id]="inputId()"
            [type]="revealed() ? 'text' : 'password'"
            [value]="text()"
            [readonly]="disabled()"
            [attr.autocomplete]="f.newPassword ? 'new-password' : 'current-password'"
            autocapitalize="off"
            spellcheck="false"
            [attr.aria-invalid]="invalid()"
            [attr.aria-describedby]="f.newPassword ? inputId() + '-strength' : null"
            (input)="typed($any($event.target).value, 'input')"
            (change)="typed($any($event.target).value, 'change')"
          />
          <button
            nz-button
            nzType="text"
            nzSize="small"
            type="button"
            class="reveal"
            [disabled]="disabled()"
            [attr.aria-label]="i18n.t(revealed() ? 'lc.password.hide' : 'lc.password.show')"
            [attr.aria-pressed]="revealed()"
            [attr.aria-controls]="inputId()"
            (click)="revealed.set(!revealed())"
          >
            <lc-icon [name]="revealed() ? 'password-hide' : 'password-show'" />
          </button>
        </div>
        @if (f.newPassword) {
          @let s = strength();
          <div class="strength" [id]="inputId() + '-strength'" aria-live="polite">
            <div class="bars" aria-hidden="true" [attr.data-score]="s.score">
              @for (segment of [0, 1, 2, 3]; track segment) {
                <span [class.on]="text() !== '' && segment <= s.score"></span>
              }
            </div>
            @if (text()) {
              <p class="level">{{ i18n.t('lc.strength.label', { level: i18n.t('lc.strength.' + s.score) }) }}</p>
              @if (s.score < 4 && s.hints.length) {
                <p class="advice">{{ i18n.t('lc.strength.hint.' + s.hints[0]) }}</p>
              }
            }
          </div>
        }
      }
      @default {
        @if (f.type === 'text' && f.suggest) {
          <lc-suggest-input [inputId]="inputId()" [spec]="f.suggest ?? null" [runtime]="runtime()" [scope]="scope()" [value]="text()" [disabled]="disabled()" [invalid]="invalid()" (typed)="typed($event.value, $event.event)" />
        } @else {
          <input
            nz-input
            [id]="inputId()"
            [type]="f.type"
            [value]="text()"
            [readonly]="disabled()"
            [attr.inputmode]="hints().inputMode ?? null"
            [attr.autocomplete]="f.sensitive ? 'off' : (hints().autocomplete ?? null)"
            [attr.min]="f.type === 'number' ? (f.min ?? null) : null"
            [attr.max]="f.type === 'number' ? (f.max ?? null) : null"
            [attr.step]="f.type === 'number' ? (f.step ?? (f.integer || f.decimals === 0 ? 1 : 'any')) : null"
            [attr.aria-invalid]="invalid()"
            (input)="typed($any($event.target).value, 'input')"
            (change)="typed($any($event.target).value, 'change')"
          />
        }
      }
    }
  `,
})
export class FieldControlComponent {
  readonly field = input.required<FieldDefinition>();
  /** The size of `width`, from the theme; null without it and with `full`, which takes the room there is. */
  protected readonly width = computed(() => {
    const width = this.field().width;
    return width && width !== 'full' ? `var(--lc-field-width-${width}, ${FIELD_WIDTHS[width]})` : null;
  });
  readonly runtime = input.required<ScreenRuntime>();
  readonly scope = input<Scope>({});
  readonly value = input<unknown>(null);
  readonly disabled = input(false);
  readonly inputId = input.required<string>();
  /** Id of the label (for repeatable rows, which use it as the name of the group). */
  readonly labelId = input<string>('');
  readonly invalid = input(false);
  /** For repeatable rows: errors of the cells visible after the first submit, and summary. */
  readonly submitted = input(false);
  readonly summary = input<string | null>(null);
  /** Values of the text fields of the form, which a password should not contain (`personalValues`). */
  readonly personal = input<readonly string[]>([]);
  /** For repeatable rows: errors of the cells returned by the service (`row/column` → message). */
  readonly cellErrors = input<Record<string, string>>({});
  /** For repeatable rows: the remote checks of the form, for the remote rules of the cells. */
  readonly remote = input<RemoteChecks | undefined>(undefined);
  /** Free text is emitted at every character (`input`) or only when leaving the field / with Enter (`change`). */
  readonly commitOn = input<'input' | 'change'>('input');
  /** `form`: field of a form; `filter`: search criterion, where empty means «all». */
  readonly variant = input<'form' | 'filter'>('form');
  /** Text of empty choice fields (and of the «all» choice in filters). */
  readonly placeholder = input('—');
  /** A select or a lookup has its list open as soon as it appears (an inline field just opened). */
  readonly openOnStart = input(false);
  /** Label that is data (a field of `fieldsFrom`), shown as it is; otherwise the label of the field, resolved by the screen. */
  readonly labelText = input<string | null>(null);
  /** Labels of options that are data, by value; otherwise `optionKeys`, `optionKey` or the value. */
  readonly optionLabels = input<Readonly<Record<string, string>> | null>(null);
  readonly valueChange = output<unknown>();

  protected readonly i18n = inject(I18n);
  /** The text of a password field is shown. */
  protected readonly revealed = signal(false);

  /** Dates and lists computed once per value: a new object at every render would make the control rewrite itself continuously (NG0103). */
  /** The value as a date; with `zone: "offset"` an instant with its offset, shown in the zone of the browser. */
  protected readonly date = computed(() => {
    const value = this.value();
    if (this.field().type === 'date') return parseIsoDate(value);
    return (this.field().zone === 'offset' ? parseIsoInstant(value) : null) ?? parseIsoDateTime(value);
  });
  protected readonly list = computed(() => {
    const value = this.value();
    return Array.isArray(value) ? value.map(String) : [];
  });
  protected readonly selected = computed(() => {
    const value = this.value();
    return value === null || value === undefined || value === '' ? null : String(value);
  });
  /**
   * Options of a select, multiselect or radio field, followed by the current values that are not among them (for
   * example a status the service added): shown as they are, translated like the others, instead of an empty field.
   */
  protected readonly choices = computed(() => {
    const options = this.field().options ?? [];
    const current = this.field().type === 'multiselect' ? this.list() : this.selected() === null ? [] : [this.selected()!];
    const outside = current.filter((value) => !options.includes(value));
    return outside.length ? [...options, ...new Set(outside)] : options;
  });
  /** Keyboard and autocomplete of the text box, from the format of the field. */
  protected readonly hints = computed(() => inputHints(this.field(), this.runtime().validatorRegistry));

  /** Identity of this field among the sensitive values of the screen (not the component, which must not outlive its view). */
  private readonly sensitiveKey = {};

  constructor() {
    // The value of a sensitive field (or of a password) never appears in the technical reports of the screen.
    effect(() => {
      const field = this.field();
      if (field.sensitive || field.type === 'password') this.runtime().markSensitive(this.sensitiveKey, this.value());
    });
  }
  /** Days out of `minDate` / `maxDate` (compared by day); none without limits. */
  protected readonly outOfRange = computed(() => {
    const { minDate, maxDate } = this.field();
    if (!minDate && !maxDate) return undefined;
    // Relative limits (today, today+30d) are resolved once per field: the calendar of a day.
    const min = resolveDateLimit(minDate)?.slice(0, 10);
    const max = resolveDateLimit(maxDate)?.slice(0, 10);
    return (date: Date): boolean => {
      const day = toIsoDate(date);
      return day !== null && ((min !== undefined && day < min) || (max !== undefined && day > max));
    };
  });
  protected readonly text = computed(() => {
    const value = this.value();
    return value === null || value === undefined ? '' : String(value);
  });
  /** Strength of a new password; the text fields of the form (a name, an e-mail) make it weaker when they are inside it. */
  protected readonly strength = computed(() => passwordStrength(this.text(), this.personal()));

  /** Label of the field, for the checkbox and the name of the radio group. */
  protected label(): string {
    const f = this.field();
    return this.labelText() ?? (this.runtime().text(f.label, this.scope()) || f.name);
  }

  /** Label of an option: from the data, translated with its key in `optionKeys` or with `optionKey` (`<prefix>.<value>`), otherwise the value itself. */
  protected optionLabel(option: string): string {
    const own = this.optionLabels();
    if (own) return Object.hasOwn(own, option) ? own[option] : option;
    const f = this.field();
    const key = valueTranslationKey(option, f.optionKey, f.optionKeys);
    return key ? this.i18n.t(key, {}, option) : option;
  }

  /** {@link optionLabel} for the tags field, bound to this control. */
  protected readonly labelOf = (option: string): string => this.optionLabel(option);

  /** Checkbox or switch: in a filter, off means «no filter». */
  protected toggled(on: boolean): void {
    this.valueChange.emit(this.variant() === 'filter' && !on ? null : on);
  }

  /** Multiple choice: in a filter, no choice means «all». */
  protected multiple(values: string[]): void {
    this.valueChange.emit(this.variant() === 'filter' && values.length === 0 ? null : values);
  }

  /** Free text: at every character or when leaving the field (`commitOn`); leaving it also applies `transform`. */
  protected typed(value: string, event: 'input' | 'change'): void {
    if (event === 'change') this.valueChange.emit(transformValue(this.field(), value));
    else if (this.commitOn() === 'input') this.valueChange.emit(value);
  }

  protected toIso(date: Date | null): string | null {
    return toIsoDate(date);
  }

  protected toIsoTime(date: Date | null): string | null {
    return this.field().zone === 'offset' ? toIsoInstant(date) : toIsoDateTime(date);
  }
}
