import { lastPathSegment } from './download';
import { markdownToPlain } from './markdown';
import type { ColumnDefinition, Tone } from 'schema';

export interface FormattedValue {
  text: string;
  /** Present only for the `badge` format. */
  tone?: Tone;
  /** Present only for the `relative` format: the full date and time, for the tooltip and screen readers. */
  title?: string;
  /** Present only for the `image` format: the address of the picture, to check before drawing it; `text` is its name. */
  image?: string;
  /** Present only for the `progress` format: how full the bar is, from 0 to 100; `text` is the number. */
  progress?: number;
}

type FormatSpec = Pick<ColumnDefinition, 'format' | 'currency' | 'badges' | 'valueKey' | 'valueKeys' | 'decimals'>;

/**
 * Catalogue key of a value to show: its own key in `keys` (for a value that cannot be part of a key, such as `*`),
 * otherwise `<prefix>.<value>`; null without either. Used for the options of fields and the values of columns.
 */
export function valueTranslationKey(value: string, prefix?: string, keys?: Readonly<Record<string, string>>): string | null {
  if (keys && Object.hasOwn(keys, value)) return keys[value];
  return prefix ? `${prefix}.${value}` : null;
}

/** Language-dependent words: yes/no and the translation of values (`valueKey`, `valueKeys`). */
export interface FormatLabels {
  yes: string;
  no: string;
  /** Translates a key (with the value as a fallback). If missing, values stay as they are. */
  translate?: (key: string, fallback: string) => string;
}

// Creating a formatter is expensive: one is kept for every combination of language and options.
const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const relativeFormats = new Map<string, Intl.RelativeTimeFormat>();

function number(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = numberFormats.get(key);
  if (!format) numberFormats.set(key, (format = new Intl.NumberFormat(locale, options)));
  return format;
}

function dateTime(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = dateFormats.get(key);
  if (!format) dateFormats.set(key, (format = new Intl.DateTimeFormat(locale, options)));
  return format;
}

function relativeTime(locale: string): Intl.RelativeTimeFormat {
  let format = relativeFormats.get(locale);
  if (!format) relativeFormats.set(locale, (format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })));
  return format;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * A moment as distance from now, in the largest unit that fits: «now», «5 minutes ago», «yesterday», «in 3 days»,
 * «last month», «2 years ago». A date without time is compared by calendar days, so today's date is «today».
 */
