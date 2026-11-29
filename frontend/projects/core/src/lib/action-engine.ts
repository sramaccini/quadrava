import type { SetStep, Step } from 'schema';
import { csvFileName, downloadText, rowsOf, toCsv } from './csv';
import { announceDownload, safeFileName, saveBlob } from './download';
import type { FieldError } from './field-errors';
import type { SpanContext } from './ports';
import type { FormFields, ScreenRuntime } from './screen-runtime';
import type { Scope } from './types';

const GENERIC_ERROR = 'Operation failed';
const genericError = (runtime: ScreenRuntime): string => runtime.systemText('lc.operationFailed', GENERIC_ERROR);

/**
 * A 401 is the session's business: the services sign the user in again (an expired session, or an action that needs a
 * recent login) and say so. The step only stops: no onError, no message of its own on top.
 */
const handledBySession = (status: number | undefined): boolean => status === 401;

/** How many named sequences (`run`) can call one another: beyond that it is almost certainly a cycle. */
const MAX_RUN_DEPTH = 8;

/** Outcome of a step; `scope` is what the following steps see (with the response of a `call` with `as`). */
interface Outcome {
  ok: boolean;
  scope?: Scope;
}

const asList = (steps: Step | Step[]): Step[] => (Array.isArray(steps) ? steps : [steps]);

/** Where a sequence runs: depth of the nested `run`s and span of the action that contains it. */
interface Run {
  depth: number;
  trace?: SpanContext;
  onFieldErrors?: StepOptions['onFieldErrors'];
  form?: FormFields;
}

/** Options of a sequence started by a component. */
export interface StepOptions {
  /**
   * The field errors of a failed `call` (from the service's Problem), for the form that started the sequence: it shows them
   * on its fields and returns how many it could place. Without it they go to the standalone fields of the screen.
   */
  onFieldErrors?: (errors: readonly FieldError[]) => number;
  /** The form that started the sequence: a `set` step on `form.<field>` without `form` writes its fields. */
  form?: FormFields;
}

const SIMPLE_KINDS = ['if', 'set', 'toast', 'confirm', 'dialog', 'view', 'popover', 'validate', 'print', 'focus', 'close'] as const;

/** Steps of a sequence for traces: kind and name from the definition (`call save, refresh list`), never values. */
export function describeSteps(steps: Step[]): string {
  const named = (kind: string, name: string) => `${kind} ${name}`;
  return steps
    .map((step) => {
      if ('call' in step) return named('call', step.call);
      if ('download' in step) return named('download', step.download);
      if ('run' in step) return named('run', step.run);
      if ('refresh' in step) return named('refresh', step.refresh);
      if ('navigate' in step) return named('navigate', step.navigate);
      if ('export' in step) return named('export', step.export.source);
      if ('copyLink' in step) return named('copyLink', step.copyLink.screen ?? 'current');
      if ('copy' in step) return 'copy';
      if ('preview' in step) return named('preview', step.preview.source);
      if ('openScreen' in step) return named('openScreen', step.openScreen);
      return SIMPLE_KINDS.find((kind) => kind in step) ?? 'step';
    })
    .join(', ')
    .slice(0, 200);
}

/**
 * Runs a sequence of steps in order. It stops at the first step that fails
 * (after running its `onError`, if any). It never throws.
 * Returns true if every step succeeded. The variables added by a step (`as` of a `call`) are seen by
 * the following steps of the same sequence.
 */
export async function runSteps(runtime: ScreenRuntime, steps: Step[], scope: Scope = {}, options: StepOptions = {}): Promise<boolean> {
  // Every sequence started by a component is an action: a span, whose children are the HTTP calls of the steps.
  const span = runtime.startSpan('action.run', { 'lc.action': describeSteps(steps) });
  const ok = await runSequence(runtime, steps, scope, { depth: 0, trace: span?.context, onFieldErrors: options.onFieldErrors, form: options.form });
  span?.end(ok);
  return ok;
}

async function runSequence(runtime: ScreenRuntime, steps: Step[], scope: Scope, run: Run): Promise<boolean> {
  let current = scope;
  for (const step of steps) {
    let outcome: Outcome = { ok: false };
    try {
      outcome = await runStep(runtime, step, current, run);
    } catch (e) {
      runtime.report('azione', e instanceof Error ? e.message : String(e));
      runtime.toast(genericError(runtime), 'error');
    }
    if (!outcome.ok) return false;
    if (outcome.scope) current = outcome.scope;
  }
  return true;
}

