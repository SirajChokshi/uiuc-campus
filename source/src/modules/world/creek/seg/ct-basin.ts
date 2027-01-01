import { Line, clamp, lerp, noise, rng, smooth, miters, hash2 } from '../../util.ts';
import { facing, footing, outward } from '../seams-creek2.ts';
import { surface, quad, type Creek, type Copy, type Finish, type Kit, type Segment, type Sink, type V3, type XZ, type Side } from '../kit/index.ts';
type V = number[];
type Rnd = () => number;

function quadK(k: Kit, p: V[], t: V, tint: number, ks: number[], uv?: number[]) {
  let nx = (p[2][1] - p[0][1]) * (p[3][2] - p[1][2]) - (p[2][2] - p[0][2]) * (p[3][1] - p[1][1]);
  let ny = (p[2][2] - p[0][2]) * (p[3][0] - p[1][0]) - (p[2][0] - p[0][0]) * (p[3][2] - p[1][2]);
  let nz = (p[2][0] - p[0][0]) * (p[3][1] - p[1][1]) - (p[2][1] - p[0][1]) * (p[3][0] - p[1][0]);
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  let o = [0, 1, 2, 3];
  if (nx * t[0] + ny * t[1] + nz * t[2] < 0) { o = [0, 3, 2, 1]; nx = -nx; ny = -ny; nz = -nz; }
  const i0 = k.n;
  const flat = Math.abs(ny) > 0.75, hl = Math.hypot(nx, nz) || 1;
  for (const i of o) {
    const q = p[i];
    k.shade(tint, ks[i]);
    if (uv) k.v(q[0], q[1], q[2], nx, ny, nz, uv[i * 2], uv[i * 2 + 1]);
    else if (flat) k.v(q[0], q[1], q[2], nx, ny, nz, q[0], -q[2]);
    else k.v(q[0], q[1], q[2], nx, ny, nz, (q[0] * nz - q[2] * nx) / hl, q[1]);
  }
  k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}

interface StoneLook { layer: string; tint: number; k: number; wet?: number }

function ledge(k: Kit, R: Rnd, x: number, y: number, z: number, hx: number, h: number, hz: number, yaw: number, L: StoneLook, detail = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const tiltX = (R() - 0.5) * 0.1, tiltZ = (R() - 0.5) * 0.1;
  const W = (lx: number, v: number, lz: number): V => [x + lx * c + lz * s, y + v * h + (lx * tiltX + lz * tiltZ) * v, z - lx * s + lz * c];
  const plan: number[][] = [];
  const C = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i < 4; i++) {
    const [sx, sz] = C[i], cut = 0.15 + R() * 0.55, jx = 0.85 + R() * 0.2, jz = 0.85 + R() * 0.2;
    if (detail === 0) { plan.push([sx * jx * 0.9, sz * jz * 0.9]); continue; }
    const A = [sx * jx, sz * (jz - cut * (0.6 + R() * 0.6))], B = [sx * (jx - cut * (0.5 + R() * 0.6)), sz * jz];
    if (sx * sz > 0) plan.push(A, B); else plan.push(B, A);
  }
  const n = plan.length;
  const bev = clamp(0.1 / Math.max(h, 0.25), 0.1, 0.3);
  const rows: V[][] = [];
  const inset = plan.map(() => 0.08 + R() * 0.3), drop = plan.map(() => R() * 0.16), bulge = plan.map(() => (R() - 0.4) * 0.16);
  rows.push(plan.map((q) => W(q[0] * hx * 0.97, 0, q[1] * hz * 0.97)));
  if (detail === 2) rows.push(plan.map((q, i) => W(q[0] * hx * (1.02 + bulge[i] * 0.6), 0.42 + drop[i], q[1] * hz * (1.02 + bulge[i] * 0.6))));
  rows.push(plan.map((q, i) => W(q[0] * hx * (0.98 + bulge[i] * 0.5), 1 - bev - drop[i], q[1] * hz * (0.98 + bulge[i] * 0.5))));
  if (detail > 0) rows.push(plan.map((q, i) => W(q[0] * hx * (1 - inset[i]), 1 - drop[i] * 0.4, q[1] * hz * (1 - inset[i] * 1.2))));
  const shadeAt = (q: V, up: number) => {
    const t = clamp((q[1] - y) / h, 0, 1);
    let b = L.k * (0.55 + 0.45 * Math.min(1, t * 1.5)) * up;
    if (L.wet !== undefined) b *= 0.55 + 0.45 * smooth(L.wet - 0.02, L.wet + 0.22, q[1]);
    return b;
  };
  k.paint(L.layer, L.tint, L.k, 0.35);
  k.u0 = R() * 7; k.v0 = R() * 7;
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, q = [rows[r][i], rows[r][j], rows[r + 1][j], rows[r + 1][i]];
    const f = 0.9 + R() * 0.16;
    quadK(k, q, [(q[0][0] + q[1][0]) / 2 - x, 0.1, (q[0][2] + q[1][2]) / 2 - z], L.tint, q.map((v) => shadeAt(v, f)));
  }
  const top = rows[rows.length - 1], mid = W((R() - 0.5) * hx * 0.5, 1.04, (R() - 0.5) * hz * 0.5);
  const i0 = k.n, nl = Math.hypot(tiltX, 1, tiltZ), nx = (-tiltX * c - tiltZ * s) / nl, nz = (tiltX * s - tiltZ * c) / nl;
  k.shade(L.tint, shadeAt(mid, 1.04));
  k.v(mid[0], mid[1], mid[2], nx, 1 / nl, nz, mid[0], -mid[2]);
  for (const q of top) { k.shade(L.tint, shadeAt(q, 0.96)); k.v(q[0], q[1], q[2], nx, 1 / nl, nz, q[0], -q[2]); }
  for (let i = 0; i < n; i++) k.up(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % n));
  k.u0 = 0; k.v0 = 0;
}

function boulder(k: Kit, R: Rnd, x: number, y: number, z: number, hx: number, h: number, hz: number, yaw: number, L: StoneLook, detail = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw), n = detail === 0 ? 5 : 6 + Math.floor(R() * 2);
  const tx = (R() - 0.5) * 0.45, tz = (R() - 0.5) * 0.45, box = 0.5 + R() * 0.35, ph = R() * 6;
  const rad = Array.from({ length: n }, () => 0.75 + R() * 0.4), ang = rad.map((_, i) => ph + ((i + (R() - 0.5) * 0.6) / n) * Math.PI * 2);
  const chip = rad.map(() => R() * 0.3), crown = rad.map(() => 0.68 + R() * 0.24);
  const ox = (R() - 0.5) * 0.4, oz = (R() - 0.5) * 0.4;
  const W = (lx: number, v: number, lz: number): V => [x + lx * c + lz * s, y + v * h + (lx * tx + lz * tz) * v, z - lx * s + lz * c];
  const sq = (v: number) => Math.sign(v) * Math.abs(v) ** box;
  const ring = (f: (i: number) => number, v: (i: number) => number, o = 0) => rad.map((q, i) => W((sq(Math.cos(ang[i])) * f(i) * q + ox * o) * hx, v(i), (sq(Math.sin(ang[i])) * f(i) * q + oz * o) * hz));
  const rows = detail === 0 ? [ring(() => 1, () => 0.35), ring((i) => crown[i], () => 0.95, 1)]
    : [ring(() => 0.92, () => 0.1), ring(() => 1.02, (i) => 0.88 - chip[i] * 0.6), ring((i) => crown[i], (i) => 1 - chip[i] * 0.25, 1)];
  const shade = (q: V) => {
    let b = L.k * (0.62 + 0.4 * clamp((q[1] - y) / h, 0, 1));
    if (L.wet !== undefined) b *= 0.55 + 0.45 * smooth(L.wet - 0.02, L.wet + 0.2, q[1]);
    return b;
  };
  k.paint(L.layer, L.tint, L.k, 0.3);
  k.u0 = R() * 7; k.v0 = R() * 7;
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, q = [rows[r][i], rows[r][j], rows[r + 1][j], rows[r + 1][i]], f = 0.88 + R() * 0.2;
    quadK(k, q, [(q[0][0] + q[1][0]) / 2 - x, r ? 0.8 : 0.1, (q[0][2] + q[1][2]) / 2 - z], L.tint, q.map((v) => shade(v) * f));
  }
  const top = rows[rows.length - 1], apex = W(ox * hx, 1.05, oz * hz), i0 = k.n;
  const nl = Math.hypot(tx, 1, tz), nx = (-tx * c - tz * s) / nl, nz = (tx * s - tz * c) / nl;
  for (const q of [apex, ...top]) { k.shade(L.tint, shade(q) * (q === apex ? 1.05 : 0.97)); k.v(q[0], q[1], q[2], nx, 1 / nl, nz, q[0], -q[2]); }
  for (let i = 0; i < n; i++) k.up(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % n));
  k.u0 = 0; k.v0 = 0;
}

function cobble(k: Kit, R: Rnd, x: number, y: number, z: number, rx: number, ry: number, rz: number, L: StoneLook, seg = 6, rings = 2) {
  const yaw = R() * 6.28, c = Math.cos(yaw), s = Math.sin(yaw), ph = R() * 3;
  k.paint(L.layer, L.tint, L.k, 0.25);
  k.u0 = R() * 5; k.v0 = R() * 5;
  const i0 = k.n;
  const vert = (dx: number, dy: number, dz: number, f: number) => {
    const lx = dx * rx * f, lz = dz * rz * f, wx = lx * c + lz * s, wz = -lx * s + lz * c, wy = y + dy * ry * f;
    let nx = dx / rx, ny = dy / ry + 0.3 / ry * 0.2, nz = dz / rz;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    let b = L.k * (0.6 + 0.45 * clamp(dy + 0.2, 0, 1));
    if (L.wet !== undefined) b *= 0.55 + 0.45 * smooth(L.wet - 0.02, L.wet + 0.15, wy);
    k.shade(L.tint, b);
    k.v(x + wx, wy, z + wz, nx * c + nz * s, ny, -nx * s + nz * c, x + wx + wy * 0.5, -(z + wz) + wy * 0.5);
  };
  for (let r = 0; r < rings; r++) {
    const el = rings === 1 ? -0.1 : -0.5 + (r / rings) * 1.75, ce = Math.cos(el), se = Math.sin(el);
    for (let i = 0; i < seg; i++) {
      const a = ((i + r * 0.5) / seg) * Math.PI * 2 + ph;
      vert(Math.cos(a) * ce, se, Math.sin(a) * ce, 0.9 + R() * 0.2);
    }
  }
  vert(0, 1, 0, 1);
  for (let r = 0; r < rings - 1; r++) for (let i = 0; i < seg; i++) {
    const a = i0 + r * seg + i, b = i0 + r * seg + ((i + 1) % seg), d = a + seg, e = b + seg;
    outward(k, a, b, d); outward(k, b, e, d);
  }
  const last = i0 + (rings - 1) * seg;
  for (let i = 0; i < seg; i++) outward(k, last + i, last + ((i + 1) % seg), last + seg);
  k.u0 = 0; k.v0 = 0;
}

function picket(k: Kit, x: number, y0: number, y1: number, z: number, w: number, ux: number, uz: number) {
  const h = w / 2, vx = -uz * h, vz = ux * h, ax = ux * h, az = uz * h;
  k.faceTo([x - ax + vx, y0, z - az + vz], [x + ax + vx, y0, z + az + vz], [x + ax + vx, y1, z + az + vz], [x - ax + vx, y1, z - az + vz], vx, 0, vz);
  k.faceTo([x - ax - vx, y0, z - az - vz], [x + ax - vx, y0, z + az - vz], [x + ax - vx, y1, z + az - vz], [x - ax - vx, y1, z - az - vz], -vx, 0, -vz);
}

function bar(k: Kit, a: V, b: V, w: number, h = w) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const l = Math.hypot(dx, dy, dz); if (l < 1e-5) return;
  dx /= l; dy /= l; dz /= l;
  let X = Math.abs(dy) > 0.95 ? [1, 0, 0] : [dz, 0, -dx];
  const xl = Math.hypot(X[0], X[2]); X = [X[0] / xl, 0, X[2] / xl];
  const Y = [dy * X[2] - dz * X[1], dz * X[0] - dx * X[2], dx * X[1] - dy * X[0]];
  const C = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [0, 1, 2].map((m) => X[m] * i * w / 2 + Y[m] * j * h / 2));
  for (let i = 0; i < 4; i++) {
    const p = C[i], q = C[(i + 1) % 4];
    k.faceTo([a[0] + p[0], a[1] + p[1], a[2] + p[2]], [a[0] + q[0], a[1] + q[1], a[2] + q[2]], [b[0] + q[0], b[1] + q[1], b[2] + q[2]], [b[0] + p[0], b[1] + p[1], b[2] + p[2]], p[0] + q[0], p[1] + q[1], p[2] + q[2]);
  }
}

