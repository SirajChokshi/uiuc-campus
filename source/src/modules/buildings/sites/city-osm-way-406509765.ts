import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Surf, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

type Q = [number, number];
const fr = (x: number, z: number, nx: number, nz: number): Edge => edgeAB([x, z], [x + nz, z - nx]);
const flat = (k: MassSite, e: Edge, p: Q[], o: number) => k.m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const rect = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const slab = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number) => {
  if (k.lod === 2 && !k.col) rect(k, e, a, b, y0, y1, o1); else k.m.ebox(e, a, b, y0, y1, o0, o1, k.lod ? 1 : 0);
};
const seg = (k: MassSite) => (k.lod === 0 ? 12 : k.lod === 1 ? 6 : 4);
const arcP = (c: number, y: number, rx: number, ry: number, n: number): Q[] => Array.from({ length: n + 1 }, (_, i) => [c + rx * Math.cos((i / n) * Math.PI), y + ry * Math.sin((i / n) * Math.PI)]);
function vault(k: MassSite, e: Edge, c: number, y: number, rx: number, ry: number, t: number, o0: number, o1: number, shell: Surf, rim: Surf) {
  const n = seg(k), A = arcP(c, y, rx, ry, n), B = arcP(c, y, rx - t, ry - t, n), m = k.m;
  const P = (q: Q, o: number): P3 => at(e, q[0], q[1], o);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI, u = Math.cos(a), v = Math.sin(a);
    m.paint(shell).faceTo([P(A[i], o0), P(A[i + 1], o0), P(A[i + 1], o1), P(A[i], o1)], e.tx * u, v, e.tz * u);
    m.paint(rim).faceTo([P(A[i], o1), P(A[i + 1], o1), P(B[i + 1], o1), P(B[i], o1)], e.nx, 0, e.nz);
    if (k.lod < 2) m.faceTo([P(B[i], o0), P(B[i + 1], o0), P(B[i + 1], o1), P(B[i], o1)], -e.tx * u, -v, -e.tz * u);
  }
}
function stairs(k: MassSite, e: Edge, a: number, b: number, top: number, g: number, o: number, tread = 0.3) {
  const n = Math.max(1, Math.round((top - g) / 0.17));
  for (let i = 1; i < n; i++) k.m.ebox(e, a, b, g - 0.5, top - ((top - g) * i) / n, o + (i - 1) * tread, o + i * tread, 1);
}
const solid = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, open = 1) => {
  const p = at(e, (a + b) / 2, y0, (o0 + o1) / 2);
  k.m.box(p[0], y0, p[2], b - a, y1 - y0, o1 - o0, e.tx, e.tz, open);
};
function lights(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame: Surf, cuts: number[], rows: number) {
  k.pane(e, a, b, y0, y1, o, { ...k.detail.style.win, frame: frame.c, room: 1 }, 1, frame);
  if (k.lod === 2) return;
  k.m.paint(frame);
  for (const c of cuts) { const s = a + (b - a) * c; rect(k, e, s - 0.05, s + 0.05, y0, y1, o + 0.02); }
  if (k.lod === 0) for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; rect(k, e, a, b, y - 0.02, y + 0.02, o + 0.015); }
}
function bar(k: MassSite, e: Edge, p: Q, q: Q, t: number, o: number) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = (-(q[1] - p[1]) / l) * t / 2, v = ((q[0] - p[0]) / l) * t / 2;
  flat(k, e, [[p[0] - u, p[1] - v], [q[0] - u, q[1] - v], [q[0] + u, q[1] + v], [p[0] + u, p[1] + v]], o);
}
function pave(k: MassSite, x0: number, z0: number, x1: number, z1: number, surf: Surf, lift = 0.1) {
  if (k.col || k.lod === 2) return;
  const step = k.lod ? 4 : 1.5, nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
  const P = (i: number, j: number, d = lift): P3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x, k.groundY(x, z) + d, z]; };
  const side = (i: number, j: number, a: number, b: number, dx: number, dz: number) => k.m.faceTo([P(i, j, -0.4), P(a, b, -0.4), P(a, b), P(i, j)], dx, 0, dz);
  k.m.paint(surf);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
    if (!k.lod) { side(i, 0, i + 1, 0, 0, -1); side(i, nz, i + 1, nz, 0, 1); }
  }
  if (!k.lod) for (let j = 0; j < nz; j++) { side(0, j, 0, j + 1, -1, 0); side(nx, j, nx, j + 1, 1, 0); }
}