function relativeText(date: Date, dateOnly: boolean, now: number, locale: string): string {
  const format = relativeTime(locale);
  if (dateOnly) {
    const today = new Date(now);
    const days = Math.round((date.getTime() - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / DAY);
    return Math.abs(days) < 30 ? format.format(days, 'day') : calendarDistance(days * DAY, format);
  }
  const diff = date.getTime() - now;
  const size = Math.abs(diff);
  if (size < MINUTE) return format.format(0, 'second');
  if (size < HOUR) return format.format(Math.trunc(diff / MINUTE), 'minute');
  if (size < DAY) return format.format(Math.trunc(diff / HOUR), 'hour');
  if (size < 30 * DAY) return format.format(Math.trunc(diff / DAY), 'day');
  return calendarDistance(diff, format);
}

function calendarDistance(diff: number, format: Intl.RelativeTimeFormat): string {
  const months = Math.trunc(diff / (30.44 * DAY));
  return Math.abs(months) < 12 ? format.format(months, 'month') : format.format(Math.trunc(months / 12), 'year');
}

/**
 * Turns a value of the row into the text to show. It never throws: a value that cannot be
 * formatted (invalid date, non-numeric amount) is shown as it is, and `null` or `undefined` become empty text.
 * `now` is the moment the `relative` format measures from (the current time if absent).
 */
export function formatValue(value: unknown, spec: FormatSpec, locale = 'en-GB', labels: FormatLabels = { yes: 'Yes', no: 'No' }, now = Date.now()): FormattedValue {
  // The empty value (null, missing or "") has its own key under "" in valueKeys, for example «Unassigned».
  if ((value === null || value === undefined || value === '') && spec.valueKeys && Object.hasOwn(spec.valueKeys, '')) {
    const text = labels.translate ? labels.translate(spec.valueKeys[''], '') : '';
    return spec.format === 'badge' ? { text, tone: 'neutral' } : { text };
  }
  if (value === null || value === undefined) return { text: '' };
  // A list of texts or numbers (the tags of a row): its items, each formatted, separated by commas.
  if (Array.isArray(value) && spec.format !== 'badge' && value.every((item) => typeof item === 'string' || typeof item === 'number')) {
    return { text: value.map((item) => formatValue(item, spec, locale, labels, now).text).join(', ') };
  }
  try {
    switch (spec.format) {
      case 'number': {
        const n = toNumber(value);
        const digits = spec.decimals;
        const options: Intl.NumberFormatOptions = digits === undefined ? { maximumFractionDigits: 2 } : { minimumFractionDigits: digits, maximumFractionDigits: digits };
        return { text: n === null ? String(value) : number(locale, options).format(n) };
      }
      case 'currency': {
        const n = toNumber(value);
        return { text: n === null ? String(value) : number(locale, { style: 'currency', currency: spec.currency ?? 'EUR' }).format(n) };
      }
      case 'percent': {
        // The value is already in percentage points: 10 means 10 %.
        const n = toNumber(value);
        return { text: n === null ? String(value) : `${number(locale, { maximumFractionDigits: 2 }).format(n)} %` };
      }
      case 'progress': {
        // Percentage points as for percent, with a bar that stops at its ends.
        const n = toNumber(value);
        if (n === null) return { text: String(value) };
        return { text: `${number(locale, { maximumFractionDigits: spec.decimals ?? 0 }).format(n)} %`, progress: Math.min(100, Math.max(0, n)) };
      }
      case 'date':
      case 'datetime': {
        const date = toDate(value);
        if (!date) return { text: String(value) };
        // A date without time is read in UTC, otherwise west of Greenwich it slips to the day before.
        const dateOnly = typeof value === 'string' && DATE_ONLY.test(value);
        const options: Intl.DateTimeFormatOptions =
          spec.format === 'date' || dateOnly ? { dateStyle: 'short', ...(dateOnly ? { timeZone: 'UTC' } : {}) } : { dateStyle: 'short', timeStyle: 'short' };
        return { text: dateTime(locale, options).format(date) };
      }
      case 'relative': {
        const date = toDate(value);
        if (!date) return { text: String(value) };
        const dateOnly = typeof value === 'string' && DATE_ONLY.test(value);
        const full = dateTime(locale, dateOnly ? { dateStyle: 'long', timeZone: 'UTC' } : { dateStyle: 'long', timeStyle: 'short' }).format(date);
        return { text: relativeText(date, dateOnly, now, locale), title: full };
      }
      case 'boolean':
        return { text: value === true ? labels.yes : value === false ? labels.no : String(value) };
      case 'image': {
        const address = String(value);
        return { text: lastPathSegment(address) ?? '', image: address };
      }
      case 'markdown':
        // In tables formatted text is shown as plain text (the detail draws it formatted).
        return { text: markdownToPlain(typeof value === 'string' ? value : String(value)).replace(/\n+/g, ' ') };
      case 'badge': {
        const raw = String(value);
        const own = spec.badges && Object.prototype.hasOwnProperty.call(spec.badges, raw) ? spec.badges[raw] : undefined;
        return { text: translated(raw, spec, labels), tone: own ?? 'neutral' };
      }
      default:
        return { text: translated(String(value), spec, labels) };
    }
  } catch {
    return { text: String(value) };
  }
}

type FieldSpec = FormatSpec & Pick<ColumnDefinition, 'field' | 'textField' | 'toneField' | 'tones'>;

const TONES: readonly string[] = ['neutral', 'primary', 'success', 'danger'];

/**
 * The value of a column or detail field for a row: `formatValue` of `row[field]`, with the text of `textField` and the
 * tone chosen by `toneField` when the row has them. Sorting, filters and groups keep working on the value of `field`.
 */
export function formatField(row: Readonly<Record<string, unknown>>, spec: FieldSpec, locale = 'en-GB', labels: FormatLabels = { yes: 'Yes', no: 'No' }, now = Date.now()): FormattedValue {
  return withRowFields(formatValue(row[spec.field], spec, locale, labels, now), row, spec);
}

/** Puts on an already formatted value the text of `textField` and the tone of `toneField` taken from the row, when they say something. */
export function withRowFields(shown: FormattedValue, row: Readonly<Record<string, unknown>>, spec: Pick<FieldSpec, 'format' | 'textField' | 'toneField' | 'tones'>): FormattedValue {
  let result = shown;
  if (spec.textField) {
    const own = row[spec.textField];
    const text = typeof own === 'string' ? own.trim() : typeof own === 'number' && Number.isFinite(own) ? String(own) : '';
    if (text) result = { ...result, text };
  }
  if (spec.toneField && spec.format === 'badge') {
    const own = row[spec.toneField];
    const key = typeof own === 'string' || typeof own === 'number' ? String(own) : null;
    const tone = key === null ? undefined : spec.tones ? (Object.hasOwn(spec.tones, key) ? spec.tones[key] : undefined) : TONES.includes(key) ? (key as Tone) : undefined;
    if (tone) result = { ...result, tone };
  }
  return result;
}

function translated(raw: string, spec: FormatSpec, labels: FormatLabels): string {
  const key = valueTranslationKey(raw, spec.valueKey, spec.valueKeys);
  return key && labels.translate ? labels.translate(key, raw) : raw;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toDate(value: unknown): Date | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
