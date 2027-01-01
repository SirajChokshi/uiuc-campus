import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const NUMBER = '1506';
const WALK = 1.95;
const GABLET: boolean = true;
const WHITE: Surf = { s: SURF.plain, c: 0xeeebe2 };
const CREAM: Surf = { s: SURF.plain, c: 0xd2cbb9 };
const STONE: Surf = { s: SURF.dressed, c: 0xd6c8a6 };
const BASE: Surf = { s: SURF.concrete, c: 0x8a847a };
const STEP: Surf = { s: SURF.concrete, c: 0xa09888 };
const LAMP: Surf = { s: SURF.lamp, c: 0xf0c878 };
const BRASS: Surf = { s: SURF.metal, c: 0x9a7a3c };
const INK: Surf = { s: SURF.plain, c: 0x2a2622 };
const DIGITS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 5: 'afgcd', 6: 'afgedc', 9: 'abfgcd' };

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

function dropLamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8, seat = d.seat ?? 0;
  const [cx, cz] = pt2(e, s, seat + 0.12);
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const q = m.idx[i] * 10;
    if (Math.abs(f[q] - cx) > 0.4 || Math.abs(f[q + 2] - cz) > 0.4 || f[q + 1] < y - 0.05 || f[q + 1] > y + 0.4) continue;
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf !== SURF.lamp && sf !== SURF.metal) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], oo = dx * e.nx + dz * e.nz - seat;
      inside = Math.abs(dx * e.tx + dz * e.tz - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && oo > -0.03 && oo < 0.28;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
  }
}

function landing(k: MassSite, d: Door) {
  const e = d.wall.e, o = d.seat ?? 0, y = Math.max(d.ground + d.rise, d.ground + 0.08) + 0.01, s = d.s;
  k.m.paint(STEP);
  k.m.ebox(e, s - 1.08, s + 1.08, d.ground - 0.6, y, 0, o + WALK, 1);
}

