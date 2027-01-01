import { MODE, SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2f0ea };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd6d4cc };

const GABLE = { at: 0.64, hw: 2.6 }, DORMER = { at: 0.29, hw: 1.6 };

function sash(k: MassSite, e: Edge, s: number, y0: number, w: number, h: number, o: number) {
  const { m, lod } = k, st = k.detail.style, a = s - w / 2, b = s + w / 2, y1 = y0 + h;
  const id = k.kit.id(`wm-${w}x${h}`, { ...st.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 2, rows: 2, frame: WHITE.c, frameW: 0.06, group: 1, band: 0, trimBits: 0, lift: 0, deep: undefined, splay: undefined, slab: undefined, base: k.model.base });
  m.paint(WHITE, id, w).wall(e, a, b, y0, y1, 0, 0, o + 0.02);
  if (lod === 2) return;
  m.paint(WHITE);
  for (const x of [a - 0.05, b + 0.05]) m.relief(e, x - 0.05, x + 0.05, y0, y1, o + 0.06, true);
  m.relief(e, a - 0.12, b + 0.12, y1, y1 + 0.1, o + 0.07, lod > 0);
  m.relief(e, a - 0.14, b + 0.14, y0 - 0.08, y0, o + 0.1, lod > 0);
}

function gable(k: MassSite) {
  const w = D.wallsFacing(k, 'N')[0];
  if (!w) return;
  const { m, mass: q, detail: d, lod } = k, e = w.e, B = q.box, st = d.style;
  const c = e.len * GABLE.at, hw = GABLE.hw, rise = 3.3, clip = 0.55, o = lod === 2 ? 0.06 : 0.03;
  const pitch = (d.roof.top - q.y1) / ((B.maxZ - B.minZ) / 2), y = q.y1, top = y + rise, cut = top - clip, cw = (hw * clip) / rise;
  const P = (s: number, h: number, t: number): P3 => at(e, s, h, t);
  m.paint(st.wall).faceTo([P(c - hw, y - 0.75, o), P(c + hw, y - 0.75, o), P(c + hw, y, o), P(c + cw, cut, o), P(c - cw, cut, o), P(c - hw, y, o)], e.nx, 0, e.nz);
  const ov = 0.25, back = -(rise / pitch) - 0.2, inset = -0.7;
  m.paint(st.roof);
  for (const g of [-1, 1]) {
    const f = c + g * (hw + ov), fy = y - (ov * rise) / hw;
    m.faceTo([P(f, fy, ov), P(c + g * cw, cut, ov), P(c, top, inset), P(c, top, back), P(f, fy, back)], e.tx * g, 1, e.tz * g);
    if (lod < 2) {
      m.paint(WHITE).faceTo([P(f, fy - 0.16, ov), P(c + g * cw, cut - 0.16, ov), P(c + g * cw, cut, ov), P(f, fy, ov)], e.nx, 0, e.nz);
      m.paint(SOFFIT).faceTo([P(f, fy - 0.1, ov), P(c + g * cw, cut - 0.1, ov), P(c + g * cw, cut - 0.1, 0), P(f, fy - 0.1, 0)], 0, -1, 0);
      m.paint(st.roof);
    }
  }
  m.faceTo([P(c - cw, cut, ov), P(c + cw, cut, ov), P(c, top, inset)], e.nx, 1, e.nz);
  if (lod < 2) m.paint(WHITE).wall(e, c - cw, c + cw, cut - 0.14, cut, 0, 0, ov);
  sash(k, e, c, y - 0.4, 1.3, 1.35, o);
}

