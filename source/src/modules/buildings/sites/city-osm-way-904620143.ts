import { MODE, SURF, at, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const NUMBER = '1501';
const CORNER: boolean = true;
const UPPER = 4.3;
const CHIMNEY: [number, number] = [1584.2, 866.8];
const VENT: [number, number] | null = null;
const REACH = 1.0;
const CELLAR: [number, number][] = [[1583.45, 877.1], [1597.0, 863.75], [1578.9, 870.4]];

const WHITE: Surf = { s: SURF.plain, c: 0xf0ede4 };
const CREAM: Surf = { s: SURF.plain, c: 0xd8d1bf };
const SHADE: Surf = { s: SURF.plain, c: 0xc9c2b0 };
const STONE: Surf = { s: SURF.dressed, c: 0xd8caa8 };
const BASE: Surf = { s: SURF.concrete, c: 0x8f877a };
const STEP: Surf = { s: SURF.concrete, c: 0xaea696 };
const LAMP: Surf = { s: SURF.lamp, c: 0xf0c878 };
const BRASS: Surf = { s: SURF.metal, c: 0x9a7a3c };
const INK: Surf = { s: SURF.plain, c: 0x2a2622 };
const PALE: Surf = { s: SURF.plain, c: 0x7f878a };
const PALE2: Surf = { s: SURF.plain, c: 0x9a9f9e };
const DIGITS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 5: 'afgcd', 6: 'afgedc' };

function pen(k: MassSite, e: Edge, o: number) {
  const m = k.m;
  const P = (s: number, y: number, d: number): P3 => at(e, s, y, o + d);
  const quad = (a: number, b: number, y0: number, y1: number, d: number) => m.wall(e, a, b, y0, y1, a, y0, o + d);
  const side = (s: number, y0: number, y1: number, d0: number, d1: number, g: number) => m.faceTo([P(s, y0, d0), P(s, y0, d1), P(s, y1, d1), P(s, y1, d0)], e.tx * g, 0, e.tz * g);
  const flat = (a: number, b: number, y: number, d0: number, d1: number, g: number) => m.faceTo([P(a, y, d0), P(b, y, d0), P(b, y, d1), P(a, y, d1)], 0, g, 0);
  const box = (a: number, b: number, y0: number, y1: number, d0: number, d1: number, mask = 7) => {
    quad(a, b, y0, y1, d1);
    if (k.lod > 0) return;
    if (mask & 1) flat(a, b, y1, d0, d1, 1);
    if (mask & 2) flat(a, b, y0, d0, d1, -1);
    if (mask & 4) { side(a, y0, y1, d0, d1, -1); side(b, y0, y1, d0, d1, 1); }
  };
  return { P, quad, side, flat, box };
}
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
function wallAt(k: MassSite, x: number, z: number): Wall | undefined {
  return k.detail.walls.find((w) => { const s = along(w.e, x, z); return !w.ring && Math.abs(outOf(w.e, x, z)) < 0.4 && s > -0.1 && s < w.e.len + 0.1; });
}

function landing(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, o = d.seat ?? 0, y = d.ground + d.rise + 0.004, hw = 1.15, c = 0.3, f = o + REACH;
  m.paint(STEP);
  if (k.col || k.lod) { m.ebox(e, d.s - hw, d.s + hw, d.ground - 0.6, y, 0, f, 1); return; }
  const ring: [number, number][] = [[-hw, 0], [-hw, f - c], [-hw + c, f], [hw - c, f], [hw, f - c], [hw, 0]];
  m.faceTo(ring.map(([s, q]) => at(e, d.s + s, y, q)), 0, 1, 0);
  for (let i = 0; i < ring.length - 1; i++) {
    const [a, p] = ring[i], [b, q] = ring[i + 1], ds = (q - p), dq = -(b - a);
    const nx = e.tx * -ds + e.nx * -dq, nz = e.tz * -ds + e.nz * -dq;
    m.faceTo([at(e, d.s + a, d.ground - 0.6, p), at(e, d.s + b, d.ground - 0.6, q), at(e, d.s + b, y, q), at(e, d.s + a, y, p)], nx, 0, nz);
  }
}