function entry(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, o = d.seat ?? 0, s = d.s, y = d.ground + d.rise, hw = d.w / 2, top = y + d.h;
  const { P, quad, box } = pen(k, e, o);
  const J = hw + 0.2, Q = J + 0.28, frieze = top + 0.34, crown = 0.42, W = Q + 0.02;
  if (k.lod === 2) { m.paint(WHITE); quad(s - Q, s + Q, y, frieze, 0.2); return; }
  dropLamp(k, d);
  landing(k, d);
  const near = k.lod === 0;
  const g0 = s - hw + 0.1, g1 = s + hw - 0.1, gy = y + 0.5, gt = top - 0.1;
  m.paint(WHITE);
  quad(s - hw, s + hw, y, gy, 0.17); quad(s - hw, g0, gy, top, 0.17); quad(g1, s + hw, gy, top, 0.17); quad(g0, g1, gt, top, 0.17);
  k.pane(e, g0, g1, gy, gt, o + 0.165, { ...d.wall.style.win, frame: WHITE.c }, MODE.punched, WHITE);
  m.paint(WHITE); quad(g0, g1, y + 1.18, y + 1.25, 0.175);
  if (near) {
    m.paint(CREAM); quad(g0 + 0.06, g1 - 0.06, y + 0.12, gy - 0.1, 0.173);
  }
  m.paint(WHITE);
  box(s - J, s - hw, y, top, 0, 0.21, 4); box(s + hw, s + J, y, top, 0, 0.21, 4);
  box(s - J, s + J, top, frieze, 0, 0.21, 2);
  for (const g of [-1, 1]) {
    const a = g < 0 ? s - Q : s + J, b = a + 0.28;
    box(a, b, y, frieze, 0, 0.27, 4);
    if (near) {
      box(a - 0.02, b + 0.02, top + 0.08, top + 0.14, 0.2, 0.3, 7);
      box(a - 0.02, b + 0.02, frieze - 0.05, frieze, 0.2, 0.3, 6);
      if (k.close) {
        m.paint(CREAM);
        for (let i = 0; i < 4; i++) { const c = a + 0.05 + i * 0.06; quad(c - 0.012, c + 0.012, y + 0.25, top - 0.02, 0.273); }
        m.paint(WHITE);
      }
    }
  }
  const n = near ? 10 : 4, spring = frieze + 0.08, th = 0.12, out = 0.46, back = 0.2;
  const arc = (i: number, w: number, r: number, b0: number, dd: number) => { const t = (i / n) * 2 - 1; return P(s + t * w, b0 + r * (1 - t * t), dd); };
  const face: P3[] = [P(s - W + th, frieze, back)];
  for (let i = 0; i <= n; i++) face.push(arc(i, W - th, crown - th, spring - 0.04, back));
  face.push(P(s + W - th, frieze, back));
  m.paint(CREAM); m.faceTo(face, e.nx, 0, e.nz);
  m.paint(WHITE);
  for (let i = 0; i < n; i++) {
    const a = arc(i, W, crown, spring, out), b = arc(i + 1, W, crown, spring, out);
    const c = arc(i, W - th, crown - th, spring - 0.04, out), f = arc(i + 1, W - th, crown - th, spring - 0.04, out);
    m.faceTo([a, b, f, c], e.nx, 0, e.nz);
    m.faceTo([a, b, arc(i + 1, W, crown, spring, 0), arc(i, W, crown, spring, 0)], 0, 1, 0);
    m.faceTo([c, f, arc(i + 1, W - th, crown - th, spring - 0.04, back), arc(i, W - th, crown - th, spring - 0.04, back)], 0, -1, 0);
  }
  box(s - W, s - W + th, frieze - 0.02, spring, 0, out, 6); box(s + W - th, s + W, frieze - 0.02, spring, 0, out, 6);
  if (!near) return;
  m.paint(BRASS); box(s - 0.11, s + 0.11, frieze + 0.2, frieze + 0.24, back, 0.38, 7);
  m.paint(LAMP); box(s - 0.09, s + 0.09, frieze + 0.08, frieze + 0.2, back + 0.02, 0.36, 6);
  if (k.close) {
    m.paint(INK);
    [...NUMBER].forEach((ch, i) => {
      const x = s + (i - 2) * 0.1 + 0.015, b = top + 0.13, w = 0.065, h = 0.12, t = 0.016, dd = 0.214;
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
  const m = k.m, e = d.wall.e, { P } = pen(k, e, 0), y = k.mass.y1 - 0.2, hw = 1.75, rise = 0.78, f = 0.42, back = -2.6, s = d.s;
  const L = P(s - hw, y, f), R = P(s + hw, y, f), T = P(s, y + rise, f);
  m.paint(WHITE); m.faceTo([L, R, T], e.nx, 0, e.nz);
  m.paint(k.detail.style.roof);
  m.faceTo([L, T, P(s, y + rise, back), P(s - hw, y, back)], -e.tx, 2, -e.tz);
  m.faceTo([R, T, P(s, y + rise, back), P(s + hw, y, back)], e.tx, 2, e.tz);
  if (k.lod) return;
  m.paint(WHITE);
  m.faceTo([L, R, P(s + hw, y, 0), P(s - hw, y, 0)], 0, -1, 0);
  m.paint({ s: SURF.siding, c: 0xcfc8b8 });
  m.faceTo([P(s - hw + 0.55, y + 0.12, f + 0.01), P(s + hw - 0.55, y + 0.12, f + 0.01), P(s, y + rise - 0.1, f + 0.01)], e.nx, 0, e.nz);
}

function windows(k: MassSite, w: Wall, upper: number) {
  const m = k.m, e = w.e, brick = w.style.wall;
  for (const q of D.windows(k, w)) {
    if (q.zone !== 'panel') continue;
    const { quad } = pen(k, e, q.o);
    const seat = q.win && m.facade ? m.facade.seat(q.win) : 0;
    if (q.width > 1.6) {
      const c = q.width * 0.26;
      m.paint(WHITE);
      for (const g of [-1, 1]) quad(q.s + g * c - 0.05, q.s + g * c + 0.05, q.y0, q.y1, seat ? seat - 0.025 : 0.02);
    }
    const narrow = q.width < 0.7;
    if (narrow) D.sill(k, q, { kind: 'brick', h: 0.1, d: 0.06, ext: 0.04 });
    else if (Math.abs(q.y0 - upper) > 0.1) D.sill(k, q, { kind: q.o ? 'brick' : 'stone', h: 0.13, d: 0.09, ext: 0.1, color: q.o ? undefined : STONE });
    if (k.close && !narrow) { m.paint({ s: brick.s, c: shade(brick.c, 0.86) }); quad(q.s0 - 0.04, q.s1 + 0.04, q.y1, q.y1 + 0.2, 0.012); }
  }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  entry(k, d);
  if (GABLET) gablet(k, d);
  if (k.lod > 1) return;
  const walls = D.outerWalls(k), front = walls.filter((w) => w.fit?.panels.some((p) => p.win));
  const upper = Math.max(...D.windows(k, front).filter((q) => q.width > 1.6).map((q) => q.y0));
  for (const w of front) windows(k, w, upper);
  const bay = d.wall.fit?.panels.find((p) => p.depth > 0), b0 = bay?.s0 ?? d.s - 1.5, b1 = bay?.s1 ?? d.s + 1.5;
  const course = { y: upper - 0.06, h: 0.14, d: 0.06, color: STONE, avoid: false };
  D.course(k, walls.filter((w) => w !== d.wall), { ...course, returns: 0 });
  D.course(k, d.wall, { ...course, s1: b0 }); D.course(k, d.wall, { ...course, s0: b1 });
  const { box: onBay, quad } = pen(k, d.wall.e, 0), top = k.mass.y1, o = d.seat ?? 0;
  k.m.paint(d.wall.style.wall); quad(b0, b1, top - 0.6, top, o + 0.005);
  k.m.paint(WHITE); onBay(b0 - 0.1, b1 + 0.1, top - 0.42, top - 0.02, 0, o + 0.22, 6);
  k.m.paint(BASE);
  for (const g of [[b0, d.s - 1.0], [d.s + 1.0, b1]]) onBay(g[0], g[1], k.model.base - 0.6, k.model.base + 0.36, 0, o + 0.04, 5);
  for (const w of front) {
    const { box } = pen(k, w.e, 0), y = k.model.base;
    for (const r of w.runs) {
      if (r.hide > y) continue;
      const spans = w === d.wall ? [[r.s0, Math.min(r.s1, b0)], [Math.max(r.s0, b1), r.s1]] : [[r.s0, r.s1]];
      k.m.paint(BASE);
      for (const [a, b] of spans) if (b - a > 0.1) box(a, b, y - 0.6, y + 0.36, 0, 0.1, 5);
    }
  }
}

export default {
  id: 'osm:way/1376629903',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true }); },
  draw: build,
  collide(k) { const d = D.mainDoor(k); if (d) landing(k, d); },
} satisfies Site;