async function runStep(runtime: ScreenRuntime, step: Step, scope: Scope, run: Run): Promise<Outcome> {
  if ('call' in step) {
    const args = (runtime.resolveValue(step.args ?? {}, scope) ?? {}) as Record<string, unknown>;
    const result = await runtime.execute(step.call, args, scope, undefined, run.trace);
    // With `as` the following steps see the response under that name.
    if (result.ok) return { ok: true, scope: step.as ? { ...scope, [step.as]: result.data } : scope };
    if (handledBySession(result.status)) return { ok: false };
    // The server message is not shown to the user: it could contain internal details. The onError steps
    // see only the code (error.status) and how many field errors the form shows (error.fields).
    // A form places them on its fields; started elsewhere (a button), they go to the standalone fields.
    const place = run.onFieldErrors ?? ((errors: readonly FieldError[]) => runtime.placeFieldErrors(errors));
    const fields = result.fieldErrors?.length ? place(result.fieldErrors) : 0;
    const fallback = fields ? runtime.systemText('lc.checkFields', 'Check the highlighted fields') : genericError(runtime);
    const handler = step.onError === undefined ? [{ toast: fallback }] : asList(step.onError);
    await runSequence(runtime, handler, { ...scope, error: { status: result.status ?? 0, fields } }, run);
    return { ok: false };
  }
  if ('download' in step) {
    const args = (runtime.resolveValue(step.args ?? {}, scope) ?? {}) as Record<string, unknown>;
    const result = await runtime.download(step.download, args, scope, run.trace);
    if (result.ok) {
      // The name of the service wins, then the one of the definition, then the end of the address.
      const fileName =
        safeFileName(result.file.fileName) ??
        safeFileName(step.fileName ? runtime.text(step.fileName, scope) : undefined) ??
        safeFileName(result.urlName) ??
        'download';
      saveBlob(fileName, result.file.blob);
      announceDownload(runtime.systemText('lc.downloadStarted', 'Download started'));
      return { ok: true };
    }
    if (handledBySession(result.status)) return { ok: false };
    const handler = step.onError === undefined ? [{ toast: genericError(runtime) }] : asList(step.onError);
    await runSequence(runtime, handler, { ...scope, error: { status: result.status ?? 0, fields: 0 } }, run);
    return { ok: false };
  }
  if ('copy' in step || 'copyLink' in step) {
    // The text of copy is resolved like any text; an expression in error copies nothing.
    let text: string | null;
    if ('copy' in step) {
      text = runtime.text(step.copy, scope);
    } else {
      const params = step.copyLink.params === undefined ? undefined : ((runtime.resolveValue(step.copyLink.params, scope) ?? {}) as Record<string, unknown>);
      text = runtime.screenLink(step.copyLink.screen, params);
      if (text === null) runtime.report('copyLink', 'the application does not build addresses of screens');
    }
    if (text && (await runtime.copy(text))) {
      runtime.toast(step.copied ? runtime.text(step.copied, scope) : runtime.systemText('lc.copied', 'Copied to the clipboard'));
      return { ok: true };
    }
    const handler = step.onError === undefined ? [{ toast: runtime.systemText('lc.copyFailed', 'Could not copy to the clipboard') }] : asList(step.onError);
    await runSequence(runtime, handler, { ...scope, error: { status: 0, fields: 0 } }, run);
    return { ok: false };
  }
  if ('if' in step) {
    // Fail-closed: a condition that cannot be evaluated runs neither branch and stops the sequence.
    const value = runtime.condition(step.if, scope);
    if (value === null) {
      runtime.toast(genericError(runtime), 'error');
      return { ok: false };
    }
    const branch = value ? step.then : step.else;
    return { ok: branch === undefined ? true : await runSequence(runtime, asList(branch), scope, run) };
  }
  if ('run' in step) {
    const steps = runtime.action(step.run);
    if (!steps || run.depth >= MAX_RUN_DEPTH) {
      runtime.report(`run ${step.run}`, steps ? 'sequences called one inside the other too many times' : 'unknown sequence');
      runtime.toast(genericError(runtime), 'error');
      return { ok: false };
    }
    return { ok: await runSequence(runtime, steps, scope, { ...run, depth: run.depth + 1 }) };
  }
  return { ok: await runSimpleStep(runtime, step, scope, run) };
}