const RED = { s: SURF.plain, c: 0x94402f };
const STONE = { s: SURF.dressed, c: 0xcfc6b2 };
const PAVE = { s: SURF.concrete, c: 0xa8a296 };
const IRON = { s: SURF.metal, c: 0x2a2a2c };
const POT = { s: SURF.terracotta, c: 0xa89a84 };
const WF = fr(705.4, 540, -1, 0);
const WB = fr(704.7, 540, -1, 0);
const NF = fr(740, 541.8, 0, -1);
const SF = fr(700, 559.6, 0, 1);
const WD = fr(710, 540, -1, 0);

function arch(k: MassSite, e: Edge, c: number, hw: number, top: number, dep: number, wall: Surf) {
  const m = k.m, n = k.lod === 0 ? 8 : k.lod === 1 ? 4 : 2, ys = top - hw, A = arcP(c, ys, hw, hw, n);
  m.paint(wall);
  for (let i = 0; i < n; i++) {
    const p = A[i], q = A[i + 1];
    flat(k, e, [p, q, [q[0], top + 0.02], [p[0], top + 0.02]], 0.02);
    if (!k.lod) m.faceTo([at(e, p[0], p[1], 0.02), at(e, q[0], q[1], 0.02), at(e, q[0], q[1], -dep), at(e, p[0], p[1], -dep)], 0, -1, 0);
  }
  if (!k.lod) { m.paint(STONE); flat(k, e, [[c - 0.1, top - 0.1], [c + 0.1, top - 0.1], [c + 0.15, top + 0.25], [c - 0.15, top + 0.25]], 0.06); }
}

const glaze = (k: MassSite, e: Edge, c: number, hw: number, y0: number, y1: number, n: number, o: number) =>
  lights(k, e, c - hw, c + hw, y0, y1, o, RED, Array.from({ length: n - 1 }, (_, i) => (i + 1) / n), 4);

const TIMBER: Record<number, number[]> = {"24": [4, 1.0, 1.6, 2, 1], "25": [4, 1.0, 1.6, 2, 1], "27": [1, 1.9, 1.9, 3, 0], "30": [1, 1.1, 1.6, 2, 0], "31": [2, 1.0, 1.6, 1, 0], "32": [3, 1.1, 1.5, 2, 0], "42": [1, 0.8, 1.0, 2, 0], "43": [1, 0.7, 1.5, 1, 0]};
function timbers(k: MassSite) {
  const m = k.m, t = 0.2;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    const T = TIMBER[p.index];
    if (!T || p.s1 - p.s0 < 0.8) continue;
    const [bays, ww, wh, n, sparse] = T, e = w.e, o = p.depth + 0.03, step = (p.s1 - p.s0) / bays, hw = ww / 2;
    const y0 = (p.y0 + p.y1 - wh) / 2, y1 = y0 + wh;
    for (let i = 0; i < bays; i++) glaze(k, e, p.s0 + (i + 0.5) * step, hw, y0, y1, n, o);
    if (k.lod === 2) continue;
    m.paint(RED);
    const f = o + 0.03;
    const post = (u: number, a: number, b: number, q = 0.14) => rect(k, e, u - q / 2, u + q / 2, a, b, f);
    const beam = (a: number, b: number, y: number, h: number) => { if (k.lod) rect(k, e, a, b, y, y + h, f + 0.01); else m.relief(e, a, b, y, y + h, f + 0.04, true); };
    beam(p.s0, p.s1, p.y0, 0.24); beam(p.s0, p.s1, p.y1 - 0.2, 0.2);
    post(p.s0 + t / 2, p.y0, p.y1, t); post(p.s1 - t / 2, p.y0, p.y1, t);
    if (!sparse) for (let i = 1; i < bays; i++) post(p.s0 + i * step, p.y0, p.y1, t);
    for (let i = 0; i < bays; i++) {
      const c = p.s0 + (i + 0.5) * step, gap = step / 2 - hw;
      post(c - hw - 0.07, p.y0, p.y1); post(c + hw + 0.07, p.y0, p.y1);
      rect(k, e, c - hw, c + hw, y1, y1 + 0.14, f); rect(k, e, c - hw, c + hw, y0 - 0.14, y0, f);
      if (sparse) continue;
      const side = Math.floor(gap / 0.55);
      for (let j = 1; j <= side; j++) for (const s of [-1, 1]) post(c + s * (hw + (gap * j) / (side + 1)), p.y0, p.y1);
      if (!k.lod) for (let j = 1; j < n; j++) { const u = c - hw + (ww * j) / n; post(u, p.y0, y0, 0.12); post(u, y1, p.y1, 0.12); }
    }
  }
}

