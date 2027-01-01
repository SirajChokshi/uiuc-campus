
import { SURF, at, pt2, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TRIM: Surf = { s: SURF.plain, c: 0xf1efe9 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd9d6ce };
const CONC: Surf = { s: SURF.concrete, c: 0xb9b4aa };
const BASE: Surf = { s: SURF.concrete, c: 0x8f8b84 };

const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const face = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const strip = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) => {
  if (k.lod) face(k, e, a, b, y0, y1, d); else k.m.relief(e, a, b, y0, y1, d, true);
};

const walks = new WeakMap<Door, number>();

function walk(k: MassSite, d: Door, hw: number, from: number) {
  const to = walks.get(d), e = d.wall.e;
  if (!to || k.col || k.lod > 1 || to - from < 0.3) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  const n = k.lod ? 2 : Math.ceil((to - from) / 1.2), O = (i: number) => from + ((to - from) * i) / n;
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) k.m.faceTo([G(d.s - hw, O(i)), G(d.s + hw, O(i)), G(d.s + hw, O(i + 1)), G(d.s - hw, O(i + 1))], 0, 1, 0);
}

function entry(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, st = k.detail.style, c = d.s, g = d.ground, fl = g + d.rise + 0.015;
  const hw = 1.25, a = c - hw, b = c + hw, dep = 1.6, ceil = fl + d.h + 0.2, eave = ceil + 0.2, ro = dep + 0.05;
  const n = Math.max(1, Math.ceil((fl - g) / 0.18)), run = (n - 1) * 0.3, sw = 0.75;
  const posts = [a + 0.14, b - 0.14], po = dep - 0.14;
  const r0 = a, r1 = b, rise = Math.max(0.5, Math.min(0.7, k.mass.y1 - eave)), sl = rise / hw, ov = 0.25, of = ro + ov, ob = -1.2;
  const roof = () => {
    for (const q of [-1, 1]) {
      const s = c + q * (hw + ov), y0 = eave - ov * sl + 0.04, y1 = eave + rise + 0.04;
      m.paint(st.roof).faceTo([at(e, s, y0, of), at(e, c, y1, of), at(e, c, y1, ob), at(e, s, y0, ob)], e.tx * q * sl, 1, e.tz * q * sl);
      if (lod > 1) continue;
      m.paint(TRIM).faceTo([at(e, s, y0, of), at(e, c, y1, of), at(e, c, y1 - 0.18, of), at(e, s, y0 - 0.18, of)], e.nx, 0, e.nz);
      m.faceTo([at(e, s, y0, 0), at(e, s, y0, of), at(e, s, y0 - 0.14, of), at(e, s, y0 - 0.14, 0)], e.tx * q, 0, e.tz * q);
      m.paint(SOFFIT).faceTo([at(e, s, y0 - 0.16, of), at(e, c, y1 - 0.16, of), at(e, c, y1 - 0.16, 0), at(e, s, y0 - 0.16, 0)], 0, -1, 0);
    }
    m.paint(st.wall).faceTo([at(e, r0, eave, ro), at(e, r1, eave, ro), at(e, c, eave + rise, ro)], e.nx, 0, e.nz);
  };
  if (k.col) {
    m.ebox(e, a, b, g - 0.6, fl, 0, dep, 1);
    m.faceTo([at(e, c - sw, fl, dep), at(e, c + sw, fl, dep), at(e, c + sw, g, dep + run + 0.3), at(e, c - sw, g, dep + run + 0.3)], 0, 1, 0);
    for (const s of posts) m.ebox(e, s - 0.1, s + 0.1, fl, ceil, po - 0.1, po + 0.1, 3);
    return;
  }
  if (lod > 1) {
    m.paint(BASE); face(k, e, a, b, g - 0.4, fl, dep);
    m.paint(TRIM); face(k, e, r0, r1, ceil, eave, ro);
    for (const s of posts) face(k, e, s - 0.12, s + 0.12, fl, ceil, po);
    roof();
    return;
  }
  m.paint(BASE).ebox(e, a, b, g - 0.6, fl - 0.1, 0, dep, 3);
  m.paint(CONC).ebox(e, a - 0.03, b + 0.03, fl - 0.1, fl, 0, dep + 0.03, 1);
  for (let i = 1; i < n; i++) m.ebox(e, c - sw, c + sw, g - 0.6, fl - ((fl - g) * i) / n, dep + (i - 1) * 0.3, dep + i * 0.3, 1);
  walk(k, d, 0.6, dep + run - 0.05);
  m.paint(TRIM);
  for (const s of posts) {
    m.ebox(e, s - 0.1, s + 0.1, fl, ceil, po - 0.1, po + 0.1, 3);
    if (lod === 0) { m.ebox(e, s - 0.13, s + 0.13, fl, fl + 0.25, po - 0.13, po + 0.13, 1); m.ebox(e, s - 0.13, s + 0.13, ceil - 0.12, ceil, po - 0.13, po + 0.13, 2); }
  }
  m.ebox(e, r0, r1, ceil, eave, 0, ro, 3);
  m.paint(SOFFIT); flat(k, e, r0, r1, ceil, 0, ro, -1);
  roof();
  if (lod === 0) for (const s of posts) D.railing(k, d.wall, { path: [[s, fl, 0.05], [s, fl, po - 0.1]], kind: 'picket', h: 0.85, color: TRIM });
  D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM });
}

