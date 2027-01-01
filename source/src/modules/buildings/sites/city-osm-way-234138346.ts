import { MODE, SURF, TRIM, at, edgeAB, pt2, type City, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

type Fit = NonNullable<Wall['fit']>;
type Panel = Fit['panels'][number];
const sf = (s: number, c: number): Surf => ({ s, c });
const BROWN = sf(SURF.plain, 0x4a352c), TAN = sf(SURF.plain, 0xa8957a), DECK = sf(SURF.wood, 0x8a7560), TREAD = sf(SURF.plain, 0x5a4636), NOSE = sf(SURF.plain, 0x9c8670);
const CONC = sf(SURF.concrete, 0xa8a296), BRICK = sf(SURF.brick, 0x7c4a3a), LINING = sf(SURF.plain, 0xb5aa96), GROOVE = sf(SURF.plain, 0x9a8f7c);
const IRON = sf(SURF.plain, 0x5e4a3c), LEAF = sf(SURF.plain, 0x6a5444), GLASS = sf(SURF.glass, 0x3a464c), LAMP = sf(SURF.lamp, 0xffe2b0), UNIT = sf(SURF.plain, 0x8d9092);
const GRILL: string = '';
const NUMBER = [-363,165,-330,198,-330,198,-264,198,-264,198,-231,165,-231,165,-231,132,-231,132,-363,0,-363,0,-231,0,-165,198,-33,198,-33,198,-99,116,-99,116,-66,116,-66,116,-33,82,-33,82,-33,33,-33,33,-66,0,-66,0,-165,0,66,165,99,198,99,198,99,0,363,99,264,99,264,99,231,132,231,132,231,165,231,165,264,198,264,198,330,198,330,198,363,165,363,165,363,33,363,33,330,0,330,0,231,0];
const WH = 1.6, SILL = 0.72;

interface Group { w: Wall; s0: number; s1: number; n: number; o: number }
interface Bay { w: Wall; d: Door; s0: number; s1: number; back: number; top: number; y: number }
interface Layout { groups: Group[]; bays: Bay[]; y0: number; fh: number }
const layouts = new WeakMap<Model, Layout>();

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

function arrange(city: City, model: Model) {
  const det = model.detail![0], q = model.masses[0], like = det.style.win;
  const fh = Math.min(2.72, (q.y1 - q.y0 - 0.05) / 3), y0 = q.y0;
  const L: Layout = { groups: [], bays: [], y0, fh };
  const ids = new Map<string, [Win, number]>();
  const style = (w: number): [Win, number] => {
    const key = w.toFixed(2);
    let hit = ids.get(key);
    if (!hit) {
      const win: Win = { ...like, deep: undefined, splay: undefined, slab: undefined, keep: undefined, mode: MODE.punched, floorH: fh, w, h: WH, sill: SILL, recess: 0.1, cols: 1, rows: 1, trim: BROWN.c, trimBits: TRIM.rail, frame: 0xe2ded4, frameW: 0.06, band: 0, glass: 0x4a5660, group: 1, lift: 0, uneven: 0, fit: 1, barred: true, base: model.base };
      ids.set(key, (hit = [win, city.addStyle(win)]));
    }
    return hit;
  };
  let index = 40;
  const flat = (w: Wall, c: number, n: number, bw: number, w0: number) => {
    const [win, id] = style(w0), f = fitOf(w), s0 = c - (n * bw) / 2, s1 = c + (n * bw) / 2, y1 = y0 + 3 * fh;
    f.cuts.push({ s0, s1, y0, y1 });
    f.panels.push({ src: {}, index: index++, s0, s1, y0, y1, wall: w.style.wall, depth: 0, win, id, rows: 3, n, bw, a: s0, base: y0, pattern: 'punched', blank: false });
    L.groups.push({ w, s0, s1, n, o: 0 });
  };
  const on = (w: Wall, p: Panel, a: number, n: number, bw: number, w0: number) => {
    const [win, id] = style(w0);
    Object.assign(p, { win, id, rows: 3, n, bw, a, base: y0, pattern: 'punched', blank: false });
    L.groups.push({ w, s0: a, s1: a + n * bw, n, o: p.depth });
  };
  for (const w of det.walls) {
    const len = w.e.len, c = len / 2, ps = [...(w.fit?.panels ?? [])];
    if (len > 19) {
      for (const p of ps) {
        if (p.entered) {
          const d = model.doors!.find((o) => o.wall === w && o.seat === p.depth);
          if (!d) continue;
          const y = d.ground + d.rise;
          model.terraces = [...(model.terraces ?? []), { at: pt2(w.e, d.s, 1), tx: w.e.tx, tz: w.e.tz, hw: 0.3, hd: 0.3, top: y }];
          L.bays.push({ w, d, s0: p.s0, s1: p.s1, back: p.depth, top: p.y1, y });
        } else if (p.depth > 0) on(w, p, p.s1 < c + 0.5 ? p.s1 - 0.2 - 3.75 : p.s0 + 0.2, 3, 1.25, 1.13);
      }
      flat(w, 0.95, 1, 1.3, 1.05);
      flat(w, len - 0.95, 1, 1.3, 1.05);
    } else {
      flat(w, c, 2, 1.2, 1.0);
      flat(w, 1.15, 1, 1.4, 1.1);
      flat(w, len - 1.15, 1, 1.4, 1.1);
    }
  }
  layouts.set(model, L);
}

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) => k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const shifted = (e: Edge, o: number) => edgeAB(pt2(e, 0, o), pt2(e, e.len, o));
const gy = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function casing(k: MassSite, g: Group, y: number) {
  const bw = (g.s1 - g.s0) / g.n, gap = g.n === 3 ? 0.12 : g.n === 2 ? 0.2 : bw > 1.35 ? 0.3 : 0.25, a = g.s0 + gap / 2, b = g.s1 - gap / 2, t = 0.07, e = g.w.e, o = g.o;
  const y0 = y + SILL, y1 = y0 + WH;
  k.m.paint(BROWN);
  if (k.lod) {
    const d = o + 0.06;
    k.m.wall(e, a - t, b + t, y1, y1 + t, 0, 0, d); k.m.wall(e, a - t, b + t, y0 - t, y0, 0, 0, d);
    for (let i = 0; i <= g.n; i++) { const s = g.s0 + i * bw; k.m.wall(e, i ? s - gap / 2 : a - t, i < g.n ? s + gap / 2 : b + t, y0, y1, 0, 0, d); }
    return;
  }
  const f = o ? shifted(e, o) : e;
  k.m.relief(f, a - t, b + t, y1, y1 + t, 0.05, true);
  k.m.relief(f, a - t, b + t, y0 - t, y0, 0.07, true);
  for (let i = 0; i <= g.n; i++) { const s = g.s0 + i * bw, h = gap / 2; k.m.relief(f, i ? s - h : s + h - t, i < g.n ? s + h : s - h + t, y0, y1, 0.05, true); }
}

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  const p: P3[] = [at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)];
  k.m.faceTo(p, e.nx, 0, e.nz); k.m.faceTo(p, -e.nx, 0, -e.nz);
}

