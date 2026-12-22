import type { NodeDefinition } from 'schema';
import { plain, renderScreen, type ScreenHarness } from './screen-testing';
import { openSelect, stubViewportHeight } from './select-testing';

describe('datatable', () => {
  let restore: () => void;
  beforeAll(() => (restore = stubViewportHeight()));
  afterAll(() => restore());
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

  const rows = [
    { id: 1, account: 'Bank', category: 'Rent', amount: -1200, data: '2026-09-01', note: 'Milan office' },
    { id: 2, account: 'Cash', category: 'Supplies', amount: -35.5, data: '2026-09-03', note: 'Stationery' },
    { id: 3, account: 'Bank', category: 'Sales', amount: 4800, data: '2026-09-10', note: 'Invoice Smith' },
    { id: 4, account: 'Bank', category: 'Supplies', amount: -90, data: '2026-10-02', note: 'Toner' },
    { id: 5, account: 'Cash', category: 'Sales', amount: 120, data: '2026-10-05', note: 'Counter sale' },
  ];
  const table = (extra: Record<string, unknown> = {}): NodeDefinition =>
    ({
      type: 'dataTable',
      source: 'transactions',
      columns: [
        { field: 'data', label: 'Date', format: 'date', sortable: true, filter: 'date' },
        { field: 'account', label: 'Account', filter: 'select', groupable: true, sortable: true },
        { field: 'category', label: 'Category', filter: 'select', groupable: true },
        { field: 'note', label: 'Notes', filter: 'text' },
        { field: 'amount', label: 'Amount', format: 'currency', sortable: true, filter: 'number', aggregate: 'sum' },
      ],
      ...extra,
    }) as NodeDefinition;
  const dataSources = { transactions: { type: 'rest' as const, method: 'GET' as const, url: '/api/transactions' } };
  const render = (extra: Record<string, unknown> = {}): Promise<ScreenHarness> => renderScreen({ components: [table(extra)], dataSources, respond: () => rows });
  const bodyRows = (h: ScreenHarness): string[][] =>
    [...h.el.querySelectorAll('lc-data-table tbody tr:not(.ant-table-placeholder)')].map((tr) => [...tr.querySelectorAll('td')].map((td) => plain(td.textContent)));
  const count = (h: ScreenHarness): string => plain(h.el.querySelector('lc-data-table .count')?.textContent);
  const header = (h: ScreenHarness, text: string): HTMLElement => [...h.el.querySelectorAll<HTMLElement>('lc-data-table th')].find((th) => plain(th.textContent).startsWith(text))!;
  const openFilter = async (h: ScreenHarness, column: string): Promise<HTMLElement> => {
    header(h, column).querySelector<HTMLButtonElement>('button.lc-filter-trigger')!.click();
    const panel = (): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('.ant-dropdown .filter-panel')].find((p) => p.getAttribute('aria-label') === 'Filter ' + column);
    await h.until(() => !!panel(), 'filter open');
    return panel()!;
  };

  it('rows, count, grand total and in-page sorting', async () => {
    const h = await render();
    await h.until(() => bodyRows(h).length === 5, 'rows');
    expect(count(h)).toBe('5 of 5 rows');
    expect(plain(h.el.querySelector('lc-data-table tfoot')?.textContent)).toContain('€3,594.50');
    header(h, 'Amount').click();
    await h.settle();
    expect(bodyRows(h).map((r) => r[4])).toEqual(['-€1,200.00', '-€90.00', '-€35.50', '€120.00', '€4,800.00']);
  });

  it('filters from the header: text, choice and range; the button clears them all', async () => {
    const h = await render();
    await h.until(() => bodyRows(h).length === 5, 'rows');
    const text = await openFilter(h, 'Notes');
    const input = text.querySelector('input') as HTMLInputElement;
    input.value = 'counter';
    input.dispatchEvent(new Event('input'));
    await h.until(() => bodyRows(h).length === 1, 'text filter (after the pause)');
    expect(bodyRows(h).map((r) => r[3])).toEqual(['Counter sale']);
    expect(header(h, 'Notes').querySelector('.lc-filter-trigger.active')).not.toBeNull();
    input.value = '';
    input.dispatchEvent(new Event('input'));
    await h.until(() => bodyRows(h).length === 5, 'text filter removed');
    const select = await openFilter(h, 'Account');
    const options = [...select.querySelectorAll<HTMLElement>('label[nz-checkbox]')];
    expect(options.map((o) => plain(o.textContent))).toEqual(['Bank', 'Cash']);
    (options[1].querySelector('input') as HTMLInputElement).click();
    await h.settle();
    expect(count(h)).toBe('2 of 5 rows');
    expect(plain(h.el.querySelector('lc-data-table tfoot')?.textContent)).toContain('€84.50');
    const number = await openFilter(h, 'Amount');
    const [from] = [...number.querySelectorAll<HTMLInputElement>('input')];
    from.value = '0';
    from.dispatchEvent(new Event('input'));
    await h.settle();
    expect(bodyRows(h).map((r) => r[3])).toEqual(['Counter sale']);
    ([...h.el.querySelectorAll('lc-data-table .toolbar button')].find((b) => plain(b.textContent).includes('Clear filters')) as HTMLButtonElement).click();
    await h.settle();
    expect(count(h)).toBe('5 of 5 rows');
  });

  it('groups on two levels with count and totals; groups close; the grouping can be changed', async () => {
    const h = await render({ groupBy: ['account', 'category'], pageSize: 20 });
    await h.until(() => bodyRows(h).length > 0, 'rows');
    const groups = (): string[] => [...h.el.querySelectorAll('lc-data-table tr.group-row')].map((tr) => plain(tr.querySelector('.group-label')?.textContent));
    expect(groups()).toEqual(['Account: Bank (3)', 'Category: Rent (1)', 'Category: Sales (1)', 'Category: Supplies (1)', 'Account: Cash (2)', 'Category: Sales (1)', 'Category: Supplies (1)']);
    const banca = h.el.querySelector('lc-data-table tr.group-row') as HTMLElement;
    expect(plain(banca.querySelectorAll('td')[4].textContent)).toBe('€3,510.00');
    const toggle = banca.querySelector('button.toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    await h.settle();
    expect(groups()).toEqual(['Account: Bank (3)', 'Account: Cash (2)', 'Category: Sales (1)', 'Category: Supplies (1)']);
    // Grouping changed by the user: by category only.
    const options = await openSelect(h.el.querySelector('lc-data-table .toolbar nz-select')!, () => h.settle());
    options.find((o) => plain(o.textContent) === 'Account')!.click();
    await h.until(() => groups()[0] === 'Category: Rent (1)', 'new grouping');
    expect(groups()).toEqual(['Category: Rent (1)', 'Category: Sales (2)', 'Category: Supplies (2)']);
  });

  it('a column with groupLabel writes the header of its groups, with value and text', async () => {
    const columns = (table() as unknown as { columns: Record<string, unknown>[] }).columns;
    const h = await render({
      groupBy: ['account', 'category'],
      pageSize: 20,
      columns: columns.map((c) =>
        c['field'] === 'account'
          ? { ...c, groupLabel: '{{ text }}', valueKeys: { Bank: 'lc.yes' } }
          : c['field'] === 'category'
            ? { ...c, groupLabel: "{{ value == 'Rent' ? 'Fixed costs' : text }}" }
            : c,
      ),
    });
    await h.until(() => h.el.querySelectorAll('lc-data-table tr.group-row').length === 7, 'groups');
    const groups = [...h.el.querySelectorAll('lc-data-table tr.group-row .group-label')].map((g) => plain(g.textContent));
    expect(groups.slice(0, 3)).toEqual(['Yes (3)', 'Fixed costs (1)', 'Sales (1)']);
    expect(groups[4]).toBe('Cash (2)');
    expect(h.el.querySelector('lc-data-table tr.group-row button.toggle')?.getAttribute('aria-label')).toBe('Expand or collapse the group Yes');
    expect(h.reports).toEqual([]);
  });

  it('a column takes its text and badge colour from other fields of the row; filters and groups keep the value', async () => {
    const issues = [
      { id: 1, status: 'in_review', statusLabel: 'In review', category: 'in_progress' },
      { id: 2, status: 'done', statusLabel: 'Shipped', category: 'complete' },
      { id: 3, status: 'in_review', statusLabel: 'Being reviewed', category: 'in_progress' },
      { id: 4, status: 'new', statusLabel: '', category: 'other' },
    ];
    const h = await renderScreen({
      components: [
        {
          type: 'dataTable',
          source: 'transactions',
          groupBy: [],
          columns: [
            { field: 'id', label: 'Id' },
            { field: 'status', label: 'Status', format: 'badge', textField: 'statusLabel', toneField: 'category', tones: { in_progress: 'primary', complete: 'success' }, badges: { new: 'danger' }, filter: 'select', groupable: true },
          ],
        } as NodeDefinition,
      ],
      dataSources,
      respond: () => issues,
    });
    await h.until(() => bodyRows(h).length === 4, 'rows');
    expect(bodyRows(h).map((r) => r[1])).toEqual(['In review', 'Shipped', 'Being reviewed', 'new']);
    const tags = [...h.el.querySelectorAll<HTMLElement>('lc-data-table tbody nz-tag')];
    expect(tags.map((t) => [...t.classList].find((c) => c.startsWith('ant-tag-')))).toEqual(['ant-tag-processing', 'ant-tag-success', 'ant-tag-processing', 'ant-tag-error']);

    // The options show the text of the first row with each value and filter on the value.
    const panel = await openFilter(h, 'Status');
    const options = [...panel.querySelectorAll<HTMLElement>('label[nz-checkbox]')];
    expect(options.map((o) => plain(o.textContent))).toEqual(['Shipped', 'In review', 'new']);
    (options[1].querySelector('input') as HTMLInputElement).click();
    await h.until(() => bodyRows(h).length === 2, 'filtered');
    expect(bodyRows(h).map((r) => r[0])).toEqual(['1', '3']);
    expect(h.reports).toEqual([]);
  });

  it('the headers of the groups of such a column show the text of the first row', async () => {
    const issues = [
      { id: 1, status: 'in_review', statusLabel: 'In review' },
      { id: 2, status: 'in_review', statusLabel: 'Being reviewed' },
      { id: 3, status: 'done', statusLabel: 'Shipped' },
    ];
    const h = await renderScreen({
      components: [{ type: 'dataTable', source: 'transactions', groupBy: ['status'], pageSize: 20, columns: [{ field: 'id', label: 'Id' }, { field: 'status', label: 'Status', textField: 'statusLabel', groupable: true }] } as NodeDefinition],
      dataSources,
      respond: () => issues,
    });
    await h.until(() => h.el.querySelectorAll('lc-data-table tr.group-row').length === 2, 'groups');
    expect([...h.el.querySelectorAll('lc-data-table tr.group-row .group-label')].map((g) => plain(g.textContent))).toEqual(['Status: Shipped (1)', 'Status: In review (2)']);
    expect(h.reports).toEqual([]);
  });

  it('paging also counts the group headers', async () => {
    const h = await render({ groupBy: ['account'], pageSize: 5 });
    await h.until(() => bodyRows(h).length === 5, 'first page');
    // 2 groups + 5 rows = 7 elements: two pages.
    expect(h.el.querySelectorAll('lc-data-table .ant-pagination-item')).toHaveLength(2);
    (h.el.querySelectorAll('lc-data-table .ant-pagination-item')[1] as HTMLElement).click();
    await h.settle();
    expect(bodyRows(h)).toHaveLength(2);
  });

  describe('large volumes', () => {
    const many = Array.from({ length: 20000 }, (_, i) => ({
      id: i,
      account: ['Bank A', 'Bank B', 'Cash'][i % 3],
      category: ['Rent', 'Utilities', 'Salaries', 'Sales', 'Suppliers', 'Sundries'][i % 6],
      amount: ((i * 37) % 5000) - 2500,
      data: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
      note: `Transaction number ${i}`,
    }));

    it('20,000 rows: only the page is drawn; groups, filters and sorting stay fast', async () => {
      const started = performance.now();
      const h = await renderScreen({ components: [table({ groupBy: ['account', 'category'] })], dataSources, respond: () => many });
      await h.until(() => bodyRows(h).length === 10, 'first page');
      const firstRender = performance.now() - started;
      expect(count(h)).toBe('20000 of 20000 rows');
      expect(h.el.querySelectorAll('lc-data-table tbody tr')).toHaveLength(10);
      // Text filter, sorting and change of grouping over all the rows.
      const t0 = performance.now();
      const text = await openFilter(h, 'Notes');
      const input = text.querySelector('input') as HTMLInputElement;
      input.value = 'number 19';
      input.dispatchEvent(new Event('input'));
      await h.until(() => count(h) === '1111 of 20000 rows', 'filter');
      header(h, 'Amount').click();
      await h.settle();
      const elapsed = performance.now() - t0;
      // Loose limits: jsdom is much slower than a real browser; they are there to catch a change in scale.
      expect(firstRender).toBeLessThan(8000);
      expect(elapsed).toBeLessThan(4000);
    }, 30000);
  });
});
