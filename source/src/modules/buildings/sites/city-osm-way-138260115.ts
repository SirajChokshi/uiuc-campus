
import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const S = (s: number, c: number): Surf => ({ s, c });
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function tube(m: MeshBuf, a: P3, b: P3, r: number, n: number, caps = false, r1 = r) {
  const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]);
  if (L < 1e-4) return;
  const w = unit(d), u = unit(cross(w, Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(w, u);
  const dir = (i: number): V => { const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; };
  const s0 = m.nv;
  for (let i = 0; i <= n; i++) {
    const q = dir(i), arc = (i / n) * 6.283 * r;
    m.v(a[0] + q[0] * r, a[1] + q[1] * r, a[2] + q[2] * r, q[0], q[1], q[2], arc, 0);
    m.v(b[0] + q[0] * r1, b[1] + q[1] * r1, b[2] + q[2] * r1, q[0], q[1], q[2], arc, L);
  }
  for (let i = 0; i < n; i++) m.q(s0 + i * 2, s0 + i * 2 + 2, s0 + i * 2 + 3, s0 + i * 2 + 1);
  if (!caps) return;
  for (const [p, k, rr] of [[a, -1, r], [b, 1, r1]] as [P3, number, number][]) {
    const c = m.v(p[0], p[1], p[2], w[0] * k, w[1] * k, w[2] * k, 0, 0);
    for (let i = 0; i < n; i++) { const q = dir(i); m.v(p[0] + q[0] * rr, p[1] + q[1] * rr, p[2] + q[2] * rr, w[0] * k, w[1] * k, w[2] * k, q[0] * rr, q[2] * rr); }
    for (let i = 0; i < n; i++) { const i0 = c + 1 + i, i1 = c + 1 + ((i + 1) % n); if (k > 0) m.tri(c, i0, i1); else m.tri(c, i1, i0); }
  }
}

function run(m: MeshBuf, path: P3[], r: number, n: number, bend = r * 1.3, steps = 3) {
  const out: P3[] = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const p = path[i], a = sub(path[i - 1], p), b = sub(path[i + 1], p);
    const k = Math.min(bend, Math.hypot(...a) / 2, Math.hypot(...b) / 2), ua = unit(a), ub = unit(b);
    if (!steps) { out.push(p); continue; }
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, wa = (1 - t) * (1 - t) * k, wb = t * t * k;
      out.push([p[0] + ua[0] * wa + ub[0] * wb, p[1] + ua[1] * wa + ub[1] * wb, p[2] + ua[2] * wa + ub[2] * wb]);
    }
  }
  out.push(path[path.length - 1]);
  const s0 = m.nv; let len = 0, u: V | null = null;
  for (let i = 0; i < out.length; i++) {
    const p = out[i], A = out[Math.max(0, i - 1)], B = out[Math.min(out.length - 1, i + 1)], w = unit(sub(B, A));
    if (i) len += Math.hypot(...sub(p, A));
    const seed: V = u ?? (Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const v = unit(cross(w, seed)); u = cross(v, w);
    for (let j = 0; j <= n; j++) {
      const t = (j / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), q: V = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      m.v(p[0] + q[0] * r, p[1] + q[1] * r, p[2] + q[2] * r, q[0], q[1], q[2], (j / n) * 6.283 * r, len);
    }
  }
  for (let i = 0; i + 1 < out.length; i++) for (let j = 0; j < n; j++) { const a = s0 + i * (n + 1) + j; m.q(a, a + 1, a + n + 2, a + n + 1); }
}

const bx = (m: MeshBuf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, open = 1) => m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);

const SKIN = S(SURF.seam, 0x5f6266), SEAM = S(SURF.plain, 0x66696d), CAP = S(SURF.plain, 0x808386), FASCIA = S(SURF.plain, 0x5a5d61);
const LINER = S(SURF.seam, 0xb0b2b1), GALV = S(SURF.plain, 0x9a9ea1), STEEL = S(SURF.plain, 0x55595d), DARK = S(SURF.plain, 0x24272a);
const INTAKE = S(SURF.plain, 0x2a2e33), BLADE = S(SURF.plain, 0xb4b7b8), PIPE = S(SURF.metal, 0x9fa3a6), RISER = S(SURF.plain, 0x3d4348);
const GRATE = S(SURF.plain, 0x6c6f71), CONC = S(SURF.concrete, 0x9d988f), LAMP = S(SURF.lamp, 0xffe2b8);
const WALLC = 0xc6b596;

