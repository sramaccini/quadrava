import type { NodeDefinition } from 'schema';
import { layoutGraph, nodeLines, readGraph, scrollToShow, type GraphLayoutEdge } from './graph-layout';
import { plain, renderScreen, type ScreenHarness } from './screen-testing';

const box = (...keys: string[]) => keys.map((key) => ({ key, width: 100 }));
const workflow: GraphLayoutEdge[] = [
  { from: 'todo', to: 'doing', label: 'Start' },
  { from: 'doing', to: 'done', label: 'Finish' },
  { from: 'doing', to: 'todo', label: 'Pause' },
  { from: 'done', to: 'doing', label: 'Reopen' },
  { from: null, to: 'todo', label: 'Reset' },
];

describe('graph layout', () => {
  it('puts the nodes in columns from left to right, following the edges from the nodes nobody reaches', () => {
    const layout = layoutGraph(box('done', 'doing', 'todo'), [{ from: 'todo', to: 'doing' }, { from: 'doing', to: 'done' }]);
    const column = Object.fromEntries(layout.nodes.map((n) => [n.key, n.layer]));
    expect(column).toEqual({ todo: 0, doing: 1, done: 2 });
    const x = Object.fromEntries(layout.nodes.map((n) => [n.key, n.x]));
    expect(x['todo']).toBeLessThan(x['doing']);
    expect(x['doing']).toBeLessThan(x['done']);
  });

  it('starts from the start node when the graph is a cycle, and draws edges that go back below the nodes', () => {
    const layout = layoutGraph(box('todo', 'doing', 'done'), workflow, { start: 'todo' });
    expect(layout.nodes.map((n) => [n.key, n.layer])).toEqual([['todo', 0], ['doing', 1], ['done', 2]]);
    expect(layout.edges.map((e) => [e.label, e.kind])).toEqual([['Start', 'forward'], ['Finish', 'forward'], ['Pause', 'back'], ['Reopen', 'back'], ['Reset', 'any']]);
    const bottom = Math.max(...layout.nodes.map((n) => n.y + n.height));
    const back = layout.edges.filter((e) => e.kind === 'back');
    // Each in its own lane, below the nodes, and inside the drawing.
    expect(back.every((e) => e.labelY > bottom)).toBe(true);
    expect(back[0].labelY).not.toBe(back[1].labelY);
    expect(layout.height).toBeGreaterThan(Math.max(...back.map((e) => e.labelY)));
  });

  it('puts a node after every node that leads forward to it, so that the last status of a workflow comes last', () => {
    const column = (keys: string[], edges: [string, string][], start = 'todo') => Object.fromEntries(layoutGraph(box(...keys), edges.map(([from, to]) => ({ from, to })), { start }).nodes.map((n) => [n.key, n.layer]));
    // From doing there is a shortcut to done, which also comes after review and ready.
    const edges: [string, string][] = [['todo', 'doing'], ['doing', 'done'], ['doing', 'review'], ['review', 'ready'], ['ready', 'done'], ['done', 'review'], ['done', 'doing'], ['done', 'todo']];
    expect(column(['todo', 'doing', 'review', 'ready', 'done'], edges)).toEqual({ todo: 0, doing: 1, review: 2, ready: 3, done: 4 });
    // Listed before ready, done stays near doing: the order of the nodes tells which way is forward.
    expect(column(['todo', 'doing', 'done', 'review', 'ready'], edges.slice(0, 5))).toEqual({ todo: 0, doing: 1, done: 2, review: 2, ready: 3 });
    // The start stays first also when it is listed last; a cycle does not push its nodes forever.
    expect(column(['x', 'a', 'b', 'todo'], [['todo', 'a'], ['todo', 'b'], ['a', 'b'], ['b', 'a'], ['x', 'todo']])).toMatchObject({ todo: 0, a: 1, b: 2, x: 0 });
  });

  it('an edge from any node starts from one marker above its node', () => {
    const layout = layoutGraph(box('a', 'b'), [{ from: 'a', to: 'b' }, { from: null, to: 'a' }, { from: null, to: 'a', label: 'again' }], { anyWidth: 40 });
    const a = layout.nodes.find((n) => n.key === 'a')!;
    expect(layout.anys).toEqual([{ to: 'a', x: a.x + 30, y: a.y - 36, width: 40, height: 22 }]);
    expect(layout.edges.filter((e) => e.kind === 'any').length).toBe(2);
    expect(layout.anys[0].y).toBeGreaterThanOrEqual(0);
  });

  it('orders a column by the nodes the edges come from, to cross fewer edges', () => {
    // a → y, b → x: x goes next to b, y next to a.
    const layout = layoutGraph(box('a', 'b', 'y', 'x'), [{ from: 'a', to: 'y' }, { from: 'b', to: 'x' }, { from: 'a', to: 'x' }, { from: 'b', to: 'x' }]);
    const y = Object.fromEntries(layout.nodes.map((n) => [n.key, n.y]));
    expect(y['a']).toBeLessThan(y['b']);
    expect(y['y']).toBeLessThan(y['x']);
  });

  it('ignores edges to unknown nodes, keeps unconnected nodes and is deterministic', () => {
    const nodes = box('a', 'b', 'lonely');
    const edges = [{ from: 'a', to: 'b' }, { from: 'a', to: 'ghost' }, { from: 'ghost', to: 'b' }, { from: 'b', to: 'b', label: 'stay' }];
    const layout = layoutGraph(nodes, edges);
    expect(layout.nodes.map((n) => n.key).sort()).toEqual(['a', 'b', 'lonely']);
    expect(layout.edges.map((e) => e.kind)).toEqual(['forward', 'self']);
    expect(layoutGraph(nodes, edges)).toEqual(layout);
    expect(layoutGraph([], []).nodes).toEqual([]);
  });
});

