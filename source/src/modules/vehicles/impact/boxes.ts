export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Slab {
  x: number; z: number;
  fx: number; fz: number;
  hw: number; hl: number;
}

export interface Moving extends Slab { mass: number; vx: number; vz: number; spin: number }

export interface Meeting { x: number; z: number; nx: number; nz: number }

export interface Exchange {
  closing: number;
  ax: number; az: number; aspin: number;
  bx: number; bz: number; bspin: number;
}

const reachOf = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(-s.fz * ax + s.fx * az);
const twist = (rx: number, rz: number, ix: number, iz: number) => rz * ix - rx * iz;

const ORDER = [1, 1, 1, -1, -1, -1, -1, 1];

function span(s: Slab, o: Slab, nx: number, nz: number, on: number, way: number, slack: number) {
  let lo = Infinity, hi = -Infinity, pn = 0, pt = 0;
  for (let i = 0; i <= 4; i++) {
    const a = ORDER[(i % 4) * 2] * s.hl, c = ORDER[(i % 4) * 2 + 1] * s.hw;
    const x = s.x - o.x + s.fx * a - s.fz * c, z = s.z - o.z + s.fz * a + s.fx * c;
    const n = (x * nx + z * nz - on) * way - slack, t = z * nx - x * nz;
    if (n <= 0) { lo = Math.min(lo, t); hi = Math.max(hi, t); }
    if (i && pn * n < 0) { const m = pt + ((t - pt) * pn) / (pn - n); lo = Math.min(lo, m); hi = Math.max(hi, m); }
    pn = n; pt = t;
  }
  return [lo, hi];
}

export function meet(a: Slab, b: Slab, pvx: number, pvz: number, trust = 0.6): Meeting {
  const dx = a.x - b.x, dz = a.z - b.z, pl = Math.hypot(pvx, pvz) || 1;
  let best = Infinity, nx = 1, nz = 0, depth = 0;
  for (let i = 0; i < 4; i++) {
    const s = i < 2 ? a : b;
    let ux = i % 2 ? -s.fz : s.fx, uz = i % 2 ? s.fx : s.fz;
    let d = dx * ux + dz * uz;
    if (d < 0) { d = -d; ux = -ux; uz = -uz; }
    const over = reachOf(a, ux, uz) + reachOf(b, ux, uz) - d;
    const score = over - (trust * (ux * pvx + uz * pvz)) / pl;
    if (score < best) { best = score; nx = ux; nz = uz; depth = Math.max(0, over); }
  }
  const on = reachOf(b, nx, nz) - depth / 2, slack = depth / 2 + 0.1;
  const A = span(a, b, nx, nz, on, 1, slack), B = span(b, b, nx, nz, on, -1, slack);
  let lo = Math.max(A[0], B[0]), hi = Math.min(A[1], B[1]);
  if (!Number.isFinite(lo + hi)) {
    const tx = -nz, tz = nx, ra = reachOf(a, tx, tz), rb = reachOf(b, tx, tz), off = dx * tx + dz * tz;
    lo = Math.max(off - ra, -rb); hi = Math.min(off + ra, rb);
  }
  const mid = (lo + hi) / 2;
  return { x: b.x + nx * on - nz * mid, z: b.z + nz * on + nx * mid, nx, nz };
}

const inertia = (m: Moving) => ((m.mass / 3) * (m.hw * m.hw + m.hl * m.hl)) * 1.15;

export function exchange(a: Moving, b: Moving, c: Meeting): Exchange {
  const { nx, nz } = c, Ia = inertia(a), Ib = inertia(b);
  const rax = c.x - a.x, raz = c.z - a.z, rbx = c.x - b.x, rbz = c.z - b.z;
  const rvx = a.vx + a.spin * raz - (b.vx + b.spin * rbz), rvz = a.vz - a.spin * rax - (b.vz - b.spin * rbx);
  const closing = Math.max(0, -(rvx * nx + rvz * nz));
  const ka = twist(rax, raz, nx, nz), kb = twist(rbx, rbz, nx, nz);
  const k = 1 / a.mass + 1 / b.mass + (ka * ka) / Ia + (kb * kb) / Ib;
  const J = (1.05 * closing) / k;
  const tx = -nz, tz = nx, slide = rvx * tx + rvz * tz, F = clamp(-slide / (1 / a.mass + 1 / b.mass), -0.4 * J, 0.4 * J);
  const ix = nx * J + tx * F, iz = nz * J + tz * F;
  return { closing, ax: ix / a.mass, az: iz / a.mass, aspin: twist(rax, raz, ix, iz) / Ia, bx: -ix / b.mass, bz: -iz / b.mass, bspin: -twist(rbx, rbz, ix, iz) / Ib };
}

export function local(s: Slab, x: number, z: number, nx: number, nz: number) {
  const dx = x - s.x, dz = z - s.z, rx = -s.fz, rz = s.fx;
  return { x: clamp(dx * rx + dz * rz, -s.hw, s.hw), z: clamp(-(dx * s.fx + dz * s.fz), -s.hl, s.hl), nx: nx * rx + nz * rz, nz: -(nx * s.fx + nz * s.fz) };
}

export function swing(m: Moving, spin: number, nx: number, nz: number, driven: boolean) {
  if (driven) return clamp(spin * 0.6, -1.1, 1.1);
  const along = Math.abs(m.fx * nx + m.fz * nz);
  return clamp(spin * (1.1 + 0.7 * along), -3.2, 3.2);
}

export function face(s: { w: number; l: number }, dx: number, dz: number, at?: { x: number; z: number }) {
  const hw = s.w / 2, hl = s.l / 2, l = Math.hypot(dx, dz) || 1, nx = dx / l, nz = dz / l;
  let x: number, z: number;
  if (at) { x = clamp(at.x, -hw, hw); z = clamp(at.z, -hl, hl); }
  else { const k = Math.min(hw / (Math.abs(nx) || 1e-6), hl / (Math.abs(nz) || 1e-6)); x = nx * k; z = nz * k; }
  const edge = at ? clamp(Math.abs(z) / hl - Math.abs(x) / hw, -0.3, 0.3) : 0;
  return Math.abs(nz) - Math.abs(nx) + edge >= 0 ? { x, z, nx: 0, nz: Math.sign(z || nz) || -1 } : { x, z, nx: Math.sign(x || nx) || 1, nz: 0 };
}
