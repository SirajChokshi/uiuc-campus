
import { SURF, at, pt2, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CFG: { n: number[]; a: number; b: number; depth: number; gable: number; brick: number } = {"n": [-0.32369, 0.94616], "a": 0.1, "b": 11.949, "depth": 1.9, "gable": 4.4, "brick": 12096632};
const TRIM: Surf = { s: SURF.plain, c: 0xe9e4d8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd6d1c5 };
const CONC: Surf = { s: SURF.concrete, c: 0xbdb7ac };
const VENT: Surf = { s: SURF.louver, c: 0xcfcabd };
const BRICK: Surf = { s: SURF.brick2, c: CFG.brick };
const IRON: Surf = { s: SURF.plain, c: 0x2c2c2c };

const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
const face = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const facing = (w: Wall) => w.e.nx * CFG.n[0] + w.e.nz * CFG.n[1];

const walks = new WeakMap<Door, number>();
function walk(k: MassSite, d: Door, c: number, hw: number, from: number) {
  const to = walks.get(d), e = d.wall.e;
  if (!to || k.col || k.lod > 1 || to - from < 0.2) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  const n = k.lod ? 1 : Math.max(1, Math.ceil((to - from) / 1.2)), O = (i: number) => from + ((to - from) * i) / n;
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) k.m.faceTo([G(c - hw, O(i)), G(c + hw, O(i)), G(c + hw, O(i + 1)), G(c - hw, O(i + 1))], 0, 1, 0);
}

function gable(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number) {
  const { m, lod } = k, st = k.detail.style, clip = 0.78, sl = rise / hw, ov = lod > 1 ? 0 : 0.3;
  let back = 1;
  while (back < 7 && k.detail.roof.heightAt(...pt2(e, c, -back)) < y + rise) back += 0.4;
  const o0 = -(back + 0.4), o1 = lod > 1 ? 0.02 : 0.46, of = o1 + ov;
  const yc = y + rise * clip, cw = hw * (1 - clip), oc = of - (rise * (1 - clip)) / 0.7, t = 0.2, lift = 0.05;
  for (const d of [-1, 1]) {
    const s0 = c + d * (hw + ov), y0 = y - ov * sl + lift, s1 = c + d * cw, y1 = yc + lift;
    m.paint(st.roof).faceTo([at(e, s0, y0, of), at(e, s1, y1, of), at(e, c, y + rise + lift, oc), at(e, c, y + rise + lift, o0), at(e, s0, y0, o0)], e.tx * d * sl, 1, e.tz * d * sl);
    if (lod > 1) continue;
    m.paint(TRIM).faceTo([at(e, s0, y0, of), at(e, s1, y1, of), at(e, s1, y1 - t, of), at(e, s0, y0 - t, of)], e.nx, 0, e.nz);
    cheek(k, e, s0, y0 - t, y0, -0.8, of, d);
    cheek(k, e, c + d * hw, y - 0.32, y - 0.04, 0, o1, d);
    m.paint(SOFFIT).faceTo([at(e, s0, y0 - t, of), at(e, s1, y1 - t, of), at(e, s1, y1 - t, o1), at(e, s0, y0 - t, o1)], -e.tx * d * sl, -1, -e.tz * d * sl);
  }
  m.paint(st.roof).faceTo([at(e, c - cw, yc + lift, of), at(e, c + cw, yc + lift, of), at(e, c, y + rise + lift, oc)], e.nx, 1, e.nz);
  m.paint(st.wall).faceTo([at(e, c - hw, y - 0.05, o1), at(e, c + hw, y - 0.05, o1), at(e, c + cw, yc, o1), at(e, c - cw, yc, o1)], e.nx, 0, e.nz);
  if (lod > 1) return;
  m.paint(TRIM); face(k, e, c - cw, c + cw, yc + lift - t, yc + lift, of);
  face(k, e, c - hw, c + hw, y - 0.32, y - 0.04, o1 + 0.01);
  face(k, e, c - 0.62, c + 0.62, y + 0.38, y + 1.12, o1 + 0.03);
  m.paint(VENT); face(k, e, c - 0.5, c + 0.5, y + 0.5, y + 1.0, o1 + 0.05);
  m.paint(SOFFIT); flat(k, e, c - cw, c + cw, yc + lift - t, o1, of, -1); flat(k, e, c - hw, c + hw, y - 0.32, 0, o1, -1);
}

