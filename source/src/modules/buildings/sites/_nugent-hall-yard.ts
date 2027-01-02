import { edgesOf } from '../poly.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { SURF, at, edgeAB, material, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';
import { dim, hash, surf, type Hall } from './_nugent-hall-kit.ts';

const FASCIA = surf(0xcfc6b4, SURF.dressed), JOINT = surf(0xa9a190, SURF.dressed);
const CAP = surf(0xeeefec), SOFFIT = surf(0xdcd8d0), DECK = surf(0xc9ccd0, SURF.membrane);
const COLUMN = surf(0xe8e6e0), LAMP = surf(0xfff0d8, SURF.lamp), RIM = surf(0x8d9396);
const CONCRETE = surf(0xbdb8ae, SURF.concrete), GALV = surf(0x9a9ea0, SURF.metal), GUARD = surf(0x8e9396), MESH = surf(0x7c8184);
let RUST = surf(0x7c4630, SURF.panel_ribbed);

export function downlight(m: MeshBuf, x: number, y: number, z: number, n = 10) {
  const disc = (r: number, d: number) => m.faceTo(Array.from({ length: n }, (_, i): P3 => [x + Math.cos((i / n) * 6.2832) * r, y - d, z + Math.sin((i / n) * 6.2832) * r]), 0, -1, 0);
  if (n > 6) { m.paint(RIM); disc(0.19, 0.015); }
  m.paint(LAMP); disc(n > 6 ? 0.14 : 0.2, 0.03);
}

export function column(m: MeshBuf, x: number, z: number, y0: number, y1: number, lod: number, r = 0.19, fine = false) {
  m.paint(COLUMN).cyl(x, y0, z, r, r, y1 - y0, lod ? 6 : fine ? 20 : 12, false);
}

export function canopy(k: MassSite, ring: XZ[], y0: number, y1: number, open: (e: Edge) => boolean, lights: XZ[]) {
  const m = k.m;
  m.paint(SOFFIT).cap([ring], y0, true);
  m.paint(DECK).cap([ring], y1);
  const lip = y1 - 0.24;
  for (const e of edgesOf(ring)) {
    if (!open(e)) continue;
    m.paint(FASCIA).wall(e, 0, e.len, y0, lip, 0, y0);
    m.paint(CAP).wall(e, 0, e.len, lip, y1, 0, y1);
    if (k.lod < 2) m.faceTo([at(e, 0, y1 + 0.03), at(e, e.len, y1 + 0.03), at(e, e.len, y1 + 0.03, -0.3), at(e, 0, y1 + 0.03, -0.3)], 0, 1, 0);
    if (!k.close) continue;
    const c = Math.round(e.len / 2.4);
    m.paint(JOINT);
    for (let j = 1; j < c; j++) { const s = (e.len * j) / c; m.wall(e, s - 0.012, s + 0.012, y0 + 0.02, lip - 0.02, 0, 0, 0.012); }
  }
  if (k.lod < 2) for (const [x, z] of lights) downlight(m, x, y0, z, k.close ? 10 : 6);
}

function run(m: MeshBuf, path: XZ[], y0: number, y1: number, t: number, s: Surf) {
  m.paint(s);
  const n = path.length, dir = (i: number): XZ => { const dx = path[i + 1][0] - path[i][0], dz = path[i + 1][1] - path[i][1], l = Math.hypot(dx, dz); return [dx / l, dz / l]; };
  const side = (k: number) => path.map((p, i): XZ => {
    const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i)), mx = -(a[1] + b[1]), mz = a[0] + b[0], l = Math.hypot(mx, mz);
    const w = (k * t) / 2 / ((mx * -a[1] + mz * a[0]) / l) / l;
    return [p[0] + mx * w, p[1] + mz * w];
  });
  const A = side(1), B = side(-1), P = (p: XZ, y: number): P3 => [p[0], y, p[1]];
  const wall = (p: XZ, q: XZ, nx: number, nz: number) => m.faceTo([P(p, y0), P(q, y0), P(q, y1), P(p, y1)], nx, 0, nz);
  for (let i = 0; i < n - 1; i++) {
    const [dx, dz] = dir(i);
    wall(A[i], A[i + 1], -dz, dx); wall(B[i], B[i + 1], dz, -dx);
    m.faceTo([P(A[i], y1), P(A[i + 1], y1), P(B[i + 1], y1), P(B[i], y1)], 0, 1, 0);
  }
  const a = dir(0), b = dir(n - 2);
  wall(A[0], B[0], -a[0], -a[1]); wall(B[n - 1], A[n - 1], b[0], b[1]);
}

