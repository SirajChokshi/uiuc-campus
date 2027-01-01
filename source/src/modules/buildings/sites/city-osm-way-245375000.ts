import { MODE, SURF, at, edgeAB, pt2, shade, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ROOF: Surf = { s: SURF.seam, c: 0x6f9a86 };
const GREEN: Surf = { s: SURF.plain, c: 0x7f9a90 };
const RAIL: Surf = { s: SURF.plain, c: 0x4f6b60 };
const STONE: Surf = { s: SURF.dressed, c: 0xa8a296 };
const WALK: Surf = { s: SURF.concrete, c: 0xa8a49c };
const VENT: Surf = { s: SURF.louver, c: 0x4d5f58 };
const PALE: Surf = { s: SURF.plain, c: 0xd6d2c8 };
const UNIT: Surf = { s: SURF.panel, c: 0xa4a7a6 };
const DECK: Surf = { s: SURF.wood, c: 0x6e5a48 };
const SOFFIT: Surf = { s: SURF.concrete, c: 0x77746e };
const PAVE: Surf = { s: SURF.concrete, c: 0x55575a };
const POST: Surf = { s: SURF.brick, c: 0x9c6450 };

const FRONT = -3.0, BACK = -10.2, SPRING = 1.7, RISE = 2.0;

const dim = (s: Surf, f: number): Surf => ({ s: s.s, c: shade(s.c, f) });

function arc(x: number, hw: number, r: number) {
  const R = (hw * hw + r * r) / (2 * r), q = Math.min(Math.abs(x), hw);
  return Math.sqrt(R * R - q * q) - (R - r);
}

function smooth(m: MeshBuf, p: P3[], n: P3[], uv: [number, number][]) {
  const i = p.map((q, j) => m.v(q[0], q[1], q[2], n[j][0], n[j][1], n[j][2], uv[j][0], uv[j][1]));
  const [a, b, c] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * n[0][0] + cy * n[0][1] + cz * n[0][2] < 0) m.q(i[0], i[3], i[2], i[1]); else m.q(i[0], i[1], i[2], i[3]);
}

function shell(m: MeshBuf, e: Edge, c: number, hw: number, y: number, r: number, o0: number, o1: number, n: number) {
  const R = (hw * hw + r * r) / (2 * r);
  const N = (x: number): P3 => { const a = x / R, b = Math.sqrt(1 - a * a); return [e.tx * a, b, e.tz * a]; };
  for (let i = 0; i < n; i++) {
    const x0 = -hw + (2 * hw * i) / n, x1 = -hw + (2 * hw * (i + 1)) / n, y0 = y + arc(x0, hw, r), y1 = y + arc(x1, hw, r);
    smooth(m, [at(e, c + x0, y0, o0), at(e, c + x1, y1, o0), at(e, c + x1, y1, o1), at(e, c + x0, y0, o1)], [N(x0), N(x1), N(x1), N(x0)], [[x0, o0], [x1, o0], [x1, o1], [x0, o1]]);
  }
}

const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const slab = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
function block(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, faces = 15) {
  m.wall(e, s0, s1, y0, y1, s0, 0, o1);
  if (faces & 1) cheek(m, e, s0, y0, y1, o0, o1, -1);
  if (faces & 2) cheek(m, e, s1, y0, y1, o0, o1, 1);
  if (faces & 4) slab(m, e, s0, s1, y1, o0, o1, 1);
  if (faces & 8) slab(m, e, s0, s1, y0, o0, o1, -1);
}

function lunette(m: MeshBuf, e: Edge, c: number, hw: number, foot: number, y: number, r: number, o: number, n: number, dir: number) {
  const p: P3[] = [at(e, c - hw, foot, o), at(e, c + hw, foot, o)];
  for (let i = n; i >= 0; i--) { const x = -hw + (2 * hw * i) / n; p.push(at(e, c + x, y + arc(x, hw, r), o)); }
  m.faceTo(p, e.nx * dir, 0, e.nz * dir);
}