function entry(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, o = d.seat ?? 0, s = d.s, y = d.ground + d.rise, hw = d.w / 2, top = y + d.h;
  const { P, quad, side, flat, box } = pen(k, e, o);
  const J = hw + 0.16, Q = J + 0.3, frieze = top + 0.36, crown = 0.36, W = Q + 0.04;
  if (k.lod === 2) { m.paint(WHITE); quad(s - Q, s + Q, y, frieze + 0.2, 0.2); return; }
  landing(k, d);
  const near = k.lod === 0;
  const L = 0.17, g0 = s - hw + 0.1, g1 = s + hw - 0.1, gy = y + 0.62, gt = top - 0.1;
  m.paint(WHITE);
  quad(s - hw, s + hw, y, gy, L); quad(s - hw, g0, gy, top, L); quad(g1, s + hw, gy, top, L); quad(g0, g1, gt, top, L);
  m.paint(PALE); quad(g0, g1, gy, y + 1.26, L);
  m.paint(PALE2); quad(g0, g1, y + 1.26, gt, L);
  m.paint(WHITE); quad(g0, g1, y + 1.22, y + 1.3, L + 0.006);
  if (near) {
    m.paint(CREAM); quad(g0 + 0.05, g1 - 0.05, y + 0.14, gy - 0.12, L + 0.004);
    m.paint(BRASS); box(g0 - 0.08, g0 - 0.03, y + 1.0, y + 1.14, L, L + 0.05);
  }
  const jd = 0.3, pd = 0.4;
  m.paint(CREAM);
  quad(s - J, s - hw, y, top, jd); quad(s + hw, s + J, y, top, jd); quad(s - J, s + J, top, frieze, jd);
  if (near) {
    m.paint(SHADE);
    side(s - hw, y, top, L, jd, 1); side(s + hw, y, top, L, jd, -1); flat(s - hw, s + hw, top, L, jd, -1);
    m.paint(WHITE); box(s - hw - 0.06, s - hw, y, top, jd, jd + 0.03, 4); box(s + hw, s + hw + 0.06, y, top, jd, jd + 0.03, 4); box(s - hw - 0.06, s + hw + 0.06, top, top + 0.06, jd, jd + 0.03, 2);
  }
  m.paint(WHITE);
  for (const g of [-1, 1]) {
    const a = g < 0 ? s - Q : s + J, b = a + 0.3;
    box(a, b, y, frieze, 0, pd, 4);
    if (near) {
      box(a - 0.025, b + 0.025, y, y + 0.26, 0, pd + 0.04, 5);
      box(a - 0.03, b + 0.03, top + 0.04, top + 0.12, 0, pd + 0.04, 7);
      box(a - 0.03, b + 0.03, frieze - 0.08, frieze, 0, pd + 0.04, 6);
      m.paint(SHADE);
      for (let i = 0; i < 3; i++) { const c = a + 0.075 + i * 0.075; quad(c - 0.014, c + 0.014, y + 0.36, top - 0.06, pd + 0.004); }
      m.paint(WHITE);
    }
  }
  const n = near ? 10 : 4, spring = frieze + 0.1, th = 0.11, out = 0.52, back = 0.4;
  const arc = (i: number, w: number, r: number, b0: number, dd: number) => { const t = (i / n) * 2 - 1; return P(s + t * w, b0 + r * (1 - t * t), dd); };
  const face: P3[] = [P(s - W + th, frieze, back)];
  for (let i = 0; i <= n; i++) face.push(arc(i, W - th, crown - th, spring - 0.04, back));
  face.push(P(s + W - th, frieze, back));
  m.paint({ s: SURF.plain, c: 0xe2ddcf }); m.faceTo(face, e.nx, 0, e.nz);
  m.paint(WHITE);
  box(s - W - 0.04, s + W + 0.04, frieze - 0.02, frieze + 0.06, 0, out + 0.02, 7);
  for (let i = 0; i < n; i++) {
    const a = arc(i, W, crown, spring, out), b = arc(i + 1, W, crown, spring, out);
    const c = arc(i, W - th, crown - th, spring - 0.04, out), f = arc(i + 1, W - th, crown - th, spring - 0.04, out);
    m.faceTo([a, b, f, c], e.nx, 0, e.nz);
    m.faceTo([a, b, arc(i + 1, W, crown, spring, 0), arc(i, W, crown, spring, 0)], 0, 1, 0);
    if (near) m.faceTo([c, f, arc(i + 1, W - th, crown - th, spring - 0.04, back), arc(i, W - th, crown - th, spring - 0.04, back)], 0, -1, 0);
  }
  box(s - W, s - W + th, frieze + 0.06, spring, 0, out, 4); box(s + W - th, s + W, frieze + 0.06, spring, 0, out, 4);
  if (!near) return;
  m.paint(BRASS); box(s - 0.11, s + 0.11, frieze + 0.24, frieze + 0.28, back, 0.58, 7);
  m.paint(LAMP); box(s - 0.09, s + 0.09, frieze + 0.12, frieze + 0.24, back + 0.02, 0.56, 6);
  if (k.close) {
    m.paint(INK);
    [...NUMBER].forEach((ch, i) => {
      const x = s + (i - 2) * 0.1 + 0.015, b = top + 0.15, w = 0.065, h = 0.12, t = 0.016, dd = jd + 0.004;
      const on = DIGITS[ch] ?? '';
      if (on.includes('a')) quad(x, x + w, b + h - t, b + h, dd);
      if (on.includes('g')) quad(x, x + w, b + h / 2 - t / 2, b + h / 2 + t / 2, dd);
      if (on.includes('d')) quad(x, x + w, b, b + t, dd);
      if (on.includes('f')) quad(x, x + t, b + h / 2, b + h, dd);
      if (on.includes('b')) quad(x + w - t, x + w, b + h / 2, b + h, dd);
      if (on.includes('e')) quad(x, x + t, b, b + h / 2, dd);
      if (on.includes('c')) quad(x + w - t, x + w, b, b + h / 2, dd);
    });
  }
}