function screen(k: MassSite, a: XZ, b: XZ, y0: number, y1: number) {
  const m = k.m, e = edgeAB(a, b);
  const slab = (s0: number, s1: number, lo: number, hi: number, t: number, s: Surf) => {
    const p = at(e, (s0 + s1) / 2, 0);
    m.paint(s).box(p[0], lo, p[2], s1 - s0, hi - lo, t, e.tx, e.tz);
  };
  if (k.lod) { slab(0, e.len, y0, y1, 0.06, RUST); return; }
  slab(0.04, e.len - 0.04, y0 + 0.1, y1 - 0.05, 0.04, RUST);
  slab(0, e.len, y1 - 0.05, y1, 0.07, GALV);
  slab(0, e.len, y0 + 0.05, y0 + 0.1, 0.07, GALV);
  const n = Math.max(1, Math.round(e.len / 3));
  for (let i = 0; i <= n; i++) {
    const s = Math.min(e.len - 0.05, Math.max(0.05, (e.len * i) / n));
    slab(s - 0.05, s + 0.05, y0 - 0.4, y1, 0.1, GALV);
  }
  if (!k.close) return;
  slab(e.len / 2 - 0.22, e.len / 2 + 0.22, y0 + 1.0, y0 + 1.16, 0.13, GALV);
}

function bank(m: MeshBuf, path: XZ[], top: number[], y0: number, t: number, s: Surf) {
  m.paint(s);
  for (let i = 0; i < path.length - 1; i++) {
    const e = edgeAB(path[i], path[i + 1]), h = t / 2, a = top[i], b = top[i + 1];
    const s0 = i ? -h * 0.5 : 0, s1 = e.len + (i < path.length - 2 ? h * 0.5 : 0);
    for (const d of [1, -1]) m.faceTo([at(e, s0, y0, d * h), at(e, s1, y0, d * h), at(e, s1, b, d * h), at(e, s0, a, d * h)], e.nx * d, 0, e.nz * d);
    m.faceTo([at(e, s0, a, h), at(e, s1, b, h), at(e, s1, b, -h), at(e, s0, a, -h)], 0, 1, 0);
    m.faceTo([at(e, s0, y0, -h), at(e, s0, y0, h), at(e, s0, a, h), at(e, s0, a, -h)], -e.tx, 0, -e.tz);
    m.faceTo([at(e, s1, y0, -h), at(e, s1, y0, h), at(e, s1, b, h), at(e, s1, b, -h)], e.tx, 0, e.tz);
  }
}

function guard(k: MassSite, path: P3[]) {
  craft.guard(k, path, { kind: 'mesh', h: 1.05, pitch: 1.8, gap: 0.16, surf: GUARD, infill: MESH, solid: false });
}

const PITCH = 0.8;
type Rack = [number, number, number, number, number];
function hoops(k: MassSite, [x, z, ux, uz, n]: Rack, gy: (x: number, z: number) => number) {
  const m = k.m, w = 0.36, H = 0.95, r = 0.03;
  m.paint(HOOP);
  const shape: [number, number][] = k.close ? [[-w, -0.1], [-w, H - 0.12], [-w + 0.1, H], [w - 0.1, H], [w, H - 0.12], [w, -0.1]] : [[-w, -0.1], [-w, H], [w, H], [w, -0.1]];
  for (let i = 0; i < n; i++) {
    const cx = x + ux * i * PITCH, cz = z + uz * i * PITCH, y = gy(cx, cz);
    const P = (u: number, v: number, o: number): P3 => [cx + uz * u + ux * o, y + v, cz - ux * u + uz * o];
    for (let j = 0; j < shape.length - 1; j++) {
      const [u0, v0] = shape[j], [u1, v1] = shape[j + 1], l = Math.hypot(u1 - u0, v1 - v0), du = (-(v1 - v0) / l) * r, dv = ((u1 - u0) / l) * r;
      for (const d of [1, -1]) {
        m.faceTo([P(u0 - du, v0 - dv, d * r), P(u0 + du, v0 + dv, d * r), P(u1 + du, v1 + dv, d * r), P(u1 - du, v1 - dv, d * r)], ux * d, 0, uz * d);
        if (k.close || j === 1) m.faceTo([P(u0 + d * du, v0 + d * dv, -r), P(u0 + d * du, v0 + d * dv, r), P(u1 + d * du, v1 + d * dv, r), P(u1 + d * du, v1 + d * dv, -r)], d * du * uz, d * dv, -d * du * ux);
      }
    }
  }
}

