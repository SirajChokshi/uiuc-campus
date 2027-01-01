
import { blur, byte, clamp, cover, deal, hash, lattice, light, mixIn, sm, tones, type Field, type Grain } from './mf-palette-patterns.ts';

const LONG = 0.2032, HIGH = LONG / 3;
const wrap = (i: number, n: number) => ((i % n) + n) % n;

interface Bond {
  cols: number;
  rows?: number; tile?: number;
  speckle?: number;
  halves?: () => Uint8Array; dark?: number[];
  joint: number; depth: number; bevel: number;
  colors: () => number[][]; mortar: number[];
  grain: number; flash: number; grit: number;
  lip: number;
  ao: number; rough: number;
  most?: number;
}

function bond(B: Bond, px: number, grain: Grain, seed: number): Field {
  const C = B.cols, R = B.rows ?? C * 3, T = tileOf(B), W = T / C, H = T / R, n = C * R, J = B.joint, w = Math.max(px, 0.0012), face = ((W - 2 * J) * (H - 2 * J)) / (W * H);
  const colors = B.colors(), { unit, joint } = tones(colors, colors.map(() => face / n), B.mortar, B.most);
  const drift = lattice(seed), grit = lattice(seed + 1), cells = 64 * Math.round(T / 0.27), along = Math.min(1, W / LONG), reach = Math.max(0.007, px * 1.5);
  const chips = Math.round(T / 0.004), chip = (u: number, v: number) => hash(Math.floor(u * chips), Math.floor(v * chips), seed) - 0.5;
  const halves = B.halves?.();
  if (halves && B.dark) for (let i = 0; i < n; i++) if (halves[i]) unit.set(B.dark, i * 3);
  return (u, v, o) => {
    const y = v * R, r = Math.min(R - 1, Math.floor(y)), x = u * C + (r % 2) * 0.5, c = Math.floor(x), id = r * C + (c % C);
    const fx = x - c, fy = y - r, pair = halves?.[id] === 1, L = pair ? W / 2 : W, right = pair && fx >= 0.5;
    const mx = fx * W - (right ? L : 0), foot = fy * H, head = H - foot, e = Math.min(mx, L - mx, foot, head);
    const k = cover(mx, J, L - J, w) * cover(foot, J, H - J, w), fine = grit(u * cells, v * cells);
    const g = 1 + ((B.speckle ? grain(0, u + hash(id, 5, seed), v + hash(id, 6, seed), o) : grain(id, 0.5 + (fx - 0.5) * along, fy, o)) - 1) * B.grain;
    const lip = 1 + B.lip * (1 - sm(J, J + reach, head)) - 1.2 * B.lip * (1 - sm(J, J + reach, foot));
    const mark = drift(hash(id, 3, seed) * 64 + fx * 1.8, hash(id, 4, seed) * 64 + fy * 0.8);
    const speck = B.speckle ? chip(u, v) * B.speckle : 0;
    mixIn(o, unit, (right ? r * C + ((c + 1) % C) : id) * 3, g * lip * (1 + mark * B.flash + fine * B.grit + speck), joint, 1 + fine * B.grit, k);
    o.nx *= k * B.grain; o.ny *= k * B.grain;
    o.h = B.depth * sm(J - B.bevel * 0.5, J + B.bevel, e);
    o.ao = B.ao + (1 - B.ao) * k; o.rough = 0.9 + (B.rough - 0.9) * k;
  };
}

const grey = (v: number) => [v, v, v];
const scaled = (c: number[], g: number) => c.map((v) => v * g);