const FOOT = 5.3, KNEE = 5.6, TOP = 9.5, OUT = 0.42, IN = -0.7, LIP = 0.25;
const LADDER: XZ = [425.7, 1636];

const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => { if (s1 - s0 > 0.004 && y1 - y0 > 0.004) m.wall(e, s0, s1, y0, y1, s0, y0, o); };
const level = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const along = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
const sideOf = (e: Edge) => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');

function strut(m: MeshBuf, a: P3, b: P3, w: number) {
  const d = unit(sub(b, a)), u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u), h = w / 2;
  for (const [p, n] of [[u, v], [v, u]]) {
    const q: P3[] = [[a[0] - p[0] * h, a[1] - p[1] * h, a[2] - p[2] * h], [b[0] - p[0] * h, b[1] - p[1] * h, b[2] - p[2] * h], [b[0] + p[0] * h, b[1] + p[1] * h, b[2] + p[2] * h], [a[0] + p[0] * h, a[1] + p[1] * h, a[2] + p[2] * h]];
    m.faceTo(q, n[0], n[1], n[2]); m.faceTo(q, -n[0], -n[1], -n[2]);
  }
}

function rail(m: MeshBuf, a: P3, b: P3, h = 1.05, mid = true) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / 2.2));
  const up = (p: P3, t: number): P3 => [p[0], p[1] + t, p[2]];
  strut(m, up(a, h), up(b, h), 0.05);
  if (mid) strut(m, up(a, h / 2), up(b, h / 2), 0.04);
  for (let i = 0; i <= n; i++) { const p: P3 = [a[0] + ((b[0] - a[0]) * i) / n, a[1], a[2] + ((b[2] - a[2]) * i) / n]; strut(m, p, up(p, h), 0.05); }
}


function corner(r: XZ[], i: number, o: number, y: number): P3 {
  const n = r.length, p = r[i], e0 = edgeAB(r[(i + n - 1) % n], p), e1 = edgeAB(p, r[(i + 1) % n]);
  const k = o / (1 + e0.nx * e1.nx + e0.nz * e1.nz);
  return [p[0] + (e0.nx + e1.nx) * k, y, p[1] + (e0.nz + e1.nz) * k];
}
const CHASE = 0.7;
function band(m: MeshBuf, r: XZ[], o0: number, y0: number, o1: number, y1: number, gap = false) {
  for (let i = 0; i < r.length; i++) {
    const j = (i + 1) % r.length, A = corner(r, i, o0, y0), B = corner(r, j, o0, y0), C = corner(r, j, o1, y1), D = corner(r, i, o1, y1);
    const e = edgeAB(r[i], r[j]);
    if (gap && sideOf(e) === 'W') {
      const s = along(e, LADDER);
      m.face([A, at(e, s - CHASE, y0, o0), at(e, s - CHASE, y1, o1), D]);
      m.face([at(e, s + CHASE, y0, o0), B, C, at(e, s + CHASE, y1, o1)]);
    } else m.face([A, B, C, D]);
  }
}