const FRAMES = [0xb8352c, 0x2f6fb0, 0x3d8a55, 0xd8d4c8, 0x30343a, 0xe07a2a, 0x9aa0a6, 0xd9b23a].map((c) => surf(c)), TYRE = surf(0x1c1d1f);
function bike(k: MassSite, x: number, y: number, z: number, ux: number, uz: number, seed: number) {
  const m = k.m, dir = hash(seed, 3) < 0.5 ? 1 : -1, n = k.close ? 12 : 7, t = k.close ? 0.024 : 0.04;
  const ax = ux * dir, az = uz * dir;
  const V = (u: number, v: number, s: number) => { const o = s * 0.01 + v * 0.08; return m.v(x + ax * u - uz * o, y + v, z + az * u + ux * o, -uz * s, 0, ux * s, u, v); };
  const tube = (a: [number, number], b: [number, number]) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (-(b[1] - a[1]) / l) * t, dv = ((b[0] - a[0]) / l) * t;
    for (const s of [1, -1]) {
      const p = V(a[0] - du, a[1] - dv, s), q = V(b[0] - du, b[1] - dv, s), r = V(b[0] + du, b[1] + dv, s), w = V(a[0] + du, a[1] + dv, s);
      if (s * dir > 0) m.q(p, q, r, w); else m.q(p, w, r, q);
    }
  };
  const across = (u: number, v: number, len: number, wide: number) => m.box(x + ax * u - uz * v * 0.08, y + v, z + az * u + ux * v * 0.08, len, 0.045, wide, ux, uz);
  m.paint(TYRE);
  for (const c of [-0.52, 0.52]) for (let i = 0; i < n; i++) {
    const at = (j: number): [number, number] => [c + Math.cos((j / n) * 6.2832) * 0.32, 0.34 + Math.sin((j / n) * 6.2832) * 0.32];
    tube(at(i), at(i + 1));
  }
  across(-0.22, 0.93, 0.24, 0.12); across(0.36, 0.97, 0.04, 0.52);
  m.paint(FRAMES[Math.floor(hash(seed, 7) * FRAMES.length)]);
  const A: [number, number] = [-0.52, 0.34], B: [number, number] = [-0.05, 0.3], C: [number, number] = [-0.2, 0.82], D: [number, number] = [0.36, 0.8], E: [number, number] = [0.52, 0.34];
  for (const [p, q] of [[A, B], [A, C], [B, C], [C, D], [B, D], [E, [0.36, 0.98]], [C, [-0.23, 0.94]]] as [number, number][][]) tube(p, q);
}

export const LIFT = 0.05;
const SLAB = surf(0xb9b3a8, SURF.concrete), SLAB_J = surf(0x6e6a63, SURF.concrete), SOIL = surf(0x5a4636, SURF.gravel), HOOP = surf(0x2a2c2e);
const PAVE = { x0: -825.9, x1: -803.8, z0: 412.2, z1: 423.0, cx: -822.4, w: 1.6, d: 1.5 };
const BED = { x0: -816.4, x1: -804.6, z0: 414.4, z1: 417.9 };

