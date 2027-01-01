
import { MODE, SURF, at, cloneStyle, edgeAB, pt2, shade, type City, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Reg, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const FRAME = paint(0x2a2827);
const WHITE = paint(0xeeede8);
const SOFFIT = paint(0xb4ad9f);
const FASCIA = paint(0x7d7468);
const SHINGLE = paint(0x555458, SURF.shingle);
const RAIL = paint(0x34566e, SURF.metal);
const STEP = paint(0x86684f, SURF.concrete);
const CONC = paint(0x9a948a, SURF.concrete);
const SHIFT = 0.65;
const HALF = 1.6, LAND = 1.4, TREAD = 0.48;
const SKIRT = 3.3;

const dim = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });
const front = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);

type Panel = NonNullable<Wall['fit']>['panels'][number];
interface Front { o: Door; e: Edge; c: number; low: Panel[]; up: Panel[]; mid: Panel; brick: Surf; walk: number; treads: [number, number, number][]; foot: number; soffit: number; over: number }
const fronts = new WeakMap<Detail, Front>();
const isEntry = (o: Door) => !!o.main && o.kind === 'flush' && o.rise >= 0.2;

function dutchGable(d: Detail, e: Edge) {
  const R = d.roof, y = R.eave, H = R.top - y, W = e.len;
  const L = Math.max(...d.walls.map((w) => -((w.e.a[0] - e.a[0]) * e.nx + (w.e.a[1] - e.a[1]) * e.nz)));
  if (R.shape !== 'hipped' || d.walls.length !== 4 || H < 1 || L < 3 * SKIRT) return;
  const pitch = H / (W / 2), h = SKIRT * pitch, a = SKIRT, b = W - SKIRT, c = W / 2;
  const C = d.walls.map((w) => ({ p: w.e.a, u: (w.e.a[0] - e.a[0]) * e.tx + (w.e.a[1] - e.a[1]) * e.tz, v: -((w.e.a[0] - e.a[0]) * e.nx + (w.e.a[1] - e.a[1]) * e.nz) }));
  const near = (u: number, v: number) => C.reduce((m, q) => (Math.hypot(q.u - u, q.v - v) < Math.hypot(m.u - u, m.v - v) ? q : m)).p;
  const A0 = near(0, 0), A1 = near(W, 0), B0 = near(0, L), B1 = near(W, L);
  const P = (u: number, v: number, k: number): P3 => {
    const s = u / W, t = v / L, mix = (i: 0 | 1) => (A0[i] + (A1[i] - A0[i]) * s) * (1 - t) + (B0[i] + (B1[i] - B0[i]) * s) * t;
    return [mix(0), y + k, mix(1)];
  };
  const xz = (p: P3): [number, number] => [p[0], p[2]];
  const faces: P3[][] = [[P(0, 0, 0), P(W, 0, 0), P(b, a, h), P(a, a, h)], [P(0, L, 0), P(W, L, 0), P(b, L - a, h), P(a, L - a, h)]];
  for (const [u, i] of [[0, a], [W, b]]) faces.push([P(u, 0, 0), P(u, L, 0), P(i, L - a, h), P(i, a, h)], [P(i, a, h), P(i, L - a, h), P(c, L - a, H), P(c, a, H)]);
  const walls = [
    { e: edgeAB(xz(P(a, a, h)), xz(P(b, a, h))), pts: [P(a, a, h), P(b, a, h), P(c, a, H)], surf: d.style.wall },
    { e: edgeAB(xz(P(b, L - a, h)), xz(P(a, L - a, h))), pts: [P(b, L - a, h), P(a, L - a, h), P(c, L - a, H)], surf: d.style.wall },
  ];
  const heightAt = (x: number, z: number) => {
    const u = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, v = -((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz);
    const side = Math.min(u, W - u), end = Math.min(v, L - v);
    return y + Math.max(0, Math.min(side, end < SKIRT ? end : W)) * pitch;
  };
  d.roof = { ...R, faces, walls, flat: [], ridges: [[P(c, a, H), P(c, L - a, H)]], withGable: undefined, heightAt };
}

function rakes(k: MassSite) {
  const { m, detail: d } = k;
  for (const g of d.roof.walls) {
    const [A, B, C] = g.pts, out = (p: P3, dy = 0): P3 => [p[0] + g.e.nx * 0.25, p[1] + dy, p[2] + g.e.nz * 0.25];
    for (const Q of [A, B]) {
      m.paint(d.style.roof).faceTo([Q, C, out(C), out(Q)], 0, 1, 0);
      m.paint(d.style.trim).faceTo([out(Q), out(C), out(C, -0.16), out(Q, -0.16)], g.e.nx, 0, g.e.nz);
      if (!k.lod) m.faceTo([[Q[0], Q[1] - 0.16, Q[2]], [C[0], C[1] - 0.16, C[2]], out(C, -0.16), out(Q, -0.16)], 0, -1, 0);
    }
  }
}

function dropSeam(d: Detail, reg: Reg) {
  const st = cloneStyle(d.style), g = st.ground;
  if (!g) return;
  g.win.h = g.win.floorH - g.win.sill;
  st.win.sill = 0.1;
  st.bands = false;
  d.style = st;
  reg(d, st);
}

function findWalk(city: City, e: Edge, s: number) {
  for (let d = 2.5; d <= 9; d += 0.1) {
    const hit = city.geo.roadsNear(...pt2(e, s, d), 4).find((h) => h.dist < h.road.width / 2);
    if (hit) return hit.road.kind === 'footway' ? d + 0.15 : 0;
  }
  return 0;
}

function tuck(d: Detail, F: Front) {
  const cuts = F.o.wall.fit?.cuts ?? [];
  for (const p of [...F.up, F.mid]) {
    const top = Math.min(p.y1, F.soffit + 0.02);
    for (const c of cuts) if (!c.coat && c.s0 === p.s0 && c.s1 === p.s1 && c.y1 === p.y1) c.y1 = top;
    p.y1 = top;
  }
}

function read(city: City, d: Detail, o: Door): Front | undefined {
  const e = o.wall.e, ps = (o.wall.fit?.panels ?? []).filter((p) => p.win), c = o.s - SHIFT;
  const mid = ps.find((p) => p.depth < 0), out = ps.filter((p) => p.depth > 0).sort((p, q) => p.y0 - q.y0);
  if (!mid || out.length !== 4) return;
  const walk = findWalk(city, e, c), top = o.ground + o.rise + 0.01;
  const foot = Math.min(o.ground, city.groundY(...pt2(e, c, 3.5))), n = Math.max(3, Math.round((top - foot) / 0.15)), r = (top - foot) / n;
  const full = LAND + (n - 1) * TREAD, fit = walk ? Math.min(1, (walk - 0.6) / full) : 1;
  const treads: [number, number, number][] = [[0, LAND * fit, top]];
  for (let i = 1; i < n; i++) { const q = treads[i - 1][1]; treads.push([q, q + TREAD * fit, top - i * r]); }
  const R = d.roof, q = R.eaves.find((v) => !v.rake)?.q;
  const over = q ? Math.abs((q[3][0] - q[0][0]) * (q[1][2] - q[0][2]) - (q[3][2] - q[0][2]) * (q[1][0] - q[0][0])) / Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]) : 0;
  const soffit = q ? q[2][1] - 0.2 : R.eave;
  return { o, e, c, low: out.slice(0, 2), up: out.slice(2), mid, brick: out[0].wall, walk, treads, foot, soffit, over };
}

