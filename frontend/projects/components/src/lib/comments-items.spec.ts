import type { NodeDefinition } from 'schema';
import { groupByDay, localDay, threadOf } from './comments-thread';
import { TONE_TEXT } from './display.component';
import { plain, renderScreen } from './screen-testing';

/** A moment of the local day `daysAgo` days before today, at `hour`, as ISO text. */
const localTime = (daysAgo: number, hour: number): string => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour).toISOString();
};

describe('a feed of the activity of many items', () => {
  const rows = [
    { author: 'Anna Rossi', kind: 'change', field: 'status', from: 'todo', to: 'doing', date: localTime(0, 10), issue: 'QD-7', title: 'Login fails', status: 'doing' },
    { author: 'Luca Bianchi', kind: 'comment', text: 'Looks good', date: localTime(0, 9), issue: 'QD-3', title: 'Export to CSV', status: 'done' },
    { author: 'Marta Verdi', kind: 'comment', text: 'On it', date: localTime(1, 15), issue: 'QD-7', title: 'Login fails', status: 'doing' },
    { author: 'Anna Rossi', kind: 'comment', text: 'Opened', date: '2026-01-05T10:00:00', issue: '', title: '', status: 'todo' },
    { author: 'Luca Bianchi', kind: 'comment', text: 'No date here', issue: 'QD-9', title: 'Old', status: 'unknown' },
  ];
  const feed = (extra: Record<string, unknown> = {}): NodeDefinition =>
    ({
      type: 'comments',
      source: 'activity',
      order: 'desc',
      kindField: 'kind',
      changes: {},
      groupBy: 'day',
      item: {
        label: "{{ row.issue == '' ? '' : row.issue + ' ' + row.title }}",
        navigate: 'issue',
        params: { key: '{{ row.issue }}' },
        statusField: 'status',
        badges: { doing: 'primary', done: 'success' },
      },
      ...extra,
    }) as NodeDefinition;
  const dataSources = { activity: { type: 'rest' as const, method: 'GET' as const, url: '/api/activity' } };

  it('groupByDay: the items under their local day in the order of the feed, those without a date last', () => {
    const items = threadOf(rows, feed() as never, 'desc');
    const days = groupByDay(items);
    expect(days.map((d) => [d.day, d.items.map((i) => i.text || i.change?.field)])).toEqual([
      [localDay(new Date()), ['status', 'Looks good']],
      [localDay(new Date(localTime(1, 15))), ['On it']],
      ['2026-01-05', ['Opened']],
      [null, ['No date here']],
    ]);
    expect(groupByDay([])).toEqual([]);
  });

  it('rows under a heading per day (Today, Yesterday, the date, No date), each with only its time', async () => {
    const h = await renderScreen({ components: [feed()], dataSources, respond: () => rows });
    await h.until(() => h.el.querySelectorAll('lc-comments li').length === 5, 'rows');
    const headings = [...h.el.querySelectorAll('lc-comments h3.day')].map((e) => plain(e.textContent));
    const old = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date('2026-01-05T10:00:00'));
    expect(headings).toEqual(['Today', 'Yesterday', old, 'No date']);
    // Each list is named by its heading.
    const lists = [...h.el.querySelectorAll<HTMLElement>('lc-comments ol.thread')];
    expect(lists.map((l) => plain(document.getElementById(l.getAttribute('aria-labelledby')!)?.textContent))).toEqual(headings);
    const time = plain(lists[0].querySelector('time')?.textContent);
    expect(time).toBe(new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' }).format(new Date(rows[0].date!)));
    expect(h.reports).toEqual([]);
  });

  it('each row shows its item as a link to its screen with its status; an empty label leaves the line out', async () => {
    const h = await renderScreen({ components: [feed({ groupBy: undefined })], dataSources, respond: () => rows });
    await h.until(() => h.el.querySelectorAll('lc-comments li').length === 5, 'rows');
    expect(h.el.querySelector('lc-comments h3')).toBeNull();
    const lines = [...h.el.querySelectorAll('lc-comments li')].map((li) => {
      const item = li.querySelector('.item');
      return item ? [plain(item.querySelector('a')?.textContent), plain(item.querySelector('nz-tag')?.textContent)] : null;
    });
    expect(lines).toEqual([['QD-7 Login fails', 'doing'], ['QD-3 Export to CSV', 'done'], ['QD-7 Login fails', 'doing'], null, ['QD-9 Old', 'unknown']]);
    h.el.querySelector<HTMLAnchorElement>('lc-comments .item a')!.click();
    await h.until(() => h.navigations.length === 1, 'opened');
    expect(h.navigations).toEqual([{ screen: 'issue', params: { key: 'QD-7' } }]);
    expect(h.reports).toEqual([]);
  });

  it('without navigate the item is text; valueKey translates its status', async () => {
    const h = await renderScreen({
      components: [feed({ groupBy: undefined, item: { label: '{{ row.issue }}', statusField: 'status', valueKey: 'values.status' } })],
      dataSources,
      respond: () => rows.slice(0, 1),
    });
    await h.until(() => !!h.el.querySelector('lc-comments .item'), 'row');
    const item = h.el.querySelector('lc-comments .item')!;
    expect(item.querySelector('a')).toBeNull();
    expect(plain(item.querySelector('span')?.textContent)).toBe('QD-7');
    // No translation in the test catalogue: the status as it came.
    expect(plain(item.querySelector('nz-tag')?.textContent)).toBe('doing');
  });

  it('toneField and tones colour the status from another field of the row; a value without a tone takes the colour of badges', async () => {
    const categories = ['in_progress', 'done', 'other', 'done', ''];
    const own = rows.map((row, i) => ({ ...row, issue: `QD-${i}`, category: categories[i] }));
    const item = { label: '{{ row.issue }}', statusField: 'status', badges: { doing: 'danger' }, toneField: 'category', tones: { in_progress: 'primary', done: 'success' } };
    const h = await renderScreen({ components: [feed({ groupBy: undefined, item })], dataSources, respond: () => own });
    await h.until(() => h.el.querySelectorAll('lc-comments li').length === 5, 'rows');
    const colors = [...h.el.querySelectorAll<HTMLElement>('lc-comments .item nz-tag')].map((tag) => tag.style.color);
    expect(colors).toEqual([TONE_TEXT.primary, TONE_TEXT.success, TONE_TEXT.danger, TONE_TEXT.success, TONE_TEXT.neutral]);
    expect(h.reports).toEqual([]);
  });

  it('maxHeight: the rows scroll in a region the keyboard reaches; chips, order button and writing box stay outside', async () => {
    const h = await renderScreen({ components: [feed({ maxHeight: 300, filters: true, orderToggle: true, onPost: [{ toast: 'x' }] })], dataSources, respond: () => rows });
    await h.until(() => h.el.querySelectorAll('lc-comments li').length === 5, 'rows');
    const region = h.el.querySelector<HTMLElement>('lc-comments [role="region"]')!;
    expect(region.getAttribute('aria-label')).toBe('Activity');
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.style.maxHeight).toBe('300px');
    expect(region.querySelectorAll('li').length).toBe(5);
    expect(region.querySelector('.chips, textarea')).toBeNull();
    expect(h.el.querySelector('lc-comments .chips')).toBeTruthy();
    expect(h.el.querySelector('lc-comments .compose')).toBeTruthy();
    expect(h.reports).toEqual([]);
  });

  it('without maxHeight there is no scrolling region', async () => {
    const h = await renderScreen({ components: [feed()], dataSources, respond: () => rows });
    await h.until(() => h.el.querySelectorAll('lc-comments li').length === 5, 'rows');
    expect(h.el.querySelector('lc-comments [role="region"], lc-comments [tabindex="0"]')).toBeNull();
  });
});
