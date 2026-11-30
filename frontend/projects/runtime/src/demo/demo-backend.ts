import type { DataRequest } from 'core';
import { MedicalStaffRegister } from './demo-medical-staff';
import { transactionArchive, searchTransactions } from './demo-search';

interface Invoice { id: number; number: string; customer: string; type: string; amount: number; status: 'draft' | 'sent' | 'paid'; issued: string; collected: boolean; rows: number; rate: number }
interface Package { id: number; name: string; description: string; created: string }
interface Expense { id: number; description: string; employee: string; amount: number; status: 'to-review' | 'accepted' | 'rejected' }

interface Order {
  id: number;
  number: string;
  customer: string;
  status: 'draft' | 'submitted' | 'approved';
  type: 'private' | 'business';
  discount: number;
  iban: string;
  /** Last change, some hours to some weeks before the demo started (shown with the relative format). */
  updated: string;
}

/** Server-side sorting of the demo: parameters `sort` (field) and `dir` (`asc` or `desc`). */
function sortBy<T extends object>(rows: T[], query: DataRequest['query']): T[] {
  const field = query?.['sort'];
  if (typeof field !== 'string' || !field) return rows;
  const sign = query?.['dir'] === 'desc' ? -1 : 1;
  const value = (row: T): unknown => (row as Record<string, unknown>)[field];
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    return sign * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'en', { numeric: true }));
  });
}

const CUSTOMERS = ['Smith Ltd', 'Baker Inc', 'Walker & Co.', 'Nolan Group'];
const MONTHS = ['July', 'August', 'September', 'October'];

/** The statuses of the tasks, with the category of each (as an issue tracker groups them) and its tone. */
const TASK_STATUSES = [
  { id: 'to-do', name: 'To do', tone: 'neutral', category: 'new' },
  { id: 'in-progress', name: 'In progress', tone: 'primary', category: 'indeterminate', wip: 3 },
  { id: 'done', name: 'Done', tone: 'success', category: 'done' },
];
/** The transitions of the workflow of the tasks; `from: null` is allowed from any status. */
const TASK_TRANSITIONS: { id: string; name: string; from: string | null; to: string }[] = [
  { id: 'start', name: 'Start', from: 'to-do', to: 'in-progress' },
  { id: 'finish', name: 'Finish', from: 'in-progress', to: 'done' },
  { id: 'pause', name: 'Pause', from: 'in-progress', to: 'to-do' },
  { id: 'reopen', name: 'Reopen', from: 'done', to: 'in-progress' },
  { id: 'reset', name: 'Back to the start', from: null, to: 'to-do' },
];

/**
 * In-memory back end of the demo: same shape as the REST responses the catalogue expects (items/total/size, _perm).
 * It does not depend on Angular: the browser uses it (MockDataClient, demo without services) and so does the sample
 * server (tools/demo-api.mjs, behind the BFF). An error is reported by throwing `Error('<HTTP status>')`; a request that
 * matches nothing returns `undefined` (404 for the server).
 */
export class DemoBackend {
  static readonly PAGE_SIZE = 8;
  /** Changes made «by someone else» (a colleague) so far: they pick the task to move. */
  private colleagueMoves = 0;

  /** `emit` announces a change on an event stream (the board of the showcase listens to /api/streams/tasks). */
  constructor(private readonly emit: (url: string, event: string) => void = () => undefined) {}

  private readonly orders: Order[] = Array.from({ length: 21 }, (_, i) => ({
    id: i + 1,
    number: `ORD-${String(i + 1).padStart(4, '0')}`,
    customer: CUSTOMERS[i % 4],
    status: (['draft', 'submitted', 'approved'] as const)[i % 3],
    type: i % 2 ? 'business' : 'private',
    discount: i % 2 ? 10 : 0,
    iban: `IT60X0542811101${String(i).padStart(12, '0')}`,
    updated: new Date(Date.now() - (2 + i * i * 7) * 3_600_000).toISOString(),
  }));