/** The steps that neither change variables nor call other steps. */
async function runSimpleStep(
  runtime: ScreenRuntime,
  step: Exclude<Step, { call: string } | { download: string } | { copy: string } | { copyLink: object } | { if: string } | { run: string }>,
  scope: Scope,
  run: Run,
): Promise<boolean> {
  if ('refresh' in step) {
    const result = await runtime.refresh(step.refresh, run.trace);
    if (!result.ok && !handledBySession(result.status)) runtime.toast(genericError(runtime), 'error');
    return result.ok;
  }
  if ('navigate' in step) {
    const params = (runtime.resolveValue(step.params ?? {}, scope) ?? {}) as Record<string, unknown>;
    runtime.navigate(step.navigate, params);
    return true;
  }
  if ('confirm' in step) {
    // If the user gives up the sequence stops silently: it is not an error.
    return runtime.confirm(step.confirm, scope);
  }
  if ('dialog' in step) {
    // Like confirm: if the user cancels the sequence stops silently.
    return runtime.openDialog(step.dialog, scope);
  }
  if ('view' in step) {
    // The sequence goes on when the user closes the window.
    return runtime.openView(step.view, scope);
  }
  if ('popover' in step) {
    // Like a dialog: if the user closes the panel the sequence stops silently.
    return runtime.openPopover(step.popover, scope);
  }
  if ('toast' in step) {
    runtime.toast(runtime.text(step.toast, scope));
    return true;
  }
  if ('validate' in step) {
    // The fields show their own errors; a notice says why it does not go on.
    if (runtime.validate(step.validate)) return true;
    runtime.toast(runtime.systemText('lc.checkFields', 'Check the highlighted fields'), 'error');
    return false;
  }
  if ('print' in step) {
    runtime.print();
    return true;
  }
  if ('openScreen' in step) {
    // The sequence goes on when the screen closes the window as done; closed by the user, it stops.
    return runtime.openScreen(step, scope);
  }
  if ('close' in step) {
    return runtime.closeScreen();
  }
  if ('preview' in step) {
    // The sequence goes on when the user closes the window.
    return runtime.openPreview(step.preview, scope);
  }
  if ('focus' in step) {
    // A target not found is a diagnostic: the steps after it still run.
    const target = typeof step.focus === 'string' ? { component: step.focus } : step.focus;
    await runtime.focus(target.component, target.field);
    return true;
  }
  if ('export' in step) {
    const spec = step.export;
    const args = (runtime.resolveValue(spec.args ?? {}, scope) ?? {}) as Record<string, unknown>;
    const result = await runtime.query(spec.source, args, scope, run.trace);
    if (!result.ok) {
      if (!handledBySession(result.status)) runtime.toast(genericError(runtime), 'error');
      return false;
    }
    const header = spec.columns.map((c) => (c.label ? runtime.text(c.label, scope) : c.field));
    const rows = rowsOf(result.data).map((row) => spec.columns.map((c) => row[c.field]));
    downloadText(csvFileName(spec.fileName), 'text/csv;charset=utf-8', toCsv(header, rows));
    return true;
  }
  if (step.set.path.startsWith('form.')) {
    // As for focus, a form or a field not found is a diagnostic: the steps after it still run.
    writeFormField(runtime, step.set, scope, run.form);
    return true;
  }
  runtime.setState(step.set.path, runtime.resolveValue(step.set.value, scope));
  return true;
}

/**
 * A `set` step on `form.<field>`: the field of the form named by `form`, or of the form running the steps, takes the
 * value as if the user had typed it. The value sees the current values of that form in `form`.
 */
function writeFormField(runtime: ScreenRuntime, set: SetStep['set'], scope: Scope, own: FormFields | undefined): void {
  const form = set.form ? runtime.formFields(set.form) : own;
  if (!form) {
    runtime.report(`set ${set.path}`, set.form ? `no form ${set.form} on the screen` : 'not run by a form: name the form with form');
    return;
  }
  const field = set.path.slice('form.'.length);
  if (!form.write(field, runtime.resolveValue(set.value, { ...scope, form: form.values() }))) runtime.report(`set ${set.path}`, `no field ${field} in the form`);
}