const IRON = 0x1e2022;
function railing(o: Sink, path: V[], H = 1.07, gap = 0.12) {
  const k = o.mid;
  k.paint('painted', IRON, 1, 0);
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.2) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[2] - a[2]) / len;
    const at = (t: number, y: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    if (o.lod) {
      for (const sg of [1, -1]) k.faceTo(at(0, H - 0.12), at(1, H - 0.12), at(1, H), at(0, H), -uz * sg, 0, ux * sg);
      continue;
    }
    bar(k, at(0, H - 0.03), at(1, H - 0.03), 0.06, 0.05);
    if (o.near) { const f = o.fine(a[0], a[2]); f.paint('painted', IRON, 1, 0); bar(f, at(0, 0.12), at(1, 0.12), 0.045, 0.045); }
    const bays = Math.max(1, Math.round(len / 2.4));
    for (let j = i ? 1 : 0; j <= bays; j++) {
      const p = at(j / bays, 0);
      if (gap > 0.13 && j % 3) { if (o.near) bar(o.fine(a[0], a[2]).paint('painted', IRON, 1, 0), [p[0], p[1] - 0.05, p[2]], [p[0], p[1] + H + 0.05, p[2]], 0.08); continue; }
      bar(k, [p[0], p[1] - 0.05, p[2]], [p[0], p[1] + H + 0.05, p[2]], 0.08);
    }
    if (o.near) {
      const m = at(0.5, 0), f = o.fine(m[0], m[2]);
      f.paint('painted', IRON, 1, 0);
      bar(f, at(0, H - 0.17), at(1, H - 0.17), 0.035, 0.035);
      const n = Math.round(len / gap);
      for (let j = 1; j < n; j++) { const p = at(j / n, 0); picket(f, p[0], p[1] + 0.12, p[1] + H - 0.04, p[2], 0.022, ux, uz); }
    }
  }
}

interface WSt { x: number; z: number; nx: number; nz: number; lo: number; hi: number; s: number }
interface WallLook { layer: string; tint: number; k: number; panels?: boolean; plain?: boolean; cap?: number; back?: number; cheap?: boolean }

const wpt = (q: WSt, o: number, y: number): V => [q.x + q.nx * o, y, q.z + q.nz * o];

function retain(o: Sink, st: WSt[], L: WallLook, R: Rnd) {
  const k = o.big, cap = L.cap ?? 0.28, back = L.back ?? 0.6, lip = 0.1;
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1], t = [a.nx + b.nx, 0, a.nz + b.nz];
    const ta = a.hi - cap, tb = b.hi - cap;
    k.paint(L.layer, L.tint, L.k, 0.4);
    const uv = (y0: number, y1: number, y2: number, y3: number) => [a.s, y0, b.s, y1, b.s, y2, a.s, y3];
    if (o.lod) {
      const sk = L.cheap ? 4 : 2;
      if (i % sk) continue;
      const b = st[Math.min(st.length - 1, i + sk)], uv = (y0: number, y1: number, y2: number, y3: number) => [a.s, y0, b.s, y1, b.s, y2, a.s, y3];
      quadK(k, [wpt(a, 0, a.lo), wpt(b, 0, b.lo), wpt(b, 0, b.hi), wpt(a, 0, a.hi)], t, L.tint, [L.k * 0.7, L.k * 0.7, L.k, L.k], uv(a.lo, b.lo, b.hi, a.hi));
      k.paint('concrete', 0xf4ecdc, 1.15, 0.2);
      quadK(k, [wpt(a, 0, a.hi), wpt(b, 0, b.hi), wpt(b, -back, b.hi), wpt(a, -back, a.hi)], [0, 1, 0], 0xf4ecdc, [1.15, 1.15, 1.15, 1.15]);
      continue;
    }
    const ma = Math.min(ta - 0.05, a.lo + 0.9), mb = Math.min(tb - 0.05, b.lo + 0.9);
    const base = L.panels ? L.k * (L.cheap ? 0.85 : 0.62) : L.k;
    const wa = base * (0.86 + 0.26 * noise(a.s / 9, 1.7, 31)), wb = base * (0.86 + 0.26 * noise(b.s / 9, 1.7, 31));
    quadK(k, [wpt(a, 0, a.lo), wpt(b, 0, b.lo), wpt(b, 0, mb), wpt(a, 0, ma)], t, L.tint, [wa * 0.5, wb * 0.5, wb, wa], uv(a.lo, b.lo, mb, ma));
    quadK(k, [wpt(a, 0, ma), wpt(b, 0, mb), wpt(b, 0, tb), wpt(a, 0, ta)], t, L.tint, [wa, wb, wb * 0.78, wa * 0.78], uv(ma, mb, tb, ta));
    if (o.near) {
      const len = b.s - a.s, f = o.fine(a.x, a.z);
      const P = (u: number, d: number, y: number): V => [lerp(a.x, b.x, u) + lerp(a.nx, b.nx, u) * d, y, lerp(a.z, b.z, u) + lerp(a.nz, b.nz, u) * d];
      f.paint('concrete', 0x8a8478, 0.6, 0.2);
      for (let u = (1.5 - (a.s % 1.5)) / len; u < 0.98; u += 1.5 / len) {
        const v = u + 0.014 / len, y0 = lerp(a.hi, b.hi, u);
        quadK(f, [P(u, lip - 0.03, y0 + 0.004), P(v, lip - 0.03, y0 + 0.004), P(v, -back, y0 + 0.004), P(u, -back, y0 + 0.004)], [0, 1, 0], 0x8a8478, [0.6, 0.6, 0.6, 0.6]);
      }
      if (L.plain) {
        f.paint('concrete', 0x77736c, 0.7, 0.3);
        for (let u = (3.6 - (a.s % 3.6)) / len; u < 0.98; u += 3.6 / len) {
          const v = u + 0.025 / len, y0 = lerp(a.lo, b.lo, u) + 0.2, y1 = lerp(ta, tb, u);
          quadK(f, [P(u, 0.006, y0), P(v, 0.006, y0), P(v, 0.006, y1), P(u, 0.006, y1)], t, 0x77736c, [0.5, 0.5, 0.75, 0.75]);
        }
      } else if (!L.panels) {
        f.paint('rockface', L.tint, L.k, 0.4);
        const H = Math.min(ta, tb) - Math.max(a.lo, b.lo) - 0.6;
        for (let j = 0; j < Math.floor(H * len * 0.4); j++) {
          const w = (0.35 + R() * 0.5) / len, u = R() * Math.max(0, 1 - w), y = lerp(a.lo, b.lo, u) + 0.45 + R() * Math.max(0, H - 0.2), h = 0.16 + R() * 0.14, d = 0.02 + R() * 0.025;
          const g = lerp(wa, wb, u) * (0.8 + R() * 0.3) * (0.6 + 0.4 * smooth(a.lo + 0.3, a.lo + 1, y));
          const q = [P(u, d, y), P(u + w, d, y), P(u + w, d, y + h), P(u, d, y + h)];
          quadK(f, q, t, L.tint, [g * 0.85, g * 0.85, g, g]);
          quadK(f, [P(u, 0, y + h + 0.02), P(u + w, 0, y + h + 0.02), q[2], q[3]], [0, 1, 0], L.tint, [g, g, g * 1.1, g * 1.1]);
          quadK(f, [P(u, 0, y - 0.02), P(u + w, 0, y - 0.02), q[1], q[0]], [0, -1, 0], L.tint, [g * 0.5, g * 0.5, g * 0.6, g * 0.6]);
        }
        if (Math.floor(a.s / 7.5) !== Math.floor(b.s / 7.5)) {
          const y = lerp(a.lo, b.lo, 0.5) + 0.85, w = 0.05 / len;
          f.paint('matte', 0x15130f, 1, 0);
          f.faceTo(P(0.5 - w, 0.05, y), P(0.5 + w, 0.05, y), P(0.5 + w, 0.05, y + 0.1), P(0.5 - w, 0.05, y + 0.1), t[0], 0, t[2]);
        }
      }
    }
    if (L.panels) {
      const len = b.s - a.s, rows = Math.max(1, Math.round((Math.max(ta - a.lo, tb - b.lo) - 0.3) / 0.95));
      const P = (u: number, d: number, y: number): V => [lerp(a.x, b.x, u) + lerp(a.nx, b.nx, u) * d, y, lerp(a.z, b.z, u) + lerp(a.nz, b.nz, u) * d];
      for (let r = 0; r < rows; r++) {
        const y1 = (u: number) => lerp(ta, tb, u) - r * 0.95 - 0.015, y0 = (u: number) => (r === rows - 1 ? lerp(a.lo, b.lo, u) : y1(u) - 0.92);
        let u0 = 0;
        const cuts = r % 2 ? [0, 0.75 / len, 1] : [0, 1];
        for (let c = 1; c < cuts.length; c++) {
          const u1 = Math.min(1, cuts[c]), g = 0.015 / len, p0 = u0 + g, p1 = u1 - g; u0 = u1;
          if (p1 - p0 < 0.02 || y1(p0) < y0(p0) + 0.05) continue;
          const f = L.k * (0.9 + R() * 0.16), fb = f * (r === rows - 1 ? 0.62 : 1), d = 0.025 + R() * 0.02;
          const q = [P(p0, d, y0(p0)), P(p1, d, y0(p1)), P(p1, d, y1(p1)), P(p0, d, y1(p0))];
          const pk = L.cheap ? (o.near ? o.fine(a.x, a.z).paint(L.layer, L.tint, f, 0.4) : null) : k;
          if (pk) quadK(pk, q, t, L.tint, [fb, fb, f, f], [a.s + p0 * len, q[0][1], a.s + p1 * len, q[1][1], a.s + p1 * len, q[2][1], a.s + p0 * len, q[3][1]]);
          if (o.near) { const fk = o.fine(q[0][0], q[0][2]); fk.paint(L.layer, L.tint, f, 0.4); quadK(fk, [P(p0, 0, y1(p0)), P(p1, 0, y1(p1)), q[2], q[3]], [0, 1, 0], L.tint, [f, f, f, f]); }
        }
      }
    }
    const ct = 0xf4ecdc, ck = 1.12;
    k.paint('concrete', ct, ck, 0.25);
    const band = (o0: number, d0: number, o1: number, d1: number, tt: V, f0: number, f1: number) =>
      quadK(k, [wpt(a, o0, a.hi + d0), wpt(b, o0, b.hi + d0), wpt(b, o1, b.hi + d1), wpt(a, o1, a.hi + d1)], tt, ct, [ck * f0, ck * f0, ck * f1, ck * f1]);
    if (L.cheap) band(lip, -cap, lip, 0, t, 0.95, 1);
    else {
      band(0, -cap, lip, -cap, [0, -1, 0], 0.6, 0.7);
      band(lip, -cap, lip, -0.03, t, 0.95, 1);
      band(lip, -0.03, lip - 0.03, 0, [t[0], 1, t[2]], 1.05, 1.05);
    }
    band(lip - 0.03, 0, -back, 0, [0, 1, 0], 1, 1);
    band(-back, 0, -back, -cap - 0.3, [-t[0], 0, -t[2]], 0.9, 0.7);
  }
}

function pier(k: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, L: WallLook, lod: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), X = [c, 0, -s], Z = [s, 0, c], Y = [0, 1, 0];
  k.paint(L.layer, L.tint, L.k, 0.35);
  if (lod) { if (L.cheap && h < 2) return; k.block([x, y + h / 2, z], X, Y, Z, w / 2, h / 2, w / 2, 0, false); return; }
  k.block([x, y + (h - 0.14) / 2, z], X, Y, Z, w / 2, (h - 0.14) / 2, w / 2, 0, false);
  k.paint('concrete', 0xf4ecdc, 1.15, 0.2);
  k.block([x, y + h - 0.07, z], X, Y, Z, w / 2 + 0.05, 0.07, w / 2 + 0.05, L.cheap ? 0 : 0.025, !L.cheap);
}

function stations(pts: XZ[], step: number, side: number, f: (x: number, z: number, nx: number, nz: number, s: number) => [number, number]): WSt[] {
  const line = new Line(pts), out: WSt[] = [], m = miters(pts);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], l = line.s[i + 1] - line.s[i], n = Math.max(1, Math.round(l / step));
    const nx = (-(b[1] - a[1]) / l) * side, nz = ((b[0] - a[0]) / l) * side;
    for (let j = i ? 1 : 0; j <= n; j++) {
      const u = j / n, x = lerp(a[0], b[0], u), z = lerp(a[1], b[1], u), s = line.s[i] + l * u;
      const mm = j === 0 ? m[i] : j === n ? m[i + 1] : null;
      const ox = mm ? mm[0] * side : nx, oz = mm ? mm[1] * side : nz;
      const [lo, hi] = f(x, z, nx, nz, s);
      out.push({ x, z, nx: ox, nz: oz, lo, hi, s });
    }
  }
  return out;
}

const MEADOW: Finish = { layer: 'turf', ground: 'grass', k: 0.95 };
const LAWN: Finish = { layer: 'turf', ground: 'grass' };
const SHINGLE: Finish = { layer: 'ballast', ground: 'gravel', tint: 0xd8d0c4, k: 0.8 };
const BED: Finish = { layer: 'ballast', k: 0.62, wear: 0.2 };

interface Sheet { rows: V3[][]; fin: (i: number, j: number) => Finish }

