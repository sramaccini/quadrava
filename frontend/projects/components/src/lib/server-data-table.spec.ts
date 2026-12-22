import type { DataRequest } from 'core';
import type { NodeDefinition } from 'schema';
import { plain, renderScreen, type ScreenHarness } from './screen-testing';
import { stubViewportHeight } from './select-testing';
import type { ServerTableRequest } from './server-data-table.component';
import { aggregate, distinctValues, filterRows, groupRows, sortRows, type ColumnFilter, type Row } from './table-data';

/** Fake service honouring the serverDataTable contract, computed with the pure functions of the datatable. */
function fakeServer(rows: Row[]): (r: DataRequest) => unknown {
  return (r) => {
    const req = r.body as unknown as ServerTableRequest;
    const filters = Object.fromEntries(req.filters.map(({ field, ...f }) => [field, f as ColumnFilter]));
    let matching = filterRows(rows, filters, (row, f) => String(row[f] ?? ''));
    for (const { field, value } of req.groupPath) matching = matching.filter((row) => row[field] === value);
    if (req.distinct) return { values: distinctValues(matching, req.distinct) };
    const totals = { amount: aggregate(matching, 'amount', 'sum') };
    const slice = <T,>(items: T[]): T[] => items.slice(req.page * req.size, req.page * req.size + req.size);
    if (req.groupPath.length < req.groupBy.length) {
      const groups = groupRows(matching, [req.groupBy[req.groupPath.length]]).map((g) => ({ value: g.value, count: g.rows.length, aggregates: { amount: aggregate(g.rows, 'amount', 'sum') } }));
      return { groups: slice(groups), total: groups.length, totals };
    }
    const sorted = sortRows(matching, req.sort);
    return { items: slice(sorted), total: sorted.length, totals };
  };
}