function steps(k: MassSite, F: Front) {
  const { m, lod } = k, { e, c, treads: T, foot } = F, a = c - HALF, b = c + HALF, g = foot - 0.6;
  const [, land, top] = T[0], end = T[T.length - 1][1], r = top - T[1][2];
  if (k.col || lod) {
    const to = k.col ? end + TREAD * 0.6 : end, low = k.col ? foot : foot + r * 0.5;
    m.paint(STEP); flat(m, e, a, b, top, 0, land, 1);
    m.faceTo([at(e, a, top, land), at(e, b, top, land), at(e, b, low, to), at(e, a, low, to)], e.nx, 1, e.nz);
    if (!k.col) front(m, e, a, b, g, low, to);
    for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, g, 0), at(e, s, top, 0), at(e, s, top, land), at(e, s, low, to), at(e, s, g, to)], e.tx * d, 0, e.tz * d);
    return;
  }
  T.forEach(([p, q, y], i) => {
    const last = i === T.length - 1;
    m.paint(dim(STEP, 0.86));
    front(m, e, a, b, last ? g : y - r, y - 0.05, q);
    cheek(m, e, a, g, y - 0.05, p, q, -1); cheek(m, e, b, g, y - 0.05, p, q, 1);
    m.paint(STEP).ebox(e, a - 0.03, b + 0.03, y - 0.05, y, p, q + 0.03, 1);
  });
  m.paint(RAIL);
  const [p1, q1, y1] = T[Math.min(2, T.length - 1)];
  for (const s of [a + 0.12, b - 0.12]) {
    const A = at(e, s, top, land - 0.25), B = at(e, s, y1, (p1 + q1) / 2), up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
    m.beam(A, up(A, 0.85), 0.03); m.beam(B, up(B, 0.85), 0.03); m.beam(up(A, 0.85), up(B, 0.85), 0.035);
  }
  if (F.walk > end + 0.2) {
    const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
    m.paint(dim(CONC, 1.05)).faceTo([G(a, end - 0.1), G(b, end - 0.1), G(b, F.walk), G(a, F.walk)], 0, 1, 0);
  }
}