function porch(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, st = k.detail.style, { a, b, depth: dep } = CFG;
  const ds = k.doors.filter((d) => d.wall === w).sort((p, q) => p.s - q.s);
  if (!ds.length) return;
  const g = Math.min(...ds.map((d) => d.ground)), fl = Math.max(...ds.map((d) => d.ground + d.rise)) + 0.015;
  const ceil = fl + ds[0].h + 0.2, eave = ceil + 0.2, ro = dep + 0.15, pr = 0.2, po = dep - pr - 0.02, ex = 0.7;
  let lim = k.mass.y1;
  for (const o of D.windows(k, w)) if (o.y0 > ceil) lim = Math.min(lim, o.y0 - 0.15);
  const rise = Math.max(0.35, Math.min(0.7, lim - eave)), hip = 1.0;
  const n = Math.max(1, Math.ceil((fl - g) / 0.18)), run = (n - 1) * 0.3;
  const far = lod > 1 && !k.col;

  const posts = [a + pr];
  const gaps: [number, number][] = [];
  let from = a + pr;
  for (const d of ds) {
    const p = d.s - ex - pr, q = d.s + ex + pr;
    if (p - from > 0.7) { gaps.push([from, p]); posts.push(p); }
    if (b - pr - q > 0.7) { posts.push(q); from = q; } else { from = b - pr; break; }
  }
  if (from < b - pr) gaps.push([from, b - pr]);
  posts.push(b - pr);
  const bays: [number, number][] = [];
  for (const [p, q] of gaps) {
    const parts = Math.ceil((q - p) / 4.2);
    for (let i = 0; i < parts; i++) {
      const u = p + ((q - p) * i) / parts, v = p + ((q - p) * (i + 1)) / parts;
      if (i) posts.push(u);
      bays.push([u, v]);
    }
  }

  if (far) {
    m.paint(BRICK); face(k, e, a, b, g - 0.5, fl, dep);
    m.paint(CONC); flat(k, e, a, b, fl, 0, dep);
    m.paint(TRIM); face(k, e, a, b, ceil, eave, ro);
    for (const s of posts) face(k, e, s - 0.14, s + 0.14, fl, ceil, po);
    m.paint(st.roof).faceTo([at(e, a, eave, ro), at(e, b, eave, ro), at(e, b, eave + rise, 0), at(e, a, eave + rise, 0)], e.nx, 1, e.nz);
    return;
  }
  if (k.col) { m.paint(CONC); flat(k, e, a, b, fl, 0, dep); }
  else {
    m.paint(BRICK).ebox(e, a, b, g - 0.6, fl - 0.08, 0, dep, 3);
    m.paint(CONC).ebox(e, a - 0.02, b + 0.02, fl - 0.08, fl, 0, dep + 0.02, 1);
  }
  for (const d of ds) {
    const s0 = d.s - ex, s1 = d.s + ex;
    if (k.col) { m.faceTo([at(e, s0, fl, dep), at(e, s1, fl, dep), at(e, s1, g, dep + run + 0.3), at(e, s0, g, dep + run + 0.3)], 0, 1, 0); continue; }
    m.paint(CONC);
    for (let i = 1; i < n; i++) m.ebox(e, s0, s1, g - 0.6, fl - ((fl - g) * i) / n, dep + (i - 1) * 0.3, dep + i * 0.3, 1);
    walk(k, d, d.s, ex - 0.05, dep + run - 0.05);
  }
  for (const s of posts) {
    m.paint(BRICK).ebox(e, s - pr, s + pr, fl, fl + 0.85, po - pr, po + pr, 3);
    if (k.col) continue;
    if (lod === 0) m.paint(CONC).ebox(e, s - pr - 0.03, s + pr + 0.03, fl + 0.85, fl + 0.92, po - pr - 0.03, po + pr + 0.03);
    m.paint(TRIM).ebox(e, s - 0.1, s + 0.1, fl + 0.85, ceil, po - 0.1, po + 0.1, 3);
  }
  const low = (s0: number, s1: number, o0: number, o1: number) => {
    m.paint(BRICK).ebox(e, s0, s1, fl, fl + 0.6, o0, o1, 3);
    if (!k.col && lod === 0) m.paint(CONC).ebox(e, s0 - (s1 - s0 < 0.5 ? 0.03 : 0), s1 + (s1 - s0 < 0.5 ? 0.03 : 0), fl + 0.6, fl + 0.66, o0 - (o0 ? 0.03 : 0), o1 + (o0 ? 0.03 : 0), 1);
  };
  for (const [p, q] of bays) low(p + pr, q - pr, po - 0.12, po + 0.12);
  for (const s of [a + pr, b - pr]) low(s - 0.12, s + 0.12, 0, po - pr);
  if (k.col) return;

  const r0 = a - 0.1, r1 = b + 0.1;
  m.paint(TRIM).ebox(e, r0, r1, ceil, eave, 0, ro, 2);
  m.paint(st.roof).faceTo([at(e, r0 - 0.04, eave, ro + 0.04), at(e, r1 + 0.04, eave, ro + 0.04), at(e, r1 - hip, eave + rise, 0), at(e, r0 + hip, eave + rise, 0)], e.nx, 1, e.nz);
  for (const [s, d] of [[r0 - 0.04, -1], [r1 + 0.04, 1]]) m.faceTo([at(e, s, eave, ro + 0.04), at(e, s, eave, 0), at(e, s - d * hip, eave + rise, 0)], e.tx * d, 1, e.tz * d);
  for (const d of ds) {
    const hw = Math.min(1.2, d.s - a - 0.05, b - d.s - 0.05), gab = Math.min(0.62, rise), c = d.s, gf = ro + 0.06, gb = ro * (1 - gab / rise), sl = gab / hw;
    for (const q of [-1, 1]) {
      const s = c + q * (hw + 0.15), y0 = eave - 0.15 * sl + 0.03, y1 = eave + gab + 0.03;
      m.paint(st.roof).faceTo([at(e, s, y0, gf + 0.15), at(e, c, y1, gf + 0.15), at(e, c, y1, gb), at(e, s, y0, ro)], e.tx * q, 1, e.tz * q);
      m.paint(TRIM).faceTo([at(e, s, y0, gf + 0.15), at(e, c, y1, gf + 0.15), at(e, c, y1 - 0.16, gf + 0.15), at(e, s, y0 - 0.16, gf + 0.15)], e.nx, 0, e.nz);
      if (lod === 0) m.paint(SOFFIT).faceTo([at(e, s, y0 - 0.16, gf + 0.15), at(e, c, y1 - 0.16, gf + 0.15), at(e, c, y1 - 0.16, gf), at(e, s, y0 - 0.16, gf)], 0, -1, 0);
    }
    m.paint(st.wall).faceTo([at(e, c - hw, eave, gf), at(e, c + hw, eave, gf), at(e, c, eave + gab, gf)], e.nx, 0, e.nz);
    m.paint(TRIM).ebox(e, c - hw, c + hw, ceil, eave, ro - 0.1, gf, 2);
    D.entrance(k, d, { kind: 'casing', width: 0.13, color: TRIM });
  }
}

