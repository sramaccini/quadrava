import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ScreenDefinition } from 'schema';
import { runSteps } from './action-engine';
import { safeExternalUrl, ScreenRuntime } from './screen-runtime';
import { Fakes } from './testing';

const screen: ScreenDefinition = {
  schemaVersion: '1.0',
  screen: 'order-list',
  requires: 'orders.order.read',
  dataSources: {
    orders: { type: 'rest', method: 'GET', url: '/api/orders', params: { status: '{{state.filters.status}}', page: '{{state.page}}' } },
    approve: { type: 'rest', method: 'POST', url: '/api/orders/{{id}}/approve' },
  },
  components: [],
};

describe('ScreenRuntime', () => {
  let fakes: Fakes;
  let injector: Injector;

  beforeEach(() => {
    fakes = new Fakes();
    fakes.permissions.add('orders.order.read');
    injector = TestBed.inject(Injector);
  });

  async function settle(): Promise<void> {
    TestBed.tick();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.tick();
  }

  it('loads GET data sources by itself, leaving out null parameters', async () => {
    const rt = fakes.runtime({ ...screen }, injector);
    rt.setState('filters', { status: null });
    await settle();
    expect(fakes.requests).toEqual([{ method: 'GET', url: '/api/orders', query: { page: 0 } }]);
    expect(rt.source('orders').status).toBe('ready');
    rt.destroy();
  });

  it('the expressions read the settings of the application: a base address in a url', async () => {
    fakes.settings = { ordersApi: '/api/v2/orders' };
    const rt = fakes.runtime({ schemaVersion: '1.0', screen: 's', dataSources: { list: { type: 'rest', method: 'GET', url: '{{ settings.ordersApi }}/open' } }, components: [] }, injector);
    await settle();
    expect(fakes.requests.map((r) => r.url)).toEqual(['/api/v2/orders/open']);
    rt.destroy();
    // Only a setting alone, and only with path characters, goes in as it is: anything else is encoded, and the url must stay
    // a relative path.
    fakes.requests = [];
    fakes.settings = { ordersApi: '//evil.example/x', other: '/a?b' };
    const evil = fakes.runtime({ schemaVersion: '1.0', screen: 's', dataSources: { list: { type: 'rest', method: 'GET', url: '{{ settings.ordersApi }}' }, q: { type: 'rest', method: 'GET', url: '/api/{{ settings.other }}' } }, components: [] }, injector);
    await settle();
    expect(fakes.requests.map((r) => r.url)).toEqual(['/api/%2Fa%3Fb']);
    expect(evil.source('list').status).toBe('error');
    evil.destroy();
  });

  it('reloads when a value it depends on changes', async () => {
    const rt = fakes.runtime(screen, injector);
    rt.setState('filters', { status: null });
    await settle();
    rt.setState('filters.status', 'submitted');
    await settle();
    expect(fakes.requests.at(-1)?.query).toEqual({ status: 'submitted', page: 0 });
    rt.destroy();
  });

  it('does not reload if a part of the state that does not touch the request changes', async () => {
    const rt = fakes.runtime(screen, injector);
    rt.setState('filters', { status: null });
    await settle();
    const before = fakes.requests.length;
    rt.setState('selection', [1, 2]);
    rt.setState('step', 2);
    await settle();
    expect(fakes.requests).toHaveLength(before);
    // The refresh step reloads anyway.
    await rt.refresh('orders');
    expect(fakes.requests).toHaveLength(before + 1);
    rt.destroy();
  });

  it('refresh on a non-GET data source gives no error: it notifies the components that query it themselves', async () => {
    const rt = fakes.runtime(screen, injector);
    await settle();
    const before = fakes.requests.length;
    expect(await rt.refresh('approve')).toEqual({ ok: true, data: null });
    expect(rt.refreshCount()).toEqual({ approve: 1 });
    expect(fakes.requests).toHaveLength(before);
    expect((await rt.refresh('unknown')).ok).toBe(false);
    rt.destroy();
  });

  it('loads nothing if the permission required by the screen is missing', async () => {
    fakes.permissions.clear();
    const rt = fakes.runtime(screen, injector);
    await settle();
    expect(rt.allowed()).toBe(false);
    expect(fakes.requests).toHaveLength(0);
    rt.destroy();
  });

  it('reports a loading error without showing the server message', async () => {
    fakes.respond = () => { throw new Error('internal stack 500'); };
    const rt = fakes.runtime(screen, injector);
    rt.setState('filters', { status: null });
    await settle();
    expect(rt.source('orders')).toEqual({ status: 'error', data: null, error: 'Loading failed' });
    expect(fakes.reports.some((r) => r.error.includes('internal stack'))).toBe(true);
    rt.destroy();
  });

  it('a missing translation key is a warning, reported once; a broken expression is an error', async () => {
    const rt = fakes.runtime({ ...screen, dataSources: {} }, injector);
    expect(rt.text("{{ t('no.such.key') }}")).toBe('no.such.key');
    rt.text("{{ t('no.such.key') }}");
    rt.text('{{ 1 + }}');
    await settle();
    expect(fakes.reports.map((r) => [r.source, r.severity])).toEqual([
      ['t()', 'warn'],
      ['1 +', undefined],
    ]);
    rt.destroy();
  });

  it('the technical reports never contain the current value of a sensitive field', async () => {
    const rt = fakes.runtime({ ...screen, dataSources: {} }, injector);
    const iban = {};
    const tags = {};
    rt.markSensitive(iban, 'IT60X0542811101000000123456');
    rt.markSensitive(tags, ['secret-tag', 'ab']);
    rt.report('call save IT60X0542811101000000123456', 'no such overload for IT60X0542811101000000123456 and secret-tag, ab');
    // A value changed is the new one that is hidden; one cleared is no longer tracked.
    rt.markSensitive(iban, 'IT02A0301503200000003517230');
    rt.markSensitive(tags, null);
    rt.report('x', 'IT60X0542811101000000123456 IT02A0301503200000003517230 secret-tag');
    await settle();
    expect(fakes.reports).toEqual([
      { screen: 'order-list', source: 'call save [sensitive]', error: 'no such overload for [sensitive] and [sensitive], ab' },
      { screen: 'order-list', source: 'x', error: 'IT60X0542811101000000123456 [sensitive] secret-tag' },
    ]);
    rt.destroy();
  });

  it('encodes the values inserted in the URL', async () => {
    const rt = fakes.runtime(screen, injector);
    const result = await rt.execute('approve', { id: 'a/b ?x' });
    expect(result.ok).toBe(true);
    expect(fakes.requests.at(-1)).toEqual({ method: 'POST', url: '/api/orders/a%2Fb%20%3Fx/approve', body: {} });
    rt.destroy();
  });

  it('rejects absolute URLs or URLs with relative segments', async () => {
    for (const url of ['https://evil.example/x', '//evil.example/x', '/api/../admin']) {
      const rt = fakes.runtime({ ...screen, dataSources: { d: { type: 'rest', method: 'POST', url } } }, injector);
      const result = await rt.execute('d');
      expect(result.ok).toBe(false);
      rt.destroy();
    }
    expect(fakes.requests).toHaveLength(0);
  });

  it('resolves the href of a link: values encoded, only a path of the same origin, a failure reported', async () => {
    const rt = fakes.runtime(screen, injector);
    expect(rt.href('/api/issues/{{ row.key }}/attachments/{{ row.id }}/content', { row: { key: 'QD-1', id: 'a/b ?x' } })).toBe('/api/issues/QD-1/attachments/a%2Fb%20%3Fx/content');
    // A value cannot turn the path into another origin or climb out of it.
    expect(rt.href('/{{ row.to }}', { row: { to: '/evil.example' } })).toBe('/%2Fevil.example');
    for (const template of ['https://evil.example/x', '//evil.example/x', '/api/../admin', '/api/{{ row.missing }}']) {
      expect(rt.href(template, { row: {} }), template).toBeNull();
    }
    await settle();
    expect(fakes.reports.filter((r) => r.source === 'href')).toHaveLength(4);
    rt.destroy();
  });

  it('does not allow writing into __proto__ through the state', () => {
    const rt = fakes.runtime(screen, injector);
    rt.setState('__proto__.polluted', true);
    rt.setState('filters.constructor', 1);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(rt.getState('filters')).toBeUndefined();
    rt.destroy();
  });

  it('fail-closed visibility: an error in hiddenIf hides, an error in visibleIf hides', () => {
    const rt = fakes.runtime(screen, injector);
    expect(rt.isVisible({})).toBe(true);
    expect(rt.isVisible({ visibleIf: "{{can('orders.order.approve')}}" })).toBe(false);
    expect(rt.isVisible({ visibleIf: "{{can('orders.order.read')}}" })).toBe(true);
    expect(rt.isVisible({ hiddenIf: '{{row.missing == 1}}' })).toBe(false);
    expect(rt.isVisible({ visibleIf: '{{row.missing == 1}}' })).toBe(false);
    expect(rt.isReadOnly({ readOnlyIf: '{{row.missing == 1}}' })).toBe(true);
    expect(rt.isEnabled({})).toBe(true);
    rt.destroy();
  });

  it('uses the per-row permissions in the scope', () => {
    const rt = fakes.runtime(screen, injector);
    expect(rt.isVisible({ visibleIf: '{{row._perm.update}}' }, { row: { _perm: { update: true } } })).toBe(true);
    expect(rt.isVisible({ visibleIf: '{{row._perm.update}}' }, { row: { _perm: { update: false } } })).toBe(false);
    rt.destroy();
  });

  it('the expressions read the answers of the GET data sources as data, fail-closed until they arrive (ADR-23)', async () => {
    fakes.respond = (r) => {
      if (r.url === '/api/issues/7') return { title: 'Bug', _perm: { comment: true } };
      if (r.url === '/api/broken') throw new Error('500');
      return { id: 'c1' };
    };
    const rt = fakes.runtime(
      {
        schemaVersion: '1.0',
        screen: 'issue',
        dataSources: {
          issue: { type: 'rest', method: 'GET', url: '/api/issues/7' },
          broken: { type: 'rest', method: 'GET', url: '/api/broken' },
          post: { type: 'rest', method: 'POST', url: '/api/issues/7/comments' },
        },
        components: [],
      },
      injector,
    );
    const canComment = { visibleIf: '{{ data.issue._perm.comment }}' };
    // Not yet answered: the condition fails and shows nothing.
    expect(rt.isVisible(canComment)).toBe(false);
    await settle();
    expect(rt.isVisible(canComment)).toBe(true);
    expect(rt.text('{{ data.issue.title }}')).toBe('Bug');
    // A failed data source is not there; has() tells.
    expect(rt.text("{{ has(data.broken) ? 'yes' : 'no' }}")).toBe('no');
    // The answer of a write is not data: the steps see it with `as`.
    await rt.execute('post', {});
    expect(Object.keys(rt.data())).toEqual(['issue']);
    // Waiting for a data source is not a technical report; a failed load is, once, and so is a mistake in the expression.
    expect(fakes.reports.filter((r) => r.error.includes('No such key: issue'))).toEqual([]);
    expect(fakes.reports.filter((r) => r.source === 'data source broken')).toHaveLength(1);
    rt.isVisible({ visibleIf: '{{ data.issue.missing }}' });
    await settle();
    expect(fakes.reports.some((r) => r.error === 'No such key: missing')).toBe(true);
    rt.destroy();
  });
});