function sheetSoup(rows: V3[][]) {
  const pos: number[] = [], idx: number[] = [], W = rows[0].length;
  rows.forEach((r, i) => {
    for (const p of r) pos.push(p[0], p[1], p[2]);
    if (i) for (let j = 0; j + 1 < W; j++) { const a = (i - 1) * W + j, b = a + W; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  });
  return { pos, idx };
}
function sheetRing(rows: V3[][]): XZ[] {
  const W = rows[0].length, xz = (p: V3): XZ => [p[0], p[2]];
  const out: XZ[] = [...rows[0].map(xz), ...rows.slice(1, -1).map((r) => xz(r[W - 1])), ...rows[rows.length - 1].slice().reverse().map(xz), ...rows.slice(1, -1).reverse().map((r) => xz(r[0]))];
  return out.filter((p, i) => { const q = out[(i + out.length - 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02; });
}

function laySheet(c: Creek, S: Sheet, o: { edge?: Finish | null; cutPaths?: boolean; trees?: boolean; key?: string; wade?: number; far?: [number, number] } = {}) {
  const { rows, fin } = S, { pos, idx } = sheetSoup(rows), W = rows[0].length;
  if (o.wade !== undefined) for (let i = 1; i < pos.length; i += 3) pos[i] = Math.max(pos[i], o.wade);
  c.reshape({ ring: sheetRing(rows), pos, idx, finish: null, edge: o.edge === undefined ? MEADOW : o.edge, cutPaths: o.cutPaths, trees: o.trees, key: o.key ?? 'grass' });
  const N = rows.map((r, i) => r.map((_, j) => {
    const a = rows[Math.max(0, i - 1)][j], b = rows[Math.min(rows.length - 1, i + 1)][j], p = r[Math.max(0, j - 1)], q = r[Math.min(W - 1, j + 1)];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = (Math.hypot(n[0], n[1], n[2]) || 1) * (n[1] < 0 ? -1 : 1);
    n = n.map((e) => e / l);
    return n;
  }));
  const per = 12;
  for (let i0 = 0; i0 < rows.length - 1; i0 += per) {
    const i1 = Math.min(rows.length - 1, i0 + per), m = rows[(i0 + i1) >> 1][W >> 1];
    c.draw(m[0], m[2], (s) => {
      const si = s.lod ? o.far?.[0] ?? 12 : 1, sj = s.lod ? o.far?.[1] ?? 3 : 1;
      for (let i = i0; i < i1; i += si) for (let j = 0; j < W - 1; j += sj) {
        const i2 = Math.min(i1, i + si), j2 = Math.min(W - 1, j + sj);
        const q = [rows[i][j], rows[i2][j], rows[i2][j2], rows[i][j2]];
        const mesh = surface(s, fin(i, j), q[0][0], q[0][2]);
        quad(mesh, q, [0, 1, 0], q.map((p) => [p[0], p[2]]), [N[i][j], N[i2][j], N[i2][j2], N[i][j2]]);
      }
    });
  }
}

const LIME = [0xf4ece0, 0xfff0dc, 0xe8e6e2, 0xf8e6cc, 0xdcdad6, 0xfff6ea];
const FIELD = [0xe4e2de, 0xc8c8c6, 0xe8dccf, 0xb4b4b4, 0xf0eee8];
const lime = (R: Rnd, wet?: number): StoneLook => ({ layer: 'rockface', tint: LIME[Math.floor(R() * LIME.length)], k: 1.2 + R() * 0.4, wet });
const field = (R: Rnd, wet?: number): StoneLook => ({ layer: 'rockface', tint: FIELD[Math.floor(R() * FIELD.length)], k: 0.95 + R() * 0.45, wet });

interface Stone { x: number; y: number; z: number; a: number; h: number; b: number; yaw: number; seed: number; wet?: number; kind: 0 | 1 | 2; hero?: boolean; far?: boolean; slab?: boolean; dark: number }

class Stones {
  list: Stone[] = [];
  c: Creek; hero = 0.78; midDetail = 1; nearDetail = 2; big = 0.3; slab = false; dark = 1;
  constructor(c: Creek) { this.c = c; }
  block(x: number, y: number, z: number, a: number, show: number, b: number, yaw: number, seed: number, wet?: number, solid = false, far?: boolean) {
    const bury = Math.max(0.35, show * 0.8);
    this.list.push({ x, y: y - bury, z, a, h: show + bury, b, yaw, seed, wet, kind: 0, hero: a > this.hero, far, slab: this.slab, dark: this.dark });
    if (solid && show > 0.3) this.c.box(x, y - 0.3, z, a * 1.6, show + 0.3, b * 1.6, yaw, 'wall');
  }
  cobble(x: number, y: number, z: number, r: number, seed: number, wet?: number) {
    this.list.push({ x, y: y - r * 0.05, z, a: r, h: r * 0.62, b: r * 0.78, yaw: 0, seed, wet, kind: r > this.big ? 1 : 2, dark: this.dark });
  }
  done() {
    const cells = new Map<string, Stone[]>();
    for (const s of this.list) { const k = `${Math.floor(s.x / 24)},${Math.floor(s.z / 24)}`; const l = cells.get(k); if (l) l.push(s); else cells.set(k, [s]); }
    const thin = this.c.quality === 'low';
    for (const l of cells.values()) this.c.draw(l[0].x, l[0].z, (o) => {
      for (const s of l) {
        const R = rng(s.seed), look = () => { const q = lime(R, s.wet); q.k *= s.dark; return q; };
        if (s.kind === 0) {
          const shape = s.slab ? (s.seed % 8 ? ledge : boulder) : s.seed % 3 === 0 ? ledge : boulder;
          if (o.lod) { if (s.far ?? (s.hero && s.seed % 3 === 1)) boulder(o.mid, R, s.x, s.y, s.z, s.a, s.h, s.b, s.yaw, look(), 0); continue; }
          if (s.hero || thin) shape(o.mid, R, s.x, s.y, s.z, s.a, s.h, s.b, s.yaw, look(), thin ? 1 : this.midDetail);
          else if (o.near) shape(o.fine(s.x, s.z), R, s.x, s.y, s.z, s.a, s.h, s.b, s.yaw, look(), s.a > 0.45 ? this.nearDetail : s.a < 0.4 ? 0 : 1);
        } else if (s.kind === 1) {
          if (!o.lod) cobble(o.mid, R, s.x, s.y, s.z, s.a, s.h, s.b, field(R, s.wet), 7, 3);
        } else if (o.near) { const q = field(R, s.wet); q.k *= s.dark; cobble(o.fine(s.x, s.z), R, s.x, s.y, s.z, s.a, s.h, s.b, q, s.a < 0.14 ? 4 : 5, s.a < 0.22 ? 1 : 2); }
      }
    });
  }
}

type Sprig = { kind: Copy['kind']; x: number; y: number; z: number; sx: number; sy: number; sz: number; color?: number; yaw?: number };
const GOLD = 0xc8a434, AMBER = 0xc4982e, PINK = 0xbc84ae, VIOLET = 0x6a6290;

const LEAF = [0x4a6a2c, 0x567a32, 0x3e5e28, 0x6a8438, 0x5e7a30];

class Meadow {
  c: Creek; R: Rnd; list: Sprig[] = [];
  constructor(c: Creek, id: string) { this.c = c; this.R = c.rng(id); }
  put(kind: Copy['kind'], x: number, z: number, w: number, h: number, color?: number, sink = 0.05) {
    this.list.push({ kind, x, y: this.c.ground(x, z) - sink, z, sx: w, sy: h, sz: w, color });
  }
  add(x: number, z: number, wet = 0, lush = 1, bloom = 0) {
    const R = this.R, v = (0.8 + R() * 0.45) * lush;
    const tall = noise(x / 8, z / 8, 11), kind = noise(x / 6, z / 6, 14), zone = noise(x / 6, z / 6, 13) + bloom, pick = noise(x / 15 + 3, z / 15, 12), r = R();
    if (wet < 0.5 && zone > 0.64 && r < 0.6) {
      if (pick < 0.8) this.put('drift_cone', x, z, v * 0.8, v * 1.05, pick < 0.5 ? GOLD : pick < 0.68 ? AMBER : PINK);
      else this.put('drift_salvia', x, z, v * 0.85, v * 1.05, VIOLET);
      return;
    }
    const h = 0.75 + tall * 0.5, leaf = LEAF[Math.floor(R() * LEAF.length)];
    if (wet > 0.5) {
      if (r < 0.35) this.put('reed', x, z, v * 1.2, v * 0.7 * h);
      else if (r < 0.65) this.put('drift_salvia', x, z, v * 1.2, v * 1.2 * h, leaf);
      else this.put('drift_shasta', x, z, v * 1.15, v * 1.3 * h, leaf, 0.1);
      return;
    }
    if (r < 0.2) this.put('reed', x, z, v * 1.2, v * 0.72 * h);
    else if (r < 0.6) this.put('drift_salvia', x, z, v * 1.25, v * 1.25 * h, leaf);
    else this.put('drift_shasta', x, z, v * 1.2, v * 1.25 * h, leaf, 0.1);
  }
  done() { this.c.copies(this.list); }
}

function toWay(c: Creek, x: number, z: number, dx: number, dz: number, max: number, pad = 0.3) {
  for (let d = 0; d < max; d += 0.4) if (c.onWay(x + dx * d, z + dz * d, pad)) return d;
  return max;
}

import { area, inRing, segDist } from '../../util.ts';
import { across, stretchesOf } from '../course.ts';
import type { Channel } from '../kit/index.ts';
import { WATER_DRAWS } from '../water.ts';

const LEVEL = -4.15;
const NORTH = -755.3, SOUTH = -617.5;

const SHORES: number[][] = [
  [-755.3, -884, -874], [-752.5, -887, -872.5], [-749, -890, -869.5], [-745, -890.5, -867], [-740, -889.5, -865.5], [-735, -888, -866],
  [-730, -887, -867.5], [-725, -886, -869.5], [-720, -885.5, -870], [-715, -887, -869.8], [-711, -890, -869], [-707, -893.5, -867.5],
  [-703, -896.5, -865], [-699, -898, -862], [-695, -898.5, -859], [-690, -898.5, -857], [-685, -898, -856.5], [-681, -897, -856.5],
  [-678, -895, -857], [-675, -892.5, -858.5], [-671, -891.5, -860.5], [-667, -891.5, -863], [-664.5, -890.5, -864.5], [-662, -889, -866.5],
  [-659, -885.5, -869], [-656.5, -884, -870], [-654, -884.5, -869], [-651, -886, -866.5], [-647.5, -889, -864], [-644, -893, -861.5],
  [-640, -896.5, -859], [-636, -899, -857.5], [-631, -900, -857], [-628, -899, -857.5], [-625.5, -896.5, -858.5], [-623.5, -892, -859.5], [-622, -886, -860], [-620.8, -879, -860.3], [-619.8, -873, -860.5], [-619, -869.5, -860.6], [-617.5, -868, -860.6],
];
const WALK: XZ[] = [[-926, -755.3], [-925.5, -746.4], [-915.1, -740.1], [-910.5, -736.8], [-907, -732.6], [-905.7, -729.3], [-905, -724.5], [-905.6, -719.1], [-910.1, -711.7], [-912.3, -705.6], [-914.2, -698.1], [-913.8, -692.8], [-911.3, -685.8], [-908.6, -681.2], [-904.4, -677], [-899.4, -673.2], [-897.3, -668.8], [-895.4, -662.1], [-895.1, -655.7], [-897.5, -649.9], [-904.8, -643.6], [-910.4, -637.1], [-912.3, -630], [-912.9, -626.2], [-913.2, -622.2], [-912.3, -616.5]];

const FACE = -854.3, BAY = -855.5;
const BAYS = [[-726, -710], [-700, -684], [-641, -625]];
const OC: XZ = [-852.6, -661], OR = 7.4;

function wallX(z: number) {
  const d = z - OC[1];
  if (Math.abs(d) < OR) { const x = OC[0] - Math.sqrt(OR * OR - d * d); if (x < FACE) return x; }
  return BAYS.some(([a, b]) => z > a && z < b) ? BAY : FACE;
}
const ARC = Math.sqrt(OR * OR - (OC[0] - FACE) ** 2);

function wallPath(): XZ[] {
  const p: XZ[] = [[FACE, NORTH]];
  const bay = ([a, b]: number[]) => p.push([FACE, a], [BAY, a], [BAY, b], [FACE, b]);
  bay(BAYS[0]); bay(BAYS[1]);
  for (let i = 0; i <= 16; i++) { const z = OC[1] - ARC + (2 * ARC * i) / 16; p.push([i === 0 || i === 16 ? FACE : wallX(z), z]); }
  bay(BAYS[2]);
  p.push([FACE, SOUTH]);
  return p;
}

function table(t: number[][], z: number, k: number) {
  if (z <= t[0][0]) return t[0][k];
  for (let i = 1; i < t.length; i++) if (z <= t[i][0]) {
    const a = t[i - 1], b = t[i], u = (z - a[0]) / (b[0] - a[0]);
    const p = t[Math.max(0, i - 2)][k], q = t[Math.min(t.length - 1, i + 1)][k], A = a[k], B = b[k];
    return 0.5 * (2 * A + (B - p) * u + (2 * p - 5 * A + 4 * B - q) * u * u + (3 * A - p - 3 * B + q) * u * u * u);
  }
  return t[t.length - 1][k];
}
const walkTab = WALK.map(([x, z]) => [z, x]);
function westX(z: number) {
  const i = Math.max(1, walkTab.findIndex((r) => r[0] >= z)), a = walkTab[i - 1], b = walkTab[i];
  const u = clamp((z - a[0]) / (b[0] - a[0]), 0, 1), slope = Math.abs((b[1] - a[1]) / (b[0] - a[0]));
  return lerp(a[1], b[1], u) + 2.1 * Math.min(1.8, Math.hypot(1, slope));
}

function seam(end: 0 | 1): [XZ, XZ] {
  const S = stretchesOf('ct-basin')[0], st = S.reach.st[end ? S.i1 : S.i0];
  return [across(st, st.half[1]), across(st, -st.half[0])];
}

const shoreW = (z: number) => Math.max(table(SHORES, z, 1), westX(z) + 2.2 + 1.6 * (1 - smooth(5, 11, Math.abs(z + 663))));
const shoreE = (z: number) => Math.min(table(SHORES, z, 2), wallX(z) - 2.2);

const FZ = -663;
const POOLS: [number, number][] = [[-914.8, -1.05], [-911.4, -1.85], [-907.8, -2.65], [-904.0, -3.4], [-890, LEVEL]];
const FALL = 0.35, TOPX = -917.6;
function fallLevel(x: number) {
  for (let i = 0; i < POOLS.length - 1; i++) {
    const [e, l] = POOLS[i];
    if (x <= e) return l;
    if (x < e + FALL) return lerp(l, POOLS[i + 1][1], (x - e) / FALL);
  }
  return LEVEL;
}
const WIDTH: number[][] = [[-917.6, 2.0], [-914.8, 2.8], [-913.8, 4.8], [-911.4, 6.0], [-910.4, 7.2], [-907.8, 8.0], [-906.8, 8.2], [-904.0, 7.6], [-903, 6.6], [-901.6, 5.1], [-900.3, 3.6], [-899.3, 1.6], [-898, 1.3], [-893.6, 1.3], [-892.4, 1.7], [-891.2, 2.8], [-890.2, 4.2]];
const fallHalf = (x: number) => table(WIDTH, x, 1);
const ISLES: XZ[][] = [
  [[-913.2, FZ - 1.9], [-911.0, FZ - 3.6], [-907.8, FZ - 4.8], [-904.6, FZ - 5.2], [-903.2, FZ - 3.8], [-905, FZ - 2.2], [-908.2, FZ - 1.7], [-911.4, FZ - 1.2]],
  [[-912.6, FZ + 2.1], [-910.8, FZ + 1.3], [-907.6, FZ + 1.9], [-904.8, FZ + 2.4], [-903.4, FZ + 4.0], [-905.2, FZ + 5.4], [-908.2, FZ + 4.9], [-911.0, FZ + 3.7]],
];

const isleDist = (x: number, z: number) => Math.min(...ISLES.map((r) => { let d = 1e9; for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(x, z, r[i], r[(i + 1) % r.length])); return inRing(r, x, z) ? -d : d; }));

const CHUTES: number[][] = [], DAMS: number[][] = [];
{
  const R = rng(4242);
  for (let i = 0; i < POOLS.length - 1; i++) {
    const [e, l0] = POOLS[i], l1 = POOLS[i + 1][1], half = Math.min(fallHalf(e), fallHalf(e + FALL));
    let z = FZ - half + 0.1, open = i % 2 === 0;
    while (z < FZ + half + 0.2) {
      if (isleDist(e + 0.3, z + 0.4) < 0.1) { z += 0.5; open = true; continue; }
      if (open) {
        const w = 0.75 + R() * 0.9;
        if (isleDist(e + 0.3, z + w) > -0.3 && z + w < FZ + half + 0.3) { CHUTES.push([e, l0, l1, z, z + w, R() * 0.4, R() < 0.45 ? 0.4 + R() * 0.2 : 1]); z += w; open = false; continue; }
      }
      const a = 0.55 + R() * 0.5;
      DAMS.push([l0, l1, z, a, e + 0.4 + (R() - 0.4) * 0.6, Math.PI / 2 + (R() - 0.5) * 0.5, R() * 0.3 - 0.05, (R() - 0.5) * 0.2, (R() - 0.5) * 0.5]);
      z += a * 1.5; open = true;
    }
  }
}

const ring = (r: XZ[]) => (area(r) < 0 ? r.slice().reverse() : r);

function outline(): XZ[] {
  const [w0, e0] = seam(0), [w1, e1] = seam(1);
  const W: XZ[] = [], E: XZ[] = [];
  for (let z = -752; z <= -619.4; z += 1.5) {
    if (z > FZ - 5.5 && z < FZ + 5.5) {
      if (!W.some((p) => p[0] < -910)) {
        W.push([Math.max(-889.8, shoreW(FZ - 5.4)), FZ - 5.4]);
        for (let i = WIDTH.length - 2; i >= 0; i--) W.push([WIDTH[i][0], FZ - WIDTH[i][1]]);
        for (let i = 0; i < WIDTH.length - 1; i++) W.push([WIDTH[i][0], FZ + WIDTH[i][1]]);
        W.push([Math.max(-889.8, shoreW(FZ + 5.4)), FZ + 5.4]);
      }
    } else if (z < -624) W.push([shoreW(z), z]);
    E.push([shoreE(z), z]);
  }
  for (let z = -623.5; z < -617.6; z += 0.6) W.push([shoreW(z), z]);
  return ring([[w0[0], w0[1] - 0.5], ...W, [w1[0] + 0.2, w1[1] + 0.5], [e1[0] + 0.2, e1[1] + 0.5], ...E.reverse(), [e0[0], e0[1] - 0.5]]);
}

function waterCourse(): Channel['course'] {
  const c: Channel['course'] = [];
  const up = (x: number, level: number) => c.push({ at: [x, FZ], level, depth: 0.5, speed: 1.2, rough: 0.9 });
  up(TOPX - 0.5, POOLS[0][1]);
  for (let i = 0; i < POOLS.length - 1; i++) { up(POOLS[i][0], POOLS[i][1]); up(POOLS[i][0] + FALL, POOLS[i + 1][1]); }
  c.push({ at: [-900, FZ], level: LEVEL, depth: 0.6, speed: 0.5, rough: 0.6 });
  c.push({ at: [-896, FZ], level: LEVEL, depth: 0.6, speed: 0.45, rough: 0.3 });
  c.push({ at: [-886, FZ], level: LEVEL, depth: 1.0, speed: 0.4, rough: 0.2 });
  const flat = (x: number, z: number) => c.push({ at: [x, z], level: LEVEL, depth: 1.2, speed: 0.03, rough: 0.15 });
  flat(-879, FZ + 2); flat(-878, FZ + 6); flat(-878, -630); flat(-890, -620); flat(-904, -632); flat(-912, -651);
  flat(-935, -651); flat(-945, FZ); flat(-935, -675); flat(-912, -675); flat(-900, -690); flat(-878, -720); flat(-878, -760);
  return c;
}

const weirZ = (t: number) => -660.5 + Math.sin(t * Math.PI) * 1.6 + Math.sin(t * 9) * 0.5;
const STEPS: XZ[] = Array.from({ length: 84 }, (_, i): XZ => {
  const t = (i + hash2(i, 5, 9) * 1.5) / 85, wide = 2.8 + 2.4 * noise(t * 5, 2, 8);
  return [lerp(-888.5, -866.5, t), weirZ(t) + (hash2(i, 3, 9) + hash2(i, 4, 9) - 1) * wide];
});

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  banks: [{ mode: 'lowered', profile: (a) => {
    const S = stretchesOf('ct-basin')[0], st = S.reach.st[clamp(S.i0 + Math.round(a.s / 2), S.i0, S.i1)], k = a.side === 'left' ? 0 : 1;
    let want = (k ? shoreW(a.z) - a.x : shoreE(a.z) - a.x) / (k ? st.nx : -st.nx);
    if (k && a.z > -640 && st.nz > 0.01) want = Math.min(want, Math.max(a.half, (SOUTH - 1 - a.z) / st.nz));
    return { edge: 'natural', shift: want - a.half, run: 0.5 };
  } }],
  water: {
    depth: 1.2, speed: 0.03, rough: 0.15,
    channel: () => ({
      kind: 'pond', edge: 'natural', extend: 0.35, edges: undefined,
      steps: POOLS.slice(0, -1).map(([e, l], i) => ({ kind: 'step' as const, drop: +(l - POOLS[i + 1][1]).toFixed(2), run: FALL, line: [[e, FZ - fallHalf(e)], [e, FZ + fallHalf(e)]] as XZ[] })),
      outline: [outline(), ...[...ISLES, [[-878.8, -743.8], [-878.2, -743.8], [-878.5, -743.1]] as XZ[]].map((r) => ring(r).reverse())],
      replaces: [[-925, -755.2], [-853, -755.2], [-853, -612], [-925, -612]],
      course: waterCourse(),
      rocks: STEPS.filter((_, i) => i % 6 === 0).map((at) => ({ at, r: 0.5, top: LEVEL + 0.3 })),
    }),
  },
  build(c) { if (c.mode === 'lowered') lowered(c); },
};

const CAST: WallLook = { layer: 'tinted', tint: 0xb4b2a6, k: 1.1, panels: true, cap: 0.25, back: 0.55, cheap: true };
const ASHLAR: WallLook = { layer: 'stone', tint: 0xffe8c4, k: 1.4, cap: 0.28, back: 0.6, cheap: true };
const PAVING: Finish = { layer: 'concrete', ground: 'sidewalk' };
const MUD: Finish = { layer: 'earth', ground: 'dirt', tint: 0xb0a898, k: 0.7 };
const ROCKBED: Finish = { layer: 'rockface', tint: 0xb0a898, k: 0.6, wear: 0.6 };
const POND: Finish = { layer: 'earth', tint: 0x8a8478, k: 0.55, wear: 0 };

const UP = -850.3, DROP = 1.15, SW = 1.7, SX0 = -852.4, SX1 = -849.9, GX = -848.6;
const RAMP0 = -753, RAMP1 = -619;
const pathX = (z: number) => (z > -652.8 ? -851.55 : -852.1);
const sink = (z: number) => DROP * Math.min(clamp((z - RAMP0) / 18, 0, 1), clamp((RAMP1 - z) / 16, 0, 1));
const walkEdge = (z: number) => lerp(-848.5, -847.6, clamp((z + 757.6) / 91.4, 0, 1)) - (z > -654 ? ((z + 654) / 60) * 0.2 : 0);
const upperY = (c: Creek, z: number) => {
  let y = 0;
  for (let d = -12; d <= 12; d += 4) { const q = clamp(z + d, NORTH, SOUTH); y += c.grade(walkEdge(q), q); }
  return lerp(c.grade(-852, z), y / 7 - 0.05, clamp(sink(z) / DROP, 0, 1)) + 0.03;
};
const deckY = (c: Creek, z: number) => upperY(c, z) - sink(z);

function cuboid(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0, bottom = false) {
  k.block([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [1, 0, 0], [0, 1, 0], [0, 0, 1], Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2, r, bottom);
}

function promenade(c: Creek, path: XZ[]) {
  const zc = OC[1], g = (x: number, z: number) => c.ground(x, z);
  const lo = (z: number) => deckY(c, z), hi = (z: number) => upperY(c, z);
  const fadeAt = (z: number) => smooth(0, 6, Math.min(z - NORTH, SOUTH - z));
  const was = (x: number, z: number) => c.M.ground(x, z).y;
  const lay = (x: number, z: number, y: number) => { const f = fadeAt(z); return f < 1 ? lerp(was(x, z), y, f) : y; };
  const W0 = RAMP0 + 8, W1 = RAMP1 - 8;
  const upper = (z: number) => lerp(lo(z), hi(z), smooth(-6, 0, Math.min(z - W0, W1 - z)));

  const keys = [NORTH, SOUTH, ...[-623.5, -622.5, -621.5, -620.7, -620, -619, RAMP0 + 1, RAMP0 + 4, RAMP1 - 4].filter((z) => [W0 - 6, W1 + 6].every((w) => Math.abs(w - z) > 0.3)), ...BAYS.flat().flatMap((z) => [z - 0.02, z + 0.02]), zc - SW - 0.03, zc - SW, zc + SW, zc + SW + 0.03, zc - 6, zc + 6, W0, W1, W0 - 6, W1 + 6, RAMP0 + 11, RAMP1 - 11];
  for (let i = 0; i <= 16; i++) keys.push(zc - ARC + (2 * ARC * i) / 16);
  for (let z = NORTH + 4; z < SOUTH - 1; z += 4) if (keys.every((k) => Math.abs(k - z) > 1)) keys.push(z);
  keys.sort((a, b) => a - b);
  const rows: V3[][] = keys.map((z) => {
    const e = walkEdge(z) + 0.1, stair = Math.abs(z - zc) < SW + 0.01, t = upper(z), b = lo(z);
    const P = (x: number, y: number): V3 => [x, lay(x, z, y), z];
    return [[e, was(e + 0.1, z), z], P(stair ? SX1 : UP + 0.3, t), P(stair ? SX0 : UP + 0.25, b), P(wallX(z) + 0.1, b)];
  });
  const { pos, idx } = sheetSoup(rows);
  c.reshape({ ring: sheetRing(rows), pos, idx, finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });
  for (let i0 = 0; i0 < rows.length - 1; i0 += 16) {
    const i1 = Math.min(rows.length - 1, i0 + 16);
    c.draw(-852, keys[i0], (o) => {
      if (o.lod) {
        for (let i = i0; i < i1; i += 4) { const e = Math.min(i1, i + 4); for (const j of [0, 2]) { const q = [rows[i][j], rows[e][j], rows[e][j + 1], rows[i][j + 1]]; quad(surface(o, j ? PAVING : LAWN, q[0][0], q[0][2]), q, [0, 1, 0], q.map((p) => [p[0], p[2]])); } }
        return;
      }
      for (let i = i0; i < i1; i++) {
        const zm = (keys[i] + keys[i + 1]) / 2, dz = Math.abs(zm - zc), open = zm < W0 || zm > W1;
        const draw = (qq: V[], f: Finish) => quad(surface(o, f, qq[0][0], qq[0][2]), qq, [0, 1, 0], qq.map((p) => [p[0], p[2]]));
        if (open) continue;
        for (const j of [0, 1, 2]) {
          if (j === 1 && dz > SW) continue;
          draw([rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]], j === 0 && dz > 6 ? LAWN : PAVING);
        }
      }
    });
  }
  for (const [za, zb] of [[NORTH, W0], [W1, SOUTH]]) {
    const ends: V[][] = [];
    for (let i = 0; i <= 6; i++) {
      const z = lerp(za, zb, i / 6), w = smooth(0.05, 0.5, sink(z)), t = upper(z), b = lo(z), e = walkEdge(z) + 0.1, f = wallX(z) + 0.1;
      const xe = lerp(pathX(z) + 1.5, UP + 0.3, w), xw = lerp(pathX(z) - 1.5, f, w), mid = UP + 0.3;
      const ye = was(e + 0.1, z), ym = lay(mid, z, t), yf = lay(f, z, b);
      const at = (x: number): V => [x, x > mid ? lerp(ym, ye, (x - mid) / (e - mid)) : lerp(yf, ym, (x - f) / (mid - f)), z];
      ends.push([at(e), at(Math.max(xe, mid)), at(Math.min(xe, mid)), at(xw), at(f)]);
    }
    c.draw(-852, za, (o) => {
      if (o.lod) return;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
        const A = ends[i], B = ends[i + 1];
        if (A[j][0] - A[j + 1][0] < 0.005 && B[j][0] - B[j + 1][0] < 0.005) continue;
        const q = [A[j], B[j], B[j + 1], A[j + 1]];
        quad(surface(o, j === 1 || j === 2 ? PAVING : LAWN, q[0][0], q[0][2]), q, [0, 1, 0], q.map((p) => [p[0], p[2]]));
      }
    });
  }
  for (const [z, s] of [[NORTH, -1], [SOUTH, 1]]) {
    const x0 = pathX(z) + 1.5, x1 = pathX(z) - 1.5, xs = [walkEdge(z) + 0.1, x0, x1, wallX(z) + 0.1];
    const near = xs.map((x): V => [x, was(x, z), z]), far = xs.map((x): V => [x, was(x, z + s * 0.3) - 0.04, z + s * 0.3]);
    c.draw(-852, z, (o) => {
      if (o.lod) return;
      for (let j = 0; j < 3; j++) { const q = [near[j], far[j], far[j + 1], near[j + 1]]; quad(surface(o, j === 1 ? PAVING : LAWN, q[0][0], z), q, [0, 1, 0], q.map((p) => [p[0], p[2]])); }
    });
  }

  const st = stations(path, 3.2, 1, (x, z, nx, nz) => [Math.min(g(x + nx * 0.2, z + nz * 0.2), LEVEL + 1.2) - 0.5, lo(z) + 0.12]);
  const arc = (q: WSt) => Math.abs(q.z - zc) < ARC - 0.01;
  for (let i = 0; i < st.length - 1;) {
    const inArc = arc(st[i]) || arc(st[i + 1]);
    let j = i + 1;
    while (j < st.length - 1 && j - i < 10 && (arc(st[j]) || arc(st[j + 1])) === inArc) j++;
    const piece = st.slice(i, j + 1);
    c.draw(piece[0].x, piece[0].z, (o) => retain(o, piece, inArc ? ASHLAR : CAST, rng(Math.round(-piece[0].z * 10 + piece[0].x))));
    i = j;
  }
  for (const [q, s] of [[st[0], -1], [st[st.length - 1], 1]] as [WSt, number][]) c.draw(q.x, q.z, (o) => {
    o.big.paint(CAST.layer, CAST.tint, CAST.k, 0.4);
    o.big.faceTo(wpt(q, 0, q.lo), wpt(q, -0.55, q.lo), wpt(q, -0.55, q.hi), wpt(q, 0, q.hi), 0, 0, s);
  });
  const rail: V3[] = [], m = miters(path);
  path.forEach((p, i) => {
    if (i) { const a = path[i - 1], l = Math.hypot(p[0] - a[0], p[1] - a[1]), n = Math.ceil(l / 12); for (let k = 1; k < n; k++) { const z = lerp(a[1], p[1], k / n); rail.push([lerp(a[0], p[0], k / n) + 0.25, lo(z) + 0.12, z]); } }
    rail.push([p[0] - m[i][0] * 0.25, lo(p[1]) + 0.12, p[1] - m[i][1] * 0.25]);
  });
  guard(c, rail);
  const post = (x: number, y: number, z: number, w = 0.7, h = 1.35, yaw = 0) => {
    c.box(x, y, z, w, h, w, yaw);
    c.draw(x, z, (o) => pier(o.mid, x, y - 0.05, z, yaw, w, h + 0.05, ASHLAR, o.lod));
  };
  path.forEach((p, i) => {
    const d = Math.abs(p[1] - zc);
    if (d > ARC + 0.01 || d > ARC - 0.01) post(p[0] - m[i][0] * 0.3, lo(p[1]) + 0.1, p[1] - m[i][1] * 0.3, 0.65);
  });
  c.draw(OC[0] - OR, zc, (o) => {
    if (o.lod) return;
    const x = OC[0] - OR - 0.06, y = g(x - 0.3, zc) + 0.45, n = 12;
    const disc = (r: number, xx: number) => facing(o.mid, Array.from({ length: n }, (_, i) => [xx, y + Math.sin((i / n) * 6.2832) * r, zc - Math.cos((i / n) * 6.2832) * r]), [-1, 0, 0]);
    o.mid.paint('concrete', 0xf4ecdc, 1.05, 0.3); disc(0.42, x);
    o.mid.paint('matte', 0x0c0b0a, 0.5, 0); disc(0.3, x - 0.02);
  });
  for (const a of [-0.75, 0.75]) {
    const r = OR - 1.25, x = OC[0] - Math.cos(a) * r, z = zc + Math.sin(a) * r;
    bench(c, x, lo(z), z, Math.cos(a), -Math.sin(a));
  }
  for (const z of [-735, -705, -676, -646, -633]) bench(c, UP - 0.55, lo(z), z, -1, 0);

  const lamps = [-740, -717, -691, -676, -646, -633];
  for (const [z0, z1, outer] of [[W0, zc - SW, 0], [zc + SW, W1, 1]]) {
    const us = stations([[UP, z0], [UP, z1]], 4, 1, (_x, z) => [lo(z) - 0.2, hi(z) + 0.12]);
    for (let i = 0; i < us.length - 1; i += 8) { const piece = us.slice(i, i + 9); c.draw(UP, piece[0].z, (o) => retain(o, piece, ASHLAR, rng(Math.round(-piece[0].z)))); }
    for (let i = 1; i < us.length; i++) { const a = us[i - 1], b = us[i]; c.box(UP + 0.25, Math.min(a.lo, b.lo), (a.z + b.z) / 2, 0.45, Math.max(a.hi, b.hi) - Math.min(a.lo, b.lo) - 0.1, b.z - a.z); }
    const r0 = outer ? z0 + 0.4 : z0, r1 = outer ? z1 : z1 - 0.4;
    guard(c, [r0, ...us.map((q) => q.z).filter((z, i) => i % 2 && z > r0 + 2 && z < r1 - 2), r1].map((z): V3 => [UP + 0.25, hi(z) + 0.12, z]));
    const n = Math.round((r1 - r0) / 13);
    for (let i = 0; i <= n; i++) {
      const z = lerp(r0, r1, i / n);
      const l = lamps.find((v) => Math.abs(v - z) < 6);
      const lit = l !== undefined && Math.round(((l - r0) / (r1 - r0)) * n) === i;
      post(UP + 0.3, lo(z), z, 0.8, hi(z) - lo(z) + 1.45);
      if (lit) cluster(c, UP + 0.3, hi(z) + 1.45, z, Math.abs(z - zc) < 20);
    }
  }

  const top = hi(zc), bot = lo(zc), N = 7, run = (SX1 - SX0) / N, rise = (top - bot) / N;
  c.draw(SX0, zc, (o) => {
    const k = o.big;
    for (let i = o.lod ? N - 1 : 0; i < N; i++) {
      const x = SX0 + i * run - run * 0.5, y = bot + (i + 1) * rise;
      k.paint('concrete', 0xf6f0e6, 1.1 + (i % 2) * 0.04, 0.2);
      cuboid(k, x, bot - 0.1, zc - SW, i === N - 1 ? SX1 + 0.1 : x + run, y, zc + SW);
    }
    for (const s of [-1, 1]) {
      const z = zc + s * (SW + 0.2);
      k.paint(ASHLAR.layer, ASHLAR.tint, ASHLAR.k, 0.3);
      cuboid(k, SX0 - 0.3, bot - 0.1, z - 0.25, SX1 + 0.2, top + 0.3, z + 0.25);
      k.paint('concrete', 0xf4ecdc, 1.15, 0.2);
      cuboid(k, SX0 - 0.36, top + 0.3, z - 0.31, SX1 + 0.26, top + 0.48, z + 0.31, o.lod ? 0 : 0.03);
      if (!o.lod) {
        const h = o.mid, zr = zc + s * (SW - 0.15);
        h.paint('painted', IRON, 1, 0);
        bar(h, [SX0 - 0.4, bot + 1.0, zr], [SX0, bot + 1.0, zr], 0.05);
        bar(h, [SX0, bot + 1.0, zr], [SX1, top + 1.0, zr], 0.05);
        bar(h, [SX1, top + 1.0, zr], [SX1 + 0.4, top + 1.0, zr], 0.05);
        bar(h, [SX0 + 0.1, bot + 0.2, zr], [SX0 + 0.1, bot + 1.05, zr], 0.05);
        bar(h, [SX1, top, zr], [SX1, top + 1.0, zr], 0.05);
      }
    }
  });
  for (const s of [-1, 1]) {
    c.box((SX0 + SX1) / 2, bot, zc + s * (SW + 0.2), SX1 - SX0 + 0.6, top - bot + 0.48, 0.5);
    post(SX0 - 0.2, bot, zc + s * (SW + 0.25), 0.8, top - bot + 0.9);
  }
  gateway(c, GX, g(GX, zc), zc);
  apron(c, zc);
}

