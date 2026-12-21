import type { DataRequest } from 'core';
import type { FieldDefinition, NodeDefinition } from 'schema';
import { inlineText, isEmptyValue, sameValue } from './inline-edit';
import { plain, renderScreen, type ScreenHarness } from './screen-testing';
import { stubViewportHeight } from './select-testing';

describe('inline editing in the form', () => {
  const labels = { yes: 'Yes', no: 'No', translate: (key: string, fallback: string) => (key === 'status.open' ? 'Open' : fallback) };

  describe('pure functions', () => {
    it('the text of a value: options translated, data labels, dates, lists', () => {
      const select: FieldDefinition = { name: 'status', type: 'select', optionKey: 'status' };
      expect(inlineText(select, 'open', 'en-GB', labels, null)).toBe('Open');
      expect(inlineText(select, 'open', 'en-GB', labels, { open: 'From the data' })).toBe('From the data');
      expect(inlineText({ name: 'due', type: 'date' }, '2026-11-26', 'en-GB', labels, null)).toBe('26/11/2026');
      expect(inlineText({ name: 'tags', type: 'tags' }, ['a', 'b'], 'en-GB', labels, null)).toBe('a, b');
      expect(inlineText({ name: 'title', type: 'text' }, '', 'en-GB', labels, null)).toBe('');
    });

    it('empty and unchanged values', () => {
      expect([null, undefined, '', '  ', []].every(isEmptyValue)).toBe(true);
      expect(isEmptyValue(0)).toBe(false);
      expect(sameValue(null, '')).toBe(true);
      expect(sameValue('a', 'a')).toBe(true);
      expect(sameValue(['a'], ['a', 'b'])).toBe(false);
    });
  });

  const form: NodeDefinition = {
    type: 'form',
    id: 'content',
    source: 'issue',
    edit: 'inline',
    fields: [
      { name: 'summary', type: 'text', label: 'Summary', display: 'heading', required: true, maxLength: 20 },
      { name: 'description', type: 'textarea', label: 'Description', emptyText: 'Add a description…' },
      { name: 'key', type: 'text', label: 'Key', readOnlyIf: '{{ true }}' },
    ],
    onSave: [{ call: 'patch' }, { toast: "{{ 'saved ' + field + '=' + string(value) }}" }],
  };
  const dataSources = {
    issue: { type: 'rest' as const, method: 'GET' as const, url: '/api/issue' },
    patch: { type: 'rest' as const, method: 'PATCH' as const, url: '/api/issue', body: '{{ {field: value} }}' },
  };
  const item = (h: ScreenHarness, label: string): HTMLElement =>
    [...h.el.querySelectorAll<HTMLElement>('nz-form-item')].find((i) => plain(i.querySelector('nz-form-label')?.textContent) === label)!;
  const view = (h: ScreenHarness, label: string): HTMLElement | null => item(h, label).querySelector<HTMLElement>('.view');
  const button = (h: ScreenHarness, label: string, name: string): HTMLButtonElement =>
    [...item(h, label).querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.getAttribute('aria-label') ?? plain(b.textContent)) === name)!;
  const key = (target: Element, name: string, init: KeyboardEventInit = {}): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
  };
  const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const patches = (h: ScreenHarness): unknown[] => h.requests.filter((r: DataRequest) => r.method === 'PATCH').map((r) => r.body);
  const open = async (): Promise<ScreenHarness> => {
    const h = await renderScreen({ components: [form], dataSources, respond: (r) => (r.method === 'GET' ? { summary: 'Broken login', description: null, key: 'ODT-1' } : {}) });
    await h.until(() => plain(view(h, 'Summary')?.textContent) === 'Broken login', 'values');
    return h;
  };

  it('shows the values as text: a heading, a placeholder when empty, a read-only field without a button', async () => {
    const h = await open();
    const summary = view(h, 'Summary')!;
    expect(summary.classList.contains('heading')).toBe(true);
    expect(summary.getAttribute('role')).toBe('button');
    expect(summary.getAttribute('tabindex')).toBe('0');
    expect(item(h, 'Summary').querySelector('nz-form-label')?.classList.contains('sr-only')).toBe(true);
    expect(plain(view(h, 'Description')!.textContent)).toBe('Add a description…');
    const locked = view(h, 'Key')!;
    expect(plain(locked.textContent)).toBe('ODT-1');
    expect(locked.hasAttribute('role')).toBe(false);
    expect(locked.hasAttribute('tabindex')).toBe(false);
    expect(h.el.querySelectorAll('input, textarea').length).toBe(0);
    expect(h.reports).toEqual([]);
  });

  it('a click opens only that field, focused; Enter confirms and runs onSave with field and value', async () => {
    const h = await open();
    view(h, 'Summary')!.click();
    await h.until(() => document.activeElement === item(h, 'Summary').querySelector('input'), 'focused editor');
    expect(h.el.querySelectorAll('input, textarea').length).toBe(1);
    const input = item(h, 'Summary').querySelector('input')!;
    type(input, 'Login fails');
    key(input, 'Enter');
    await h.until(() => h.toasts.includes('saved summary=Login fails'), 'saved');
    expect(patches(h)).toEqual([{ summary: 'Login fails' }]);
    await h.until(() => plain(view(h, 'Summary')?.textContent) === 'Login fails', 'closed with the new value');
    expect(document.activeElement).toBe(view(h, 'Summary'));
  });

  it('Escape and ✕ restore the value without saving', async () => {
    const h = await open();
    key(view(h, 'Summary')!, 'Enter');
    await h.settle();
    type(item(h, 'Summary').querySelector('input')!, 'Changed');
    key(item(h, 'Summary').querySelector('input')!, 'Escape');
    await h.until(() => plain(view(h, 'Summary')?.textContent) === 'Broken login', 'restored');
    view(h, 'Summary')!.click();
    await h.settle();
    type(item(h, 'Summary').querySelector('input')!, 'Changed again');
    button(h, 'Summary', 'Cancel').click();
    await h.until(() => plain(view(h, 'Summary')?.textContent) === 'Broken login', 'restored by the button');
    expect(patches(h)).toEqual([]);
  });

  it('the checks of the field keep the editor open with the message; nothing is sent', async () => {
    const h = await open();
    view(h, 'Summary')!.click();
    await h.settle();
    type(item(h, 'Summary').querySelector('input')!, '');
    button(h, 'Summary', 'Confirm').click();
    await h.until(() => plain(item(h, 'Summary').querySelector('.ant-form-item-explain')?.textContent) !== '', 'required message');
    expect(item(h, 'Summary').querySelector('input')).not.toBeNull();
    expect(patches(h)).toEqual([]);
  });

  it('a multi-line field saves with Ctrl+Enter; a confirm without changes runs nothing', async () => {
    const h = await open();
    view(h, 'Description')!.click();
    await h.settle();
    const area = item(h, 'Description').querySelector('textarea')!;
    expect([...item(h, 'Description').querySelectorAll('.editor-actions button')].map((b) => plain(b.textContent))).toEqual(['Save', 'Cancel']);
    key(area, 'Enter');
    await h.settle();
    expect(item(h, 'Description').querySelector('textarea')).not.toBeNull();
    type(area, 'Steps to reproduce');
    key(area, 'Enter', { ctrlKey: true });
    await h.until(() => h.toasts.includes('saved description=Steps to reproduce'), 'saved');
    view(h, 'Summary')!.click();
    await h.settle();
    button(h, 'Summary', 'Confirm').click();
    await h.until(() => view(h, 'Summary') !== null, 'closed');
    expect(patches(h)).toEqual([{ description: 'Steps to reproduce' }]);
  });

  it('opening a field closes the one already open, unchanged', async () => {
    const h = await open();
    view(h, 'Summary')!.click();
    await h.settle();
    type(item(h, 'Summary').querySelector('input')!, 'Half typed');
    view(h, 'Description')!.click();
    await h.settle();
    expect(plain(view(h, 'Summary')?.textContent)).toBe('Broken login');
    expect(item(h, 'Description').querySelector('textarea')).not.toBeNull();
  });

  it('a failed save keeps the editor open, with the field error of the service', async () => {
    const h = await renderScreen({
      components: [form],
      dataSources,
      respond: (r) => {
        if (r.method === 'PATCH') throw Object.assign(new Error('422'), { status: 422, fieldErrors: [{ path: '/summary', code: 'required' }] });
        return { summary: 'Broken login', description: null, key: 'ODT-1' };
      },
    });
    await h.until(() => view(h, 'Summary') !== null, 'values');
    view(h, 'Summary')!.click();
    await h.settle();
    type(item(h, 'Summary').querySelector('input')!, 'Rejected');
    button(h, 'Summary', 'Confirm').click();
    await h.until(() => plain(item(h, 'Summary').querySelector('.ant-form-item-explain')?.textContent) !== '', 'service error');
    expect((item(h, 'Summary').querySelector('input') as HTMLInputElement).value).toBe('Rejected');
  });

  describe('number fields', () => {
    const points: NodeDefinition = {
      type: 'form',
      source: 'issue',
      edit: 'inline',
      fields: [{ name: 'points', type: 'number', label: 'Points', min: 0, max: 999, step: 1 }],
      onSave: [{ call: 'patch' }, { toast: "{{ 'saved ' + field }}" }],
    };
    const openPoints = async (): Promise<ScreenHarness> => {
      const h = await renderScreen({ components: [points], dataSources, respond: (r) => (r.method === 'GET' ? { points: 3 } : {}) });
      await h.until(() => plain(view(h, 'Points')?.textContent) === '3', 'value');
      view(h, 'Points')!.click();
      await h.settle();
      return h;
    };

    it('an emptied number is saved as null, not as empty text', async () => {
      const h = await openPoints();
      const input = item(h, 'Points').querySelector('input')!;
      type(input, '');
      key(input, 'Enter');
      await h.until(() => h.toasts.includes('saved points'), 'saved');
      expect(patches(h)).toEqual([{ points: null }]);
    });

    it('Escape after a failed check puts back the old value, even if the text box reports its text as it goes', async () => {
      const h = await openPoints();
      const input = item(h, 'Points').querySelector('input')!;
      type(input, '1000');
      key(input, 'Enter');
      await h.until(() => plain(item(h, 'Points').querySelector('.ant-form-item-explain')?.textContent) !== '', 'max message');
      key(input, 'Escape');
      // The browser sends «change» from the text box being removed, after the value was put back.
      input.dispatchEvent(new Event('change'));
      await h.until(() => view(h, 'Points') !== null, 'closed');
      expect(plain(view(h, 'Points')!.textContent)).toBe('3');
      expect(patches(h)).toEqual([]);
    });
  });

  describe('choices, lookups, toggles and data fields', () => {
    let restoreHeight: () => void;
    beforeAll(() => (restoreHeight = stubViewportHeight()));
    afterAll(() => restoreHeight());
    afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

    const people = [
      { id: 1, name: 'Ada' },
      { id: 2, name: 'Linus' },
    ];
    const details: NodeDefinition = {
      type: 'form',
      source: 'issue',
      edit: 'inline',
      fields: [
        { name: 'assignee', type: 'lookup', label: 'Assignee', emptyText: 'Unassigned', lookup: { source: 'people', labelField: 'name' } },
        { name: 'priority', type: 'select', label: 'Priority', options: ['low', 'high'] },
        { name: 'blocked', type: 'checkbox', label: 'Blocked' },
      ],
      fieldsFrom: { source: 'fields', into: 'custom', nameField: 'key' },
      onSave: [{ call: 'patch' }, { toast: "{{ 'saved ' + field }}" }],
    };
    const sources = {
      ...dataSources,
      people: { type: 'rest' as const, method: 'GET' as const, url: '/api/people', params: { id: '{{ lookupKey }}' } },
      fields: { type: 'rest' as const, method: 'GET' as const, url: '/api/fields' },
    };
    const options = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.ant-select-item-option')];
    const openDetails = async (failPatch = false): Promise<ScreenHarness> => {
      const h = await renderScreen({
        components: [details],
        dataSources: sources,
        respond: (r) => {
          if (r.url === '/api/fields') return [{ key: 'reviewDate', label: 'Review date', type: 'date' }, { key: 'ticket', label: 'Ticket', type: 'text' }];
          if (r.url === '/api/people') return r.query?.['id'] === 2 ? [people[1]] : [people[0]];
          if (r.method === 'PATCH') {
            if (failPatch) throw new Error('500');
            return {};
          }
          return { assignee: 2, priority: 'low', blocked: false, custom: { reviewDate: null } };
        },
      });
      await h.until(() => plain(view(h, 'Assignee')?.textContent) === 'Linus', 'label of the lookup value');
      return h;
    };

    it('a lookup shows the label of its value, opens with its list and saves the value chosen, with no ✓', async () => {
      const h = await openDetails();
      view(h, 'Assignee')!.click();
      await h.until(() => options().length > 0, 'list open');
      expect(button(h, 'Assignee', 'Confirm')).toBeUndefined();
      expect(button(h, 'Assignee', 'Cancel')).toBeDefined();
      options().find((o) => plain(o.textContent) === 'Ada')!.click();
      await h.until(() => h.toasts.includes('saved assignee'), 'saved on pick');
      expect(patches(h)).toEqual([{ assignee: 1 }]);
      await h.until(() => plain(view(h, 'Assignee')?.textContent) === 'Ada', 'closed with the new label');
    });

    it('a select saves on pick; clearing a lookup confirms null and shows emptyText', async () => {
      const h = await openDetails();
      view(h, 'Priority')!.click();
      await h.until(() => options().length === 2, 'list open');
      options()[1].click();
      await h.until(() => h.toasts.includes('saved priority'), 'saved on pick');
      view(h, 'Assignee')!.click();
      await h.settle();
      (item(h, 'Assignee').querySelector('.ant-select-clear') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await h.until(() => h.toasts.includes('saved assignee'), 'cleared');
      expect(patches(h)).toEqual([{ priority: 'high' }, { assignee: null }]);
      await h.until(() => plain(view(h, 'Assignee')?.textContent) === 'Unassigned', 'empty text');
    });

    it('a checkbox saves at every change', async () => {
      const h = await openDetails();
      const box = (): HTMLInputElement => h.el.querySelector('[nz-checkbox] input[type=checkbox]') as HTMLInputElement;
      expect(box()).not.toBeNull();
      box().click();
      await h.until(() => h.toasts.includes('saved blocked'), 'saved at once');
      expect(patches(h)).toEqual([{ blocked: true }]);
      expect(box().checked).toBe(true);
    });

    it('a checkbox goes back to its old value when saving fails', async () => {
      const failing = await openDetails(true);
      const other = failing.el.querySelector('[nz-checkbox] input[type=checkbox]') as HTMLInputElement;
      other.click();
      await failing.until(() => patches(failing).length === 1, 'tried');
      await failing.until(() => !(failing.el.querySelector('[nz-checkbox] input[type=checkbox]') as HTMLInputElement).checked, 'back to the old value');
    });

    it('a field from the data is inline too; field is its full key', async () => {
      const h = await openDetails();
      await h.until(() => view(h, 'Review date') !== null, 'data field');
      view(h, 'Review date')!.click();
      await h.settle();
      expect(item(h, 'Review date').querySelector('nz-date-picker')).not.toBeNull();
      button(h, 'Review date', 'Cancel').click();
      await h.until(() => view(h, 'Review date') !== null, 'closed');
      view(h, 'Ticket')!.click();
      await h.settle();
      const input = item(h, 'Ticket').querySelector('input')!;
      type(input, 'T-1');
      key(input, 'Enter');
      await h.until(() => h.toasts.includes('saved custom.ticket'), 'saved with the full key');
      expect(patches(h)).toEqual([{ 'custom.ticket': 'T-1' }]);
      expect(h.reports).toEqual([]);
    });
  });

  describe('drafts', () => {
    type Issue = Record<string, unknown>;
    const draftForm = { ...form, id: 'content', drafts: true, fields: [...form.fields!, { name: 'done', type: 'checkbox', label: 'Done' }] } as NodeDefinition;
    const reload: NodeDefinition = { type: 'button', label: 'Reload', onClick: [{ refresh: 'issue' }] };

    /** A form on an issue that the test can change «as another user», and a button that reads it again. */
    const openDraft = async (options: { node?: NodeDefinition; more?: NodeDefinition[]; url?: string; patch?: (body: Issue) => unknown } = {}): Promise<{ h: ScreenHarness; saved: Issue; again: () => Promise<void> }> => {
      const saved: Issue = { summary: 'Broken login', description: null, key: 'ODT-1', done: false };
      const h = await renderScreen({
        components: [options.node ?? draftForm, reload, ...(options.more ?? [])],
        dataSources: { ...dataSources, issue: { ...dataSources.issue, url: options.url ?? '/api/issue' } },
        respond: (r) => {
          if (r.method === 'GET') return { ...saved };
          if (options.patch) return options.patch(r.body as Issue);
          Object.assign(saved, r.body);
          return {};
        },
      });
      await h.until(() => view(h, 'Summary') !== null, 'values');
      return { h, saved, again: async () => (press(h, 'Reload'), h.settle()) };
    };
    const press = (h: ScreenHarness, name: string): void => [...h.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => plain(b.textContent) === name)!.click();
    const box = (h: ScreenHarness, label: string): HTMLInputElement | HTMLTextAreaElement => item(h, label).querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
    const write = async (h: ScreenHarness, label: string, text: string): Promise<void> => {
      view(h, label)!.click();
      await h.settle();
      type(box(h, label), text);
      await h.settle();
    };
    const notice = (h: ScreenHarness, label: string): HTMLElement | null => item(h, label).querySelector<HTMLElement>('.draft-notice');

    it('a changed field stays open when another opens, an unchanged one closes; each saves only itself', async () => {
      const { h } = await openDraft();
      await write(h, 'Summary', 'Half typed');
      await write(h, 'Description', 'Steps');
      expect(box(h, 'Summary').value).toBe('Half typed');
      button(h, 'Description', 'Save').click();
      await h.until(() => view(h, 'Description') !== null, 'description saved');
      expect(patches(h)).toEqual([{ description: 'Steps' }]);
      expect(box(h, 'Summary').value).toBe('Half typed');
      button(h, 'Summary', 'Cancel').click();
      await h.settle();
      view(h, 'Summary')!.click();
      await h.settle();
      view(h, 'Description')!.click();
      await h.settle();
      expect(plain(view(h, 'Summary')?.textContent)).toBe('Broken login');
      expect(h.reports).toEqual([]);
    });

    it('a reload updates the fields without unsaved text and leaves the others as they are', async () => {
      const { h, saved, again } = await openDraft();
      await write(h, 'Summary', 'Half typed');
      saved['description'] = 'Written by someone else';
      await again();
      expect(plain(view(h, 'Description')?.textContent)).toBe('Written by someone else');
      expect(box(h, 'Summary').value).toBe('Half typed');
      expect(notice(h, 'Summary')).toBeNull();
      // Open and not changed: it follows the saved value.
      view(h, 'Description')!.click();
      await h.settle();
      saved['description'] = 'Written again';
      await again();
      expect(box(h, 'Description').value).toBe('Written again');
      expect(notice(h, 'Description')).toBeNull();
    });

    it('a saved value changed under the text asks which one stays, and blocks the save until then', async () => {
      const { h, saved, again } = await openDraft();
      await write(h, 'Summary', 'Mine');
      saved['summary'] = '<b>Theirs</b>';
      await again();
      expect(notice(h, 'Summary')!.querySelector('[role=alert]')!.textContent).toContain('<b>Theirs</b>');
      expect(notice(h, 'Summary')!.querySelector('b')).toBeNull();
      expect(button(h, 'Summary', 'Confirm').disabled).toBe(true);
      key(box(h, 'Summary'), 'Enter');
      await h.settle();
      expect(patches(h)).toEqual([]);

      button(h, 'Summary', 'Keep mine').click();
      await h.until(() => document.activeElement === box(h, 'Summary'), 'focus back in the text');
      expect(notice(h, 'Summary')).toBeNull();
      expect(box(h, 'Summary').value).toBe('Mine');
      await again();
      expect(notice(h, 'Summary')).toBeNull();
      button(h, 'Summary', 'Confirm').click();
      await h.until(() => plain(view(h, 'Summary')?.textContent) === 'Mine', 'saved over theirs');
      expect(patches(h)).toEqual([{ summary: 'Mine' }]);
    });

    it('«Use theirs», ✕ and Escape close the editor with the value saved now', async () => {
      const { h, saved, again } = await openDraft();
      const closers: (() => void)[] = [() => button(h, 'Summary', 'Use theirs').click(), () => button(h, 'Summary', 'Cancel').click(), () => key(box(h, 'Summary'), 'Escape')];
      for (const [i, close] of closers.entries()) {
        await write(h, 'Summary', 'Mine');
        saved['summary'] = `Theirs ${i}`;
        await again();
        close();
        await h.until(() => view(h, 'Summary') !== null, 'closed');
        expect(plain(view(h, 'Summary')!.textContent)).toBe(`Theirs ${i}`);
        expect(document.activeElement).toBe(view(h, 'Summary'));
      }
      expect(patches(h)).toEqual([]);
    });

    it('a saved value equal to the text closes the editor, with no notice', async () => {
      const { h, saved, again } = await openDraft();
      await write(h, 'Summary', 'Same idea');
      saved['summary'] = 'Same idea';
      await again();
      expect(plain(view(h, 'Summary')?.textContent)).toBe('Same idea');
      expect(notice(h, 'Summary')).toBeNull();
    });

    it('a refused save that reads the source again keeps the text and shows the notice', async () => {
      let refused = true;
      const node = { ...draftForm, onSave: [{ call: 'patch', onError: [{ refresh: 'issue' }] }] } as NodeDefinition;
      const { h, saved } = await openDraft({
        node,
        patch: () => {
          if (refused) throw Object.assign(new Error('409'), { status: 409 });
          return {};
        },
      });
      await write(h, 'Description', 'Other text');
      await write(h, 'Summary', 'Mine');
      saved['summary'] = 'Theirs';
      key(box(h, 'Summary'), 'Enter');
      await h.until(() => notice(h, 'Summary') !== null, 'notice');
      expect(box(h, 'Summary').value).toBe('Mine');
      expect(box(h, 'Description').value).toBe('Other text');
      refused = false;
      button(h, 'Summary', 'Keep mine').click();
      await h.settle();
      key(box(h, 'Summary'), 'Enter');
      await h.until(() => view(h, 'Summary') !== null, 'saved');
      expect(patches(h).length).toBe(2);
    });

    it('a save in progress blocks only its field, and does not take the focus from the one being written', async () => {
      let answer: () => void = () => undefined;
      const { h } = await openDraft({ patch: () => new Promise((resolve) => (answer = () => resolve({}))) });
      await write(h, 'Summary', 'Slow');
      button(h, 'Summary', 'Confirm').click();
      await h.until(() => patches(h).length === 1 && box(h, 'Summary').readOnly, 'sent, its field blocked');
      await write(h, 'Description', 'Meanwhile');
      box(h, 'Description').focus();
      expect(box(h, 'Description').readOnly).toBe(false);
      answer();
      await h.until(() => plain(view(h, 'Summary')?.textContent) === 'Slow', 'saved');
      expect(document.activeElement).toBe(box(h, 'Description'));
      expect(box(h, 'Description').value).toBe('Meanwhile');
    });

    it('a checkbox and the set and focus steps leave the unsaved text alone', async () => {
      const more: NodeDefinition[] = [
        { type: 'button', label: 'Write', onClick: [{ set: { form: 'content', path: 'form.description', value: 'From a step' } }] } as NodeDefinition,
        { type: 'button', label: 'Go', onClick: [{ focus: { component: 'content', field: 'description' } }] } as NodeDefinition,
      ];
      const { h } = await openDraft({ more });
      await write(h, 'Summary', 'Mine');
      h.el.querySelector<HTMLInputElement>('[nz-checkbox] input')!.click();
      await h.until(() => patches(h).length === 1, 'checkbox saved');
      expect(box(h, 'Summary').value).toBe('Mine');
      press(h, 'Go');
      await h.settle();
      expect(box(h, 'Summary').value).toBe('Mine');
      press(h, 'Write');
      await h.settle();
      expect(box(h, 'Summary').value).toBe('Mine');
      expect(box(h, 'Description').value).toBe('From a step');
      expect(patches(h)).toEqual([{ done: true }]);
    });

    it('a field that becomes read-only keeps its unsaved text, which can only be discarded', async () => {
      const node = { ...draftForm, fields: [{ name: 'summary', type: 'text', label: 'Summary', readOnlyIf: '{{ form.done == true }}' }, { name: 'done', type: 'checkbox', label: 'Done' }, { name: 'description', type: 'textarea', label: 'Description', visibleIf: '{{ form.done != true }}' }] } as NodeDefinition;
      const { h, saved, again } = await openDraft({ node });
      await write(h, 'Summary', 'Mine');
      await write(h, 'Description', 'Also mine');
      saved['done'] = true;
      await again();
      for (const [label, text] of [['Summary', 'Mine'], ['Description', 'Also mine']]) {
        expect(box(h, label)).toBeNull();
        expect(plain(notice(h, label)!.querySelector('.draft-value')!.textContent)).toBe(text);
        expect([...notice(h, label)!.querySelectorAll('button')].map((b) => plain(b.textContent))).toEqual(['Discard my text']);
        button(h, label, 'Discard my text').click();
        await h.settle();
      }
      expect(plain(view(h, 'Summary')?.textContent)).toBe('Broken login');
      expect(item(h, 'Description')).toBeUndefined();
      expect(patches(h)).toEqual([]);
      expect(h.reports).toEqual([]);
    });

    it('a value that locks its own field can still be saved', async () => {
      const node = { ...draftForm, fields: [{ name: 'summary', type: 'text', label: 'Summary', readOnlyIf: "{{ form.summary == 'Closed' }}" }] } as NodeDefinition;
      const { h } = await openDraft({ node });
      await write(h, 'Summary', 'Closed');
      expect(notice(h, 'Summary')).toBeNull();
      button(h, 'Summary', 'Confirm').click();
      await h.until(() => patches(h).length === 1, 'saved');
    });

    it('the answer to another request is another record: the text does not move to it', async () => {
      const next: NodeDefinition = { type: 'button', label: 'Next', onClick: [{ set: { path: 'state.id', value: '2' } }, { refresh: 'issue' }] } as NodeDefinition;
      const { h, saved } = await openDraft({ url: "/api/issues/{{ has(state.id) ? 'b' : 'a' }}", more: [next] });
      expect(plain(view(h, 'Summary')?.textContent)).toBe('Broken login');
      await write(h, 'Description', 'For the first');
      saved['summary'] = 'Second issue';
      press(h, 'Next');
      await h.until(() => plain(view(h, 'Summary')?.textContent) === 'Second issue', 'second record');
      expect(view(h, 'Description')).not.toBeNull();
      expect(plain(view(h, 'Description')!.textContent)).toBe('Add a description…');
    });

    it('onChange sees the text once, when it is finished, and a reload before then keeps it', async () => {
      const node = { ...draftForm, fields: [{ name: 'summary', type: 'text', label: 'Summary', onChange: [{ toast: '{{ value }}' }] }] } as NodeDefinition;
      const { h, again } = await openDraft({ node });
      await write(h, 'Summary', 'Not finished');
      await again();
      expect(box(h, 'Summary').value).toBe('Not finished');
      expect(h.toasts).toEqual([]);
      box(h, 'Summary').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await h.until(() => h.toasts.length > 0, 'onChange');
      expect(h.toasts).toEqual(['Not finished']);
    });
  });
});
