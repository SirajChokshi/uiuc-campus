import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type Model, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

function pen(k: MassSite, e: Edge, o = 0) {
  const m = k.m;
  const P = (s: number, y: number, d = 0): P3 => at(e, s, y, o + d);
  const quad = (a: number, b: number, y0: number, y1: number, d: number) => m.wall(e, a, b, y0, y1, a, y0, o + d);
  const side = (s: number, y0: number, y1: number, d0: number, d1: number, g: number) => m.faceTo([P(s, y0, d0), P(s, y0, d1), P(s, y1, d1), P(s, y1, d0)], e.tx * g, 0, e.tz * g);
  const flat = (a: number, b: number, y: number, d0: number, d1: number, g: number) => m.faceTo([P(a, y, d0), P(b, y, d0), P(b, y, d1), P(a, y, d1)], 0, g, 0);
  const box = (a: number, b: number, y0: number, y1: number, d0: number, d1: number, mask = 7) => {
    quad(a, b, y0, y1, d1);
    if (k.lod > 0) return;
    if (mask & 1) flat(a, b, y1, d0, d1, 1);
    if (mask & 2) flat(a, b, y0, d0, d1, -1);
    if (mask & 4) { side(a, y0, y1, d0, d1, -1); side(b, y0, y1, d0, d1, 1); }
  };
  const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
  return { P, quad, side, flat, box, along };
}

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame: number, cols = 1, rows = 2) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.06, band: 0, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25, barred: true, uneven: 0 };
  const id = k.kit.id(`s${k.model.id}|${w}|${h}|${frame}|${cols}|${rows}`, win);
  k.m.paint({ s: SURF.plain, c: frame }, id, b - a).wall(e, a, b, y0, y1, 0, 0, o);
}


function pave(k: MassSite, path: [number, number, number][], surf: Surf, lift = 0.05, end = lift) {
  if (k.col || k.lod > 1) return;
  const m = k.m, step = k.lod ? 6 : 2, pts: [number, number, number][] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 1; j <= n; j++) { const t = j / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  const last = pts[pts.length - 1];
  const rows = pts.map(([x, z, w], i) => {
    const up = lift + (end - lift) * Math.max(0, 1 - Math.hypot(x - last[0], z - last[1]) / 2.5);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    const cols = w > 2.5 ? 2 : 1, row: P3[] = [];
    for (let c = 0; c <= cols; c++) { const o = (c / cols - 0.5) * w, px = x + nx * o, pz = z + nz * o; row.push([px, k.groundY(px, pz) + up, pz]); }
    return { row, nx, nz };
  });
  m.paint(surf);
  for (let i = 1; i < rows.length; i++) {
    const A = rows[i - 1].row, B = rows[i].row, n = A.length - 1;
    for (let c = 0; c < n; c++) m.faceTo([A[c], A[c + 1], B[c + 1], B[c]], 0, 1, 0);
    if (k.lod === 0) for (const [c, g] of [[0, -1], [n, 1]]) m.faceTo([A[c], B[c], [B[c][0], B[c][1] - 0.4, B[c][2]], [A[c][0], A[c][1] - 0.4, A[c][2]]], rows[i].nx * g, 0, rows[i].nz * g);
  }
}

interface Patch { e: Edge; s0: number; s1: number; lo: number; t0: number; t1: number; surf: Surf }
const patches = new WeakMap<Model, { i: number; list: Patch[] }>();