function paving(H: Hall) {
  const gy = (x: number, z: number) => H.city.groundY(x, z) + LIFT;
  const P = (x: number, z: number, up = 0): P3 => [x, gy(x, z) + up, z];
  const xs = [PAVE.x0, BED.x0, BED.x1, PAVE.x1], zs = [PAVE.z0 - 0.1, BED.z0, BED.z1, PAVE.z1];
  for (let i = -4; i < 12; i++) { const x = PAVE.cx + (i + 0.5) * PAVE.w; if (x > PAVE.x0 + 0.3 && x < PAVE.x1 - 0.3 && Math.min(Math.abs(x - BED.x0), Math.abs(x - BED.x1)) > 0.3) xs.push(x); }
  for (const z of [416.15, 419.6, 421.3]) zs.push(z);
  xs.sort((a, b) => a - b); zs.sort((a, b) => a - b);
  const cells: { q: P3[]; c: Surf }[] = [], under: P3[][] = [];
  const quad = (a: number, b: number, c: number, d: number, up = 0) => [P(a, c, up), P(a, d, up), P(b, d, up), P(b, c, up)];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const a = xs[i - 1], b = xs[i], c = zs[j - 1], d = zs[j];
    if (a >= BED.x0 && b <= BED.x1 && c >= BED.z0 && d <= BED.z1) continue;
    under.push(quad(a, b, c, d));
    cells.push({ q: quad(a + 0.012, b - 0.012, c + 0.012, d - 0.012, 0.012), c: dim(SLAB, 0.95 + 0.08 * hash(i, j)) });
  }
  const floor = under.slice();
  const edge = (a: XZ, b: XZ, dx: number, dz: number) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3);
    for (let i = 0; i < n; i++) {
      const p = (t: number): XZ => [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n], u = p(i), v = p(i + 1);
      under.push([P(...u), P(...v), P(v[0] + dx, v[1] + dz, -0.12), P(u[0] + dx, u[1] + dz, -0.12)]);
    }
  };
  edge([PAVE.x0, PAVE.z1], [PAVE.x1, PAVE.z1], 0, 0.3); edge([PAVE.x1, PAVE.z0], [PAVE.x1, PAVE.z1], 0.3, 0); edge([PAVE.x0, 416.8], [PAVE.x0, PAVE.z1], -0.3, 0);
  edge([BED.x0, BED.z0], [BED.x1, BED.z0], 0, 0.05); edge([BED.x0, BED.z1], [BED.x1, BED.z1], 0, -0.05);
  edge([BED.x0, BED.z0], [BED.x0, BED.z1], 0.05, 0); edge([BED.x1, BED.z0], [BED.x1, BED.z1], -0.05, 0);
  H.on(H.index(0), ({ k }) => {
    if (k.lod) return;
    k.m.paint(k.close ? SLAB_J : SLAB);
    for (const q of under) k.m.faceTo(q, 0, 1, 0);
    if (k.close) for (const { q, c } of cells) { k.m.paint(c); k.m.faceTo(q, 0, 1, 0); }
  });
  H.solid(H.index(0), (k) => { for (const q of floor) k.m.faceTo(q, 0, 1, 0); });
}

const NORTH: XZ[] = [[-873.0, 400.5], [-870.0, 400.5], [-865.6, 400.5]];
const NORTH_SIDE: XZ[] = [[-873.0, 400.5], [-872.6, 398.5], [-872.0, 395.0]];
const NORTH_END: XZ[] = [[-872.0, 395.0], [-865.8, 395.0]];
const SOIL_Y = 4.6;
const DOCK: XZ[] = [[-874.4, 413.6], [-865.5, 411.6], [-865.5, 413.4], [-874.15, 415.2]];
const GATE: [XZ, XZ] = [[-874.0, 415.4], [-873.2, 420.8]];
const END_WALL: XZ[] = [[-873.3, 420.9], [-869.5, 424.4], [-865.4, 424.6]];
const SEATS: XZ[][] = [
  [[-808.8, 423.65], [-799.5, 423.55]],
  [[-826.65, 430.0], [-826.85, 436.0], [-826.6, 438.4]],
];
const RACKS: Rack[] = [[-846.6, 423.4, 0, 1, 34], [-836.8, 445.0, 0.707, -0.707, 12]];
const PARKED: XZ[] = [[-782.9, 413.4], [-781.1, 413.4], [-779.3, 413.4], [-782.0, 415.8], [-780.2, 415.8], [-782.9, 418.2], [-780.2, 418.2], [-779.3, 418.2]];