function vault(k: MassSite, e: Edge, brick: Surf) {
  const { m, lod } = k, st = k.detail.style.wall, deck = k.mass.y1, c = e.len / 2, hw = e.len / 2 - 0.35;
  const n = [12, 6, 3][lod], y = deck + SPRING, over = 0.3;
  m.paint(ROOF);
  shell(m, e, c, hw + over, y - 0.2, RISE + 0.25, BACK - 0.3, FRONT + 0.3, n);
  m.paint(st);
  lunette(m, e, c, hw, deck, y, RISE, FRONT, n, 1);
  m.paint(brick);
  if (lod < 2) lunette(m, e, c, hw, deck, y, RISE, BACK, n, -1);
  m.paint(st);
  for (const s of [-1, 1]) {
    const x = c + s * hw;
    m.faceTo([at(e, x, deck, BACK), at(e, x, deck, FRONT), at(e, x, y, FRONT), at(e, x, y, BACK)], e.tx * s, 0, e.tz * s);
  }
  const mid = (FRONT + BACK) / 2, dw = 1.8, dy = deck + 2.0, dr = 0.9, dn = [6, 2, 2][lod];
  for (const s of lod === 2 ? [] : [-1, 1]) {
    const x = c + s * (hw + 0.02);
    const f = s > 0 ? edgeAB(pt2(e, x, mid + dw), pt2(e, x, mid - dw)) : edgeAB(pt2(e, x, mid - dw), pt2(e, x, mid + dw));
    m.paint(st);
    lunette(m, f, dw, dw, deck, dy, dr, 0, dn, 1);
    for (const t of [-1, 1]) {
      const q = dw + t * dw;
      cheek(m, f, q, y - 0.2, dy, -4, 0, t);
    }
    m.paint(ROOF);
    shell(m, f, dw, dw + 0.15, dy - 0.12, dr + 0.2, -4.5, 0.3, dn);
    {
      const win = { ...k.detail.style.win, frame: 0xe4e2dc };
      if (lod) k.pane(f, dw - 0.85, dw + 0.85, deck + 0.2, deck + 1.9, 0.03, win, MODE.punched);
      else {
        k.pane(f, dw - 0.85, dw - 0.1, deck + 0.2, deck + 1.9, 0.03, win, MODE.punched);
        k.pane(f, dw + 0.1, dw + 0.85, deck + 0.2, deck + 1.9, 0.03, win, MODE.punched);
      }
    }
  }
  if (lod === 2) return;
  k.pane(e, c - 1.0, c + 1.0, deck + 0.05, deck + 2.3, FRONT + 0.03, { ...k.detail.style.win, frame: 0xe4e2dc });
  if (lod === 0) {
    slab(m.paint(DECK), e, 0.4, e.len - 0.4, deck + 0.06, FRONT, -0.3, 1);
    m.paint(GREEN);
    for (let i = 0; i < n; i++) {
      const h2 = hw + over, x0 = -h2 + (2 * h2 * i) / n, x1 = -h2 + (2 * h2 * (i + 1)) / n;
      const a = y - 0.2 + arc(x0, h2, RISE + 0.25), b = y - 0.2 + arc(x1, h2, RISE + 0.25);
      m.wall(e, c + x0, c + x1, a - 0.18, a, 0, 0, FRONT + 0.3, b, b - 0.18);
    }
  }
  const tn = lod === 0 ? 12 : 4, ribs = lod === 0 ? [0.1, -0.9, -1.9] : [0.1, -1.2];
  const P = (i: number, o: number): P3 => { const x = -hw + (2 * hw * i) / tn; return at(e, c + x, y + arc(x, hw, RISE), o); };
  m.paint(GREEN);
  for (const o of ribs) for (let i = 0; i < tn; i++) {
    if (lod === 0) m.beam(P(i, o), P(i + 1, o), 0.14);
    else { const a = P(i, o), b = P(i + 1, o); m.faceTo([a, b, [b[0], b[1] - 0.2, b[2]], [a[0], a[1] - 0.2, a[2]]], e.nx, 0, e.nz); }
  }
  for (let i = 1; i < tn; i += 2) {
    const a = P(i, 0.4), b = P(i, FRONT);
    if (lod === 0) m.beam(a, b, 0.1);
    else m.faceTo([a, b, [b[0] + e.tx * 0.2, b[1], b[2] + e.tz * 0.2], [a[0] + e.tx * 0.2, a[1], a[2] + e.tz * 0.2]], 0, 1, 0);
  }
}

