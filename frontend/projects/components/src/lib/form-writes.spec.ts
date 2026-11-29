import type { DataRequest } from 'core';
import type { NodeDefinition } from 'schema';
import { plain, renderScreen, type ScreenHarness } from './screen-testing';

const item = (h: ScreenHarness, label: string): HTMLElement | undefined =>
  [...h.el.querySelectorAll<HTMLElement>('nz-form-item')].find((i) => plain(i.querySelector('nz-form-label')?.textContent) === label);
const control = (h: ScreenHarness, label: string): HTMLInputElement | HTMLTextAreaElement | null => item(h, label)?.querySelector('input, textarea') ?? null;
const type = (h: ScreenHarness, label: string, value: string): void => {
  const input = control(h, label)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('change'));
};
const button = (h: ScreenHarness, text: string): HTMLButtonElement => [...h.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => plain(b.textContent) === text)!;
const writes = (h: ScreenHarness): DataRequest[] => h.requests.filter((r) => r.method !== 'GET');

describe('steps that write the fields of a form', () => {
  const dataSources = {
    issue: { type: 'rest' as const, method: 'GET' as const, url: '/api/issue' },
    save: { type: 'rest' as const, method: 'PUT' as const, url: '/api/issue', body: '{{ formFields }}' },
  };

  it('onChange of a field writes another field of the same form as typed; nothing is sent until Save', async () => {
    const form: NodeDefinition = {
      type: 'form',
      fields: [
        {
          name: 'kind',
          type: 'text',
          label: 'Type',
          // The template only goes into a description the user has not written.
          onChange: [{ set: { path: 'form.description', value: "{{ form.description == null || form.description == '' ? 'Steps for a ' + value : form.description }}" } }],
        },
        { name: 'description', type: 'textarea', label: 'Description' },
      ],
      actions: [{ label: 'Save', onClick: [{ call: 'save' }, { toast: 'saved' }] }],
    };
    const h = await renderScreen({ components: [form], dataSources, respond: () => ({}) });
    type(h, 'Type', 'bug');
    await h.until(() => control(h, 'Description')?.value === 'Steps for a bug', 'template written');
    type(h, 'Type', 'task');
    await h.settle();
    expect(control(h, 'Description')?.value).toBe('Steps for a bug');
    expect(writes(h)).toEqual([]);
    button(h, 'Save').click();
    await h.until(() => h.toasts.includes('saved'), 'saved');
    expect(writes(h)[0].body).toEqual({ kind: 'task', description: 'Steps for a bug' });
    expect(h.reports).toEqual([]);
  });

  it('a step outside the form names it by id: an inline form opens the editor with the value, and saves only on Save', async () => {
    const h = await renderScreen({
      components: [
        {
          type: 'form',
          id: 'issue-form',
          source: 'issue',
          edit: 'inline',
          fields: [{ name: 'description', type: 'textarea', label: 'Description' }],
          onSave: [{ call: 'save' }, { toast: 'saved' }],
        },
        // The value sees the values of the form it writes.
        { type: 'button', label: 'Apply template', onClick: [{ set: { form: 'issue-form', path: 'form.description', value: "{{ form.description + '\\n\\n## Steps' }}" } }] },
      ],
      dataSources,
      respond: (r) => (r.method === 'GET' ? { description: 'It breaks' } : {}),
    });
    await h.until(() => plain(h.el.querySelector('lc-form .view')?.textContent) === 'It breaks', 'value shown');
    button(h, 'Apply template').click();
    await h.until(() => control(h, 'Description')?.value === 'It breaks\n\n## Steps', 'editor open with the value');
    expect(writes(h)).toEqual([]);
    button(h, 'Save').click();
    await h.until(() => h.toasts.includes('saved'), 'saved');
    expect(writes(h)[0].body).toEqual({ description: 'It breaks\n\n## Steps' });
    expect(h.reports).toEqual([]);
  });

  it('a form or a field that is not there is a diagnostic; the steps after it still run', async () => {
    const h = await renderScreen({
      components: [
        { type: 'form', id: 'issue-form', fields: [{ name: 'title', type: 'text', label: 'Title' }] },
        {
          type: 'button',
          label: 'Write',
          onClick: [{ set: { form: 'other', path: 'form.title', value: 'x' } }, { set: { form: 'issue-form', path: 'form.missing', value: 'x' } }, { set: { path: 'form.title', value: 'x' } }, { toast: 'after' }],
        },
      ],
      dataSources,
    });
    button(h, 'Write').click();
    await h.until(() => h.toasts.includes('after'), 'steps went on');
    expect(h.reports.map((r) => r.error)).toEqual(['no form other on the screen', 'no field missing in the form', 'not run by a form: name the form with form']);
    expect(control(h, 'Title')?.value).toBe('');
  });
});

describe('the data source of the fields of a form reads the form', () => {
  it('fieldsFrom follows a value of the form: it reloads when the resolved request changes', async () => {
    const h = await renderScreen({
      components: [
        {
          type: 'form',
          fields: [{ name: 'kind', type: 'text', label: 'Type' }],
          fieldsFrom: { source: 'fields', into: 'custom' },
        },
      ],
      dataSources: { fields: { type: 'rest', method: 'GET', url: '/api/fields', params: { type: '{{ form.kind }}' } } },
      respond: (r) => [{ name: r.query?.['type'] === 'bug' ? 'severity' : 'size', type: 'text', label: r.query?.['type'] === 'bug' ? 'Severity' : 'Size' }],
    });
    await h.until(() => !!item(h, 'Size'), 'fields of every type');
    type(h, 'Type', 'bug');
    await h.until(() => !!item(h, 'Severity'), 'fields of the type');
    expect(item(h, 'Size')).toBeUndefined();
    expect(h.requests.map((r) => r.query)).toEqual([{}, { type: 'bug' }]);
    expect(h.reports).toEqual([]);
  });
});
