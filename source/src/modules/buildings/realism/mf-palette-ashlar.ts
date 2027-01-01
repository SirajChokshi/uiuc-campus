
const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

const UNIT = 0.05, N = 60;
export const ASHLAR_TILE = UNIT * N;
export interface Block { x: number; y: number; w: number; h: number; tone: number; warm: number; du: number; dv: number }

const HEIGHTS = [3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8];

function pack(seed: number): number[][] | null {
  const top = new Int16Array(N), out: number[][] = [];
  let n = 0;
  const rnd = () => hash(n++, seed, 71), M = (i: number) => ((i % N) + N) % N, T = (i: number) => top[M(i)];
  for (let guard = 0; guard < 400; guard++) {
    let lo = N;
    for (let i = 0; i < N; i++) lo = Math.min(lo, top[i]);
    if (lo === N) return out;
    let x0 = Math.floor(rnd() * N), gap = 1;
    if (top.some((t) => t !== lo)) while (!(T(x0) === lo && T(x0 - 1) !== lo)) x0++;
    while (gap < N && T(x0 + gap) === lo) gap++;
    if (gap < 5) return null;
    const room = N - lo, fits = (h: number) => h >= 3 && h <= 8 && (room - h === 0 || room - h >= 3);
    const level = [T(x0 - 1) - lo, T(x0 + gap) - lo, room].filter(fits);
    let h = level.length && rnd() < 0.7 ? level[Math.floor(rnd() * level.length)] : HEIGHTS[Math.floor(rnd() * HEIGHTS.length)];
    if (!fits(h)) h = room <= 8 ? room : room - 3;
    const least = Math.max(5, Math.ceil(h * 1.3));
    let w = Math.round(least + (2 + h * 1.6) * rnd());
    if (gap - w < 5) w = gap >= 14 && gap > w ? Math.round(gap / 2) : gap;
    if (w > 22) w = Math.round(gap / 2);
    const near = (e: number) => lo > 0 && out.some(([bx, by, bw, bh]) => by + bh === lo && [bx, bx + bw].some((j) => Math.min(M(j - e), M(e - j)) < 2));
    const fromLeft = rnd() < 0.5;
    if (w < gap && near(fromLeft ? x0 + w : x0 + gap - w)) w += gap - w >= 8 ? 3 : w - 3 >= 5 ? -3 : 0;
    const x = M(fromLeft ? x0 : x0 + gap - w);
    out.push([x, lo, w, h]);
    for (let i = 0; i < w; i++) top[M(x + i)] = lo + h;
  }
  return null;
}

export function ashlarLayout() {
  let packed: number[][] | null = null;
  for (let s = 669; !packed; s++) packed = pack(s);
  const grid = new Int16Array(N * N);
  const blocks: Block[] = packed.map(([x, y, w, h], id) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) grid[j * N + (i % N)] = id;
    const r = hash(id, 1, 72);
    return { x: x * UNIT, y: y * UNIT, w: w * UNIT, h: h * UNIT, tone: r < 0.1 ? 0.89 : 0.94 + 0.12 * ((r - 0.1) / 0.9), warm: (hash(id, 2, 72) - 0.5) * 0.05, du: hash(id, 3, 72), dv: hash(id, 4, 72) };
  });
  return { blocks, grid };
}

function cloud(seed: number) {
  const g = Float32Array.from({ length: 4096 }, (_, i) => hash(i, seed, 76) - 0.5);
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = i & 63, x1 = (i + 1) & 63, y0 = (j & 63) * 64, y1 = ((j + 1) & 63) * 64;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
    return a + (b - a) * sy;
  };
}

export interface AshlarPoint {
  block: Block;
  x: number; y: number;
  edge: number;
  cloud: number;
}

export function ashlarField() {
  const { blocks, grid } = ashlarLayout(), T = ASHLAR_TILE, broad = cloud(1), fine = cloud(2);
  const p: AshlarPoint = { block: blocks[0], x: 0, y: 0, edge: 0, cloud: 0 };
  return (u: number, v: number): AshlarPoint => {
    const b = blocks[grid[Math.min(N - 1, Math.floor(v * N)) * N + Math.min(N - 1, Math.floor(u * N))]];
    let x = u * T - b.x;
    if (x < -1e-9) x += T;
    const y = v * T - b.y;
    p.block = b; p.x = x; p.y = y; p.edge = Math.min(x, b.w - x, y, b.h - y);
    p.cloud = broad(b.du * 64 + x * 4, b.dv * 64 + y * 5) + 0.5 * fine(b.dv * 64 + x * 14, b.du * 64 + y * 16);
    return p;
  };
}
