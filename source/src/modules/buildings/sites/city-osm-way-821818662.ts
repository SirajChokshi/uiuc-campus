import { MODE, SURF, at, pt2, type City, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const GLASS: Partial<Win> = { frame: 0xd9dcdc, frameW: 0.08, glass: 0x4d5d65, trim: 0xc6c8c8, recess: 0.12 };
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
  coat(w: Wall, s0: number, s1: number, y0: number, y1: number, coat: Surf) {
    const f = fitOf(w);
    f.cuts.push({ s0, s1, y0, y1, coat, blank: true });
    f.panels.push({ src: {}, index: this.n++, s0, s1, y0, y1, wall: coat, depth: 0, id: 0, rows: 0, n: 0, bw: 0, a: s0, base: y0, pattern: 'none', blank: true });
  }
}


const RIB = surf(SURF.siding, 0xcfd2d3), MAROON = surf(SURF.plain, 0x6e3030), WHITE = surf(SURF.plain, 0xe6e8e8), JOINT = surf(SURF.plain, 0x9c9078);
const ALU = surf(SURF.plain, 0xc4c8ca), UNDER = surf(SURF.plain, 0x5a2224), APRON = surf(SURF.concrete, 0xb3aea4), LAMP = surf(SURF.lamp, 0xffe6c0);
const isBay = (w: Wall) => w.e.nz > 0.9 && w.e.a[1] < 1795;
const isBlock = (w: Wall) => w.e.nz > 0.9 && w.e.a[1] >= 1795;
const W0 = 1.05, W1 = 2.75;
const ENTRY: Partial<Win> = { frame: ALU.c };

function bay(w: Wall, o: Door) {
  const L = w.e.len, left = o.s < L / 2;
  return { g0: left ? L - 4.6 : 0.3, g1: left ? L - 0.3 : 4.6, e0: left ? 0.35 : L - 3.05, e1: left ? 3.05 : L - 0.35 };
}
const band = (w: Wall): [number, number] => { const h = Math.min(3.1, w.e.len / 2 - 0.8); return [w.e.len / 2 - h, w.e.len / 2 + h]; };

function arrange(city: City, model: Model) {
  const P = new Plan(city, model), B = model.base, q = model.masses[0];
  for (const w of model.detail![0].walls) {
    if (isBay(w)) {
      const o = model.doors!.find((d) => d.wall === w);
      if (!o) continue;
      o.kind = 'garage'; o.color = ALU.c; o.ground += o.rise; o.rise = 0;
      const b = bay(w, o), y = o.ground;
      P.coat(w, 0, w.e.len, -1e4, q.y1 + 0.3, RIB);
      P.one(w, b.g0, b.g1, y + 0.05, y + 4.3, { cols: 4, rows: 7, frameW: 0.1, glass: 0x6f8288 }, RIB, 0.03);
    } else if (isBlock(w)) {
      const [a, c] = band(w), t = (c - a) / 3;
      P.coat(w, a + t, c - t, B + W0, B + W1, MAROON);
      for (const s of [a, c - t]) P.one(w, s + 0.03, s + t - 0.03, B + W0 + 0.03, B + W1 - 0.03, { cols: 2, frame: 0x6e2a2c, frameW: 0.07, glass: 0x45535b }, MAROON, 0.03);
    }
  }
}

const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);