function scatter(C: number, share: number, seed: number, pairs = 0, apart = 0.6, R = C * 3): Uint8Array {
  const out = new Uint8Array(C * R), band = R % 6 ? 8 : 6, want = Math.round(C * band * share);
  const idx = (c: number, r: number) => wrap(r, R) * C + wrap(c, C);
  const crowded = (i: number) => {
    const c = i % C, r = Math.floor(i / C);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (out[idx(c + dc, r + dr)] && (dr === 0 || hash(i, seed, 4) < apart)) return true;
    return false;
  };
  for (let b = 0; b < R; b += band) {
    const order = Array.from({ length: C * band }, (_, i) => b * C + i).sort((i, j) => hash(i, seed, 1) - hash(j, seed, 1));
    let got = 0;
    for (const i of order) {
      if (got >= want) break;
      if (crowded(i)) continue;
      out[i] = 1; got++;
      if (got < want && hash(i, seed, 2) < pairs) {
        const c = i % C, r = Math.floor(i / C), j = hash(i, seed, 3) < 0.6 ? idx(c + 1, r) : idx(c, r + 1);
        if (!out[j]) { out[j] = 1; got++; }
      }
    }
  }
  return out;
}


export const EVEN_COLS = 8;


export const DARK_COLS = 12;
export const DARK_LIGHT = 0.1, DARK_PURPLE = 0.14;

function darkColors() {
  const n = DARK_COLS * DARK_COLS * 3, rank = deal(n, DARK_COLS * 3, 411);
  return Array.from({ length: n }, (_, i) => {
    const q = rank[i], g = 0.9 + 0.2 * hash(i, 1, 412);
    if (q < DARK_LIGHT) return scaled([1.75, 1.7, 1.7], g);
    if (q < DARK_LIGHT + DARK_PURPLE) return scaled([1.3, 1.1, 1.32], g);
    return grey(g);
  });
}


export const CRISP_FLECK_COLS = 12, CRISP_FLECK_SHARE = 0.1;
export const crispFlecks = () => scatter(CRISP_FLECK_COLS, CRISP_FLECK_SHARE, 421, 0.12);

function crispFleckColors() {
  const dark = crispFlecks(), clay = [0x7a4a44, 0x82504a, 0x70463f, 0x86564e, 0x7c4e4a].map(light), burnt = [0x4a3a3a, 0x52403e].map(light);
  return Array.from(dark, (d, i) => {
    const list = d ? burnt : clay;
    return scaled(list[Math.floor(hash(i, 1, 422) * list.length)], 0.9 + 0.2 * hash(i, 2, 422));
  });
}


export const RUNS_COLS = 16, RUNS_CREAM = 0.4, RUNS_DARK = 0.03;
export type Run = 'salmon' | 'cream' | 'dark';

export function runs(): Run[] {
  const C = RUNS_COLS, R = C * 3, out: Run[] = new Array(C * R).fill('salmon');
  let s = 0;
  const rnd = () => hash(s++, 7, 431), idx = (c: number, r: number) => wrap(r, R) * C + wrap(c, C);
  const BAND = 4, want = Math.round(C * BAND * RUNS_CREAM);
  for (let b = 0; b < R; b += BAND) {
    let got = 0;
    for (let tries = 0; got < want && tries < 400; tries++) {
      const r = b + Math.floor(rnd() * BAND), c = Math.floor(rnd() * C), len = Math.min(want - got, 2 + Math.floor(rnd() * 4));
      if (len < 2) break;
      let clear = true, held = false;
      for (let i = -1; i <= len; i++) if (out[idx(c + i, r)] !== 'salmon') clear = false;
      if (!clear) continue;
      for (let i = 0; i < len; i++) if (out[idx(c + i, r - 1)] === 'cream' || out[idx(c + i, r + 1)] === 'cream') held = true;
      if (!held && tries < 60 && rnd() < 0.25) continue;
      for (let i = 0; i < len; i++) out[idx(c + i, r)] = 'cream';
      got += len;
    }
    const rest = Array.from({ length: C * BAND }, (_, i) => b * C + i).filter((i) => out[i] === 'salmon').sort((i, j) => hash(i, 8, 431) - hash(j, 8, 431));
    for (const i of rest.slice(0, Math.round(C * BAND * RUNS_DARK))) out[i] = 'dark';
  }
  return out;
}

function runColors() {
  const clays: Record<Run, number[][]> = {
    salmon: [0xc08a6c, 0xbc8668, 0xc48e70, 0xb8846a].map(light),
    cream: [0xdcc0a0, 0xd8bc9c, 0xe0c4a2].map(light),
    dark: [0xa07058, 0xa87860].map(light),
  };
  return runs().map((k, i) => scaled(clays[k][Math.floor(hash(i, 1, 432) * clays[k].length)], 0.94 + 0.12 * hash(i, 2, 432)));
}