function gablet(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, { P } = pen(k, e, 0), y = k.mass.y1 - 0.22, hw = 1.4, rise = 0.55, f = 0.45, back = -2.4, s = d.s;
  const L = P(s - hw, y, f), R = P(s + hw, y, f), T = P(s, y + rise, f);
  m.paint(CREAM); m.faceTo([L, R, T], e.nx, 0, e.nz);
  m.paint(k.detail.style.roof);
  m.faceTo([L, T, P(s, y + rise, back), P(s - hw, y, back)], -e.tx, 2, -e.tz);
  m.faceTo([R, T, P(s, y + rise, back), P(s + hw, y, back)], e.tx, 2, e.tz);
  if (k.lod) return;
  m.paint(CREAM); m.faceTo([L, R, P(s + hw, y, 0), P(s - hw, y, 0)], 0, -1, 0);
  m.paint({ s: SURF.louver, c: 0xa8a294 });
  m.faceTo([P(s - hw + 0.5, y + 0.1, f + 0.01), P(s + hw - 0.5, y + 0.1, f + 0.01), P(s, y + rise - 0.12, f + 0.01)], e.nx, 0, e.nz);
}

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 1, rows: 1, trim: WHITE.c, trimBits: 0, frame: WHITE.c, frameW: 0.05, band: 0, group: 1, shutter: 0, accent: 0, lift: 0.9, barred: true, uneven: 0 };
  const id = k.kit.id(`s${k.model.id}|${w}|${h}`, win);
  k.m.paint(WHITE, id, b - a).wall(e, a, b, y0, y1, 0, 0, o);
}

function rooftop(k: MassSite) {
  const m = k.m, R = k.detail.roof, wall = k.detail.style.wall;
  const [cx, cz] = CHIMNEY, cy = R.heightAt(cx, cz), top = R.top + 1.9;
  m.paint(wall).box(cx, cy - 1, cz, 0.85, top - cy + 1, 0.7);
  if (k.lod > 1) return;
  m.paint({ s: wall.s, c: shade(wall.c, 0.9) }).box(cx, top - 0.45, cz, 0.97, 0.2, 0.82, 1, 0, 0);
  m.paint(BASE).box(cx, top, cz, 0.95, 0.12, 0.8, 1, 0, 0);
  if (k.lod === 0) m.paint(INK).box(cx, top + 0.12, cz, 0.5, 0.02, 0.4);
  if (!VENT) return;
  const [vx, vz] = VENT, vy = R.heightAt(vx, vz);
  m.paint({ s: SURF.louver, c: 0x55584f }).box(vx, vy - 0.6, vz, 1.2, 0.95, 1.0);
  m.paint({ s: SURF.metal, c: 0x7d7b74 }).box(vx, vy + 0.35, vz, 1.32, 0.08, 1.12, 1, 0, 0);
}