function screen(k: MassSite) {
  const m = k.m, r = k.mass.poly[0], b = k.model.base, deck = k.mass.y1, y0 = b + FOOT, yk = b + KNEE, y1 = b + TOP;
  const back = IN - LIP;
  if (k.lod === 2) { m.paint(SKIN); band(m, r, OUT, y0, IN, y1); m.paint(LINER); band(m, r, IN, y1, IN, deck); return; }
  m.paint(FASCIA); band(m, r, 0, y0, OUT, y0, true); band(m, r, OUT, y0, OUT, yk, true);
  m.paint(SKIN); band(m, r, OUT, yk, IN, y1 - 0.12, true);
  chase(k);
  m.paint(CAP); band(m, r, IN, y1 - 0.12, IN, y1); band(m, r, IN, y1, back, y1);
  m.paint(LINER); band(m, r, back, y1, back, y1 - 0.2); band(m, r, back, y1 - 0.2, -0.08, deck);
  const slope = (t: number): [number, number] => [OUT + (IN - OUT) * t, yk + (y1 - 0.12 - yk) * t];
  for (let i = 0; i < r.length; i++) {
    const e = edgeAB(r[i], r[(i + 1) % r.length]), inner = edgeAB(pt2(e, e.len, back), pt2(e, 0, back));
    const posts = Math.round(e.len / (k.lod ? 4 : 1.8));
    if (k.lod) {
      m.paint(STEEL);
      for (let j = 1; j < posts; j++) { const s = (j / posts) * e.len; flat(m, inner, s - 0.1, s + 0.1, deck, y1, 0.03); }
      continue;
    }
    const cnt = Math.round(e.len / 1.2);
    m.paint(SEAM);
    if (k.close) for (let j = 1; j < cnt; j++) {
      const s = (j / cnt) * e.len;
      if (s < -IN + 0.2 || s > e.len + IN - 0.2 || (sideOf(e) === 'W' && Math.abs(s - along(e, LADDER)) < CHASE + 0.1)) continue;
      const [oa, ya] = slope(0), [ob, yb] = slope(1);
      m.faceTo([at(e, s - 0.035, ya, oa), at(e, s, ya, oa + 0.05), at(e, s, yb, ob + 0.05), at(e, s - 0.035, yb, ob)], e.nx - e.tx, 0.3, e.nz - e.tz);
      m.faceTo([at(e, s + 0.035, ya, oa), at(e, s, ya, oa + 0.05), at(e, s, yb, ob + 0.05), at(e, s + 0.035, yb, ob)], e.nx + e.tx, 0.3, e.nz + e.tz);
    }
    m.paint(CAP).beam(corner(r, i, OUT + 0.02, yk), corner(r, i, IN + 0.02, y1 - 0.1), 0.14);
    m.paint(STEEL);
    const o = back - 0.1;
    m.beam(at(e, -o, y1 - 0.3, o), at(e, e.len + o, y1 - 0.3, o), 0.16);
    strut(m, at(e, -o, deck + 1.3, o + 0.35), at(e, e.len + o, deck + 1.3, o + 0.35), 0.12);
    for (let j = 1; j < posts; j++) {
      const s = (j / posts) * e.len;
      m.ebox(e, s - 0.08, s + 0.08, deck, y1 - 0.3, o - 0.08, o + 0.08, 3);
      if (j % 3 === 0) strut(m, at(e, s, y1 - 0.9, o), at(e, s, deck, o - 1.3), 0.1);
    }
  }
}

function chase(k: MassSite) {
  const w = k.detail.walls.find((q) => sideOf(q.e) === 'W');
  if (!w) return;
  const m = k.m, e = w.e, s = along(e, LADDER), b = k.model.base, y0 = b + FOOT, yk = b + KNEE, y1 = b + TOP - 0.12, o = 0.14;
  const yc = yk + ((OUT - o) / (OUT - IN)) * (y1 - yk);
  flat(m.paint(SKIN), e, s - CHASE, s + CHASE, y0, yc, o);
  level(m, e, s - CHASE, s + CHASE, y0, 0, o, -1);
  m.paint(SKIN).faceTo([at(e, s - CHASE, yc, o), at(e, s + CHASE, yc, o), at(e, s + CHASE, y1, IN), at(e, s - CHASE, y1, IN)], e.nx, 0.3, e.nz);
  m.paint(FASCIA);
  for (const d of [-1, 1]) { const u = s + d * CHASE; m.faceTo([at(e, u, y0, o), at(e, u, y0, OUT), at(e, u, yk, OUT), at(e, u, yc, o)], -e.tx * d, 0, -e.tz * d); }
}

function crossover(k: MassSite) {
  if (k.lod === 2) return;
  const w = k.detail.walls.find((q) => sideOf(q.e) === 'W');
  if (!w) return;
  const m = k.m, e = w.e, s = along(e, LADDER), y = k.model.base + k.model.b.height + 0.7, deck = k.mass.y1, o0 = IN - LIP - 1.3, o1 = 0.2;
  m.paint(GRATE).ebox(e, s - 0.5, s + 0.5, y - 0.12, y, o0, o1);
  if (k.lod) return;
  m.paint(GALV);
  for (const d of [-0.5, 0.5]) {
    rail(m, at(e, s + d, y, o1), at(e, s + d, y, o0), 1.05, k.close);
    m.beam(at(e, s + d * 0.8, y - 0.12, o0 + 0.1), at(e, s + d * 0.8, deck, o0 + 0.1), 0.1);
  }
  for (const d of [-0.25, 0.25]) strut(m, at(e, s + d, deck, o0 - 0.05), at(e, s + d, y + 1.05, o0 - 0.05), 0.06);
  for (let t = deck + 0.3; t < y; t += 0.3) strut(m, at(e, s - 0.25, t, o0 - 0.05), at(e, s + 0.25, t, o0 - 0.05), 0.04);
}


interface Tower { x: number; z: number; alongX: boolean; L: number; W: number; y0: number; y1: number; body: Surf; fanR: number }