export const BUFF_COLS = 12, BUFF_DARK = 0.05;

function buffColors() {
  const n = BUFF_COLS * BUFF_COLS * 3, rank = deal(n, BUFF_COLS * 3, 471), dark = scatter(BUFF_COLS, BUFF_DARK, 473);
  const deep = light(0xba9274), mid = light(0xc4a080), pale = light(0xceae8e);
  return Array.from(rank, (q, i) => {
    if (dark[i]) return scaled(deep, 0.86 + 0.06 * q);
    const [a, b, t] = q < 0.5 ? [deep, mid, q * 2] : [mid, pale, q * 2 - 1], warm = (hash(i, 1, 472) - 0.5) * 0.1;
    const c = a.map((v, k) => v + (b[k] - v) * t);
    return [c[0] * (1 + warm), c[1], c[2] * (1 - warm)];
  });
}


export const HEADER_COLS = 16, HEADER_ROWS = 20, HEADER_TILE = 1.6;
export const BLOCK_COLS = 4, BLOCK_TILE = BLOCK_COLS * 0.4064;


export const ACCENT_COLS = 12;
export const SPARSE_SHARE = 0.036, ACCENT_SHARE = 0.05, BROWN_DARK = 0.12;
export const sparseFlecks = () => scatter(ACCENT_COLS, SPARSE_SHARE, 501, 0, 1);
export const accents = () => scatter(ACCENT_COLS, ACCENT_SHARE, 511, 0, 1);

const blend = (n: number, clays: number[], seed: number, swing = 0.16) => {
  const l = clays.map(light);
  return Array.from({ length: n }, (_, i) => scaled(l[Math.floor(hash(i, 1, seed) * l.length)], 1 + (hash(i, 2, seed) - 0.5) * swing));
};
const ACCENT_UNITS = ACCENT_COLS * ACCENT_COLS * 3;

function sparseColors() {
  const dark = sparseFlecks(), field = blend(ACCENT_UNITS, [0x9a5a48, 0xa4624c, 0x8e5444, 0xaa6a52, 0x945c50, 0x9e6450], 502, 0.2), black = light(0x463c3a);
  return field.map((c, i) => (dark[i] ? black : c));
}
export const BROWN_COLS = 8, BROWN_ROWS = 32, BROWN_TILE = (BROWN_ROWS * LONG) / 3;
function brownColors() {
  const n = BROWN_COLS * BROWN_ROWS, dark = scatter(BROWN_COLS, BROWN_DARK, 521, 0.2, 0.6, BROWN_ROWS), field = blend(n, [0x6a5448, 0x72584c, 0x64544c, 0x7a6050, 0x6e584a], 522, 0.24), deep = blend(n, [0x4a403c, 0x524640], 523);
  return field.map((c, i) => (dark[i] ? deep[i] : c));
}

export const ASHLAR_COLS = 4, ASHLAR_TILE = 4.8;


