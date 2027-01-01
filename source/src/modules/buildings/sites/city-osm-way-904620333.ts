import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const NUMBER = '1502';
const UPPER = 4.35;
const CHIMNEY: [number, number] = [1525.6, 867.2];
const REACH = 1.2;
const VENT: [number, number] = [1528.3, 868.7];
const GEAR: [number, number, number][] = [[1526.7, 877.8, 2], [1513.0, 864.35, 2]];

const WHITE: Surf = { s: SURF.plain, c: 0xeeebe2 };
const CREAM: Surf = { s: SURF.plain, c: 0xd2cbb9 };
const STONE: Surf = { s: SURF.dressed, c: 0xd6c8a6 };
const BASE: Surf = { s: SURF.concrete, c: 0x8f877a };
const STEP: Surf = { s: SURF.concrete, c: 0xb4ad9f };
const LAMP: Surf = { s: SURF.lamp, c: 0xf0c878 };
const BRASS: Surf = { s: SURF.metal, c: 0x9a7a3c };
const INK: Surf = { s: SURF.plain, c: 0x2a2622 };
const GREY: Surf = { s: SURF.metal, c: 0xa9aaa6 };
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
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
const groundAt = (k: MassSite, e: Edge, s: number, o: number) => k.groundY(...pt2(e, s, o));
function wallAt(k: { detail: { walls: Wall[] } }, x: number, z: number): Wall | undefined {
  return k.detail.walls.find((w) => { const s = along(w.e, x, z); return !w.ring && Math.abs(outOf(w.e, x, z)) < 0.4 && s > -0.1 && s < w.e.len + 0.1; });
}

