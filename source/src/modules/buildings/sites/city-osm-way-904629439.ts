import { SURF, at, edgeAB, shade, type Edge, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const THATCH: Surf = { s: SURF.shingle, c: 0x8c604c };
const UNDER: Surf = { s: SURF.plain, c: 0x6a4838 };
const TRIM: Surf = { s: SURF.plain, c: 0x5a3a28 };
const WALL: Surf = { s: SURF.stucco, c: 0xddd6b4 };
const OUT = 0.95, PITCH = 2.9 / 5.6;

const SOUTH = edgeAB([1117.2, -272.4], [1128.4, -272.4]), EAST = edgeAB([1128.4, -272.4], [1128.4, -284.4]);
const NORTH = edgeAB([1128.4, -284.4], [1117.2, -284.4]), WEST = edgeAB([1117.2, -284.4], [1117.2, -272.4]);

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

function sheet(k: MassSite, g: P3[][], face: P3, tone: (j: number) => number = () => 1) {
  const { m } = k, R = g.length, C = g[0].length, col = m.col, v0 = m.nv, h = (C - 1) >> 1;
  const n0 = cross(sub(g[0][h + 1], g[0][h]), sub(g[1][h], g[0][h])), flip = n0[0] * face[0] + n0[1] * face[1] + n0[2] * face[2] < 0;
  const us = [0];
  for (let i = 1; i < C; i++) us.push(us[i - 1] + dist(g[0][i], g[0][i - 1]));
  const vs = new Array<number>(C).fill(0);
  for (let j = 0; j < R; j++) {
    m.col = shade(col, tone(j));
    for (let i = 0; i < C; i++) {
      if (j) vs[i] += dist(g[j][i], g[j - 1][i]);
      const du = sub(g[j][Math.min(C - 1, i + 1)], g[j][Math.max(0, i - 1)]), dv = sub(g[Math.min(R - 1, j + 1)][i], g[Math.max(0, j - 1)][i]);
      const n = flip ? cross(dv, du) : cross(du, dv), l = Math.hypot(...n) || 1, p = g[j][i];
      m.v(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, us[i], -vs[i]);
    }
  }
  m.col = col;
  for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) {
    const q = v0 + j * C + i;
    if (flip) m.q(q, q + C, q + C + 1, q + 1); else m.q(q, q + 1, q + C + 1, q + C);
  }
}

type Lift = [number, number, number];
interface Station { x: number; z: number; nx: number; nz: number; ix: number; iz: number; up: number; reach: number; fade: number }

const liftAt = (lifts: Lift[], s: number) => lifts.reduce((v, [c, w, up]) => {
  const t = Math.min(1, Math.max(0, (Math.abs(s - c) - w * 0.12) / (w * 0.45 + 0.8)));
  return Math.max(v, up * (0.5 + 0.5 * Math.cos(Math.PI * t)));
}, 0);

const DEEP = 3.0;
function run(out: Station[], e: Edge, s1: number, step: number, lifts: Lift[]) {
  const n = Math.max(1, Math.ceil(s1 / step));
  for (let i = out.length ? 1 : 0; i <= n; i++) {
    const s = (s1 * i) / n, [x, , z] = at(e, s, 0, 0);
    const reach = Math.min(DEEP, Math.max(0.05, Math.min(s, e.len - s) - 0.1));
    const fade = Math.min(e === NORTH ? ease(s / 2) : 1, s1 < e.len ? ease((s1 - s) / 1.2) : 1);
    out.push({ x, z, nx: e.nx, nz: e.nz, ix: e.nx, iz: e.nz, up: liftAt(lifts, s) * fade, reach, fade });
  }
}
function turn(out: Station[], a: Edge, b: Edge, n: number) {
  const ix = a.nx + b.nx, iz = a.nz + b.nz;
  Object.assign(out[out.length - 1], { ix, iz, reach: DEEP });
  for (let i = 1; i < n; i++) {
    const t = (i / n) * Math.PI * 0.5, c = Math.cos(t), s = Math.sin(t);
    out.push({ x: a.b[0], z: a.b[1], nx: a.nx * c + b.nx * s, nz: a.nz * c + b.nz * s, ix, iz, up: 0, reach: DEEP, fade: 1 });
  }
  out.push({ x: a.b[0], z: a.b[1], nx: b.nx, nz: b.nz, ix, iz, up: 0, reach: DEEP, fade: 1 });
}

