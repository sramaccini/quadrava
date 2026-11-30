import type { NodeDefinition } from 'schema';
import { plain, renderScreen, type ScreenHarness } from './screen-testing';

const control = (h: ScreenHarness, label: string): HTMLInputElement | null =>
  [...h.el.querySelectorAll<HTMLElement>('nz-form-item')].find((i) => plain(i.querySelector('nz-form-label')?.textContent) === label)?.querySelector('input') ?? null;
/** Dispatches a key as the browser does and tells whether a listener cancelled it: a cancelled keydown types nothing. */
const cancelled = (target: Element, key: string, type = 'keydown'): boolean => {
  const event = type === 'click' ? new MouseEvent('click', { bubbles: true, cancelable: true }) : new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('keys typed in a form', () => {
  it('a field of a normal form lets every key through to its text box', async () => {
    const form: NodeDefinition = { type: 'form', fields: [{ name: 'name', type: 'text', label: 'Name' }] };
    const h = await renderScreen({ components: [form] });
    const input = control(h, 'Name')!;
    expect(['a', 'Z', '1', ' ', 'Enter', 'Escape', 'Backspace'].filter((key) => cancelled(input, key))).toEqual([]);
    expect(h.reports).toEqual([]);
  });

  it('a field that cannot be changed in an inline form does not cancel clicks and keys on its value', async () => {
    const form: NodeDefinition = {
      type: 'form',
      edit: 'inline',
      onSave: [{ toast: 'saved' }],
      fields: [
        { name: 'key', type: 'text', label: 'Key', readOnlyIf: '{{ true }}' },
        { name: 'name', type: 'text', label: 'Name' },
      ],
    };
    const h = await renderScreen({ components: [form] });
    const view = h.el.querySelector<HTMLElement>('.view:not(.editable)')!;
    expect(view).toBeTruthy();
    expect([cancelled(view, '', 'click'), cancelled(view, 'Enter'), cancelled(view, ' ')]).toEqual([false, false, false]);
    // The editor of an inline field lets ordinary keys through too.
    h.el.querySelector<HTMLElement>('.view.editable')!.click();
    await h.until(() => !!control(h, 'Name'), 'editor open');
    expect(['a', '1', ' '].filter((key) => cancelled(control(h, 'Name')!, key))).toEqual([]);
  });
});
