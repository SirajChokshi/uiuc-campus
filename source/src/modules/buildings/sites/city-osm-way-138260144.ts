
import { MODE, SURF, TRIM, at, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type Site, type Surf, type Wall, type Win } from './_api.ts';

const FRAME = 0xcfc2a4, DEEP = 0.12;
const GLASS: Partial<Win> = { frame: FRAME, frameW: 0.07, glass: 0x4a5e6a, trim: 0xd2c6aa, recess: DEEP, deep: true };
type Fit = NonNullable<Wall['fit']>;
type Panel = Fit['panels'][number];
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const surf = (s: number, c: number): Surf => ({ s, c });

class Plan {
  private ids = new Map<string, number>();
  private n = 0;
  city: City; model: Model;
  constructor(city: City, model: Model) { this.city = city; this.model = model; }
  lights(w: Wall, s0: number, s1: number, y: number, n: number, rows: number, win: Partial<Win>, wall: Surf = w.style.wall, depth = 0) {
    const bw = (s1 - s0) / n, cont = win.mode === MODE.curtain || win.mode === MODE.ribbon;
    const like = w.style.win;
    const full: Win = {
      ...like, deep: undefined, splay: undefined, slab: undefined, keep: undefined,
      mode: MODE.punched, floorH: 4, w: bw - 0.4, h: 2, sill: 0.8, recess: 0.18, cols: 1, rows: 1, trim: 0xcfc8b8, trimBits: 0, frame: 0xc8c8c4, frameW: 0.06,
      band: 0, glass: 0x3f5560, group: 1, shutter: 0x333333, accent: 0x4a4d50, lift: 0, uneven: 0, fit: 1, barred: true, base: this.model.base,
      ...GLASS, ...win,
    };
    if (cont && (full.lift ?? 0) > -1.5) full.w = bw;
    const key = JSON.stringify(full);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(full)));
    const f = fitOf(w), y1 = y + rows * full.floorH;
    f.cuts.push({ s0, s1, y0: y, y1 });
    const p: Panel = { src: {}, index: this.n++, s0, s1, y0: y, y1, wall, depth, win: full, id, rows, n, bw, a: s0, base: y, pattern: cont ? 'curtain' : 'punched', blank: false };
    f.panels.push(p);
    return p;
  }
  one(w: Wall, s0: number, s1: number, y0: number, y1: number, win: Partial<Win> = {}, wall?: Surf, pad = 0.1, depth = 0) {
    this.lights(w, s0 - pad, s1 + pad, y0 - pad, 1, 1, { floorH: y1 - y0 + 2 * pad, w: s1 - s0, h: y1 - y0, sill: pad, ...win }, wall, depth);
  }
}

const PIER = surf(SURF.brick, 0xbc5e4c), STONE = surf(SURF.plain, 0xd8d2c4), BAR = surf(SURF.plain, FRAME);
const HEAD = 7.4, UPPER = 4.7, LOWER = 0.95, FULL = 3.35, SLIT = 2.7, GRID = 3.2, PANEL = 0.62;
const BAND = HEAD - 0.78, THICK = 0.085, OUT = 0.3, HALF = 0.42, SIDE = 0.62;
const SIGNS: [number, number, number][] = [[-995, 1700.3, 2.2], [-997.9, 1702.5, 2.0]];

type Kind = 'n' | 'f' | 'g';
interface Bay { s0: number; s1: number; kind: Kind; plaque: boolean; door?: Door }
interface Light { s0: number; s1: number; y0: number; y1: number;   bar?: number }

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const off = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
const signed = (e: Edge, p: number, q: number) => SIGNS.some(([x, z, h]) => Math.abs(off(e, x, z)) < 1 && along(e, x, z) + h > p && along(e, x, z) - h < q);

function layout(e: Edge, d?: Door): [number[], string] {
  const L = e.len, even = (k: string): [number[], string] => [Array.from({ length: k.length + 1 }, (_, i) => (L * i) / k.length), k];
  if (L > 50) return even('nnnffnnn');
  if (d && L < 14) return [[0, Math.max(0, d.s - 2.9), L], 'ng'];
  if (d && L > 28) {
    const end = d.s * 2, r = (L - end) / 3;
    return [[0, end, end + r, end + 2 * r, L], 'gngn'];
  }
  if (Math.abs(e.nz) > 0.9) return even('ngn');
  return even(e.nx > 0 ? 'nff' : 'ffn');
}