function eave(k: MassSite, path: Station[]) {
  const top = k.mass.y1, low = top - 0.5, T = 0.32;
  const roof = (o: number) => top - o * PITCH;
  const prof: [number, number, number][] = k.lod
    ? [[-DEEP, roof(-DEEP) - 0.04, 0], [-0.6, roof(-0.6) + 0.14, 0.8], [OUT, low + T, 1], [OUT, low, 1]]
    : [[-DEEP, roof(-DEEP) - 0.04, 0], [-2.0, roof(-2.0) + 0.06, 0.45], [-0.9, roof(-0.9) + 0.12, 0.85], [0.1, Math.max(roof(0.1) + 0.1, low + T + 0.3), 1],
      [OUT - 0.3, low + T + 0.1, 1], [OUT - 0.06, low + T - 0.02, 1], [OUT + 0.03, low + T * 0.55, 1], [OUT - 0.03, low + 0.06, 1], [OUT - 0.16, low, 1]];
  const P = (q: Station, o: number, y: number): P3 => (o < 0 ? [q.x + q.ix * o, y, q.z + q.iz * o] : [q.x + q.nx * o, y, q.z + q.nz * o]);
  const grid = prof.map(([o, y, f]) => path.map((q) => {
    if (o >= 0) return P(q, o, y + q.up * f);
    const d = (o / DEEP) * q.reach, over = y - roof(o);
    return P(q, d, roof(d) - 0.04 + (over + 0.04 + q.up * f) * q.fade);
  }));
  k.m.paint(THATCH);
  sheet(k, grid, [0, 1, 0], (j) => (j >= prof.length - 2 ? 0.92 : 1));
  if (k.lod) return;
  const lip = grid[grid.length - 1];
  k.m.paint(UNDER);
  sheet(k, [lip, path.map((q) => P(q, 0, low + q.up + 0.08))], [0, -1, 0]);
  for (const [i, j] of [[0, 1], [path.length - 1, path.length - 2]]) {
    const q = path[i], d = sub(lip[i], lip[j]), foot = P(q, 0, low + q.up + 0.08);
    k.m.paint(UNDER);
    for (let r = 0; r < grid.length - 1; r++) k.m.faceTo([foot, grid[r][i], grid[r + 1][i]], d[0], 0, d[2]);
  }
}

function roofEdge(k: MassSite) {
  const top = k.mass.y1;
  const lifts = (e: Edge): Lift[] => {
    const w = k.detail.walls.find((q) => q.e.nx * e.nx + q.e.nz * e.nz > 0.9 && Math.hypot(q.e.a[0] - e.a[0], q.e.a[1] - e.a[1]) < 0.3);
    if (!w) return [];
    return D.windows(k, w).filter((o) => o.y1 > top - 1).map((o): Lift => [o.s, o.width, Math.min(0.95, Math.max(0.55, o.y1 + 0.3 - (top - 0.42)))]);
  };
  const fine = k.lod ? 1.4 : 0.5, coarse = k.lod ? 20 : 4, arc = k.lod ? 1 : 3;
  const S = lifts(SOUTH), E = lifts(EAST), path: Station[] = [];
  run(path, NORTH, NORTH.len, k.lod ? 20 : 2.8, []);
  turn(path, NORTH, WEST, arc);
  run(path, WEST, WEST.len, coarse, []);
  turn(path, WEST, SOUTH, arc);
  run(path, SOUTH, SOUTH.len, fine, S);
  turn(path, SOUTH, EAST, arc);
  run(path, EAST, 6.3, fine, E);
  eave(k, path);
  if (k.lod) return;
  k.m.paint(WALL);
  for (const [e, L] of [[SOUTH, S], [EAST, E]] as [Edge, Lift[]][]) for (let s = 0; s < (e === EAST ? 6.3 : e.len); s += 0.25) {
    const a = top - 0.4 + liftAt(L, s), b = top - 0.4 + liftAt(L, s + 0.25), foot = top - 0.11;
    if (a > foot || b > foot) k.m.faceTo([at(e, s, foot, 0.2), at(e, s + 0.25, foot, 0.2), at(e, s + 0.25, Math.max(b, foot) + 0.1, 0.2), at(e, s, Math.max(a, foot) + 0.1, 0.2)], e.nx, 0, e.nz);
  }
}

function openEaves(model: Model) {
  const i = model.masses.findIndex((q) => q.part === 0), d = model.detail?.[i];
  if (!d) return;
  const top = model.masses[i].y1;
  for (const w of d.walls) {
    if (!w.fit || (w.e.nz < 0.9 && w.e.nx < 0.9)) continue;
    for (const p of w.fit.panels) if (p.win?.mode && p.y1 > top - 0.5) w.fit.crossings.push([p.s0 - 0.6, p.s1 + 0.6]);
  }
}

function walk(k: MassSite, e: Edge, s: number, o0: number, o1: number, w = 1.3) {
  if (k.col || k.lod === 2 || o1 - o0 < 0.5) return;
  const n = k.lod ? 1 : Math.ceil((o1 - o0) / 2);
  const q = (i: number, d: number): P3 => { const p = at(e, s + d, 0, o0 + ((o1 - o0) * i) / n); p[1] = k.groundY(p[0], p[2]) + 0.07; return p; };
  k.m.paint({ s: SURF.concrete, c: 0xa8a59e });
  for (let i = 0; i < n; i++) k.m.faceTo([q(i, -w / 2), q(i, w / 2), q(i + 1, w / 2), q(i + 1, -w / 2)], 0, 1, 0);
}