  private readonly invoices: Invoice[] = Array.from({ length: 14 }, (_, i) => ({
    id: 100 + i,
    number: `FT-2026-${String(i + 1).padStart(3, '0')}`,
    customer: CUSTOMERS[i % 4],
    type: i % 3 === 2 ? 'purchase' : 'sales',
    amount: 250 + i * 135,
    status: (['draft', 'sent', 'paid'] as const)[i % 3],
    issued: `2026-09-${String(i + 1).padStart(2, '0')}`,
    collected: i % 3 === 2,
    rows: 1 + (i % 5),
    rate: i % 4 === 3 ? 10 : 22,
  }));
  /** Customer register for the lookup fields: searched by name or city. */
  private readonly customers = [
    'Smith Ltd|Milan', 'Baker Inc|Turin', 'Walker & Co.|Bologna', 'Nolan Group|Rome', 'Smithson Inc|Florence', 'Brown Logistics|Verona',
    'Dove Systems|Bergamo', 'Smithers Parts|Modena', 'Exposure Foods|Naples', 'Roman Textiles|Prato', 'Curly Consulting|Genoa',
    'Marine Builders|Bari', 'Greek Transport|Palermo', 'Rooster Energy|Padua', 'Count Software|Trento',
  ].map((entry, i) => ({ id: i + 1, name: entry.split('|')[0], city: entry.split('|')[1] }));
  private attachments = 0;
  /** The staff service of the medical-staff sample project (samples/medical-staff). */
  private readonly medicalStaff = new MedicalStaffRegister(DemoBackend.PAGE_SIZE);
  private reports = 0;
  /** Ticket of the form with custom fields (showcase): the values of those fields are kept in `custom`. */
  private workItem: Record<string, unknown> = { key: 'ODT-42', summary: 'Login fails after the password change', description: null, priority: 'high', dueDate: '2026-12-15', assignee: 2, blocked: false };
  private ticket: { title: string; kind: string; description: string | null; custom: Record<string, unknown> } = { title: 'Printer offline', kind: 'incident', description: null, custom: { contract: 'C-1042', severity: 'high', reviewer: 2 } };
  /** Staff numbers already used (validation showcase). */
  private readonly staffNumbers = new Set(['S000001', 'S123456']);
  /**
   * Tasks of the showcase kanban, in the order of the board: /api/tasks/{id}/move changes the status and, with beforeId or
   * afterId (the cards that will be around it), the place; with field and lane (who or priority), the lane too.
   */
  private readonly tasks: { id: number; title: string; who: string; status: string; priority: string; points: number; flagged?: boolean }[] = [
    { id: 1, title: 'Quote for Smith Ltd', who: 'Anna Rossi', status: 'to-do', priority: 'high', points: 3 },
    { id: 2, title: 'Contract for Baker Inc', who: 'Luca Bianchi', status: 'to-do', priority: 'normal', points: 5 },
    { id: 3, title: 'Invoice FT-2026-012', who: 'Anna Rossi', status: 'in-progress', priority: 'normal', points: 2 },
    { id: 4, title: 'Reminder to Walker & Co.', who: 'Marta Verdi', status: 'in-progress', priority: 'high', points: 1, flagged: true },
    { id: 5, title: 'Order 1001 shipped', who: 'Luca Bianchi', status: 'done', priority: 'low', points: 2 },
  ];
  /**
   * Messages of the user (ADR-22), newest first. Sending invoices adds one, announced on /api/streams/notifications;
   * /api/notifications/read marks them read.
   */
  private readonly notifications: { id: string; title: string; text?: string; date: string; read: boolean; screen?: string; params?: Record<string, string> }[] = [
    { id: 'n-3', title: 'Expenses to review', text: 'Three expense reports are waiting for your review.', date: '2026-11-05T08:30:00Z', read: false, screen: 'expense-list', params: { status: 'to-review' } },
    { id: 'n-2', title: 'Invoice FT-2026-003 paid', text: 'Walker & Co. paid 520 €.', date: '2026-11-04T15:10:00Z', read: false, screen: 'invoice-list' },
    { id: 'n-1', title: 'Welcome to the demo', text: 'Messages from the services of the application appear here.', date: '2026-11-01T09:00:00Z', read: true },
  ];
  private notificationCount = 3;
  /**
   * Preferences of the messages of the user (ADR-25, the «Notifications» section of the settings): for every kind of
   * message, in the application (on or off) and by email (off, at once, daily summary).
   */
  private preferences: Record<string, unknown> = {
    mentionedApp: true,
    mentionedEmail: 'instant',
    assignedApp: true,
    assignedEmail: 'instant',
    commentedApp: true,
    commentedEmail: 'daily',
    transitionedApp: false,
    transitionedEmail: 'off',
  };

  private notify(title: string, text: string, screen?: string): void {
    this.notifications.unshift({ id: `n-${++this.notificationCount}`, title, text, date: new Date().toISOString(), read: false, ...(screen ? { screen } : {}) });
    this.emit('/api/streams/notifications', 'notifications.changed');
  }

