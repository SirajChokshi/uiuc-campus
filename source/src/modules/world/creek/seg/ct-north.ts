import { Line, clamp, lerp, noise, rng, smooth, miters, hash2 } from '../../util.ts';
import { footing, outward } from '../seams-creek2.ts';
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
  const tiltX = (R() - 0.5) * 0.3, tiltZ = (R() - 0.5) * 0.3;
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
      if (gap > 0.13 && j % 2) { if (o.near) bar(o.fine(a[0], a[2]).paint('painted', IRON, 1, 0), [p[0], p[1] - 0.05, p[2]], [p[0], p[1] + H + 0.05, p[2]], 0.08); continue; }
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
        quadK(f, [P(u, lip + 0.004, y0 - cap), P(v, lip + 0.004, y0 - cap), P(v, lip + 0.004, y0 - 0.03), P(u, lip + 0.004, y0 - 0.03)], t, 0x8a8478, [0.6, 0.6, 0.6, 0.6]);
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
        for (let j = 0; j < Math.floor(H * len * 1.1); j++) {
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

function laySheet(c: Creek, S: Sheet, o: { edge?: Finish | null; cutPaths?: boolean; trees?: boolean; key?: string; wade?: number } = {}) {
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
      const si = s.lod ? 6 : 1, sj = s.lod ? 3 : 1;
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

interface Stone { x: number; y: number; z: number; a: number; h: number; b: number; yaw: number; seed: number; wet?: number; kind: 0 | 1 | 2; hero?: boolean; far?: boolean }

class Stones {
  list: Stone[] = [];
  c: Creek; hero = 0.78; midDetail = 1; nearDetail = 2; big = 0.3;
  constructor(c: Creek) { this.c = c; }
  block(x: number, y: number, z: number, a: number, show: number, b: number, yaw: number, seed: number, wet?: number, solid = false, far?: boolean) {
    const bury = Math.max(0.35, show * 0.8);
    this.list.push({ x, y: y - bury, z, a, h: show + bury, b, yaw, seed, wet, kind: 0, hero: a > this.hero, far });
    if (solid && show > 0.3) this.c.box(x, y - 0.3, z, a * 1.6, show + 0.3, b * 1.6, yaw, 'wall');
  }
  cobble(x: number, y: number, z: number, r: number, seed: number, wet?: number) {
    this.list.push({ x, y: y - r * 0.05, z, a: r, h: r * 0.62, b: r * 0.78, yaw: 0, seed, wet, kind: r > this.big ? 1 : 2 });
  }
  done() {
    const cells = new Map<string, Stone[]>();
    for (const s of this.list) { const k = `${Math.floor(s.x / 24)},${Math.floor(s.z / 24)}`; const l = cells.get(k); if (l) l.push(s); else cells.set(k, [s]); }
    const thin = this.c.quality === 'low';
    for (const l of cells.values()) this.c.draw(l[0].x, l[0].z, (o) => {
      for (const s of l) {
        const R = rng(s.seed);
        if (s.kind === 0) {
          const shape = s.seed % 3 === 0 ? ledge : boulder;
          if (o.lod) { if (s.far ?? (s.hero && s.seed % 3 === 1)) boulder(o.mid, R, s.x, s.y, s.z, s.a, s.h, s.b, s.yaw, lime(R, s.wet), 0); continue; }
          if (s.hero || thin) shape(o.mid, R, s.x, s.y, s.z, s.a, s.h, s.b, s.yaw, lime(R, s.wet), thin ? 1 : this.midDetail);
          else if (o.near) shape(o.fine(s.x, s.z), R, s.x, s.y, s.z, s.a, s.h, s.b, s.yaw, lime(R, s.wet), s.a > 0.45 ? this.nearDetail : 1);
        } else if (s.kind === 1) {
          if (!o.lod) cobble(o.mid, R, s.x, s.y, s.z, s.a, s.h, s.b, field(R, s.wet), 7, 3);
        } else if (o.near) cobble(o.fine(s.x, s.z), R, s.x, s.y, s.z, s.a, s.h, s.b, field(R, s.wet), 5, s.a < 0.14 ? 1 : 2);
      }
    });
  }
}

type Sprig = { kind: Copy['kind']; x: number; y: number; z: number; sx: number; sy: number; sz: number; color?: number; yaw?: number };
const GOLD = 0xc8a434, AMBER = 0xc4982e, PINK = 0xbc84ae, VIOLET = 0x6a6290;

const LEAF = [0x4a6a2c, 0x567a32, 0x3e5e28, 0x6a8438];

class Meadow {
  c: Creek; R: Rnd; list: Sprig[] = [];
  constructor(c: Creek, id: string) { this.c = c; this.R = c.rng(id); }
  put(kind: Copy['kind'], x: number, z: number, w: number, h: number, color?: number, sink = 0.05) {
    this.list.push({ kind, x, y: this.c.ground(x, z) - sink, z, sx: w, sy: h, sz: w, color });
  }
  add(x: number, z: number, wet = 0, lush = 1, bloom = 0) {
    const R = this.R, v = (0.75 + R() * 0.55) * lush;
    const tall = noise(x / 8, z / 8, 11), kind = noise(x / 6, z / 6, 14), zone = noise(x / 6, z / 6, 13) + bloom, pick = noise(x / 15 + 3, z / 15, 12), r = R();
    if (wet < 0.5 && zone > 0.64 && r < 0.6) {
      const [k, col]: [Copy['kind'], number] = pick < 0.68 ? ['cone', r < 0.3 ? GOLD : AMBER] : pick < 0.8 ? ['cone', PINK] : ['salvia', VIOLET];
      if (k === 'cone' && col !== PINK && zone > 0.72 && r < 0.35) { this.put('drift_cone', x, z, v * 1.05, v * 1.25, col); return; }
      for (let i = 0; i < 2; i++) this.put(k, x + (R() - 0.5) * 0.8, z + (R() - 0.5) * 0.8, v * 1.1, v * (1.1 + R() * 0.45), col);
      return;
    }
    const h = 0.75 + tall * 0.5, leaf = LEAF[Math.floor(R() * LEAF.length)];
    if (wet > 0.5) {
      if (r < 0.2) this.put('reed', x, z, v * 1.2, v * 0.75 * h);
      else if (r < 0.3) this.put('fountain', x, z, v * 1.1, v * 0.9 * h);
      else if (r < 0.55) this.put('drift_salvia', x, z, v * 1.2, v * 1.3 * h, leaf);
      else this.put('drift_shasta', x, z, v * 1.15, v * 1.4 * h, leaf, 0.1);
      return;
    }
    if (r < 0.1 + (kind > 0.6 ? 0.12 : 0)) this.put('viburnum', x, z, v * 0.62, v * 0.6 * h, undefined, 0.18);
    else if (r < 0.34) this.put('fern', x, z, v * 1.1, v * 1.2);
    else if (r < 0.4) this.put('reed', x, z, v * 1.2, v * 0.8 * h);
    else if (r < 0.62) this.put('drift_salvia', x, z, v * 1.25, v * 1.45 * h, leaf);
    else this.put('drift_shasta', x, z, v * 1.2, v * 1.5 * h, leaf, 0.1);
  }
  done() { this.c.copies(this.list); }
}

function toWay(c: Creek, x: number, z: number, dx: number, dz: number, max: number, pad = 0.3) {
  for (let d = 0; d < max; d += 0.4) if (c.onWay(x + dx * d, z + dz * d, pad)) return d;
  return max;
}

import { stretchesOf, SHORE, across } from '../course.ts';

const WALL: XZ[] = [[-846.5, -922.0], [-838.3, -922.0], [-831.3, -916.2], [-831.0, -855.6], [-849.9, -824.4], [-852.6, -817.4], [-852.6, -806]];
const WEST: XZ[] = [[-862, -905], [-852.2, -893.1], [-851.4, -891.1], [-849.3, -890.7], [-848.5, -883.8], [-847.4, -880.1], [-847.4, -873.6], [-849.2, -867.1], [-855.4, -854.4], [-857.7, -848.8], [-859.3, -842.1], [-860.4, -835.8], [-862.4, -827.8], [-867.4, -820.7], [-874, -813.4], [-878.4, -807.6]];
const RIFFLES = [16, 35, 66, 87];
const GRAVEL: Finish = { layer: 'ballast', ground: 'gravel', tint: 0xd8d8d8, k: 0.9 };

const wallLine = new Line(WALL), westLine = new Line(WEST);

let halves: number[][] | undefined;
function halfAt(s: number, side: number) {
  const S = stretchesOf('ct-north')[0], st = S.reach.st.slice(S.i0, S.i1 + 1);
  halves ??= [0, 1].map((k) => st.map((_, i) => {
    let t = 0, w = 0;
    for (let j = -4; j <= 4; j++) { const q = st[clamp(i + j, 0, st.length - 1)], f = 5 - Math.abs(j); t += q.half[k] * f; w += f; }
    return clamp(t / w, 1.3, 2.2);
  }));
  const i = clamp(Math.round(s / 2), 0, st.length - 1);
  return halves[side][i];
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  exits: false, guards: false,
  banks: [
    { mode: 'lowered', profile: (a) => ({ edge: 'natural', shift: halfAt(a.s, a.side === 'left' ? 0 : 1) - a.half, run: 0.6 }) },
  ],
  water: { depth: 0.35, speed: 0.35, along: (s) => (RIFFLES.some((r) => Math.abs(r - s) < 5) ? { depth: 0.2, speed: 0.7, rough: 0.7 } : { depth: 0.4, speed: 0.3, rough: 0.2 }) },
  build(c) { if (c.mode === 'lowered') lowered(c); },
};

const STONE: WallLook = { layer: 'tinted', tint: 0xb4b2a6, k: 1.1, plain: true, cap: 0.22, back: 0.55 };

function pair(c: Creek, ss: number[], line: Line, side: number, s0: number) {
  const r = c.run, out: number[] = [];
  let last = s0;
  ss.forEach((s, i) => {
    if (!i) { out.push(s0); return; }
    const q = r.section(s), g = side ? 1 : -1, dx = q.st.nx * g, dz = q.st.nz * g;
    let hit = -1;
    for (let d = 0; d < 30; d += 0.25) { const p = line.project(q.st.x + dx * d, q.st.z + dz * d); if (p[1] < 0.3) { hit = p[0]; break; } }
    if (hit < 0) hit = line.project(q.st.x, q.st.z)[0];
    last = Math.max(last + 0.3, hit);
    out.push(last);
  });
  return out;
}

function lowered(c: Creek) {
  const r = c.run, R = c.rng('n');
  r.ownEnd(0, { collide: false });
  const closed = r.ends[1].closed;
  if (closed) r.ownEnd(1, { collide: false });
  const ss = r.stations(0, r.len, 2), n = ss.length;
  const q0 = r.section(0);
  const mouth = wallLine.project(q0.st.x, q0.st.z)[0];
  const e0 = Math.max(0.5, mouth - 9), w0 = mouth + 2.6;
  const east = pair(c, ss, wallLine, 0, w0 + 1.5);
  east[0] = w0;
  const west = pair(c, ss, westLine, 1, 0);
  const E = 5, Wd = 6;
  const rows: V3[][] = [], info: { s: number; L: number; e: number; w: number }[] = [];
  const outerW: XZ[] = ss.map((s, i) => {
    if (i === 0) return wallLine.pt(e0);
    const q = r.section(s), p = westLine.pt(west[i], -2.0);
    const free = clamp(toWay(c, q.st.x, q.st.z, q.st.nx, q.st.nz, 16, 0.5), q.halves[1].o[SHORE] + 1, 14);
    const ray: XZ = [q.st.x + q.st.nx * free, q.st.z + q.st.nz * free];
    if (s < 8) { const h = wallLine.pt(e0); return [lerp(h[0], ray[0], s / 8), lerp(h[1], ray[1], s / 8)]; }
    return s < 26 ? ray : [lerp(ray[0], p[0], 0.5), lerp(ray[1], p[1], 0.5)];
  });
  for (let it = 0; it < 3; it++) for (let i = 1; i < n - 1; i++) outerW[i] = [(outerW[i - 1][0] + outerW[i][0] * 2 + outerW[i + 1][0]) / 4, (outerW[i - 1][1] + outerW[i][1] * 2 + outerW[i + 1][1]) / 4];
  const wallTop = (x: number, z: number, nx: number, nz: number) => c.grade(x - nx * 1.6, z - nz * 1.6) + 0.12;

  ss.forEach((s, i) => {
    const q = r.section(s), L = q.level, hL = q.halves[0].o[SHORE], hR = q.halves[1].o[SHORE];
    const pe = wallLine.pt(east[i]), pw = outerW[i];
    let a = across(q.st, -hL), b = across(q.st, hR), m: XZ = [q.st.x, q.st.z];
    if (i === 0) { a = wallLine.pt(mouth + 1.6); b = wallLine.pt(mouth - 1.6); m = wallLine.pt(mouth); }
    const fade = smooth(0, 14, r.len - s);
    const old = (x: number, z: number) => c.ground(x, z);
    const de = Math.hypot(pe[0] - a[0], pe[1] - a[1]), dw = Math.hypot(pw[0] - b[0], pw[1] - b[1]);
    const gw = c.grade(pw[0], pw[1]);
    const row: V3[] = [];
    const P = (u: XZ, v: XZ, d: number, D: number, y: (x: number, z: number) => number) => {
      const t = clamp(d / Math.max(D, 0.01), 0, 1), x = lerp(u[0], v[0], t), z = lerp(u[1], v[1], t);
      row.push([x, lerp(old(x, z), y(x, z), fade), z]);
    };
    const bump = (x: number, z: number) => (noise(x / 6, z / 6, 5) - 0.5) * 0.3;
    const footH = Math.min(1.3, 0.35 + de * 0.09);
    const eH = (d: number) => (x: number, z: number) => L + (d < 0.8 ? (d / 0.8) * 0.28 : 0.28 + (footH - 0.28) * ((d - 0.8) / Math.max(0.5, de - 0.8)) + bump(x, z) * smooth(0.8, 3, d));
    for (let j = E; j >= 1; j--) { const d = j === 1 ? Math.min(0.8, de * 0.3) : lerp(Math.min(0.8, de * 0.3), de, (j - 1) / (E - 1)); P(a, pe, d, de, eH(d)); }
    const depth = L - q.halves[0].y[0];
    P(a, pe, 0, de, () => L - 0.02);
    P(a, m, 0.6, 1, () => L - depth);
    P(m, b, 0, 1, () => L - depth);
    P(b, m, 0.6, 1, () => L - depth);
    P(b, pw, 0, dw, () => L - 0.02);
    const rise = Math.max(0.3, gw - L);
    const wH = (d: number) => (x: number, z: number) => {
      const t = d / dw, lipH = Math.min(0.3, rise * 0.4), d1 = Math.min(0.8, dw * 0.3);
      if (d <= d1) return L + (d / d1) * lipH;
      if (i === 0) return L + lipH + 0.5 * ((d - d1) / Math.max(0.1, dw - d1));
      const u = (d - d1) / Math.max(0.1, dw - d1);
      return L + lipH + (rise - lipH) * (u * u * (3 - 2 * u) * 0.6 + u * 0.4) + bump(x, z) * Math.sin(t * Math.PI);
    };
    for (let j = 1; j <= Wd; j++) {
      const d1 = Math.min(0.8, dw * 0.3), d = j === 1 ? d1 : lerp(d1, dw, (j - 1) / (Wd - 1));
      if (j === Wd && i > 0) row.push([pw[0], gw, pw[1]]); else P(b, pw, d, dw, wH(d));
    }
    rows.push(row);
    info.push({ s, L, e: de, w: dw });
  });
  laySheet(c, { rows, fin: (i, j) => (j >= E && j < E + 4 ? BED : j === E - 1 || j === E + 4 ? SHINGLE : j === E + 4 + Wd - 1 ? LAWN : MEADOW) }, { edge: { layer: 'tinted', tint: 0xb4b2a6, k: 1.05 }, trees: false });

  const end = east[n - 1];
  const path = wallLine.slice(e0, end);
  const st = stations(path, 2.5, 1, (x, z, nx, nz) => {
    const lo = c.ground(x + nx * 0.15, z + nz * 0.15);
    return [Math.min(lo, c.grade(x, z)) - 0.4, Math.max(wallTop(x, z, nx, nz), lo + 0.15)];
  });
  buildWall(c, st, mouth - e0, q0.level, 1.7, 1.7);
  if (closed) weir(c, rows[n - 1], E, r.water(r.len));
  dress(c, R, info.map((f, i) => ({ s: f.s, L: f.L, a: rows[i][E], b: rows[i][E + 4], e: rows[i][0], w: rows[i][rows[i].length - 1], m: rows[i][E + 2] })));
  c.trees((t) => {
    const p = wallLine.project(t.x, t.z), l = r.locate(t.x, t.z);
    if (p[1] < 2.5 || Math.abs(l.o) < 5) t.remove();
  });
}

function buildWall(c: Creek, st: WSt[], at: number, L: number, hw: number, H: number) {
  const base = st[0].s;
  const sample = (s: number): WSt => {
    let i = 0; while (i < st.length - 2 && st[i + 1].s - base < s) i++;
    const a = st[i], b = st[i + 1], t = clamp((s + base - a.s) / (b.s - a.s || 1), 0, 1);
    return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: lerp(a.nx, b.nx, t), nz: lerp(a.nz, b.nz, t), lo: lerp(a.lo, b.lo, t), hi: lerp(a.hi, b.hi, t), s: s + base };
  };
  for (let i = 0; i < st.length - 1; i += 10) {
    const piece = st.slice(i, i + 11);
    c.draw(piece[0].x, piece[0].z, (o) => retain(o, piece, STONE, rng(Math.round(piece[0].s * 10))));
  }
  const M = sample(at), A = sample(at - hw), B = sample(at + hw);
  const ul = Math.hypot(B.x - A.x, B.z - A.z), ux = (B.x - A.x) / ul, uz = (B.z - A.z) / ul, nx = -uz, nz = ux;
  const top = Math.min(L + H, M.hi - 0.6), lo = L - 0.6, D = 1.1, J = 0.35;
  const P = (u: number, d: number, y: number): V3 => [M.x + ux * u + nx * d, y, M.z + uz * u + nz * d];
  c.box(P(0, D / 2, 0)[0], lo, P(0, D / 2, 0)[2], 2 * (hw + J), top + 0.35 - lo, D, Math.atan2(nx, nz));
  c.draw(M.x, M.z, (o) => {
    const k = o.mid, X = [ux, 0, uz], Z = [nx, 0, nz], Y = [0, 1, 0], t = STONE.tint;
    k.paint(STONE.layer, STONE.tint, STONE.k * 0.97, 0.4);
    for (const sg of [-1, 1]) k.block(P(sg * (hw + J / 2), D / 2 - 0.05, (lo + top) / 2), X, Y, Z, J / 2, (top - lo) / 2, D / 2 + 0.05, 0, false);
    k.block(P(0, D / 2, top + 0.17), X, Y, Z, hw + J + 0.06, 0.17, D / 2 + 0.08, o.lod ? 0 : 0.03);
    k.paint(STONE.layer, t, 0.7, 0.5);
    const e = hw - 0.01;
    quadK(k, [P(-e, D, lo), P(-e, 0.05, lo), P(-e, 0.05, top), P(-e, D, top)], X, t, [0.45, 0.1, 0.1, 0.55]);
    quadK(k, [P(e, D, lo), P(e, 0.05, lo), P(e, 0.05, top), P(e, D, top)], [-ux, 0, -uz], t, [0.45, 0.1, 0.1, 0.55]);
    quadK(k, [P(-e, D, top - 0.01), P(e, D, top - 0.01), P(e, 0.05, top - 0.01), P(-e, 0.05, top - 0.01)], [0, -1, 0], t, [0.45, 0.45, 0.08, 0.08]);
    k.paint('matte', 0x0a0a0a, 0.4, 0);
    k.faceTo(P(-e, 0.08, lo), P(e, 0.08, lo), P(e, 0.08, top), P(-e, 0.08, top), nx, 0, nz);
    if (o.near) {
      const f = o.fine(M.x, M.z); f.paint('steel', 0x3a3a38, 1, 0.6);
      for (let u = -hw + 0.25; u < hw - 0.15; u += 0.25) bar(f, P(u, D - 0.3, L - 0.2), P(u, D - 0.3, top), 0.03);
    }
  });
  const rail: V3[] = [];
  const simp: WSt[] = [st[0]];
  for (let i = 0, a = 0; a < st.length - 1; a = i) {
    i = a + 1;
    const fits = (b: number) => {
      for (let m = a + 1; m < b; m++) {
        const A = st[a], B = st[b], q = st[m], t = (q.s - A.s) / (B.s - A.s);
        if (Math.hypot(q.x - lerp(A.x, B.x, t), q.z - lerp(A.z, B.z, t)) > 0.02 || Math.abs(q.hi - lerp(A.hi, B.hi, t)) > 0.04) return false;
      }
      return true;
    };
    while (i < st.length - 1 && st[i + 1].s - st[a].s < 10 && fits(i + 1)) i++;
    simp.push(st[i]);
  }
  for (const q of simp) rail.push(wpt(q, -0.25, q.hi) as V3);
  c.wall(rail, 1.07, 0.15, 'railing');
  for (let i = 0; i < rail.length - 1; i += 6) { const piece = rail.slice(i, i + 7); c.draw(piece[0][0], piece[0][2], (o) => railing(o, piece)); }
  for (const [q, nb] of [[st[0], st[1]], [st[st.length - 1], st[st.length - 2]]]) {
    const tx = q.x - nb.x, tz = q.z - nb.z;
    c.draw(q.x, q.z, (o) => {
      o.big.paint(STONE.layer, STONE.tint, STONE.k, 0.4);
      o.big.faceTo(wpt(q, 0, q.lo), wpt(q, -0.55, q.lo), wpt(q, -0.55, q.hi), wpt(q, 0, q.hi), tx, 0, tz);
    });
  }
  for (let i = 0; i < st.length - 1; i++) {
    const a = wpt(st[i], -0.28, st[i].lo) as V3, b = wpt(st[i + 1], -0.28, st[i + 1].lo) as V3;
    c.wall([a, b], Math.max(st[i].hi, st[i + 1].hi) - Math.max(a[1], b[1]) - 0.05, 0.5);
  }
}

interface Row { s: number; L: number; a: V3; b: V3; e: V3; w: V3; m: V3 }

function dress(c: Creek, R: Rnd, rows: Row[]) {
  const S = new Stones(c), M = new Meadow(c, 'meadow'), r = c.run;
  S.hero = 0.75;
  let seed = 100;
    const at = (s: number) => {
    const f = clamp((s / r.len) * (rows.length - 1), 0, rows.length - 1.001), i = Math.floor(f), t = f - i, A = rows[i], B = rows[i + 1];
    const mx = (k: 'a' | 'b' | 'e' | 'w' | 'm'): V3 => [lerp(A[k][0], B[k][0], t), lerp(A[k][1], B[k][1], t), lerp(A[k][2], B[k][2], t)];
    return { L: lerp(A.L, B.L, t), a: mx('a'), b: mx('b'), e: mx('e'), w: mx('w'), m: mx('m') };
  };
  const out = (p: V3, q: V3, d: number): [number, number, number] => { const D = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; return [p[0] + ((q[0] - p[0]) / D) * d, p[2] + ((q[2] - p[2]) / D) * d, D]; };
  const g = (x: number, z: number) => c.ground(x, z);
  const yawOf = (p: V3, q: V3) => Math.atan2(q[0] - p[0], q[2] - p[2]);

  for (const side of [0, 1]) {
    const pick = (f: ReturnType<typeof at>) => (side ? [f.b, f.w] : [f.a, f.e]);
    for (let s = 1.5; s < r.len - 1; s += 0.5 + R() * 0.7) {
      const f = at(s), [p, q] = pick(f), [x, z] = out(p, q, -0.8 + R() * 0.8);
      S.cobble(x, Math.max(g(x, z), f.L - 0.12), z, 0.07 + R() * 0.14, seed++, f.L);
    }
    for (let s = 5 + R() * 2; s < r.len - 3;) {
      const n = 3 + Math.floor(R() * 6), big = 0.42 + R() * 0.25, reach = R() * 0.5;
      for (let k = 0; k < n && s < r.len - 2; k++) {
        const mid = Math.sin(((k + 0.5) / n) * Math.PI), a = 0.25 + big * (0.35 + 0.65 * mid) * (0.6 + R() * 0.5);
        const f = at(s + a), [p, q] = pick(f), d = -0.35 + reach + R() * 0.6, [x, z, D] = out(p, q, d);
        s += a * 1.5 + R() * 0.2;
        const show = 0.1 + a * (0.4 + R() * 0.35);
        S.block(x, Math.max(g(x, z), f.L), z, a, show, a * (0.6 + R() * 0.3), yawOf(p, q) + (R() - 0.5) * 2.4, seed++, f.L, show > 0.6);
        if (R() < 0.55) {
          const a2 = a * (0.5 + R() * 0.4), [x2, z2] = out(p, q, d + a * 1.3 + R() * 0.5);
          if (D > d + 2) S.block(x2, g(x2, z2), z2, a2, 0.1 + a2 * 0.5, a2 * 0.75, R() * 3, seed++);
        }
        if (R() < 0.2) { const [x3, z3] = out(p, q, -0.9 - R() * 0.6); S.block(x3, f.L, z3, 0.3 + R() * 0.2, 0.12 + R() * 0.15, 0.28, R() * 3, seed++, f.L); }
      }
      s += 0.8 + R() * 2.6;
    }
    const gap = 1.0 / Math.min(1.15, c.scale);
    for (let s = 1.2; s < r.len - 1.5; s += gap) {
      const f = at(s + R() * gap * 0.6), [p, q] = pick(f), D = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const edge = side ? (s < 20 ? 0.8 : 1.6 + noise(s / 8, 2, 21) * 1.8) : 0.5;
      for (let d = 0.8 + R() * 0.5; d < D - edge; d += gap * (0.8 + R() * 0.5)) {
        const [x, z] = out(p, q, d);
        if (c.onWay(x, z, 0.8)) continue;
        const near = side ? smooth(0, 3, D - d - edge) : 1;
        M.add(x + (R() - 0.5) * 0.5, z + (R() - 0.5) * 0.5, d < 2 + noise(s / 6, side, 22) * 2 ? 1 : 0, 0.6 + 0.4 * near, -0.08);
      }
    }
  }
  const bars: V3[][][] = [];
  [[4, 9, 0], [24, 8, 1], [40, 10, 0], [55, 7, 1], [74, 10, 0], [92, 8, 1]].forEach(([s0, len, side]) => {
    if (s0 + len > r.len - 6) return;
    const rowsB: V3[][] = [];
    const edge = (t: number, u: number): V3 => {
      const f = at(s0 + t * len), w = Math.sin(t * Math.PI) ** 0.8 * 0.5, [p, q] = side ? [f.b, f.a] : [f.a, f.b], e = lerp(-0.08, w, u);
      return [lerp(p[0], q[0], e), f.L + (u < 0.5 ? 0.07 : u < 1 ? 0.04 : -0.08), lerp(p[2], q[2], e)];
    };
    for (let i = 0; i <= 8; i++) rowsB.push([edge(i / 8, 0), edge(i / 8, 0.6), edge(i / 8, 1)]);
    bars.push(rowsB);
    footing(c, rowsB);
    for (let k = 0; k < 110; k++) { const [x, y, z] = edge(0.08 + R() * 0.84, 0.15 + R() * 0.95); S.cobble(x, y - 0.01, z, 0.05 + R() ** 2 * 0.12, seed++, y - 0.08); }
  });
  for (const b of bars) c.draw(b[4][0][0], b[4][0][2], (o) => {
    if (o.lod) return;
    const m = surface(o, GRAVEL, b[0][0][0], b[0][0][2]);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { const q = [b[i][j], b[i + 1][j], b[i + 1][j + 1], b[i][j + 1]]; quad(m, q, [0, 1, 0], q.map((p) => [p[0], p[2]])); }
  });
  for (const [s, side, d] of [[38, 0, 5], [70, 0, 4.5], [16, 1, 7], [52, 1, 4.5]]) {
    const f = at(s), [p, q] = side ? [f.b, f.w] : [f.a, f.e], [x, z, D] = out(p, q, d);
    if (D > d + 2) c.tree(x, z, { species: side ? 'maple' : 'cypress', height: 8 + R() * 2 });
  }
  for (const s0 of RIFFLES) for (let k = 0; k < 16; k++) {
    const f = at(s0 + (R() - 0.5) * 3), t = R(), x = lerp(f.a[0], f.b[0], t), z = lerp(f.a[2], f.b[2], t);
    const L = f.L, big = k < 5;
    S.cobble(x, L - 0.04, z, big ? 0.32 + R() * 0.15 : 0.14 + R() * 0.12, seed++, L);
  }
  for (const side of [0, 1]) for (let k = 0; k < 4; k++) {
    const f = at(1.2 + k * 1.1), [p, q] = side ? [f.b, f.w] : [f.a, f.e], [x, z] = out(p, q, 0.5);
    S.block(x, Math.max(g(x, z), f.L), z, 0.6, 0.45 + R() * 0.25, 0.45, yawOf(p, q), seed++, f.L, true);
  }
  S.done(); M.done();
}

function weir(c: Creek, row: V3[], E: number, L: number) {
  const S = new Stones(c), R = c.rng('weir'), a = row[E], b = row[E + 4], D = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const ux = (b[0] - a[0]) / D, uz = (b[2] - a[2]) / D, yaw = Math.atan2(-uz, ux);
  let seed = 9000;
  for (const o of [-0.4, 0.7]) for (let d = -1.4 + R(); d < D + 1.6;) {
    const t = clamp(d / D, 0, 1), bow = o + Math.sin(t * Math.PI) * 1.3 + (R() - 0.5) * 0.7, a2 = 0.35 + R() * 0.5;
    const x = a[0] + ux * d - uz * bow, z = a[2] + uz * d + ux * bow;
    S.block(x, Math.max(L, c.ground(x, z)), z, a2, 0.15 + a2 * (0.4 + R() * 0.4), a2 * 0.8, yaw + (R() - 0.5) * 2, seed++, L, a2 > 0.7);
    d += a2 * 1.6;
  }
  for (let k = 0; k < 14; k++) { const d = R() * D, o = 0.8 + R() * 1.2; S.cobble(a[0] + ux * d - uz * o, L - 0.05, a[2] + uz * d + ux * o, 0.15 + R() * 0.2, seed++, L); }
  S.done();
}