describe('long labels and names of connections', () => {
  it('a long node label goes on two lines broken between words, then ends with «…»', () => {
    expect(nodeLines('In review')).toEqual(['In review']);
    expect(nodeLines('Waiting for the approval of the customer', 26)).toEqual(['Waiting for the approval', 'of the customer']);
    expect(nodeLines('Waiting for the approval of the customer and of the legal department', 26)).toEqual(['Waiting for the approval', 'of the customer and of th…']);
    expect(nodeLines('Supercalifragilisticexpialidocious', 26)).toEqual(['Supercalifragilisticexpial', 'idocious']);
    expect(nodeLines('Waiting for the approval of the customer and of the legal department').every((line) => line.length <= 26)).toBe(true);
  });

  it('connections forward between the same two nodes put their names at different heights', () => {
    const layout = layoutGraph(box('todo', 'doing'), [{ from: 'todo', to: 'doing', label: 'Start' }, { from: 'todo', to: 'doing', label: 'Resume' }]);
    const [start, resume] = layout.edges;
    expect(start.path).not.toBe(resume.path);
    expect(Math.abs(start.labelY - resume.labelY)).toBeGreaterThanOrEqual(14);
  });

  it('the name of a connection that goes back stays below every box, also with boxes in between', () => {
    // todo and done in the first and last columns, two boxes in the middle column: Reopen goes from done to todo.
    const layout = layoutGraph(box('todo', 'a', 'b', 'done'), [{ from: 'todo', to: 'a' }, { from: 'todo', to: 'b' }, { from: 'a', to: 'done' }, { from: 'b', to: 'done' }, { from: 'done', to: 'todo', label: 'Reopen' }]);
    const reopen = layout.edges.find((e) => e.label === 'Reopen')!;
    const bottom = Math.max(...layout.nodes.map((n) => n.y + n.height));
    // The text is 11 px high above its baseline: all of it is below the boxes and inside the drawing.
    expect(reopen.labelY - 11).toBeGreaterThan(bottom);
    expect(layout.height).toBeGreaterThan(reopen.labelY);
  });

  it('with the names shown, the gap between two columns fits the longest name of the connections between them', () => {
    const edges = [{ from: 'a', to: 'b', label: 'Send to the second level of support' }];
    const without = layoutGraph(box('a', 'b'), edges);
    const shown = layoutGraph(box('a', 'b'), edges, { labels: true });
    const gap = (l: typeof shown): number => l.nodes[1].x - (l.nodes[0].x + l.nodes[0].width);
    expect(gap(without)).toBe(96);
    // 30 characters at most (the rest ends with «…»), about 6.4 px each, with room on both sides.
    expect(gap(shown)).toBeGreaterThanOrEqual(30 * 6.4);
  });
});

