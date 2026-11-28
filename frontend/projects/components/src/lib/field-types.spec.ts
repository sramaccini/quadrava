import { I18n } from 'core';
import type { NodeDefinition } from 'schema';
import { plain, renderScreen, type ScreenHarness } from './screen-testing';
import { openSelect, stubViewportHeight } from './select-testing';
import { parseIsoDateTime, parseIsoInstant, toIsoDateTime, toIsoInstant } from './shared';

describe('new field types', () => {
  let restore: () => void;
  beforeAll(() => (restore = stubViewportHeight()));
  afterAll(() => restore());
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

  it('in the form an emptied number reaches the service as null, an emptied text as empty text', async () => {
    const form: NodeDefinition = {
      type: 'form',
      initial: { points: 3, title: 'x' },
      fields: [
        { name: 'points', type: 'number', label: 'Points' },
        { name: 'title', type: 'text', label: 'Title' },
      ],
      actions: [{ label: 'Save', onClick: [{ call: 'save' }] }],
    };
    const h = await renderScreen({ components: [form], dataSources: { save: { type: 'rest', method: 'POST', url: '/api/save', body: '{{ form }}' } } });
    for (const input of h.el.querySelectorAll<HTMLInputElement>('lc-form input')) {
      input.value = '';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
    }
    [...h.el.querySelectorAll<HTMLButtonElement>('lc-form button')].find((b) => plain(b.textContent) === 'Save')!.click();
    await h.until(() => h.requests.some((r) => r.method === 'POST'), 'saved');
    expect(h.requests.find((r) => r.method === 'POST')?.body).toEqual({ points: null, title: '' });
  });

  it('date and time: conversion to local time, round trip', () => {
    const date = parseIsoDateTime('2026-10-07T14:30');
    expect(date?.getHours()).toBe(14);
    expect(toIsoDateTime(date)).toBe('2026-10-07T14:30');
    expect(parseIsoDateTime('2026-10-07')).toBeNull();
    expect(parseIsoDateTime('today')).toBeNull();
  });

  it('date and time with zone: an instant with its offset or Z, written in the zone of the browser with its offset', () => {
    const instant = parseIsoInstant('2026-10-07T12:30:00Z');
    expect(instant?.getTime()).toBe(Date.UTC(2026, 9, 7, 12, 30));
    expect(parseIsoInstant('2026-10-07T14:30:00+02:00')?.getTime()).toBe(instant?.getTime());
    expect(parseIsoInstant('2026-10-07T12:30')).toBeNull();
    const written = toIsoInstant(instant)!;
    // The local time and the offset of the browser, whatever zone the tests run in: the same instant.
    expect(written).toMatch(/^2026-10-0[67]T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/);
    expect(written.slice(0, 16)).toBe(toIsoDateTime(instant));
    expect(new Date(written).getTime()).toBe(instant?.getTime());
  });

  it('a datetime field with zone offset shows the instant in the zone of the browser; a local one ignores it', async () => {
    const zoned: NodeDefinition = {
      type: 'form',
      initial: { start: '2026-10-07T12:30:00Z', local: '2026-10-07T12:30:00Z' },
      fields: [
        { name: 'start', type: 'datetime', label: 'Start', zone: 'offset' },
        { name: 'local', type: 'datetime', label: 'Local' },
      ],
    };
    const h = await renderScreen({ components: [zoned] });
    const [start, local] = [...h.el.querySelectorAll<HTMLInputElement>('nz-date-picker input')];
    const pad = (n: number): string => String(n).padStart(2, '0');
    const at = new Date(Date.UTC(2026, 9, 7, 12, 30));
    expect(start.value).toBe(`${pad(at.getDate())}/${pad(at.getMonth() + 1)}/${at.getFullYear()} ${pad(at.getHours())}:${pad(at.getMinutes())}`);
    expect(local.value).toBe('');
  });

  const form: NodeDefinition = {
    type: 'form',
    initial: { when: '2026-10-07T14:30', urgent: false, channels: ['email'] },
    fields: [
      { name: 'note', type: 'textarea', label: 'Notes', rows: 6, required: true },
      { name: 'when', type: 'datetime', label: 'When' },
      { name: 'priority', type: 'radio', label: 'Priority', options: ['low', 'high'], optionKey: 'prio' },
      { name: 'urgent', type: 'switch', label: 'Urgent' },
      { name: 'channels', type: 'multiselect', label: 'Channels', options: ['email', 'sms', 'post'], required: true },
    ],
    actions: [{ label: 'Save', onClick: [{ call: 'save' }] }],
  };
  const dataSources = { save: { type: 'rest' as const, method: 'POST' as const, url: '/api/save', body: '{{form}}' } };
  const settleWith = (h: ScreenHarness) => () => h.settle();
  const save = (h: ScreenHarness): void => ([...h.el.querySelectorAll('button')].find((b) => b.textContent?.includes('Save')) as HTMLButtonElement).click();

  it('in the form: text area, date and time, radio, switch and multiple selection reach the service', async () => {
    const h = await renderScreen({ components: [form], dataSources });
    const textarea = h.el.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.rows).toBe(6);
    expect((h.el.querySelector('nz-date-picker input') as HTMLInputElement).value).toBe('07/10/2026 14:30');
    textarea.value = 'First line\nSecond line';
    textarea.dispatchEvent(new Event('input'));
    (h.el.querySelectorAll<HTMLInputElement>('nz-radio-group input[type="radio"]')[1]).click();
    (h.el.querySelector('nz-switch button') as HTMLButtonElement).click();
    const options = await openSelect(h.el.querySelector('nz-select') as Element, settleWith(h));
    options.find((o) => plain(o.textContent) === 'sms')!.click();
    await h.settle();
    save(h);
    await h.until(() => h.requests.length === 1, 'saving');
    expect(h.requests[0].body).toEqual({ note: 'First line\nSecond line', when: '2026-10-07T14:30', priority: 'high', urgent: true, channels: ['email', 'sms'] });
  });

  it('a value outside the options (a status added by the service) is shown as it is, not as an empty field', async () => {
    const outside: NodeDefinition = {
      type: 'form',
      initial: { status: 'triage', channels: ['email', 'fax'], priority: 'urgent' },
      fields: [
        { name: 'status', type: 'select', label: 'Status', options: ['open', 'closed'], optionKey: 'values.status', readOnlyIf: '{{ true }}' },
        { name: 'channels', type: 'multiselect', label: 'Channels', options: ['email', 'sms'] },
        { name: 'priority', type: 'radio', label: 'Priority', options: ['low', 'high'] },
      ],
    };
    const h = await renderScreen({ components: [outside] });
    const selects = h.el.querySelectorAll('nz-select');
    expect(plain(selects[0].querySelector('.ant-select-selection-item')?.textContent)).toBe('triage');
    expect([...selects[1].querySelectorAll('.ant-select-selection-item-content')].map((t) => plain(t.textContent))).toEqual(['email', 'fax']);
    const radios = [...h.el.querySelectorAll<HTMLElement>('nz-radio-group label')];
    expect(radios.map((r) => plain(r.textContent))).toEqual(['low', 'high', 'urgent']);
    expect(radios[2].querySelector('input')?.checked).toBe(true);
    // Among the choices of the select the value comes after the options, once.
    const options = await openSelect(selects[1], settleWith(h));
    expect(options.map((o) => plain(o.textContent))).toEqual(['email', 'sms', 'fax']);
  });

  it('optionKeys translates an option whose value cannot be part of a key (such as *), before optionKey', async () => {
    const events: NodeDefinition = {
      type: 'form',
      initial: { events: ['*'], scope: '*' },
      fields: [
        { name: 'events', type: 'multiselect', label: 'Events', options: ['*', 'push'], optionKey: 'values.events', optionKeys: { '*': 'values.events.all' } },
        { name: 'scope', type: 'radio', label: 'Scope', options: ['*', 'mine'], optionKeys: { '*': 'values.events.all' } },
      ],
    };
    const h = await renderScreen({ components: [events] });
    h.fixture.debugElement.injector.get(I18n).addMessages('en', { 'values.events.all': 'Every event', 'values.events.push': 'Push' });
    await h.until(() => plain(h.el.querySelector('.ant-select-selection-item-content')?.textContent) === 'Every event', 'translated');
    expect([...h.el.querySelectorAll<HTMLElement>('nz-radio-group label')].map((r) => plain(r.textContent))).toEqual(['Every event', 'mine']);
    const options = await openSelect(h.el.querySelector('nz-select') as Element, settleWith(h));
    expect(options.map((o) => plain(o.textContent))).toEqual(['Every event', 'Push']);
  });

  it('required: an empty text area and a multiple selection without values block submitting', async () => {
    const h = await renderScreen({ components: [{ ...form, initial: { channels: [] } } as NodeDefinition], dataSources });
    save(h);
    await h.settle();
    expect(h.el.querySelectorAll('.ant-form-item-explain-error').length).toBe(2);
    expect(h.requests).toEqual([]);
  });

  it('in the filter bar: multiple selection, switch and radio with «Tutti» write to the state', async () => {
    const h = await renderScreen({
      components: [
        {
          type: 'filterBar',
          bind: 'state.filters',
          fields: [
            { name: 'states', type: 'multiselect', label: 'States', options: ['draft', 'sent', 'paid'] },
            { name: 'overdue', type: 'switch', label: 'Overdue only' },
            { name: 'kind', type: 'radio', label: 'Kind', options: ['issued', 'received'] },
            { name: 'remark', type: 'textarea', label: 'Remark' },
          ],
        },
      ],
      dataSources: {
        data: { type: 'rest', method: 'GET', url: '/api/data', params: { states: '{{state.filters.states}}', overdue: '{{state.filters.overdue}}', kind: '{{state.filters.kind}}' } },
      },
      respond: () => [],
    });
    expect(h.requests.at(-1)?.query).toEqual({});
    expect(h.el.querySelector('input[type="text"]')).not.toBeNull();
    const options = await openSelect(h.el.querySelector('nz-select') as Element, settleWith(h));
    options.find((o) => plain(o.textContent) === 'draft')!.click();
    options.find((o) => plain(o.textContent) === 'paid')!.click();
    (h.el.querySelector('nz-switch button') as HTMLButtonElement).click();
    const radios = h.el.querySelectorAll<HTMLInputElement>('nz-radio-group input[type="radio"]');
    expect(radios).toHaveLength(3);
    radios[2].click();
    await h.until(() => h.requests.at(-1)?.query?.['kind'] === 'received', 'filters applied');
    expect(h.requests.at(-1)?.query).toEqual({ states: ['draft', 'paid'], overdue: true, kind: 'received' });
    // «Tutti» removes the filter.
    radios[0].click();
    await h.until(() => h.requests.at(-1)?.query?.['kind'] === undefined, 'kind removed');
  });

  it('readOnlyIf really makes text and text area read-only, in the form and in repeatable rows', async () => {
    const h = await renderScreen({
      components: [
        {
          type: 'form',
          initial: { rows: [{ item: 'a' }] },
          fields: [
            { name: 'code', type: 'text', label: 'Code', readOnlyIf: '{{ true }}' },
            { name: 'note', type: 'textarea', label: 'Notes', readOnlyIf: '{{ true }}' },
            { name: 'free', type: 'text', label: 'Free' },
            { name: 'rows', type: 'repeater', label: 'Rows', readOnlyIf: '{{ true }}', fields: [{ name: 'item', type: 'text', label: 'Item' }] },
          ],
        },
      ],
    });
    const inputs = [...h.el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('lc-form input[nz-input], lc-form textarea[nz-input]')];
    expect(inputs.map((i) => i.readOnly)).toEqual([true, true, false, true]);
  });

  it('the values of sensitive fields and passwords never reach the technical reports (a failed call that repeats them)', async () => {
    const sensitiveForm: NodeDefinition = {
      type: 'form',
      fields: [
        { name: 'iban', type: 'text', label: 'IBAN', sensitive: true },
        { name: 'pin', type: 'password', label: 'PIN' },
        { name: 'city', type: 'text', label: 'City' },
      ],
      actions: [{ label: 'Save', onClick: [{ call: 'save' }] }],
    };
    const h = await renderScreen({
      components: [sensitiveForm],
      dataSources: { save: { type: 'rest' as const, method: 'POST' as const, url: '/api/save', body: '{{form}}' } },
      respond: (r) => {
        const body = r.body as Record<string, string>;
        throw new Error(`rejected: ${body['iban']} ${body['pin']} ${body['city']}`);
      },
    });
    const [iban, pin, city] = [...h.el.querySelectorAll<HTMLInputElement>('lc-form input')];
    for (const [input, value] of [[iban, 'IT60X0542811101000000123456'], [pin, 'hunter22'], [city, 'Bologna']] as const) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    await h.settle();
    save(h);
    await h.until(() => h.reports.length > 0, 'report');
    expect(h.reports.map((r) => r.error)).toEqual(['rejected: [sensitive] [sensitive] Bologna']);
  });
});