function canopy(k: MassSite, e: Edge, y: number) {
  const m = k.m, L = e.len, D = 4.0, a = 0.05, b = L - 0.05, t = 0.2;
  m.paint(MAROON);
  if (k.lod > 0) { m.ebox(e, a, b, y, y + t, 0, D); return; }
  m.ebox(e, a, b, y, y + t, D - 0.14, D);
  m.ebox(e, a, a + 0.14, y, y + t, 0, D - 0.14); m.ebox(e, b - 0.14, b, y, y + t, 0, D - 0.14);
  m.ebox(e, a + 0.14, b - 0.14, y + 0.12, y + 0.18, 0, D - 0.14, 0);
  m.paint(UNDER);
  flat(k, e, a + 0.14, b - 0.14, y + 0.115, 0, D - 0.14, -1);
  for (let i = 1; i < 8; i++) { const s = a + ((b - a) * i) / 8; m.ebox(e, s - 0.04, s + 0.04, y + 0.02, y + 0.12, 0, D - 0.14, 2); }
  m.ebox(e, a + 0.14, b - 0.14, y + 0.03, y + 0.12, 1.9, 2.0, 2);
  m.paint(MAROON);
  for (const s of [0.25, L / 2, L - 0.25]) {
    m.beam(at(e, s, y + t, D - 0.15), at(e, s, y + 1.9, 0.02), 0.045);
    m.ebox(e, s - 0.1, s + 0.1, y + 1.78, y + 2.02, 0, 0.08);
    m.ebox(e, s - 0.06, s + 0.06, y + t, y + t + 0.08, D - 0.22, D - 0.08, 1);
  }
  m.paint(LAMP);
  for (const s of [2.5, L - 2.5]) flat(k, e, s - 0.2, s + 0.2, y + 0.1, 1.2, 1.6, -1);
}

function entry(k: MassSite, w: Wall, o: Door, e0: number, e1: number) {
  const m = k.m, e = w.e, y = o.ground, a = o.s - o.w / 2, b = o.s + o.w / 2, head = y + o.h, top = head + 0.5, f = 0.06;
  const win = { ...w.style.win, ...ENTRY } as Win;
  const panes: [number, number, number, number][] = [[a, b, head + f, top - f]];
  if (a - e0 > 0.3) panes.push([e0 + f, a - f, y + 0.12, top - f]);
  if (e1 - b > 0.3) panes.push([b + f, e1 - f, y + 0.12, top - f]);
  const l = Math.min(a - f, ...panes.map((p) => p[0] - f)), r = Math.max(b + f, ...panes.map((p) => p[1] + f));
  for (const [s0, s1, y0, y1] of panes) k.pane(e, s0, s1, y0, y1, 0.1, win, MODE.punched);
  m.paint(ALU);
  const bar = (s0: number, s1: number, y0: number, y1: number) => (k.lod ? m.wall(e, s0, s1, y0, y1, 0, 0, 0.12) : m.ebox(e, s0, s1, y0, y1, 0, 0.13));
  bar(l, r, top - f, top);
  bar(a, b, head, head + f);
  for (const s of new Set([l, r - f, a - f, b])) bar(s, s + f, y - 0.1, top - f);
  if (k.lod) return;
  for (const [s0, s1, y0] of panes.slice(1)) { bar(s0, s1, y - 0.1, y0); bar(s0, s1, head, head + f); }
  for (const [s0, s1, y0, y1] of [[a, a + 0.08, y, head], [b - 0.08, b, y, head], [a, b, y - 0.1, y + 0.2], [a, b, head - 0.08, head]]) m.wall(e, s0, s1, y0, y1, 0, 0, 0.115);
  m.paint(surf(SURF.plain, 0x8e9294)).ebox(e, b - 0.16, b - 0.13, y + 0.8, y + 1.4, 0.11, 0.18);
}

function apron(k: MassSite, e: Edge, y: number) {
  const D = 6.4, n = k.lod ? 1 : 4;
  const P = (s: number, o: number, d = 0): P3 => { const [x, z] = pt2(e, s, o); return [x, Math.max(k.groundY(x, z) + 0.06, o ? -1e9 : y + 0.02) + d, z]; };
  k.m.paint(APRON);
  for (let i = 0; i < n; i++) {
    const s0 = (e.len * i) / n, s1 = (e.len * (i + 1)) / n;
    k.m.faceTo([P(s0, 0), P(s1, 0), P(s1, D), P(s0, D)], 0, 1, 0);
  }
  if (k.lod) return;
  for (const [s, dir] of [[0, -1], [e.len, 1]]) k.m.faceTo([P(s, 2.4), P(s, D), P(s, D, -0.4), P(s, 2.4, -0.4)], e.tx * dir, 0, e.tz * dir);
}

