import type { XZ } from '../../../core/data.ts';
import { triangulate, waterY, type Zone } from '../areas.ts';
import { B_PATH, type Out } from '../build-roads.ts';
import type { Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { L } from '../surfaces.ts';
import { area, clipHalf, dist, inRing, lerp, miters } from '../util.ts';
import { COPING, COPING_UP, DECK_LIFT, FENCE_H, poolsideOf, type Look, type Piece } from './pools.ts';

const STEEL = 0xc4c8cc, WHITE = 0xf2f2ee;

export function buildPoolside(o: Out, M: Model, z: Zone, owns: boolean) {
  const p = poolsideOf(M, z);
  if (!p) return false;
  if (!owns) return true;
  o.cast?.(0);
  const { g, s: m, lod } = o, k = p.look, b = p.box, near = lod === 0;
  const ground = (x: number, y: number) => M.t.at(x, y) + DECK_LIFT;

  const { pts, idx } = triangulate([p.ring, z.poly[0]]);
  g.use(L[k.deck], k.deckTint, k.deckK, B_PATH);
  const V = ([x, y]: XZ) => [x, y, x * b.ux + y * b.uz, -x * b.uz + y * b.ux, DECK_LIFT];
  for (let i = 0; i < idx.length; i += 3) lay(g, [V(pts[idx[i]]), V(pts[idx[i + 1]]), V(pts[idx[i + 2]])]);
  m.use(L.cast, k.deckTint, 0.85, 0);
  const turn = area(p.ring) > 0 ? -1 : 1;
  p.ring.forEach((a, i) => {
    const c = p.ring[(i + 1) % p.ring.length], l = dist(a, c), parts = Math.ceil(l / 6), ox = (-(c[1] - a[1]) / l) * turn, oz = ((c[0] - a[0]) / l) * turn;
    for (let j = 0; j < parts; j++) {
      const [x0, z0, x1, z1] = [lerp(a[0], c[0], j / parts), lerp(a[1], c[1], j / parts), lerp(a[0], c[0], (j + 1) / parts), lerp(a[1], c[1], (j + 1) / parts)], y0 = ground(x0, z0), y1 = ground(x1, z1);
      m.faceTo([x0, y0 - 0.2, z0], [x1, y1 - 0.2, z1], [x1, y1, z1], [x0, y0, z0], ox, 0, oz);
    }
  });

  const r = z.poly[0], n = r.length, sg = area(r) > 0 ? 1 : -1, mm = miters([r[n - 1], ...r, r[0]], 2.5);
  for (let i = 0; i < n; i++) {
    const a = r[i], c = r[(i + 1) % n], ma = mm[i + 1], mc = mm[((i + 1) % n) + 1], l = dist(a, c), parts = Math.max(1, Math.ceil(l / 6));
    const nx = (-(c[1] - a[1]) / l) * sg, nz = ((c[0] - a[0]) / l) * sg;
    for (let j = 0; j < parts; j++) {
      const ends = [j / parts, (j + 1) / parts].map((t, e) => {
        const x = lerp(a[0], c[0], t), y = lerp(a[1], c[1], t), q: XZ = e ? (j < parts - 1 ? [nx * sg, nz * sg] : mc) : j ? [nx * sg, nz * sg] : ma;
        const w = waterY(z, M.t, x, y), foot = ground(x - q[0] * sg * COPING, y - q[1] * sg * COPING);
        return { P: (d: number, h: number) => [x + q[0] * sg * d, h, y + q[1] * sg * d], w, foot, top: Math.max(w + COPING_UP, foot + 0.05) };
      });
      const [A, B] = ends, lip = 0.05, under = 0.07;
      const band = (d0: number, h0: (e: typeof A) => number, d1: number, h1: (e: typeof A) => number, tx: number, ty: number, tz: number) => m.faceTo(A.P(d0, h0(A)), B.P(d0, h0(B)), B.P(d1, h1(B)), A.P(d1, h1(A)), tx, ty, tz);
      const top = (e: typeof A) => e.top, low = (e: typeof A) => e.top - under;
      m.use(L.cast, k.coping, k.copingK, 0);
      band(lip, top, -COPING, top, 0, 1, 0);
      band(lip, low, lip, top, nx, 0, nz);
      band(-COPING, (e) => e.foot - 0.05, -COPING, top, -nx, 0, -nz);
      m.solid(k.tile);
      band(0, (e) => e.w - 0.1, 0, low, nx, 0, nz);
      if (near) { m.use(L.cast, k.coping, k.copingK * 0.8, 0); band(0, low, lip, low, 0, -1, 0); }
    }
  }
  o.cast?.(2);

  for (const q of p.ladders) {
    m.frame(q.x, q.y, q.z, q.yaw).metal(STEEL);
    const base = Math.max(COPING_UP, q.deck - q.y + 0.05), seg = near ? 5 : 3, arc = near ? 5 : 2;
    const path = [[0.3, base]];
    for (let i = 0; i <= arc; i++) path.push([0.04 + 0.26 * Math.cos((i / arc) * Math.PI), base + 0.6 + 0.26 * Math.sin((i / arc) * Math.PI)]);
    path.push([-0.22, -0.3]);
    for (const s of [-0.28, 0.28]) {
      for (let i = 1; i < path.length; i++) m.rod(s, path[i - 1][1], path[i - 1][0], s, path[i][1], path[i][0], 0.028, seg);
      if (near) m.cyl(s, base - 0.02, 0.3, 0.06, 0.05, 0.06, 6);
    }
    m.box(0, 0.0, -0.26, 0.56, 0.04, 0.14, true);
  }

  for (const [a, c] of p.fence) fence(m, a, c, ground, k, near);
  for (const q of p.gates) {
    const l = dist(q.a, q.b);
    if (l > 5) continue;
    const dx = (q.b[0] - q.a[0]) / l, dz = (q.b[1] - q.a[1]) / l;
    m.solid(k.fence);
    for (const e of [q.a, q.b]) m.frame(e[0], ground(e[0], e[1]), e[1], 0).box(0, -0.2, 0, 0.14, FENCE_H + 0.35, 0.14);
    const leaves = l > 2.4 ? 2 : 1, w = Math.min(1.3, l / leaves - 0.1);
    for (let i = 0; i < leaves; i++) {
      const h = i ? q.b : q.a, s = i ? -1 : 1, hinge: XZ = [h[0] + dx * s * 0.08 + q.into[0] * 0.08, h[1] + dz * s * 0.08 + q.into[1] * 0.08];
      const tip: XZ = [hinge[0] + q.into[0] * w, hinge[1] + q.into[1] * w];
      if (!inRing(r, tip[0], tip[1]) && !inRing(r, tip[0] + q.into[0] * 0.4, tip[1] + q.into[1] * 0.4)) fence(m, hinge, tip, ground, k, near, true);
    }
  }
  for (const q of p.pieces) piece(m.frame(q.x, q.y, q.z, q.yaw), q, k, near);
  m.frame(0, 0, 0, 0);
  o.cast?.(1);
  return true;
}

function lay(g: Mesh, t3: number[][]) {
  const t = g.t, s = t.cell;
  if (t.flat) return g.drape(t3);
  const xs = t3.map((q) => q[0]), zs = t3.map((q) => q[1]);
  for (let i = Math.floor((Math.min(...xs) - t.x0) / s); i <= Math.floor((Math.max(...xs) - t.x0) / s); i++) {
    const cx = t.x0 + i * s, col = clipHalf(clipHalf(t3, 1, 0, cx), -1, 0, -(cx + s));
    if (col.length < 3) continue;
    for (let j = Math.floor((Math.min(...zs) - t.z0) / s); j <= Math.floor((Math.max(...zs) - t.z0) / s); j++) {
      const cz = t.z0 + j * s, q = clipHalf(clipHalf(col, 0, 1, cz), 0, -1, -(cz + s)), d = cx + cz + s;
      if (q.length < 3) continue;
      for (const f of [clipHalf(q, -1, -1, -d), clipHalf(q, 1, 1, d)]) {
        if (f.length < 3) continue;
        const i0 = g.n;
        for (const v of f) g.gv(v[0], t.at(v[0], v[1]) + v[4], v[1], v[2], v[3]);
        for (let k = 1; k < f.length - 1; k++) g.up(i0, i0 + k, i0 + k + 1);
      }
    }
  }
}

function fence(m: Mesh, a: XZ, c: XZ, ground: (x: number, y: number) => number, k: Look, near: boolean, leaf = false) {
  const l = dist(a, c);
  if (l < 0.1) return;
  const n = Math.max(1, Math.ceil(l / (near ? 2.5 : 6))), dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l, yaw = Math.atan2(-dz, dx);
  m.solid(k.fence);
  const H = leaf ? FENCE_H - 0.08 : FENCE_H;
  for (let i = 0; i < n; i++) {
    const x0 = lerp(a[0], c[0], i / n), z0 = lerp(a[1], c[1], i / n), x1 = lerp(a[0], c[0], (i + 1) / n), z1 = lerp(a[1], c[1], (i + 1) / n);
    const y0 = ground(x0, z0), y1 = ground(x1, z1), s = l / n, rise = y1 - y0;
    m.frame(x0, y0, z0, yaw);
    m.box(0, -0.25, 0, 0.08, H + 0.3, 0.08);
    if (i === n - 1) m.box(s, -0.25 + rise, 0, 0.08, H + 0.3, 0.08);
    for (const h of leaf ? [0.15, H * 0.55, H - 0.1] : [0.15, H - 0.12]) slat(m, 0, h, s, h + rise, 0.045, near);
    const bars = Math.max(1, Math.round(s / (near ? 0.22 : 1))), w = near ? 0.02 : 0.06;
    for (let j = 0; j < bars; j++) {
      const t = (j + 0.5) / bars, x = t * s, y = t * rise;
      if (near) picket(m, x, y + 0.08, y + H, w);
      else { const A = m.P(x - w, y + 0.08, 0), B = m.P(x + w, y + 0.08, 0), C = m.P(x + w, y + H, 0), D = m.P(x - w, y + H, 0); m.face(A, B, C, D); m.face(B, A, D, C); }
    }
  }
}

function picket(m: Mesh, x: number, y0: number, y1: number, r: number) {
  const c = [[x - r, r * 0.6], [x + r, r * 0.6], [x, -r * 1.1]];
  for (let e = 0; e < 3; e++) { const [a, b] = c[e], [d, f] = c[(e + 1) % 3]; m.face(m.P(a, y0, b), m.P(d, y0, f), m.P(d, y1, f), m.P(a, y1, b)); }
}

function slat(m: Mesh, x0: number, y0: number, x1: number, y1: number, t: number, full: boolean) {
  const h = t / 2, P = (x: number, y: number, z: number) => m.P(x, y, z);
  m.face(P(x0, y0 - h, h), P(x1, y1 - h, h), P(x1, y1 + h, h), P(x0, y0 + h, h));
  m.face(P(x1, y1 - h, -h), P(x0, y0 - h, -h), P(x0, y0 + h, -h), P(x1, y1 + h, -h));
  if (!full) return;
  m.face(P(x0, y0 + h, h), P(x1, y1 + h, h), P(x1, y1 + h, -h), P(x0, y0 + h, -h));
  m.face(P(x0, y0 - h, -h), P(x1, y1 - h, -h), P(x1, y1 - h, h), P(x0, y0 - h, h));
}

function slab(m: Mesh, x: number, w: number, z0: number, y0: number, z1: number, y1: number, t: number) {
  const l = Math.hypot(z1 - z0, y1 - y0) || 1, nz = (-(y1 - y0) / l) * t, ny = ((z1 - z0) / l) * t, f = ny < 0 ? -1 : 1;
  const a = x - w / 2, b = x + w / 2, up = (px: number, z: number, y: number) => m.P(px, y + ny * f, z + nz * f), dn = (px: number, z: number, y: number) => m.P(px, y, z);
  const o = m.P(0, 0, 0), T = (px: number, py: number, pz: number) => { const q = m.P(px, py, pz); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]] as const; };
  const N = T(0, ny * f, nz * f), D = T(0, y1 - y0, z1 - z0), X = T(1, 0, 0);
  m.faceTo(up(a, z0, y0), up(b, z0, y0), up(b, z1, y1), up(a, z1, y1), ...N);
  m.faceTo(dn(a, z0, y0), dn(b, z0, y0), dn(b, z1, y1), dn(a, z1, y1), -N[0], -N[1], -N[2]);
  m.faceTo(dn(b, z0, y0), dn(b, z1, y1), up(b, z1, y1), up(b, z0, y0), ...X);
  m.faceTo(dn(a, z0, y0), dn(a, z1, y1), up(a, z1, y1), up(a, z0, y0), -X[0], 0, -X[2]);
  m.faceTo(dn(a, z1, y1), dn(b, z1, y1), up(b, z1, y1), up(a, z1, y1), ...D);
  m.faceTo(dn(a, z0, y0), dn(b, z0, y0), up(b, z0, y0), up(a, z0, y0), -D[0], -D[1], -D[2]);
}