function fan(k: MassSite, x: number, y: number, z: number, R: number, body: Surf) {
  const m = k.m, n = k.lod ? 8 : 14, h = 0.6;
  m.paint(body).cyl(x, y, z, R + 0.12, R, h, n, false);
  m.paint(DARK).cyl(x, y + h - 0.22, z, R + 0.02, R + 0.02, 0.02, n);
  if (k.lod) return;
  m.paint(S(SURF.plain, shade(body.c, 0.7)));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = ((i + 1) / n) * Math.PI * 2, P = (t: number, r: number, yy: number): P3 => [x + Math.cos(t) * r, yy, z + Math.sin(t) * r];
    m.faceTo([P(a, R - 0.04, y + h - 0.2), P(c, R - 0.04, y + h - 0.2), P(c, R - 0.04, y + h), P(a, R - 0.04, y + h)], -Math.cos(a), 0, -Math.sin(a));
  }
  m.paint(CAP);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = ((i + 1) / n) * Math.PI * 2, P = (t: number, r: number): P3 => [x + Math.cos(t) * r, y + h, z + Math.sin(t) * r];
    m.faceTo([P(a, R - 0.04), P(c, R - 0.04), P(c, R + 0.05), P(a, R + 0.05)], 0, 1, 0);
  }
  m.paint(BLADE).cyl(x, y + h - 0.2, z, 0.34, 0.3, 0.14, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + x, c = Math.cos(a), s = Math.sin(a), P = (d: number, w: number, t: number): P3 => [x + c * d - s * w, y + h - 0.1 + t, z + s * d + c * w];
    m.faceTo([P(0.3, -0.12, -0.05), P(R - 0.1, -0.2, -0.05), P(R - 0.1, 0.2, 0.05), P(0.3, 0.14, 0.05)], 0, 1, 0);
  }
}