type Bricks = 'even' | 'dark' | 'coat' | 'crisp_fleck' | 'runs' | 'buff' | 'headers' | 'ground_face' | 'sparse' | 'accents' | 'brown' | 'even_ashlar';
const tileOf = (B: Bond) => B.tile ?? B.cols * LONG;
const BONDS: Record<Bricks, Bond> = {
  even: {
    cols: EVEN_COLS, joint: 0.0045, depth: 0.004, bevel: 0.004, grain: 0.35, flash: 0.06, grit: 0.08, lip: 0.04, ao: 0.88, rough: 0.88,
    colors: () => Array.from(deal(EVEN_COLS * EVEN_COLS * 3, EVEN_COLS * 3, 401), (q) => grey(0.94 + 0.12 * q)), mortar: grey(1.02),
  },
  dark: {
    cols: DARK_COLS, joint: 0.0045, depth: 0.003, bevel: 0.003, grain: 0.25, flash: 0.08, grit: 0.08, lip: 0.05, ao: 0.95, rough: 0.8,
    colors: darkColors, mortar: [2.1, 2.1, 2.12],
  },
  coat: {
    cols: EVEN_COLS, joint: 0.004, depth: 0.0006, bevel: 0.008, grain: 0, flash: 0.02, grit: 0.03, lip: 0.025, ao: 0.92, rough: 0.9,
    colors: () => Array.from({ length: EVEN_COLS * EVEN_COLS * 3 }, (_, i) => grey(0.985 + 0.03 * hash(i, 1, 441))), mortar: grey(0.8),
  },
  crisp_fleck: {
    cols: CRISP_FLECK_COLS, joint: 0.0055, depth: 0.005, bevel: 0.003, grain: 0.7, flash: 0.2, grit: 0.1, lip: 0.08, ao: 0.9, rough: 0.82,
    colors: crispFleckColors, mortar: light(0xb4a49c), most: 2.3,
  },
  runs: {
    cols: RUNS_COLS, joint: 0.005, depth: 0.006, bevel: 0.004, grain: 0.6, flash: 0.12, grit: 0.1, lip: 0.08, ao: 0.8, rough: 0.84,
    colors: runColors, mortar: light(0xd0bca8),
  },
  buff: {
    cols: BUFF_COLS, joint: 0.0045, depth: 0.003, bevel: 0.004, grain: 0.4, flash: 0.1, grit: 0.08, lip: 0.05, ao: 0.85, rough: 0.84,
    colors: buffColors, mortar: light(0xae8a6c),
  },
  headers: {
    cols: HEADER_COLS, rows: HEADER_ROWS, tile: HEADER_TILE, joint: 0.0045, depth: 0.001, bevel: 0.004, grain: 0.3, flash: 0.08, grit: 0.08, lip: 0.05, ao: 0.95, rough: 0.85,
    colors: () => Array.from(deal(HEADER_COLS * HEADER_ROWS, HEADER_COLS * 2, 481), (q) => grey(0.85 + 0.3 * q)), mortar: grey(3.4), most: 2.4,
  },
  ground_face: {
    cols: BLOCK_COLS, rows: BLOCK_COLS * 2, tile: BLOCK_TILE, joint: 0.004, depth: 0.0012, bevel: 0.004, grain: 0.4, speckle: 0.3, flash: 0.06, grit: 0.14, lip: 0.04, ao: 0.9, rough: 0.7,
    colors: () => Array.from(deal(BLOCK_COLS * BLOCK_COLS * 2, 16, 491), (q) => grey(0.94 + 0.12 * q)), mortar: grey(1.5),
  },
  sparse: {
    cols: ACCENT_COLS, joint: 0.005, depth: 0.004, bevel: 0.003, grain: 0.6, flash: 0.16, grit: 0.1, lip: 0.06, ao: 0.9, rough: 0.82,
    colors: sparseColors, mortar: light(0xc8b4a8), most: 2.3,
  },
  accents: {
    cols: ACCENT_COLS, joint: 0.0035, depth: 0.003, bevel: 0.003, grain: 0.35, flash: 0.08, grit: 0.08, lip: 0.04, ao: 0.9, rough: 0.8,
    colors: () => blend(ACCENT_UNITS, [0xb06448, 0xb46a4c, 0xac6044, 0xb86e50], 512, 0.12), mortar: light(0xb48c78),
    halves: accents, dark: [0.2, 0.24, 0.28],
  },
  brown: {
    cols: BROWN_COLS, rows: BROWN_ROWS, tile: BROWN_TILE, joint: BROWN_TILE / 512 * 1.5, depth: 0.0006, bevel: 0.006, grain: 0.5, flash: 0.16, grit: 0.08, lip: 0.03, ao: 1, rough: 0.84,
    colors: brownColors, mortar: light(0xc0b4a8), most: 2.35,
  },
  even_ashlar: {
    cols: ASHLAR_COLS, rows: ASHLAR_COLS * 2, tile: ASHLAR_TILE, joint: 0.007, depth: 0.006, bevel: 0.008, grain: 0.3, speckle: 0.08, flash: 0.08, grit: 0.06, lip: 0.04, ao: 0.85, rough: 0.82,
    colors: () => Array.from(deal(ASHLAR_COLS * ASHLAR_COLS * 2, 16, 531), (q) => grey(0.93 + 0.14 * q)), mortar: grey(0.55),
  },
};