function baysOf(model: Model, w: Wall): Bay[] {
  const e = w.e;
  if (e.len < 6) return [];
  const doors = model.doors!.filter((o) => o.wall === w);
  const [cuts, kinds] = layout(e, doors[0]);
  return [...kinds].map((c, i) => {
    const s0 = cuts[i], s1 = cuts[i + 1], door = doors.find((o) => o.s > s0 && o.s < s1);
    return { s0, s1, door, kind: door ? 'g' : (c as Kind), plaque: c === 'n' && (i === 0 || i === kinds.length - 1) && e.len > 14 };
  });
}

const pair = (b: Bay): [number, number] => [b.s0 + HALF, b.s1 - HALF];
const span = (b: Bay): [number, number] => [b.s0 + HALF + 0.14, b.s1 - HALF - 0.14];
const wideW = (bw: number) => Math.min(2.45, bw - 0.85);
const SLIT_W = 0.9, PLINTH = LOWER - 0.1, SPLIT = 4.3, CAP = HEAD + 0.1;

function lightsOf(e: Edge, b: Bay): Light[] {
  const [a, c] = pair(b), bw = (c - a) / 2, ww = wideW(bw), out: Light[] = [];
  for (let i = 0; i < 2; i++) {
    const m = a + bw * (i + 0.5), s0 = m - ww / 2, s1 = m + ww / 2, bar = i ? s0 + SIDE : s1 - SIDE;
    out.push({ s0, s1, y0: UPPER, y1: HEAD, bar });
    if (b.kind === 'f') { if (!signed(e, s0, s1)) out.push({ s0, s1, y0: LOWER, y1: FULL, bar }); }
    else if (!signed(e, m - SLIT_W / 2, m + SLIT_W / 2)) out.push({ s0: m - SLIT_W / 2, s1: m + SLIT_W / 2, y0: LOWER, y1: SLIT });
  }
  return out;
}

function doorGlass(e: Edge, b: Bay, B: number): [number, number, number, number][] {
  const o = b.door!, [a, c] = span(b), l = o.s - o.w / 2 - 0.12, r = o.s + o.w / 2 + 0.12;
  const top = o.ground + o.rise + o.h + 0.12 - B, foot = o.w > 1.5 ? o.ground + o.rise + 0.1 - B : LOWER;
  const out: [number, number, number, number][] = [];
  for (const [p, q] of [[a, l], [r, c]]) if (q - p > 0.5 && !signed(e, p, q)) out.push([p, q, foot, GRID]);
  if (GRID - top > 0.25) out.push([l + 0.04, r - 0.04, top + 0.04, GRID]);
  return out;
}

function arrange(city: City, model: Model) {
  const P = new Plan(city, model), B = model.base, lo = B + PLINTH, mid = B + SPLIT, hi = B + CAP;
  const upper = (win: Partial<Win>) => ({ floorH: CAP - SPLIT, h: HEAD - UPPER, sill: UPPER - SPLIT, trimBits: TRIM.sill, ...win });
  const lower = (head: number, win: Partial<Win>) => ({ floorH: SPLIT - PLINTH, h: head - LOWER, sill: LOWER - PLINTH, ...win });
  for (const w of model.detail![0].walls) {
    const bays = baysOf(model, w), e = w.e, L = e.len;
    if (!bays.length) continue;
    const f = fitOf(w), up: Panel[] = [], down: Panel[] = [];
    for (const b of bays) {
      const [a, c] = pair(b), bw = (c - a) / 2;
      if (b.kind === 'g') {
        const [p, q] = span(b), cols = Math.max(3, Math.round((q - p) / 1.55));
        up.push(P.lights(w, a, c, mid, 1, 1, upper({ w: q - p, cols })));
        if (b.door) for (const [l, r, y0, y1] of doorGlass(e, b, B)) {
          const tall = y1 - y0 > 1.5;
          P.one(w, l, r, B + y0, B + y1, { cols: Math.max(1, Math.round((r - l) / (tall ? 1.55 : 1.1))), rows: tall ? 3 : 1 }, undefined, 0.02);
        } else down.push(P.lights(w, a, c, lo, 1, 1, lower(GRID, { w: q - p, cols, trimBits: TRIM.transom })));
        continue;
      }
      up.push(P.lights(w, a, c, mid, 2, 1, upper({ w: wideW(bw) })));
      const low = lightsOf(e, b).filter((l) => l.y0 === LOWER);
      const win = b.kind === 'f' ? lower(FULL, { w: wideW(bw), trimBits: TRIM.transom }) : lower(SLIT, { w: SLIT_W });
      if (low.length === 2) down.push(P.lights(w, a, c, lo, 2, 1, win));
      else for (const l of low) { const m = (l.s0 + l.s1) / 2; down.push(P.lights(w, m - bw / 2, m + bw / 2, lo, 1, 1, win)); }
    }
    const join = (run: Panel[], from: number, to: number) => run.forEach((p, i) => {
      const cut = f.cuts.find((k) => k.s0 === p.s0 && k.s1 === p.s1 && k.y0 === p.y0)!;
      if (!i) cut.s0 = p.s0 = from;
      cut.s1 = p.s1 = run[i + 1]?.a ?? to;
    });
    join(up, 0, L);
    const base: Fit['cuts'] = [{ s0: 0, s1: L, y0: hi, y1: hi + 20, coat: PIER }];
    let from = 0;
    for (const b of [...bays.filter((b) => b.door), { s0: L, s1: L }]) {
      if (b.s0 > from + 0.01) {
        join(down.filter((p) => p.a >= from && p.a < b.s0), from, b.s0);
        base.push({ s0: from, s1: b.s0, y0: B - 3, y1: lo, coat: PIER });
      }
      from = b.s1;
    }
    f.cuts.unshift(...base);
  }
}