function flight(k: MassSite, e: Edge, a: number, b: number, o0: number, o1: number, y0: number, y1: number) {
  const m = k.m, n = k.lod ? 1 : 12;
  m.paint(TREAD);
  if (k.lod) { m.faceTo([at(e, a, y0, o0), at(e, b, y0, o0), at(e, b, y1, o1), at(e, a, y1, o1)], e.nx * Math.sign(o0 - o1), 1, e.nz * Math.sign(o0 - o1)); return; }
  for (let i = 0; i < n; i++) {
    const p = o0 + ((o1 - o0) * i) / n, r = o0 + ((o1 - o0) * (i + 1)) / n, y = y0 + ((y1 - y0) * (i + 1)) / n;
    m.paint(TREAD).wall(e, a, b, y - (y1 - y0) / n, y - 0.05, 0, 0, p);
    m.paint(NOSE).wall(e, a, b, y - 0.05, y, 0, 0, p);
    quad(k, e, a, b, y, Math.min(p, r), Math.max(p, r));
  }
  m.paint(TAN);
  for (const s of [a + 0.03, b - 0.03]) m.beam(at(e, s, y0, o0), at(e, s, y1 - 0.1, o1), 0.1);
}

function stair(k: MassSite, L: Layout, B: Bay) {
  const m = k.m, e = B.w.e, { s0, s1, back, top, y } = B, mid = (s0 + s1) / 2;
  const up1 = Math.max(L.y0 + L.fh, y + 2.45), up2 = Math.min(up1 + L.fh, top - 2.3);
  const g = Math.min(gy(k, e, mid, 1.2), y - 0.15), rise = y - g, n = Math.max(1, Math.ceil(rise / 0.18)), out = 0.25 + (n - 1) * 0.32;
  const fa = s0 + 0.05, fb = s0 + 1.15, front = -0.6, rear = back + 0.95;
  if (k.col) {
    quad(k, e, s0, s1, y, back, 0.25);
    m.faceTo([at(e, s0, y, 0.25), at(e, s1, y, 0.25), at(e, s1, g, out + 0.32), at(e, s0, g, out + 0.32)], 0, 1, 0);
    cheek(k, e, s0, g - 0.5, y, 0, 0.25, -1); cheek(k, e, s1, g - 0.5, y, 0, 0.25, 1);
    m.ebox(e, fa, fb, y, up1, rear, front - 0.3, 3);
    return;
  }
  if (k.lod === 2) {
    m.paint(TAN).wall(e, s0, s1, up1 - 0.25, up1 + 0.9, 0, 0, 0.02);
    return;
  }
  m.paint(CONC);
  quad(k, e, s0, s1, y, back, 0.25);
  for (let i = 0; i < (k.lod ? 1 : n); i++) {
    const t = y - (rise * i) / n;
    m.ebox(e, s0 - 0.1, s1 + 0.1, g - 0.6, t, i ? 0.25 + (i - 1) * 0.32 : 0, k.lod ? out : 0.25 + i * 0.32, 1);
  }
  m.paint(LINING); cheek(k, e, s0 + 0.02, y, top, back, 0, 1); cheek(k, e, s1 - 0.02, y, top, back, 0, -1);
  if (k.close) {
    m.paint(GROOVE);
    for (let o = back + 0.2; o < -0.05; o += 0.2) { cheek(k, e, s0 + 0.03, y, top, o, o + 0.025, 1); cheek(k, e, s1 - 0.03, y, top, o, o + 0.025, -1); }
  }
  m.paint(DECK).ebox(e, s0, s1, up1 - 0.22, up1, -1.1, 0.05);
  m.ebox(e, s0, s1, up1 - 0.22, up1, back, rear);
  m.ebox(e, s0, s1, up2 - 0.22, up2, back, rear);
  m.paint(TAN).wall(e, s0, s1, up1 - 0.24, up1 + 0.02, 0, 0, 0.07);
  flight(k, e, fa, fb, front, rear, y, up1);
  flight(k, e, fb + 0.15, s1 - 0.1, -1.1, rear, up1, up2);
  m.paint(TAN);
  m.ebox(e, s0, s1, up1 + 0.98, up1 + 1.05, -0.06, 0.03);
  if (!k.lod) bar(k, e, s0, s1, up1 + 0.08, up1 + 0.14, -0.02);
  const bars = k.lod ? 5 : 14;
  for (let i = 1; i < bars; i++) { const s = s0 + ((s1 - s0) * i) / bars, h = k.lod ? 0.04 : 0.022; bar(k, e, s - h, s + h, up1, up1 + 0.98, -0.02); }
  if (k.lod) return;
  for (const o of [-0.2, -0.4, -0.6, -0.8]) m.ebox(e, s1 - 0.42, s1 - 0.35, up1, top, o - 0.05, o + 0.05, 3);
  for (const o of [-0.6, -0.8, -1.0, -1.2]) m.ebox(e, fb + 0.03, fb + 0.1, y, up1 - 0.2, o - 0.05, o + 0.05, 3);
  m.beam(at(e, s0 + 0.1, y + 0.95, front), at(e, s0 + 0.1, up1 + 0.9, rear), 0.05);
  m.paint(IRON);
  for (const s of [s0 - 0.02, s1 + 0.02]) {
    const p = at(e, s, y + 0.9, 0.1), r = at(e, s, g + 0.95, out + 0.15);
    m.beam(p, r, 0.05); m.beam(at(e, s, g, out + 0.15), r, 0.05);
  }
  for (const [yy, o] of [[up1, -0.6], [up2, back + 0.5]]) for (const [s, dir] of [[s0, 1], [s1, -1]]) {
    m.paint(BROWN); cheek(k, e, s + dir * 0.04, yy, yy + 2.1, o - 0.47, o + 0.47, dir);
    m.paint(LEAF); cheek(k, e, s + dir * 0.06, yy, yy + 2.02, o - 0.4, o + 0.4, dir);
    m.paint(GLASS); cheek(k, e, s + dir * 0.07, yy + 1.35, yy + 1.75, o - 0.18, o + 0.18, dir);
  }
  m.paint(LAMP);
  for (const yy of [y + 1.95, up1 + 2.2]) m.ebox(e, s0, s0 + 0.16, yy, yy + 0.18, -2.2, -2.0);
}