function archHead(m: MeshBuf, e: Edge, w: D.Opening, brick: Surf) {
  const hw = w.width / 2, rise = 0.13, y = w.y1 - rise, o = 0.02;
  const n = 4;
  const A = (i: number, g: number): [number, number] => { const u = -1 + (2 * i) / n; return [w.s + u * (hw + g * 0.35), y + g + arc(u * hw, hw, rise)]; };
  const F = (q: [number, number], d = o) => at(e, q[0], q[1], d);
  m.paint(brick);
  for (let i = 0; i < n; i++) {
    const a = A(i, 0), b = A(i + 1, 0);
    m.faceTo([F(a), F(b), F([b[0], w.y1 + 0.02]), F([a[0], w.y1 + 0.02])], e.nx, 0, e.nz);
  }
  m.paint(dim(brick, 0.9));
  for (let i = 0; i < n; i++) {
    const a = A(i, 0), b = A(i + 1, 0), c = A(i + 1, 0.2), d = A(i, 0.2);
    m.faceTo([F(a, 0.05), F(b, 0.05), F(c, 0.05), F(d, 0.05)], e.nx, 0, e.nz);
    m.faceTo([F(a, 0), F(b, 0), F(b, 0.05), F(a, 0.05)], 0, -1, 0);
  }
  m.paint(PALE).wall(e, w.s - 0.04, w.s + 0.04, w.y1 + 0.02, w.y1 + 0.32, 0, 0, 0.07);
}