describe('ScreenRuntime: language and translations', () => {
  let fakes: Fakes;
  let injector: Injector;
  const screenWith = (components: ScreenDefinition['components']): ScreenDefinition => ({ schemaVersion: '1.0', screen: 'p', components });

  beforeEach(() => {
    fakes = new Fakes();
    injector = TestBed.inject(Injector);
    fakes.i18n.addMessages('it', { 'p.hello': 'Ciao {name}' });
    fakes.i18n.addMessages('en', { 'p.hello': 'Hello {name}' });
  });

  it('text() translates with the active language and follows the language change', () => {
    const rt = fakes.runtime(screenWith([]), injector);
    const template = "{{ t('p.hello', 'Hello {name}', {'name': user.username}) }}";
    expect(rt.text(template)).toBe('Hello test');
    fakes.i18n.setLocale('it');
    expect(rt.text(template)).toBe('Ciao test');
  });

  it('exposes the language as user.locale', () => {
    const rt = fakes.runtime(screenWith([]), injector);
    fakes.i18n.setLocale('en');
    expect(rt.text('{{ user.locale }}')).toBe('en');
  });

  it('a key without translation and without fallback shows the key and is reported only once', async () => {
    const rt = fakes.runtime(screenWith([]), injector);
    expect(rt.text("{{ t('p.missing') }}")).toBe('p.missing');
    expect(rt.text("{{ t('p.missing') }}")).toBe('p.missing');
    await Promise.resolve();
    expect(fakes.reports.filter((r) => r.error.includes('p.missing'))).toHaveLength(1);
  });

  it('the generic messages of the runtime follow the language', () => {
    const rt = fakes.runtime(screenWith([]), injector);
    fakes.i18n.addMessages('it', { 'lc.operationFailed': 'Operazione non riuscita' }, 'builtin');
    expect(rt.systemText('lc.operationFailed', 'Operation failed')).toBe('Operation failed');
    fakes.i18n.setLocale('it');
    expect(rt.systemText('lc.operationFailed', 'Operation failed')).toBe('Operazione non riuscita');
  });
});