function member(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = true) {
  m.wall(e, s0, s1, y0, y1, 0, 0, o1);
  if (!sides) return;
  const P = (s: number, y: number, o: number) => at(e, s, y, o);
  if (s1 - s0 > y1 - y0) {
    m.faceTo([P(s0, y1, o0), P(s1, y1, o0), P(s1, y1, o1), P(s0, y1, o1)], 0, 1, 0);
    m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1)], 0, -1, 0);
  } else {
    m.faceTo([P(s0, y0, o0), P(s0, y1, o0), P(s0, y1, o1), P(s0, y0, o1)], -e.tx, 0, -e.tz);
    m.faceTo([P(s1, y0, o0), P(s1, y1, o0), P(s1, y1, o1), P(s1, y0, o1)], e.tx, 0, e.tz);
  }
}

const PROBE = { mode: MODE.punched, recess: DEEP, deep: true } as Win;

function dress(k: MassSite, w: Wall, prev: Wall, next: Wall) {
  const m = k.m, e = w.e, B = k.model.base, top = k.mass.y1, L = e.len, bays = baysOf(k.model, w);
  const convex = (p: Edge, q: Edge) => p.tx * q.tz - p.tz * q.tx < 0;
  const x0 = convex(prev.e, e) ? -OUT : 0, x1 = L + (convex(e, next.e) ? OUT : 0);
  const piers: [number, number][] = bays.length ? [[x0, HALF], ...bays.slice(1).map((b): [number, number] => [b.s0 - HALF, b.s0 + HALF]), [L - HALF, x1]] : [[x0, x1]];
  if (k.lod === 2) {
    if (!bays.length) m.paint(PIER).wall(e, 0, L, B - 1, top, 0, 0, 0.15);
    return;
  }
  const near = k.lod === 0;
  const carved = !!m.facade?.carves(PROBE);
  const g = carved ? -DEEP : 0, f = carved ? -DEEP + 0.05 : near ? 0.025 : 0.06, t = near ? 0.04 : 0.06;
  const post = (s: number, y0: number, y1: number) => member(m, e, s - t, s + t, B + y0, B + y1, g, f, carved);
  const rail = (a: number, c: number, y: number) => member(m, e, a, c, B + y - t, B + y + t, g, f, carved);

  m.paint(PIER).relief(e, x0, x1, B + HEAD, top, OUT);
  for (const [a, c] of piers) {
    m.paint(PIER).relief(e, a, c, B - 1.2, B + HEAD, OUT, !near);
    m.paint(STONE);
    if (near) m.ebox(e, a - 0.012, c + 0.012, B + BAND - THICK, B + BAND + THICK, 0, OUT + 0.012);
    else m.wall(e, a, c, B + BAND - THICK, B + BAND + THICK, 0, 0, OUT + 0.04);
  }
  for (const b of bays) {
    const [a, c] = pair(b);
    const ups: [number, number][] = b.kind === 'g' ? [span(b)] : lightsOf(e, b).filter((l) => l.y0 === UPPER).map((l) => [l.s0, l.s1]);
    m.paint(STONE);
    if (carved) {
      let s = a;
      for (const [p, q] of ups) {
        if (p > s) m.wall(e, s, p, B + BAND - THICK, B + BAND + THICK, 0, 0, 0.012);
        member(m, e, p, q, B + BAND - THICK, B + BAND + THICK, g, f + 0.008);
        s = q;
      }
      if (c > s) m.wall(e, s, c, B + BAND - THICK, B + BAND + THICK, 0, 0, 0.012);
    } else m.wall(e, a, c, B + BAND - THICK, B + BAND + THICK, 0, 0, f + 0.015);

    const low = b.kind === 'g' ? [] : lightsOf(e, b);
    const course = b.kind === 'g' ? !b.door : low.some((l) => l.y0 === LOWER);
    if (course) {
      if (near) m.relief(e, a, c, B + LOWER - 0.13, B + LOWER, 0.05); else m.wall(e, a, c, B + LOWER - 0.15, B + LOWER, 0, 0, 0.05);
    }
    if (b.plaque && course && near) {
      const s = (a + c) / 2;
      m.relief(e, s - 0.28, s + 0.28, B + 3.35, B + 3.9, 0.02);
    }
    if (b.kind === 'g') {
      const [p, q] = span(b);
      m.paint(STONE).relief(e, p, q, B + GRID, B + GRID + PANEL, 0.04, !near);
      m.paint(BAR);
      rail(p, q, UPPER + 0.72);
      if (!b.door) rail(p, q, LOWER + 0.85);
      else if (b.door.w <= 1.5) for (const [l, r, y0] of doorGlass(e, b, B)) if (y0 === LOWER) m.paint(STONE).relief(e, l, r, B + LOWER - 0.15, B + LOWER, 0.06, !near);
    } else {
      m.paint(BAR);
      for (const l of low) if (l.bar !== undefined) post(l.bar, l.y0, l.y1);
    }
  }
}

