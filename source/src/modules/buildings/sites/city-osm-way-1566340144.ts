import { SURF, MODE, TRIM, at, edgeAB, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win } from './_api.ts';
import type { Door, Model } from './_api.ts';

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

type Q = [number, number, number];
function ownSteps(model: Model) {
  for (const o of model.doors ?? []) if (o.main) {
    const e = o.wall.e, p = at(e, o.s, 0, 1);
    (model.terraces ??= []).push({ at: [p[0], p[2]], tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5 });
  }
}
const along = (e: Edge, o: Door) => { const p = at(o.wall.e, o.s, 0); return (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz; };
const mainDoor = (k: MassSite) => k.model.doors?.find((o) => o.main);

function flight(k: MassSite, e: Edge, a: number, b: number, g: number, y: number, from: number, surf: Surf) {
  const n = Math.max(1, Math.ceil((y - g) / 0.18)), r = (y - g) / n, t = 0.3, out = from + (n - 1) * t;
  if (k.col) { quad(k.m, e, [[a, y, from], [b, y, from], [b, g, out + t], [a, g, out + t]], 0, 1, 0); return out; }
  k.m.paint(surf);
  if (k.lod) {
    quad(k.m, e, [[a, y, from], [b, y, from], [b, g + r * 0.5, out + t * 0.5], [a, g + r * 0.5, out + t * 0.5]], 0, 1, 0.5);
    for (const [s, d] of [[a, -1], [b, 1]]) quad(k.m, e, [[s, g - 0.5, from], [s, y, from], [s, g + r * 0.5, out + t * 0.5], [s, g - 0.5, out + t * 0.5]], d, 0, 0);
  } else for (let i = 1; i < n; i++) k.m.ebox(e, a, b, g - 0.6, y - i * r, from + (i - 1) * t, from + i * t, 1);
  return out + t;
}
function rail(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, surf: Surf, y1 = y, h = 0.9) {
  const len = Math.hypot(s1 - s0, o1 - o0);
  if (len < 0.3 || k.lod === 2) return;
  const m = k.m.paint(surf), P = (f: number, dy: number): Q => [s0 + (s1 - s0) * f, y + (y1 - y) * f + dy, o0 + (o1 - o0) * f];
  const ds = -(o1 - o0) / len, dout = (s1 - s0) / len;
  const strip = (lo: number, hi: number) => { for (const d of [1, -1]) quad(m, e, [P(0, lo), P(1, lo), P(1, hi), P(0, hi)], ds * d, 0, dout * d); };
  if (k.lod) { strip(h - 0.12, h); return; }
  m.beam(at(e, ...P(0, h)), at(e, ...P(1, h)), 0.09);
  m.beam(at(e, ...P(0, 0.14)), at(e, ...P(1, 0.14)), 0.06);
  const n = Math.max(1, Math.round(len / 0.22));
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, w = 0.025 / len;
    for (const d of [1, -1]) quad(m, e, [P(f - w, 0.14), P(f + w, 0.14), P(f + w, h), P(f - w, h)], ds * d, 0, dout * d);
  }
}
function hipRoof(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, roof: Surf, hipL = true, hipR = true) {
  const m = k.m.paint(roof), i = Math.min(1.3, (b - a) / 3), l = hipL ? a + i : a, r = hipR ? b - i : b;
  quad(m, e, [[a, y, d], [b, y, d], [r, y + rise, 0], [l, y + rise, 0]], 0, 1, 0.3);
  if (hipL) quad(m, e, [[a, y, d], [l, y + rise, 0], [a, y, 0]], -0.3, 1, 0);
  if (hipR) quad(m, e, [[b, y, d], [r, y + rise, 0], [b, y, 0]], 0.3, 1, 0);
}
function cheeks(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, surf: Surf) {
  k.m.paint(surf);
  for (const [s, g] of [[a, -1], [b, 1]]) for (const f of [1, -1]) quad(k.m, e, [[s, y, d], [s, y + rise, 0], [s, y, 0]], g * f, 0, 0);
}
function pediment(k: MassSite, e: Edge, c: number, hw: number, y: number, d: number, rise: number, roof: Surf, face: Surf, trim: Surf) {
  const m = k.m;
  m.paint(face);
  quad(m, e, [[c - hw, y, d], [c + hw, y, d], [c, y + rise, d]], 0, 0, 1);
  m.paint(roof);
  for (const g of [-1, 1]) quad(m, e, [[c + g * (hw + 0.15), y - 0.1, d + 0.15], [c, y + rise + 0.05, d + 0.15], [c, y + rise + 0.05, 0], [c + g * (hw + 0.15), y - 0.1, 0]], g, 1, 0);
  if (k.lod === 0) { m.paint(trim); for (const g of [-1, 1]) m.beam(at(e, c + g * (hw + 0.1), y - 0.1, d + 0.12), at(e, c, y + rise, d + 0.12), 0.14); }
}
function post(k: MassSite, e: Edge, s: number, o: number, y0: number, y1: number, r: number, surf: Surf) {
  k.m.paint(surf).ebox(e, s - r, s + r, y0, y1, o - r, o + r, 3);
  if (k.lod === 0 && !k.col) { k.m.ebox(e, s - r - 0.04, s + r + 0.04, y0, y0 + 0.2, o - r - 0.04, o + r + 0.04, 1); k.m.ebox(e, s - r - 0.04, s + r + 0.04, y1 - 0.15, y1, o - r - 0.04, o + r + 0.04, 2); }
}
function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, surf: Surf) {
  const m = k.m.paint(surf);
  if (k.lod < 2 || k.col) { m.ebox(e, s0, s1, y0, y1, o0, o1, 1); return; }
  flat(m, e, s0, s1, y0, y1, o1);
  quad(m, e, [[s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1]], 0, 1, 0);
  for (const [s, d] of [[s0, -1], [s1, 1]]) quad(m, e, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], d, 0, 0);
}
interface Porch {
  a: number; b: number; d: number; stepsAt?: number; h?: number; rise?: number; hw?: number;
  posts: number[]; r?: number; round?: boolean;
  trim: Surf; rails?: Surf; solid?: Surf; deck?: Surf; skirt: Surf; steps?: Surf; pier?: Surf; roof?: Surf;
  gable?: [number, number, Surf]; hipL?: boolean; hipR?: boolean; open?: boolean; stairRail?: Surf;
}
function veranda(k: MassSite, e: Edge, p: Porch) {
  const o = mainDoor(k);
  if (!o) return;
  const m = k.m, st = k.detail.style, g = o.ground, y = g + o.rise, c = p.stepsAt ?? along(e, o), cy = y + (p.h ?? 2.5), hw = p.hw ?? 0.85;
  const { a, b, d } = p, po = d - 0.2, r = p.r ?? 0.1, deck = p.deck ?? { s: SURF.wood, c: 0x8a8478 }, roof = p.roof ?? st.roof;
  const out = flight(k, e, c - hw, c + hw, g, y, d, p.steps ?? { s: SURF.concrete, c: 0xa8a49c });
  if (k.col) {
    m.ebox(e, a, b, g - 0.6, y, 0, d, 1);
    for (const s of p.posts) m.ebox(e, s - r, s + r, y, cy, po - r, po + r, 3);
    return;
  }
  block(k, e, a, b, g - 0.6, y + 0.01, 0, d, p.skirt);
  if (k.lod < 2) m.paint(deck).ebox(e, a - 0.03, b + 0.03, y - 0.12, y + 0.02, 0, d + 0.03, 0);
  if (k.lod === 2) { m.paint(p.trim); for (const s of p.posts) flat(m, e, s - r, s + r, y, cy, po); }
  else for (const s of p.posts) {
    let y0 = y;
    if (p.pier) { m.paint(p.pier).ebox(e, s - 0.25, s + 0.25, y, y + 0.9, po - 0.25, po + 0.25, 1); y0 = y + 0.9; }
    if (p.round) { const q = at(e, s, 0, po); m.paint(p.trim).cyl(q[0], y0, q[2], r, r * 0.85, cy - y0, k.lod ? 5 : 10, false); }
    else post(k, e, s, po, y0, cy, r, p.trim);
  }
  const runs: [number, number, number, number][] = [[a + 0.15, po, c - hw, po], [c + hw, po, b - 0.15, po], [a + 0.15, 0, a + 0.15, po], [b - 0.15, 0, b - 0.15, po]];
  if (!p.open) for (const [s0, o0, s1, o1] of runs) {
    if (s1 < s0) continue;
    if (p.solid) { if (Math.hypot(s1 - s0, o1 - o0) > 0.3) block(k, e, s0 - 0.08, s1 + 0.08, y, y + 0.9, o0 - 0.08, o1 + 0.08, p.solid); }
    else rail(k, e, s0, o0, s1, o1, y, p.rails ?? p.trim);
  }
  if (p.stairRail) for (const s of [c - hw, c + hw]) rail(k, e, s, d, s, out - 0.1, y, p.stairRail, g + 0.1);
  if (k.lod === 2) block(k, e, a - 0.1, b + 0.1, cy, cy + 0.25, 0, d + 0.1, p.trim);
  else m.paint(p.trim).ebox(e, a - 0.1, b + 0.1, cy, cy + 0.25, 0, d + 0.1, 0);
  hipRoof(k, e, a - 0.2, b + 0.2, cy + 0.25, d + 0.2, p.rise ?? 0.6, roof, p.hipL ?? true, p.hipR ?? true);
  if (p.hipL === false) cheeks(k, e, a - 0.1, b + 0.1, cy + 0.25, d + 0.1, (p.rise ?? 0.6) - 0.03, p.trim);
  if (p.gable) pediment(k, e, c, p.gable[0], cy + 0.27, d + 0.15, p.gable[1], roof, p.gable[2], p.trim);
}

