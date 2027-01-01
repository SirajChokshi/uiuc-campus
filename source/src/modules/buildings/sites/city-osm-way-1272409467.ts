

import { MODE, SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import type { Fit } from '../place.ts';

const TAUPE: Surf = { s: SURF.stucco, c: 0x7d7264 };
const pl = (c: number): Surf => ({ s: SURF.plain, c });
const BLUE = pl(0x1a3f9a), LINING = pl(0x14285e), WHITE = pl(0xf2f2f0), IRON = pl(0x2b2c2f), ALU = pl(0xc3c7ca), JOINT = pl(0x9c927e), NAVY = pl(0x1c2f5e);
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2b0 };

const BASE = 1.1, SPLIT = 3.95, AB = 2.78, AT = 5.02, AD = 1.2, AV = 0.22, PW = 0.82, PD = 0.16;

type Kind = 'shade' | 'plain' | 'sign';
interface Plan { bays: Kind[]; ends: [boolean, boolean]; mid?: number }
function planOf(w: Wall): Plan | undefined {
  const e = w.e;
  if (w.taken.length || e.len < 8) return undefined;
  if (e.nx > 0.9) return { bays: ['plain', 'sign', 'plain'], ends: [true, true], mid: 4.4 };
  if (e.nx < -0.9) return { bays: ['shade', 'shade', 'shade'], ends: [true, true], mid: 3.8 };
  if (e.nz < -0.9) return e.a[0] > 1515 ? { bays: ['plain', 'plain'], ends: [true, false] } : { bays: ['shade', 'shade'], ends: [false, true] };
  return undefined;
}
function spans(L: number, p: Plan) {
  const n = p.bays.length, piers = n - 1 + +p.ends[0] + +p.ends[1], free = L - piers * PW;
  const clear = p.mid ? (free - p.mid) / (n - 1) : free / n;
  const P: number[] = [], B: [number, Kind, number][] = [];
  let s = 0;
  if (p.ends[0]) { P.push(s); s += PW; }
  p.bays.forEach((b, i) => {
    const w = p.mid && i === 1 ? p.mid : clear;
    B.push([s + w / 2, b, w]); s += w;
    if (i < n - 1 || p.ends[1]) { P.push(s); s += PW; }
  });
  return { P, B };
}
const isBay = (e: Edge) => e.nz < -0.9 && e.len > 3 && e.len < 4;
const isReturn = (e: Edge) => Math.abs(e.nx) > 0.9 && e.len < 3;
const RISE = 1.0;

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

function block(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, hide = 0) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  const P = (s: number, y: number, o: number) => at(e, s, y, o);
  if (!(hide & 1)) m.faceTo([P(s0, y0, 0), P(s1, y0, 0), P(s1, y0, d), P(s0, y0, d)], 0, -1, 0);
  if (!(hide & 2)) m.faceTo([P(s0, y1, 0), P(s1, y1, 0), P(s1, y1, d), P(s0, y1, d)], 0, 1, 0);
  if (hide & 4) return;
  m.faceTo([P(s0, y0, 0), P(s0, y0, d), P(s0, y1, d), P(s0, y1, 0)], -e.tx, 0, -e.tz);
  m.faceTo([P(s1, y0, 0), P(s1, y0, d), P(s1, y1, d), P(s1, y1, 0)], e.tx, 0, e.tz);
}

function crown(k: MassSite, e: Edge, s0: number, s1: number, top: number, d: number, ends = true) {
  const m = k.m.paint(TAUPE), h = ends ? 0 : 4;
  if (k.lod) { block(m, e, s0, s1, top - 0.56, top, d + 0.18, 6); return; }
  block(m, e, s0, s1, top - 0.56, top - 0.36, d + 0.05, h | 2);
  block(m, e, s0, s1, top - 0.36, top - 0.2, d + 0.12, h | 2);
  const g = ends ? 0.2 : 0;
  block(m, e, s0 - g, s1 + g, top - 0.2, top + 0.04, d + 0.2, h);
}