function front(k: MassSite, o: Door, brick: Surf) {
  const { m, lod } = k, e = o.wall.e, c = e.len / 2, deck = k.mass.y1, hw = e.len / 2 - 0.35;
  const y = deck + SPRING, top = (d: number) => y + arc(d, hw, RISE) - 0.1;
  const t0 = top(1.6) + 0.2, t1 = top(4.9) + 0.6, t2 = deck + 0.9;
  m.paint(brick);
  if (lod === 2) {
    m.wall(e, c - 4.9, c + 4.9, deck, t1, 0, 0, 0.01);
    return;
  }
  const steps: [number, number][] = [[0, t2], [c - 4.9, t2], [c - 4.9, t1], [c - 1.6, t1], [c - 1.6, t0], [c + 1.6, t0], [c + 1.6, t1], [c + 4.9, t1], [c + 4.9, t2], [e.len, t2]];
  for (let i = 0; i < steps.length - 1; i++) {
    const [a, ya] = steps[i], [b, yb] = steps[i + 1];
    if (b > a) {
      m.wall(e, a, b, deck - 0.1, ya, a, 0, 0.02);
      if (lod === 0 || ya > t2) m.faceTo([at(e, a, deck - 0.1, -0.3), at(e, b, deck - 0.1, -0.3), at(e, b, ya, -0.3), at(e, a, ya, -0.3)], -e.nx, 0, -e.nz);
      if (lod === 0) slab(m, e, a, b, ya, -0.3, 0.02, 1);
    } else cheek(m, e, a, Math.min(ya, yb), Math.max(ya, yb), -0.3, 0.02, yb > ya ? -1 : 1);
  }
  if (lod === 0) m.relief(e, 0, e.len, deck - 0.3, deck, 0.07, true);
  cheek(m, e, 0, deck - 0.1, t2, -1.2, 0.02, -1);
  cheek(m, e, e.len, deck - 0.1, t2, -1.2, 0.02, 1);
  if (lod === 0) {
    cheek(m, e, 0.3, deck - 0.1, t2, -1.2, -0.3, 1);
    cheek(m, e, e.len - 0.3, deck - 0.1, t2, -1.2, -0.3, -1);
    slab(m, e, 0, 0.3, t2, -1.2, -0.3, 1);
    slab(m, e, e.len - 0.3, e.len, t2, -1.2, -0.3, 1);
    for (const [a, b] of [[0, 0.3], [e.len - 0.3, e.len]]) m.faceTo([at(e, a, deck - 0.1, -1.2), at(e, b, deck - 0.1, -1.2), at(e, b, t2, -1.2), at(e, a, t2, -1.2)], -e.nx, 0, -e.nz);
  }
  const d0 = o.ground + o.rise, hood = d0 + o.h + 0.3;
  const y0 = hood + 0.4, y1 = top(1.0) - 0.1;
  k.pane(e, c - 0.95, c + 0.95, deck - 0.3, y1, 0.09, { ...k.detail.style.win, frame: GREEN.c }, MODE.curtain);
  const g = 1.1, off = 0.4;
  m.paint(GREEN);
  const cols = lod === 0 ? 4 : 2;
  for (let i = 0; i <= cols; i++) {
    const s = c - g + (2 * g * i) / cols;
    if (lod === 0) m.ebox(e, s - 0.035, s + 0.035, y0, y1 + 0.3, off - 0.07, off, 3);
    else m.wall(e, s - 0.06, s + 0.06, y0, y1 + 0.3, 0, 0, off);
  }
  const rows = Math.round((y1 - y0) / (lod === 0 ? 0.75 : 3.2));
  for (let j = 0; j <= rows; j++) {
    const h = y0 + ((y1 - y0) * j) / rows;
    if (lod === 0) m.ebox(e, c - g, c + g, h - 0.03, h + 0.03, off - 0.07, off);
    else m.wall(e, c - g, c + g, h - 0.05, h + 0.05, 0, 0, off);
  }
  if (lod === 0) for (const s of [-1, 1]) for (let h = y0 + 0.4; h < y1; h += 1.5) m.ebox(e, c + s * g - 0.03, c + s * g + 0.03, h, h + 0.06, 0, off, 3);
  block(m.paint(GREEN), e, c - 1.2, c + 1.2, hood, hood + 0.4, 0, 1.0, lod ? 3 : 15);
  m.paint(PALE);
  block(m, e, o.s + o.w / 2, o.s + o.w / 2 + 0.7, d0, hood, 0, 0.2, lod ? 0 : 3);
  block(m, e, o.s - o.w / 2 - 0.22, o.s - o.w / 2, d0, hood, 0, 0.2, lod ? 0 : 3);
  block(m, e, o.s - o.w / 2, o.s + o.w / 2, d0 + o.h, hood, 0, 0.2, lod ? 0 : 8);
  if (lod === 0) m.paint({ s: SURF.metal, c: 0x6d6f70 }).relief(e, o.s + o.w / 2 + 0.28, o.s + o.w / 2 + 0.44, d0 + 1.2, d0 + 1.5, 0.23);
  if (o.main && lod === 0) k.signs.push({ text: '105', p: at(e, c, hood + 0.2, 1.02), nx: e.nx, nz: e.nz, w: 0.7, h: 0.28, fg: 0x2f3a36, bg: GREEN.c, serif: false, lit: false });
  if (o.main) walk(k, o);
  if (lod > 0) return;
  const wins = D.windows(k, o.wall);
  D.sill(k, wins, { kind: 'stone', color: STONE, h: 0.1, d: 0.07, ext: 0.03 });
  for (const w of wins) archHead(m, e, w, brick);
  for (const s of [-1, 1]) {
    const x = c + s * 3.0, u = Math.max(t1 + 0.5, y + arc(3.0, hw, RISE));
    m.paint(PALE).ebox(e, x - 0.3, x + 0.3, t1 - 0.6, u, -0.4, 0.35);
    m.paint(GREEN).ebox(e, x - 0.08, x + 0.08, u - 0.12, u + 0.04, FRONT, 0.5);
  }
}

function walk(k: MassSite, o: Door) {
  const { m } = k, e = o.wall.e;
  const G = (s: number, d: number): P3 => { const [x, z] = pt2(e, s, d); return [x, k.groundY(x, z) + 0.08, z]; };
  const patch = (s0: number, s1: number, d0: number, d1: number) => {
    const n = Math.max(1, Math.ceil(Math.max(s1 - s0, d1 - d0) / (k.lod ? 12 : 4))), along = s1 - s0 > d1 - d0;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n;
      const [p0, p1] = along ? [s0 + (s1 - s0) * a, s0 + (s1 - s0) * b] : [s0, s1];
      const [q0, q1] = along ? [d0, d1] : [d0 + (d1 - d0) * a, d0 + (d1 - d0) * b];
      m.faceTo([G(p0, q0), G(p1, q0), G(p1, q1), G(p0, q1)], 0, 1, 0);
    }
  };
  m.paint(WALK);
  patch(0, e.len, 0, 1.5);
  patch(o.s - 0.8, o.s + 0.8, 1.5, 12);
}

