import { SURF, MODE, TRIM, at, edgeAB, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win } from './_api.ts';
import type { Model } from './_api.ts';

const plain = (c: number): Surf => ({ s: SURF.plain, c });
function quad(m: MeshBuf, e: Edge, p: [number, number, number][], ds: number, dy: number, dout: number) {
  m.faceTo(p.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
function flat(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  quad(m, e, [[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], 0, 0, 1);
}
function slab(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else flat(k.m, e, s0, s1, y0, y1, d);
}
function light(k: MassSite, e: Edge, s: number, y0: number, w: number, h: number, win: Win, casing: Surf, o = 0, cw = 0.12) {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, pad = 0.04;
  const W: Win = { ...win, mode: MODE.punched, group: 1, w, h, sill: pad, floorH: h + 2 * pad, trimBits: win.trimBits & TRIM.rail, band: 0, lift: 0, uneven: 0, fit: 0,
    recess: 0.1, base: undefined, deep: undefined, splay: undefined, slab: undefined, seed: 5 };
  const id = k.kit.id(`city|${w}|${h}|${W.frame}|${W.cols}|${W.rows}|${W.trimBits}|${W.glass}`, W);
  k.m.paint(casing);
  if (k.lod === 0) {
    k.m.ebox(e, s0 - cw, s1 + cw, y1, y1 + cw * 1.2, o, o + 0.09);
    k.m.ebox(e, s0 - cw - 0.04, s1 + cw + 0.04, y0 - 0.1, y0, o, o + 0.13);
    k.m.ebox(e, s0 - cw, s0, y0, y1, o, o + 0.07, 3);
    k.m.ebox(e, s1, s1 + cw, y0, y1, o, o + 0.07, 3);
  } else flat(k.m, e, s0 - cw, s1 + cw, y0 - cw, y1 + cw, o + 0.02);
  k.m.paint(casing, id, w + 2 * pad).wall(e, s0, s1, y0, y1, pad, pad, o + 0.04);
}

type V = [number, number, number];
const STONE = [0xae9c84, 0xa2927c, 0xbcae96, 0x9a8c78];
const hash = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const EAST = edgeAB([788, 70.2], [788, 61.6]), NORTH = edgeAB([788, 61.6], [781.2, 61.6]);
const ROSE = plain(0xc23a55), RUBBLE: Surf = { s: SURF.stone, c: 0xa89a84 };
const BROWS: [Edge, number, number, number][] = [[EAST, 3.9, 1.3, 0.75], [NORTH, 3.3, 1.0, 0.6]];
const CUT = 0.75, CHIM = 5.55;

function stone(k: MassSite, e: Edge, s: number, y: number, o: number, i: number, size = 1) {
  const w = (0.1 + hash(i) * 0.1) * size, h = (0.05 + hash(i + 50) * 0.04) * size, p: V[] = [];
  for (let j = 0; j < 6; j++) {
    const a = (j / 6) * Math.PI * 2, r = 0.85 + hash(i * 7 + j) * 0.35;
    p.push([s + Math.cos(a) * w * r, y + Math.sin(a) * h * r, o + 0.02]);
  }
  k.m.paint(plain(STONE[i % 4]));
  quad(k.m, e, p, 0, 0, 1);
}

function openEaves(model: Model) {
  const i = model.masses.findIndex((q) => q.part === 0), d = model.detail?.[i];
  if (!d) return;
  const mix = (u: P3, w: P3, t: number): P3 => [u[0] + (w[0] - u[0]) * t, u[1] + (w[1] - u[1]) * t, u[2] + (w[2] - u[2]) * t];
  for (const [e, c, hw] of [...BROWS, [EAST, CHIM, 0.85] as [Edge, number, number]]) {
    const s0 = c - hw * CUT, s1 = c + hw * CUT;
    const T = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, O = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
    d.roof.eaves = d.roof.eaves.flatMap((v) => {
      const q = v.q, a = T(q[0]), b = T(q[1]);
      if (Math.abs(O(q[0])) > 0.3 || Math.abs(O(q[1])) > 0.3 || Math.max(a, b) <= s0 || Math.min(a, b) >= s1) return [v];
      const piece = (t0: number, t1: number) => ({ ...v, q: [mix(q[0], q[1], t0), mix(q[0], q[1], t1), mix(q[3], q[2], t1), mix(q[3], q[2], t0)] });
      const [t0, t1] = [(s0 - a) / (b - a), (s1 - a) / (b - a)].sort((x, y) => x - y);
      return [...(t0 > 0.005 ? [piece(0, t0)] : []), ...(t1 < 0.995 ? [piece(t1, 1)] : [])];
    });
    for (const w of d.walls) {
      if (w.e.nx * e.nx + w.e.nz * e.nz < 0.95) continue;
      const p = at(e, c, 0), s = (p[0] - w.e.a[0]) * w.e.tx + (p[2] - w.e.a[1]) * w.e.tz;
      (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).crossings.push([s - hw * CUT, s + hw * CUT]);
    }
  }
}

function brow(k: MassSite, e: Edge, c: number, hw: number, lift: number, fill: Surf) {
  const m = k.m, st = k.detail.style, R = k.detail.roof, n = k.lod === 0 ? 12 : k.lod === 1 ? 6 : 4, o = 0.44, back = 1.7, th = 0.18;
  const H = (s: number, d: number) => { const p = at(e, s, 0, d); return R.heightAt(p[0], p[2]); };
  const rise = (t: number) => { const a = Math.min(1, Math.max(0, (1 - Math.abs(t)) * 2.0)); return lift * a * a * (3 - 2 * a); };
  const y0 = H(c, -0.05), slope = H(c, -1.05) - y0;
  const Y = (t: number, d: number) => y0 - slope * (d + 0.05) + (d <= -back ? -0.06 : 0.05) + rise(t) * Math.max(0, 1 - Math.max(0, -d) / back);
  const F = (i: number, d: number, dy = 0): V => { const t = (i / n) * 2 - 1; return [c + t * hw, Y(t, d) + dy, d]; };
  const rows = [o, 0, -back];
  for (let i = 0; i < n; i++) {
    m.paint(st.roof);
    for (let j = 0; j < 2; j++) quad(m, e, [F(i, rows[j]), F(i + 1, rows[j]), F(i + 1, rows[j + 1]), F(i, rows[j + 1])], 0, 1, 0.8);
    if (k.lod < 2) {
      m.paint({ s: st.roof.s, c: shade(st.roof.c, 0.9) });
      quad(m, e, [F(i, o, -th), F(i + 1, o, -th), F(i + 1, o), F(i, o)], 0, 0, 1);
      quad(m, e, [F(i, o, -th), F(i + 1, o, -th), F(i + 1, 0, -th), F(i, 0, -th)], 0, -1, 0);
    }
    const a = F(i, 0.05), b = F(i + 1, 0.05), lo = k.mass.y1 - 0.05;
    m.paint(fill);
    quad(m, e, [[a[0], lo, 0.05], [b[0], lo, 0.05], [b[0], Math.max(lo, b[1]), 0.05], [a[0], Math.max(lo, a[1]), 0.05]], 0, 0, 1);
  }
}

function chimney(k: MassSite, e: Edge, c: number) {
  const m = k.m, st = k.detail.style, b = k.model.base, d = 0.5;
  const prof: [number, number][] = [[-0.6, 0.8], [2.5, 0.75], [3.5, 0.45], [6.4, 0.42]];
  m.paint(st.wall);
  for (let i = 0; i < 3; i++) {
    const [y0, w0] = prof[i], [y1, w1] = prof[i + 1];
    const inn = i ? -0.25 : -0.1;
    quad(m, e, [[c - w0, b + y0, d], [c + w0, b + y0, d], [c + w1, b + y1, d], [c - w1, b + y1, d]], 0, 0, 1);
    for (const g of [-1, 1]) quad(m, e, [[c + g * w0, b + y0, d], [c + g * w0, b + y0, inn], [c + g * w1, b + y1, inn], [c + g * w1, b + y1, d]], g, 0.2, 0);
    if (i) quad(m, e, [[c - w0, b + y0, inn], [c + w0, b + y0, inn], [c + w1, b + y1, inn], [c - w1, b + y1, inn]], 0, 0, -1);
  }
  m.paint(plain(0x8d867a)).ebox(e, c - 0.48, c + 0.48, b + 6.4, b + 6.52, -0.31, d + 0.06);
  if (k.lod > 0) return;
  const spots: [number, number][] = [[-0.45, 0.35], [-0.1, 0.3], [0.4, 0.45], [-0.5, 0.6], [0.45, 1.2], [0.2, 1.35], [-0.5, 1.7], [-0.25, 1.8], [0.5, 2.2], [-0.3, 2.9], [0.15, 3.9], [-0.15, 4.0], [0.18, 5.0], [-0.15, 5.8], [0.1, 0.8], [-0.4, 1.2], [0.0, 2.3], [-0.5, 2.35], [0.25, 3.1], [-0.1, 4.5], [0.1, 6.1]];
  spots.forEach(([s, y], i) => stone(k, e, c + s, b + y, d, i, y > 3.5 ? 1.0 : 1.25));
}

function arch(k: MassSite, e: Edge, c: number, sp: number, r: number) {
  const n = k.lod === 0 ? 11 : 6;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI, r1 = r + 0.28 + (i % 2) * 0.06;
    const P = (a: number, q: number): V => [c + Math.cos(a) * q, sp + Math.sin(a) * q * 0.6, 0.2];
    k.m.paint(plain(shade(STONE[i % 4], i % 2 ? 1.2 : 0.85)));
    quad(k.m, e, [P(a0, r), P(a0, r1), P(a1, r1), P(a1, r)], 0, 0, 1);
  }
}

export default {
  id: 'osm:way/406516974',
  keepCorrections: true,
  arrange(_c, model) { openEaves(model); },
  draw(k) {
    if (k.mass.part !== 0) return;
    const st = k.detail.style, b = k.model.base;
    chimney(k, EAST, CHIM);
    brow(k, ...BROWS[0], RUBBLE);
    brow(k, ...BROWS[1], st.wall);
    const win: Win = { ...st.win, frame: 0xc23a55, cols: 2, rows: 4, trimBits: 0 };
    light(k, NORTH, 3.3, b + 1.25, 0.8, 1.9, win, ROSE, 0.06, 0.1);
    light(k, EAST, 7.75, b + 1.15, 0.75, 1.4, win, ROSE, 0.05, 0.1);
    for (const s of [0.75, 1.75]) light(k, NORTH, s, b + 1.15, 0.75, 1.4, win, ROSE, 0.05, 0.1);
    if (k.lod < 2) {
      k.m.paint(ROSE);
      slab(k, EAST, 7.25, 8.3, b + 2.6, b + 2.72, 0.12);
      slab(k, NORTH, 0.25, 2.25, b + 2.6, b + 2.72, 0.12);
    }
    const o = k.doors[0];
    if (k.lod < 2 && o) {
      const ds = 70.2 - at(o.wall.e, o.s, 0)[2], top = o.ground + o.rise + o.h;
      arch(k, EAST, ds, top - 0.1, o.w / 2 + 0.14);
      if (k.lod === 0) for (let i = 0; i < 6; i++) stone(k, EAST, ds - o.w / 2 - 0.3, b + 0.6 + i * 0.33, 0.05, i + 20, 1.1);
    }
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    k.m.ebox(EAST, CHIM - 0.8, CHIM + 0.8, k.model.base - 0.6, k.model.base + 3, 0, 0.5);
  },
} satisfies Site;
