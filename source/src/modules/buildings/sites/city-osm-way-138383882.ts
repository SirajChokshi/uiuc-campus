
import { SURF, at, edgeAB, mixc, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const STEEL: Surf = { s: SURF.plain, c: 0x3b3734 };
const RUST: Surf = { s: SURF.plain, c: 0x4f4038 };
const VOID: Surf = { s: SURF.plain, c: 0x121110 };
const GALV: Surf = { s: SURF.plain, c: 0x8d9092 };
const PAD = 0xa7a298;
const SOOT = 0x1c1a18;

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

function tint(k: MassSite, e: Edge, s: number, p: [number, number][], c: number[], o: number) {
  const i = p.map(([u, y], j) => { const [x, , z] = at(e, u, y, o); return k.m.paint({ s, c: c[j] }).v(x, y, z, e.nx, 0, e.nz, u, y); });
  k.m.q(i[0], i[1], i[2], i[3]);
}
const flat = (k: MassSite, e: Edge, c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.paint(c).wall(e, s0, s1, y0, y1, s0, y0, o);
function slab(k: MassSite, e: Edge, c: Surf, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod) flat(k, e, c, s0, s1, y0, y1, Math.max(d, 0.04)); else k.m.paint(c).relief(e, s0, s1, y0, y1, d);
}

function soot(k: MassSite, e: Edge, wall: Surf, s: number, w: number, y: number, top: number, dark = 0.85) {
  const h = Math.min(top - y, 3.2);
  if (h < 0.25) return;
  const cols = k.lod ? [-1, 0, 1] : [-1, -0.62, -0.25, 0.2, 0.6, 1];
  const rows = k.lod ? [0, 1] : [0, 0.35, 1];
  const fade = h < 2.5 ? 0.5 : 0;
  const P = (u: number, t: number): [number, number] => {
    const lean = (hash(s, y) - 0.5) * 0.6 * t;
    return [Math.min(e.len, Math.max(0, s + u * (w / 2 + 0.12 + t * (0.7 + h * 0.35)) + lean)), y + t * h];
  };
  const C = (u: number, t: number) => {
    const edge = Math.abs(u) === 1 ? 0 : 1 - 0.25 * Math.abs(u);
    return mixc(wall.c, SOOT, dark * edge * (1 - t * (1 - fade)));
  };
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < cols.length; i++) {
    const q: [number, number][] = [[cols[i], rows[j]], [cols[i + 1], rows[j]], [cols[i + 1], rows[j + 1]], [cols[i], rows[j + 1]]];
    tint(k, e, wall.s, q.map(([u, t]) => P(u, t)), q.map(([u, t]) => C(u, t)), 0.015);
  }
}

function vent(k: MassSite, e: Edge, wall: Surf, s: number, y: number, w: number, h: number, leaf: number, top: number) {
  const a = s - w / 2, b = s + w / 2, f = 0.09;
  soot(k, e, wall, s, w, y + h, top, leaf === 1 ? 0.75 : 1);
  if (k.lod) { flat(k, e, leaf === 1 ? RUST : VOID, a, b, y, y + h, 0.05); return; }
  k.m.paint(STEEL);
  k.m.relief(e, a - f, a, y - f, y + h + f, 0.14);
  k.m.relief(e, b, b + f, y - f, y + h + f, 0.14);
  k.m.relief(e, a, b, y + h, y + h + f, 0.14);
  k.m.relief(e, a, b, y - f, y, 0.16);
  if (leaf === 1) {
    k.m.paint(RUST).relief(e, a, b, y, y + h, 0.07, true);
    if (k.close) for (const t of [0.3, 0.7]) k.m.paint(STEEL).relief(e, a, b, y + h * t - 0.04, y + h * t + 0.04, 0.1);
    return;
  }
  flat(k, e, VOID, a, b, y, y + h, 0.03);
  if (leaf === 2) {
    k.m.paint(RUST).relief(e, b + f + 0.02, b + f + 0.02 + w, y, y + h, 0.08);
    if (k.close) for (const t of [0.2, 0.8]) k.m.paint(STEEL).relief(e, b, b + 0.5, y + h * t - 0.04, y + h * t + 0.04, 0.11);
  }
}

function unlamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  const [cx, cz] = pt2(e, s, 0.12);
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const q = m.idx[i] * 10;
    if (Math.abs(f[q] - cx) > 0.4 || Math.abs(f[q + 2] - cz) > 0.4 || f[q + 1] < y - 0.05 || f[q + 1] > y + 0.4) continue;
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf === SURF.lamp || sf === SURF.metal) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
  }
}

function doorway(k: MassSite, d: Door, top: number) {
  unlamp(k, d);
  const e = d.wall.e, y = d.ground + d.rise + d.h;
  soot(k, e, d.wall.style.wall, d.s, d.w, y + 0.1, top, 0.8);
  slab(k, e, STEEL, d.s - d.w / 2 - 0.2, d.s + d.w / 2 + 0.2, y, y + 0.2, 0.2);
}

function hatch(k: MassSite, x: number, z: number, hx: number, hz: number) {
  const R = k.detail.roof, up = k.lod ? 0.08 : 0.07;
  const p = (a: number, b: number, d: number): P3 => [x + a, R.heightAt(x + a, z + b) + d, z + b];
  const c: [number, number][] = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
  k.m.paint(RUST).faceTo(c.map(([a, b]) => p(a, b, up)), 0, 1, 0);
  if (k.lod) return;
  k.m.paint(STEEL);
  for (let i = 0; i < 4; i++) {
    const [a, b] = c[i], [g, h] = c[(i + 1) % 4];
    k.m.faceTo([p(a, b, -0.05), p(g, h, -0.05), p(g, h, up), p(a, b, up)], (a + g) / 2, 0, (b + h) / 2);
  }
}

function pad(k: MassSite, rows: [number, number, number][]) {
  const step = k.lod === 0 ? 4 : 8, up = k.lod ? 0.12 : 0.08;
  const p = (x: number, z: number, h = 0): P3 => [x, k.groundY(x, z) + up + h, z];
  for (let j = 0; j + 1 < rows.length; j++) {
    const [a, wa, ea] = rows[j], [b, wb, eb] = rows[j + 1];
    const A = (x: number) => Math.min(ea, Math.max(wa, x)), B = (x: number) => Math.min(eb, Math.max(wb, x));
    for (let x = -1504; x < Math.max(ea, eb); x += step) {
      if (x + step <= Math.min(wa, wb)) continue;
      k.m.paint({ s: SURF.concrete, c: k.lod ? PAD : shade(PAD, 0.95 + hash(x, a) * 0.08) }).faceTo([p(A(x), a), p(A(x + step), a), p(B(x + step), b), p(B(x), b)], 0, 1, 0);
      if (k.lod) continue;
      k.m.paint({ s: SURF.concrete, c: shade(PAD, 0.75) });
      if (A(x + step) > A(x)) k.m.faceTo([p(A(x), a, 0.012), p(A(x + step), a, 0.012), p(A(x + step), a + 0.05, 0.012), p(A(x), a + 0.05, 0.012)], 0, 1, 0);
      if (x > Math.max(wa, wb)) k.m.faceTo([p(x, a, 0.012), p(x + 0.05, a, 0.012), p(x + 0.05, b, 0.012), p(x, b, 0.012)], 0, 1, 0);
    }
  }
}