function tower(k: MassSite, t: Tower) {
  const m = k.m, deck = k.mass.y1, { L, W, y0, y1, body } = t;
  const hx = (t.alongX ? L : W) / 2, hz = (t.alongX ? W : L) / 2, x0 = t.x - hx, x1 = t.x + hx, z0 = t.z - hz, z1 = t.z + hz;
  const lid = S(SURF.plain, shade(body.c, 1.12));
  if (k.lod === 2) { m.paint(body); bx(m, x0, deck, z0, x1, y1 + 0.3, z1); return; }
  const ring: XZ[] = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];
  const lo = y0 + 0.4, hi = y1 - 0.45, lean = 0.4;
  const core = (d: number) => (t.alongX ? [x0, z0 + d, x1, z1 - d] : [x0 + d, z0, x1 - d, z1]);
  const [c0, c1, c2, c3] = core(lean);
  m.paint(body); bx(m, c0, lo, c1, c2, hi, c3, 3);
  bx(m, x0, hi, z0, x1, y1, z1, 0);
  m.paint(S(body.s, shade(body.c, 0.85))); bx(m, x0 + 0.05, y0, z0 + 0.05, x1 - 0.05, lo, z1 - 0.05, 0);
  for (let i = 0; i < 4; i++) {
    const e = edgeAB(ring[i], ring[(i + 1) % 4]), intake = Math.abs(e.tx) > 0.5 === t.alongX;
    if (intake) {
      for (const [a, c] of [[0.12, L / 2 - 0.1], [L / 2 + 0.1, L - 0.12]]) {
        m.paint(INTAKE).faceTo([at(e, a, lo, -lean + 0.03), at(e, c, lo, -lean + 0.03), at(e, c, hi, -0.02), at(e, a, hi, -0.02)], e.nx, -0.2, e.nz);
        if (k.lod) continue;
        m.paint(S(SURF.plain, 0x474d53));
        const slats = k.close ? 7 : 5;
        for (let j = 1; j <= slats; j++) {
          const f = j / (slats + 1), y = lo + (hi - lo) * f, o = -lean + 0.03 + (lean - 0.05) * f;
          m.faceTo([at(e, a, y - 0.08, o + 0.1), at(e, c, y - 0.08, o + 0.1), at(e, c, y + 0.06, o), at(e, a, y + 0.06, o)], e.nx, 0.8, e.nz);
        }
      }
      if (!k.lod) { m.paint(body); for (const s of [0.06, L / 2, L - 0.06]) m.beam(at(e, s, lo, -lean + 0.06), at(e, s, hi, -0.04), 0.14); }
    } else if (!k.lod) {
      m.paint(S(SURF.plain, shade(body.c, 0.78)));
      for (let s = 1.2; s < W - 0.6; s += 1.2) flat(m, e, s - 0.02, s + 0.02, lo, hi, 0.01);
      flat(m, e, 0, W, hi - 0.02, hi + 0.02, 0.01);
      m.paint(S(SURF.plain, shade(body.c, 0.9))).relief(e, W / 2 - 0.45, W / 2 + 0.45, lo + 0.2, lo + 1.7, 0.04);
      flat(m.paint(DARK), e, W / 2 + 0.25, W / 2 + 0.32, lo + 0.9, lo + 1.05, 0.05);
    }
  }
  const [d0, d1, d2, d3] = core(1.1);
  m.paint(lid); bx(m, d0, y1, d1, d2, y1 + 0.12, d3);
  if (!k.lod) {
    m.paint(S(SURF.plain, shade(body.c, 0.95)));
    for (const [a, c] of [[0.15, 1.0], [W - 1.0, W - 0.15]]) for (const [p, q] of [[0.15, L / 2 - 0.08], [L / 2 + 0.08, L - 0.15]]) {
      if (t.alongX) bx(m, x0 + p, y1, z0 + a, x0 + q, y1 + 0.05, z0 + c); else bx(m, x0 + a, y1, z0 + p, x0 + c, y1 + 0.05, z0 + q);
    }
  }
  m.paint(STEEL);
  if (k.lod) { m.paint(DARK); bx(m, x0 + 0.8, deck, z0 + 0.8, x1 - 0.8, y0, z1 - 0.8, 3); }
  else {
    const P = (u: number, v: number, y: number): P3 => (t.alongX ? [x0 + u, y, z0 + v] : [x0 + v, y, z0 + u]);
    for (const v of [0.7, W - 0.7]) {
      const a = P(0, v, y0 - 0.3), c = P(L, v, y0);
      bx(m, Math.min(a[0], c[0]) - (t.alongX ? 0 : 0.12), a[1], Math.min(a[2], c[2]) - (t.alongX ? 0.12 : 0), Math.max(a[0], c[0]) + (t.alongX ? 0 : 0.12), c[1], Math.max(a[2], c[2]) + (t.alongX ? 0.12 : 0), 2);
      for (const u of [0.3, L / 2, L - 0.3]) { const p = P(u, v, deck); bx(m, p[0] - 0.11, deck, p[2] - 0.11, p[0] + 0.11, y0 - 0.3, p[2] + 0.11, 3); }
      strut(m, P(0.3, v, deck + 0.1), P(L / 2, v, y0 - 0.3), 0.08); strut(m, P(L - 0.3, v, deck + 0.1), P(L / 2, v, y0 - 0.3), 0.08);
    }
    m.paint(GALV);
    const R: P3[] = [[x0 + 0.06, y1, z0 + 0.06], [x0 + 0.06, y1, z1 - 0.06], [x1 - 0.06, y1, z1 - 0.06], [x1 - 0.06, y1, z0 + 0.06]];
    for (let i = 0; i < 4; i++) rail(m, R[i], R[(i + 1) % 4], 1.0, k.close);
  }
  for (const d of [-L / 4, L / 4]) fan(k, t.alongX ? t.x + d : t.x, y1 + 0.12, t.alongX ? t.z : t.z + d, t.fanR, body);
}

function towers(b: number): Tower[] {
  const newer = S(SURF.plain, 0x8e969c), older = S(SURF.plain, 0xb0b3b1);
  return [
    { x: 432.6, z: 1643.2, alongX: false, L: 7.2, W: 7.0, y0: b + 7.3, y1: b + 10.1, body: older, fanR: 1.5 },
    { x: 449.8, z: 1642.4, alongX: true, L: 7.4, W: 6.6, y0: b + 7.9, y1: b + 11.2, body: newer, fanR: 1.6 },
    { x: 460.0, z: 1642.2, alongX: true, L: 7.4, W: 6.6, y0: b + 7.9, y1: b + 11.2, body: newer, fanR: 1.6 },
  ];
}