function hood(k: MassSite, F: Front) {
  const { m, lod } = k, { o, e, mid } = F, bay = F.up[0].depth;
  const y = Math.min(o.ground + o.rise + o.h + 0.14, mid.y0 - 0.12), t = 0.14, top = y + t, d = bay + 0.6, rise = 0.85;
  const a = mid.s0 - 0.75, b = mid.s1 + 0.75, back = mid.depth, ia = a + 0.7, ib = b - 0.7;
  const A = at(e, a, top, d), B = at(e, b, top, d), C = at(e, ib, top + rise, bay), E = at(e, ia, top + rise, bay);
  m.paint(SHINGLE);
  m.faceTo([A, B, C, E], e.nx, 1, e.nz);
  m.faceTo([A, E, at(e, a, top, bay)], -e.tx, 1, -e.tz);
  m.faceTo([B, C, at(e, b, top, bay)], e.tx, 1, e.tz);
  flat(m, e, mid.s0, mid.s1, top + rise, back, bay, 1);
  m.paint(FASCIA); front(m, e, a, b, y, top, d);
  if (lod === 2) return;
  cheek(m, e, a, y, top, bay, d, -1); cheek(m, e, b, y, top, bay, d, 1);
  m.paint(SOFFIT); flat(m, e, a, b, y, back, d, -1);
  if (lod) return;
  m.paint(dim(FASCIA, 1.15)).ebox(e, a - 0.04, b + 0.04, y + 0.04, top + 0.02, d, d + 0.08);
  const s = mid.s0 - 0.12, f = F.low[0].depth;
  m.paint(paint(0x8d8476)).ebox(e, s - 0.04, s + 0.04, o.ground + 0.05, y, f, f + 0.08, 3);
}

function disc(k: MassSite, e: Edge, s: number, y: number, r: number, o: number) {
  const n = k.lod ? 10 : 20, pts: P3[] = [];
  for (let i = 0; i < n; i++) { const q = (i / n) * Math.PI * 2; pts.push(at(e, s + Math.cos(q) * r, y + Math.sin(q) * r, o)); }
  k.m.paint(WHITE).faceTo(pts, e.nx, 0, e.nz);
}

function hideLamp(m: MeshBuf, o: Door) {
  const e = o.wall.e, s = o.s + o.w / 2 + 0.45, y = o.ground + o.rise + 1.8;
  for (let i = 0; i < m.nv; i++) {
    const j = i * 10, h = m.f[j + 1];
    if (h < y - 0.01 || h > y + 0.37) continue;
    const dx = m.f[j] - e.a[0], dz = m.f[j + 2] - e.a[1], u = dx * e.tx + dz * e.tz, d = dx * e.nx + dz * e.nz;
    if (Math.abs(u - s) > 0.11 || d < -0.01 || d > 0.26) continue;
    const q = at(e, u, h, d - 0.3);
    m.f[j] = q[0]; m.f[j + 2] = q[2];
  }
}

function glazing(k: MassSite, F: Front) {
  const { m, lod } = k, { o, e } = F, y = o.ground + o.rise, h = y + o.h;
  const db = o.s - o.w / 2, a = db - 1.4, b = o.s + o.w / 2;
  const win = { ...o.wall.style.win, frame: FRAME.c };
  if (!lod) hideLamp(m, o);
  m.paint(FRAME); front(m, e, a, b, y, h + 0.1, 0.02);
  k.pane(e, a + 0.08, db - 0.08, y + 0.8, h - 0.06, 0.04, win, MODE.punched, FRAME);
  k.pane(e, a + 0.08, db - 0.08, y + 0.1, y + 0.73, 0.04, win, MODE.punched, FRAME);
  m.paint(FRAME);
  const bar = (s0: number, s1: number, y0: number, y1: number) => (lod ? front(m, e, s0, s1, y0, y1, 0.2) : m.relief(e, s0, s1, y0, y1, 0.2));
  bar(a, a + 0.08, y, h + 0.12); bar(db - 0.13, db, y, h); bar(b, b + 0.13, y, h);
  bar(a, b + 0.13, h, h + 0.12);
  if (!lod) m.relief(e, a, db, y + 0.73, y + 0.8, 0.08);
  const cs = (a + db) / 2, cy = y + 1.5;
  disc(k, e, cs, cy, 0.46, 0.06);
  if (lod) return;
  const text = (t: string, yy: number, w: number, hh: number) => k.signs.push({ text: t, p: at(e, cs, yy, 0.075), nx: e.nx, nz: e.nz, w, h: hh, fg: 0x2b2b2b, bg: WHITE.c, serif: false, lit: false });
  text('908', cy + 0.2, 0.5, 0.22);
  text('west', cy - 0.03, 0.34, 0.11);
  text('stoughton', cy - 0.16, 0.62, 0.12);
  m.paint(paint(0xd4d6d6, SURF.metal)).relief(e, b + 0.3, b + 0.56, y + 1.2, y + 1.68, 0.04);
  m.paint(FRAME); front(m, e, b + 0.35, b + 0.43, y + 1.26, y + 1.5, 0.05); front(m, e, b + 0.35, b + 0.45, y + 1.56, y + 1.62, 0.05);
}