describe('runSteps', () => {
  let fakes: Fakes;
  let injector: Injector;

  beforeEach(() => {
    fakes = new Fakes();
    fakes.permissions.add('orders.order.read');
    injector = TestBed.inject(Injector);
  });

  const approvaSteps = [
    { call: 'approve', args: { id: '{{row.id}}' }, onError: { toast: 'Approval failed' } },
    { refresh: 'orders' },
    { toast: 'Order {{row.number}} approved' },
  ];

  it('runs the steps in order using the row as scope', async () => {
    const rt = fakes.runtime(screen, injector);
    rt.setState('filters', { status: null });
    const ok = await runSteps(rt, approvaSteps, { row: { id: 7, number: 'A-7' } });
    expect(ok).toBe(true);
    expect(fakes.requests.map((r) => `${r.method} ${r.url}`)).toContain('POST /api/orders/7/approve');
    expect(fakes.requests.at(-1)?.method).toBe('GET');
    expect(fakes.toasts).toEqual([{ message: 'Order A-7 approved', kind: 'info' }]);
    rt.destroy();
  });

  it('stops at the first error and runs onError', async () => {
    fakes.respond = (r) => { if (r.method === 'POST') throw new Error('409'); return {}; };
    const rt = fakes.runtime(screen, injector);
    const ok = await runSteps(rt, approvaSteps, { row: { id: 7, number: 'A-7' } });
    expect(ok).toBe(false);
    expect(fakes.toasts).toEqual([{ message: 'Approval failed', kind: 'info' }]);
    expect(fakes.requests.filter((r) => r.method === 'GET')).toHaveLength(0);
    rt.destroy();
  });

  it('shows a generic message if onError is missing', async () => {
    fakes.respond = () => { throw new Error('internal detail'); };
    const rt = fakes.runtime(screen, injector);
    await runSteps(rt, [{ call: 'approve', args: { id: 1 } }], {});
    expect(fakes.toasts).toEqual([{ message: 'Operation failed', kind: 'info' }]);
    rt.destroy();
  });

  it('field errors of a Problem go to the component that started the sequence; onError sees how many it showed', async () => {
    fakes.respond = () => {
      throw Object.assign(new Error('422'), { status: 422, fieldErrors: [{ path: '/email', code: 'taken' }, { path: 'bad', code: 'x' }] });
    };
    const rt = fakes.runtime(screen, injector);
    const received: unknown[] = [];
    await runSteps(rt, [{ call: 'approve', args: { id: 1 } }], {}, { onFieldErrors: (errors) => (received.push(...errors), errors.length) });
    expect(received).toEqual([{ path: '/email', code: 'taken' }]);
    // Rejected data is shown to the user, not reported as a technical problem.
    await Promise.resolve();
    expect(fakes.reports).toEqual([]);
    expect(fakes.toasts).toEqual([{ message: 'Check the highlighted fields', kind: 'info' }]);
    await runSteps(rt, [{ call: 'approve', args: { id: 1 }, onError: { toast: '{{ string(error.fields) }} fields' } }], {}, { onFieldErrors: () => 1 });
    expect(fakes.toasts.at(-1)?.message).toBe('1 fields');
    // Without a component that shows them, the usual message.
    await runSteps(rt, [{ call: 'approve', args: { id: 1 } }], {});
    expect(fakes.toasts.at(-1)?.message).toBe('Operation failed');
    rt.destroy();
  });

  it('standalone fields by validation group: their values, and the field errors of a call started outside a form', async () => {
    fakes.respond = () => {
      throw Object.assign(new Error('422'), { status: 422, fieldErrors: [{ path: '/email', code: 'taken' }, { path: '/other', code: 'x' }] });
    };
    const rt = fakes.runtime(screen, injector);
    const shown: string[] = [];
    rt.setState('contact.email', 'a@b.it');
    const off = rt.registerField('contact', { field: { name: 'email', type: 'text' }, path: 'contact.email', showFieldError: (e) => shown.push(e.code) });
    rt.registerField('contact', { field: { name: 'phone', type: 'text' }, path: 'contact.phone', showFieldError: () => undefined });
    expect(rt.groupValues('contact')).toEqual({ email: 'a@b.it', phone: null });
    expect(rt.groupValues('none')).toEqual({});
    await runSteps(rt, [{ call: 'approve', args: { id: 1 } }], {});
    expect(shown).toEqual(['taken']);
    expect(fakes.toasts.at(-1)?.message).toBe('Check the highlighted fields');
    off();
    expect(rt.groupFields('contact').map((e) => e.field.name)).toEqual(['phone']);
    rt.destroy();
  });

  it('a query with a signal is its own request and, cancelled, is not an error', async () => {
    const rt = fakes.runtime(screen, injector);
    const controller = new AbortController();
    fakes.respond = () => {
      controller.abort();
      throw new DOMException('cancelled', 'AbortError');
    };
    expect(await rt.query('approve', { id: 1 }, {}, undefined, controller.signal)).toEqual({ ok: false, error: 'cancelled' });
    await Promise.resolve();
    expect(fakes.reports).toEqual([]);
    rt.destroy();
  });

  it('navigates and sets the state', async () => {
    const rt = fakes.runtime(screen, injector);
    await runSteps(rt, [{ set: { path: 'state.selection', value: '{{row.id}}' } }, { navigate: 'order-detail', params: { id: '{{row.id}}' } }], { row: { id: 9 } });
    expect(rt.getState('selection')).toBe(9);
    expect(fakes.navigations).toEqual([{ screen: 'order-detail', params: { id: 9 } }]);
    rt.destroy();
  });

  it('does not throw if the data source does not exist', async () => {
    const rt = fakes.runtime(screen, injector);
    expect(await runSteps(rt, [{ call: 'missing' }])).toBe(false);
    rt.destroy();
  });
});