function pipes(k: MassSite, T: Tower[]) {
  if (k.lod === 2) return;
  const m = k.m, deck = k.mass.y1, n = k.lod ? 5 : 8, st = k.lod ? 0 : 2, y = deck + 0.75, main = 1648.6;
  for (const t of T) {
    const top = t.y1 - 0.3;
    if (t.alongX) {
      const x = t.x + t.L / 2 + 0.55;
      m.paint(RISER);
      run(m, [[x, deck, t.z + 1.6], [x, top, t.z + 1.6], [x - 0.6, top, t.z + 1.6]], 0.26, n, 0.4, st);
      m.paint(PIPE);
      for (const d of k.lod ? [1.8] : [-1.8, 1.8]) run(m, [[t.x + d, t.y0, t.z + 2.2], [t.x + d, y, t.z + 2.2], [t.x + d, y, main], [t.x + d, deck, main]], 0.24, n, 0.4, st);
      if (!k.lod) {
        m.paint(STEEL); for (const h of [t.y0 + 0.6, top - 0.8]) bx(m, x - 0.6, h, t.z + 1.5, x, h + 0.1, t.z + 1.7);
        const lx = t.x - t.L / 2 - 0.2, lz = t.z - 1.8;
        m.paint(GALV);
        for (const d of [-0.25, 0.25]) strut(m, [lx, deck, lz + d], [lx, t.y1 + 1, lz + d], 0.06);
        if (k.close) for (let h = deck + 0.3; h < t.y1; h += 0.35) strut(m, [lx, h, lz - 0.25], [lx, h, lz + 0.25], 0.04);
        m.paint(S(SURF.plain, 0x3f5a78));
        for (const d of [-1.8, 1.8]) { tube(m, [t.x + d, y, main - 1.6], [t.x + d, y, main - 1.3], 0.32, 10, true); bx(m, t.x + d - 0.05, y, main - 1.5, t.x + d + 0.05, y + 0.6, main - 1.4); bx(m, t.x + d - 0.2, y + 0.6, main - 1.65, t.x + d + 0.2, y + 0.64, main - 1.25, 0); }
      }
    } else {
      const x = t.x + t.W / 2 + 0.5;
      m.paint(PIPE);
      run(m, [[x, deck, t.z], [x, top, t.z], [x - 0.6, top, t.z]], 0.24, n, 0.4, st);
      for (const d of k.lod ? [0] : [-1.2, 0, 1.2]) run(m, [[t.x + d, t.y0, t.z + 2.6], [t.x + d, y - 0.2, t.z + 2.6], [t.x + d, y - 0.2, main + 0.6], [t.x + d, deck, main + 0.6]], 0.16, n, 0.3, st);
    }
  }
  m.paint(PIPE);
  run(m, [[441.3, deck, 1650], [441.3, y, 1650], [441.3, y, 1636.6], [460, y, 1636.6], [460, y, 1638.2], [460, T[2].y1 - 0.3, 1638.2], [460, T[2].y1 - 0.3, 1639]], 0.3, n, 0.5, st);
  run(m, [[449.8, y, 1636.6], [449.8, y, 1638.4], [449.8, T[1].y1 - 0.3, 1638.4], [449.8, T[1].y1 - 0.3, 1639.2]], 0.26, n, 0.45, st);
  if (k.lod) return;
  run(m.paint(RISER), [[440.4, deck, 1650], [440.4, y - 0.3, 1650], [440.4, y - 0.3, 1635.8], [446.5, y - 0.3, 1635.8], [446.5, deck, 1635.8]], 0.16, 8, 0.3, 2);
  m.paint(PIPE);
  run(m, [[442.1, deck, 1649.2], [442.1, y - 0.15, 1649.2], [442.1, y - 0.15, 1637.3], [445.6, y - 0.15, 1637.3], [445.6, y - 0.15, 1640.2], [446.6, y - 0.15, 1640.2]], 0.22, 8, 0.4, 2);
  m.paint(STEEL);
  for (let z = 1638; z < 1650; z += 3.5) bx(m, 440.1, deck, z - 0.1, 442.4, y - 0.4, z + 0.1);
  for (let x = 443; x < 460; x += 4) bx(m, x - 0.1, deck, 1636.2, x + 0.1, y - 0.3, 1637);
  m.paint(GALV);
  for (let x = 444; x < 460; x += 6) tube(m, [x, y, 1636.6], [x + 0.08, y, 1636.6], 0.37, 10, true);
}