function grill(k: MassSite, x: number, z: number, e: Edge) {
  const y = k.groundY(x, z), m = k.m;
  m.paint(sf(SURF.plain, 0x26282a));
  m.box(x, y - 0.2, z, 0.1, 1.0, 0.1, e.tx, e.tz, 3);
  m.box(x, y + 0.8, z, 0.75, 0.25, 0.42, e.tx, e.tz, 0);
  m.box(x, y + 1.05, z, 0.7, 0.04, 0.38, e.tx, e.tz, 1);
}

function draw(k: MassSite) {
  const L = layouts.get(k.model);
  if (!L || k.index) return;
  const m = k.m, q = k.mass, top = q.y1;
  for (const B of L.bays) stair(k, L, B);
  for (const w of k.detail.walls) {
    const e = w.e, len = e.len, long = len > 19, steps = (w.fit?.panels ?? []).filter((p) => p.depth > 0.01);
    m.paint(BROWN);
    const ext = 0.22;
    if (k.lod === 2) m.wall(e, -ext, len + ext, top - 0.26, top + 0.04, 0, 0, ext); else m.ebox(e, -ext, len + ext, top - 0.24, top + 0.04, -0.05, ext, k.lod ? 3 : 0);
    if (!k.lod) { m.paint(k.detail.style.roof); quad(k, e, -ext, len + ext, top + 0.05, -0.1, ext); }
    for (const p of steps) {
      const d = p.depth;
      if (k.lod === 2) { if (!long) { m.paint(BROWN).wall(e, p.s0 - 0.1, p.s1 + 0.1, top - 0.26, top + 0.04, 0, 0, d + 0.1); m.paint(BRICK).wall(e, p.s0, p.s1, q.foot - 0.6, L.y0 + 0.38, 0, 0, d + 0.08); } continue; }
      m.paint(BROWN).ebox(e, p.s0 - 0.15, p.s1 + 0.15, top - 0.24, top + 0.04, 0, d + 0.15, k.lod ? 3 : 0);
      if (!k.lod) { m.paint(k.detail.style.roof); quad(k, e, p.s0 - 0.15, p.s1 + 0.15, top + 0.05, 0, d + 0.15); }
      m.paint(BRICK).ebox(e, p.s0 - 0.05, p.s1 + 0.05, q.foot - 0.6, L.y0 + 0.38, 0, d + 0.05, 1);
    }
    if (k.lod === 2) continue;
    for (const g of L.groups) if (g.w === w) for (let i = 0; i < 3; i++) casing(k, g, L.y0 + i * L.fh);
    if (!k.lod) {
      m.paint(BROWN);
      const spouts = long ? steps.map((p) => (p.s1 < len / 2 + 0.5 ? p.s0 - 0.12 : p.s1 + 0.12)) : [2.12];
      for (const s of spouts) m.relief(e, s - 0.05, s + 0.05, q.foot - 0.3, top - 0.2, 0.1, true);
      if (!long) { m.paint(sf(SURF.plain, 0xe6e4de)); for (const p of steps) m.ebox(e, (p.s0 + p.s1) / 2 - 0.15, (p.s0 + p.s1) / 2 + 0.15, top - 0.55, top - 0.4, p.depth, p.depth + 0.15); }
    }
    if (long && !k.lod) {
      const c = 3.4, y = L.y0 + L.fh + 0.9;
      m.paint(sf(SURF.plain, 0x2e2a28)).relief(e, c - 0.42, c + 0.42, y, y + 0.38, 0.04, true);
      m.paint(sf(SURF.plain, 0xf0eee8));
      for (let i = 0; i < NUMBER.length; i += 4) {
        const x0 = c + NUMBER[i] / 1000, y0 = y + 0.09 + NUMBER[i + 1] / 1000, x1 = c + NUMBER[i + 2] / 1000, y1 = y + 0.09 + NUMBER[i + 3] / 1000, l = Math.hypot(x1 - x0, y1 - y0);
        const ux = ((x1 - x0) / l) * 0.018, uy = ((y1 - y0) / l) * 0.018, o = 0.06;
        m.faceTo([at(e, x0 - ux + uy, y0 - uy - ux, o), at(e, x1 + ux + uy, y1 + uy - ux, o), at(e, x1 + ux - uy, y1 + uy + ux, o), at(e, x0 - ux - uy, y0 - uy + ux, o)], e.nx, 0, e.nz);
      }
      m.paint(CONC);
      for (let i = 0; i < 8; i++) {
        const a = (len * i) / 8, b = (len * (i + 1)) / 8;
        m.faceTo([at(e, a, gy(k, e, a, 0.6) + 0.06, 0), at(e, b, gy(k, e, b, 0.6) + 0.06, 0), at(e, b, gy(k, e, b, 1.6) + 0.06, 1.7), at(e, a, gy(k, e, a, 1.6) + 0.06, 1.7)], 0, 1, 0);
      }
    }
    const face = Math.abs(e.nx) > 0.7 ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N';
    if (!k.lod && face === GRILL) for (const t of [-4, 5]) { const [x, z] = pt2(e, len / 2 + t, 8); grill(k, x, z, e); }
  }
  if (k.lod === 2) return;
  const e = k.detail.walls.find((w) => w.e.len > 19)?.e, other = k.detail.walls.find((w) => w.e.len <= 19)?.e;
  if (!e || !other) return;
  m.paint(UNIT);
  for (const a of [-5, 5]) for (const b of [-3.6, 3.6]) {
    const s = e.len / 2 + a, o = -other.len / 2 + b;
    if (k.lod) { if (b < 0) m.ebox(e, s - 1.4, s + 1.4, top, top + 0.75, o - 0.4, o + 0.4, 1); continue; }
    for (const d of [-1, 0, 1]) m.ebox(e, s + d - 0.4, s + d + 0.4, top, top + 0.8, o - 0.4, o + 0.4, 1);
  }
}

export default {
  id: 'osm:way/234138346',
  style(st) { st.cornice = 0; st.bands = false; st.parapet = 0; },
  arrange,
  draw,
  collide(k) { const L = layouts.get(k.model); if (L && !k.index) for (const B of L.bays) stair(k, L, B); },
} satisfies Site;