function bowRail(m: MeshBuf, e: Edge, a: number, b: number, y: number, d: number) {
  const r = 0.7, pts: [number, number][] = [[a, d]];
  for (let i = 0; i <= 3; i++) { const q = (i / 3) * Math.PI / 2; pts.push([b - r + Math.sin(q) * r, d - r + Math.cos(q) * r]); }
  pts.push([b, 0]);
  m.paint(RAIL);
  for (let i = 0; i < pts.length - 1; i++) {
    const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], len = Math.hypot(s1 - s0, o1 - o0);
    const ns = -(o1 - o0) / len, no = (s1 - s0) / len, nx = e.tx * ns + e.nx * no, nz = e.tz * ns + e.nz * no;
    const strip = (p: number, q: number, lo: number, hi: number) => {
      const S = (t: number, h: number) => at(e, s0 + (s1 - s0) * t, y + h, o0 + (o1 - o0) * t);
      const f = [S(p, lo), S(q, lo), S(q, hi), S(p, hi)];
      m.faceTo(f, nx, 0, nz); m.faceTo(f, -nx, 0, -nz);
    };
    strip(0, 1, 0.98, 1.06); strip(0, 1, 0.12, 0.17);
    const n = Math.max(1, Math.round(len / 0.3));
    for (let j = 0; j < n; j++) strip(j / n, j / n + 0.04 / len, 0.15, 1.0);
  }
}

function balconies(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, st = k.detail.style.wall, d = 1.6, rows = D.storeys(k, w), court = e.nx > 0.9 || e.nz > 0.9;
  for (const p of w.fit?.panels ?? []) {
    if (p.win || p.y0 < k.mass.y0 + 1) continue;
    const s0 = p.s0 + 0.2, s1 = p.s1 - 0.2, split = s1 - 1.3;
    if (lod === 2) continue;
    for (const [y] of rows.slice(1)) {
      m.paint(st);
      if (lod === 0) {
        block(m, e, s0, s1, y - 0.45, y, 0, d, 11);
        slab(m, e, s0 + 0.18, s1, y, 0, d - 0.18, 1);
        slab(m, e, split, s1, y, d - 0.18, d, 1);
      } else {
        m.wall(e, s0, split, y - 0.45, y + 1.05, s0, 0, d);
        m.wall(e, split, s1, y - 0.45, y, split, 0, d);
        if (court) continue;
        cheek(m, e, s1, y - 0.45, y, 0, d, 1);
        cheek(m, e, s0, y - 0.45, y + 1.05, 0, d, -1);
        slab(m, e, s0, s1, y - 0.45, 0, d, -1);
      }
      k.pane(e, s0 + 0.7, s1 - 0.5, y + 0.05, y + 2.2, 0.03, { ...k.detail.style.win, frame: RAIL.c }, MODE.punched);
      if (lod === 1) { m.paint(RAIL).wall(e, split, s1, y + 0.9, y + 1.05, 0, 0, d); continue; }
      m.paint(st);
      m.wall(e, s0, split, y, y + 1.05, s0, 0, d);
      cheek(m, e, s0, y, y + 1.05, 0, d, -1);
      cheek(m, e, split, y, y + 1.05, d - 0.18, d, 1);
      cheek(m, e, s0 + 0.18, y, y + 1.05, 0, d - 0.18, 1);
      m.faceTo([at(e, s0 + 0.18, y, d - 0.18), at(e, split, y, d - 0.18), at(e, split, y + 1.05, d - 0.18), at(e, s0 + 0.18, y + 1.05, d - 0.18)], -e.nx, 0, -e.nz);
      slab(m, e, s0, s0 + 0.18, y + 1.05, 0, d - 0.2, 1);
      m.paint(dim(st, 0.9));
      m.wall(e, s0 - 0.02, split, y + 1.05, y + 1.1, s0, 0, d + 0.02);
      slab(m, e, s0 - 0.02, split, y + 1.1, d - 0.2, d + 0.02, 1);
      m.paint(VENT).wall(e, s0 + 0.5, s0 + 0.95, y - 0.35, y - 0.08, 0, 0, d + 0.02);
      bowRail(m, e, split, s1 - 0.08, y, d - 0.09);
    }
    if (lod < 2) {
      const yt = rows[rows.length - 1][1];
      block(m.paint(st), e, s0 - 0.1, s1 + 0.1, yt - 0.8, yt - 0.45, 0, 1.2, lod ? (court ? 0 : 11) : 15);
    }
  }
}