function joints(k: MassSite, e: Edge, skip: [number, number][]) {
  const m = k.m, B = k.model.base, n = Math.max(1, Math.round(e.len / 4));
  m.paint(JOINT);
  for (const h of [W0 - 0.05, W1 + 0.02, 4.2, 5.6]) m.wall(e, 0, e.len, B + h, B + h + 0.04, 0, 0, 0.015);
  for (let i = 1; i < n; i++) {
    const s = (e.len * i) / n, hit = skip.some(([a, b]) => s > a - 0.1 && s < b + 0.1);
    m.wall(e, s - 0.02, s + 0.02, hit ? B + W1 + 0.06 : B - 0.5, k.top + 0.25, 0, 0, 0.015);
    if (hit) m.wall(e, s - 0.02, s + 0.02, B - 0.5, B + W0 - 0.05, 0, 0, 0.015);
  }
}

export default {
  id: 'osm:way/821818662',
  style(st) { st.cornice = 0; st.bands = false; },
  arrange,
  draw(k) {
    const m = k.m, B = k.model.base, near = k.lod === 0;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (isBay(w)) {
        const o = k.doors.find((d) => d.wall === w);
        if (!o) continue;
        const y = o.ground + o.rise, b = bay(w, o);
        canopy(k, e, y + 4.45);
        if (k.lod < 2) {
          apron(k, e, y);
          entry(k, w, o, b.e0, b.e1);
          m.paint(WHITE);
          const gw = (b.g1 - b.g0) / 4, gh = 4.25 / 7;
          for (let i = 0; i <= 4; i++) { const s = b.g0 + i * gw; if (near) m.ebox(e, s - 0.05, s + 0.05, y + 0.05, y + 4.3, -0.14, -0.04, 3); else if (i % 4) m.wall(e, s - 0.05, s + 0.05, y + 0.05, y + 4.3, 0, 0, 0.02); }
          for (let j = 0; j <= 7; j++) { const t = y + 0.05 + j * gh; if (near) m.ebox(e, b.g0, b.g1, t - 0.06, t + 0.06, -0.14, -0.05); else if (j % 7) m.wall(e, b.g0, b.g1, t - 0.05, t + 0.05, 0, 0, 0.025); }
        }
        continue;
      }
      if (k.lod === 2) continue;
      m.paint(w.style.wall).ebox(e, 0, e.len, k.top - 0.3, k.top + 0.3, -0.35, 0.06, 0);
      if (!near) continue;
      m.paint(surf(SURF.plain, 0xcfc6b2)).ebox(e, -0.02, e.len + 0.02, k.top + 0.26, k.top + 0.34, -0.38, 0.09, 1);
      if (isBlock(w)) {
        const c = e.len / 2;
        joints(k, e, [band(w)]);
        m.paint(surf(SURF.metal, 0x6a5a4c)).ebox(e, c - 0.2, c + 0.2, B + 4.0, B + 4.45, 0, 0.25);
        m.paint(surf(SURF.lamp, 0xffd9a0)); flat(k, e, c - 0.16, c + 0.16, B + 3.99, 0.03, 0.22, -1);
      } else if (e.len < 4) {
        m.paint(JOINT);
        for (const h of [W0 - 0.05, W1 + 0.02, 4.2, 5.6]) m.wall(e, 0, e.len, B + h, B + h + 0.04, 0, 0, 0.015);
      } else {
        const skip: [number, number][] = [...(w.fit?.panels ?? []).map((p): [number, number] => [p.s0, p.s1]), ...k.doors.filter((d) => d.wall === w).map((d): [number, number] => [d.s - 1.5, d.s + 1.5])];
        joints(k, e, skip);
      }
    }
  },
} satisfies Site;