function apron(c: Creek, zc: number) {
  const was = (x: number, z: number) => c.M.ground(x, z).y;
  const Z0 = -667.1, Z1 = -654.33, FLARE = 1.5;
  const rows: V3[][] = [Z0, Z0 + FLARE, zc - 2.3, zc, zc + 2.6, Z1 - FLARE, Z1].map((z) => {
    let road = -844.2;
    while (road < -842.5 && c.M.ground(road, z).key !== 'asphalt') road += 0.02;
    const up = clamp(Math.min(z - Z0, Z1 - z) / FLARE, 0, 1), g = c.grade(road, z), y0 = was(-846.4, z);
    const top = g + lerp(0.05, 0.17, up);
    const mid = lerp(c.grade(road - 1.4, z) + 0.045, Math.max(top, was(road - 1.4, z) + 0.06), up);
    return [[walkEdge(z) + 0.1, was(walkEdge(z) + 0.2, z), z], [-847.2, was(-847.2, z), z], [-846.4, y0, z], [road - 1.4, mid, z], [road - 0.17, top, z]];
  });
  const { pos, idx } = sheetSoup(rows);
  c.reshape({ ring: sheetRing(rows), pos, idx, finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });
  c.draw(-846, zc, (o) => {
    const m = surface(o, PAVING, -846, zc), N = rows.length - 1;
    const face = (q: V[], n: V = [0, 1, 0]) => quad(m, q, n, q.map((p) => (n[1] ? [p[0], p[2]] : [p[0] + p[2], p[1]])));
    if (o.lod) { face([rows[0][0], rows[N][0], rows[N][4], rows[0][4]]); return; }
    for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) face([rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]]);
    for (const [q, s] of [[rows[0], -1], [rows[N], 1]] as [V3[], number][]) for (let j = 0; j < 4; j++) face([q[j], q[j + 1], [q[j + 1][0], q[j + 1][1] - 0.3, q[j][2]], [q[j][0], q[j][1] - 0.3, q[j][2]]], [0, 0, s]);
  });
}