export const FLAG_TILE = 3.6;

export interface Flag { x: number; y: number; planes: number[][]; reach: number; tone: number[]; lift: number; lx: number; ly: number; turn: number; ox: number; oy: number }

const FLAG_TONES = [0xd8d2c8, 0xd0ccc6, 0xc6c4c0, 0xdcd0c0, 0xc0bdb8, 0xe0dcd4, 0xd4c8b8, 0xcccece].map(light);
const FLAG_MORTAR = light(0x8e847a);

type P = [number, number];
function cut(q: P[], nx: number, ny: number, d: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < q.length; i++) {
    const A = q[i], B = q[(i + 1) % q.length], a = nx * A[0] + ny * A[1] - d, b = nx * B[0] + ny * B[1] - d;
    if (a <= 0) out.push(A);
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) { const t = a / (a - b); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
  }
  return out;
}
const areaOf = (q: P[]) => Math.abs(q.reduce((a, [x, y], i) => { const [u, v] = q[(i + 1) % q.length]; return a + x * v - u * y; }, 0)) / 2;

function blunt(q: P[]) {
  let low = 1, rim = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length];
    const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1], l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    rim += Math.hypot(vx, vy);
    if (l > 1e-9) low = Math.min(low, -(ux * vx + uy * vy) / l);
  }
  return low + (40 * areaOf(q)) / (rim * rim);
}

export function flags(): Flag[] {
  const T = FLAG_TILE, N = 6, c = T / N;
  let s = 0;
  const rnd = () => hash(s++, 11, 451);
  const sites: P[] = Array.from({ length: N * N }, (_, i) => [((i % N) + 0.5 + (rnd() - 0.5) * 0.7) * c, (Math.floor(i / N) + 0.5 + (rnd() - 0.5) * 0.7) * c]);
  const pieces: P[][] = [];
  const split = (q: P[]) => {
    const a = areaOf(q);
    if (a < 0.1 + 0.12 * rnd()) { pieces.push(q); return; }
    let cx = 0, cy = 0;
    for (const [x, y] of q) { cx += x / q.length; cy += y / q.length; }
    let A: P[] = [], B: P[] = [], top = -Infinity;
    for (let k = 0; k < 7; k++) {
      const t = rnd() * Math.PI, nx = Math.cos(t), ny = Math.sin(t), d = nx * cx + ny * cy + (rnd() - 0.5) * 0.25 * Math.sqrt(a);
      const L = cut(q, nx, ny, d), R = cut(q, -nx, -ny, -d);
      if (L.length < 3 || R.length < 3) continue;
      const score = Math.min(blunt(L), blunt(R)) + 0.25 * Math.abs(ny) + 0.3 * rnd();
      if (score > top) { top = score; A = L; B = R; }
    }
    if (!A.length) { pieces.push(q); return; }
    split(A); split(B);
  };
  sites.forEach(([x, y], i) => {
    let q: P[] = [[x - T / 2, y - T / 2], [x + T / 2, y - T / 2], [x + T / 2, y + T / 2], [x - T / 2, y + T / 2]];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      if (!di && !dj) continue;
      const col = (i % N) + di, row = Math.floor(i / N) + dj, o = sites[wrap(row, N) * N + wrap(col, N)];
      const ox = o[0] + Math.floor(col / N) * T, oy = o[1] + Math.floor(row / N) * T, l = Math.hypot(ox - x, oy - y), nx = (ox - x) / l, ny = (oy - y) / l;
      q = cut(q, nx, ny, (nx * (x + ox) + ny * (y + oy)) / 2);
    }
    split(q);
  });
  return pieces.map((q) => {
    let x = 0, y = 0;
    for (const [a, b] of q) { x += a / q.length; y += b / q.length; }
    const planes: number[][] = [];
    let reach = 0;
    q.forEach(([ax, ay], k) => {
      const [bx, by] = q[(k + 1) % q.length], l = Math.hypot(bx - ax, by - ay);
      reach = Math.max(reach, Math.hypot(ax - x, ay - y));
      if (l < 1e-6) return;
      const nx = (by - ay) / l, ny = (ax - bx) / l;
      planes.push([nx, ny, nx * (ax - x) + ny * (ay - y)]);
    });
    return { x, y, planes, reach, tone: scaled(FLAG_TONES[Math.floor(rnd() * FLAG_TONES.length)], 0.97 + 0.06 * rnd()), lift: 0.012 + 0.008 * rnd(),
      lx: (rnd() - 0.5) * 0.03, ly: (rnd() - 0.5) * 0.03, turn: rnd() * Math.PI, ox: rnd() * 64, oy: rnd() * 64 };
  });
}

