import { MODE, SURF, TRIM, type City, type Door, type Edge, type MassSite, type Model, type Site, type Surf, type Wall, type Win } from './_api.ts';

const FRAME = 0xc4c9ca;
const GLASS: Partial<Win> = { frame: FRAME, frameW: 0.07, glass: 0x3f9a78, trim: 0x7c8287, recess: 0.1, mode: MODE.curtain, lift: -2 };
type Fit = NonNullable<Wall['fit']>;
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
    f.panels.push({ src: {}, index: this.n++, s0, s1, y0: y, y1, wall, depth, win: full, id, rows, n, bw, a: s0, base: y, pattern: cont ? 'curtain' : 'punched', blank: false });
  }
  one(w: Wall, s0: number, s1: number, y0: number, y1: number, win: Partial<Win> = {}, wall?: Surf, pad = 0.1, depth = 0) {
    this.lights(w, s0 - pad, s1 + pad, y0 - pad, 1, 1, { floorH: y1 - y0 + 2 * pad, w: s1 - s0, h: y1 - y0, sill: pad, ...win }, wall, depth);
  }
}
function align(model: Model) {
  for (const d of model.detail!) for (const w of d.walls) {
    const f = w.fit;
    if (!f?.cuts.length) continue;
    const y0 = Math.min(...f.cuts.map((c) => c.y0)), y1 = Math.max(...f.cuts.map((c) => c.y1));
    f.panels.forEach((p, i) => {
      const c = f.cuts[i];
      if (!p.win || c.s0 !== p.s0 || c.s1 !== p.s1 || c.y1 !== p.y1) return;
      if (f.cuts.some((o) => o !== c && o.s0 < c.s1 - 1e-3 && o.s1 > c.s0 + 1e-3)) return;
      c.y0 = p.y0 = y0; c.y1 = p.y1 = y1;
    });
  }
}


const GREY = surf(SURF.plain, 0x6c7277), FASCIA = surf(SURF.plain, 0x737a80), RIB = surf(SURF.plain, 0x50565b), BAR = surf(SURF.plain, 0xd6dadb);
const G0 = 0.35, G1 = 3.6, U0 = 4.7, U1 = 8.2;

interface Open { a: number; b: number; n: number; strip: boolean; door?: Door }

const role = (w: Wall) => w.i % 4;

function opens(model: Model, w: Wall): Open[] {
  const L = w.e.len, o = model.doors!.find((d) => d.wall === w), out: Open[] = [];
  const add = (a: number, b: number, n: number, strip = false) => out.push({ a, b, n, strip, door: o && o.s > a && o.s < b ? o : undefined });
  const pair = (c: number, wd = 1.7) => add(c - wd / 2, c + wd / 2, 1);
  const r = role(w), north = w.i >= 4;
  if (r === 0) {
    const c = (o?.s ?? 11.9) + (north ? 0 : 0.85), end = L - 5.6;
    add(0.6, 3.7, 2, true);
    pair((3.7 + c - 1.5) / 2);
    add(c - 1.5, c + 1.5, 2, true);
    if (north) for (const t of [0.25, 0.55, 0.85]) pair(c + 1.5 + (end - c - 1.5) * t, 1.5);
    else pair(c + 3.9);
    add(end, L - 0.12, 4, true);
  } else if (r === 1) {
    pair(11.5, 1.1); add(17, 23, 4); pair(25.3, 1.1);
  } else if (r === 2) {
    const c = Math.min(L - 3, Math.max(3, o?.s ?? L / 2)), h = north ? 2.6 : 2.1;
    add(c - h, c + h, north ? 4 : 3);
  } else {
    add(0.9, 6.9, 4); pair(9.2, 1.1); pair(13.5, 1.1); add(16, 22, 4); pair(28.5, 1.7);
  }
  return out;
}

const rowsOf = (q: Open): [number, number][] => (q.strip ? [[G0, G1], [U0, U1]] : q.n > 1 ? [[q.door ? G0 : 0.6, 3.4], [5.0, 7.8]] : [[1.15, 2.8], [5.55, 7.2]]);

function glaze(P: Plan, w: Wall, a: number, b: number, y0: number, y1: number, n: number, door?: Door) {
  const put = (p: number, q: number, lo: number, hi: number, c: number) => P.one(w, p, q, lo, hi, { cols: c, rows: 1, trimBits: hi - lo > 2 ? TRIM.transom : 0 }, undefined, 0.02);
  if (!door) { put(a, b, y0, y1, n); return; }
  const l = door.s - door.w / 2 - 0.14, r = door.s + door.w / 2 + 0.14, top = door.ground + door.rise + door.h + 0.14;
  for (const [p, q] of [[a, l], [r, b]]) if (q - p > 0.3) put(p, q, y0, y1, Math.max(1, Math.round((q - p) / 1.4)));
  if (y1 - top > 0.3) put(l + 0.04, r - 0.04, top + 0.04, y1, door.w > 1.5 ? 2 : 1);
}

function arrange(city: City, model: Model) {
  const P = new Plan(city, model), B = model.base;
  for (const w of model.detail![0].walls) for (const q of opens(model, w)) {
    const [lo, hi] = rowsOf(q);
    if (!q.door && !q.strip) {
      const fh = hi[0] - lo[0], sill = Math.min(fh - (lo[1] - lo[0]) - 0.1, lo[0]);
      P.lights(w, q.a - 0.1, q.b + 0.1, B + lo[0] - sill, 1, 2, { floorH: fh, w: q.b - q.a, h: lo[1] - lo[0], sill, cols: q.n, trimBits: q.n > 1 ? TRIM.transom : 0 });
      continue;
    }
    glaze(P, w, q.a, q.b, B + lo[0], B + lo[1], q.n, q.door);
    glaze(P, w, q.a, q.b, B + hi[0], B + hi[1], q.n);
  }
  align(model);
}