const FRONT = edgeAB([752.4, 28], [742.6, 28]);
const BRICK: Surf = { s: SURF.brick, c: 0x7c4a40 }, CONC: Surf = { s: SURF.concrete, c: 0xa39f96 }, WHITE = plain(0xf1f0ea);

function stoop(k: MassSite) {
  const o = mainDoor(k);
  if (!o) return;
  const e = FRONT, m = k.m, st = k.detail.style, g = o.ground, y = g + o.rise, a = 5.1, b = 8.5, d = 1.6, cy = y + 2.45, c = (a + b) / 2;
  flight(k, e, a + 0.25, b - 0.25, g, y, d, CONC);
  block(k, e, a, b, g - 0.6, y, 0, d, CONC);
  for (const s of [a, b]) {
    block(k, e, s - 0.25, s + 0.25, g - 0.6, y + 0.3, d - 0.5, d + 0.9, BRICK);
    if (k.lod < 2 || k.col) post(k, e, s, d - 0.2, y + 0.3, cy, 0.09, WHITE);
    else { m.paint(WHITE); flat(m, e, s - 0.1, s + 0.1, y, cy, d - 0.2); }
  }
  if (k.col) return;
  block(k, e, a - 0.15, b + 0.15, cy, cy + 0.2, 0, d, WHITE);
  pediment(k, e, c, (b - a) / 2 + 0.1, cy + 0.2, d - 0.05, 1.05, st.roof, st.wall, WHITE);
  if (k.lod === 0) {
    m.paint(WHITE);
    const z = d - 0.02, t = cy + 0.2;
    m.beam(at(e, c, t, z), at(e, c, t + 1.0, z), 0.09);
    for (const s of [-1, 1]) m.beam(at(e, c, t + 0.05, z), at(e, c + s * 0.85, t + 0.52, z), 0.08);
  }
  rail(k, e, b, 0, b, d - 0.3, y, plain(0x2e3033));
}