function roof(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  if (k.lod === 2) { m.paint(surf(SURF.plain, 0xa6a8a6)).box(-1007.3, y, 1693.5, 6.5, 2.3, 12); m.box(-974.8, y, 1672.5, 6.5, 2.3, 12); return; }
  const unit = (x: number, z: number, sx: number, sz: number, h: number) => {
    m.paint(surf(SURF.plain, 0xb4b6b4)).box(x, y, z, sx, h, sz);
    if (k.lod === 0) { m.paint(surf(SURF.louver, 0x8d9090)).box(x, y + 0.4, z, sx + 0.04, h * 0.45, sz * 0.6, 1, 0, 3); m.paint(surf(SURF.plain, 0x55585a)).cyl(x, y + h, z, 0.6, 0.6, 0.12, 8); }
  };
  m.paint(surf(SURF.membrane, 0x4c4d4f));
  m.box(-1007.3, y, 1693.5, 7.5, 0.05, 14); m.box(-974.8, y, 1672.5, 8, 0.05, 14);
  unit(-1009.3, 1691, 2.4, 8, 2.2); unit(-1005.2, 1695.5, 3, 8, 2.4);
  unit(-976.8, 1670.5, 3, 8, 2.4); unit(-972.6, 1674.5, 2.6, 8, 2.2);
  for (const z of [1676.5, 1683.5, 1690.5]) {
    m.paint(surf(SURF.plain, 0x8a8c8c)).box(-992, y, z, 7.4, 0.4, 1.9);
    m.paint(surf(SURF.glass, 0x55656c)).box(-992, y + 0.4, z, 7, 0.25, 1.5);
  }
  if (k.lod === 0) { unit(-969.5, 1659, 2, 5, 1.4); unit(-980.5, 1655, 1.4, 3, 1.2); }
}

export default {
  id: 'osm:way/138260144',
  style(st) { st.cornice = 0; st.bands = false; st.plinthH = 0; st.trimGiven = false; },
  arrange,
  draw(k) {
    const ws = k.detail.walls, n = ws.length;
    ws.forEach((w, i) => dress(k, w, ws[(i + n - 1) % n], ws[(i + 1) % n]));
    roof(k);
  },
} satisfies Site;