function pier(k: MassSite, e: Edge, s: number, stone: Surf, t: number, PD = 0.16) {
  const m = k.m, b = k.model.base, out0 = s < 0.01, out1 = s + PW > e.len - 0.01, a = s - (out0 ? PD : 0), c = s + PW + (out1 ? PD : 0);
  if (out0 || out1) {
    if (k.lod) { m.paint(stone).wall(e, s, s + PW, b + BASE, t - 0.5, s, b, 0.06); return; }
    block(m.paint(stone), e, a, c, b - 0.6, t - 0.5, PD + 0.02, 3);
    crown(k, e, a, c, t + 0.03, PD);
    return;
  }
  if (k.lod) {
    m.paint(stone).wall(e, s, s + PW, b + BASE, b + SPLIT, s, b, 0.06);
    m.paint(TAUPE).wall(e, s, s + PW, b + SPLIT, t - 0.5, s, b, 0.06);
    return;
  }
  block(m.paint(stone), e, a - 0.03, c + 0.03, b - 0.6, b + SPLIT - 0.08, PD + 0.03, 3);
  block(m.paint(TAUPE), e, a - 0.06, c + 0.06, b + SPLIT - 0.1, b + SPLIT + 0.02, PD + 0.07);
  block(m, e, a, c, b + SPLIT, t - 0.5, PD, 3);
  crown(k, e, a, c, t + 0.03, PD);
}

function raised(k: MassSite, e: Edge, s0: number, s1: number, wall: Surf) {
  const m = k.m, t = k.top, top = t + RISE, back = -1.2, o = 0.14;
  const P = (s: number, y: number, d: number) => at(e, s, y, d);
  const foot = k.model.base + (e.nx > 0 ? BASE : AB + 0.3);
  block(m.paint(wall), e, s0 + 0.2, s1 - 0.2, foot, top - 0.5, o, 3);
  if (e.nx > 0 && !k.lod) block(m.paint(TAUPE), e, s0 + 0.2, s1 - 0.2, foot - 0.08, foot + 0.05, o + 0.06, 4);
  m.paint(TAUPE);
  m.faceTo([P(s0, t - 1, back), P(s1, t - 1, back), P(s1, top, back), P(s0, top, back)], -e.nx, 0, -e.nz);
  m.faceTo([P(s0, t - 1, back), P(s0, t - 1, o), P(s0, top, o), P(s0, top, back)], -e.tx, 0, -e.tz);
  m.faceTo([P(s1, t - 1, back), P(s1, t - 1, o), P(s1, top, o), P(s1, top, back)], e.tx, 0, e.tz);
  m.faceTo([P(s0, top, back), P(s1, top, back), P(s1, top, o), P(s0, top, o)], 0, 1, 0);
  crown(k, e, s0, s1, top, o, false);
}

function awning(k: MassSite, e: Edge, c: number, w: number, low = AB, high = AT, lamp = true) {
  const m = k.m, b = k.model.base, a = c - w / 2, z = c + w / 2, lo = b + low, mid = lo + AV, hi = b + high;
  const P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  m.paint(BLUE).faceTo([P(a, mid, AD), P(z, mid, AD), P(z, hi, 0.02), P(a, hi, 0.02)], e.nx, 1, e.nz);
  m.wall(e, a, z, lo, mid, 0, 0, AD);
  for (const [s, g] of [[a, -1], [z, 1]]) {
    const q = [P(s, lo, 0), P(s, lo, AD), P(s, mid, AD), P(s, hi, 0)];
    m.paint(BLUE).faceTo(q, g * e.tx, 0, g * e.tz);
    if (!k.lod) m.paint(LINING).faceTo(q.map((p): P3 => [p[0] - g * e.tx * 0.02, p[1], p[2] - g * e.tz * 0.02]), -g * e.tx, 0, -g * e.tz);
  }
  if (k.lod) return;
  m.paint(LINING).faceTo([P(a, mid - 0.02, AD - 0.03), P(z, mid - 0.02, AD - 0.03), P(z, hi - 0.03, 0.01), P(a, hi - 0.03, 0.01)], -e.nx, -1, -e.nz);
  m.faceTo([P(a, lo, AD - 0.02), P(z, lo, AD - 0.02), P(z, mid, AD - 0.02), P(a, mid, AD - 0.02)], -e.nx, 0, -e.nz);
  m.paint(pl(0x2a52b0));
  for (const s of [a + w / 3, a + (2 * w) / 3]) m.faceTo([P(s - 0.03, mid + 0.01, AD + 0.01), P(s + 0.03, mid + 0.01, AD + 0.01), P(s + 0.03, hi + 0.01, 0.03), P(s - 0.03, hi + 0.01, 0.03)], e.nx, 1, e.nz);
  m.paint(ALU).beam(P(a, lo + 0.03, AD - 0.05), P(z, lo + 0.03, AD - 0.05), 0.035);
  if (!lamp) return;
  const y = hi + 0.62;
  m.paint(IRON).beam(P(c, y - 0.1, 0), P(c, y + 0.22, 0.3), 0.04);
  m.beam(P(c, y + 0.22, 0.3), P(c, y + 0.12, 0.62), 0.04);
  const [x, , zz] = P(c, y, 0.64);
  m.cyl(x, y - 0.02, zz, 0.2, 0.06, 0.16, 8, false);
  m.paint(LAMP).faceTo([P(c - 0.12, y - 0.01, 0.52), P(c + 0.12, y - 0.01, 0.52), P(c + 0.12, y - 0.01, 0.76), P(c - 0.12, y - 0.01, 0.76)], 0, -1, 0);
}