function bench(c: Creek, x: number, y: number, z: number, fx: number, fz: number) {
  const ux = -fz, uz = fx;
  c.box(x, y, z, 1.8, 0.8, 0.55, Math.atan2(-uz, ux));
  c.draw(x, z, (o) => {
    if (o.lod) return;
    if (!o.near) return;
    const k = o.fine(x, z), P = (u: number, h: number, d: number): V => [x + ux * u + fx * d, y + h, z + uz * u + fz * d];
    const X = [ux, 0, uz], Y = [0, 1, 0], Z = [fx, 0, fz];
    k.paint('painted', IRON, 1, 0);
    k.block(P(0, 0.45, 0), X, Y, Z, 0.9, 0.025, 0.24, 0, true);
    bar(k, P(-0.9, 0.75, -0.28), P(0.9, 0.75, -0.28), 0.04, 0.36);
    for (const u of [-0.8, 0.8]) {
      bar(k, P(u, 0, 0.2), P(u, 0.65, 0.2), 0.05); bar(k, P(u, 0, -0.2), P(u, 0.95, -0.32), 0.05); bar(k, P(u, 0.65, 0.22), P(u, 0.65, -0.27), 0.06, 0.04);
    }
  });
}

function cluster(c: Creek, x: number, y: number, z: number, lit: boolean) {
  const H = 3.6;
  c.draw(x, z, (o) => {
    const k = o.mid;
    if (o.lod) return;
    k.paint('painted', IRON, 1, 0);
    bar(k, [x, y, z], [x, y + H, z], 0.12);
    const f = o.near ? o.fine(x, z) : null;
    if (f) { f.paint('painted', IRON, 1, 0); f.lathe(x, y, z, [[0.2, 0], [0.2, 0.12], [0.11, 0.3], [0.07, 0.7]], 6); f.lathe(x, y, z, [[0.08, H], [0, H + 0.25]], 5); }
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 3.14, ca = Math.cos(a), sa = Math.sin(a), P = (r: number, h: number): V => [x + ca * r, y + H + h, z + sa * r];
      const [hx, hy, hz] = P(0.75, -0.62);
      const arm = f ?? k;
      arm.paint('painted', IRON, 1, 0);
      if (f) { bar(f, P(0, -0.45), P(0.3, -0.08), 0.04); bar(f, P(0.3, -0.08), P(0.6, 0), 0.04); bar(f, P(0.6, 0), P(0.75, -0.12), 0.04); }
      k.paint('painted', IRON, 1, 0);
      k.lathe(hx, hy, hz, [[0.17, 0.36], [0.03, 0.52]], 5);
      k.paint('lamp', 0xfff0d8, 1, 0);
      k.lathe(hx, hy, hz, [[0.02, 0], [0.13, 0.14], [0.15, 0.37]], 5);
    }
  });
  if (lit) c.light({ x, y: y + H - 0.5, z, color: 0xffd7a0, power: 2, range: 14 });
}