export function yard(H: Hall) {
  RUST = material('metal_seam_wall', '#6f3d2a', RUST);
  paving(H);
  const i = H.index(0), B = H.base;
  const gy = (x: number, z: number) => H.city.groundY(x, z);
  const foot = gy(...GATE[1]), head = gy(...GATE[0]) + 2.6;
  const high = SOIL_Y + 0.12, dock = B + 0.75;
  const banks: [XZ[], number[], number][] = [
    [NORTH, [gy(...NORTH[0]) + 0.35, high, high], 0.35],
    [NORTH_SIDE, [gy(...NORTH[0]) + 0.35, high, high - 0.5], 0.35],
    [NORTH_END, [high - 0.5, high], 0.35],
  ];
  const walls: [XZ[], number, number][] = [
    [END_WALL, head + 0.15, 0.4],
    ...SEATS.map((p): [XZ[], number, number] => [p, Math.max(...p.map((q) => gy(...q))) + 0.45, 0.4]),
  ];
  const soil: P3[] = [[-872.6, SOIL_Y, 398.5], [-872.0, high - 0.62, 395.0], [-865.8, SOIL_Y, 395.0], [-865.8, SOIL_Y, 400.5], [-870.0, SOIL_Y, 400.5]];
  const wedge: P3[] = [[-873.0, banks[0][1][0] - 0.12, 400.5], soil[0], soil[4]];
  const rail = (b: number, from: number) => banks[b][0].slice(from).map(([x, z], j): P3 => [x, banks[b][1][j + from], z]);
  const [d0, d1, , d3] = DOCK, inset = (p: XZ, dx: number, dz: number): P3 => [p[0] + dx, dock, p[1] + dz];
  const guards = [rail(0, 1), rail(1, 1), [inset(d3, 0.15, -0.1), inset(d0, 0.15, 0.15), inset(d1, -0.2, 0.15)]];
  const cx = DOCK.reduce((s, p) => s + p[0], 0) / 4, cz = DOCK.reduce((s, p) => s + p[1], 0) / 4;
  const platform = (m: MeshBuf) => {
    m.paint(CONCRETE);
    m.faceTo(DOCK.map(([x, z]): P3 => [x, dock, z]), 0, 1, 0);
    DOCK.forEach((p, j) => {
      const q = DOCK[(j + 1) % 4];
      m.faceTo([[p[0], B - 1.5, p[1]], [q[0], B - 1.5, q[1]], [q[0], dock, q[1]], [p[0], dock, p[1]]], (p[0] + q[0]) / 2 - cx, 0, (p[1] + q[1]) / 2 - cz);
    });
  };
  H.on(i, ({ k }) => {
    if (k.lod > 1) return;
    for (const [p, t, w] of walls) {
      run(k.m, p, B - 1.5, t, w, CONCRETE);
      if (k.close) run(k.m, p, t, t + 0.06, w + 0.05, dim(CONCRETE, 1.08));
    }
    for (const [p, t, w] of banks) bank(k.m, p, t, B - 1.5, w, CONCRETE);
    platform(k.m);
    k.m.paint(SOIL).faceTo(soil, 0, 1, 0); k.m.faceTo(wedge, 0, 1, 0);
    screen(k, GATE[0], GATE[1], foot, head);
    for (const r of guards) guard(k, r);
    if (k.lod) return;
    RACKS.forEach((R, r) => {
      hoops(k, R, gy);
      const [x, z, ux, uz, n] = R;
      for (let j = 0; j < n; j++) if (hash(j * 1.3, r + 5) < (r ? 0.6 : 0.3)) {
        const s = j * PITCH + 0.2, bx = x + ux * s, bz = z + uz * s;
        bike(k, bx, gy(bx, bz), bz, uz, -ux, j + r * 50);
      }
    });
    PARKED.forEach(([x, z], j) => bike(k, x, gy(x, z), z, 0, 1, 200 + j));
  });
  H.solid(i, (k) => {
    for (const [p, t, w] of walls) run(k.m, p, B - 1.5, t, w, CONCRETE);
    for (const [p, t, w] of banks) bank(k.m, p, t, B - 1.5, w, CONCRETE);
    platform(k.m);
    run(k.m, GATE, B - 1.5, head, 0.1, CONCRETE);
    for (const [x, z, ux, uz, n] of RACKS) { const l = (n - 1) * PITCH; k.m.box(x + (ux * l) / 2, B - 0.5, z + (uz * l) / 2, l, 1.4, 0.6, ux, uz); }
  });
}