function hood(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const st = D.stoop(k, d, { width: 2.6, landing: 1.0, rails: 'none', replaceRails: true, color: 0x6e6258 });
  walk(k, d.wall.e, d.s, (st ? st.end : 1) - 0.1, 5.8);
  if (k.col) return;
  const e = d.wall.e, y = d.ground + d.rise + d.h + 0.2, half = 2.6, dep = 1.9, T = 0.24, crown = y + 1.0;
  const Q = (s: number, v: number, o: number): P3 => at(e, d.s + s, v, o);
  const nF = k.lod ? 4 : 14, nS = k.lod ? 1 : 4;
  const lip: [number, number, number][] = [];
  const wave = (s: number) => y + 0.1 + 0.36 * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, Math.abs(s) / 2.1)));
  for (let i = 0; i < nS; i++) lip.push([-half, dep * (i / nS), wave(-half)]);
  for (let i = 0; i <= nF; i++) { const s = -half + (2 * half * i) / nF; lip.push([s, dep, wave(s)]); }
  for (let i = nS - 1; i >= 0; i--) lip.push([half, dep * (i / nS), wave(half)]);
  const row = (f: number, dy: number, inset = 0) => lip.map(([s, o, h]): P3 => {
    const rs = Math.max(-half + 1.5, Math.min(half - 1.5, s * 0.6)), rh = crown + 0.15 * (1 - ease(Math.abs(s) / 2.2));
    return Q((s + (rs - s) * f) * (1 - inset / half), h + (rh - h) * f + Math.sin(f * Math.PI) * 0.12 + dy, o * (1 - f) * (1 - inset / dep));
  });
  const grid = k.lod ? [row(0, 0), row(0, T), row(1, 0)] : [row(0, 0, 0.1), row(0, 0.07), row(0, T - 0.05), row(0.12, T * 0.95), row(0.4, T * 0.6), row(0.7, T * 0.3), row(1, 0)];
  k.m.paint(THATCH);
  sheet(k, grid, [e.nx, 0.5, e.nz], (j) => (j === 0 ? 0.92 : 1));
  if (k.lod === 2) return;
  const front = lip.slice(nS, nS + nF + 1);
  k.m.paint(UNDER);
  sheet(k, [grid[0].slice(nS, nS + nF + 1), front.map(([s, , h]) => Q(s, h + 0.04, 0))], [0, -1, 0]);
  for (const [i, g] of [[nS, 1], [nS + nF, -1]]) {
    const [s, , h] = lip[i], [ws] = lip[g > 0 ? 0 : lip.length - 1];
    k.m.faceTo([grid[0][i], Q(s, h + 0.04, 0), Q(ws, h, 0)], 0, -1, 0);
  }
  for (const g of [-1, 1]) {
    const q = g * 2.25, h = wave(q);
    k.m.paint(TRIM).beam(Q(q, h - 1.35, 0.05), Q(q, h + 0.02, dep - 0.45), 0.18);
    if (k.lod) continue;
    k.m.beam(Q(q, h - 1.5, 0.09), Q(q, h + 0.1, 0.09), 0.2);
    k.m.beam(Q(q, h - 0.02, 0.05), Q(q, h - 0.06, dep - 0.3), 0.18);
    k.m.beam(Q(q, h - 0.75, 0.7), Q(q, h, 0.7), 0.12);
  }
}

function spout(k: MassSite) {
  const b = k.model.base, e = SOUTH, top = k.mass.y1, Q = (s: number, y: number, o = 0.1): P3 => at(e, s, y, o);
  const pts = [Q(5.9, top - 0.2, 0.7), Q(5.9, top - 0.5), Q(5.9, b + 4.7), Q(6.6, b + 4.3), Q(6.6, b + 0.2)];
  k.m.paint(TRIM);
  for (let i = 1; i < pts.length; i++) k.m.beam(pts[i - 1], pts[i], 0.09);
}

function build(k: MassSite) {
  const main = k.mass.part === 0;
  if (main) hood(k);
  if (k.col || k.lod === 2) return;
  if (main) { roofEdge(k); if (!k.lod) spout(k); }
  const seen = D.outerWalls(k).filter((w) => w.e.nz > 0.9 || w.e.nx > 0.9);
  const wins = D.windows(k, seen), high = (o: { y1: number }) => main && o.y1 > k.mass.y1 - 0.5;
  D.surround(k, wins.filter((o) => !high(o)), { head: 'cap', casing: 0.12, sill: 'wood', color: TRIM });
  D.surround(k, wins.filter(high), { head: false, casing: 0.12, sill: 'wood', color: TRIM });
}

export default {
  id: 'osm:way/904629439',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true, drop: ['brackets'] }); openEaves(model); },
  draw: build,
  collide: build,
} satisfies Site;