describe('ScreenRuntime: request bodies', () => {
  it('uses body with the whole form and passes the scope of the call', async () => {
    const fakes = new Fakes();
    fakes.permissions.add('orders.order.read');
    const injector = TestBed.inject(Injector);
    const rt = fakes.runtime(
      { ...screen, dataSources: { save: { type: 'rest', method: 'PUT', url: '/api/orders/{{params.id}}', body: '{{form}}' } } },
      injector,
      { id: 5 },
    );
    const ok = await runSteps(rt, [{ call: 'save' }], { form: { customer: 'ACME', discount: 10 } });
    expect(ok).toBe(true);
    expect(fakes.requests).toEqual([{ method: 'PUT', url: '/api/orders/5', body: { customer: 'ACME', discount: 10 } }]);
    rt.destroy();
  });

  describe('richieste superate e ripetute', () => {
    let fakes: Fakes;
    let injector: Injector;
    beforeEach(() => {
      fakes = new Fakes();
      fakes.permissions.add('orders.order.read');
      injector = TestBed.inject(Injector);
    });
    async function settle(): Promise<void> {
      TestBed.tick();
      await Promise.resolve();
      await Promise.resolve();
      TestBed.tick();
    }

    /** A client that leaves the responses pending and records the cancellations. */
    function pending() {
      const calls: { request: { method: string; query?: unknown }; signal?: AbortSignal; resolve: (v: unknown) => void }[] = [];
      fakes.deps.data = {
        request: (request: never, options?: { signal?: AbortSignal }) =>
          new Promise((resolve, reject) => {
            calls.push({ request, signal: options?.signal, resolve });
            options?.signal?.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')));
          }),
      } as never;
      return calls;
    }

    it('a new read cancels the one in progress, without reporting errors or changing the data', async () => {
      const calls = pending();
      const rt = fakes.runtime(screen, injector);
      rt.setState('filters', { status: null });
      await settle();
      rt.setState('filters.status', 'submitted');
      await settle();
      expect(calls.length).toBe(2);
      expect(calls[0].signal?.aborted).toBe(true);
      expect(calls[1].signal?.aborted).toBe(false);
      calls[1].resolve({ items: [1], total: 1 });
      await settle();
      expect(rt.source('orders')).toEqual({ status: 'ready', data: { items: [1], total: 1 } });
      expect(fakes.reports).toEqual([]);
      rt.destroy();
      expect(calls[1].signal?.aborted).toBe(false);
    });

    it('writes are not cancelled; leaving the screen cancels the reads in progress', async () => {
      const calls = pending();
      const rt = fakes.runtime(screen, injector);
      rt.setState('filters', { status: null });
      await settle();
      void rt.execute('approve', { id: 1 });
      void rt.execute('approve', { id: 2 });
      expect(calls.filter((c) => c.request.method === 'POST').map((c) => c.signal)).toEqual([undefined, undefined]);
      rt.destroy();
      expect(calls[0].signal?.aborted).toBe(true);
    });

    it('identical concurrent service reads make a single call', async () => {
      const calls = pending();
      const rt = fakes.runtime({ ...screen, dataSources: { customers: { type: 'rest', method: 'POST', url: '/api/x' }, search: { type: 'rest', method: 'GET', url: '/api/customers', params: { q: '{{ search }}' } } } }, injector);
      // Only the searches (the automatic load without text has no q).
      const searches = () => calls.filter((c) => (c.request.query as { q?: string } | undefined)?.q);
      const a = rt.query('search', {}, { search: 'sm' });
      const b = rt.query('search', {}, { search: 'sm' });
      const c = rt.query('search', {}, { search: 'ba' });
      expect(searches().length).toBe(2);
      searches()[0].resolve(['Smith']);
      searches()[1].resolve(['Baker']);
      expect(await a).toEqual({ ok: true, data: ['Smith'] });
      expect(await b).toEqual({ ok: true, data: ['Smith'] });
      expect(await c).toEqual({ ok: true, data: ['Baker'] });
      // Once finished, the same read is made again.
      void rt.query('search', {}, { search: 'sm' });
      expect(searches().length).toBe(3);
      rt.destroy();
    });
  });
});

