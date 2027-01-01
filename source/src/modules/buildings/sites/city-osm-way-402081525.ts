import { MODE, SURF, at, edgeAB, pt2, shade, type P3, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const IRON: Surf = { s: SURF.metal, c: 0x26262a };
const arc = (c: number, r: number, y: number, i: number, n: number): [number, number] => {
  const t = Math.PI * (1 - i / n);
  return [c + r * Math.cos(t), y + r * Math.sin(t)];
};
const face = (k: MassSite, e: Edge, pts: [number, number][], d: number) => k.m.faceTo(pts.map(([s, y]) => at(e, s, y, d)), e.nx, 0, e.nz);

function entry(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room || o.seat === undefined) return;
  const m = k.m, e = o.wall.e, [a, b] = o.room, c = (a + b) / 2, back = o.seat, r = (b - a) / 2;
  const ceil = k.model.base + 3.6, spring = ceil - r - 0.03, n = k.lod === 2 ? 4 : k.lod ? 8 : 12;
  m.paint(k.detail.style.wall);
  for (let i = 0; i < n; i++) {
    const [s0, y0] = arc(c, r, spring, i, n), [s1, y1] = arc(c, r, spring, i + 1, n);
    face(k, e, [[s0, y0], [s1, y1], [s1, ceil + 0.02], [s0, ceil + 0.02]], 0);
    if (k.lod < 2) m.faceTo([at(e, s0, y0, 0), at(e, s1, y1, 0), at(e, s1, y1, back), at(e, s0, y0, back)], e.tx * (y0 - y1), -(s1 - s0), e.tz * (y0 - y1));
  }
  if (k.lod < 2) for (const [s, d] of [[a + 0.01, 1], [b - 0.01, -1]]) m.faceTo([at(e, s, o.ground, 0), at(e, s, o.ground, back), at(e, s, spring, back), at(e, s, spring, 0)], e.tx * d, 0, e.tz * d);
  if (k.lod) return;
  const [x, , z] = at(e, c, 0, -0.55);
  m.paint(IRON).box(x, spring + 0.4, z, 0.03, 0.5, 0.03);
  m.box(x, spring + 0.36, z, 0.22, 0.05, 0.22);
  m.paint({ s: SURF.lamp, c: 0xf0d8a0 }).box(x, spring + 0.1, z, 0.15, 0.26, 0.15);
}

function grilles(k: MassSite) {
  if (k.lod) return;
  k.m.paint(IRON);
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const e = w.e, y0 = p.base + p.win.sill, r = p.win.w / 2, spring = y0 + p.win.h - r;
    for (let j = 0; j < p.n; j++) {
      const c = p.a + (j + 0.5) * p.bw;
      for (const t of [-0.5, 0, 0.5]) k.m.wall(e, c + t * r - 0.015, c + t * r + 0.015, y0 + 0.05, spring + r * 0.8 * Math.sqrt(1 - t * t) - 0.1, 0, 0, 0.08);
      for (const h of [0.25, 0.9, spring - y0]) k.m.wall(e, c - r + 0.05, c + r - 0.05, y0 + h, y0 + h + 0.03, 0, 0, 0.08);
    }
  }
}

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, d);

function casements(k: MassSite, e: Edge, c: number, n: number, w: number, y: number, h: number, cols = 1, rows = 1, sill = false, slim = false) {
  if (k.lod === 2) return;
  const m = k.m, a = c - (n * w) / 2, y0 = k.model.base + y, y1 = y0 + h;
  const t = slim ? 0.025 : 0.06, g = slim ? 0.012 : 0.03;
  m.paint(IRON); quad(k, e, a - t, a + n * w + t, y0 - t, y1 + t, 0.02);
  const win = { ...k.detail.style.win, frame: IRON.c, ...(slim ? { frameW: 0.03 } : {}) };
  for (let i = 0; i < n; i++) {
    const l = a + i * w + g, r = l + w - 2 * g;
    k.pane(e, l, r, y0, y1, 0.03, win, MODE.punched);
    if (k.lod) continue;
    m.paint(IRON);
    for (let j = 1; j < cols; j++) { const s = l + ((r - l) * j) / cols; quad(k, e, s - 0.015, s + 0.015, y0, y1, 0.04); }
    for (let j = 1; j < rows; j++) { const v = y0 + (h * j) / rows; quad(k, e, l, r, v - 0.015, v + 0.015, 0.04); }
  }
  if (sill) { m.paint({ s: SURF.brick, c: 0x8e4a40 }); if (k.lod) quad(k, e, a - 0.1, a + n * w + 0.1, y0 - 0.16, y0 - 0.06, 0.06); else m.relief(e, a - 0.1, a + n * w + 0.1, y0 - 0.16, y0 - 0.06, 0.08); }
}