describe('serverDataTable', () => {
  let restore: () => void;
  beforeAll(() => (restore = stubViewportHeight()));
  afterAll(() => restore());
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

  const rows: Row[] = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    account: ['Bank', 'Cash'][i % 2],
    category: ['Rent', 'Expenses', 'Receipts'][i % 3],
    amount: (i + 1) * 10,
    note: `Transaction ${i + 1}`,
  }));
  const table = (extra: Record<string, unknown> = {}): NodeDefinition =>
    ({
      type: 'serverDataTable',
      source: 'search',
      pageSize: 5,
      columns: [
        { field: 'note', label: 'Notes', filter: 'text', sortable: true },
        { field: 'account', label: 'Account', filter: 'select', groupable: true },
        { field: 'category', label: 'Category', groupable: true },
        { field: 'amount', label: 'Amount', format: 'currency', sortable: true, filter: 'number', aggregate: 'sum' },
      ],
      ...extra,
    }) as NodeDefinition;
  const dataSources = { search: { type: 'rest' as const, method: 'POST' as const, url: '/api/search', body: '{{ request }}' } };
  const render = (extra: Record<string, unknown> = {}, respond = fakeServer(rows), components?: NodeDefinition[]): Promise<ScreenHarness> =>
    renderScreen({ components: components ?? [table(extra)], dataSources, respond });
  const body = (h: ScreenHarness): string[][] =>
    [...h.el.querySelectorAll('lc-server-data-table tbody tr:not(.ant-table-placeholder)')].map((tr) => [...tr.querySelectorAll('td')].map((td) => plain(td.textContent)));
  const count = (h: ScreenHarness): string => plain(h.el.querySelector('lc-server-data-table .count')?.textContent);
  const lastRequest = (h: ScreenHarness): ServerTableRequest => h.requests.at(-1)!.body as unknown as ServerTableRequest;
  const header = (h: ScreenHarness, text: string): HTMLElement => [...h.el.querySelectorAll<HTMLElement>('lc-server-data-table th')].find((th) => plain(th.textContent).startsWith(text))!;

  it('asks the service for one page at a time; sorting and filters travel in the request and go back to the first page', async () => {
    const h = await render();
    await h.until(() => body(h).length === 5, 'first page');
    expect(lastRequest(h)).toEqual({ page: 0, size: 5, sort: null, filters: [], groupBy: [], groupPath: [] });
    expect(count(h)).toBe('12 rows');
    expect(plain(h.el.querySelector('lc-server-data-table tfoot')?.textContent)).toContain('€780.00');
    (h.el.querySelectorAll('lc-server-data-table .ant-pagination-item')[2] as HTMLElement).click();
    await h.until(() => lastRequest(h).page === 2 && body(h).length === 2, 'third page');
    header(h, 'Amount').click();
    await h.until(() => lastRequest(h).sort?.field === 'amount', 'sorting');
    expect(lastRequest(h).page).toBe(0);
    header(h, 'Amount').click();
    await h.until(() => body(h)[0]?.[3] === '€120.00', 'amount descending');
    header(h, 'Notes').querySelector<HTMLButtonElement>('button.lc-filter-trigger')!.click();
    await h.until(() => !!document.querySelector('.ant-dropdown .filter-panel input'), 'filter');
    const input = document.querySelector('.ant-dropdown .filter-panel input') as HTMLInputElement;
    input.value = 'Transaction 1';
    input.dispatchEvent(new Event('input'));
    await h.until(() => count(h) === '4 rows', 'text filter');
    expect(lastRequest(h).filters).toEqual([{ field: 'note', kind: 'text', text: 'Transaction 1' }]);
  });

  it('groups: the service gives counts and totals; an open group loads its rows in pages', async () => {
    const h = await render({ groupBy: ['account'] });
    await h.until(() => h.el.querySelectorAll('lc-server-data-table tr.group-row').length === 2, 'groups');
    expect(count(h)).toBe('2 groups');
    const groups = (): string[] => [...h.el.querySelectorAll('lc-server-data-table tr.group-row .group-label')].map((g) => plain(g.textContent));
    expect(groups()).toEqual(['Account: Bank (6)', 'Account: Cash (6)']);
    expect(plain(h.el.querySelectorAll('lc-server-data-table tr.group-row')[0].querySelectorAll('td')[3].textContent)).toBe('€360.00');
    (h.el.querySelector('lc-server-data-table tr.group-row button.toggle') as HTMLButtonElement).click();
    await h.until(() => body(h).length === 2 + 5 + 1, 'rows of the group');
    expect(lastRequest(h).groupPath).toEqual([{ field: 'account', value: 'Bank' }]);
    const more = [...h.el.querySelectorAll<HTMLButtonElement>('lc-server-data-table tr.note-row button')][0];
    expect(plain(more.textContent)).toBe('Show more (1 left)');
    more.click();
    await h.until(() => body(h).length === 2 + 6, 'all the rows of the group');
    expect(lastRequest(h).page).toBe(1);
  });

  it('a column with groupLabel writes the header of its groups, with value and text', async () => {
    const columns = (table() as unknown as { columns: Record<string, unknown>[] }).columns.map((c) => (c['field'] === 'account' ? { ...c, groupLabel: "{{ value == 'Cash' ? 'Petty cash' : text }}" } : c));
    const h = await render({ groupBy: ['account'], columns });
    await h.until(() => h.el.querySelectorAll('lc-server-data-table tr.group-row').length === 2, 'groups');
    const groups = [...h.el.querySelectorAll('lc-server-data-table tr.group-row .group-label')].map((g) => plain(g.textContent));
    expect(groups).toEqual(['Bank (6)', 'Petty cash (6)']);
    expect(h.el.querySelectorAll('lc-server-data-table tr.group-row button.toggle')[1].getAttribute('aria-label')).toBe('Expand or collapse the group Petty cash');
    expect(h.reports).toEqual([]);
  });

  it('the values of a choice filter come from the service, with the other filters applied', async () => {
    const h = await render();
    await h.until(() => body(h).length === 5, 'rows');
    header(h, 'Account').querySelector<HTMLButtonElement>('button.lc-filter-trigger')!.click();
    await h.until(() => document.querySelectorAll('.ant-dropdown label[nz-checkbox]').length === 2, 'values');
    expect(lastRequest(h).distinct).toBe('account');
    ([...document.querySelectorAll<HTMLElement>('.ant-dropdown label[nz-checkbox]')][1].querySelector('input') as HTMLInputElement).click();
    await h.until(() => count(h) === '6 rows', 'choice filter');
    expect(lastRequest(h).filters).toEqual([{ field: 'account', kind: 'select', values: ['Cash'] }]);
  });

  it('a column with textField: cells and filter options show the text of the loaded rows, the request keeps the value', async () => {
    const named = rows.map((r) => ({ ...r, accountLabel: r['account'] === 'Bank' ? 'Main bank' : '' }));
    const columns = (table() as unknown as { columns: Record<string, unknown>[] }).columns.map((c) => (c['field'] === 'account' ? { ...c, textField: 'accountLabel' } : c));
    const h = await render({ columns }, fakeServer(named));
    await h.until(() => body(h).length === 5, 'rows');
    expect(body(h).slice(0, 2).map((r) => r[1])).toEqual(['Main bank', 'Cash']);
    header(h, 'Account').querySelector<HTMLButtonElement>('button.lc-filter-trigger')!.click();
    await h.until(() => document.querySelectorAll('.ant-dropdown label[nz-checkbox]').length === 2, 'values');
    const options = [...document.querySelectorAll<HTMLElement>('.ant-dropdown label[nz-checkbox]')];
    expect(options.map((o) => plain(o.textContent))).toEqual(['Main bank', 'Cash']);
    (options[0].querySelector('input') as HTMLInputElement).click();
    await h.until(() => count(h) === '6 rows', 'choice filter');
    expect(lastRequest(h).filters).toEqual([{ field: 'account', kind: 'select', values: ['Bank'] }]);
    expect(h.reports).toEqual([]);
  });

  it('an old response does not overwrite the most recent one; refresh on the data source repeats the request', async () => {
    let delay = 0;
    const server = fakeServer(rows);
    const respond = async (r: DataRequest): Promise<unknown> => {
      const wait = delay;
      if (wait) await new Promise((res) => setTimeout(res, wait));
      return server(r);
    };
    const h = await render({}, respond as never, [table(), { type: 'button', label: 'Reload', onClick: [{ refresh: 'search' }] }]);
    await h.until(() => body(h).length === 5, 'rows');
    delay = 300;
    (h.el.querySelectorAll('lc-server-data-table .ant-pagination-item')[1] as HTMLElement).click();
    await h.settle();
    delay = 0;
    (h.el.querySelectorAll('lc-server-data-table .ant-pagination-item')[2] as HTMLElement).click();
    await h.until(() => body(h).length === 2, 'third page');
    await new Promise((r) => setTimeout(r, 400));
    await h.settle();
    expect(body(h)).toHaveLength(2);
    const before = h.requests.length;
    ([...h.el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reload')) as HTMLButtonElement).click();
    await h.until(() => h.requests.length === before + 1, 'refresh');
    expect(lastRequest(h).page).toBe(2);
    expect(h.reports).toEqual([]);
  });

  it('refresh and page change leave groups open and reload their content; a new filter starts over', async () => {
    const h = await render({ groupBy: ['account'] }, fakeServer(rows), [table({ groupBy: ['account'] }), { type: 'button', label: 'Reload', onClick: [{ refresh: 'search' }] }]);
    await h.until(() => h.el.querySelectorAll('lc-server-data-table tr.group-row').length === 2, 'groups');
    (h.el.querySelector('lc-server-data-table tr.group-row button.toggle') as HTMLButtonElement).click();
    await h.until(() => body(h).length === 8, 'open group');
    ([...h.el.querySelectorAll<HTMLButtonElement>('lc-server-data-table tr.note-row button')][0]).click();
    await h.until(() => body(h).length === 8, 'all the rows');
    ([...h.el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reload')) as HTMLButtonElement).click();
    await h.until(() => h.requests.some((r) => (r.body as unknown as ServerTableRequest).size === 10), 'content reloaded');
    await h.settle();
    // The group stays open, with all six rows loaded before.
    expect(body(h)).toHaveLength(2 + 6);
    expect(h.el.querySelector('lc-server-data-table tr.group-row button.toggle')?.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('serverDataTable: selection and bulk actions', () => {
  let restore: () => void;
  beforeAll(() => (restore = stubViewportHeight()));
  afterAll(() => restore());

  const rows: Row[] = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, account: ['Bank', 'Cash'][i % 2], note: `Transaction ${i + 1}` }));
  const node = {
    type: 'serverDataTable',
    source: 'search',
    pageSize: 5,
    columns: [
      { field: 'note', label: 'Notes', filter: 'text' },
      { field: 'account', label: 'Account', groupable: true },
    ],
    selection: { bind: 'state.chosen' },
    bulkActions: [{ label: 'Move', enabledIf: '{{ size(selection) > 0 }}', onClick: [{ toast: "{{ 'moved ' + string(size(selection)) }}" }] }],
  } as NodeDefinition;
  const dataSources = { search: { type: 'rest' as const, method: 'POST' as const, url: '/api/search', body: '{{ request }}' } };
  const boxes = (h: ScreenHarness): HTMLInputElement[] => [...h.el.querySelectorAll<HTMLInputElement>('lc-server-data-table tbody input[type="checkbox"]')];
  const all = (h: ScreenHarness): HTMLInputElement => h.el.querySelector('lc-server-data-table thead input[type="checkbox"]') as HTMLInputElement;
  const selected = (h: ScreenHarness): string => plain(h.el.querySelector('lc-server-data-table .bulk .selected')?.textContent);
  const button = (h: ScreenHarness, text: string): HTMLButtonElement => [...h.el.querySelectorAll<HTMLButtonElement>('lc-server-data-table .bulk button')].find((b) => plain(b.textContent) === text)!;

  it('the selection stays across pages and the bulk actions see the rows of every page', async () => {
    const h = await renderScreen({ components: [node], dataSources, respond: fakeServer(rows) });
    await h.until(() => boxes(h).length === 5, 'first page');
    expect(selected(h)).toBe('No rows selected');
    expect(button(h, 'Move').disabled).toBe(true);
    boxes(h)[0].click();
    boxes(h)[1].click();
    await h.settle();
    (h.el.querySelectorAll('lc-server-data-table .ant-pagination-item')[1] as HTMLElement).click();
    await h.until(() => plain(h.el.querySelector('lc-server-data-table tbody tr td:nth-child(2)')?.textContent) === 'Transaction 6', 'second page');
    expect(boxes(h).some((b) => b.checked)).toBe(false);
    all(h).click();
    await h.settle();
    expect(selected(h)).toBe('7 rows selected');
    (h.el.querySelectorAll('lc-server-data-table .ant-pagination-item')[0] as HTMLElement).click();
    await h.until(() => plain(h.el.querySelector('lc-server-data-table tbody tr td:nth-child(2)')?.textContent) === 'Transaction 1', 'back to the first page');
    expect(boxes(h).map((b) => b.checked)).toEqual([true, true, false, false, false]);
    button(h, 'Move').click();
    await h.until(() => h.toasts.length === 1, 'bulk action');
    expect(h.toasts).toEqual(['moved 7']);
    button(h, 'Clear selection').click();
    await h.settle();
    expect(selected(h)).toBe('No rows selected');
    expect(boxes(h).some((b) => b.checked)).toBe(false);
  });

  it('rows chosen in a group stay chosen when it closes; a change of the filters empties the selection', async () => {
    const h = await renderScreen({ components: [{ ...node, groupBy: ['account'] } as NodeDefinition], dataSources, respond: fakeServer(rows) });
    await h.until(() => h.el.querySelectorAll('lc-server-data-table tr.group-row').length === 2, 'groups');
    const toggle = (): HTMLButtonElement => h.el.querySelector('lc-server-data-table tr.group-row button.toggle') as HTMLButtonElement;
    toggle().click();
    await h.until(() => boxes(h).length === 5, 'open group');
    boxes(h)[0].click();
    await h.settle();
    toggle().click();
    await h.settle();
    expect(boxes(h)).toHaveLength(0);
    expect(selected(h)).toBe('1 row selected');
    button(h, 'Move').click();
    await h.until(() => h.toasts.length === 1, 'bulk action');
    expect(h.toasts).toEqual(['moved 1']);
    h.el.querySelector<HTMLButtonElement>('lc-server-data-table button.lc-filter-trigger')!.click();
    await h.until(() => !!document.querySelector('.filter-panel input[type="search"]'), 'filter open');
    const input = document.querySelector<HTMLInputElement>('.filter-panel input[type="search"]')!;
    input.value = 'Transaction 1';
    input.dispatchEvent(new Event('input'));
    await h.until(() => selected(h) === 'No rows selected', 'selection emptied by the filter');
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = ''));
  });
});