function bays(k: MassSite, F: Front) {
  const { m, lod } = k, { e } = F, y0 = k.mass.y0, g = k.mass.foot - 0.6;
  for (const p of F.low) {
    const f = p.depth + 0.015;
    m.paint(CONC, 0, k.gr); front(m, e, p.s0 - 0.015, p.s1 + 0.015, g, y0 + 0.12, f);
    cheek(m, e, p.s0 - 0.015, g, y0 + 0.12, 0, f, -1); cheek(m, e, p.s1 + 0.015, g, y0 + 0.12, 0, f, 1);
  }
  if (F.over > 0) {
    m.paint(SOFFIT); flat(m, e, F.mid.s0, F.mid.s1, F.soffit, F.mid.depth, 0.02, -1);
    if (lod || !k.fine) {
      m.paint(dim(k.detail.style.trim, 0.8)); flat(m, e, -F.over, e.len + F.over, F.soffit, 0, F.over, -1);
      if (!k.fine) { m.paint(k.detail.style.trim); front(m, e, -F.over, e.len + F.over, F.soffit, F.soffit + 0.2, F.over); }
    }
  }
  if (lod) return;
  const trim = dim(F.up[0].wall, 1.04);
  m.paint(paint(trim.c));
  for (const p of F.up) {
    const f = p.depth + 0.02, y = p.y0;
    front(m, e, p.s0 - 0.02, p.s1 + 0.02, y - 0.03, y + 0.08, f);
    flat(m, e, p.s0 - 0.02, p.s1 + 0.02, y - 0.03, f - 0.2, f, -1);
    for (const [s, d] of [[p.s0, -1], [p.s1, 1]]) {
      front(m, e, Math.min(s, s - d * 0.09), Math.max(s, s - d * 0.09), y + 0.08, p.y1, p.depth + 0.012);
      cheek(m, e, s + d * 0.012, y + 0.08, p.y1, p.depth - 0.09, p.depth + 0.012, d);
    }
  }
}

function farCaps(k: MassSite, F: Front) {
  const { m } = k, { e } = F, y = k.detail.roof.eave;
  for (const p of F.up) {
    if (p.y1 >= y - 0.01) continue;
    m.paint(p.wall); front(m, e, p.s0, p.s1, p.y1, y, p.depth);
    cheek(m, e, p.s0, p.y1, y, 0, p.depth, -1); cheek(m, e, p.s1, p.y1, y, 0, p.depth, 1);
    m.paint(k.detail.style.roof); flat(m, e, p.s0, p.s1, y + 0.01, 0, p.depth, 1);
  }
}

export default {
  id: 'osm:way/557570971',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', trim: true, noSteps: isEntry });
    const o = model.doors?.find(isEntry), d = o && model.detail?.[o.mass];
    if (!o || !d) return;
    dropSeam(d, reg);
    dutchGable(d, o.wall.e);
    const F = read(city, d, o);
    if (F) { tuck(d, F); fronts.set(d, F); }
  },
  draw(k) {
    const F = fronts.get(k.detail);
    if (!F) return;
    hood(k, F);
    if (k.lod === 2) { farCaps(k, F); return; }
    rakes(k); glazing(k, F); steps(k, F); bays(k, F);
    const w = F.o.wall, low = D.windows(k, w, { floor: 0 }), up = D.windows(k, w, { where: (x) => x.floor > 0 });
    D.sill(k, low, { kind: 'brick', h: 0.13, d: 0.08, color: dim(F.brick, 0.95) });
    if (!k.lod) D.casing(k, up, { width: 0.07, d: 0.04, closed: true, color: WHITE });
  },
  collide(k) {
    const F = fronts.get(k.detail);
    if (F) steps(k, F);
  },
} satisfies Site;