export function flagAt(stones: Flag[]) {
  const T = FLAG_TILE, G = 16, cell = T / G, cells: number[][] = Array.from({ length: G * G }, () => []);
  stones.forEach((f, i) => {
    const reach = f.reach;
    for (let y = Math.floor((f.y - reach) / cell); y <= Math.floor((f.y + reach) / cell); y++)
      for (let x = Math.floor((f.x - reach) / cell); x <= Math.floor((f.x + reach) / cell); x++) cells[wrap(y, G) * G + wrap(x, G)].push(i);
  });
  const hit = { id: 0, edge: 0, dx: 0, dy: 0 };
  const inside = (i: number, x: number, y: number) => {
    const f = stones[i];
    let dx = x - f.x, dy = y - f.y;
    dx -= T * Math.round(dx / T); dy -= T * Math.round(dy / T);
    let e = Infinity;
    for (let k = 0; k < f.planes.length; k++) {
      const p = f.planes[k], d = p[2] - p[0] * dx - p[1] * dy;
      if (d < 0) return false;
      if (d < e) e = d;
    }
    hit.id = i; hit.edge = e; hit.dx = dx; hit.dy = dy;
    return true;
  };
  return (x: number, y: number) => {
    if (inside(hit.id, x, y)) return hit;
    const list = cells[wrap(Math.floor(y / cell), G) * G + wrap(Math.floor(x / cell), G)];
    for (let k = 0; k < list.length; k++) if (inside(list[k], x, y)) return hit;
    hit.edge = 0;
    return hit;
  };
}