function landing(k: MassSite, d: Door) {
  k.m.paint(STEP);
  k.m.ebox(d.wall.e, d.s - 1.05, d.s + 1.05, d.ground - 0.6, d.ground + d.rise + 0.004, 0, REACH, 1);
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
  box(s - J, s - hw, y, top, 0, 0.3, 4); box(s + hw, s + J, y, top, 0, 0.3, 4);
  box(s - J, s + J, top, frieze, 0, 0.3, 2);
  for (const g of [-1, 1]) {
    const a = g < 0 ? s - Q : s + J, b = a + 0.28;
    box(a, b, y, frieze, 0, 0.38, 4);
    if (near) {
      box(a - 0.03, b + 0.03, top + 0.06, top + 0.14, 0, 0.42, 7);
      box(a - 0.03, b + 0.03, frieze - 0.06, frieze, 0, 0.42, 6);
      box(a - 0.025, b + 0.025, y, y + 0.22, 0, 0.41, 5);
      {
        m.paint(CREAM);
        for (let i = 0; i < 4; i++) { const c = a + 0.05 + i * 0.06; quad(c - 0.012, c + 0.012, y + 0.3, top - 0.02, 0.384); }
        m.paint(WHITE);
      }
    }
  }
  const n = near ? 10 : 4, spring = frieze + 0.08, th = 0.12, out = 0.58, back = 0.29;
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
  m.paint(BRASS); box(s - 0.11, s + 0.11, frieze + 0.2, frieze + 0.24, back, 0.48, 7);
  m.paint(LAMP); box(s - 0.09, s + 0.09, frieze + 0.08, frieze + 0.2, back + 0.02, 0.46, 6);
  {
    m.paint(INK);
    [...NUMBER].forEach((ch, i) => {
      const x = s + (i - 2) * 0.1 + 0.015, b = top + 0.13, w = 0.065, h = 0.12, t = 0.016, dd = 0.304;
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



function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 1, rows: 1, trim: WHITE.c, trimBits: 0, frame: WHITE.c, frameW: 0.05, band: 0, group: 1, shutter: 0, accent: 0, lift: 0.9, barred: true, uneven: 0 };
  const id = k.kit.id(`s${k.model.id}|${w}|${h}`, win);
  k.m.paint(WHITE, id, b - a).wall(e, a, b, y0, y1, 0, 0, o);
}

function gear(k: MassSite) {
  const m = k.m;
  for (const [x, z, kind] of GEAR) {
    const w = wallAt(k, x, z);
    if (!w || k.lod) continue;
    const e = w.e, s = along(e, x, z), g = groundAt(k, e, s, 0.5), { box, quad } = pen(k, e, 0);
    if (kind === 0) {
      m.paint(GREY);
      box(s - 0.25, s + 0.25, g + 0.75, g + 1.95, 0, 0.2);
      box(s - 0.6, s - 0.25, g + 1.0, g + 1.7, 0, 0.14);
      box(s - 0.03, s + 0.03, g - 0.2, g + 0.75, 0, 0.1, 4);
      box(s - 0.02, s + 0.02, g + 1.95, k.mass.y1 - 0.2, 0, 0.06, 4);
      if (k.close) {
        m.paint({ s: SURF.glass, c: 0x8a9498 });
        for (const [a, y] of [[-0.43, 1.15], [-0.43, 1.5], [-0.1, 1.2], [-0.1, 1.55]]) box(s + a - 0.08, s + a + 0.08, g + y, g + y + 0.18, 0.14, 0.3);
        m.paint(INK); quad(s + 0.08, s + 0.2, g + 1.2, g + 1.4, 0.205);
      }
    } else if (kind === 1) {
      m.paint({ s: SURF.metal, c: 0x9c9d96 });
      m.ebox(e, s - 0.4, s + 0.4, g - 0.1, g + 0.8, 0.3, 1.05, 1);
      m.paint({ s: SURF.louver, c: 0x55575a });
      quad(s - 0.34, s + 0.34, g + 0.12, g + 0.7, 1.06);
      m.paint(INK); pen(k, e, 0).flat(s - 0.28, s + 0.28, g + 0.81, 0.4, 0.95, 1);
    } else {
      const y = k.model.base + 0.3;
      light(k, e, s - 0.4, s + 0.4, y, y + 0.4, 0.02);
      { m.paint(STONE); box(s - 0.45, s + 0.45, y - 0.08, y, 0, 0.06, 5); }
    }
  }
}

function rooftop(k: MassSite) {
  const m = k.m, R = k.detail.roof, wall = k.detail.style.wall;
  const [cx, cz] = CHIMNEY, cy = R.heightAt(cx, cz), top = R.top + 1.9;
  m.paint(wall).box(cx, cy - 1, cz, 0.85, top - cy + 1, 0.7);
  if (k.lod < 2) {
    m.paint({ s: wall.s, c: shade(wall.c, 0.9) }).box(cx, top - 0.45, cz, 0.97, 0.2, 0.82, 1, 0, 0);
    m.paint(BASE).box(cx, top, cz, 0.95, 0.12, 0.8, 1, 0, 0);
    if (k.lod === 0) m.paint(INK).box(cx, top + 0.12, cz, 0.5, 0.02, 0.4);
    const [vx, vz] = VENT, vy = R.heightAt(vx, vz);
    m.paint({ s: SURF.louver, c: 0x55584f }).box(vx, vy - 0.6, vz, 1.2, 0.95, 1.2);
    m.paint({ s: SURF.metal, c: 0x7d7b74 }).box(vx, vy + 0.35, vz, 1.32, 0.08, 1.32, 1, 0, 0);
  }
}

function windows(k: MassSite, w: Wall, upper: number) {
  const m = k.m, e = w.e, brick = w.style.wall;
  for (const q of D.windows(k, w)) {
    if (q.zone !== 'panel') continue;
    const { quad, box } = pen(k, e, q.o);
    const seat = q.win && m.facade ? m.facade.seat(q.win) : 0;
    if (q.width > 1.6) {
      const c = q.width * 0.25, d = seat ? seat - 0.02 : 0.02, mid = (q.y0 + q.y1) / 2;
      m.paint(WHITE);
      for (const g of [-1, 1]) {
        box(q.s + g * c - 0.055, q.s + g * c + 0.055, q.y0, q.y1, d - 0.04, d + 0.02, 4);
        if (k.lod === 0) quad(g < 0 ? q.s0 : q.s + c, g < 0 ? q.s - c : q.s1, mid - 0.025, mid + 0.025, d);
      }
    }
    if (k.lod) continue;
    if (Math.abs(q.y0 - upper) > 0.1) D.sill(k, q, { kind: 'stone', h: 0.11, d: 0.07, ext: 0.06, color: STONE });
    if (k.close) D.head(k, q, { kind: 'soldier', h: 0.2, d: 0.02, ext: 0.03, color: { s: brick.s, c: shade(brick.c, 0.92) } });
  }
}


function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  entry(k, d);
  rooftop(k);
  const walls = D.outerWalls(k), upper = k.model.base + UPPER;
  if (k.lod > 1) return;
  for (const w of walls) windows(k, w, upper);
  gear(k);
  const course = { y: upper - 0.06, h: 0.13, d: 0.05, color: STONE, avoid: false };
  D.course(k, walls.filter((w) => w !== d.wall), { ...course, returns: 0 });
  if (k.lod === 0) for (const w of walls) {
    const { box } = pen(k, w.e, 0), y = k.model.base, L = w.e.len;
    const spans = w === d.wall ? [[0, d.s - 1.0], [d.s + 1.0, L]] : [[0, L]];
    k.m.paint(BASE);
    for (const [a, b] of spans) if (b - a > 0.1) box(a, b, y - 0.6, y + 0.24, 0, 0.04, 1);
  }
}

export default {
  id: 'osm:way/904620333',
  keepCorrections: true,
  arrange(city, model, reg) {
    for (const d of model.doors ?? []) d.rise = Math.min(d.rise, 0.07);
    for (const d of D.prepare(city, model, reg, { doors: 'main', noSteps: true, noSign: true })) {
      d.span = d.wall.e.len;
      const [x, , z] = at(d.wall.e, d.s, 0);
      for (const w of model.detail![d.mass].walls) for (const p of w.fit?.panels ?? []) {
        if (!p.win || p.win.w < 1.6) continue;
        if (Math.hypot(w.e.a[0] - x, w.e.a[1] - z) < 3) p.s0 = 0; else p.s1 = w.e.len;
      }
    }
  },
  draw: build,
  collide(k) { const d = D.mainDoor(k); if (d) landing(k, d); },
} satisfies Site;