const GLYPH: Record<string, string> = {
  A: '00 26 40|12 32', B: '00 06 36 45 44 33 03|33 42 41 30 00', C: '45 36 16 05 01 10 30 41', D: '00 06 26 44 42 20 00', E: '46 06 00 40|03 33',
  I: '16 36|26 20|10 30', K: '00 06|46 02|13 40', N: '00 06 40 46', O: '10 01 05 16 36 45 41 30 10', R: '00 06 36 45 44 33 03|23 40',
  S: '45 36 16 05 04 13 33 42 41 30 10 01', T: '06 46|26 20', Y: '06 23 46|23 20',
};
function lettering(k: Kit, text: string, h: number, at: (u: number, v: number) => V, n: V) {
  const s = h / 6, adv = 6 * s, w = text.length * adv - 2 * s, t = s * 0.55;
  [...text].forEach((ch, i) => {
    for (const stroke of (GLYPH[ch] ?? '').split('|')) {
      if (!stroke) continue;
      const p = stroke.split(' ').map((q) => [i * adv - w / 2 + +q[0] * s, +q[1] * s]);
      for (let j = 1; j < p.length; j++) {
        const [a, b] = [p[j - 1], p[j]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = ((b[0] - a[0]) / l) * t, dy = ((b[1] - a[1]) / l) * t;
        k.faceTo(at(a[0] - dx + dy, a[1] - dy - dx), at(b[0] + dx + dy, b[1] + dy - dx), at(b[0] + dx - dy, b[1] + dy + dx), at(a[0] - dx - dy, a[1] - dy + dx), n[0], n[1], n[2]);
      }
    }
  });
}

function gateway(c: Creek, x: number, y: number, z: number) {
  const half = 1.75, pw = 1.15, d = 0.45, H = 5.0;
  for (const s of [-1, 1]) c.box(x, y, z + s * (half + pw / 2), d * 2, 7, pw);
  c.draw(x, z, (o) => {
    const k = o.big, trim = o.lod ? null : k, cream = () => k.paint('tinted', 0xdccfb2, 1.1, 0.2), brick = () => k.paint('brick', 0xffffff, 1.05, 0.25), W = half + pw;
    for (const s of [-1, 1]) {
      const a = z + s * half, b = z + s * W, zm = (a + b) / 2;
      brick(); cuboid(k, x - d, y - 0.3, zm - pw / 2, x + d, y + H, zm + pw / 2);
      cream();
      cuboid(k, x - d - 0.1, y - 0.3, zm - pw / 2 - 0.1, x + d + 0.1, y + 0.7, zm + pw / 2 + 0.1);
      if (!trim) continue;
      cuboid(k, x - d - 0.06, y + 1.7, zm - pw / 2 - 0.06, x + d + 0.06, y + 1.9, zm + pw / 2 + 0.06);
      cuboid(k, x - d - 0.04, y + 0.7, a - s * 0.04, x + d + 0.04, y + H, a + s * 0.2);
      cuboid(k, x - d - 0.04, y + 0.7, b + s * 0.04, x + d + 0.04, y + H, b - s * 0.2);
    }
    cream();
    cuboid(k, x - d - 0.06, y + H, z - W - 0.16, x + d + 0.06, y + H + 1.4, z + W + 0.16, 0, true);
    cuboid(k, x - d - 0.2, y + H + 1.4, z - W - 0.3, x + d + 0.2, y + H + 1.62, z + W + 0.3, o.lod ? 0 : 0.04, true);
    cuboid(k, x - d - 0.1, y + H + 1.62, z - W - 0.1, x + d + 0.1, y + H + 1.95, z + W + 0.1);
    if (o.near) {
      const f = o.fine(x, z);
      f.paint('matte', 0x3a2c22, 1, 0);
      for (const s of [-1, 1]) {
        const fx = x + s * (d + 0.075);
        lettering(f, 'BONEYARD CREEK', 0.36, (u, v) => [fx, y + H + 0.78 + v, z - s * u], [s, 0, 0]);
        lettering(f, 'SECOND STREET BASIN', 0.25, (u, v) => [fx, y + H + 0.25 + v, z - s * u], [s, 0, 0]);
      }
    }
  });
}

function lowered(c: Creek) {
  const r = c.run, R = c.rng('b'), S = new Stones(c), M = new Meadow(c, 'meadow');
  S.hero = 1.4; S.nearDetail = 1; S.big = 0.5;
  r.ownEnd(0, { collide: false }); r.ownEnd(1, { collide: false });
  const closed0 = r.ends[0].closed, closed1 = r.ends[1].closed, wall = r.ends[0].wall;

  const zs: number[] = [];
  const keys = [NORTH, SOUTH, -623.5, -622.5, -621.5, -620.7, -620, -619, ...BAYS.flat().flatMap((z) => [z - 0.02, z + 0.02]), OC[1] - ARC, OC[1] + ARC, ...[-6, -4.5, -3.2, -2.2, -1.2, 1.2, 2.2, 3.2, 4.5, 6].map((o) => FZ + o)];
  for (let z = NORTH; z < SOUTH; z += 3) zs.push(z);
  for (let z = OC[1] - ARC; z < OC[1] + ARC; z += 1.4) keys.push(z);
  const all = [...keys, ...zs.filter((z) => keys.every((k) => Math.abs(k - z) > 0.8))].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 0.01);
  const E = 3, Wd = 5, rows: V3[][] = [];
  const bump = (x: number, z: number) => (noise(x / 7, z / 7, 5) - 0.5) * 0.35;
  for (const z of all) {
    const xe = wallX(z), xw = lerp(Math.min(westX(z), -893.9), westX(z), smooth(4.5, 9, Math.abs(z - FZ)));
    let se = shoreE(z), sw = shoreW(z);
    if (z === NORTH) { const [a, b] = wall ? wall.spec.mouth : seam(0); sw = Math.min(a[0], b[0]); se = Math.max(a[0], b[0]); }
    if (z === SOUTH) { const [a, b] = seam(1); sw = a[0]; se = b[0]; }
    const row: V3[] = [];
    const fade = Math.min(closed0 || wall ? 1 : smooth(0, 10, z - NORTH), smooth(0, closed1 ? 14 : 10, SOUTH - z));
    const P = (x: number, y: number) => {
      if (fade >= 1) { row.push([x, y, z]); return; }
      const o = c.ground(x, z), out = Math.max(x - se, sw - x);
      row.push([x, z < -700 ? lerp(o, y, fade) : out <= 0 ? y : Math.max(lerp(o, y, fade), Math.min(LEVEL + 0.3, LEVEL + out * 0.25)), z]);
    };
    const de = xe - se, foot = Math.min(1.2, 0.45 + de * 0.06) + (z < -728 ? 0.8 * smooth(-728, -750, z) : 0);
    const e1 = Math.min(0.9, de * 0.35);
    for (let j = E; j >= 1; j--) {
      const u = (j - 1) / (E - 1), x = se + lerp(e1, de, u);
      P(x, LEVEL + 0.25 + (foot - 0.25) * u * u * 0.5 + (foot - 0.25) * u * 0.5 + bump(x, z) * Math.sin(u * Math.PI));
    }
    const span = se - sw, sh = Math.min(3, span * 0.3);
    P(se, LEVEL - 0.02); P(se - sh, LEVEL - 1.1); P(sw + sh, LEVEL - 1.1); P(sw, LEVEL - 0.02);
    const dw = sw - xw, gw = c.grade(xw, z), rise = Math.max(0.3, gw - LEVEL), w1 = Math.min(0.9, dw * 0.3);
    for (let j = 1; j <= Wd; j++) {
      const u = (j - 1) / (Wd - 1), x = sw - lerp(w1, dw, u);
      if (j === Wd) { row.push([x, gw, z]); continue; }
      const f = u * 0.45 + smooth(0.15, 1, u) * 0.55;
      P(x, LEVEL + 0.25 + (rise - 0.25) * f + bump(x, z) * Math.sin(u * Math.PI));
    }
    const off = Math.abs(z - FZ);
    if (off < 6) for (let j = E + 3; j < row.length; j++) {
      const x = row[j][0], h = x > -890.2 ? 6 : fallHalf(Math.max(x, -893.6)), t = smooth(h, h + 1.8, off);
      row[j][1] = lerp(LEVEL - 0.45, Math.min(row[j][1], gw), t);
    }
    rows.push(row);
  }
  const fin = (i: number, j: number) => {
    if (j >= E && j < E + 3) return POND;
    if (Math.abs((all[i] + all[i + 1]) / 2 - FZ) < 4.5 && j >= E + 3) return SHINGLE;
    if (j === E - 1 || j === E + 3) return all[i] > -626 ? MEADOW : noise(all[i] / 9, j, 3) > 0.45 ? SHINGLE : MUD;
    return j === E + 3 + Wd - 1 ? LAWN : MEADOW;
  };
  const ground = { edge: null, wade: LEVEL - 0.3, cutPaths: true };
  if (wall) {
    const n = all.findIndex((z) => z - NORTH >= 10);
    laySheet(c, wall.meet(rows, n, fin, (x, z) => c.grade(x, z), (d) => smooth(0, 10, d)), { ...ground, far: [8, 4] });
    laySheet(c, { rows: rows.slice(n), fin: (i, j) => fin(i + n, j) }, ground);
  } else laySheet(c, { rows, fin }, ground);
  {
    const last = rows[rows.length - 1], ext: V3[][] = [last];
    for (const d of [2, 4.5]) ext.push(last.map(([x]): V3 => [x, c.grade(x, SOUTH + d), SOUTH + d]));
    if (closed1) laySheet(c, { rows: ext, fin: () => LAWN }, { edge: null });
  }
  const g = (x: number, z: number) => c.ground(x, z);
  let seed = 500;

  promenade(c, wallPath());
  if (wall) {
    const hi = deckY(c, NORTH) + 0.12, lo = Math.min(g(FACE - 0.2, NORTH + 0.2), LEVEL + 1.2) - 0.5;
    const st = stations([[FACE, wall.spec.face[0][1] - 0.4], [FACE, NORTH]], 2, 1, () => [lo, hi]);
    c.draw(FACE, NORTH, (o) => retain(o, st, CAST, rng(1)));
    c.wall([[FACE + 0.25, lo, st[0].z], [FACE + 0.25, lo, NORTH]], hi - lo, 0.5);
  }

  if (closed0) {
    const top = rows[0], [w0, e0] = seam(0), x0 = top[top.length - 1][0];
    const np: XZ[] = [[x0, NORTH], [FACE, NORTH]];
    const ns = stations(np, 4, 1, (x, z) => [Math.min(g(x, z + 0.2), c.grade(x, z - 0.5)) - 0.5, Math.max(c.grade(x, z - 0.5), 0.1) + 0.12]);
    for (let i = 0; i < ns.length - 1; i += 10) { const piece = ns.slice(i, i + 11); c.draw(piece[0].x, piece[0].z, (o) => retain(o, piece, ASHLAR, rng(i))); }
    const capAt = (x: number) => Math.max(c.grade(x, NORTH - 0.5), 0.1) + 0.12;
    const line = (a: number, b: number) => { const n = Math.ceil((b - a) / 6); return Array.from({ length: n + 1 }, (_, i): V3 => { const x = lerp(a, b, i / n); return [x, capAt(x), NORTH - 0.25]; }); };
    c.wall(line(-905, -860.4), 1.07, 0.15, 'railing');
    guard(c, line(x0, -905)); guard(c, line(-860.4, FACE));
    const mx = clamp((w0[0] + e0[0]) / 2, -882, -874), hw = 5.2, crown = Math.min(LEVEL + 2.8, c.grade(mx, NORTH - 0.5) - 0.9), spring = LEVEL + 1.0;
    c.draw(mx, NORTH, (o) => {
      const k = o.mid, z = NORTH + 0.1, n = o.lod ? 6 : 14;
      const A = (i: number, grow: number, zz: number): V => { const a = Math.PI * (i / n); return [mx + Math.cos(a) * (hw + grow), spring + Math.sin(a) * (crown - spring + grow), zz]; };
      k.paint('matte', 0x141412, 0.6, 0);
      k.poly([[mx - hw, LEVEL - 0.4, z], [mx + hw, LEVEL - 0.4, z], ...Array.from({ length: n + 1 }, (_, i) => A(i, 0, z))], [0, 0, 1]);
      k.paint('concrete', 0xf4ecdc, 1.1, 0.3);
      for (let i = 0; i < n; i++) {
        k.faceTo(A(i, 0, z + 0.15), A(i + 1, 0, z + 0.15), A(i + 1, 0.4, z + 0.15), A(i, 0.4, z + 0.15), 0, 0, 1);
        if (!o.lod) k.faceTo(A(i, 0, z), A(i + 1, 0, z), A(i + 1, 0, z + 0.15), A(i, 0, z + 0.15), mx - A(i, 0, z)[0], -1, 0);
      }
      for (const s of [-1, 1]) cuboid(k, mx + s * hw, LEVEL - 0.4, z - 0.1, mx + s * (hw + 0.4), spring, z + 0.15);
    });
    for (let x = mx - hw - 1.6; x > x0 + 2; x -= 10.5) pilaster(c, x);
    for (let x = mx + hw + 1.6; x < FACE - 2; x += 10.5) pilaster(c, x);
  }
  if (closed1) {
    const last = rows[rows.length - 1], a = last[E + 3][0], b = last[E][0];
    for (let x = a - 1; x < b + 1; x += 1.0) S.block(x, LEVEL, SOUTH - 0.3 + (R() - 0.5) * 0.6, 0.65 + R() * 0.2, 0.35 + R() * 0.35, 0.6, (R() - 0.5) * 0.6, seed++, LEVEL, true);
    for (let x = a - 1; x < b + 1; x += 1.6) S.block(x, LEVEL, SOUTH - 1.9, 0.7, 0.12 + R() * 0.15, 0.5, R(), seed++, LEVEL);
  }


  const shoal: V3[][] = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16, x = lerp(-889, -866, t), z = weirZ(clamp((x + 888) / 21, 0, 1)), w = 1.6 + noise(t * 5, 2, 8) * 2;
    const crest = (k: number) => LEVEL + 0.08 + (noise(i * 0.8, k, 2) - 0.5) * 0.16;
    return [[x, LEVEL - 0.25, z - w - 0.8], [x, crest(1), z - w * 0.55], [x, crest(5), z + w * 0.55], [x, LEVEL - 0.25, z + w + 0.8]];
  });
  footing(c, shoal);
  c.draw(-877, -660, (o) => {
    if (o.lod) return;
    const m = surface(o, { layer: 'ballast', tint: 0xa8a090, k: 0.55, wear: 0.5 }, -877, -660);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 3; j++) { const q = [shoal[i][j], shoal[i + 1][j], shoal[i + 1][j + 1], shoal[i][j + 1]]; quad(m, q, [0, 1, 0], q.map((p) => [p[0] * 0.7, p[2] * 0.7])); }
  });
  STEPS.forEach(([x, z], i) => {
    const big = i % 6 === 0, a = big ? 0.75 + R() * 0.35 : 0.28 + R() ** 1.4 * 0.45;
    S.slab = R() < 0.4;
    S.dark = big ? 0.85 + R() * 0.2 : 0.55 + R() * 0.4;
    S.block(x, Math.max(LEVEL, g(x, z)), z, a, big ? 0.3 + R() * 0.25 : 0.1 + a * (0.2 + R() * 0.4), a * (0.6 + R() * 0.3), R() * 3, seed++, LEVEL + (big ? 0.12 : 0.08), false, big && i % 18 === 0);
  });
  S.slab = false; S.dark = 0.8;
  for (let i = 0; i < 110; i++) {
    const t = R(), x = lerp(-888.5, -866.5, t), z = weirZ(t) + (R() + R() - 1) * (1.6 + 2 * noise(t * 5, 2, 8));
    S.cobble(x, LEVEL + 0.02, z, 0.09 + R() ** 1.5 * 0.16, seed++, LEVEL + 0.05);
  }
  S.dark = 1;

  const shoreLine = (f: (z: number) => number) => new Line(all.filter((z, i) => !i || z - all[i - 1] > 0.5).map((z): XZ => [f(z), z]));
  for (const side of [0, 1]) {
    const L = shoreLine(side ? shoreW : shoreE), sg = side ? 1 : -1;
    for (let s = 1; s < L.len - 1; s += 4 + R() * 3) {
      const [x, z] = L.pt(s, sg * (-0.6 + R() * 0.6));
      if (side && Math.abs(z - FZ) < 5.5) continue;
      S.cobble(x, Math.max(g(x, z), LEVEL - 0.1), z, 0.12 + R() * 0.16, seed++, LEVEL);
    }
    for (let s = 2 + R() * 3; s < L.len - 4;) {
      const n = 2 + Math.floor(R() * 5), big = 0.45 + R() * 0.35;
      for (let k = 0; k < n; k++) {
        const a = 0.25 + big * (0.3 + 0.7 * Math.sin(((k + 0.5) / n) * Math.PI)) * (0.6 + R() * 0.5), [x, z] = L.pt(s + a, sg * (-0.2 + R() * 0.8)), [, , dx, dz] = L.at(s + a);
        s += a * 1.6 + R() * 0.3;
        if (side && Math.abs(z - FZ) < 5.5) continue;
        S.block(x, Math.max(g(x, z), LEVEL), z, a, 0.1 + a * (0.3 + R() * 0.3), a * 0.75, Math.atan2(-dz, dx) + (R() - 0.5) * 2.4, seed++, LEVEL);
      }
      s += 3 + R() * 7;
    }
  }
  const run = (pts: XZ[], lift: number) => {
    const L = new Line(pts);
    for (let s = 0.5; s < L.len; s += 1.3 + R() * 0.3) {
      const [x, z] = L.pt(s, (R() - 0.5) * 0.5), [, , dx, dz] = L.at(s);
      S.block(x, Math.max(g(x, z), LEVEL), z, 0.7 + R() * 0.25, lift * (0.7 + R() * 0.6), 0.5, Math.atan2(-dz, dx) + (R() - 0.5) * 0.4, seed++, LEVEL, true);
    }
  };
  run([[-873.5, -754], [-869, -749], [-864.5, -744], [-862, -739]], 0.5);
  run([[-857, -670], [-860, -667], [-862, -663], [-862, -659], [-860, -655], [-857, -652]], 0.4);
  for (const sg of [-1, 1]) for (let x = -893.3; x < -890;) {
    const a = 0.4 + R() * 0.4, xm = x + a * 0.6, h = fallHalf(Math.max(xm, -893.6)), z = FZ + sg * (h + 0.2 + R() * 0.4);
    S.slab = R() < 0.5;
    S.block(xm, LEVEL, z, a, Math.max(0.3, (g(xm, z + sg * 1.5) - LEVEL) * (0.7 + R() * 0.5)), a * 0.8, R() * 3, seed++, LEVEL, true);
    S.slab = false;
    M.add(xm, z + sg * 1.3, 1, 1.1, 0);
    x += a * 1.4;
  }

  const gap = 2.1 / Math.min(1.15, c.scale);
  for (let z = NORTH + 1; z < SOUTH - 0.8; z += gap) {
    const zz = z + (R() - 0.5) * gap * 0.7;
    for (const side of [0, 1]) {
      if (side && Math.abs(zz - FZ) < 4.5) continue;
      const s0 = side ? shoreW(zz) : shoreE(zz), s1 = side ? westX(zz) + 1.2 + noise(zz / 9, 1, 4) * 1.5 : wallX(zz) - 0.6, D = Math.abs(s1 - s0);
      for (let d = 0.4 + R() * 0.7; d < D; d += gap * (0.8 + R() * 0.5)) {
        const x = s0 + (side ? -d : d), z2 = zz + (R() - 0.5) * 0.8;
        if (Math.abs(z2 - weirZ(clamp((x + 888) / 21, 0, 1))) < 2.2 && x > -889 && x < -866) continue;
        M.add(x, z2, d < 3 + noise(z2 / 8, side, 6) * 3 ? 1 : 0, 1.35, side ? 0.12 : -0.05);
      }
    }
  }
  cascade(c, S, M, R);
  S.done(); M.done();
  c.trees((t) => {
    if (t.z < NORTH - 4 || t.z > SOUTH + 1) return;
    if ((t.x > westX(t.z) - 0.5 && t.x < walkEdge(t.z) + 0.5) || (Math.abs(t.z - OC[1]) < 7.5 && t.x < -843 && t.x > -860) || inFalls(t.x, t.z, 2)) t.remove();
  }, 40);
}