describe('tracce', () => {
  let fakes: Fakes;
  let injector: Injector;

  beforeEach(() => {
    fakes = new Fakes();
    fakes.permissions.add('orders.order.read');
    injector = TestBed.inject(Injector);
  });

  async function settle(): Promise<void> {
    TestBed.tick();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    TestBed.tick();
  }

  it('opening the screen is a span that closes after the first reads, of which it is the parent', async () => {
    const rt = fakes.runtime(screen, injector);
    const open = fakes.spans[0];
    expect(open).toMatchObject({ name: 'screen.open', attributes: { 'lc.screen': 'order-list', 'lc.datasources': 1 } });
    expect(open.ok).toBeUndefined();
    await settle();
    expect(fakes.requestOptions[0]).toMatchObject({ source: 'orders', trace: open.context });
    expect(open.ok).toBe(true);
    // The later reads no longer belong to the opening.
    rt.setState('filters.status', 'submitted');
    await settle();
    expect(fakes.requestOptions.at(-1)?.trace).toBeUndefined();
    rt.destroy();
  });

  it('a failed first read closes the opening with a negative outcome', async () => {
    fakes.respond = () => {
      throw new Error('500');
    };
    const rt = fakes.runtime(screen, injector);
    await settle();
    expect(fakes.spans[0].ok).toBe(false);
    rt.destroy();
  });

  it('without GET data sources the opening span closes immediately', () => {
    const rt = fakes.runtime({ ...screen, dataSources: { approve: { type: 'rest', method: 'POST', url: '/api/x' } } }, injector);
    expect(fakes.spans[0]).toMatchObject({ name: 'screen.open', ok: true });
    rt.destroy();
  });

  it('an action is a span with the names of the steps, parent of its calls (also inside run and onError)', async () => {
    const rt = fakes.runtime({ ...screen, actions: { save: [{ call: 'approve', args: { id: 1 } }] } }, injector);
    rt.setState('filters', { status: null });
    const ok = await runSteps(rt, [{ run: 'save' }, { refresh: 'orders' }, { toast: 'done' }]);
    const action = fakes.spans.find((s) => s.name === 'action.run')!;
    expect(ok).toBe(true);
    expect(action).toMatchObject({ attributes: { 'lc.screen': 'order-list', 'lc.action': 'run save, refresh orders, toast' }, ok: true });
    const fromAction = fakes.requestOptions.filter((o) => o?.trace === action.context).map((o) => o?.source);
    expect(fromAction).toEqual(['approve', 'orders']);
    rt.destroy();
  });

  it('a failed action closes the span with a negative outcome, and the attributes contain no values', async () => {
    fakes.respond = (r) => {
      if (r.method === 'POST') throw new Error('409');
      return {};
    };
    const rt = fakes.runtime(screen, injector);
    await runSteps(rt, [{ call: 'approve', args: { id: '{{row.id}}' } }], { row: { id: 4242 } });
    const action = fakes.spans.find((s) => s.name === 'action.run')!;
    expect(action.ok).toBe(false);
    expect(JSON.stringify(fakes.spans)).not.toContain('4242');
    rt.destroy();
  });

  it('every call carries the screen for the audit, and the calls of an action carry the action too', async () => {
    const rt = fakes.runtime({ ...screen, actions: { save: [{ call: 'approve', args: { id: '{{row.id}}' } }] } }, injector);
    await settle();
    expect(fakes.requestOptions[0]?.baggage).toEqual({ 'lc.screen': 'order-list' });
    await runSteps(rt, [{ run: 'save' }], { row: { id: 4242 } });
    expect(fakes.requestOptions.at(-1)?.baggage).toEqual({ 'lc.screen': 'order-list', 'lc.action': 'run save' });
    expect(JSON.stringify(fakes.requestOptions.map((o) => o?.baggage))).not.toContain('4242');
    rt.destroy();
  });

  it('without a tracer the calls still carry the screen, not the action', async () => {
    const rt = new ScreenRuntime(screen, { ...fakes.deps, tracer: null }, injector);
    await runSteps(rt, [{ call: 'approve', args: { id: 1 } }]);
    expect(fakes.requestOptions.at(-1)?.baggage).toEqual({ 'lc.screen': 'order-list' });
    rt.destroy();
  });

  it('a tracer that throws errors stops neither the screen nor the actions', async () => {
    fakes.deps.tracer = {
      start: () => {
        throw new Error('broken');
      },
    };
    const rt = fakes.runtime(screen, injector);
    expect(await runSteps(rt, [{ call: 'approve', args: { id: 1 } }])).toBe(true);
    rt.destroy();
  });
});

describe('safeExternalUrl', () => {
  it('accepts only an absolute https:// address without credentials, normalised', () => {
    expect(safeExternalUrl(' https://git.example.com/acme/app/pull/12 ')).toBe('https://git.example.com/acme/app/pull/12');
    expect(safeExternalUrl('HTTPS://Git.Example.com')).toBe('https://git.example.com/');
    for (const refused of ['', 'http://git.example.com', 'javascript:alert(1)', '/pull/12', '//git.example.com', 'https://', 'https://me:secret@git.example.com', 'https://git.example.com/a b', 'data:text/html,x']) {
      expect(safeExternalUrl(refused)).toBeNull();
    }
  });
});