function patio(k: MassSite, w: Wall, c: number) {
  const { m, lod } = k, e = w.e, g = k.groundY(...pt2(e, c, 1)), y = Math.max(g + 0.1, k.model.base + 0.15), a = c - 1.9, b = c + 1.9, dep = 2.3;
  m.paint(CONC);
  if (lod && !k.col) flat(k, e, a, b, y, 0, dep); else m.ebox(e, a, b, g - 0.6, y, 0, dep, 1);
  if (lod === 0 && !k.col) D.railing(k, w, { path: [[a + 0.05, y, 0.05], [a + 0.05, y, dep - 0.05], [b - 0.05, y, dep - 0.05], [b - 0.05, y, 0.05]], kind: 'iron', h: 1.0, pitch: 4, color: IRON });
}

function build(k: MassSite) {
  const { m, lod } = k, B = k.model.base, top = k.mass.y1;
  const front = k.detail.walls.find((w) => facing(w) > 0.9), rear = k.detail.walls.find((w) => facing(w) < -0.9);
  if (!front) return;
  if (!k.col) D.budget(k, [2400, 500, 150]);
  porch(k, front);
  if (!k.col) gable(k, front.e, CFG.gable, 2.8, top, Math.min(2.2, k.detail.roof.top - top - 0.4));
  const patios = rear ? [rear.e.len / 2 - 2.9, rear.e.len / 2 + 2.9] : [];
  if (rear && (lod < 2 || k.col)) for (const c of patios) patio(k, rear, c);
  if (k.col) return;
  const Y = k.mass.y0;
  for (const w of k.detail.walls) {
    const e = w.e, strip = (s0: number, s1: number, y0: number, y1: number) => { if (s1 - s0 < 0.05) return; if (lod) face(k, e, s0, s1, y0, y1, 0.025); else m.relief(e, s0, s1, y0, y1, 0.025, true); };
    m.paint(w.style.plinth);
    let from = 0;
    const open: [number, number][] = w === rear ? patios.map((c) => [c - 1.0, c + 1.0]) : k.doors.filter((q) => q.wall === w).map((d): [number, number] => [d.s - d.w / 2, d.s + d.w / 2]).sort((p, q) => p[0] - q[0]);
    for (const [p, q] of open) { strip(from, p, Y - 0.4, Y + 0.7); strip(p, q, Y - 0.4, Y + (w === rear ? 0.2 : 0)); from = q; }
    strip(from, e.len, Y - 0.4, Y + 0.7);
    if (lod < 2 && w !== front) { m.paint(TRIM); strip(0, e.len, Y + 3.05, Y + 3.25); }
  }
  if (lod > 1) return;
  for (const w of k.detail.walls) {
    const e = w.e;
    m.paint(TRIM);
    for (const s of [0, e.len - 0.16]) { if (lod) face(k, e, s, s + 0.16, B + 0.7, top - 0.25, 0.03); else m.relief(e, s, s + 0.16, B + 0.7, top - 0.25, 0.03, true); }
    if (Math.abs(facing(w)) > 0.1) continue;
    if (lod) face(k, e, 0, e.len, top - 0.2, top, 0.04); else m.relief(e, 0, e.len, top - 0.2, top, 0.04);
    const c = e.len / 2;
    face(k, e, c - 0.42, c + 0.42, top + 0.6, top + 1.6, 0.03);
    m.paint(VENT); face(k, e, c - 0.3, c + 0.3, top + 0.72, top + 1.48, 0.05);
  }
  if (lod === 0) {
    D.eaves(k, k.detail.walls.filter((w) => Math.abs(facing(w)) > 0.9), { frieze: 0.25, color: TRIM });
    D.surround(k, D.windows(k, k.detail.walls), { casing: 0.12, head: false, sill: 'wood', color: TRIM });
  }
}

export default {
  id: 'osm:way/1312435605',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', noSteps: true, trim: true });
    for (const d of model.doors ?? []) for (let o = CFG.depth; o <= 12; o += 0.2) {
      const [x, z] = pt2(d.wall.e, d.s, o);
      if (city.geo.roadsNear(x, z, 8).some((h) => h.dist < h.road.width / 2 + 0.05)) { walks.set(d, o); break; }
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