function logo(k: MassSite, e: Edge, c: number, y: number, w: number, o: number) {
  const rx = w * 0.4, ry = w * 0.27, n = k.lod ? 8 : 18, ca = Math.cos(0.1), sa = Math.sin(0.1);
  const P = (a: number, g: number, d: number): P3 => { const u = Math.cos(a) * (rx - g), v = Math.sin(a) * (ry - g); return at(e, c + u * ca - v * sa, y + u * sa + v * ca, d); };
  const arcs = (g0: number, g1: number, d: number, grow: number) => {
    for (const mid of [Math.PI / 2, (3 * Math.PI) / 2]) {
      const half = 1.12 + grow, A = (i: number) => mid - half + (2 * half * i) / n;
      for (let i = 0; i < n; i++) k.m.faceTo([P(A(i), g0, d), P(A(i + 1), g0, d), P(A(i + 1), g1, d), P(A(i), g1, d)], e.nx, 0, e.nz);
    }
  };
  k.m.paint(NAVY); arcs(-0.05, 0.17, o, 0.04);
  k.m.paint(WHITE); arcs(0.01, 0.11, o + 0.02, 0);
  if (k.lod) return;
  const word = (ds: number, dy: number, d: number, fg: number, lit: boolean, layers: number) =>
    k.signs.push({ text: "Culver's", p: at(e, c + ds, y + dy, o + d), nx: e.nx, nz: e.nz, w, h: w * 0.42, fg, bg: NAVY.c, serif: false, lit, font: 'script', bare: { depth: 0.08, layers, markColor: fg, shadow: NAVY.c } });
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; word(Math.cos(a) * 0.055, Math.sin(a) * 0.055 - 0.01, 0.05, NAVY.c, false, 0); }
  word(0, 0, 0.16, 0xffffff, true, 3);
}

function bay(k: MassSite, e: Edge, stone: Surf, front: boolean) {
  const m = k.m, b = k.model.base, L = e.len, c = L / 2, hw = 0.7, y0 = b + 1.05, y1 = b + 2.45;
  crown(k, e, front ? -0.18 : 0, front ? L + 0.18 : L, k.top, 0, front);
  if (!front) {
    if (!k.lod) block(m.paint(TAUPE), e, 0, L, b + BASE - 0.08, b + BASE + 0.03, 0.1, 4);
    return;
  }
  if (!k.lod) for (const [s0, s1] of [[-0.12, 0.4], [L - 0.4, L + 0.12]]) {
    block(m.paint(stone), e, s0, s1, b - 0.6, b + SPLIT - 0.08, 0.12, 3);
    block(m.paint(TAUPE), e, s0, s1, b + SPLIT - 0.1, k.top - 0.5, 0.1, 3);
  }
  m.paint(TAUPE).ebox(e, c - 1.1, c + 1.1, b + 2.75, b + 3.0, 0, 0.8);
  if (k.lod) return;
  m.paint(ALU);
  block(m, e, c - hw - 0.08, c + hw + 0.08, y0 - 0.08, y0, 0.2);
  block(m, e, c - hw - 0.06, c - hw, y0, y1, 0.09, 3); block(m, e, c + hw, c + hw + 0.06, y0, y1, 0.09, 3);
  block(m, e, c - hw - 0.06, c + hw + 0.06, y1, y1 + 0.06, 0.09, 2);
  m.paint(LAMP).faceTo([at(e, c - 0.5, b + 2.74, 0.35), at(e, c + 0.5, b + 2.74, 0.35), at(e, c + 0.5, b + 2.74, 0.55), at(e, c - 0.5, b + 2.74, 0.55)], 0, -1, 0);
}