function flagstone(px: number, grain: Grain): Field {
  const T = FLAG_TILE, n = Math.round(T / px), stones = flags(), at = flagAt(stones), size = n * n;
  const H = new Float32Array(size), K = new Float32Array(size), F = new Float32Array(size), I = new Uint16Array(size);
  const chip = lattice(452), nick = lattice(453), cleft = lattice(454), fine = lattice(455), cloud = lattice(456);
  const w = Math.max(px, 0.002), cos = stones.map((f) => Math.cos(f.turn)), sin = stones.map((f) => Math.sin(f.turn));
  const area = new Array(stones.length).fill(0);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = (x + 0.5) / n, v = (y + 0.5) / n, h = at(u * T, v * T), f = stones[h.id];
    const bite = chip(u * 64, v * 64) * 0.016 + nick(u * 192, v * 192) * 0.01;
    const e = h.edge - 0.011 - bite, k = clamp(e / w + 0.5, 0, 1);
    const a = h.dx * cos[h.id] + h.dy * sin[h.id] + f.ox, b = h.dy * cos[h.id] - h.dx * sin[h.id] + f.oy;
    const c1 = cleft(a * 4, b * 7) + 0.45 * cleft(a * 9 + 7, b * 15), terrace = c1 * 4, step = Math.floor(terrace);
    const layers = (step + sm(0.2, 0.8, terrace - step)) / 4, flake = fine(a * 18, b * 30) + 0.6 * fine(a * 40 + 3, b * 60);
    const face = f.lift + f.lx * h.dx + f.ly * h.dy + layers * 0.028 + flake * 0.007;
    H[i] = Math.max(0, face) * sm(-0.004, 0.022, e);
    K[i] = k; I[i] = h.id; area[h.id] += k / size;
    F[i] = 1 + cloud(a * 4, b * 4) * 0.12 + flake * 0.12;
  }
  const { unit, joint } = tones(stones.map((f) => f.tone), area, FLAG_MORTAR);
  const steps = (m: number) => Math.max(1, Math.round(m / px)), d = steps(0.008), near = blur(H, n, steps(0.03));
  const get = (x: number, y: number) => H[wrap(y, n) * n + wrap(x, n)];
  const G = new Float32Array(size), A = new Float32Array(size), reach = [0.01, 0.02, 0.035].map(steps);
  let sum = 0, weight = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, h = H[i], up = (get(x, y + d) - get(x, y - d)) / (2 * d * px), side = (get(x + d, y) - get(x - d, y)) / (2 * d * px);
    let cast = 0;
    for (const r of reach) cast = Math.max(cast, (get(x, y + r) - h) / (r * px) - 0.3);
    const hollow = clamp((near[i] - h) / 0.006, -1, 1);
    G[i] = F[i] * (1 - 0.55 * clamp(up, -0.8, 0.8) + 0.2 * clamp(side, -0.8, 0.8)) * (1 - 0.25 * sm(0, 0.8, cast)) * (1 - 0.12 * hollow);
    sum += G[i] * K[i]; weight += K[i];
    A[i] = clamp(0.6 + 0.4 * K[i] - 0.15 * Math.max(0, hollow), 0.4, 1);
  }
  const mean = sum / weight;
  return (u, v, o) => {
    const i = Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n)), k = K[i], f = stones[I[i]];
    const g = 1 + (grain(0, u * 2 + f.ox, v * 2 + f.oy, o) - 1) * 0.4;
    mixIn(o, unit, I[i] * 3, (G[i] / mean) * g, joint, (0.75 + 0.25 * G[i]) * (1 + fine(u * 256, v * 256) * 0.2), k);
    o.nx *= 0.4 * k; o.ny *= 0.4 * k;
    o.h = H[i] * 1.3; o.ao = A[i]; o.rough = 0.92 - 0.06 * k;
  };
}


export const PRECAST_TILE = 2.4;

function precast(px: number, grain: Grain): Field {
  const tone = lattice(542), sand = lattice(543), chips = Math.min(Math.round(PRECAST_TILE / px), 600), turn = 2 * Math.PI;
  const cloud = (u: number, v: number) => (Math.sin(turn * (2 * u + v)) + Math.sin(turn * (u - 3 * v) + 1.3) + 0.6 * Math.sin(turn * (4 * u + 3 * v) + 2.1)) / 2.6;
  return (u, v, o) => {
    const g = 1 + (grain(0, u, v, o) - 1) * 0.15, speck = hash(Math.floor(u * chips), Math.floor(v * chips), 544) - 0.5;
    const l = g * (1 + cloud(u, v) * 0.04 + tone(u * 64, v * 64) * 0.04 + sand(u * 256, v * 256) * 0.06 + speck * 0.1);
    o.r = o.g = o.b = byte(l);
    o.nx *= 0.1; o.ny *= 0.1;
    o.h = 0; o.ao = 1; o.rough = 0.8 + speck * 0.06;
  };
}

export type Masonry = Bricks | 'flagstone' | 'precast';
export const MASONRY_TILE = { ...Object.fromEntries(Object.entries(BONDS).map(([k, B]) => [k, tileOf(B)])), flagstone: FLAG_TILE, precast: PRECAST_TILE } as Record<Masonry, number>;
export const isMasonry = (kind: string): kind is Masonry => Object.prototype.hasOwnProperty.call(MASONRY_TILE, kind);
export const masonryBricks = (kind: string) => isMasonry(kind) && kind !== 'flagstone' && kind !== 'precast' && kind !== 'ground_face' && kind !== 'even_ashlar';

export function masonryField(kind: Masonry, px: number, grain: Grain): Field {
  if (kind === 'precast') return precast(px, grain);
  return kind === 'flagstone' ? flagstone(px, grain) : bond(BONDS[kind], px, grain, 460 + Object.keys(BONDS).indexOf(kind) * 2);
}
