import type { NodeDefinition } from 'schema';
import { columnTexts, plain, renderScreen } from './screen-testing';
import { stubViewportHeight } from './select-testing';

describe('links of the rows (href)', () => {
  let restore: () => void;
  beforeAll(() => (restore = stubViewportHeight()));
  afterAll(() => restore());
  const rows = [{ id: 7, filename: 'report.pdf', status: 'open' }];
  const dataSources = { data: { type: 'rest' as const, method: 'GET' as const, url: '/api/data' } };
  const download = '/api/issues/QD-1/attachments/{{ row.id }}/content';
  const node = (type: string): NodeDefinition =>
    ({
      type,
      source: 'data',
      columns: [{ field: 'filename', label: 'File', href: download }, { field: 'status', label: 'Status' }],
      rowActions: [
        { label: 'Download', href: download },
        { label: 'Closed only', enabledIf: "{{ row.status == 'closed' }}", href: download },
        { label: 'Open', onClick: [{ toast: 'opened {{ row.id }}' }] },
      ],
    }) as NodeDefinition;
  const links = (el: HTMLElement): string[] => [...el.querySelectorAll<HTMLAnchorElement>('td a.cell-link')].map((a) => a.getAttribute('href') ?? '');

  for (const type of ['table', 'dataTable', 'serverDataTable']) {
    it(`${type}: the value of a column with href is a link to the path of the row, the actions with href are links`, async () => {
      const server = type === 'serverDataTable';
      const h = await renderScreen({
        components: [node(type)],
        dataSources: server ? { data: { type: 'rest', method: 'POST', url: '/api/search', body: '{{ request }}' } } : dataSources,
        respond: () => (server ? { items: rows, total: 1, totals: {} } : rows),
      });
      await h.until(() => links(h.el).length === 1, 'rows');
      expect(links(h.el)).toEqual(['/api/issues/QD-1/attachments/7/content']);
      expect(plain(h.el.querySelector('td a.cell-link')?.textContent)).toBe('report.pdf');
      // The column without href stays text.
      expect(h.el.querySelectorAll('td a.cell-link')).toHaveLength(1);
      const actions = [...h.el.querySelectorAll<HTMLElement>('td .actions > span > *')];
      expect(actions.map((a) => [a.tagName, plain(a.textContent)])).toEqual([
        ['A', 'Download'],
        ['BUTTON', 'Closed only'],
        ['BUTTON', 'Open'],
      ]);
      expect(actions[0].getAttribute('href')).toBe('/api/issues/QD-1/attachments/7/content');
      // A disabled action with href opens nothing.
      expect((actions[1] as HTMLButtonElement).disabled).toBe(true);
      (actions[2] as HTMLButtonElement).click();
      await h.until(() => h.toasts.length === 1, 'action with steps');
      expect(h.toasts).toEqual(['opened 7']);
      expect(h.reports).toEqual([]);
    });
  }

  it('an address that does not resolve to a path of the same origin leaves the value as text, and is reported', async () => {
    const h = await renderScreen({
      components: [{ type: 'table', source: 'data', columns: [{ field: 'filename', label: 'File', href: '/files/{{ row.missing }}' }] } as NodeDefinition],
      dataSources,
      respond: () => rows,
    });
    await h.until(() => columnTexts(h.el, 0).length === 1, 'rows');
    expect(links(h.el)).toEqual([]);
    expect(columnTexts(h.el, 0)).toEqual(['report.pdf']);
    await h.until(() => h.reports.some((r) => r.source === 'href'), 'reported');
  });

  describe('addresses outside the application (externalHref)', () => {
    const pulls = [
      { title: 'Fix login', url: 'https://git.example.com/acme/app/pull/12' },
      { title: 'Plain http', url: 'http://git.example.com/acme/app/pull/13' },
      { title: 'Script', url: 'javascript:alert(1)' },
      { title: 'Relative', url: '/pull/15' },
      { title: 'Credentials', url: 'https://me:secret@git.example.com/pull/16' },
    ];
    const external = (type: string): NodeDefinition =>
      ({
        type,
        source: 'data',
        columns: [{ field: 'title', label: 'Pull request', externalHref: '{{ row.url }}' }],
        rowActions: [{ label: 'Open on the forge', externalHref: '{{ row.url }}' }],
      }) as NodeDefinition;

    for (const type of ['table', 'dataTable', 'serverDataTable']) {
      it(`${type}: only an https:// address of the row opens, in a new tab without access to this one`, async () => {
        const server = type === 'serverDataTable';
        const h = await renderScreen({
          components: [external(type)],
          dataSources: server ? { data: { type: 'rest', method: 'POST', url: '/api/search', body: '{{ request }}' } } : dataSources,
          respond: () => (server ? { items: pulls, total: pulls.length, totals: {} } : pulls),
        });
        await h.until(() => h.el.querySelectorAll('tbody tr td a.cell-link').length === 1, 'rows');
        const cells = [...h.el.querySelectorAll<HTMLAnchorElement>('td a.cell-link')];
        expect(cells.map((a) => [a.getAttribute('href'), a.target, a.rel, plain(a.textContent)])).toEqual([['https://git.example.com/acme/app/pull/12', '_blank', 'noopener noreferrer', 'Fix login']]);
        // The others stay text: no link for http, javascript:, a relative path or credentials.
        expect(columnTexts(h.el, 0)).toEqual(['Fix login', 'Plain http', 'Script', 'Relative', 'Credentials']);
        const actions = [...h.el.querySelectorAll<HTMLElement>('td .actions > span > *')];
        expect(actions.map((a) => a.tagName)).toEqual(['A', 'BUTTON', 'BUTTON', 'BUTTON', 'BUTTON']);
        expect([actions[0].getAttribute('href'), (actions[0] as HTMLAnchorElement).target, (actions[0] as HTMLAnchorElement).rel]).toEqual(['https://git.example.com/acme/app/pull/12', '_blank', 'noopener noreferrer']);
        expect(actions.slice(1).every((a) => (a as HTMLButtonElement).disabled)).toBe(true);
        expect(h.reports).toEqual([]);
      });
    }
  });

  for (const type of ['table', 'dataTable', 'serverDataTable']) {
    it(`${type}: the value of a column with onClick is a button that runs the steps with the row`, async () => {
      const server = type === 'serverDataTable';
      const h = await renderScreen({
        components: [{ type, source: 'data', columns: [{ field: 'filename', label: 'File', onClick: [{ toast: 'open {{ row.id }}' }] }] } as NodeDefinition],
        dataSources: server ? { data: { type: 'rest', method: 'POST', url: '/api/search', body: '{{ request }}' } } : dataSources,
        respond: () => (server ? { items: rows, total: 1, totals: {} } : rows),
      });
      await h.until(() => !!h.el.querySelector('td button.cell-link'), 'rows');
      const cell = h.el.querySelector<HTMLButtonElement>('td button.cell-link')!;
      expect(plain(cell.textContent)).toBe('report.pdf');
      cell.click();
      await h.until(() => h.toasts.length === 1, 'steps of the cell');
      expect(h.toasts).toEqual(['open 7']);
      expect(h.reports).toEqual([]);
    });
  }
});
