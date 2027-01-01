import { SURF, at, pt2, shade, type City, type Door, type Model, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';
const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const CONCRETE = paint(0xb4afa5, SURF.concrete);
const P = (e: Edge, s: number, y: number, o = 0): P3 => at(e, s, y, o);
function front(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }
function flat(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { m.faceTo([P(e, s0, y, o0), P(e, s1, y, o0), P(e, s1, y, o1), P(e, s0, y, o1)], 0, up, 0); }
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { m.faceTo([P(e, s, y0, o0), P(e, s, y0, o1), P(e, s, y1, o1), P(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir); }
function slabOn(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else front(k.m, e, s0, s1, y0, y1, d);
}
function gableRoof(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, o0: number, o1: number, roof: Surf, face: Surf, trim: Surf, ov = 0.3, back = false) {
  const { m, lod } = k, sl = rise / hw, x = hw + ov, ye = y - ov * sl, of = o1 + ov;
  for (const sg of [-1, 1]) {
    const q = [P(e, c + sg * x, ye, o0), P(e, c + sg * x, ye, of), P(e, c, y + rise, of), P(e, c, y + rise, o0)];
    m.paint(roof).faceTo(q, e.tx * sg * sl, 1, e.tz * sg * sl);
    if (lod < 2) {
      const dn = (p: P3, d: number): P3 => [p[0], p[1] - d, p[2]];
      m.paint(trim).faceTo([q[1], q[2], dn(q[2], 0.24), dn(q[1], 0.24)], e.nx, 0, e.nz);
      m.faceTo([q[0], q[1], dn(q[1], 0.18), dn(q[0], 0.18)], e.tx * sg, 0, e.tz * sg);
      if (lod === 0) m.paint(paint(shade(trim.c, 0.9))).faceTo([P(e, c + sg * x, ye - 0.2, o1), P(e, c + sg * x, ye - 0.2, of), P(e, c, y + rise - 0.2, of), P(e, c, y + rise - 0.2, o1)], -e.tx * sg * sl, -1, -e.tz * sg * sl);
    }
  }
  m.paint(face).faceTo([P(e, c - hw, y, o1), P(e, c + hw, y, o1), P(e, c, y + rise, o1)], e.nx, 0, e.nz);
  if (back) m.faceTo([P(e, c - hw, y, o0), P(e, c + hw, y, o0), P(e, c, y + rise, o0)], -e.nx, 0, -e.nz);
}
function vent(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, trim: Surf, o = 0) {
  if (k.lod > 1) return;
  const { m } = k;
  m.paint(trim); front(m, e, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.1, y + h + 0.1, o + 0.03);
  m.paint(paint(0x6e6c68, SURF.louver)); front(m, e, c - w / 2, c + w / 2, y, y + h, o + 0.05);
}
const REACH = new WeakMap<Door, number>();
function findWalks(city: City, model: Model) {
  for (const d of model.doors ?? []) for (let t = 0.5; t < 20; t += 0.1) {
    const [x, z] = pt2(d.wall.e, d.s, t);
    if (city.geo.roadsNear(x, z, 4).some((h) => h.road.kind === 'footway' && h.dist < h.road.width / 2)) { REACH.set(d, t); break; }
  }
}
function walk(k: MassSite, d: Door, c: number, hw: number, from: number) {
  const to = REACH.get(d);
  if (k.col || k.lod > 1 || to === undefined || to - from < 0.3) return;
  const { m } = k, e = d.wall.e, n = Math.max(1, Math.ceil((to - from) / (k.lod ? 4 : 1.5)));
  const G = (s: number, o: number, up: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + up, z]; };
  m.paint(CONCRETE);
  for (let i = 0; i < n; i++) {
    const a = from + ((to - 0.05 - from) * i) / n, b = from + ((to - 0.05 - from) * (i + 1)) / n;
    m.faceTo([G(c - hw, a, 0.04), G(c + hw, a, 0.04), G(c + hw, b, 0.04), G(c - hw, b, 0.04)], 0, 1, 0);
    if (k.lod === 0) for (const sg of [-1, 1]) { const s = c + sg * hw; m.faceTo([G(s, a, -0.2), G(s, b, -0.2), G(s, b, 0.04), G(s, a, 0.04)], e.tx * sg, 0, e.tz * sg); }
  }
}
const BACK = new WeakMap<Wall, (s: number) => number | undefined>();
function findBacks(city: City, model: Model) {
  for (const d of model.detail ?? []) for (const w of d.walls) {
    const seen = new Map<number, number | undefined>();
    BACK.set(w, (s) => {
      if (!seen.has(s)) {
        seen.set(s, undefined);
        for (let t = 1; t < 12; t += 0.2) {
          const [x, z] = pt2(w.e, s, t);
          if (city.geo.roadsNear(x, z, 4).some((h) => h.road.kind === 'footway' && h.dist < h.road.width / 2)) { seen.set(s, t); break; }
        }
      }
      return seen.get(s);
    });
  }
}
function backPatio(k: MassSite, w: Wall, c: number, hw: number, d: number, links: number[] = [c]): number {
  const { m } = k, e = w.e, g = k.groundY(...pt2(e, c, 1.2)), y = Math.max(g + 0.1, Math.min(k.model.base + 0.15, g + 0.3));
  if (k.lod > 1 && !k.col) return y;
  m.paint(CONCRETE); m.ebox(e, c - hw, c + hw, g - 0.6, y, 0, d, 1);
  if (k.col) return y;
  for (const s of links) {
    const to = BACK.get(w)?.(s);
    if (to === undefined || to - d < 0.3) continue;
    const G = (q: number, o: number, up: number): P3 => { const [x, z] = pt2(e, q, o); return [x, k.groundY(x, z) + up, z]; };
    const n = Math.max(1, Math.ceil((to - d) / (k.lod ? 5 : 1.5)));
    for (let i = 0; i < n; i++) {
      const a = d - 0.05 + ((to - d) * i) / n, b = d - 0.05 + ((to - d) * (i + 1)) / n;
      m.faceTo([G(s - 0.6, a, 0.04), G(s + 0.6, a, 0.04), G(s + 0.6, b, 0.04), G(s - 0.6, b, 0.04)], 0, 1, 0);
      if (k.lod === 0) for (const sg of [-1, 1]) m.faceTo([G(s + sg * 0.6, a, -0.2), G(s + sg * 0.6, b, -0.2), G(s + sg * 0.6, b, 0.04), G(s + sg * 0.6, a, 0.04)], e.tx * sg, 0, e.tz * sg);
    }
  }
  return y;
}
function backDoor(k: MassSite, e: Edge, c: number, y: number, wall: Surf, trim: Surf, side = 0) {
  const { m, lod } = k, top = y + 2.4, d = 1.3, rise = 0.5, hw = side ? 1.0 : 0.8, a = c - hw, b = c + hw;
  const sw = c + side * (hw - 0.1);
  if (k.col) { if (side) m.ebox(e, sw - 0.08, sw + 0.08, y, top, 0, d - 0.1, 1); return; }
  if (lod > 1) return;
  m.paint(trim); slabOn(k, e, c - 0.6, c + 0.6, y, y + 2.22, 0.05);
  m.paint(paint(0x5b4638)); front(m, e, c - 0.47, c + 0.47, y, y + 2.1, 0.07);
  if (lod === 0) {
    m.paint(paint(0x2c3238, SURF.glass)); front(m, e, c - 0.3, c + 0.3, y + 1.0, y + 1.92, 0.08);
    m.paint(paint(0x3a3a3a, SURF.metal)).relief(e, c + 0.36, c + 0.41, y + 0.95, y + 1.05, 0.12, true);
  }
  m.paint(k.detail.style.roof).faceTo([P(e, a, top, d), P(e, b, top, d), P(e, b, top + rise, 0), P(e, a, top + rise, 0)], e.nx * 0.4, 1, e.nz * 0.4);
  m.paint(trim); front(m, e, a, b, top - 0.16, top, d);
  for (const [s, dir] of [[a, -1], [b, 1]]) m.faceTo([P(e, s, top - 0.16, 0), P(e, s, top - 0.16, d), P(e, s, top, d), P(e, s, top + rise, 0)], e.tx * dir, 0, e.tz * dir);
  if (lod === 0) { m.paint(paint(shade(trim.c, 0.88))); flat(m, e, a, b, top - 0.16, 0, d, -1); }
  if (side) {
    m.paint(wall).ebox(e, sw - 0.08, sw + 0.08, y, top - 0.16, 0, d - 0.1, 3);
    m.paint(trim); front(m, e, sw - 0.09, sw + 0.09, y, top - 0.16, d - 0.08);
    const q = c - side * (hw - 0.12);
    if (lod === 0) m.ebox(e, q - 0.07, q + 0.07, y, top - 0.16, d - 0.26, d - 0.12, 3); else front(m, e, q - 0.07, q + 0.07, y, top - 0.16, d - 0.12);
  } else if (lod === 0) {
    m.paint(trim);
    for (const q of [a + 0.1, b - 0.1]) { m.beam(P(e, q, top - 0.85, 0.05), P(e, q, top - 0.16, d * 0.75), 0.09); m.relief(e, q - 0.05, q + 0.05, top - 0.95, top - 0.16, 0.1, true); }
  }
}

const CFG: { u: number[]; n: number[]; trim: number; pier: number } = {"u": [-0.01695, -0.99986], "n": [0.99986, -0.01695], "trim": 14999506, "pier": 11311497};
const TRIM = paint(CFG.trim), SOFT = paint(shade(CFG.trim, 0.88)), PLINTH = paint(CFG.pier, SURF.brick2);
const facing = (w: Wall) => w.e.nx * CFG.n[0] + w.e.nz * CFG.n[1];
const dirOf = (e: Edge) => Math.sign(e.tx * CFG.u[0] + e.tz * CFG.u[1]);

function build(k: MassSite) {
  const { m, lod } = k, B = k.model.base, top = k.mass.y1, roof = k.detail.style.roof;
  const w = k.detail.walls.find((q) => facing(q) > 0.9), r = k.detail.walls.find((q) => facing(q) < -0.9);
  if (!w || !r) return;
  const e = w.e, L = e.len, c = L / 2, wall = w.style.wall, d = 2.2, y = B + 2.95, rise = 1.1, po = d - 0.25;
  const g = k.groundY(...pt2(e, c, d)), fl = Math.max(g + 0.08, k.doors[0] ? k.doors[0].ground : g);
  const rc = r.e.len / 2, rear = [-1, 1].map((sg) => rc + sg * 2.95);
  m.paint(TRIM);
  for (const s of [0.3, c, L - 0.3]) {
    if (lod > 1 && !k.col) front(m, e, s - 0.16, s + 0.16, g, y - 0.2, po + 0.16);
    else m.ebox(e, s - 0.16, s + 0.16, g - 0.5, y - 0.25, po - 0.16, po + 0.16, 3);
    if (lod === 0 && !k.col) { m.ebox(e, s - 0.2, s + 0.2, g, fl + 0.4, po - 0.2, po + 0.2, 1); m.ebox(e, s - 0.19, s + 0.19, y - 0.45, y - 0.3, po - 0.19, po + 0.19, 2); }
  }
  if (!k.col) {
    D.budget(k, [1500, 250, 80]);
    m.paint(CONCRETE); m.ebox(e, 0, L, g - 0.6, fl, 0, d, 1);
    const door = k.doors.find((o) => (o.s - c) * dirOf(e) > 0);
    if (door) walk(k, door, door.s, 0.8, d - 0.05);
    const side = k.detail.walls.find((q) => (q.e.nx * CFG.u[0] + q.e.nz * CFG.u[1]) < -0.9);
    if (side && lod < 2) {
      const q = side.e, o = ((q.tx * e.nx + q.tz * e.nz) > 0 ? q.len + 1.2 : -1.2), to = BACK.get(side)?.(o);
      if (to !== undefined && to > 0.5) {
        const G = (a: number, b: number, up: number): P3 => { const [x, z] = pt2(q, o + a, b); return [x, k.groundY(x, z) + up, z]; };
        const n = Math.ceil(to / 1.5);
        for (let i = 0; i < n; i++) {
          const a = (to * i) / n - (i ? 0 : 0.05), b = (to * (i + 1)) / n;
          m.faceTo([G(-0.7, a, 0.04), G(0.7, a, 0.04), G(0.7, b, 0.04), G(-0.7, b, 0.04)], 0, 1, 0);
          if (lod === 0) for (const sg of [-1, 1]) m.faceTo([G(sg * 0.7, a, -0.2), G(sg * 0.7, b, -0.2), G(sg * 0.7, b, 0.04), G(sg * 0.7, a, 0.04)], q.tx * sg, 0, q.tz * sg);
        }
      }
    }
    const sl = rise / d, Q = (dn: number): P3[] => [P(e, -0.1, y - dn, d), P(e, L + 0.1, y - dn, d), P(e, L + 0.1, y + rise - dn, 0), P(e, -0.1, y + rise - dn, 0)];
    m.paint(roof).faceTo(Q(0), e.nx * sl, 1, e.nz * sl);
    if (lod < 2) {
      m.paint(SOFT).faceTo(Q(0.18), -e.nx * sl, -1, -e.nz * sl);
      m.paint(TRIM); front(m, e, -0.1, L + 0.1, y - 0.18, y, d);
      m.ebox(e, 0.1, L - 0.1, y - 0.32, y - 0.05, po - 0.12, po + 0.12, 2);
      for (const [s, dir] of [[-0.1, -1], [L + 0.1, 1]]) {
        m.paint(TRIM).faceTo([P(e, s, y - 0.18, d), P(e, s, y, d), P(e, s, y + rise, 0), P(e, s, y + rise - 0.18, 0)], e.tx * dir, 0, e.tz * dir);
        const q = s - dir * 0.2;
        m.paint(wall).faceTo([P(e, q, y - 0.28, 0), P(e, q, y - 0.28, po), P(e, q, y + 0.25 * sl - 0.1, po), P(e, q, y + rise - 0.1, 0)], e.tx * dir, 0, e.tz * dir);
        m.paint(TRIM); cheek(m, e, q + dir * 0.02, y - 0.32, y - 0.12, 0, po, dir);
      }
    }
    const gc = c - dirOf(e) * 2.6;
    gableRoof(k, e, gc, 2.6, top, 2.1, -5.5, 0.06, roof, wall, TRIM, 0.3);
    vent(k, e, gc, top + 0.55, 0.55, 0.7, TRIM, 0.06);
    m.paint(PLINTH);
    for (const q of k.detail.walls) {
      if (lod > 1 && q !== w) continue;
      const gaps = (q === r ? rear : k.doors.filter((o) => o.wall === q).map((o) => o.s)).sort((a, b) => a - b);
      let a = 0;
      for (const s of [...gaps, q.e.len + 0.6]) { if (s - 0.6 - a > 0.05) slabOn(k, q.e, a, s - 0.6, B - 0.6, B + 0.8, 0.05); a = s + 0.6; }
    }
    if (lod < 2) {
      m.paint(TRIM); slabOn(k, e, gc - 2.6, gc + 2.6, top - 0.1, top + 0.15, 0.1);
      for (const o of k.doors) D.entrance(k, o, { kind: 'casing', head: 'plain', width: 0.12, color: TRIM });
      const walls = D.outerWalls(k, { min: 3 });
      D.eaves(k, walls, { frieze: 0.25, color: TRIM, rakes: false });
      m.paint(TRIM);
      for (const q of walls) {
        for (const s of [0, q.e.len - 0.15]) slabOn(k, q.e, s, s + 0.15, B + 0.8, top - 0.3, 0.04);
        if (Math.abs(facing(q)) < 0.1) { vent(k, q.e, q.e.len / 2, top + 0.6, 0.6, 0.8, TRIM); m.paint(TRIM); slabOn(k, q.e, 0, q.e.len, top - 0.3, top, 0.06); }
      }
      D.surround(k, D.windows(k, lod ? [w] : walls), { casing: 0.12, head: false, sill: 'wood', color: TRIM });
    }
  }
  for (const s of rear) backDoor(k, r.e, s, backPatio(k, r, s, 1.8, 2.4), wall, TRIM, Math.sign(s - rc));
}

export default {
  id: 'osm:way/1312435596',
  style(st) { if (st.ground) { st.ground.frontOnly = false; st.ground.street = false; } },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: (d) => d.src?.treatment === 'flush' }); findWalks(city, model); findBacks(city, model); },
  draw: build,
  collide: build,
} satisfies Site;