function reveals(k: MassSite, w: Wall) {
  const { m } = k, e = w.e, B = k.mass.y0, fh = k.detail.style.floorH;
  m.paint(dim(k.detail.style.wall, 0.82));
  for (const h of [fh + 0.6, 2 * fh + 0.6, 3 * fh - 0.15]) m.wall(e, 0, e.len, B + h, B + h + 0.04, 0, 0, 0.02);
  m.paint(VENT);
  for (let s = 1.5; s < e.len - 1; s += 4.5) m.wall(e, s, s + 0.25, B + 3 * fh - 0.6, B + 3 * fh - 0.35, 0, 0, 0.02);
}

const FAN = [0, 1, 2, 3, 4, 5].map((i) => [0.3 * Math.cos((i * Math.PI) / 3), 0.3 * Math.sin((i * Math.PI) / 3)]);

function roofUnits(k: MassSite) {
  const { m, lod } = k, y = k.mass.y1;
  if (lod === 2) return;
  const unit = (x: number, z: number) => {
    m.paint(UNIT).box(x, y, z, 0.8, 0.75, 0.8);
    m.paint({ s: SURF.plain, c: 0x3a3c3e }).faceTo(FAN.map(([a, b]): P3 => [x + a, y + 0.77, z + b]), 0, 1, 0);
  };
  for (let i = 0; i < 9; i++) { if (lod) break; unit(-213 + i * 3.6, -920.3); unit(-211.5 + i * 3.6, -915.9); }
  for (let i = 0; i < (lod ? 0 : 2); i++) { unit(-217.2, -912.5 + i * 3.6); unit(-213, -911 + i * 3.6); }
  m.paint({ s: SURF.metal, c: 0x8d9092 });
  if (lod) m.cyl(-215.1, y, -918.1, 1.8, 0.05, 1.4, 4);
  else { m.box(-215.1, y, -918.1, 2.6, 0.5, 2.6); m.cyl(-215.1, y + 0.5, -918.1, 1.8, 0.05, 0.9, 4); }
  if (lod === 0) {
    m.paint({ s: SURF.metal, c: 0x6f7274 });
    m.box(-198, y, -918.1, 34, 0.12, 0.2);
    m.box(-215.1, y, -912, 0.2, 0.12, 12);
  }
}

const brickOf = (k: MassSite): Surf => k.doors[0]?.wall.fit?.panels.find((p) => p.s1 - p.s0 > 10)?.wall ?? POST;

interface Bay { e: Edge; s0: number; s1: number; depth: number }
interface Parking { top: number; ground(x: number, z: number): number; bays: Bay[]; posts: XZ[] }
const parking = new WeakMap<Detail, Parking>();

function takeParking(d: Detail) {
  const hs = d.hollows ?? [];
  const north = d.walls.find((w) => w.e.nz < -0.9), west = d.walls.find((w) => w.e.nx < -0.9);
  if (hs.length !== 2 || hs.some((h) => h.road) || !north || !west) return;
  const open = (w: Wall) => {
    const ps = w.fit?.portals ?? [];
    return ps.length ? [Math.min(...ps.map((q) => q.s0)), Math.max(...ps.map((q) => q.s1))] : null;
  };
  const a = open(north), b = open(west);
  if (!a || !b) return;
  const N = 5.6, W = 5.4;
  parking.set(d, {
    top: hs[0].top, ground: hs[0].ground, posts: hs.flatMap((h) => h.posts),
    bays: [{ e: north.e, s0: a[0], s1: a[1], depth: N }, { e: west.e, s0: Math.max(b[0], N), s1: b[1], depth: W }],
  });
  for (const h of hs) { h.roof = []; h.posts = []; }
}