export default {
  id: 'osm:way/1566340144',
  keepCorrections: true,
  arrange(_c, model) { ownSteps(model); },
  collide(k) { if (k.mass.part === 0) stoop(k); },
  draw(k) {
    if (k.mass.part !== 0) return;
    stoop(k);
    const m = k.m, st = k.detail.style, b = k.model.base, eave = k.mass.y1;
    const e = edgeAB([752.4, 28], [742.6, 28]), L = e.len, c = L / 2;
    const W = plain(0xf1f0ea), win = st.win, pitch = (k.detail.roof.top - eave) / c;
    const half = (y: number) => c - (y - eave) / pitch;

    m.paint(W);
    const f0 = eave - 0.3, f1 = eave + 0.35;
    slab(k, e, -0.02, L + 0.02, f0, eave, 0.1);
    const h1 = half(f1) + 0.1;
    quad(m, e, [[0, eave, 0.1], [L, eave, 0.1], [c + h1, f1, 0.1], [c - h1, f1, 0.1]], 0, 0, 1);
    if (k.lod === 0) {
      m.ebox(e, c - h1, c + h1, f1, f1 + 0.1, 0, 0.2);
      m.paint(plain(shade(st.wall.c, 0.95)));
      for (let i = 0; i < 9; i++) {
        const s = c + (i - 4) * 0.9, w = i % 2 ? 0.15 : 0.32;
        flat(m, e, s - w, s + w, f0 + 0.2, f1 - 0.17, 0.12);
      }
    }

    const py = eave + 2.35, ph = half(py);
    m.paint(W);
    m.ebox(e, c - ph, c + ph, py - 0.22, py, 0, 0.5);
    m.paint(st.roof);
    quad(m, e, [[c - ph, py, 0.5], [c + ph, py, 0.5], [c + ph - 0.3, py + 0.3, 0], [c - ph + 0.3, py + 0.3, 0]], 0, 1, 0.6);
    if (k.lod === 2) return;
    m.paint(W);
    const vy = py + 0.55;
    const arch = (r: number, y0: number, y1: number, o: number) => {
      const p: [number, number, number][] = [[c - r, y0, o], [c + r, y0, o]];
      for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; p.push([c + Math.cos(a) * r, y1 + Math.sin(a) * r, o]); }
      quad(m, e, p, 0, 0, 1);
    };
    arch(0.36, vy - 0.1, vy + 0.65, 0.05);
    m.paint(plain(0x2a2e33));
    arch(0.22, vy, vy + 0.65, 0.08);

    light(k, e, c - 0.55, f1 + 0.3, 0.85, 1.3, win, W);
    light(k, e, c + 0.55, f1 + 0.3, 0.85, 1.3, win, W);

    const top = eave - 0.75;
    light(k, e, 1.75, top - 1.6, 0.9, 1.6, win, W);
    light(k, e, 2.85, top - 0.8, 0.8, 0.8, win, W);
    light(k, e, c, top - 0.8, 0.75, 0.8, win, W);
    light(k, e, L - 2.85, top - 0.8, 0.8, 0.8, win, W);
    light(k, e, L - 1.75, top - 1.6, 0.9, 1.6, win, W);

    const o = k.doors[0], deck = o ? o.ground + o.rise : b + 0.8;
    const g0 = deck + 0.75;
    light(k, e, 1.75, g0, 0.7, 1.6, win, W);
    light(k, e, 2.85, g0, 1.1, 1.6, win, W);
    light(k, e, 3.95, g0, 0.7, 1.6, win, W);
    if (o) {
      const ds = 752.4 - at(o.wall.e, o.s, 0)[0];
      light(k, e, ds + 1.3, deck + 1.0, 1.0, 1.1, { ...win, cols: 2, rows: 1 }, W);
    }
    light(k, e, 2.85, b + 0.2, 0.8, 0.5, win, W, 0.06, 0.06);
  },
} satisfies Site;
