import { MODE, SURF, at, shade, type Edge, type MassSite, type Site, type Surf, type Wall, type Win } from './_api.ts';

const G = 3.8, FH = 3.1, BAND = 0.8, WH = FH - BAND, WW = 1.0, CROWN = G + 4 * FH;
const TONES: Surf[] = [0xdcdcd8, 0xa3a3a0, 0x6c6e71].map((c) => ({ s: SURF.siding, c }));
const DARK: Surf = { s: SURF.panel_composite, c: 0x4a4e53 };
const CORE: Surf = { s: SURF.panel_composite, c: 0x55595e };
const BASE: Surf = { s: SURF.siding, c: 0x4b4d50 };
const RED: Surf = { s: SURF.panel_ribbed, c: 0xc0431c };
const BLACK: Surf = { s: SURF.metal, c: 0x1f2123 };
const VENT: Surf = { s: SURF.metal, c: 0x8d8f90 };

const FRONT = [[0.125, 0.305, 0.67, 0.845], [0.215, 0.395, 0.6, 0.775], [0.135, 0.315, 0.675, 0.855], [0.21, 0.395, 0.585, 0.775]];

type Kind = 'front' | 'rear' | 'side' | 'core' | 'return';
interface Skin { kind: Kind; up: number; low: number; glass: Win; lowGlass: Win }
const skins = new WeakMap<Wall, Skin>();

function kindOf(e: Edge): Kind {
  if (e.len < 2) return 'return';
  if (e.nz > 0.7) return 'front';
  if (e.nz < -0.7) return 'rear';
  return e.len < 10.7 ? 'core' : 'side';
}

function centres(kind: Kind, len: number, f: number): number[] {
  if (kind === 'front') return FRONT[f].map((u) => u * len);
  if (kind === 'rear') return FRONT[(f + 1) % 4].map((u) => u * len);
  if (kind === 'core') return [0.3 * len, 0.7 * len];
  return (f % 2 ? [0.2, 0.5, 0.8] : [0.14, 0.42, 0.76]).map((u) => u * len);
}

