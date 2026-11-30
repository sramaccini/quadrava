import type { NodeDefinition } from 'schema';
import { columnTexts, renderScreen } from './screen-testing';
import { stubViewportHeight } from './select-testing';

describe('progress cells', () => {
  let restore: () => void;
  beforeAll(() => (restore = stubViewportHeight()));
  afterAll(() => restore());
  const rows = [
    { type: 'Bug', share: 45 },
    { type: 'Story', share: 130 },
    { type: 'Task', share: null },
    { type: 'Epic', share: 'n/a' },
  ];
  const dataSources = { data: { type: 'rest' as const, method: 'GET' as const, url: '/api/data' } };

  for (const type of ['table', 'dataTable', 'serverDataTable']) {
    it(`${type}: a value from 0 to 100 is a bar filled as far as the value, with the number as its text`, async () => {
      const server = type === 'serverDataTable';
      const h = await renderScreen({
        components: [{ type, source: 'data', columns: [{ field: 'type', label: 'Type' }, { field: 'share', label: 'Share', format: 'progress' }] } as NodeDefinition],
        dataSources: server ? { data: { type: 'rest', method: 'POST', url: '/api/search', body: '{{ request }}' } } : dataSources,
        respond: () => (server ? { items: rows, total: rows.length, totals: {} } : rows),
      });
      await h.until(() => columnTexts(h.el, 1).length === 4, 'rows');
      expect(columnTexts(h.el, 1)).toEqual(['45 %', '130 %', '', 'n/a']);
      const fills = [...h.el.querySelectorAll<HTMLElement>('td .progress .fill')].map((f) => f.style.width);
      expect(fills).toEqual(['45%', '100%']);
      // The bar only repeats the number: screen readers read the text.
      expect([...h.el.querySelectorAll('td .progress .track')].every((t) => t.getAttribute('aria-hidden') === 'true')).toBe(true);
      expect(h.reports).toEqual([]);
    });
  }
});
