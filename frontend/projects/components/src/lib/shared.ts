import type { NzTagComponent } from 'ng-zorro-antd/tag';
import type { ScreenRuntime, Scope } from 'core';
import type { Tone } from 'schema';

let counter = 0;
/** Unique identifier to connect labels and controls. */
/**
 * Moves the focus to the first field or enabled button inside the element with this id, once it is on the page: a pop-up
 * (the filter panel of a column) appears a moment after it is asked for.
 */
export function focusInside(doc: Document, id: string, attempts = 20): void {
  const target = doc.getElementById(id)?.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled]), [tabindex="0"]');
  if (target) target.focus();
  else if (attempts > 0) setTimeout(() => focusInside(doc, id, attempts - 1), 25);
}

export function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

/** NG-ZORRO colour of a semantic tone: it follows the theme colours (primary, success, error). */
export const TONE_COLORS: Record<Tone, NonNullable<NzTagComponent['nzColor']>> = {
  neutral: 'default',
  primary: 'processing',
  success: 'success',
  danger: 'error',
};

/** Date in `YYYY-MM-DD` format → local `Date` (midnight), or `null` if the text is not a valid date. */
export function parseIsoDate(value: unknown): Date | null {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `Date` → `YYYY-MM-DD` (local day, without time zone). */
export function toIsoDate(date: Date | null): string | null {
  if (!date) return null;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Date and time `YYYY-MM-DDTHH:mm` (local time, optional seconds) → `Date`, or `null` if the text is not valid. */
export function parseIsoDateTime(value: unknown): Date | null {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value) : null;
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** An instant with its offset or `Z` (`2026-11-28T09:30:00+01:00`) → `Date`, or `null` if the text is not one. */
export function parseIsoInstant(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `Date` → `YYYY-MM-DDTHH:mm:ss±hh:mm`: the time in the zone of the browser, with its offset. */
export function toIsoInstant(date: Date | null): string | null {
  if (!date) return null;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const offset = -date.getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  return `${toIsoDateTime(date)}:${pad(date.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** `Date` → `YYYY-MM-DDTHH:mm` (local time, without time zone). */
export function toIsoDateTime(date: Date | null): string | null {
  if (!date) return null;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${toIsoDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Where a cell or a row action leads: a path of the application, or an address outside it that opens in a new tab. */
export interface RowLink {
  readonly url: string;
  readonly external: boolean;
}

/**
 * The link of a cell or of a row action, with the row in the scope: `href` a path of the same origin, `externalHref` an
 * https:// address from the data. Null when there is none or it does not resolve: nothing opens.
 */
export function rowLink(runtime: ScreenRuntime, target: { href?: string; externalHref?: string }, scope: Scope): RowLink | null {
  const url = target.externalHref ? runtime.externalHref(target.externalHref, scope) : target.href ? runtime.href(target.href, scope) : null;
  return url ? { url, external: !!target.externalHref } : null;
}
