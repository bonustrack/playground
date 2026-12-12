export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface Waypoint extends Point {
  crouch: boolean;
}

export interface Graph {
  x0: number;
  z0: number;
  width: number;
  offsets: Uint32Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  crouch: Uint8Array;
  edges: Int32Array;
}

export const GRID = 0.5;
export const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

export function navigation(graph: Graph) {
  const { x, y, z, width, edges, crouch, offsets } = graph;
  const size = x.length;
  const cost = new Float64Array(size);
  const priority = new Float64Array(size);
  const previous = new Int32Array(size);
  const closed = new Uint8Array(size);
  const heap: number[] = [];

  const point = (i: number): Waypoint => ({ x: x[i]!, y: y[i]!, z: z[i]!, crouch: !!crouch[i] });

  function nearest(pos: Point): number {
    const col = Math.round((pos.x - graph.x0) / GRID);
    const row = Math.round((pos.z - graph.z0) / GRID);
    let best = Infinity;
    let result = -1;
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        if (col + dx < 0 || col + dx >= width) continue;
        const index = (row + dz) * width + col + dx;
        if (index < 0 || index >= offsets.length - 1) continue;
        for (let i = offsets[index]!; i < offsets[index + 1]!; i++) {
          const d = (pos.x - x[i]!) ** 2 + (pos.y - y[i]!) ** 2 + (pos.z - z[i]!) ** 2;
          if (d >= best) continue;
          best = d;
          result = i;
        }
      }
    }
    return result;
  }

  function push(node: number): void {
    let child = heap.length;
    while (child) {
      const parent = (child - 1) >> 1;
      if (priority[heap[parent]!]! <= priority[node]!) break;
      heap[child] = heap[parent]!;
      child = parent;
    }
    heap[child] = node;
  }

  function pop(): number {
    const first = heap[0]!;
    const last = heap.pop()!;
    let i = 0;
    while (2 * i + 1 < heap.length) {
      let child = 2 * i + 1;
      if (child + 1 < heap.length && priority[heap[child + 1]!]! < priority[heap[child]!]!) child++;
      if (priority[last]! <= priority[heap[child]!]!) break;
      heap[i] = heap[child]!;
      i = child;
    }
    if (heap.length) heap[i] = last;
    return first;
  }

  function route(from: Point, to: Point): Waypoint[] {
    const start = nearest(from);
    const goal = nearest(to);
    if (start < 0 || goal < 0) return [];
    heap.length = 0;
    closed.fill(0);
    cost.fill(Infinity);
    cost[start] = 0;
    push(start);
    while (heap.length) {
      const i = pop();
      if (closed[i]) continue;
      if (i === goal) {
        const path: Waypoint[] = [];
        for (let j = goal; j !== start; j = previous[j]!) path.push(point(j));
        return path.reverse();
      }
      closed[i] = 1;
      for (let d = 0; d < 8; d++) {
        const j = edges[i * 8 + d]!;
        if (j < 0 || closed[j]) continue;
        const rise = y[j]! - y[i]!;
        const next = cost[i]! + (d < 4 ? 1 : Math.SQRT2) + (rise > 0.33 ? 6 : rise < -0.33 ? 1 : 0) + (crouch[j] ? 0.6 : 0);
        if (next >= cost[j]!) continue;
        previous[j] = i;
        cost[j] = next;
        const dx = x[goal]! - x[j]!;
        const dz = z[goal]! - z[j]!;
        priority[j] = next + 1.25 * Math.sqrt(dx * dx + dz * dz) / GRID;
        push(j);
      }
    }
    return [];
  }

  function snap(pos: Point): Waypoint | null {
    const i = nearest(pos);
    return i === -1 ? null : point(i);
  }

  return { route, snap };
}

export type Navigation = ReturnType<typeof navigation>;