function windows(k: MassSite, w: Wall, upper: number) {
  const m = k.m, e = w.e;
  for (const q of D.windows(k, w)) {
    if (q.zone !== 'panel') continue;
    const { quad, box } = pen(k, e, q.o);
    const seat = q.win && m.facade ? m.facade.seat(q.win) : 0;
    if (q.width > 1.6) {
      const c = q.width * 0.26, d = seat ? seat - 0.02 : 0.02, mid = (q.y0 + q.y1) / 2;
      m.paint(WHITE);
      for (const g of [-1, 1]) {
        box(q.s + g * c - 0.06, q.s + g * c + 0.06, q.y0, q.y1, d - 0.04, d + 0.02, 4);
        if (k.lod === 0) quad(g < 0 ? q.s0 : q.s + c, g < 0 ? q.s - c : q.s1, mid - 0.03, mid + 0.03, d);
      }
    }
    if (k.lod) continue;
    if (Math.abs(q.y0 - upper) > 0.1) D.sill(k, q, { kind: 'stone', h: 0.12, d: 0.08, ext: 0.07, color: STONE });
  }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  D.budget(k, [1500, 200, 40]);
  entry(k, d);
  rooftop(k);
  if (!CORNER) gablet(k, d);
  const walls = D.outerWalls(k), upper = k.model.base + UPPER;
  if (k.lod > 1) return;
  windows(k, d.wall, upper);
  for (const w of walls) if (w !== d.wall) windows(k, w, upper);
  const course = { y: upper - 0.06, h: 0.14, d: 0.06, color: STONE, avoid: false };
  D.course(k, walls.filter((w) => w !== d.wall), { ...course, returns: 0 });
  k.m.paint(WHITE);
  for (const w of walls) k.m.wall(w.e, 0, w.e.len, k.mass.y1 - 0.4, k.mass.y1, 0, 0, 0.03);
  const bay = d.wall.fit?.panels.find((p) => p.depth > 0), b0 = bay?.s0 ?? d.s - 1.0, b1 = bay?.s1 ?? d.s + 1.0;
  if (!CORNER) {
    D.course(k, d.wall, { ...course, s1: b0 }); D.course(k, d.wall, { ...course, s0: b1 });
    const { box, quad } = pen(k, d.wall.e, 0), top = k.mass.y1, o = d.seat ?? 0;
    k.m.paint(d.wall.style.wall); quad(b0, b1, top - 0.6, top, o + 0.005);
    k.m.paint(WHITE); box(b0 - 0.08, b1 + 0.08, top - 0.4, top - 0.02, 0, o + 0.16, 6);
  }
  if (k.lod) return;
  for (const [x, z] of CELLAR) {
    const w = wallAt(k, x, z);
    if (!w) continue;
    const s = along(w.e, x, z), y = k.model.base + 0.3;
    light(k, w.e, s - 0.4, s + 0.4, y, y + 0.4, 0.02);
    k.m.paint(STONE); pen(k, w.e, 0).box(s - 0.45, s + 0.45, y - 0.08, y, 0, 0.06, 5);
  }
  for (const w of walls) {
    const { box } = pen(k, w.e, 0), y = k.model.base, L = w.e.len;
    const spans = w === d.wall ? [[0, d.s - 1.0], [d.s + 1.0, L]] : [[0, L]];
    k.m.paint(BASE);
    for (const [a, b] of spans) if (b - a > 0.1) box(a, b, y - 0.6, y + 0.22, 0, w === d.wall ? (d.seat ?? 0) + 0.04 : 0.04, 1);
  }
}

export default {
  id: 'osm:way/904620143',
  keepCorrections: true,
  arrange(city, model, reg) {
    for (const d of model.doors ?? []) d.rise = Math.min(d.rise, 0.1);
    for (const d of D.prepare(city, model, reg, { doors: 'main', noSteps: true, noLamp: true, noSign: true })) {
      for (const w of model.detail![d.mass].walls) {
        if (w.fit && (w === d.wall || w.fit.panels.some((p) => p.win && p.win.w > 1.6))) w.fit.cuts.push({ s0: 0, s1: w.e.len, y0: -900, y1: -899 });
      }
    }
  },
  draw: build,
  collide(k) { const d = D.mainDoor(k); if (d) landing(k, d); },
} satisfies Site;