function dormer(k: MassSite) {
  const w = D.wallsFacing(k, 'N')[0];
  if (!w) return;
  const { m, mass: q, detail: d, lod } = k, e: Edge = w.e, B = q.box, st = d.style;
  const c = e.len * DORMER.at, hw = DORMER.hw, a = c - hw, b = c + hw, o = lod === 2 ? 0.06 : 0.03;
  const pitch = (d.roof.top - q.y1) / ((B.maxZ - B.minZ) / 2);
  const foot = q.y1 - 0.75, head = q.y1 + 0.95, lift = 0.85, back = (head + lift - q.y1) / pitch;
  const P = (s: number, y: number, t: number): P3 => at(e, s, y, t);
  m.paint(st.wall).wall(e, a, b, foot, head, a, foot, o);
  for (const [s, g] of [[a, -1], [b, 1]]) m.faceTo([P(s, q.y1 - 0.1, o), P(s, head, o), P(s, head + lift - 0.1, -back)], e.tx * g, 0, e.tz * g);
  const ov = 0.25, lo = head + 0.05, hip = 0.7, hi = head + lift, r = -0.6, far = -back - 0.1;
  m.paint(st.roof).faceTo([P(a - ov, lo, ov), P(b + ov, lo, ov), P(b + ov - hip, hi, r), P(a - ov + hip, hi, r)], e.nx, 1, e.nz);
  m.faceTo([P(a - ov + hip, hi, r), P(b + ov - hip, hi, r), P(b + ov - hip, hi, far), P(a - ov + hip, hi, far)], 0, 1, 0);
  for (const [s, g] of [[a - ov, -1], [b + ov, 1]]) m.faceTo([P(s, lo, ov), P(s - g * hip, hi, r), P(s - g * hip, hi, far), P(s, lo, far)], e.tx * g, 1, e.tz * g);
  if (lod < 2) {
    m.paint(WHITE).ebox(e, a - ov, b + ov, lo - 0.14, lo, -0.3, ov, 2);
    m.paint(SOFFIT).faceTo([P(a - ov, lo - 0.14, ov), P(b + ov, lo - 0.14, ov), P(b + ov, lo - 0.14, 0), P(a - ov, lo - 0.14, 0)], 0, -1, 0);
  }
  for (const g of [-1, 1]) {
    sash(k, e, c + g * 0.95, q.y1 - 0.3, 0.7, 1.05, o);
  }
}

function build(k: MassSite) {
  const p = k.mass.part;
  if (p === 2) {
    const d = D.mainDoor(k);
    if (!d) return;
    D.stoop(k, d, { width: 1.9, landing: 0.6, rails: 'both', rail: 'bars', railColor: WHITE, replaceRails: true });
    if (!k.col) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.16, color: WHITE });
    return;
  }
  if (p !== 0 || k.col) return;
  gable(k);
  dormer(k);
  const w = D.wallsFacing(k, 'N');
  D.surround(k, D.windows(k, w), { sill: { kind: 'wood', h: 0.1, d: 0.12 }, head: { kind: 'cap', h: 0.08, d: 0.1 }, casing: 0.12, color: WHITE });
}

export default {
  id: 'osm:way/897350618',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', bands: true });
    const i = model.masses.findIndex((q) => q.part === 0), d = model.detail![i], w = d?.walls.find((v) => v.e.nz < -0.9);
    if (!w) return;
    const e = w.e, gaps = [GABLE, DORMER].map((g): [number, number] => [e.len * g.at - g.hw, e.len * g.at + g.hw]).sort((a, b) => a[0] - b[0]);
    w.fit?.crossings.push(...gaps);
    const xs = gaps.map(([a, b]) => [e.a[0] + e.tx * a, e.a[0] + e.tx * b].sort((p, q) => p - q)).sort((p, q) => p[0] - q[0]);
    d.roof = { ...d.roof, eaves: d.roof.eaves.flatMap((v) => {
      const [a, b, c, f] = v.q;
      if (v.rake || Math.abs(a[2] - e.a[1]) > 0.05 || Math.abs(b[2] - e.a[1]) > 0.05) return [v];
      const L = (p: P3, q: P3, x: number): P3 => [x, p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]), p[2]];
      const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]), cuts = [lo, ...xs.flat(), hi], out = [];
      for (let n = 0; n < cuts.length; n += 2) {
        const [x0, x1] = a[0] < b[0] ? [cuts[n], cuts[n + 1]] : [cuts[n + 1], cuts[n]];
        out.push({ ...v, q: [L(a, b, x0), L(a, b, x1), L(f, c, x1), L(f, c, x0)] });
      }
      return out;
    }) };
  },
  draw: build,
  collide: build,
} satisfies Site;