const hash = (a: number, b: number, c: number) => (((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) >>> 0) % 997;

function glass(k: MassSite, e: Edge, mid: number, y: number, w: Win, id: number, cell: number, under: Surf) {
  const bw = w.w + 1;
  k.m.paint(under, id, bw).wall(e, mid - w.w / 2, mid + w.w / 2, y + w.sill, y + w.sill + w.h, cell * bw + 0.5, w.sill);
  if (k.lod === 0 && k.fine) {
    k.m.paint(BLACK);
    const a = mid - w.w / 2, b = mid + w.w / 2, lo = y + w.sill, hi = lo + w.h, t = lo + w.h * 0.3;
    k.m.wall(e, a, b, t - 0.04, t + 0.04, 0, 0, 0.02);
    k.m.relief(e, a - 0.05, a, lo, hi, 0.05);
    k.m.relief(e, b, b + 0.05, lo, hi, 0.05);
    k.m.relief(e, a - 0.05, b + 0.05, hi, hi + 0.05, 0.05);
    k.m.relief(e, a - 0.05, b + 0.05, lo - 0.05, lo, 0.06);
  }
}

function skin(k: MassSite, w: Wall, S: Skin) {
  const { m, lod } = k, e = w.e, y0 = k.mass.y0, L = e.len;
  const fill = (s: Surf, a: number, b: number, lo: number, hi: number) => { if (b - a > 0.005 && hi - lo > 0.005) m.paint(s, 0, k.gr).wall(e, a, b, y0 + lo, y0 + hi, a, lo); };
  const crown = S.kind === 'front' ? RED : DARK, top = k.top - y0;
  if (S.kind === 'return') { fill(DARK, 0, L, G, top); return; }
  if (S.kind === 'core') {
    fill(CORE, 0, L, G, top);
    for (let f = 0; f < 4; f++) centres('core', L, f).forEach((c, i) => {
      const y = y0 + G + f * FH, bw = S.glass.w + 1;
      m.paint(CORE, S.up, bw).wall(e, c - WW / 2, c + WW / 2, y + BAND, y + FH, (w.i * 9 + i) * bw + 0.5, (f + 1) * FH + BAND, lod === 2 ? 0.08 : 0.02);
    });
    return;
  }
  for (let f = 0; f < 4; f++) {
    const y = G + f * FH, lo = y + BAND, hi = y + FH, cs = centres(S.kind, L, f);
    if (lod === 2 && S.kind !== 'front') {
      const n = cs.length, bw = L / n;
      m.paint(TONES[1], S.up, bw).wall(e, 0, L, y0 + y, y0 + hi, w.i * 5 * bw, (f + 1) * FH);
      continue;
    }
    fill(DARK, 0, L, y, lo);
    if (lod === 0) m.paint(DARK).relief(e, 0, L, y0 + y, y0 + lo, 0.03, true);
    let a = 0;
    for (let i = 0; i <= cs.length; i++) {
      const b = i < cs.length ? cs[i] - WW / 2 : L;
      const parts = lod === 0 && b - a > 3 ? 2 : 1, step = (b - a) / parts;
      for (let p = 0; p < parts; p++) {
        const first = hash(w.i + 1, f * 7 + i, p + 3) % 3, dir = hash(i, f, w.i) % 2 ? 1 : 2;
        const rows = lod === 2 || (lod === 1 && S.kind !== 'front') ? 2 : 3;
        for (let r = 0; r < rows; r++) fill(TONES[(first + r * dir) % 3], a + p * step, a + (p + 1) * step, lo + (WH * r) / rows, lo + (WH * (r + 1)) / rows);
      }
      if (i < cs.length) {
        const bw = WW + 1, c = cs[i];
        m.paint(BLACK, S.up, bw).wall(e, c - WW / 2, c + WW / 2, y0 + lo, y0 + hi, ((w.i * 11 + i) % 40) * bw + 0.5, (f + 1) * FH + BAND);
        if (lod === 0 && k.fine) frame(k, e, c, y0 + lo, y0 + hi);
        a = c + WW / 2;
      }
    }
    if (lod === 0 && k.fine && S.kind === 'front') for (const d of [-0.16, 0.16]) m.paint(VENT).relief(e, L / 2 + d - 0.08, L / 2 + d + 0.08, y0 + hi - 0.28, y0 + hi - 0.12, 0.08);
  }
  fill(crown, 0, L, CROWN, top);
  if (S.kind === 'front' && lod === 0) {
    m.paint({ s: SURF.metal, c: shade(RED.c, 0.85) });
    for (let s = 0.6; s < L - 0.3; s += 0.6) m.wall(e, s - 0.02, s + 0.02, y0 + CROWN, k.top - 0.15, 0, 0, 0.015);
  }
}

function frame(k: MassSite, e: Edge, c: number, lo: number, hi: number) {
  const a = c - WW / 2, b = c + WW / 2, t = lo + (hi - lo) * 0.3;
  k.m.paint(BLACK).wall(e, a, b, t - 0.04, t + 0.04, 0, 0, 0.02);
  k.m.relief(e, a - 0.05, a, lo, hi, 0.05);
  k.m.relief(e, b, b + 0.05, lo, hi, 0.05);
  k.m.relief(e, a - 0.05, b + 0.05, lo - 0.05, lo, 0.06);
}

const lowCentres = (door: number, L: number) => [door - 2.3, door + 2.75, Math.min(L - 1.6, door + 5.2)];

export default {
  id: 'osm:way/1333923164',
  style(st) { st.bands = false; st.cornice = 0; },
  arrange(city, model) {
    const q = model.masses[0], d = model.detail![0], src = d.style.win;
    const mk = (sill: number, h: number, floorH: number): Win => {
      const w: Win = { ...src, mode: MODE.punched, floorH, w: WW, h, sill, recess: 0.08, cols: 1, rows: 1, trimBits: 0, frame: BLACK.c, trim: BLACK.c, frameW: 0.07, band: 0, group: 1, base: model.base };
      delete w.slab; delete w.lift; delete w.deep; delete w.splay; delete w.uneven;
      return w;
    };
    const up = mk(BAND, WH, FH), low = mk(0.8, 2.2, G), upId = city.addStyle(up), lowId = city.addStyle(low);
    for (const w of d.walls) {
      const kind = kindOf(w.e), L = w.e.len;
      skins.set(w, { kind, up: upId, low: lowId, glass: up, lowGlass: low });
      const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
      fit.cuts.push({ s0: 0, s1: L, y0: q.y0 + G, y1: q.y1 + d.style.parapet + 0.5 });
      const door = model.doors!.find((o) => o.wall === w);
      if (kind === 'front' && door) {
        const half = door.w / 2 + 0.1;
        fit.cuts.push({ s0: 0, s1: door.s - half, y0: q.y0, y1: q.y0 + G }, { s0: door.s + half, s1: L, y0: q.y0, y1: q.y0 + G });
      }
    }
  },
  draw(k) {
    for (const w of k.detail.walls) {
      const S = skins.get(w);
      if (!S) continue;
      skin(k, w, S);
      const door = k.doors.find((o) => o.wall === w);
      if (S.kind !== 'front' || !door) continue;
      const { m } = k, e = w.e, y0 = k.mass.y0, half = door.w / 2 + 0.1, g = S.lowGlass;
      const fill = (a: number, b: number, lo: number, hi: number) => { if (b - a > 0.005) m.paint(BASE, 0, k.gr).wall(e, a, b, y0 + lo, y0 + hi, a, lo); };
      const cs = lowCentres(door.s, e.len);
      for (const [from, to] of [[0, door.s - half], [door.s + half, e.len]]) {
        fill(from, to, 0, g.sill); fill(from, to, g.sill + g.h, G);
        let a = from;
        cs.forEach((c, i) => {
          if (c < from || c > to) return;
          fill(a, c - WW / 2, g.sill, g.sill + g.h);
          glass(k, e, c, y0, g, S.low, 30 + i, BLACK);
          a = c + WW / 2;
        });
        fill(a, to, g.sill, g.sill + g.h);
      }
      const sill = door.ground + door.rise, head = Math.min(y0 + G - 0.05, sill + door.h + 0.45), o = half + 0.35, out = 0.35;
      m.paint(RED);
      if (k.lod === 2) { m.wall(e, door.s - o, door.s + o, head - 0.4, head, 0, 0, 0.1); continue; }
      m.ebox(e, door.s - o, door.s - half + 0.05, sill, head, 0, out, 1);
      m.ebox(e, door.s + half - 0.05, door.s + o, sill, head, 0, out, 1);
      m.ebox(e, door.s - half + 0.05, door.s + half - 0.05, sill + door.h + 0.05, head, 0, out);
      if (k.lod === 0) {
        m.paint(BLACK).ebox(e, door.s - o - 0.04, door.s + o + 0.04, head, head + 0.06, 0, out + 0.04);
        const p = at(e, door.s, sill + door.h + 0.04, 0.2);
        m.paint({ s: SURF.lamp, c: 0xffe2b0 }).box(p[0], p[1] - 0.02, p[2], 0.3, 0.03, 0.15, e.tx, e.tz, 2);
      }
    }
  },
} satisfies Site;