function plant(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, deck = k.mass.y1;
  m.paint(S(SURF.plain, 0xaeb1b1)); bx(m, 442.6, deck + 0.3, 1641.3, 444.9, deck + 2.6, 1645);
  m.paint(STEEL); bx(m, 442.7, deck, 1641.4, 444.8, deck + 0.3, 1644.9, 3);
  m.paint(S(SURF.plain, 0xb9b6ad));
  if (k.lod) bx(m, 431.5, deck, 1635.1, 437.3, deck + 1.5, 1636.1);
  else for (let i = 0; i < 4; i++) m.cyl(432 + i * 1.6, deck, 1635.6, 0.5, 0.5, 1.5, 10);
  m.paint(S(SURF.panel, 0x8e6a55)); bx(m, 434.5, deck, 1634.2, 439.2, deck + 0.9, 1634.9);
  m.paint(S(SURF.panel, 0x7f878c)); bx(m, 447, deck, 1637.3, 448.8, deck + 1.3, 1638.5);
  if (k.lod) return;
  const e = edgeAB([442.6, 1641.3], [442.6, 1645]);
  m.paint(STEEL);
  for (const s of [0.3, 1.25, 2.2, 3.4]) flat(m, e, s - 0.02, s + 0.02, deck + 0.5, deck + 2.4, 0.01);
  flat(m.paint(INTAKE), e, 0.45, 1.1, deck + 1.9, deck + 2.4, 0.01);
  m.paint(GALV);
  for (const z of [1642, 1642.5, 1643]) run(m, [[444.9, deck + 2.2, z], [445.5, deck + 2.2, z], [445.5, deck + 0.2, z], [446.6, deck + 0.2, z]], 0.06, 6, 0.15, 1);
  m.paint(S(SURF.plain, 0x8a8c8c)); bx(m, 443.2, deck + 2.6, 1642.2, 444.3, deck + 3.1, 1643.4);
  m.paint(PIPE); run(m, [[432, deck + 1.5, 1635.6], [432, deck + 1.9, 1635.6], [437.6, deck + 1.9, 1635.6], [437.6, deck, 1635.6]], 0.08, 6, 0.15, 1);
  m.paint(S(SURF.plain, 0x9a9c9c)); bx(m, 443.5, deck, 1649.9, 444.7, deck + 0.45, 1651.1);
}


interface Vent { s: number; y: number; w: number; h: number; pale?: boolean }

function ventsOn(side: string): Vent[] {
  const trio = (s: number): Vent[] => [-1.15, 0, 1.15].map((d) => ({ s: s + d, y: 3.9, w: 0.85, h: 0.6 }));
  if (side === 'S') return [...trio(8), ...trio(24), ...trio(41), { s: 29.8, y: 0.7, w: 3.2, h: 1.2, pale: true }];
  if (side === 'E') return [{ s: 17.5, y: 1.6, w: 1.4, h: 0.8 }];
  if (side === 'N') return trio(22);
  return trio(18.5);
}

