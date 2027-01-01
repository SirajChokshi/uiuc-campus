export type Lamp = 'window' | 'night' | 'always' | null;

export function litKind(name: string, auto = false): Lamp {
  const n = name.toLowerCase();
  if (n.startsWith('emissive_always')) return 'always';
  if (/^(emissive_)?window/.test(n)) return 'window';
  if (n.startsWith('emissive_')) return 'night';
  return auto && /glass|glazing|glazed|pane/.test(n) && !/door|rail|canopy|skylight|clear/.test(n) ? 'window' : null;
}

export function litShare(kind = '') {
  if (/dorm|residen|apartment|fraternity|sorority|house|hotel|housing/.test(kind)) return 0.5;
  if (/library|dining|union|hospital|medical/.test(kind)) return 0.5;
  if (/stadium|arena|parking|garage|storage|warehouse|utility|industr/.test(kind)) return 0.15;
  if (/retail|commercial|restaurant|shop|office/.test(kind)) return 0.3;
  if (/academic|lab|school|universit|college/.test(kind)) return 0.35;
  return 0.25;
}

export function occupancy(hour: number) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 12 || h < 0.5) return 1;
  if (h < 2.5) return 1 - ((h - 0.5) / 2) * 0.55;
  return h < 8 ? 0.45 : 1;
}

export function hash(a: number, b: number, c: number, seed = 0) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
export const seedOf = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

type Box = number[];
interface Piece { box: Box; tx: number; tz: number; area: number;   up: Piece | null;   all: Box; rank: number }

const GAP = 0.3;