function ceiling(k: MassSite, q: Parking) {
  k.m.paint(SOFFIT);
  for (const b of q.bays) slab(k.m, b.e, b.s0, b.s1, q.top, -b.depth, 0, -1);
}

function undercroft(k: MassSite, brick: Surf) {
  const q = parking.get(k.detail);
  if (!q) return;
  const { m, lod } = k, foot = Math.min(k.mass.y0, k.mass.foot) - 1.5;
  if (lod < 2) ceiling(k, q);
  m.paint(PAVE);
  for (const b of q.bays) {
    const n = [Math.ceil((b.s1 - b.s0) / 6), Math.ceil((b.s1 - b.s0) / 26), 1][lod];
    const G = (i: number, o: number): P3 => { const [x, z] = pt2(b.e, b.s0 + ((b.s1 - b.s0) * i) / n, o); return [x, q.ground(x, z) + (lod ? 0.1 : 0.07), z]; };
    for (let i = 0; i < n; i++) m.faceTo([G(i, 0), G(i + 1, 0), G(i + 1, -b.depth), G(i, -b.depth)], 0, 1, 0);
  }
  if (lod === 0) { m.paint(brick); for (const [x, z] of q.posts) m.box(x, foot, z, 0.6, q.top - foot, 0.6, 1, 0, 3); }
  else if (lod === 1) {
    m.paint(POST);
    for (const [x, z] of q.posts) {
      const b = q.bays[z < -920 ? 0 : 1].e, r = 0.175;
      const C = (u: number, v: number, y: number): P3 => [x + (b.tx * u + b.nx * v) * r, y, z + (b.tz * u + b.nz * v) * r];
      m.faceTo([C(-1, 1, foot), C(1, 1, foot), C(1, 1, q.top), C(-1, 1, q.top)], b.nx, 0, b.nz);
      for (const s of [-1, 1]) m.faceTo([C(s, -1, foot), C(s, 1, foot), C(s, 1, q.top), C(s, -1, q.top)], b.tx * s, 0, b.tz * s);
    }
  }
}

export default {
  id: 'osm:way/245375000',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', trim: true });
    for (const d of model.detail ?? []) { for (const h of d.hollows ?? []) h.postSurf = POST; takeParking(d); }
  },
  draw(k) {
    if (k.index !== 0) return;
    D.budget(k, [7000, 1400, 300]);
    const brick = brickOf(k);
    for (const o of k.doors) { vault(k, o.wall.e, brick); front(k, o, brick); }
    for (const w of k.detail.walls) {
      if (k.doors.some((o) => o.wall === w)) continue;
      if (k.lod === 0) k.m.paint(k.detail.style.wall).ebox(w.e, 0, w.e.len, k.mass.y1 - 0.05, k.mass.y1 + 0.5, -0.3, 0.01, 1);
      else if (k.lod === 1) {
        const { e } = w, y0 = k.mass.y1 - 0.05, y1 = k.mass.y1 + 0.5;
        k.m.paint(k.detail.style.wall).wall(e, 0, e.len, y0, y1, 0, 0, 0.01);
      }
      if (k.lod === 0) D.sill(k, D.windows(k, w), { kind: 'metal', color: RAIL });
      balconies(k, w);
      if (k.lod === 0) reveals(k, w);
    }
    roofUnits(k);
    undercroft(k, brick);
  },
  collide(k) {
    const q = parking.get(k.detail);
    if (!q) return;
    ceiling(k, q);
    const foot = Math.min(k.mass.y0, k.mass.foot) - 1.5, { ux, uz } = k.detail.roof.box;
    for (const [x, z] of q.posts) k.m.box(x, foot, z, 0.35, q.top - foot, 0.35, ux, uz, 3);
  },
} satisfies Site;