function kerb(k: MassSite, pts: XZ[]) {
  if (k.lod) return;
  for (let i = 0; i + 1 < pts.length; i++) {
    const e = edgeAB(pts[i], pts[i + 1]);
    const g0 = k.groundY(e.a[0], e.a[1]), g1 = k.groundY(e.b[0], e.b[1]);
    const P = (s: number, g: number, o: number, d: number) => at(e, s, g + d, o);
    k.m.paint({ s: SURF.concrete, c: 0xb4afa5 });
    k.m.faceTo([P(0, g0, -0.1, 0.2), P(e.len, g1, -0.1, 0.2), P(e.len, g1, 0.1, 0.2), P(0, g0, 0.1, 0.2)], 0, 1, 0);
    for (const d of [-1, 1]) k.m.faceTo([P(0, g0, d * 0.1, 0), P(e.len, g1, d * 0.1, 0), P(e.len, g1, d * 0.1, 0.2), P(0, g0, d * 0.1, 0.2)], e.nx * d, 0, e.nz * d);
  }
}
const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n: number): XZ[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(t) * r, cz + Math.sin(t) * r] as XZ; });

const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9)?.e;

function joints(k: MassSite, e: Edge, wall: Surf) {
  if (k.lod) return;
  const n = Math.round(e.len / 2.1);
  for (let i = 1; i < n; i++) {
    const s = (e.len * i) / n;
    if (k.doors.some((d) => d.wall.e === e && Math.abs(d.s - s) < d.w / 2 + 0.3)) continue;
    flat(k, e, { s: wall.s, c: shade(wall.c, 0.7) }, s - 0.03, s + 0.03, k.model.base - 0.2, k.mass.y1, 0.008);
  }
}

const ROWS: [number, number, number][] = [[2448.5, -1500.82, -1466.3], [2452.5, -1500.93, -1466.3], [2455.8, -1501.01, -1466.3], [2458.5, -1501.08, -1467.15], [2461, -1501.14, -1468.25], [2463.2, -1501.2, -1469.45], [2465, -1501.25, -1473.55], [2466.4, -1501.28, -1483]];

export default {
  id: 'osm:way/138383882',
  draw(k) {
    pad(k, ROWS);
    kerb(k, [[-1491, 2462.2], ...arc(-1492, 2457.7, 4.5, Math.PI / 2, Math.PI, 4), ...arc(-1492, 2453.6, 4.5, Math.PI, Math.PI * 1.5, 4),
      ...arc(-1472.5, 2453.6, 4.5, -Math.PI / 2, 0, 4), ...arc(-1472.5, 2457.7, 4.5, 0, Math.PI / 2, 4), [-1481, 2462.2]]);
    if (k.lod === 2) return;
    const y = k.model.base, top = k.mass.y1, wall = k.detail.style.wall;
    for (const w of k.detail.walls) joints(k, w.e, wall);
    const W = facing(k, -1, 0), E = facing(k, 1, 0), S = facing(k, 0, 1), N = facing(k, 0, -1);
    if (S) {
      vent(k, S, wall, 3.2, y + 0.9, 1.1, 1.2, 0, top);
      vent(k, S, wall, 8.0, y + 0.9, 1.1, 1.2, 2, top);
      vent(k, S, wall, 13.6, y + 0.9, 1.1, 1.2, 1, top);
    }
    if (N) {
      vent(k, N, wall, 3.6, y + 0.9, 1.1, 1.2, 1, top);
      vent(k, N, wall, 8.6, y + 0.1, 1.1, 2.0, 1, top);
      vent(k, N, wall, 13.4, y + 0.9, 1.1, 1.2, 0, top);
    }
    if (E) {
      vent(k, E, wall, E.len * 0.3, y + 0.9, 1.1, 1.2, 0, top);
      vent(k, E, wall, E.len * 0.72, y + 0.1, 1.1, 2.0, 1, top);
    }
    if (W) for (const d of k.doors) k.m.paint(RUST).relief(W, d.s + d.w / 2 + 0.2, d.s + d.w / 2 + 0.75, y + 0.8, y + 1.7, k.lod ? 0.05 : 0.1);
    for (const d of k.doors) doorway(k, d, top);
    hatch(k, -1478.5, 2453.4, 1.3, 0.6);
    hatch(k, -1477.3, 2456.4, 0.8, 0.8);
  },
} satisfies Site;