function canopy(m: Mesh, r: number, k: Look, near: boolean) {
  const n = 8, rim = 2.15, peak = 2.6, top = m.P(0, peak, 0);
  m.solid(k.frame); m.cyl(0, 0, 0, 0.025, 0.025, peak + 0.1, 4, false);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    const p = m.P(Math.cos(a0) * r, rim, Math.sin(a0) * r), q = m.P(Math.cos(a1) * r, rim, Math.sin(a1) * r);
    const c = k.striped && i % 2 ? k.shade2 : k.shade;
    const o = m.P(0, 0, 0), d = m.P(Math.cos(am), 2.5, Math.sin(am)), tx = d[0] - o[0], tz = d[2] - o[2];
    m.solid(c); tri(m, p, q, top, tx, 2.5, tz);
    m.use(L.solid, c, 0.8, 0); tri(m, p, q, top, -tx, -2.5, -tz);
    if (near) {
      const p2 = [p[0], p[1] - 0.14, p[2]], q2 = [q[0], q[1] - 0.14, q[2]];
      m.solid(c); m.faceTo(p, q, q2, p2, tx, 0, tz); m.faceTo(p, q, q2, p2, -tx, 0, -tz);
    }
  }
}

function tri(m: Mesh, a: number[], b: number[], c: number[], tx: number, ty: number, tz: number) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1, f = nx * tx + ny * ty + nz * tz < 0 ? -1 : 1;
  nx = (nx / l) * f; ny = (ny / l) * f; nz = (nz / l) * f;
  const i = m.v(a[0], a[1], a[2], nx, ny, nz, 0, 0);
  m.v(b[0], b[1], b[2], nx, ny, nz, 1, 0); m.v(c[0], c[1], c[2], nx, ny, nz, 0.5, 1);
  if (f > 0) m.idx.push(i, i + 1, i + 2); else m.idx.push(i, i + 2, i + 1);
}

