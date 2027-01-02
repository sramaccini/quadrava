import { rowsOf } from 'core';
import type { GraphNode, Tone } from 'schema';
import { toneOf } from './menu-entries';

/** A node to lay out: its key and the width of its box (from the length of its label). */
export interface GraphLayoutNode {
  key: string;
  width: number;
}

/** An edge to lay out; `from: null` means from any node. */
export interface GraphLayoutEdge {
  from: string | null;
  to: string;
  label?: string;
}

export interface PlacedNode {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  layer: number;
}

/**
 * An edge with its SVG path and the place of its label. `forward` goes to a later column, `back` to the same or an
 * earlier one (drawn below the nodes), `self` from a node to itself, `any` from the «any» marker above its node. No path
 * passes behind the box of another node.
 */
export interface PlacedEdge {
  index: number;
  from: string | null;
  to: string;
  label?: string;
  kind: 'forward' | 'back' | 'self' | 'any';
  path: string;
  labelX: number;
  labelY: number;
}

/** The «any» marker above a node that some edges reach from any node. */
export interface PlacedAny {
  to: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GraphLayout {
  width: number;
  height: number;
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  anys: PlacedAny[];
}

export const GRAPH_NODE_HEIGHT = 40;
const GAP_X = 96;
const GAP_Y = 44;
const MARGIN = 16;
/** Room above every row for the «any» marker. */
const ANY_HEIGHT = 22;
const ANY_GAP = 14;
const TOP = MARGIN + ANY_HEIGHT + ANY_GAP;
/** Distance between the lanes, below the nodes, of the edges that go back. */
const LANE = 18;
/** Room kept in a column for an edge that goes past it to a later one, and where its line is in that room. */
const PASS_HEIGHT = 28;
const PASS_LINE = 18;
/** Beside a column, the vertical stretches of the edges that go back: distance of the first from the boxes, and between them. */
const TRACK_START = 18;
const TRACK = 10;
/** Radius of the corners of the edges that go back. */
const CORNER = 8;

const round = (n: number): number => Math.round(n * 10) / 10;
/** Distance between the middles of edges forward with the same two nodes (and between their labels). */
const TWIN_STEP = 16;
/** Width of a character of an edge label (11 px), as an estimate: the layout cannot measure text. */
const LABEL_CHAR = 6.4;
/** Characters of an edge label shown on the drawing; a longer one ends with «…» (the whole label in its tooltip). */
export const EDGE_LABEL_CHARS = 30;

/** A text of at most \`max\` characters, ending with «…» when it was longer. */
export function shortened(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

const labelWidth = (label: string): number => Math.ceil(shortened(label, EDGE_LABEL_CHARS).length * LABEL_CHAR);

/** A path of horizontal and vertical stretches through the points, with rounded corners. */
function roundedPath(points: readonly (readonly [number, number])[]): string {
  let path = `M ${round(points[0][0])} ${round(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [[ax, ay], [bx, by], [cx, cy]] = [points[i - 1], points[i], points[i + 1]];
    const before = Math.abs(bx - ax) + Math.abs(by - ay);
    const after = Math.abs(cx - bx) + Math.abs(cy - by);
    const r = Math.min(CORNER, before / 2, after / 2);
    path += ` L ${round(bx - Math.sign(bx - ax) * r)} ${round(by - Math.sign(by - ay) * r)} Q ${round(bx)} ${round(by)} ${round(bx + Math.sign(cx - bx) * r)} ${round(by + Math.sign(cy - by) * r)}`;
  }
  const [x, y] = points[points.length - 1];
  return `${path} L ${round(x)} ${round(y)}`;
}

/**
 * The column of every node, from its distance from the start (`distance`, the keys in the order of the data). An edge to a
 * node farther from the start goes forward; so does one to a node listed after its own, unless it closes a cycle or leads
 * to the start. A node goes after every node that leads forward to it, so that the last status of a workflow comes last
 * also when it has a shortcut.
 */
function columnsOf(keys: readonly string[], distance: ReadonlyMap<string, number>, edges: readonly GraphLayoutEdge[], start: string | null): Map<string, number> {
  const before = new Map<string, Set<string>>(keys.map((key) => [key, new Set()]));
  const order = new Map(keys.map((key, i) => [key, i]));
  /** Whether `key` comes, also through other nodes, after `earlier`. */
  const follows = (key: string, earlier: string, seen = new Set<string>()): boolean =>
    key === earlier || [...before.get(key)!].some((k) => !seen.has(k) && follows(k, earlier, seen.add(k)));
  const rest: { from: string; to: string }[] = [];
  for (const { from, to } of edges) {
    if (from === null || from === to) continue;
    if (distance.get(to)! > distance.get(from)!) before.get(to)!.add(from);
    else if (to !== start && order.get(to)! > order.get(from)!) rest.push({ from, to });
  }
  for (const { from, to } of rest) if (!follows(from, to)) before.get(to)!.add(from);
  const column = new Map<string, number>();
  const place = (key: string): number => {
    const known = column.get(key);
    if (known !== undefined) return known;
    const at = Math.max(-1, ...[...before.get(key)!].map(place)) + 1;
    column.set(key, at);
    return at;
  };
  keys.forEach(place);
  return column;
}

/** Characters on a line of a node label (13 px, at most 220 px wide with its padding). */
export const NODE_LINE_CHARS = 26;

/**
 * The label of a node on at most two lines of \`max\` characters, broken between words (inside a word only when it is
 * longer than a line); what does not fit ends with «…». The whole label stays available as the tooltip of the node
 * and in the lists for screen readers.
 */
export function nodeLines(label: string, max = NODE_LINE_CHARS): string[] {
  const text = label.trim().replace(/\s+/g, ' ');
  if (text.length <= max) return [text];
  const cut = (rest: string): [string, string] => {
    if (rest.length <= max) return [rest, ''];
    const space = rest.lastIndexOf(' ', max);
    const at = space > 0 ? space : max;
    return [rest.slice(0, at).trimEnd(), rest.slice(at).trimStart()];
  };
  const [first, rest] = cut(text);
  if (rest.length <= max) return [first, rest];
  return [first, shortened(rest, max)];
}

/**
 * Lays out a directed graph from left to right, in columns (layers): the start node (or the nodes without incoming
 * edges) in the first column, every other node after the nodes that lead forward to it (`columnsOf`). Within a column the nodes are ordered by the mean position of the nodes they come from, to
 * cross fewer edges. No edge passes behind the box of another node: one that goes past a column has its own room in it,
 * and one that goes back leaves from the bottom of its node, goes down beside the column when other nodes are below,
 * runs in its own lane below every node and goes up the same way. Edges from any node start from a small marker above
 * their node. Pure and deterministic: the same input gives the same drawing.
 */
export function layoutGraph(nodes: readonly GraphLayoutNode[], edges: readonly GraphLayoutEdge[], options: { start?: string | null; anyWidth?: number; labels?: boolean } = {}): GraphLayout {
  const byKey = new Map<string, GraphLayoutNode>();
  for (const node of nodes) if (!byKey.has(node.key)) byKey.set(node.key, node);
  const keys = [...byKey.keys()];
  const valid = edges.map((edge, index) => ({ ...edge, index })).filter((e) => byKey.has(e.to) && (e.from === null || byKey.has(e.from)));
  const out = new Map<string, string[]>(keys.map((k) => [k, []]));
  const incoming = new Map<string, number>(keys.map((k) => [k, 0]));
  for (const e of valid) {
    if (e.from === null || e.from === e.to) continue;
    out.get(e.from)!.push(e.to);
    incoming.set(e.to, incoming.get(e.to)! + 1);
  }

  // Distances: breadth-first from the start, then from the nodes nobody reaches, then from whatever is left (cycles).
  const distance = new Map<string, number>();
  const visitOrder: string[] = [];
  const visit = (root: string): void => {
    if (distance.has(root)) return;
    distance.set(root, 0);
    const queue = [root];
    while (queue.length) {
      const key = queue.shift()!;
      visitOrder.push(key);
      for (const next of out.get(key)!) {
        if (distance.has(next)) continue;
        distance.set(next, distance.get(key)! + 1);
        queue.push(next);
      }
    }
  };
  const start = options.start != null && byKey.has(options.start) ? options.start : null;
  if (start !== null) visit(start);
  for (const key of keys) if (incoming.get(key) === 0) visit(key);
  for (const key of keys) visit(key);

  const layer = columnsOf(keys, distance, valid, start);
  const columns: string[][] = [];
  for (const key of visitOrder) (columns[layer.get(key)!] ??= []).push(key);
  // An edge that goes past some columns takes a place in each of them, like a node without a box.
  const passes = new Map<string, number>();
  const passKey = (index: number, column: number): string => `\u0000${index}:${column}`;
  for (const e of valid) {
    if (e.from === null) continue;
    for (let c = layer.get(e.from)! + 1; c < layer.get(e.to)!; c++) {
      columns[c].push(passKey(e.index, c));
      passes.set(passKey(e.index, c), e.index);
    }
  }
  /** What leads to a node, or to the place of an edge, from the column before. */
  const comesFrom = (key: string, c: number): string[] => {
    const own = passes.get(key);
    return valid
      .filter((e) => e.from !== null && layer.get(e.from)! < c && (own === undefined ? e.to === key : e.index === own))
      .map((e) => (layer.get(e.from!)! === c - 1 ? e.from! : passKey(e.index, c - 1)));
  };
  // Within a column, the mean position of what leads to it from the column before; two passes are enough here.
  const position = new Map<string, number>();
  const place = (): void => columns.forEach((column) => column.forEach((key, i) => position.set(key, i)));
  place();
  for (let pass = 0; pass < 2; pass++) {
    for (let c = 1; c < columns.length; c++) {
      const mean = (key: string): number => {
        const from = comesFrom(key, c).map((k) => position.get(k)!);
        return from.length ? from.reduce((a, b) => a + b, 0) / from.length : position.get(key)!;
      };
      const weights = new Map(columns[c].map((key) => [key, mean(key)]));
      columns[c] = [...columns[c]].sort((a, b) => weights.get(a)! - weights.get(b)! || position.get(a)! - position.get(b)!);
      place();
    }
  }

  // Edges that go back: how many lines go down on the left of a column (from its nodes) and up on its right (to its nodes).
  // The last node of a column has nothing below it: its lines go straight down.
  const last = new Set(columns.map((column) => column.filter((key) => !passes.has(key)).at(-1)!));
  const backs = valid.filter((e): e is typeof e & { from: string } => e.from !== null && e.from !== e.to && layer.get(e.to)! <= layer.get(e.from)!);
  // The shorter ones in the upper lanes, to cross fewer lines.
  const span = (e: { from: string; to: string }): number => layer.get(e.from)! - layer.get(e.to)!;
  backs.sort((a, b) => span(a) - span(b) || a.index - b.index);
  const beside = (count: number): number => (count ? TRACK_START + count * TRACK : 0);
  const leftRoom = columns.map((_, c) => beside(backs.filter((e) => layer.get(e.from) === c && !last.has(e.from)).length));
  const rightRoom = columns.map((_, c) => beside(backs.filter((e) => layer.get(e.to) === c && !last.has(e.to)).length));

  // The gap after a column leaves room for the longest label of the edges that go to the next one, and a column for the
  // labels of the edges that go past it, when labels are shown.
  const gaps = columns.map(() => GAP_X);
  const widths = columns.map((column) => Math.max(...column.map((key) => byKey.get(key)?.width ?? 0)));
  if (options.labels) {
    for (const e of valid) {
      if (!e.label || e.from === null) continue;
      const c = layer.get(e.from)!;
      const to = layer.get(e.to)!;
      if (to === c + 1) gaps[c] = Math.max(gaps[c], labelWidth(e.label) + 40);
      if (to > c + 1) widths[c + 1] = Math.max(widths[c + 1], labelWidth(e.label));
    }
  }

  // Coordinates: each column as wide as its widest node, centred vertically on the tallest column.
  const rowStep = GRAPH_NODE_HEIGHT + GAP_Y + ANY_HEIGHT;
  const heightOf = (column: readonly string[]): number => column.reduce((sum, key) => sum + (passes.has(key) ? PASS_HEIGHT : rowStep), 0);
  const tallest = Math.max(0, ...columns.map(heightOf));
  const columnX: number[] = [];
  const passY = new Map<string, number>();
  const placed = new Map<string, PlacedNode>();
  let x = MARGIN + (leftRoom[0] ?? 0);
  columns.forEach((column, c) => {
    const width = widths[c];
    columnX.push(x);
    let y = MARGIN + (tallest - heightOf(column)) / 2;
    for (const key of column) {
      const node = byKey.get(key);
      if (!node) {
        passY.set(key, y + PASS_LINE);
        y += PASS_HEIGHT;
        continue;
      }
      placed.set(key, { key, x: round(x + (width - node.width) / 2), y: round(y + TOP - MARGIN), width: node.width, height: GRAPH_NODE_HEIGHT, layer: c });
      y += rowStep;
    }
    x += width + (c < columns.length - 1 ? rightRoom[c] + gaps[c] + leftRoom[c + 1] : rightRoom[c]);
  });
  let right = x + MARGIN;
  const bottom = Math.max(TOP, ...[...placed.values()].map((n) => n.y + n.height), ...passY.values());

  // Where the edges that go back leave and reach the bottom of their nodes: those that leave on the left half, those that
  // arrive on the right one, each at its own depth so that they do not cross.
  const lane = new Map(backs.map((e, i) => [e.index, bottom + 20 + i * LANE]));
  const ends = new Map<string, { x: number; depth: number; track: number }>();
  columns.forEach((column, c) => {
    let leftTracks = 0;
    let rightTracks = 0;
    for (const key of column.filter((k) => placed.has(k)).reverse()) {
      const node = placed.get(key)!;
      const outs = backs.filter((e) => e.from === key);
      const ins = backs.filter((e) => e.to === key).reverse();
      const all = [...outs, ...ins];
      const step = Math.min(16, (node.width - 24) / Math.max(1, all.length - 1));
      const depthStep = Math.min(6, 18 / Math.max(1, Math.max(outs.length, ins.length) - 1));
      const portX = (i: number): number => node.x + node.width / 2 + (i - (all.length - 1) / 2) * step;
      const under = node.y + node.height + 9;
      // From the deepest to the shallowest: the deepest turns nearest to the column.
      for (let i = outs.length - 1; i >= 0; i--) {
        ends.set(`out ${outs[i].index}`, { x: portX(i), depth: under + i * depthStep, track: last.has(key) ? portX(i) : columnX[c] - TRACK_START - leftTracks++ * TRACK });
      }
      ins.forEach((e, i) => {
        const at = portX(outs.length + i);
        ends.set(`in ${e.index}`, { x: at, depth: under + (ins.length - 1 - i) * depthStep, track: last.has(key) ? at : columnX[c] + widths[c] + TRACK_START + rightTracks++ * TRACK });
      });
    }
  });

  // Edges.
  const result: PlacedEdge[] = [];
  const anys = new Map<string, PlacedAny>();
  const anyWidth = options.anyWidth ?? 48;
  // Edges forward between the same two nodes are drawn side by side, each with its label at its own height.
  const twins = new Map<string, number[]>();
  for (const e of valid) {
    if (e.from === null || e.from === e.to || layer.get(e.to)! <= layer.get(e.from)!) continue;
    const pair = `${e.from}\u0000${e.to}`;
    twins.set(pair, [...(twins.get(pair) ?? []), e.index]);
  }
  for (const e of valid) {
    const to = placed.get(e.to)!;
    const base = { index: e.index, from: e.from, to: e.to, label: e.label };
    if (e.from === null) {
      const marker = anys.get(e.to) ?? { to: e.to, x: round(to.x + (to.width - anyWidth) / 2), y: round(to.y - ANY_GAP - ANY_HEIGHT), width: anyWidth, height: ANY_HEIGHT };
      anys.set(e.to, marker);
      const cx = round(to.x + to.width / 2);
      result.push({ ...base, kind: 'any', path: `M ${cx} ${marker.y + ANY_HEIGHT} L ${cx} ${to.y}`, labelX: round(marker.x + marker.width + 6), labelY: round(marker.y + ANY_HEIGHT / 2 + 4) });
      continue;
    }
    const from = placed.get(e.from)!;
    if (e.from === e.to) {
      const sx = from.x + from.width;
      const sy = from.y + 10;
      result.push({ ...base, kind: 'self', path: `M ${round(sx)} ${round(sy)} C ${round(sx + 34)} ${round(sy - 30)} ${round(sx + 34)} ${round(sy + 50)} ${round(sx)} ${round(sy + 20)}`, labelX: round(sx + 30), labelY: round(sy + 14) });
      continue;
    }
    if (to.layer > from.layer) {
      const sx = from.x + from.width;
      const sy = from.y + GRAPH_NODE_HEIGHT / 2;
      const ex = to.x;
      const ey = to.y + GRAPH_NODE_HEIGHT / 2;
      const group = twins.get(`${e.from}\u0000${e.to}`)!;
      // Offset of this edge from the middle: its ends stay on the side of the boxes, its middle (and label) moves by a full step.
      const offset = (group.indexOf(e.index) - (group.length - 1) / 2) * TWIN_STEP;
      const end = Math.max(-14, Math.min(14, offset));
      // Middle of the cubic curve: (P0 + 3 P1 + 3 P2 + P3) / 8, so the control points move by (8 offset - 2 end) / 6.
      const control = (8 * offset - 2 * end) / 6;
      // A curve in each gap, a straight stretch beside or past the boxes of each column.
      const past = to.layer - from.layer > 1;
      const heights = [sy + end];
      for (let c = from.layer + 1; c < to.layer; c++) heights.push(passY.get(passKey(e.index, c))!);
      heights.push(ey + end);
      let path = `M ${round(sx)} ${round(sy + end)}`;
      for (let c = from.layer; c < to.layer; c++) {
        const y1 = heights[c - from.layer];
        const y2 = heights[c - from.layer + 1];
        const x1 = columnX[c] + widths[c] + rightRoom[c];
        const x2 = columnX[c + 1] - leftRoom[c + 1];
        const dx = (x2 - x1) / 2;
        const bend = past ? 0 : control - end;
        path += ` L ${round(x1)} ${round(y1)} C ${round(x1 + dx)} ${round(y1 + bend)} ${round(x2 - dx)} ${round(y2 + bend)} ${round(x2)} ${round(y2)}`;
      }
      path += ` L ${round(ex)} ${round(ey + end)}`;
      const gapMiddle = (columnX[from.layer] + widths[from.layer] + rightRoom[from.layer] + columnX[from.layer + 1] - leftRoom[from.layer + 1]) / 2;
      result.push({
        ...base,
        kind: 'forward',
        path,
        // Past a column the label is on the line in the room kept there, otherwise in the middle of the gap.
        labelX: round(past ? columnX[from.layer + 1] + widths[from.layer + 1] / 2 : gapMiddle),
        labelY: round(past ? heights[1] - 5 : (sy + ey) / 2 + offset - 6),
      });
      continue;
    }
    // Back (or within the same column): down to its own lane below every node, with the label on it there, and up again.
    const start = ends.get(`out ${e.index}`)!;
    const arrival = ends.get(`in ${e.index}`)!;
    const depth = lane.get(e.index)!;
    const down: [number, number][] = last.has(e.from) ? [] : [[start.x, start.depth], [start.track, start.depth]];
    const up: [number, number][] = last.has(e.to) ? [] : [[arrival.track, arrival.depth], [arrival.x, arrival.depth]];
    // A label wider than its lane stays inside the drawing.
    const half = options.labels && e.label ? labelWidth(e.label) / 2 : 0;
    const labelX = Math.max((start.track + arrival.track) / 2, half + 4);
    right = Math.max(right, labelX + half + 4);
    result.push({
      ...base,
      kind: 'back',
      path: roundedPath([[start.x, from.y + GRAPH_NODE_HEIGHT], ...down, [start.track, depth], [arrival.track, depth], ...up, [arrival.x, to.y + GRAPH_NODE_HEIGHT]]),
      labelX: round(labelX),
      labelY: round(depth + 4),
    });
  }
  const height = bottom + (backs.length ? 20 + backs.length * LANE : 0) + MARGIN;
  return { width: round(Math.max(right, MARGIN * 2)), height: round(height), nodes: [...placed.values()], edges: result, anys: [...anys.values()] };
}

/** A node read from the data: key, label (translated) and tone. */
export interface GraphItem {
  key: string;
  label: string;
  tone: Tone;
}

/**
 * Where to scroll an axis of the drawing so that a stretch of it is in view: 0 when it already is from the start,
 * otherwise with the stretch in the middle.
 */
export function scrollToShow(start: number, length: number, room: number): number {
  return start + length <= room ? 0 : Math.max(0, Math.round(start + length / 2 - room / 2));
}

/** The nodes and edges of a `graph` read from the answer of its data source. */
export function readGraph(data: unknown, spec: Pick<GraphNode, 'nodes' | 'edges'>, translate: (key: string, fallback: string) => string): { nodes: GraphItem[]; edges: GraphLayoutEdge[] } {
  const list = (field: string | undefined): Record<string, unknown>[] => {
    const value = field === undefined ? data : (data !== null && typeof data === 'object' ? (data as Record<string, unknown>)[field] : undefined);
    return rowsOf(value);
  };
  const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
  const n = spec.nodes;
  const nodes = list(n.field).flatMap((row) => {
    const key = text(row[n.keyField ?? 'id']);
    if (!key) return [];
    const fallback = text(row[n.labelField ?? 'name']) || key;
    const toneValue = n.toneField ? text(row[n.toneField]) : '';
    return [{ key, label: n.valueKey ? translate(`${n.valueKey}.${key}`, fallback) : fallback, tone: n.tones ? toneOf(n.tones[toneValue]) : toneOf(toneValue) }];
  });
  const e = spec.edges;
  const edges = list(e.field).flatMap((row) => {
    const to = text(row[e.toField ?? 'to']);
    if (!to) return [];
    const from = text(row[e.fromField ?? 'from']);
    const label = e.labelField ? text(row[e.labelField]) : '';
    return [{ from: from || null, to, ...(label ? { label } : {}) }];
  });
  return { nodes, edges };
}