const GROUND: Record<number, number[]> = {"0": [1, 0.8, 1.7, 2, 0.3], "1": [1, 1.1, 1.7, 2, 0.3], "4": [1, 1.1, 1.6, 2, 0.3], "7": [1, 1.1, 1.6, 2, 0.3], "10": [1, 1.1, 1.6, 2, 0.3], "13": [1, 0.8, 1.7, 2, 0.3], "14": [1, 0.8, 1.7, 2, 0.3], "15": [1, 1.6, 1.7, 2, 0.3], "16": [5, 1.3, 1.7, 2, 0.3]};
const SASH = { s: SURF.plain, c: 0x6a3a32 };
function groundWins(k: MassSite) {
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    const T = GROUND[p.index];
    if (!T) continue;
    if (k.lod === 2 && p.depth < 0) continue;
    const [bays, ww, wh, n, lift] = T, step = (p.s1 - p.s0) / bays, y0 = p.y0 + lift, o = p.depth + 0.06;
    for (let i = 0; i < bays; i++) {
      const c = p.s0 + (i + 0.5) * step;
      lights(k, w.e, c - ww / 2, c + ww / 2, y0, y0 + wh, o, SASH, Array.from({ length: n - 1 }, (_, j) => (j + 1) / n), 4);
      if (!k.lod) { k.m.paint(STONE); slab(k, w.e, c - ww / 2 - 0.08, c + ww / 2 + 0.08, y0 - 0.1, y0, p.depth, o + 0.06); }
    }
  }
}

function band(k: MassSite, e: Edge, a: number, b: number, y: number, h = 0.45) {
  k.m.paint(RED); slab(k, e, a, b, y, y + h, 0, 0.08);
}

function rail(k: MassSite, e: Edge, a: number, b: number, y: number, o: number) {
  const m = k.m; m.paint(IRON);
  m.ebox(e, a, b, y + 0.9, y + 0.95, o - 0.025, o + 0.025, 0);
  m.ebox(e, a, b, y + 0.12, y + 0.16, o - 0.02, o + 0.02, 0);
  const n = Math.max(1, Math.round((b - a) / (k.lod ? 1.6 : 0.2))), back = edgeAB(pt2(e, b, o), pt2(e, a, o));
  for (let i = 0; i <= n; i++) { const u = (i * (b - a)) / n; rect(k, e, a + u - 0.015, a + u + 0.015, y, y + 0.9, o); rect(k, back, u - 0.015, u + 0.015, y, y + 0.9, 0); }
}

function entry(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const m = k.m, f = d.ground + d.rise, c = 21.3, gp = at(WD, 25, 0, 3), g = Math.min(d.ground, k.groundY(gp[0], gp[2]));
  const O = 3.8, S1 = 25.0;
  m.paint(PAVE);
  solid(k, WD, 19.6, S1, g - 1, f, 0, O);
  solid(k, WD, 23.8, S1, g - 1, f, -3.0, 0);
  if (k.lod < 2 || k.col) stairs(k, SF, 7.0, 8.6, f, g, S1 - 19.6, 0.32);
  if (k.col || k.lod === 2) return;
  rail(k, WD, 19.7, S1 - 0.1, f, O - 0.1);
  rail(k, SF, 6.3, 7.0, f, S1 - 19.7); rail(k, SF, 8.6, 13.0, f, S1 - 19.7);
  const hw = d.w / 2, ys = f + d.h - 0.15, top = ys + hw + 0.22, J = hw + 0.3;
  m.paint(STONE);
  rect(k, WD, c - J, c + J, ys, top - 0.3, 0.07); rect(k, WD, c - hw - 0.1, c + hw + 0.1, top - 0.3, top - 0.12, 0.07); rect(k, WD, c - hw + 0.15, c + hw - 0.15, top - 0.12, top, 0.07);
  slab(k, WD, c - J, c - hw, f, ys, 0, 0.07); slab(k, WD, c + hw, c + J, f, ys, 0, 0.07);
  m.paint({ s: SURF.plain, c: 0x2f4a3a }); flat(k, WD, arcP(c, ys, hw, hw, seg(k)), 0.09);
  vault(k, WD, c, ys, hw + 0.1, hw + 0.1, 0.1, 0.07, 0.13, STONE, STONE);
  m.paint(STONE); rect(k, WD, 20.3, 21.4, k.model.base + 4.8, k.model.base + 4.9, 0.08);
  glaze(k, WD, 20.85, 0.5, k.model.base + 4.9, k.model.base + 6.0, 2, 0.06);
}