function guard(c: Creek, rail: V3[]) {
  c.wall(rail, 1.07, 0.15, 'railing');
  for (let i = 0; i < rail.length - 1; i += 8) { const piece = rail.slice(i, i + 9); c.draw(piece[0][0], piece[0][2], (o) => railing(o, piece, 1.07, 0.17)); }
}

const FX0 = -922.5, FX1 = -897.6, FW = 15;
const inFalls = (x: number, z: number, pad = 0) => x > FX0 - pad && x < FX1 + pad && Math.abs(z - FZ) < FW + pad;
function terrace(x: number) {
  let y = POOLS[0][1];
  for (let i = 0; i < POOLS.length - 1; i++) y = lerp(y, POOLS[i + 1][1], smooth(POOLS[i][0] - 0.2, POOLS[i][0] + FALL + 0.3, x));
  return y;
}
function cascade(c: Creek, S: Stones, M: Meadow, R: Rnd) {
  const H = (x: number, z: number) => {
    const old = c.grade(x, z), off = Math.abs(z - FZ), half = x < TOPX ? 0 : fallHalf(x);
    const out = x < TOPX ? Math.hypot(TOPX - x, Math.max(0, off - 1.3)) : off - half;
    const edge = Math.min(x - FX0, FW - off, (FX1 - x) * 2.5);
    if (x > -900 && off < 1.7) return LEVEL - 0.45;
    if (out < 0) {
      const isl = isleDist(x, z);
      if (isl < 0) return terrace(x) + 0.15 + Math.min(0.2, -isl * 0.2);
      return fallLevel(x) - 0.5;
    }
    const bank = terrace(x) + 0.3 + Math.min(0.5, out * 0.25) * (1 - smooth(-904, -899, x));
    return lerp(old, bank, smooth(0, 4.5, edge) * (1 - smooth(2.5, 7, out) * 0.6) * smooth(0.8, 4, c.wayGap(x, z, 5)));
  };
  const xs = [FX0, FX0 + 1.5, FX0 + 3, TOPX - 0.6, TOPX - 0.1, TOPX + 0.15];
  for (let i = 0; i < POOLS.length - 1; i++) { const e = POOLS[i][0]; xs.push(e - 0.1, e + FALL + 0.1); }
  xs.push(-912.8, -909.4, -905.6, -901.6, -900.3, -899.3, -898.3, FX1);
  xs.sort((a, b) => a - b);
  const rows: V3[][] = xs.map((x) => {
    const half = Math.max(1.3, fallHalf(Math.max(x, TOPX)));
    const offs = [FW, lerp(half + 0.6, FW, 0.75), lerp(half + 0.6, FW, 0.5), lerp(half + 0.6, FW, 0.25), half + 0.7, half - 0.05, half * 0.7, half * 0.42, half * 0.15];
    const all = [...offs.map((o) => -o), 0, ...offs.slice().reverse()];
    return all.map((o): V3 => [x, H(x, FZ + o), FZ + o]);
  });
  laySheet(c, { rows, fin: (i, j) => (j >= 5 && j < 13 && xs[i] > TOPX - 0.2 ? ROCKBED : (j === 4 || j === 13) && xs[i] > TOPX - 0.2 ? ROCKBED : j === 3 || j === 14 ? MEADOW : LAWN) }, { edge: null, trees: false, wade: LEVEL - 0.3, key: 'gravel' });

  const g = (x: number, z: number) => c.ground(x, z);
  let seed = 4000;
  S.slab = true;

  for (const [l0, l1, z, a, x, yaw, dh, dz, dy] of DAMS) {
    S.dark = 0.7 + R() * 0.2;
    S.block(x + 0.2, l1, z + a * 0.8, a, (l0 - l1) * (0.4 + R() * 0.25), 0.65, yaw, seed++, l1 + 0.1, false);
    S.dark = 0.85 + R() * 0.2;
    S.block(x - 0.15, l0 - 0.45, z + a * 0.8 + dz, a * 0.95, 0.55 + dh, 0.6, yaw + dy, seed++, undefined, false);
  }
  S.dark = 0.55;
  for (const [e, l0, l1, z0, z1, fwd, tier] of CHUTES) {
    const foot = e + fwd + (tier < 1 ? 1.0 : 0.5);
    for (const [z, s] of [[z0, -1], [z1, 1]]) {
      S.block(e + fwd * 0.5 + 0.1, l0 - 0.5, z + s * 0.3, 0.4, 0.62 + R() * 0.15, 0.45 + fwd * 0.5, Math.PI / 2 + (R() - 0.5) * 0.4, seed++, l0, false);
      S.block(foot, l1, z + s * 0.15, 0.25 + R() * 0.15, 0.15 + R() * 0.25, 0.3, R() * 3, seed++, l1 + 0.1);
    }
    if (R() < 0.6) S.block(foot + 0.9 + R() * 0.6, l1, lerp(z0, z1, R()), 0.3 + R() * 0.25, 0.1 + R() * 0.2, 0.35, R() * 3, seed++, l1 + 0.1);
  }
  S.dark = 1;
  if (!WATER_DRAWS.steps) c.draw(-910, FZ, (o) => spills(o));

  const clear = (x: number, z: number, a: number) => c.wayGap(x, z, 4) > a * 1.05 + 0.1;
  for (const sg of [-1, 1]) {
    for (let x = TOPX; x < -898.2;) {
      const a = 0.8 + R() * 0.45, xm = x + a * 0.8, half = fallHalf(xm), slope = (fallHalf(xm + 0.5) - fallHalf(xm - 0.5)) * sg;
      let z = FZ + sg * (half + 0.35), s = a * 1.15;
      const l = fallLevel(xm);
      while (!clear(xm, z, s) && s > 0.4) { s *= 0.85; z -= sg * 0.1; }
      S.dark = 0.8 + R() * 0.25;
      if (clear(xm, z, s)) S.block(xm, l, z, s, Math.max(0.28 + R() * 0.25, g(xm, z + sg * 1.2) - l + 0.1) * Math.min(1, s + 0.2), Math.min(0.75 + R() * 0.2, s), Math.atan2(-slope, 1) + (R() - 0.5) * 0.4, seed++, l, true, seed % 11 === 0);
      if (xm < -901 && R() < 0.8) {
        const z2 = z + sg * (1.2 + R() * 0.4), x2 = xm + (R() - 0.5);
        if (clear(x2, z2, a * 1.15)) S.block(x2, Math.max(g(xm, z2), l + 0.3), z2, a * 1.15, 0.25 + R() * 0.25, 0.8, (R() - 0.5) * 0.8, seed++, undefined, true, seed % 11 === 0);
      }
      if (xm < -903 && R() < 0.4) {
        const z3 = z + sg * (2.8 + R() * 1.5), a3 = 0.6 + R() * 0.5;
        if (clear(xm, z3, a3)) S.block(xm, g(xm, z3), z3, a3, 0.35 + R() * 0.4, 0.55, R() * 3, seed++, undefined, true);
      }
      S.dark = 0.7;
      S.block(xm + a, l, FZ + sg * (fallHalf(xm + a) - 0.1), 0.3 + R() * 0.15, 0.15 + R() * 0.15, 0.3, R() * 3, seed++, l);
      x += (s * 1.5) / Math.hypot(1, slope);
    }
  }
  S.dark = 1;
  for (let o = -3; o <= 3.1; o += 1.5) {
    S.block(TOPX - 0.5, POOLS[0][1], FZ + o, 0.9, 0.5 + R() * 0.25, 0.7, Math.PI / 2 + (R() - 0.5) * 0.3, seed++, POOLS[0][1], true, o === 0);
    if (clear(TOPX - 1.8, FZ + o * 1.2, 1)) S.block(TOPX - 1.8, POOLS[0][1] + 0.2, FZ + o * 1.2, 1.0, 0.6 + R() * 0.25, 0.7, Math.PI / 2 + (R() - 0.5) * 0.3, seed++, undefined, true);
  }
  ISLES.forEach((isle, q) => {
    const cz = FZ + (q ? 3.4 : -3.3);
    for (let i = 0; i < isle.length; i++) {
      const a = isle[i], b = isle[(i + 1) % isle.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 1.7));
      for (let k = 0; k < n; k++) {
        const x = lerp(a[0], b[0], k / n), z = lerp(a[1], b[1], k / n), lv = fallLevel(x);
        S.dark = 0.8 + R() * 0.25;
        S.block(lerp(x, -907.6, 0.1), lv, lerp(z, cz, 0.3), 0.9 + R() * 0.25, 0.4 + R() * 0.3, 0.65, Math.atan2(a[1] - b[1], b[0] - a[0]), seed++, lv, true, k === 0 && i % 4 === 0);
      }
    }
    for (let x = -910; x < -905; x += 1.1) M.put('reed', x + R() * 0.4, cz + (R() - 0.5) * 0.6, 1.3, 0.9);
  });
  S.dark = 1;
  for (let i = 0; i < 60 * Math.min(1.1, c.scale); i++) {
    const x = lerp(FX0 + 2, -899.5, R()), sg = R() < 0.5 ? -1 : 1, z = FZ + sg * (fallHalf(Math.max(x, TOPX)) + 1.8 + R() * 5);
    if (c.onWay(x, z, 0.8)) continue;
    M.add(x, z, R() < 0.4 ? 1 : 0, 1.0, 0.05);
  }
  S.slab = false;
  for (const [x, s] of [[-897.6, -1], [-893.8, 1]]) {
    const y = Math.max(...[-3, -1.5, 0, 1.5, 3].flatMap((d) => [c.grade(x, FZ + d), c.grade(x - s * 0.4, FZ + d)])) + 0.12;
    c.draw(x, FZ, (o) => {
      const k = o.mid;
      k.paint('tinted', 0xb4b2a6, 1.05, 0.4);
      cuboid(k, x - 0.3, LEVEL + 0.4, FZ - 3, x + 0.3, y, FZ + 3, 0, true);
      for (const e of [-1, 1]) cuboid(k, x - 0.3, LEVEL - 0.6, FZ + e * 1.3, x + 0.3, LEVEL + 0.4, FZ + e * 3);
      k.paint('matte', 0x0c0c0b, 0.5, 0);
      const f = x - s * 0.1;
      k.faceTo([f, LEVEL - 0.5, FZ - 1.3], [f, LEVEL - 0.5, FZ + 1.3], [f, LEVEL + 0.4, FZ + 1.3], [f, LEVEL + 0.4, FZ - 1.3], s, 0, 0);
    });
    guard(c, [[x, y, FZ - 2.7], [x, y, FZ + 2.7]]);
    c.box(x, LEVEL - 0.5, FZ, 0.5, y - LEVEL + 0.5, 6);
  }
  c.light({ x: -905, y: -1.5, z: FZ, color: 0xffd9a8, power: 2.5, range: 16 });
}