const width = (b: Box) => Math.hypot(b[3] - b[0], b[5] - b[2]), mid = (b: Box, k: number) => (b[k] + b[k + 3]) / 2;
const apart = (a: Box, b: Box, k: number) => Math.max(0, a[k] - b[k + 3], b[k] - a[k + 3]);
const top = (p: Piece): Piece => { while (p.up) { if (p.up.up) p.up = p.up.up; p = p.up; } return p; };

 
export function paneData(pos: ArrayLike<number>, idx: ArrayLike<number>, cell: [number, number], seed: number, across = false) {
  const n = pos.length / 3, up = new Int32Array(n), seen = new Map<string, number>();
  const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) up[b] = a; };
  for (let i = 0; i < n; i++) {
    up[i] = i;
    const k = `${Math.round(pos[i * 3] * 50)},${Math.round(pos[i * 3 + 1] * 50)},${Math.round(pos[i * 3 + 2] * 50)}`, o = seen.get(k);
    if (o === undefined) seen.set(k, i); else up[i] = o;
  }
  for (let i = 0; i + 2 < idx.length; i += 3) { join(idx[i], idx[i + 1]); join(idx[i], idx[i + 2]); }
  const found = new Map<number, Piece>(), of: Piece[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const r = find(i); let p = found.get(r);
    if (!p) { const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; found.set(r, (p = { box, tx: 1, tz: 0, area: 0, up: null, all: box, rank: 0 })); }
    of[i] = p;
    for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < p.box[k]) p.box[k] = v; if (v > p.box[k + 3]) p.box[k + 3] = v; }
  }
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, p = of[idx[i]];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let tx = -(ux * vy - uy * vx), tz = uy * vz - uz * vy;
    const l = Math.hypot(tx, tz);
    if (l <= p.area) continue;
    tx /= l; tz /= l;
    if (tx < -1e-3 || (Math.abs(tx) <= 1e-3 && tz < 0)) { tx = -tx; tz = -tz; }
    p.area = l; p.tx = tx; p.tz = tz;
  }

  const [cw, ch] = cell;
  const maxW = cw * 1.2, maxH = ch * 1.2;
  let strips = false;
  const pieces: Piece[] = [];
  for (const p of found.values()) {
    if (width(p.box) > cw * 2.2 || p.box[4] - p.box[1] > ch * 2.2) { strips = true; p.rank = -1; } else pieces.push(p);
  }
  pieces.sort((p, q) => p.box[1] - q.box[1] || p.box[0] - q.box[0] || p.box[2] - q.box[2]);
  const grid = new Map<string, Piece[]>(), S = 6;
  for (const p of pieces) {
    const x0 = Math.floor((p.box[0] - GAP) / S), x1 = Math.floor((p.box[3] + GAP) / S), z0 = Math.floor((p.box[2] - GAP) / S), z1 = Math.floor((p.box[5] + GAP) / S), met = new Set<Piece>();
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const k = `${x},${z}`; let l = grid.get(k);
      if (!l) grid.set(k, (l = []));
      for (const q of l) met.add(q);
      l.push(p);
    }
    for (const q of met) {
      if (apart(p.box, q.box, 1) > GAP || Math.hypot(apart(p.box, q.box, 0), apart(p.box, q.box, 2)) > GAP || p.tx * q.tx + p.tz * q.tz < 0.9) continue;
      if (Math.abs((mid(p.box, 2) - mid(q.box, 2)) * p.tx - (mid(p.box, 0) - mid(q.box, 0)) * p.tz) > 0.6) continue;
      const A = top(q), B = top(p);
      if (A === B) continue;
      const u = A.all.map((v, k) => (k < 3 ? Math.min(v, B.all[k]) : Math.max(v, B.all[k])));
      if (width(u) > maxW || u[4] - u[1] > maxH) continue;
      B.up = A; A.all = u;
    }
  }
  for (const p of pieces) {
    const g = top(p);
    if (g === p) g.rank = hash(Math.round((mid(g.all, 0) + mid(g.all, 2)) / 1.5), Math.round(mid(g.all, 1) / 2), Math.round((mid(g.all, 0) - mid(g.all, 2)) / 3), seed);
  }

  const flat = new Set<Piece>();
  if (across && strips) {
    const span = new Map<Piece, [number, number]>();
    for (let i = 0; i < n; i++) {
      const p = of[i];
      if (p.rank >= 0) continue;
      const d = pos[i * 3 + 2] * p.tx - pos[i * 3] * p.tz, s = span.get(p);
      if (s) { s[0] = Math.min(s[0], d); s[1] = Math.max(s[1], d); } else span.set(p, [d, d]);
    }
    for (const [p, [a, b]] of span) if (b - a > cw && p.box[4] - p.box[1] < (b - a) * 0.5) flat.add(p);
  }

  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = of[i], g = top(p), y = pos[i * 3 + 1], h = g.all[4] - g.all[1];
    out[i * 4] = (pos[i * 3] * p.tx + pos[i * 3 + 2] * p.tz) / cw; out[i * 4 + 1] = y / ch;
    if (flat.has(p)) out[i * 4 + 1] = (pos[i * 3 + 2] * p.tx - pos[i * 3] * p.tz) / ch;
    out[i * 4 + 2] = g.rank; out[i * 4 + 3] = p.rank < 0 ? 0 : h > 1e-3 ? (y - g.all[1]) / h : 0.5;
    if (across && p.rank >= 0) {
      const B = g.all, a = B[0] * g.tx + B[2] * g.tz, b = B[3] * g.tx + B[5] * g.tz, c = B[0] * g.tx + B[5] * g.tz, d = B[3] * g.tx + B[2] * g.tz;
      const lo = Math.min(a, b, c, d), w = Math.max(a, b, c, d) - lo;
      out[i * 4] = w > 1e-3 ? (pos[i * 3] * g.tx + pos[i * 3 + 2] * g.tz - lo) / w : 0.5;
    }
  }
  return { data: out, strips };
}

export const HELD = -2;

export function holdLit(pos: ArrayLike<number>, data: Float32Array, boxes: number[][], share: number) {
  let strips = false;
  for (let i = 0; i * 3 < pos.length; i++) {
    if (!boxes.some((b) => [0, 1, 2].every((k) => pos[i * 3 + k] >= b[k] && pos[i * 3 + k] <= b[k + 3]))) continue;
    const r = data[i * 4 + 2];
    if (r < 0) { data[i * 4 + 2] = HELD; strips = true; } else data[i * 4 + 2] = r * share * 0.44;
  }
  return strips;
}

export function shareRanks(parts: { pos: ArrayLike<number>; idx: ArrayLike<number>; data: Float32Array }[], cell: [number, number], seed: number) {
  const pos: number[] = [], idx: number[] = [];
  for (const p of parts) { const b = pos.length / 3; for (let i = 0; i < p.pos.length; i++) pos.push(p.pos[i]); for (let i = 0; i < p.idx.length; i++) idx.push(b + p.idx[i]); }
  const all = paneData(pos, idx, cell, seed).data;
  let o = 0;
  for (const { data } of parts) for (let i = 0; i < data.length; i += 4, o += 4) if (data[i + 2] >= 0 && all[o + 2] >= 0) { data[i + 2] = all[o + 2]; data[i + 3] = all[o + 3]; }
}