/** Points along a path of the drawing (absolute `M`, `L`, `Q` and `C`). */
function pointsOf(path: string): [number, number][] {
  const points: [number, number][] = [];
  let at: [number, number] = [0, 0];
  for (const [, command, args] of path.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const n = args.trim().split(/\s+/).map(Number);
    const curve: [number, number][] = [at];
    for (let i = 0; i < n.length; i += 2) curve.push([n[i], n[i + 1]]);
    if (!['M', 'L', 'Q', 'C'].includes(command)) throw new Error(`unexpected command ${command}`);
    for (let step = 0; command !== 'M' && step <= 100; step++) {
      // De Casteljau: the same for a line, a quadratic and a cubic curve.
      let level = curve;
      while (level.length > 1) level = level.slice(1).map((p, i) => [level[i][0] + (p[0] - level[i][0]) * (step / 100), level[i][1] + (p[1] - level[i][1]) * (step / 100)]);
      points.push(level[0]);
    }
    at = curve[curve.length - 1];
  }
  return points;
}

describe('lines and boxes', () => {
  const edge = (from: string, to: string, label = `${from} to ${to}`): GraphLayoutEdge => ({ from, to, label });
  /** The boxes a line passes behind, besides the ends of the line itself. */
  const crossings = (layout: ReturnType<typeof layoutGraph>): string[] =>
    layout.edges.flatMap((e) => {
      const points = pointsOf(e.path);
      return layout.nodes
        .filter((n) => points.some(([x, y]) => x > n.x + 0.5 && x < n.x + n.width - 0.5 && y > n.y + 0.5 && y < n.y + n.height - 0.5))
        .map((n) => `${e.label} behind ${n.key}`);
    });
  // The workflow of a real project: statuses in the same column with a way back, a shortcut to the last one.
  const statuses = [{ key: 'todo', width: 96 }, { key: 'progress', width: 107 }, { key: 'hold', width: 96 }, { key: 'review', width: 200 }, { key: 'ready', width: 143 }, { key: 'done', width: 96 }];
  const transitions = [
    edge('todo', 'progress'), edge('progress', 'done'), edge('done', 'progress'), edge('progress', 'hold'), edge('hold', 'progress'),
    edge('progress', 'review'), edge('review', 'progress'), edge('review', 'ready'), edge('ready', 'done'),
  ];

  it.each([true, false])('no line passes behind a box when statuses of the same column have a way back (names shown: %s)', (labels) => {
    const layout = layoutGraph(statuses, transitions, { start: 'todo', labels });
    expect(layout.nodes.filter((n) => n.layer === 2).map((n) => n.key)).toEqual(['hold', 'review']);
    expect(crossings(layout)).toEqual([]);
    // The same with the last status listed, and placed, beside the others.
    const beside = layoutGraph([statuses[0], statuses[1], statuses[5], ...statuses.slice(2, 5)], transitions, { start: 'todo', labels });
    expect(beside.nodes.filter((n) => n.layer === 2).length).toBe(3);
    expect(crossings(beside)).toEqual([]);
  });

  it('an edge that goes past a column passes between its boxes, with its name clear of them', () => {
    // «late» has nothing before it, so it is in the first column and its edge goes past the second one.
    const layout = layoutGraph(box('a', 'b', 'c', 'd', 'late'), [edge('a', 'b'), edge('a', 'c'), edge('b', 'd'), edge('c', 'd'), edge('late', 'd', 'Straight to the end of it all')], { start: 'a', labels: true });
    const long = layout.edges[4];
    expect(layout.nodes.map((n) => [n.key, n.layer])).toEqual(expect.arrayContaining([['late', 0], ['d', 2]]));
    expect(long.kind).toBe('forward');
    expect(crossings(layout)).toEqual([]);
    expect(layout.nodes.filter((n) => long.labelY > n.y && long.labelY - 11 < n.y + n.height && Math.abs(long.labelX - (n.x + n.width / 2)) < 95 + n.width / 2)).toEqual([]);
  });

  it('edges inside a column, also the first one, go around it and stay in the drawing', () => {
    const layout = layoutGraph(box('a', 'b', 'c'), [edge('a', 'b'), edge('a', 'c'), edge('b', 'c'), edge('c', 'b'), edge('b', 'a'), edge('b', 'b')], { start: 'a', labels: true });
    const cycle = layoutGraph(box('p', 'q', 'r', 's'), [edge('p', 'r'), edge('q', 's'), edge('r', 'p'), edge('s', 'q'), edge('r', 's'), edge('s', 'r'), edge('r', 'q')], { labels: true });
    for (const drawing of [layout, cycle]) {
      expect(crossings(drawing)).toEqual([]);
      const points = drawing.edges.flatMap((e) => pointsOf(e.path));
      expect(points.every(([x, y]) => x >= 0 && y >= 0 && x <= drawing.width && y <= drawing.height)).toBe(true);
    }
  });

  it('lines that go back do not share a stretch, so that each can be followed', () => {
    const layout = layoutGraph(statuses, transitions, { start: 'todo', labels: true });
    // Straight stretches at least 20 px long: the same line and an overlapping stretch would hide one of the two.
    const stretches = layout.edges.filter((e) => e.kind === 'back').flatMap((e) =>
      [...e.path.matchAll(/([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+)/g)].map(([, ...n]) => ({ edge: e.index, n: n.map(Number) })).filter(({ n }) => Math.abs(n[0] - n[2]) + Math.abs(n[1] - n[3]) >= 20));
    expect(stretches.length).toBeGreaterThan(8);
    const overlap = (a: number, b: number, c: number, d: number): boolean => Math.min(Math.max(a, b), Math.max(c, d)) - Math.max(Math.min(a, b), Math.min(c, d)) > 1;
    const shared = stretches.filter((p) => stretches.some((q) => q.edge !== p.edge && ((p.n[0] === p.n[2] && q.n[0] === q.n[2] && Math.abs(p.n[0] - q.n[0]) < 4 && overlap(p.n[1], p.n[3], q.n[1], q.n[3])) || (p.n[1] === p.n[3] && q.n[1] === q.n[3] && Math.abs(p.n[1] - q.n[1]) < 4 && overlap(p.n[0], p.n[2], q.n[0], q.n[2])))));
    expect(shared).toEqual([]);
  });
});

describe('graph data', () => {
  it('reads nodes and edges from the fields of the answer, with translated labels and tones', () => {
    const data = {
      statuses: [{ id: 'todo', name: 'To do', category: 'new' }, { id: 'done', name: 'Done', category: 'done' }, { name: 'no key' }],
      transitions: [{ from: 'todo', to: 'done', name: 'Finish' }, { from: null, to: 'todo', name: 'Reset' }, { from: 'todo' }],
    };
    const graph = readGraph(data, {
      nodes: { field: 'statuses', valueKey: 'values.status', toneField: 'category', tones: { done: 'success' } },
      edges: { field: 'transitions', labelField: 'name' },
    }, (key, fallback) => (key === 'values.status.done' ? 'Fatto' : fallback));
    expect(graph.nodes).toEqual([{ key: 'todo', label: 'To do', tone: 'neutral' }, { key: 'done', label: 'Fatto', tone: 'success' }]);
    expect(graph.edges).toEqual([{ from: 'todo', to: 'done', label: 'Finish' }, { from: null, to: 'todo', label: 'Reset' }]);
  });

  it('without tones the value of toneField is the tone; a missing field gives no rows', () => {
    const graph = readGraph({ nodes: [{ key: 'a', title: 'A', tone: 'danger' }] }, { nodes: { field: 'nodes', keyField: 'key', labelField: 'title', toneField: 'tone' }, edges: { field: 'links' } }, (_, f) => f);
    expect(graph).toEqual({ nodes: [{ key: 'a', label: 'A', tone: 'danger' }], edges: [] });
  });
});

describe('graph', () => {
  const node = (extra: Record<string, unknown> = {}): NodeDefinition => ({
    type: 'graph',
    source: 'workflow',
    nodes: { field: 'statuses', toneField: 'tone' },
    edges: { field: 'transitions', labelField: 'name' },
    highlight: '{{ "doing" }}',
    start: 'todo',
    caption: 'Workflow',
    ...extra,
  } as NodeDefinition);
  const dataSources = { workflow: { type: 'rest' as const, method: 'GET' as const, url: '/api/workflow' } };
  const respond = () => ({
    statuses: [{ id: 'todo', name: 'To do', tone: 'neutral' }, { id: 'doing', name: 'Doing', tone: 'primary' }, { id: 'done', name: 'Done', tone: 'success' }],
    transitions: workflow.map((e) => ({ from: e.from, to: e.to, name: e.label })),
  });
  const svg = (h: ScreenHarness): SVGSVGElement | null => h.el.querySelector('lc-graph svg');
  /** The text drawn by an element, without its tooltip (\`title\`). */
  const drawn = (el: Element): string => plain([...el.childNodes].filter((n) => n.nodeName !== 'title' && n.nodeType !== Node.COMMENT_NODE).map((n) => n.textContent).join(' '));
  const tool = (h: ScreenHarness, name: string): HTMLButtonElement => [...h.el.querySelectorAll<HTMLButtonElement>('lc-graph [role="toolbar"] button')].find((b) => (b.getAttribute('aria-label') ?? plain(b.textContent)) === name)!;

  it('draws the nodes with their tone, the current one highlighted, the start marked, the edges with their names', async () => {
    const h = await renderScreen({ components: [node()], dataSources, respond });
    await h.until(() => !!svg(h), 'drawn');
    const nodes = [...svg(h)!.querySelectorAll('g.node')];
    expect(nodes.map((g) => drawn(g.querySelector('text')!))).toEqual(['To do', 'Doing', 'Done']);
    expect(nodes.map((g) => g.querySelector('title')?.textContent)).toEqual(['To do', 'Doing', 'Done']);
    expect(nodes.map((g) => g.classList.contains('current'))).toEqual([false, true, false]);
    expect(svg(h)!.querySelectorAll('circle.start').length).toBe(1);
    expect(svg(h)!.querySelectorAll('path.edge').length).toBe(5);
    expect(svg(h)!.querySelectorAll('path.edge.back').length).toBe(2);
    expect(plain(svg(h)!.querySelector('g.any')?.textContent)).toBe('Any');
    expect([...svg(h)!.querySelectorAll('text.edge-label')].map(drawn)).toEqual(['Start', 'Finish', 'Pause', 'Reopen', 'Reset']);
    expect(svg(h)!.getAttribute('aria-hidden')).toBe('true');
    expect(h.reports).toEqual([]);
  });

  it('a long label is drawn on two lines and shortened, with the whole text as tooltip and for screen readers', async () => {
    const long = 'Waiting for the approval of the customer and of the legal department';
    const h = await renderScreen({
      components: [node()],
      dataSources,
      respond: () => ({ ...respond(), statuses: [{ id: 'todo', name: long, tone: 'neutral' }, ...respond().statuses.slice(1)] }),
    });
    await h.until(() => !!svg(h), 'drawn');
    const first = svg(h)!.querySelector('g.node')!;
    expect([...first.querySelectorAll('tspan')].map((t) => t.textContent)).toEqual(['Waiting for the approval', 'of the customer and of th…']);
    expect(first.querySelector('title')?.textContent).toBe(long);
    expect(Number(first.querySelector('rect')!.getAttribute('width'))).toBeLessThanOrEqual(220);
    expect(plain(h.el.querySelector('lc-graph .visually-hidden ul li')?.textContent)).toBe(`${long} (start)`);
    expect(h.reports).toEqual([]);
  });

  it('screen readers get the nodes and the connections as lists', async () => {
    const h = await renderScreen({ components: [node()], dataSources, respond });
    await h.until(() => !!svg(h), 'drawn');
    const lists = [...h.el.querySelectorAll('lc-graph .visually-hidden ul')].map((ul) => [...ul.querySelectorAll('li')].map((li) => plain(li.textContent)));
    expect(lists).toEqual([
      ['To do (start)', 'Doing (current)', 'Done'],
      ['To do → Doing: Start', 'Doing → Done: Finish', 'Doing → To do: Pause', 'Done → Doing: Reopen', 'Any → To do: Reset'],
    ]);
  });

  it('zooms in and out within limits and hides the names of the connections', async () => {
    const h = await renderScreen({ components: [node()], dataSources, respond });
    await h.until(() => !!svg(h), 'drawn');
    const width = Number(svg(h)!.getAttribute('width'));
    tool(h, 'Zoom in').click();
    await h.settle();
    expect(Number(svg(h)!.getAttribute('width'))).toBeCloseTo(width * 1.25, 0);
    expect(plain(h.el.querySelector('lc-graph .zoom')?.textContent)).toBe('125%');
    tool(h, 'Actual size').click();
    for (let i = 0; i < 5; i++) tool(h, 'Zoom out').click();
    await h.settle();
    expect(plain(h.el.querySelector('lc-graph .zoom')?.textContent)).toBe('50%');
    expect(tool(h, 'Zoom out').disabled).toBe(true);
    const names = tool(h, 'Connection names');
    expect(names.getAttribute('aria-pressed')).toBe('true');
    names.click();
    await h.settle();
    expect(names.getAttribute('aria-pressed')).toBe('false');
    expect(svg(h)!.querySelectorAll('text.edge-label').length).toBe(0);
  });

  it('starts without the names of the connections with edgeLabels false', async () => {
    const h = await renderScreen({ components: [node({ edgeLabels: false })], dataSources, respond });
    await h.until(() => !!svg(h), 'drawn');
    expect(svg(h)!.querySelectorAll('text.edge-label').length).toBe(0);
  });

  it('opens with the highlighted node in the middle when the graph is larger than its box, and leaves the drawing where the user puts it', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
    try {
      const h = await renderScreen({ components: [node({ highlight: '{{ "done" }}' })], dataSources, respond });
      await h.until(() => !!svg(h), 'drawn');
      const canvas = h.el.querySelector<HTMLElement>('lc-graph .canvas')!;
      const box = svg(h)!.querySelector('g.current rect')!;
      const middle = Number(box.getAttribute('x')) + Number(box.getAttribute('width')) / 2;
      expect(Math.abs(canvas.scrollLeft + 100 - middle)).toBeLessThanOrEqual(1);
      canvas.scrollLeft = 5;
      tool(h, 'Zoom in').click();
      await h.settle();
      expect(canvas.scrollLeft).toBe(5);
    } finally {
      width.mockRestore();
    }
  });

  it('scrollToShow: nothing to scroll when the stretch is already in view, otherwise it goes in the middle', () => {
    expect(scrollToShow(20, 100, 200)).toBe(0);
    expect(scrollToShow(500, 100, 200)).toBe(450);
    expect(scrollToShow(150, 100, 200)).toBe(100);
  });

  it('says when there is nothing to draw', async () => {
    const empty = await renderScreen({ components: [node()], dataSources, respond: () => ({ statuses: [], transitions: [] }) });
    await empty.until(() => plain(empty.el.querySelector('lc-graph')?.textContent) === 'No data.', 'empty');
  });
});