function eave(k: MassSite, e: Edge, a: number, b: number, d: number) {
  const m = k.m, y = k.mass.y1 - 0.4;
  if (k.lod === 2) { m.paint(FASCIA).wall(e, a, b, y, y + 0.75, 0, 0, Math.min(d, 0.4)); return; }
  m.paint(FASCIA).ebox(e, a, b, y, y + 0.75, -0.35, d);
  m.paint(RIB);
  for (const t of k.lod ? [0.37] : [0.16, 0.37, 0.58]) m.wall(e, a, b, y + t, y + t + 0.05, 0, 0, d + 0.015);
}

function fin(k: MassSite, e: Edge) {
  k.m.paint(k.detail.style.wall).ebox(e, 0, 0.45, k.model.base - 1.2, k.mass.y1 + 0.45, -0.1, 0.85, 1);
}

function dress(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, L = e.len, B = k.model.base, r = role(w), far = k.lod === 2;
  const brick = k.detail.style.wall;
  if (r === 0) {
    fin(k, e);
    if (!far) m.paint(GREY).wall(e, 0.45, L, B + U1, k.mass.y1, 0, 0, 0.02);
    eave(k, e, 0.45, L + 0.5, 0.75);
  } else if (r === 1) {
    m.paint(brick).ebox(e, 0, 9.5, B + 8.3, k.mass.y1 + 0.5, -0.35, 0.12, 1);
    if (!far) m.paint(GREY).wall(e, 9.5, L, B + U1, k.mass.y1, 0, 0, 0.02);
    eave(k, e, 9.5, L, 0.3);
  } else if (r === 2) {
    if (!far) m.paint(GREY).wall(e, 0, L + 0.3, B + U1, k.mass.y1, 0, 0, 0.02);
    eave(k, e, 0, L + 0.3, 0.3);
  } else {
    m.paint(brick).ebox(e, L - 9.5, L, B + 8.3, k.mass.y1 + 0.5, -0.35, 0.12, 1);
    if (!far) m.paint(GREY).wall(e, 0, L - 9.5, B + U1, k.mass.y1, 0, 0, 0.02);
    eave(k, e, -0.3, L - 9.5, 0.3);
  }
  if (r === 0) { m.paint(GREY); for (const q of opens(k.model, w)) if (q.strip) m.wall(e, q.a, q.b, B + G1, B + U0, 0, 0, far ? 0.12 : 0.02); }
  if (far) return;
  m.paint(BAR);
  const o = k.lod ? 0.04 : -0.08, t = k.lod ? 0.06 : 0.04;
  for (const q of opens(k.model, w)) {
    if (q.n < 2) continue;
    const [lo, hi] = rowsOf(q);
    const bar = (a: number, b: number, y: number) => { if (b - a > 0.2) m.wall(e, a + 0.05, b - 0.05, y - t, y + t, 0, 0, o); };
    bar(q.a, q.b, B + hi[0] + 0.8);
    const y = q.door ? q.door.ground + q.door.rise + q.door.h + 0.14 : B + lo[0] + 0.8;
    if (q.door) { bar(q.a, q.door.s - q.door.w / 2 - 0.14, y); bar(q.door.s + q.door.w / 2 + 0.14, q.b, y); } else bar(q.a, q.b, y);
  }
  if (k.lod > 0) return;
  if (w.i === 7) {
    const s = 9.5;
    m.paint(brick);
    m.ebox(e, s - 2, s + 2, B - 1, B + 2.2, 1.5, 1.8, 1);
    for (const d of [-2, 1.7]) m.ebox(e, s + d, s + d + 0.3, B - 1, B + 2.2, 0, 1.5, 1);
  }
}

function screen(k: MassSite) {
  const m = k.m, y = k.mass.y1, x0 = -902.5, x1 = -891.5, z0 = 1777.5, z1 = 1800.5, t = 0.25, h = 2.3;
  m.paint(surf(SURF.louver, 0x8a8f93));
  m.box((x0 + x1) / 2, y, z0, x1 - x0, h, t); m.box((x0 + x1) / 2, y, z1, x1 - x0, h, t);
  m.box(x0, y, (z0 + z1) / 2, t, h, z1 - z0); m.box(x1, y, (z0 + z1) / 2, t, h, z1 - z0);
  if (k.lod === 2) return;
  for (const x of [-900, -894]) for (const z of [1783.5, 1794.5]) {
    m.paint(surf(SURF.plain, 0x9a9c9a)).box(x, y, z, 2.8, 1.8, 6);
    if (k.lod === 0) { m.paint(surf(SURF.plain, 0x4e5153)); for (const d of [-1.5, 1.5]) m.cyl(x, y + 1.8, z + d, 0.8, 0.8, 0.1, 10); }
  }
}

export default {
  id: 'osm:way/822183130',
  style(st) { st.cornice = 0; st.bands = false; st.plinthH = 0; },
  arrange,
  draw(k) { for (const w of k.detail.walls) dress(k, w); screen(k); },
  collide(k) { for (const w of k.detail.walls) if (role(w) === 0) fin(k, w.e); },
} satisfies Site;