function saltbox(model: Model, i: number, along: boolean, ridge: number, rise: number, low: number, fall: number) {
  const d = model.detail?.[i], q = model.masses[i];
  if (!d || d.roof.shape !== 'gabled') return;
  const R = d.roof, b = q.box, ov = q.roofIn.overhang ?? 0.35, y = q.y1;
  const [u0, u1, v0, v1] = along ? [b.minX, b.maxX, b.minZ, b.maxZ] : [b.minZ, b.maxZ, b.minX, b.maxX];
  const h0 = fall < 0 ? -low : 0, h1 = fall > 0 ? -low : 0;
  const H = (v: number) => y + (v < ridge ? h0 + ((rise - h0) * (v - v0)) / (ridge - v0) : rise + ((h1 - rise) * (v - ridge)) / (v1 - ridge));
  const P = (u: number, v: number): P3 => (along ? [u, H(v), v] : [v, H(v), u]);
  const vl = fall < 0 ? v0 : v1, knee = ridge + ((vl - ridge) * rise) / (rise + low);
  const walls: typeof R.walls = [], eaves: typeof R.eaves = [], list: Patch[] = [];
  for (const w of d.walls) {
    const e = w.e, va = along ? e.a[1] : e.a[0], vb = along ? e.b[1] : e.b[0], surf = w.style.wall;
    const S = (v: number) => ((v - va) / (vb - va)) * e.len;
    const cut = (s0: number, s1: number) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0, s1, y0: y - low, y1: y + 1 });
    if (Math.abs(vb - va) < 0.5) { if (Math.abs(va - vl) < 0.1) cut(0, e.len); continue; }
    const vh = fall < 0 ? v1 : v0;
    const span = (m: number, n: number, lo: number) => {
      const [s0, s1, t0, t1] = S(m) < S(n) ? [S(m), S(n), H(m), H(n)] : [S(n), S(m), H(n), H(m)];
      list.push({ e, s0, s1, lo, t0, t1, surf });
      walls.push({ e, pts: [at(e, s0, lo, -0.05), at(e, s1, lo, -0.05), at(e, s1, t1, -0.05), at(e, s0, t0, -0.05)] });
      return [s0, s1];
    };
    span(vh, ridge, y); span(ridge, knee, y);
    const [s0, s1] = span(knee, vl, y - low); cut(s0, s1);
  }
  for (const [v, g] of [[v0, -1], [v1, 1]]) {
    const spans: [number, number][] = [[u0 - ov, u1 + ov]];
    model.masses.forEach((o, j) => {
      const [a, c, n0, n1] = along ? [o.box.minX, o.box.maxX, o.box.minZ, o.box.maxZ] : [o.box.minZ, o.box.maxZ, o.box.minX, o.box.maxX];
      if (j === i || n0 > v + g * ov || n1 < v + g * ov || model.detail![j].roof.top < H(v) - 0.3) return;
      for (const sp of spans.splice(0)) { if (sp[0] < a) spans.push([sp[0], Math.min(sp[1], a)]); if (sp[1] > c) spans.push([Math.max(sp[0], c), sp[1]]); }
    });
    for (const [s, t] of spans) eaves.push({ q: [P(s, v), P(t, v), P(t, v + g * ov), P(s, v + g * ov)], rake: false });
  }
  for (const [u, g] of [[u0, -1], [u1, 1]]) for (const [s, t] of [[v0, ridge], [ridge, v1]]) eaves.push({ q: [P(u, s), P(u, t), P(u + g * ov, t), P(u + g * ov, s)], rake: true });
  d.roof = { ...R, lopsided: true, withGable: undefined, top: y + rise, walls, eaves, ridges: [[P(u0, ridge), P(u1, ridge)]],
    faces: [[P(u0, v0), P(u1, v0), P(u1, ridge), P(u0, ridge)], [P(u0, ridge), P(u1, ridge), P(u1, v1), P(u0, v1)]],
    heightAt: (x, z) => H(Math.min(v1, Math.max(v0, along ? z : x))) };
  d.gables = undefined;
  patches.set(model, { i, list });
}

function saltWalls(k: MassSite) {
  const p = patches.get(k.model);
  if (!p || p.i !== k.index || k.col) return;
  for (const { e, s0, s1, lo, t0, t1, surf } of p.list) k.m.paint(surf, 0, k.gr).wall(e, s0, s1, lo, t0, s0, lo - k.mass.y0, 0, t1);
}

function build(k: MassSite) {
  saltWalls(k);
  const d = D.mainDoor(k);
  if (!d) return;
  const { along } = pen(k, d.wall.e), a = along(1328.7, -105.6), b = along(1335.9, -105.6);
  if (!D.porch(k, d, { s0: Math.min(a, b), s1: Math.max(a, b), depth: 1.9, height: 2.5, roof: 'shed', rise: 0.45, roofColor: 0x7f9484, posts: 'square', spacing: 6, rail: 'picket', stair: 1.6 })) { D.stoop(k, d); D.hood(k, d); }
  D.entrance(k, d, { kind: 'casing' });
  pave(k, [[1332.2, -104.0, 1.4], [1332.2, -102.15, 1.4]], { s: SURF.concrete, c: 0xb0aba1 }, 0.06);
}

export default {
  id: 'osm:way/904628677',
  keepCorrections: true,
  arrange(city, model, reg) { saltbox(model, 0, true, -109.2, 1.2, 2.0, -1); D.prepare(city, model, reg, { doors: 'main', noSign: true, noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