const glassW = (clear: number) => Math.min(2.7, Math.round((clear - 0.9) * 10) / 10);

export default {
  id: 'osm:way/1272409467',
  keepCorrections: true,
  style(st, { side }) { if (side) delete st.second; },
  arrange(city, model) {
    const d = model.detail![0], kinds = new Map<string, [Win, number]>();
    const glaze = (w: Wall, c: number, width: number, lo: number, hi: number, cols: number) => {
      const fit = fitOf(w), key = `${width}|${hi}`, h = hi - lo;
      let kind = kinds.get(key);
      if (!kind) {
        const win: Win = { ...d.style.win, mode: MODE.punched, w: width, h, sill: 0, floorH: h, cols, rows: 1, group: 1, trimBits: 0, frame: ALU.c, base: model.base };
        kinds.set(key, (kind = [win, city.addStyle(win)]));
      }
      const a = c - width / 2, y0 = model.base + lo, y1 = model.base + hi;
      fit.cuts.push({ s0: a, s1: a + width, y0, y1 });
      fit.panels.push({ src: {}, index: fit.panels.length, s0: a, s1: a + width, y0, y1, wall: w.style.wall, depth: 0, win: kind[0], id: kind[1], rows: 1, n: 1, bw: width, a, base: y0, pattern: 'punched', blank: false });
    };
    for (const w of d.walls) {
      if (w.taken.length) continue;
      for (const r of w.runs) r.street = true;
      if (isBay(w.e)) { glaze(w, w.e.len / 2, 1.4, 1.05, 2.45, 2); continue; }
      const p = planOf(w);
      if (p) for (const [c, kind, clear] of spans(w.e.len, p).B) if (kind === 'shade') glaze(w, c, glassW(clear), BASE + 0.08, AB + 0.1, 2);
    }
  },
  draw(k) {
    if (k.index !== 0 || k.lod === 2) return;
    const m = k.m, b = k.model.base, t = k.top;
    for (const w of k.detail.walls) {
      if (w.taken.length || w.e.nz > 0.9) continue;
      const e = w.e, stone = w.style.plinth;
      if (isBay(e)) { bay(k, e, stone, true); continue; }
      if (isReturn(e)) { bay(k, e, stone, false); continue; }
      const p = planOf(w);
      if (!p) continue;
      const { P, B } = spans(e.len, p);
      if (p.mid) {
        crown(k, e, 0, P[1] + 0.1, t, 0, false); crown(k, e, P[2] + PW - 0.1, e.len, t, 0, false);
        raised(k, e, P[1], P[2] + PW, w.style.wall);
      } else crown(k, e, 0, e.len, t, 0, false);
      P.forEach((s, i) => pier(k, e, s, stone, p.mid && (i === 1 || i === 2) ? t + RISE : t, p.mid && (i === 1 || i === 2) ? 0.28 : PD));
      if (!k.lod) block(m.paint(TAUPE), e, 0, e.len, b + BASE - 0.08, b + BASE + 0.03, 0.1, 4);
      for (const [c, kind, clear] of B) {
        if (kind === 'shade') awning(k, e, c, Math.min(glassW(clear) + 0.4, clear - 0.2));
        if (kind === 'sign') { awning(k, e, c, 3.3, 2.5, 4.7, false); logo(k, e, c, b + 6.0, 3.5, 0.18); }
        if (k.lod || kind === 'shade') continue;
        m.paint(JOINT);
        for (const y of kind === 'plain' ? [2.9, 5.0] : []) m.wall(e, c - clear / 2, c + clear / 2, b + y, b + y + 0.04, 0, 0, 0.012);
      }
    }
  },
} satisfies Site;