  private readonly people = [
    { id: 1, name: 'Anna Rossi' },
    { id: 2, name: 'Luca Bianchi' },
    { id: 3, name: 'Marta Verdi' },
  ];
  /** The team's comments on the board (Markdown, as a service would store it). */
  private readonly taskComments: { id: number; author: string; text: string; date: string; mentions: string[]; editedAt?: string }[] = [
    { id: 1, author: 'Anna Rossi', text: 'The quote for **Smith Ltd** is ready for review.', date: '2026-10-27T09:12:00Z', mentions: [] },
    { id: 2, author: 'Luca Bianchi', text: '@Anna Rossi looks good. Two notes:\n\n- the delivery date\n- the discount', date: '2026-10-27T10:40:00Z', mentions: ['1'], editedAt: '2026-10-27T10:52:00Z' },
    { id: 3, author: 'operator', text: 'I will send it **tomorrow** morning.', date: '2026-10-27T11:05:00Z', mentions: [] },
  ];
  private commentIds = 3;
  /** The rest of the activity of the task, as a service would merge it with the comments: field changes and work. */
  private readonly taskHistory = [
    { id: 'h1', kind: 'change', author: 'Anna Rossi', field: 'priority', from: null, to: 'high', date: '2026-10-27T09:30:00Z' },
    { id: 'h2', kind: 'change', author: 'Luca Bianchi', field: 'status', from: 'to-do', to: 'in-progress', date: '2026-10-27T10:00:00Z' },
    { id: 'w1', kind: 'worklog', author: 'Luca Bianchi', minutes: 90, text: 'Checked the figures of the quote.', date: '2026-10-27T10:45:00Z' },
  ];
  /** Transactions for the datatable: 60 deterministic rows over three accounts and six categories, from July to October 2026. */
  private readonly transactions = Array.from({ length: 60 }, (_, i) => {
    const categories = ['Rent', 'Utilities', 'Salaries', 'Customer receipts', 'Suppliers', 'Sundry expenses'];
    const category = categories[(i * 7) % categories.length];
    const income = category === 'Customer receipts';
    const base = { Rent: 1800, Utilities: 240, Salaries: 3100, 'Customer receipts': 2600, Suppliers: 950, 'Sundry expenses': 75 }[category] ?? 100;
    const amount = Math.round((base + ((i * 37) % 11) * (base / 20)) * 100) / 100;
    const month = 7 + (i % 4);
    const day = 1 + ((i * 5) % 27);
    return {
      id: 1000 + i,
      date: `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      account: ['Alpha Bank', 'Beta Bank', 'Cash'][i % 3 === 2 && category !== 'Sundry expenses' ? 0 : i % 3],
      category,
      description: `${category} ${MONTHS[month - 7]} no. ${i + 1}`,
      amount: income ? amount : -amount,
      status: i % 9 === 4 ? 'to-check' : 'registered',
    };
  });
  private readonly contacts: { id: number; name: string; email: string; role: string }[] = [
    { id: 1, name: 'Anna Conti', email: 'anna.conti@example.com', role: 'purchases' },
    { id: 2, name: 'Luca Fabbri', email: 'luca.fabbri@example.com', role: 'administration' },
  ];
  private readonly packages: Package[] = [
    { id: 1, name: 'September closing', description: 'Sales invoices of the month', created: '2026-10-01' },
    { id: 2, name: 'Suppliers Q3', description: 'Purchase invoices of the quarter', created: '2026-09-28' },
  ];
  private readonly expenses: Expense[] = Array.from({ length: 12 }, (_, i) => ({
    id: 500 + i,
    description: ['Train Milan-Rome', 'Hotel', 'Dinner with a customer', 'Taxi', 'Office supplies'][i % 5],
    employee: ['M. Conti', 'L. Fabbri', 'S. Greco'][i % 3],
    amount: 18 + i * 21,
    status: (['to-review', 'to-review', 'accepted', 'rejected'] as const)[i % 4],
  }));

  async handle(req: DataRequest): Promise<unknown> {
    const path = req.url.split('?')[0];
    if (path === '/api/medical-staff' || path.startsWith('/api/medical-staff/')) return this.medicalStaff.handle(req, path);

    // The search of the top bar: the orders whose number or customer contains the text, at most eight.
    if (req.method === 'GET' && path === '/api/orders/search') {
      const q = String(req.query?.['q'] ?? '').trim().toLowerCase();
      return this.orders
        .filter((o) => q && (o.number.toLowerCase().includes(q) || o.customer.toLowerCase().includes(q)))
        .slice(0, 8)
        .map((o) => ({ id: o.id, label: o.number, secondary: `${o.customer} · ${o.status}`, icon: 'receipt' }));
    }
    // The recent activity of the orders, newest first: the change of status of each order updated last, and a comment.
    if (req.method === 'GET' && path === '/api/orders/activity') {
      const recent = [...this.orders].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 8);
      const before = { draft: null, submitted: 'draft', approved: 'submitted' } as const;
      return recent.flatMap((o, i) => {
        const item = { id: o.id, number: o.number, customer: o.customer, status: o.status };
        const change = { ...item, kind: 'change', author: this.people[i % this.people.length].name, field: 'status', from: before[o.status], to: o.status, date: o.updated };
        if (i % 3) return [change];
        const comment = { ...item, kind: 'comment', author: this.people[(i + 1) % this.people.length].name, text: `Checked the order of ${o.customer}.`, date: new Date(Date.parse(o.updated) - 3_600_000).toISOString() };
        return [change, comment];
      });
    }
    if (req.method === 'GET' && path === '/api/orders') {
      const status = req.query?.['status'];
      const page = Number(req.query?.['page'] ?? 0);
      const filtered = sortBy(this.orders.filter((o) => !status || o.status === status), req.query);
      const size = DemoBackend.PAGE_SIZE;
      return { items: filtered.slice(page * size, page * size + size).map((o) => this.view(o)), total: filtered.length, size };
    }
    const detail = /^\/api\/orders\/(\d+)$/.exec(path);
    if (detail) {
      const order = this.orders.find((o) => o.id === Number(detail[1]));
      if (!order) throw new Error('404');
      if (req.method === 'GET') return this.view(order);
      if (req.method === 'PUT') {
        const body = req.body ?? {};
        Object.assign(order, { customer: body['customer'] ?? order.customer, type: body['type'] ?? order.type, discount: body['discount'] ?? order.discount });
        return this.view(order);
      }
    }
    const approve = /^\/api\/orders\/(\d+)\/approve$/.exec(path);
    if (approve && req.method === 'POST') {
      const order = this.orders.find((o) => o.id === Number(approve[1]));
      if (!order || order.status !== 'submitted') throw new Error('409');
      order.status = 'approved';
      return {};
    }
    // Staff numbers already used (made up): the remote rule of the validation showcase asks here while the user types.
    if (path === '/api/showcase/staff/check' && req.method === 'GET') {
      return { valid: !this.staffNumbers.has(String(req.query?.['number'] ?? '').toUpperCase()), code: 'staffNumberTaken' };
    }
    // The search by staff number of the same showcase: its filter asks here before searching.
    if (path === '/api/showcase/staff/exists' && req.method === 'GET') {
      return { valid: this.staffNumbers.has(String(req.query?.['number'] ?? '').toUpperCase()), code: 'staffNumberUnknown' };
    }
    // Saving repeats the checks of the screen, as every service must, plus one of its own (a blocked e-mail domain): the
    // problems come back as field errors in the Problem (contracts/problem.yaml).
    if (path === '/api/showcase/staff' && req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const number = String(body['staffNumber'] ?? '').toUpperCase();
      const errors: { path: string; code: string }[] = [];
      if (!/^S\d{6}$/.test(number)) errors.push({ path: '/staffNumber', code: 'pattern' });
      else if (this.staffNumbers.has(number)) errors.push({ path: '/staffNumber', code: 'staffNumberTaken' });
      if (String(body['email'] ?? '').toLowerCase().endsWith('@example.org')) errors.push({ path: '/email', code: 'emailDomainBlocked' });
      if (errors.length) throw Object.assign(new Error('422'), { status: 422, fieldErrors: errors });
      this.staffNumbers.add(number);
      return { staffNumber: number };
    }
    // Newsletter of the validation showcase, from standalone fields: the same blocked domain as above.
    if (path === '/api/showcase/subscribe' && req.method === 'POST') {
      const email = String(((req.body ?? {}) as Record<string, unknown>)['email'] ?? '').toLowerCase();
      if (email.endsWith('@example.org')) throw Object.assign(new Error('422'), { status: 422, fieldErrors: [{ path: '/email', code: 'emailDomainBlocked' }] });
      return { subscribed: true };
    }
    // The custom fields of a project, as a service would describe them: the form of the showcase draws them after its own.
    // Labels and options are data, in the language of whoever set them up.
    // The custom fields of a type of ticket (all of them without a type), in the order of its layout.
    if (path === '/api/showcase/custom-fields' && req.method === 'GET') {
      const contract = { key: 'contract', label: 'Contract number', type: 'text', required: true };
      const severity = { key: 'severity', label: 'Severity', type: 'select', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }] };
      const reviewer = { key: 'reviewer', label: 'Reviewer', type: 'user' };
      const dueDate = { key: 'dueDate', label: 'Due date', type: 'date' };
      const kind = req.query?.['type'];
      return kind === 'request' ? [dueDate, reviewer] : [contract, severity, reviewer, dueDate];
    }
    // Saving checks the custom fields again: their errors come back with the path inside the object.
    if (path === '/api/showcase/ticket') {
      if (req.method === 'PUT') {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const custom = body['custom'] !== null && typeof body['custom'] === 'object' ? (body['custom'] as Record<string, unknown>) : {};
        const kind = body['kind'] === 'request' ? 'request' : 'incident';
        // Only an incident has a contract.
        if (kind === 'incident' && !/^C-\d{4}$/.test(String(custom['contract'] ?? ''))) throw Object.assign(new Error('422'), { status: 422, fieldErrors: [{ path: '/custom/contract', code: 'pattern' }] });
        const description = typeof body['description'] === 'string' ? body['description'] : null;
        this.ticket = { title: String(body['title'] ?? ''), kind, description, custom: { ...custom } };
      }
      if (req.method === 'GET' || req.method === 'PUT') return { ...this.ticket, custom: { ...this.ticket.custom } };
    }
    // The work item of the inline form: every save changes one field (the key cannot be changed).
    if (path === '/api/showcase/work-item') {
      if (req.method === 'PATCH') {
        const { key: _, ...changes } = (req.body ?? {}) as Record<string, unknown>;
        if ('summary' in changes && String(changes['summary'] ?? '').trim() === '') throw Object.assign(new Error('422'), { status: 422, fieldErrors: [{ path: '/summary', code: 'required' }] });
        this.workItem = { ...this.workItem, ...changes };
      }
      if (req.method === 'GET' || req.method === 'PATCH') return { ...this.workItem };
    }
    // A report returns its protocol number (the following steps read it with `as`).
    if (path === '/api/showcase/flag' && req.method === 'POST') return { protocol: `PR-${String(++this.reports).padStart(4, '0')}`, receipt: true };
    // Always in conflict: to try onError with error.status.
    if (path === '/api/showcase/conflict' && req.method === 'POST') throw new Error('409');
    if (path === '/api/showcase/error') throw new Error('500');
    const other = this.handleBilling(req, path);
    if (other !== undefined) return other;
    throw new Error(`404 ${req.method} ${req.url}`);
  }

  private page<T>(rows: T[], query: DataRequest['query']): { items: T[]; total: number; size: number } {
    const size = DemoBackend.PAGE_SIZE;
    const page = Number(query?.['page'] ?? 0);
    return { items: rows.slice(page * size, page * size + size), total: rows.length, size };
  }

  /** Invoices, packages and expenses: the data of the sample areas. */
  private handleBilling(req: DataRequest, path: string): unknown {
    if (path === '/api/invoices' && req.method === 'GET') {
      // status: one value or a list (multiple selection); type: sales or purchase.
      const status = req.query?.['status'];
      const statuses = Array.isArray(status) ? status : status ? [status] : [];
      const type = req.query?.['type'];
      const customer = req.query?.['customer'];
      const match = (f: Invoice): boolean => (statuses.length === 0 || statuses.includes(f.status)) && (!type || f.type === type) && (!customer || f.customer === customer);
      return this.page(this.invoices.filter(match).map((f) => ({ ...f })), req.query);
    }
    if (path === '/api/invoices' && req.method === 'POST') {
      const body = req.body ?? {};
      if (!body['number'] || !body['customer']) throw new Error('400');
      const id = Math.max(...this.invoices.map((f) => f.id)) + 1;
      this.invoices.unshift({ id, number: String(body['number']), customer: String(body['customer']), type: String(body['type'] ?? 'sales'), amount: Number(body['amount'] ?? 0), status: 'draft', issued: '2026-10-07', collected: false, rows: 1, rate: 22 });
      return { id };
    }
    if (path === '/api/invoices/send' && req.method === 'POST') {
      const ids = Array.isArray(req.body?.['ids']) ? (req.body['ids'] as unknown[]) : [];
      const drafts = this.invoices.filter((f) => ids.includes(f.id) && f.status === 'draft');
      if (drafts.length !== ids.length) throw new Error('409');
      drafts.forEach((f) => (f.status = 'sent'));
      if (drafts.length) this.notify(drafts.length === 1 ? `Invoice ${drafts[0].number} sent` : `${drafts.length} invoices sent`, drafts.map((f) => `${f.number} to ${f.customer}`).join(', '), 'invoice-list');
      return { sent: drafts.length };
    }
    const send = /^\/api\/invoices\/(\d+)\/send$/.exec(path);
    if (send && req.method === 'POST') {
      const invoice = this.invoices.find((f) => f.id === Number(send[1]));
      if (!invoice || invoice.status !== 'draft') throw new Error('409');
      invoice.status = 'sent';
      this.notify(`Invoice ${invoice.number} sent`, `${invoice.number} to ${invoice.customer}, ${invoice.amount} €.`, 'invoice-list');
      return {};
    }
    if (path === '/api/deadlines' && req.method === 'GET') {
      // Fake deadlines for any month YYYY-MM: always the same days, with different statuses.
      const month = String(req.query?.['month'] ?? '');
      if (!/^\d{4}-\d{2}$/.test(month)) return [];
      const items: [number, string, string][] = [
        [3, 'Office rent', 'paid'], [8, 'Social security payment', 'to-pay'], [8, 'Supplier Brown', 'overdue'], [8, 'Car lease', 'to-pay'],
        [8, 'Insurance', 'paid'], [12, 'Utilities', 'to-pay'], [15, 'Salaries', 'to-pay'], [22, 'Supplier Dove', 'overdue'], [28, 'Quarterly VAT', 'to-pay'],
      ];
      return items.map(([day, title, status], i) => ({ id: i + 1, date: `${month}-${String(day).padStart(2, '0')}`, title, status, amount: 150 + i * 220 }));
    }
    if (path === '/api/categories' && req.method === 'GET') {
      const leaf = (id: string, name: string, items: number): Record<string, unknown> => ({ id, name, items, children: [] });
      return [
        { id: 'pur', name: 'Purchases', items: 42, children: [leaf('pur-sta', 'Stationery', 12), leaf('pur-it', 'IT', 18), leaf('pur-fur', 'Furniture', 12)] },
        { id: 'ser', name: 'Services', items: 27, children: [leaf('ser-con', 'Consulting', 9), { id: 'ser-mnt', name: 'Maintenance', items: 18, children: [leaf('ser-mnt-sys', 'Systems', 11), leaf('ser-mnt-bld', 'Buildings', 7)] }] },
        { id: 'stf', name: 'Staff', items: 35, children: [{ id: 'stf-trv', name: 'Business travel', items: 25, children: [leaf('stf-trv-trn', 'Trains', 10), leaf('stf-trv-htl', 'Hotel', 15)] }, leaf('stf-trn', 'Training', 10)] },
      ];
    }
    if (path === '/api/transactions/search' && req.method === 'POST') return searchTransactions(transactionArchive(), req.body);
    const verify = /^\/api\/transactions\/(\d+)\/check$/.exec(path);
    if (verify && req.method === 'POST') {
      const row = transactionArchive().find((m) => m['id'] === Number(verify[1]));
      if (!row) throw new Error('404');
      row['status'] = 'registered';
      return {};
    }
    if (path === '/api/transactions' && req.method === 'GET') {
      // With count=N (up to 50,000) a larger synthetic archive, to try the datatable with a lot of data.
      const count = Math.min(50000, Number(req.query?.['count'] ?? 0));
      if (count > 0) return Array.from({ length: count }, (_, i) => ({ ...this.transactions[i % this.transactions.length], id: 100000 + i, description: `Transaction ${i + 1}` }));
      return this.transactions.map((m) => ({ ...m }));
    }
    if (path === '/api/monthly-sales' && req.method === 'GET') {
      // Twelve months of 2026 with a recognisable seasonal trend.
      return Array.from({ length: 12 }, (_, i) => {
        const sales = 9000 + Math.round(4000 * Math.sin((i + 1) / 2)) + i * 600;
        const purchases = 6000 + Math.round(2500 * Math.cos(i / 2)) + i * 300;
        // Margin in percentage points, with one decimal digit.
        return { month: `2026-${String(i + 1).padStart(2, '0')}`, sales, purchases, margin: Math.round(((sales - purchases) / sales) * 1000) / 10 };
      });
    }
    if (path === '/api/daily-invoices' && req.method === 'GET') {
      // Thirty days of October 2026: invoices issued and paid per day, quieter at the weekend.
      return Array.from({ length: 30 }, (_, i) => {
        const weekend = [3, 4].includes(i % 7);
        return { day: `2026-10-${String(i + 1).padStart(2, '0')}`, issued: weekend ? 1 + (i % 2) : 6 + ((i * 7) % 5), paid: weekend ? i % 2 : 4 + ((i * 5) % 6) };
      });
    }
    if (path === '/api/invoices-by-status' && req.method === 'GET') {
      const count = (status: string): number => this.invoices.filter((f) => f.status === status).length;
      return ['draft', 'sent', 'paid'].map((status) => ({ status, number: count(status) }));
    }
    if (path === '/api/summary' && req.method === 'GET') {
      const sales = this.invoices.filter((f) => f.type === 'sales');
      const sum = (rows: Invoice[]): number => rows.reduce((t, f) => t + f.amount, 0);
      return {
        revenue: sum(sales),
        toCollect: sum(sales.filter((f) => f.status === 'sent')),
        open: this.invoices.filter((f) => f.status !== 'paid').length,
        total: this.invoices.length,
        customers: new Set(this.invoices.map((f) => f.customer)).size,
        growth: 12.5,
      };
    }
    if (path === '/api/articles' && req.method === 'GET') {
      const articles = [
        ['CAR-A4', 'A4 paper ream'], ['CAR-A3', 'A3 paper ream'], ['GRA-01', 'Paper clips'], ['PEN-BL', 'Blue pens'], ['PEN-RO', 'Red pens'],
        ['MAT-HB', 'HB pencils'], ['EVI-GI', 'Yellow highlighters'], ['CAR-RA', 'Ring binders'], ['TON-01', 'Printer toner'], ['BUS-A4', 'A4 envelopes'],
      ].map(([code, name]) => ({ code, name }));
      const id = req.query?.['id'];
      if (id !== undefined) return articles.filter((a) => a.code === id);
      const q = String(req.query?.['q'] ?? '').toLowerCase();
      return articles.filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 6);
    }
    if (path === '/api/contacts' && req.method === 'GET') return this.contacts.map((c) => ({ ...c }));
    if (path === '/api/contacts' && req.method === 'POST') {
      const body = req.body ?? {};
      if (!body['name'] || !String(body['email'] ?? '').includes('@')) throw new Error('400');
      const id = Math.max(0, ...this.contacts.map((c) => c.id)) + 1;
      this.contacts.push({ id, name: String(body['name']), email: String(body['email']), role: String(body['role'] ?? 'purchases') });
      return { id };
    }
    const contact = /^\/api\/contacts\/(\d+)$/.exec(path);
    if (contact && req.method === 'PUT') {
      const found = this.contacts.find((c) => c.id === Number(contact[1]));
      const body = req.body ?? {};
      if (!found || !body['name'] || !String(body['email'] ?? '').includes('@')) throw new Error('400');
      Object.assign(found, { name: String(body['name']), email: String(body['email']), role: String(body['role'] ?? found.role) });
      return { ...found };
    }
    if (path === '/api/attachments' && req.method === 'POST') {
      // A real service would store the file; here it is enough to check that it arrived (as a file or in base64) and answer with an id.
      if (req.file) {
        if (!(req.file.blob instanceof Blob) || req.file.blob.size !== req.body?.['size']) throw new Error('400');
      } else {
        const content = req.body?.['content'];
        if (typeof content !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) throw new Error('400');
      }
      this.attachments += 1;
      return { id: this.attachments };
    }
    if (path === '/api/tasks' && req.method === 'GET') return this.tasks.map((t) => ({ ...t }));
    // The share of the open tasks of each person, in percentage points, as a report would compute it.
    if (path === '/api/task-workload' && req.method === 'GET') {
      const open = this.tasks.filter((t) => t.status !== 'done');
      const people = [...new Set(this.tasks.map((t) => t.who))].sort();
      return people.map((who) => {
        const count = open.filter((t) => t.who === who).length;
        return { who, open: count, share: open.length ? Math.round((count / open.length) * 100) : 0 };
      });
    }
    // The author may change and delete their own comments: _perm says so for each row, as a service would.
    if (path === '/api/task-comments' && req.method === 'GET') {
      const me = String(req.query?.['user'] ?? '');
      const comments = this.taskComments.map((c) => ({ ...c, kind: 'comment', _perm: { update: c.author === me, delete: c.author === me } }));
      return [...comments, ...this.taskHistory.map((h) => ({ ...h, _perm: { update: false, delete: false } }))];
    }
    if (path === '/api/task-comments' && req.method === 'POST') {
      // A real service takes the author from the session; the demo trusts the name it receives.
      const text = commentText(req.body?.['text']);
      this.taskComments.push({ id: ++this.commentIds, author: String(req.body?.['author'] || 'Demo'), text, date: new Date().toISOString(), mentions: mentionsOf(req.body?.['mentions']) });
      return {};
    }
    const comment = /^\/api\/task-comments\/(\d+)$/.exec(path);
    if (comment && (req.method === 'PUT' || req.method === 'DELETE')) {
      const index = this.taskComments.findIndex((c) => c.id === Number(comment[1]));
      if (index < 0) throw new Error('404');
      if (req.method === 'DELETE') this.taskComments.splice(index, 1);
      else {
        const found = this.taskComments[index];
        const mentions = [...new Set([...found.mentions, ...mentionsOf(req.body?.['mentions'])])];
        this.taskComments[index] = { ...found, text: commentText(req.body?.['text']), mentions, editedAt: new Date().toISOString() };
      }
      return {};
    }
    // Labels already used by the team, suggested by the tags field of the showcase.
    if (path === '/api/labels' && req.method === 'GET') {
      const q = String(req.query?.['q'] ?? '').toLowerCase();
      return ['fragile', 'gift', 'heavy', 'refrigerated', 'returnable', 'oversize'].filter((name) => name.startsWith(q)).map((name) => ({ name }));
    }
    if (path === '/api/people' && req.method === 'GET') {
      const q = String(req.query?.['q'] ?? '').toLowerCase();
      return this.people.filter((p) => !q || p.name.toLowerCase().split(' ').some((part) => part.startsWith(q)));
    }
    // The workflow's states, as a service would describe them: the board by person draws its columns from here.
    if (path === '/api/task-statuses' && req.method === 'GET') {
      return [
        { id: 'to-do', name: 'To do', tone: 'neutral' },
        { id: 'in-progress', name: 'In progress', tone: 'primary', wip: 3 },
        { id: 'done', name: 'Done', tone: 'success' },
      ];
    }
    if (path === '/api/notifications' && req.method === 'GET') return this.notifications.map((n) => ({ ...n }));
    // The fields of the preferences, as the service describes them: a row per kind of message, the labels are data.
    if (path === '/api/me/notification-preferences/fields' && req.method === 'GET') {
      const email = ['off', 'instant', 'daily'].map((value) => ({ value, label: { off: 'Off', instant: 'At once', daily: 'Daily summary' }[value] }));
      const kinds: [string, string][] = [['mentioned', 'Mentioned'], ['assigned', 'Assigned to me'], ['commented', 'Commented'], ['transitioned', 'Status changed']];
      return kinds.flatMap(([key, label]) => [
        { key: `${key}App`, label: `${label}: in the application`, type: 'switch' },
        { key: `${key}Email`, label: `${label}: by email`, type: 'select', options: email, required: true },
      ]);
    }
    if (path === '/api/me/notification-preferences') {
      if (req.method === 'PUT') {
        const channels = (req.body ?? {})['channels'];
        if (channels !== null && typeof channels === 'object') this.preferences = { ...this.preferences, ...(channels as Record<string, unknown>) };
      }
      if (req.method === 'GET' || req.method === 'PUT') return { email: 'demo.user@example.com', channels: { ...this.preferences } };
    }
    if (path === '/api/notifications/read' && req.method === 'POST') {
      const ids = Array.isArray(req.body?.['ids']) ? (req.body['ids'] as unknown[]) : [];
      this.notifications.filter((n) => ids.includes(n.id)).forEach((n) => (n.read = true));
      return {};
    }
    if (path === '/api/menu/counters' && req.method === 'GET') {
      // Menu counters: draft invoices, expenses to review, tasks not finished.
      return {
        drafts: this.invoices.filter((f) => f.status === 'draft').length,
        'to-review': this.expenses.filter((s) => s.status === 'to-review').length,
        'showcase-tasks': this.tasks.filter((t) => t.status !== 'done').length,
      };
    }
    if (path === '/api/tasks/colleague' && req.method === 'POST') {
      // A colleague moves a card a moment later, on their own screen: this one learns it only from the stream.
      setTimeout(() => {
        const task = this.tasks[this.colleagueMoves++ % this.tasks.length];
        const states = ['to-do', 'in-progress', 'done'];
        task.status = states[(states.indexOf(task.status) + 1) % states.length];
        this.emit('/api/streams/tasks', 'tasks.changed');
      }, 1200);
      return {};
    }
    // The workflow of the tasks as a graph: statuses and the transitions between them; a transition without from is
    // allowed from any status.
    if (path === '/api/task-workflow' && req.method === 'GET') return { statuses: TASK_STATUSES.map((s) => ({ ...s })), transitions: TASK_TRANSITIONS.map((t) => ({ ...t })) };
    const oneTask = /^\/api\/tasks\/(\d+)(\/transitions)?$/.exec(path);
    if (oneTask && req.method === 'GET') {
      const task = this.tasks.find((t) => t.id === Number(oneTask[1]));
      if (!task) throw new Error('404');
      const status = TASK_STATUSES.find((s) => s.id === task.status);
      if (!oneTask[2]) return { ...task, statusName: status?.name ?? task.status, tone: status?.tone ?? 'neutral' };
      // The transitions the task can take from its status, with the status they lead to.
      return TASK_TRANSITIONS.filter((t) => (t.from === task.status || t.from === null) && t.to !== task.status).map((t) => {
        const to = TASK_STATUSES.find((s) => s.id === t.to);
        return { ...t, toName: to?.name ?? t.to, category: to?.category ?? 'new' };
      });
    }
    const move = /^\/api\/tasks\/(\d+)\/move$/.exec(path);
    if (move && req.method === 'POST') {
      const task = this.tasks.find((t) => t.id === Number(move[1]));
      const status = req.body?.['status'];
      if (!task) throw new Error('404');
      if (typeof status !== 'string' || !['to-do', 'in-progress', 'done'].includes(status)) throw new Error('400');
      // With the lanes of the board, the move can also change the person or the priority.
      const field = req.body?.['field'];
      const lane = req.body?.['lane'];
      if ((field === 'who' || field === 'priority') && typeof lane === 'string' && lane !== '') {
        const allowed = field === 'who' ? new Set(this.tasks.map((t) => t.who)) : new Set(['high', 'normal', 'low']);
        if (!allowed.has(lane)) throw new Error('400');
        task[field] = lane;
      }
      task.status = status;
      // The place: before afterId, or else after beforeId; without either, at the end.
      const others = this.tasks.filter((t) => t !== task);
      const at = (id: unknown) => others.findIndex((t) => id !== null && id !== undefined && id !== '' && t.id === Number(id));
      const before = at(req.body?.['afterId']);
      const after = at(req.body?.['beforeId']);
      others.splice(before >= 0 ? before : after >= 0 ? after + 1 : others.length, 0, task);
      this.tasks.splice(0, this.tasks.length, ...others);
      return {};
    }
    if (path === '/api/events' && req.method === 'GET') {
      return [
        { date: '2026-10-01T09:15', title: 'Order 1001 received', note: 'From the customer portal', outcome: 'ok' },
        { date: '2026-10-02T11:40', title: 'Order 1001 approved', note: 'By Luca, manager', outcome: 'ok' },
        { date: '2026-10-03T16:05', title: 'Shipment delayed', note: 'The courier reports a one-day delay', outcome: 'ko' },
        { date: '2026-10-05T10:00', title: 'Order 1001 delivered', outcome: 'ok' },
      ];
    }
    if (path === '/api/customers' && req.method === 'GET') {
      // Case-insensitive search on name and city; at most 8 results.
      // With id: the row of that customer (to show the text of a value already chosen).
      const id = req.query?.['id'];
      if (id !== undefined) return this.customers.filter((c) => String(c.id) === String(id));
      const q = String(req.query?.['q'] ?? '').toLowerCase();
      return this.customers.filter((c) => !q || c.name.toLowerCase().includes(q) || c.city.toLowerCase().includes(q)).slice(0, 8);
    }
    if (path === '/api/invoices/query-words' && req.method === 'GET') {
      // Suggestions for the word being written in an invoice query: the names of the criteria, then their values.
      const word = String(req.query?.['word'] ?? '').toLowerCase();
      const colon = word.indexOf(':');
      if (colon < 0) {
        return ['status', 'customer', 'type']
          .filter((name) => name.startsWith(word))
          .map((name) => ({ insert: `${name}:`, label: `${name}:`, example: name === 'status' ? 'status:paid' : name === 'customer' ? 'customer:smith' : 'type:sales' }));
      }
      const criterion = word.slice(0, colon);
      const start = word.slice(colon + 1);
      const values =
        criterion === 'status' ? ['draft', 'sent', 'paid'] : criterion === 'type' ? ['sales', 'purchase'] : criterion === 'customer' ? this.customers.map((c) => c.name.split(' ')[0].toLowerCase()) : [];
      return values.filter((v) => v.startsWith(start)).slice(0, 8).map((v) => ({ insert: `${criterion}:${v} `, label: `${criterion}:${v}` }));
    }
    // Files of the example project, for the links of the rows (href): the folder and the name build the path.
    if (path === '/api/attachments' && req.method === 'GET') {
      // The address and the type of every file, for the preview (images and PDFs) and its thumbnails.
      return [
        { id: 1, folder: 'images', file: 'tasks.svg', kind: 'Image', type: 'image/svg+xml', thumb: '/examples/images/tasks.svg' },
        { id: 2, folder: 'i18n', file: 'en.json', kind: 'Translations', type: 'application/json', thumb: null },
        { id: 3, folder: 'files', file: 'handbook.pdf', kind: 'Document', type: 'application/pdf', thumb: null },
        { id: 4, folder: 'i18n', file: 'it.json', kind: 'Translations', type: 'application/json', thumb: null },
      ].map((row) => ({ ...row, url: `/examples/${row.folder}/${row.file}` }));
    }
    if (path === '/api/packages' && req.method === 'GET') return this.packages.map((p) => ({ ...p }));
    if (path === '/api/packages' && req.method === 'POST') {
      const body = req.body ?? {};
      if (!body['name']) throw new Error('400');
      this.packages.unshift({ id: this.packages.length + 1, name: String(body['name']), description: String(body['description'] ?? ''), created: '2026-10-07' });
      return {};
    }
    if (path === '/api/expenses' && req.method === 'GET') {
      const status = req.query?.['status'];
      const match = (e: Expense): boolean => !status || (status === 'reviewed' ? e.status !== 'to-review' : e.status === status);
      return this.page(this.expenses.filter(match).map((e) => ({ ...e })), req.query);
    }
    const review = /^\/api\/expenses\/(\d+)\/review$/.exec(path);
    if (review && req.method === 'POST') {
      const expense = this.expenses.find((e) => e.id === Number(review[1]));
      const outcome = req.body?.['outcome'];
      if (!expense || expense.status !== 'to-review' || (outcome !== 'accepted' && outcome !== 'rejected')) throw new Error('409');
      expense.status = outcome;
      return {};
    }
    return undefined;
  }

  private view(o: Order): Record<string, unknown> {
    return { ...o, _perm: { update: o.status !== 'approved' } };
  }
}

/** The Markdown of a comment, checked as a service would: not empty, at most 5000 characters. */
function commentText(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text || text.length > 5000) throw new Error('400');
  return text;
}

function mentionsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}