function build(k: MassSite) {
  const { m, lod } = k, Y = k.mass.y0, top = k.mass.y1;
  const d = k.doors[0];
  if (d) entry(k, d);
  if (k.col || lod > 1) return;
  for (const w of k.detail.walls) {
    const e = w.e;
    m.paint(w.style.plinth);
    if (d && d.wall === w) { strip(k, e, 0, d.s - d.w / 2, Y - 0.4, Y + 0.5, 0.025); strip(k, e, d.s + d.w / 2, e.len, Y - 0.4, Y + 0.5, 0.025); }
    else strip(k, e, 0, e.len, Y - 0.4, Y + 0.5, 0.025);
    m.paint(TRIM);
    for (const s of [0, e.len - 0.16]) strip(k, e, s, s + 0.16, Y + 0.5, top - 0.2, 0.03);
    if (Math.abs(e.nx) > 0.9) strip(k, e, 0, e.len, top - 0.2, top, 0.04);
    for (const q of w.fit?.dormers ?? []) {
      const o = -q.inset;
      for (const s of [q.s0, q.s1 - 0.14]) face(k, e, s, s + 0.14, q.y, q.head, o + 0.04);
      const L = q.lights;
      if (!L || lod) continue;
      for (let i = 0; i < L.n; i++) {
        const c = L.a + (i + 0.5) * L.bw, x0 = c - L.win.w / 2, x1 = c + L.win.w / 2, y0 = L.y + L.win.sill, y1 = y0 + L.win.h;
        m.ebox(e, x0 - 0.1, x0, y0, y1, o, o + 0.07, 3); m.ebox(e, x1, x1 + 0.1, y0, y1, o, o + 0.07, 3);
        m.ebox(e, x0 - 0.12, x1 + 0.12, y1, y1 + 0.13, o, o + 0.09);
        m.ebox(e, x0 - 0.13, x1 + 0.13, y0 - 0.07, y0, o, o + 0.12);
      }
    }
  }
  D.eaves(k, k.detail.walls, { frieze: 0.22, color: TRIM });
  if (lod === 0) D.surround(k, D.windows(k, k.detail.walls), { casing: 0.12, head: { kind: 'cap', h: 0.14, d: 0.08 }, sill: 'wood', color: TRIM });
}

export default {
  id: 'osm:way/1344839114',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', trim: true });
    for (const det of model.detail ?? []) for (const w of det.walls) for (const q of w.fit?.dormers ?? []) {
      const c = (q.s0 + q.s1) / 2, H = (t: number) => det.roof.heightAt(...pt2(w.e, c, -t));
      q.slope = 0.14;
      let t = q.inset + 0.5;
      while (t < 5.4 && H(t) < q.head + q.slope * (t - q.inset) + 0.16) t += 0.05;
      q.back = t;
    }
    for (const d of model.doors ?? []) for (let o = 2; o <= 14; o += 0.2) {
      const [x, z] = pt2(d.wall.e, d.s, o);
      if (city.geo.roadsNear(x, z, 8).some((h) => h.dist < h.road.width / 2 + 0.05)) { walks.set(d, o); break; }
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