function spills(o: Sink) {
  const Q = rng(77), WET = 0xe8eef0, DEEP = 0x6e6440, GRAIN = 'yards';
  const cell = (m: Kit, A: number, B: number, C: number, D: number) => { m.up(A, B, C); m.up(A, C, D); };
  const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((h, s) => h | (Math.min(248, Math.round(lerp((a >> s) & 255, (b >> s) & 255, t) / 8) * 8) << s), 0);
  for (const [e, l0, l1, z0, z1, fwd, tier] of CHUTES) {
    const zm = (z0 + z1) / 2, W = (z1 - z0) / 2, drop = l0 - l1, lip = e + 0.08 + fwd, k = o.flat;
    const tiers = tier < 1 ? [[lip, l0, l0 - drop * tier], [lip + 0.5, l0 - drop * tier, l1]] : [[lip, l0, l1]];
    const end = tiers[tiers.length - 1][0] + 0.35;
    const flatv = (m: Kit, x: number, y: number, u: number) => m.v(x, y, zm + u * W, 0.8, 0.6, 0, zm + u * W, x - y);
    if (o.lod) { if (W < 0.5) continue; k.paint('tinted', WET, 0.7, 0); cell(k, flatv(k, lip, l0, -0.8), flatv(k, lip, l0, 0.8), flatv(k, end, l1, 0.8), flatv(k, end, l1, -0.8)); continue; }
    const prof: number[][] = [[e - 0.25, l0 - 0.06], [lip - 0.05, l0 - 0.05], [end - 0.1, l1 - 0.08]];
    k.paint('rockface', 0x9a9488, 0.45, 0.6);
    const wide = 1 + 0.35 / W;
    for (let j = 1; j < prof.length; j++) cell(k, flatv(k, prof[j - 1][0], prof[j - 1][1], -wide), flatv(k, prof[j - 1][0], prof[j - 1][1], wide), flatv(k, prof[j][0], prof[j][1], wide), flatv(k, prof[j][0], prof[j][1], -wide));
    for (const [x, a, b] of tiers) {
      const ph = Q() * 40, id = Math.round(ph * 10), h = a - b, last = b === l1;
      const at = (t: number, u: number, d = 0): V => {
        const bow = (noise(u * W * 1.5 + ph, 1, 3) - 0.5) * 0.16;
        return [x + bow + 0.34 * Math.sqrt(Math.max(0, t)) + Math.min(0, t) + d, a + 0.01 - (h + 0.04) * Math.max(0, t) + Math.min(0, t) * 0.15, zm + u * W * (0.95 + 0.12 * Math.max(0, t))];
      };
      const flow = (u: number) => smooth(1.05, 0.6, Math.abs(u)) * clamp((noise(u * W * 2.6 + ph, ph, 4) - 0.28) * 3, 0.15, 1.2);
      const vert = (m: Kit, t: number, u: number, g: number, d = 0) => { const p = at(t, u, d); m.shade(WET, g); return m.v(p[0], p[1], p[2], 0.85, 0.53, 0, p[2] * 7, t * h * 0.35 + ph); };
      const sheet = (m: Kit, cols: number, ts: number[], g: (i: number, u: number, t: number) => number, d: number) => {
        const grid = ts.map((t) => Array.from({ length: cols + 1 }, (_, i) => { const u = -1.1 + (2.2 * i) / cols; return vert(m, t, u, g(i, u, t), d); }));
        for (let j = 1; j < grid.length; j++) for (let i = 0; i < cols; i++) cell(m, grid[j - 1][i], grid[j - 1][i + 1], grid[j][i + 1], grid[j][i]);
      };
      k.paint(GRAIN, WET, 1, 0);
      sheet(k, 2, [0.05, 1], (_, u, t) => 0.1 + flow(u) * (0.3 + 0.6 * t), 0);
      if (!o.near) continue;
      const f = o.fine(e, zm);
      f.paint(GRAIN, WET, 1, 0);
      const cols = Math.round(W * 18);
      sheet(f, cols, [-0.25, 0.03, 0.3, 1], (i, u, t) => {
        const streak = 0.3 + 1.3 * hash2(i, id, 3), brk = 0.7 + 0.6 * hash2(i, id + Math.round(t * 10), 5);
        return t < 0 ? 0.1 : 0.07 + flow(u) * streak * brk * (0.2 + 1.3 * smooth(0, 0.8, t));
      }, 0.02);
      const reach = last ? 0.6 + Q() * 0.4 : 0.2, n = last ? 10 : 4, vs = last ? [0, 0.2, 0.45, 0.7, 1] : [0, 1];
      const mat = vs.map((v, j) => Array.from({ length: n + 1 }, (_, i) => {
        const u = -1.25 + (2.5 * i) / n, body = Math.sin((i / n) * Math.PI), rnd = hash2(i, id + j, 7);
        const len = reach * (0.35 + 0.65 * body) * (0.7 + 0.3 * flow(u) + 0.5 * noise(i / 2 + ph, 3, 6));
        const p = at(1, u * (1 + v * 0.3)), px = p[0] - 0.06 + v * len, pz = p[2];
        const rim = i === 0 || i === n || v === 1;
        const white = rim ? 0 : clamp((1 - v) ** 1.5 * (0.6 + 0.5 * body) * (0.7 + 0.4 * flow(u)) * (0.7 + rnd * 0.6), 0, 1);
        f.shade(mix(DEEP, WET, white), lerp(0.22, 2, white));
        return f.v(px, b + (rim ? -0.015 : 0.01 + 0.03 * (1 - v)), pz, 0, 1, 0, px * 3.5, pz * 5);
      }));
      for (let j = 1; j < mat.length; j++) for (let i = 0; i < n; i++) cell(f, mat[j - 1][i], mat[j - 1][i + 1], mat[j][i + 1], mat[j][i]);
    }
  }
}

function pilaster(c: Creek, x: number) {
  const lo = Math.min(c.ground(x, NORTH + 0.3), LEVEL + 2) - 0.4, hi = Math.max(c.grade(x, NORTH - 0.5), 0.1) + 1.5;
  c.box(x, hi - 1.4, NORTH - 0.25, 0.9, 1.4, 0.9);
  c.draw(x, NORTH, (o) => {
    o.big.paint(ASHLAR.layer, ASHLAR.tint, ASHLAR.k * 1.05, 0.3);
    cuboid(o.big, x - 0.45, lo, NORTH - 0.7, x + 0.45, hi - 0.2, NORTH + 0.3);
    o.big.paint('concrete', 0xf4ecdc, 1.15, 0.2);
    cuboid(o.big, x - 0.52, hi - 0.2, NORTH - 0.77, x + 0.52, hi, NORTH + 0.37, 0, true);
  });
}