function dormer(k: MassSite, b: number) {
  const m = k.m, a = 7.7, z = 10.1, o = -1.4, o1 = -5, y0 = b + 8.95, y1 = b + 10.85;
  m.paint(k.lod < 2 ? RED : { s: SURF.stucco, c: 0xe6dfd0 }); solid(k, SF, a, z, y0 - 0.6, y1, o1, o, 3);
  if (k.lod < 2) { m.paint({ s: SURF.stucco, c: 0xe6dfd0 }); rect(k, SF, a, z, y0, y1, o + 0.015); }
  if (k.lod < 2) {
    glaze(k, SF, (a + z) / 2, 0.75, y0 + 0.75, y1 - 0.25, 3, o + 0.03);
    m.paint(RED);
    for (const u of [a + 0.08, z - 0.08, (a + z) / 2 - 0.82, (a + z) / 2 + 0.82]) rect(k, SF, u - 0.08, u + 0.08, y0, y1, o + 0.06);
    rect(k, SF, a, z, y1 - 0.25, y1, o + 0.06); rect(k, SF, a, z, y0 + 0.6, y0 + 0.75, o + 0.06);
    bar(k, SF, [a + 0.1, y0 + 0.8], [a + 0.35, y1 - 0.3], 0.1, o + 0.06); bar(k, SF, [z - 0.1, y0 + 0.8], [z - 0.35, y1 - 0.3], 0.1, o + 0.06);
  }
  const q: P3[] = [at(SF, a - 0.25, y1, o + 0.3), at(SF, z + 0.25, y1, o + 0.3), at(SF, z + 0.25, y1 + 0.6, o1), at(SF, a - 0.25, y1 + 0.6, o1)];
  m.paint(k.detail.style.roof); m.faceTo(q, 0, 1, 0.2);
  if (k.lod < 2) for (const [u, s] of [[a, -1], [z, 1]]) m.faceTo([at(SF, u, y1, o), at(SF, u, y1 + 0.05, o), at(SF, u, y1 + 0.6, o1), at(SF, u, y1, o1)], s, 0, 0);
  if (k.lod < 2) { m.paint(RED); m.faceTo(q, 0, -1, -0.2); rect(k, SF, a - 0.25, z + 0.25, y1 - 0.08, y1 + 0.04, o + 0.3); }
}

function build(k: MassSite) {
  if (k.index === 5) entry(k);
  if (k.col) return;
  timbers(k); groundWins(k);
  if (k.index !== 0) return;
  const m = k.m, b = k.model.base, wall = k.detail.style.wall;
  pave(k, 706.6, 565.0, 709.0, 571.0, PAVE); pave(k, 724.7, 562.8, 736.0, 570.8, PAVE);
  pave(k, 694.0, 542.4, 705.4, 544.0, PAVE);
  band(k, WF, 1.8, 11.2, b + 3.1); band(k, NF, 740 - 723.8, 740 - 705.4, b + 3.1);
  arch(k, WF, 3.1, 0.65, b + 3.0, 1.2, wall);
  arch(k, NF, 740 - 706.8, 0.65, b + 3.0, 1.2, wall); arch(k, NF, 740 - 708.6, 0.65, b + 3.0, 1.2, wall);
  for (const z of [13.1, 15.4, 17.7]) arch(k, WB, z, 0.8, b + 3.0, 0.8, wall);
  dormer(k, b);
  if (k.lod === 2) return;
  m.paint(STONE); slab(k, WB, 11.8, 19.0, b + 3.35, b + 3.55, 0, 0.2);
  m.paint(RED);
  for (let i = 1; i < 6; i++) { const u = 740 - 723.6 + (10.6 * i) / 6; solid(k, NF, u - 0.12, u + 0.12, b + 0.4, b + 3.0, -0.3, -0.06, 3); }
  slab(k, WF, 1.8, 11.2, b + 8.1, b + 8.3, 0, 0.1); slab(k, NF, 740 - 723.8, 740 - 705.4, b + 8.1, b + 8.3, 0, 0.1);
  for (const u of [5.6, 7.3, 9.0]) solid(k, SF, u - 0.1, u + 0.1, b + 3.8, b + 4.1, 0, 0.25, 2);
  for (const [x, z, h, w, l] of [[715.5, 563.05, 13.4, 1.2, 1.5], [723.2, 551.7, 13.2, 1.2, 1.4]]) {
    m.paint(STONE); m.box(x, b + h - 0.1, z, w + 0.25, 0.25, l + 0.25, 1, 0, 0);
    m.paint(POT);
    for (const dz of [-0.3, 0.3]) m.cyl(x, b + h + 0.15, z + dz, 0.24, 0.16, 0.9, k.lod ? 5 : 8);
  }
  m.paint(POT); m.cyl(708.9, b + 12.8, 549.9, 0.25, 0.18, 0.8, k.lod ? 5 : 8);
}

export default {
  id: 'osm:way/406509765',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, noLamp: true }); },
  draw: build,
  collide: build,
} satisfies Site;