function walls(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, b = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e, vents = ventsOn(sideOf(e));
    const grille = (v: Vent) => S(SURF.louver, v.pale ? 0x8f8e88 : 0x5e5a54);
    if (k.lod) {
      for (let i = 0; i < vents.length; i++) {
        const v = vents[i];
        if (v.w === 0.85) { flat(m.paint(grille(v)), e, v.s - 0.42, v.s + 2.72, b + v.y, b + v.y + v.h, 0.05); i += 2; }
        else flat(m.paint(grille(v)), e, v.s - v.w / 2, v.s + v.w / 2, b + v.y, b + v.y + v.h, 0.05);
      }
      continue;
    }
    for (const v of vents) {
      const a = v.s - v.w / 2, c = v.s + v.w / 2, p = b + v.y, q = p + v.h, t = 0.06;
      flat(m.paint(grille(v)), e, a, c, p, q, 0.03);
      m.paint(S(SURF.plain, v.pale ? 0x9c9b95 : 0x8d877c));
      m.relief(e, a - t, c + t, q, q + t, 0.1); m.relief(e, a - t, c + t, p - t, p, 0.13);
      m.relief(e, a - t, a, p, q, 0.1); m.relief(e, c, c + t, p, q, 0.1);
      if (v.pale) m.relief(e, v.s - 0.03, v.s + 0.03, p, q, 0.09);
      m.paint(S(SURF.plain, v.pale ? 0xa5a49e : 0x7d786f));
      for (let y = p + 0.1; y < q - 0.04; y += k.close ? 0.12 : 0.2) m.faceTo([at(e, a, y - 0.04, 0.08), at(e, c, y - 0.04, 0.08), at(e, c, y + 0.03, 0.03), at(e, a, y + 0.03, 0.03)], e.nx, 0.7, e.nz);
    }
  }
}

 
function apron(k: MassSite, e: Edge, p: number, q: number, R: number, paint: Surf, up = 0.08) {
  const m = k.m.paint(paint), lift = k.lod ? 0.12 : up, n = k.lod ? 1 : Math.ceil((q - p) / 2), r = k.lod ? 1 : Math.ceil(R / 2);
  const G = (i: number, j: number, up = lift): P3 => { const g = at(e, p + ((q - p) * i) / n, 0, (R * j) / r); g[1] = k.groundY(g[0], g[2]) + up; return g; };
  for (let i = 0; i < n; i++) for (let j = 0; j < r; j++) m.faceTo([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
  if (k.lod) return;
  for (let j = 0; j < r; j++) for (const [i, dir] of [[0, -1], [n, 1]]) m.faceTo([G(i, j), G(i, j + 1), G(i, j + 1, -0.3), G(i, j, -0.3)], e.tx * dir, 0, e.tz * dir);
  for (let i = 0; i < n; i++) m.faceTo([G(i, r), G(i + 1, r), G(i + 1, r, -0.3), G(i, r, -0.3)], e.nx, 0, e.nz);
}

function westApron(k: MassSite) {
  const w = k.detail.walls.find((q) => sideOf(q.e) === 'W');
  if (!w || k.lod === 2) return;
  const e = w.e, a = along(e, [425.7, 1641]), c = along(e, [425.7, 1646.2]), d = along(e, [425.7, 1647.8]);
  apron(k, e, a, c, 12, S(SURF.concrete, 0x77787a), 0.04);
  apron(k, e, c, d, 12, CONC, 0.05);
  if (k.lod) return;
  for (const o of k.doors) {
    if (o.wall !== w || o.w < 3) continue;
    const y = o.ground + o.rise + o.h;
    k.m.paint(S(SURF.plain, 0x7c7f80)).relief(e, o.s - o.w / 2 - 0.2, o.s + o.w / 2 + 0.2, y + 0.1, y + 0.6, 0.5);
    k.m.paint(DARK).relief(e, o.s - 0.22, o.s + 0.22, y + 0.85, y + 1.15, 0.25);
    flat(k.m.paint(LAMP), e, o.s - 0.18, o.s + 0.18, y + 0.88, y + 1.05, 0.26);
  }
}

function entry(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m;
  for (const d of k.doors) {
    if (!d.main) continue;
    const e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, c = d.s + d.w / 2, top = y + d.h;
    apron(k, e, d.s - 1.6, d.s + 1.6, 3.1, CONC);
    if (k.lod) continue;
    m.paint(S(SURF.plain, 0x3a3c3d));
    m.relief(e, a - 0.14, a, y, top + 0.14, 0.22); m.relief(e, c, c + 0.14, y, top + 0.14, 0.22); m.relief(e, a, c, top, top + 0.14, 0.22);
    flat(m.paint(S(SURF.plain, 0x5b5a55)), e, a, c, y, top, 0.13);
    flat(m.paint(DARK), e, d.s - 0.015, d.s + 0.015, y, top, 0.135);
    m.paint(GALV);
    for (const dir of [-1, 1]) {
      const mid = d.s + (dir * d.w) / 4, pull = d.s + dir * 0.12;
      flat(m, e, mid - d.w / 4 + 0.05, mid + d.w / 4 - 0.05, y + 0.08, y + 0.33, 0.135);
      m.ebox(e, pull - 0.02, pull + 0.02, y + 0.95, y + 1.25, 0.13, 0.2);
    }
    flat(m.paint(S(SURF.plain, 0xd8d6cf)), e, d.s + 0.25, d.s + 0.6, y + 1.5, y + 1.75, 0.136);
    m.paint(DARK).relief(e, d.s - 0.22, d.s + 0.22, top + 0.55, top + 0.85, 0.25);
    flat(m.paint(LAMP), e, d.s - 0.18, d.s + 0.18, top + 0.58, top + 0.75, 0.26);
  }
}

export default {
  id: 'osm:way/138260115',
  style(st) {
    st.wall = S(SURF.concrete, WALLC);
    st.plinth = S(SURF.concrete, shade(WALLC, 0.92));
    st.plinthH = 0.3;
  },
  draw(k) {
    if (k.index !== 0) return;
    const f = k.m.facade, c = k.m.cuts, coarse = k.m.coarse; k.m.facade = null; k.m.cuts = null; k.m.coarse = false;
    const T = towers(k.model.base);
    screen(k); crossover(k);
    for (const t of T) tower(k, t);
    pipes(k, T); plant(k); walls(k); entry(k); westApron(k);
    k.m.facade = f; k.m.cuts = c; k.m.coarse = coarse;
  },
  collide(k) {
    if (k.index !== 0) return;
    const r = k.mass.poly[0], y1 = k.model.base + TOP;
    band(k.m, r, OUT, k.mass.y1, IN, y1); band(k.m, r, IN - LIP, y1, IN - LIP, k.mass.y1);
  },
} satisfies Site;