const leg = (m: Mesh, x: number, z: number, h: number) => m.cyl(x, -0.2, z, 0.032, 0.032, h + 0.2, 3, false);

function chair(m: Mesh, k: Look, near: boolean) {
  m.solid(k.frame);
  if (near) for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) leg(m, x, z, 0.44);
  else m.box(0, 0, 0, 0.3, 0.42, 0.3);
  m.solid(k.cloth);
  m.box(0, 0.42, 0, 0.46, 0.06, 0.46, true);
  slab(m, 0, 0.46, 0.2, 0.48, 0.3, 0.9, 0.05);
}

function piece(m: Mesh, q: Piece, k: Look, near: boolean) {
  switch (q.kind) {
    case 'lounger': {
      const back = 0.62 + q.v * 0.3;
      m.solid(k.frame);
      if (near) {
        for (const s of [-0.3, 0.3]) { m.box(s, 0.24, 0, 0.05, 0.06, 1.9); for (const z of [-0.8, 0.75]) leg(m, s, z, 0.26); }
      } else m.box(0, 0, 0, 0.55, 0.3, 1.6);
      m.solid(k.cloth);
      m.box(0, 0.3, -0.3, 0.64, 0.08, 1.3, true);
      slab(m, 0, 0.64, 0.35, 0.32, 0.92, back, 0.08);
      if (near && q.v > 0.6) { m.solid(q.v > 0.8 ? WHITE : k.shade); m.box(0, 0.38, -0.45, 0.5, 0.015, 0.8); }
      return;
    }
    case 'umbrella':
      m.solid(0x3a3a3a); m.cyl(0, -0.05, 0, 0.25, 0.2, 0.14, 6);
      canopy(m, 1.25, k, near);
      return;
    case 'table': {
      const yaw = Math.atan2(m.sn, m.cs), seats = q.v < 0.3 ? 3 : 4;
      m.solid(k.frame); m.cyl(0, -0.05, 0, 0.28, 0.22, 0.08, 6);
      m.cyl(0, 0.71, 0, 0.55, 0.55, 0.04, near ? 10 : 6);
      if (near) { const c = m.P(0, 0.71, 0); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832, b = ((i + 1) / 10) * 6.2832; tri(m, c, m.P(Math.cos(a) * 0.55, 0.71, Math.sin(a) * 0.55), m.P(Math.cos(b) * 0.55, 0.71, Math.sin(b) * 0.55), 0, -1, 0); } }
      canopy(m, 1.4, k, near);
      for (let i = 0; i < seats; i++) {
        const a = yaw + (i / seats) * Math.PI * 2, x = q.x + Math.sin(a) * 0.85, z = q.z + Math.cos(a) * 0.85;
        chair(m.frame(x, q.y, z, a), k, near);
      }
      return;
    }
    case 'side':
      m.solid(k.frame); m.cyl(0, -0.05, 0, 0.16, 0.2, 0.5, 6);
      return;
    case 'sofa':
      m.solid(k.frame); m.box(0, -0.05, 0, q.w, 0.35, 0.85);
      for (const s of [-1, 1]) m.box(s * (q.w / 2 - 0.07), 0.3, 0, 0.14, 0.28, 0.85);
      m.box(0, 0.3, 0.37, q.w, 0.45, 0.11);
      m.solid(k.cloth); m.box(0, 0.3, -0.05, q.w - 0.3, 0.13, 0.72);
      slab(m, 0, q.w - 0.3, 0.3, 0.42, 0.36, 0.82, 0.14);
      return;
    case 'planter':
      m.use(L.cast, k.coping, 0.9, 0); m.cyl(0, -0.05, 0, 0.26, 0.34, 0.6, 8);
      m.solid(0x4a6a30); m.cyl(0, 0.55, 0, 0.3, 0.42, 0.3, 7, false); m.cyl(0, 0.85, 0, 0.42, 0.12, 0.35, 7);
      return;
    default: { const never: never = q.kind; return never; }
  }
}