function stoop(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room || o.seat === undefined) return;
  const e = o.wall.e, c = (o.room[0] + o.room[1]) / 2, y = o.ground + o.rise;
  k.m.paint({ s: SURF.concrete, c: 0x8c8880 }).ebox(e, c - 1.45, c + 1.45, o.ground - 0.6, y, o.seat, 0.9, 1);
  k.m.ebox(e, c - 1.45, c + 1.45, o.ground - 0.6, y - o.rise / 2, 0.9, 1.25, 1);
}

function urns(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room || k.lod) return;
  const m = k.m, e = o.wall.e, c = (o.room[0] + o.room[1]) / 2, y = o.ground + o.rise;
  for (const f of [-1, 1]) {
    const [x, , z] = at(e, c + f * 1.12, 0, 0.4);
    m.paint(IRON).cyl(x, y, z, 0.14, 0.06, 0.14, 8, false);
    m.cyl(x, y + 0.14, z, 0.06, 0.2, 0.3, 8, false);
    m.cyl(x, y + 0.44, z, 0.2, 0.22, 0.06, 8);
    m.paint({ s: SURF.foliage, c: 0x2f4a30 });
    m.cyl(x, y + 0.5, z, 0.12, 0.22, 0.15, 8, false);
    m.cyl(x, y + 0.65, z, 0.22, 0.12, 0.4, 8, false);
    m.cyl(x, y + 1.05, z, 0.14, 0.01, 0.5, 8, false);
  }
}

const WALK: [number, number][] = [[1343.4, 646.6], [1343.3, 643.4], [1342.6, 640.8], [1340.8, 638.0], [1338.4, 635.6], [1335.8, 633.4], [1333.8, 631.0], [1333.0, 627.9]];

function walk(k: MassSite) {
  if (k.lod === 2) return;
  const sub = k.lod ? 1 : 3, pts: [number, number][] = [];
  for (let i = 0; i + 1 < WALK.length; i++) {
    const p0 = WALK[Math.max(0, i - 1)], p1 = WALK[i], p2 = WALK[i + 1], p3 = WALK[Math.min(WALK.length - 1, i + 2)];
    for (let j = 0; j < sub; j++) {
      const t = j / sub, f = (d: number) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t * t * t);
      pts.push([f(0), f(1)]);
    }
  }
  pts.push(WALK[WALK.length - 1]);
  const side = (i: number, w: number): P3 => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const x = pts[i][0] - ((b[1] - a[1]) / l) * w, z = pts[i][1] + ((b[0] - a[0]) / l) * w;
    return [x, k.groundY(x, z) + 0.07, z];
  };
  for (let i = 0; i + 1 < pts.length; i++) k.m.paint({ s: SURF.concrete, c: shade(0x8e8a82, i % 2 ? 0.96 : 1) }).faceTo([side(i, -0.65), side(i, 0.65), side(i + 1, 0.65), side(i + 1, -0.65)], 0, 1, 0);
}

const WING = edgeAB([1351.4, 647.7], [1348.2, 647.7]), LOW = edgeAB([1348.2, 648.4], [1343.0, 648.4]), HIGH = edgeAB([1348.2, 649.5], [1343.0, 649.5]);

export default {
  id: 'osm:way/402081525',
  keepCorrections: true,
  style(st, { mass }) { if (mass.part === 4) st.trimGiven = true; },
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2005 };
    for (const o of model.doors ?? []) {
      o.rise = 0.3;
      const e = o.wall.e;
      model.terraces = [...(model.terraces ?? []), { at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 0.3, hd: 0.3, top: o.ground + o.rise }];
    }
    (model.detail ?? []).forEach((d, i) => { for (const w of d.walls) if (w.e.nz < -0.9 || model.masses[i].part === 3) (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0: 0, s1: w.e.len, y0: -900, y1: -899 }); });
  },
  draw(k) {
    const p = k.mass.part;
    if (p === 4) { entry(k); if (k.lod < 2) stoop(k); urns(k); walk(k); }
    else if (p === 0) grilles(k);
    else if (p === 3) { casements(k, WING, 0.95, 2, 0.7, 1.35, 1.3, 1, 1, false, true); casements(k, WING, 2.2, 1, 0.65, 1.35, 1.3, 1, 1, false, true); }
    else if (p === 6) casements(k, LOW, 1.75, 1, 0.95, 1.3, 1.2, 3, 4, true);
    else if (p === 7) {
      casements(k, HIGH, 1.62, 3, 0.92, 4.0, 0.75, 2, 1);
      const y = k.detail.roof.heightAt(1346.2, 653.2) + 0.03;
      if (Number.isFinite(y)) k.m.paint({ s: SURF.membrane, c: 0xdcdad4 }).faceTo([[1345.25, y, 651.0], [1346.85, y, 651.0], [1346.85, y, 653.85], [1345.25, y, 653.85]], 0, 1, 0);
    }
  },
  collide: stoop,
} satisfies Site;
