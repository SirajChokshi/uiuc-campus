
import { SURF, edgeAB, mixc, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

type P3 = [number, number, number];
const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const FASCIA = S(0xdedfdc), DECK = S(0x45484d, SURF.membrane), POST = S(0xd8d8d4);
const LOT = S(0x9a9891, SURF.concrete), PATIO = S(0xa6a49d, SURF.concrete), LINE = S(0xdcdad0);
const SCREEN = S(0x55585e), RAIL = S(0x3a3d42), KERB = S(0x9c9a94, SURF.concrete), LAMP = S(0xf2e6cc, SURF.lamp);
const WALL = S(0xc2c2be, SURF.block), SHADE = S(0x3b3b3a, SURF.concrete), UNDER = S(0x4a4a48), PANE = S(0x26343a, SURF.glass), SOIL = S(0x4a3b2e, SURF.gravel);
const LINK = S(0x34373e, SURF.siding), ROOF = S(0xb7b8b5, SURF.membrane), LEAVES = [0x4c6a32, 0x5c7a3a, 0x6a7a40];

const ZW = -936.4, ZB = -934.0, ZA = -929.7;
const LO = 2.72, HI = 3.22;

const box = (k: MassSite, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, open = 1) =>
  k.m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);
const flat = (k: MassSite, x0: number, x1: number, z0: number, z1: number, y: number, up: number) =>
  k.m.faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);

const pave = (k: MassSite, x: number, z: number) => k.groundY(x, z) + 0.035 + 0.045 * Math.min(1, Math.max(0, (ZA - z) / 1.5));

function slab(k: MassSite, x0: number, x1: number, z0: number, z1: number, edges: string, up = 0) {
  const step = k.lod ? 6 : 2;
  const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
  const p = (i: number, j: number): P3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x, pave(k, x, z) + up, z]; };
  const skirt = (a: P3, b: P3, dx: number, dz: number) => k.m.faceTo([a, b, [b[0], b[1] - 0.6, b[2]], [a[0], a[1] - 0.6, a[2]]], dx, 0, dz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], 0, 1, 0);
  if (k.lod) return;
  for (let i = 0; i < nx; i++) {
    if (edges.includes('N')) skirt(p(i, 0), p(i + 1, 0), 0, -1);
    if (edges.includes('S')) skirt(p(i, nz), p(i + 1, nz), 0, 1);
  }
  for (let j = 0; j < nz; j++) {
    if (edges.includes('W')) skirt(p(0, j), p(0, j + 1), -1, 0);
    if (edges.includes('E')) skirt(p(nx, j), p(nx, j + 1), 1, 0);
  }
}

function stripe(k: MassSite, x: number, z0: number, z1: number) {
  const n = 3, h = (a: number, z: number): P3 => [a, pave(k, a, z) + 0.025, z];
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
    k.m.faceTo([h(x - 0.06, a), h(x + 0.06, a), h(x + 0.06, b), h(x - 0.06, b)], 0, 1, 0);
  }
}

const face = (k: MassSite, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, nx: number, nz: number) =>
  k.m.faceTo([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], nx, 0, nz);

function post(k: MassSite, x: number, z: number) {
  const y0 = k.groundY(x, z) - 0.4, y1 = k.model.base + LO;
  k.m.paint(POST);
  box(k, x - 0.14, x + 0.14, z - 0.14, z + 0.14, y0, y1, 3);
}

function canopy(k: MassSite, x0: number, x1: number, z0: number, z1: number, top = DECK) {
  const y0 = k.model.base + LO, y1 = k.model.base + HI;
  k.m.paint(FASCIA);
  box(k, x0, x1, z0, z1, y0, y1, 3);
  k.m.paint(top); flat(k, x0, x1, z0, z1, y1, 1);
  if (k.lod > 1) return;
  k.m.paint(UNDER); flat(k, x0, x1, z0, z1, y0, -1);
  if (!k.lod && z1 - z0 > 1) {
    k.m.paint(LAMP);
    for (const t of [0.27, 0.73]) { const x = x0 + (x1 - x0) * t, z = (z0 + z1) / 2; flat(k, x - 0.3, x + 0.3, z - 0.12, z + 0.12, y0 - 0.01, -1); }
  }
}

const WINGS: [number, number][] = [[-467.8, 1], [-433.7, -1]];
const span = (o: number, d: number, a: number, b: number): [number, number] => (d > 0 ? [o + a, o + b] : [o - b, o - a]);
const ZN = -966.4, ZT = -969.4, ZK = -941.4;
const reach = (d: number) => (d > 0 ? 3.0 : 2.6);

function parking(k: MassSite) {
  const y0 = k.model.base + LO, foot = k.model.base - 1.2;
  for (const [o, d] of WINGS) {
    const OUT = reach(d);
    const [a0, a1] = span(o, d, 5.8, 11.2);
    const [b0, b1] = span(o, d, -OUT, 5.8);
    if (!k.col) {
      canopy(k, a0, a1, ZB - 0.3, ZB + 0.35);
      canopy(k, b0, b1, ZW, ZB + 0.35, PATIO);
      if (k.lod < 2) {
        const [c0, c1] = span(o, d, -0.05, 5.85), side = o + d * 5.77;
        k.m.paint(SHADE);
        face(k, c0, ZK + 0.03, c1, ZK + 0.03, foot, y0 + 0.3, 0, 1);
        face(k, side, ZK, side, ZW, foot, y0 + 0.3, -d, 0);
        k.m.paint(UNDER); flat(k, c0, c1, ZK, ZW, y0, -1);
      }
    }
    if (k.lod > 1 && !k.col) continue;
    post(k, o + d * 6.0, ZB + 0.12);
    post(k, o + d * 0.3, ZB + 0.12);
    post(k, o + d * 0.3, ZW - 0.15);
    post(k, o - d * (OUT - 0.25), ZB + 0.12);
  }
}

const GAPS = [-958.9, -951.4, -943.9];

function railing(k: MassSite, ax: number, az: number, bx: number, bz: number, y: number) {
  const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx;
  const bar = (t0: number, t1: number, y0: number, y1: number) => {
    const x0 = ax + tx * t0, z0 = az + tz * t0, x1 = ax + tx * t1, z1 = az + tz * t1;
    face(k, x0, z0, x1, z1, y + y0, y + y1, nx, nz);
    face(k, x0, z0, x1, z1, y + y0, y + y1, -nx, -nz);
  };
  k.m.paint(RAIL);
  if (k.lod) {
    bar(0, L, 0.94, 1.04);
    const n = Math.max(1, Math.round(L / 2.5));
    for (let i = 0; i <= n; i++) bar((L * i) / n - 0.03, (L * i) / n + 0.03, 0, 0.94);
    return;
  }
  k.m.box((ax + bx) / 2, y + 0.98, (az + bz) / 2, L, 0.05, 0.06, tx, tz, 0);
  bar(0, L, 0.12, 0.16);
  const n = Math.max(1, Math.round(L / 0.25));
  for (let i = 0; i <= n; i++) { const w = i % 8 ? 0.016 : 0.035, t = (L * i) / n; bar(t - w, t + w, 0, 0.98); }
}

function terrace(k: MassSite) {
  const m = k.m, y = k.model.base + HI, lo = k.model.base + LO, foot = k.model.base - 1.2;
  for (const [o, d] of WINGS) {
    const OUT = reach(d), xo = o - d * OUT, xi = o + d * 6.0, [s0, s1] = span(o, d, -OUT, 0.05), [n0, n1] = span(o, d, -OUT, 6.0);
    const top = k.col ? y + 1.1 : y;
    m.paint(WALL);
    face(k, xo, ZT, xo, ZK + 0.03, foot, top, -d, 0);
    face(k, xo, ZT, xi, ZT, foot, top, 0, -1);
    face(k, xi, ZT, xi, ZN, foot, top, d, 0);
    m.paint(SHADE);
    face(k, xo, ZK + 0.03, o, ZK + 0.03, foot, k.col ? top : lo, 0, 1);
    if (k.col) {
      flat(k, s0, s1, ZT, ZB + 0.35, y, 1); flat(k, n0, n1, ZT, ZN, y, 1);
      face(k, xo, ZK, xo, ZB + 0.35, lo, top, -d, 0);
      face(k, xo, ZB + 0.35, o + d * 5.8, ZB + 0.35, lo, top, 0, 1);
    } else {
      m.paint(PATIO);
      flat(k, s0, s1, ZN, ZW, y, 1); flat(k, n0, n1, ZT, ZN, y, 1);
      m.paint(FASCIA);
      face(k, xo, ZK, xo, ZW, lo, y, -d, 0);
      if (k.lod > 1) continue;
      m.paint(UNDER); flat(k, s0, s1, ZK, ZW, lo, -1);
      const e = 0.03 * -d;
      m.paint(FASCIA);
      face(k, xo + e, ZT - 0.03, xo + e, ZK, lo, y + 0.15, -d, 0);
      face(k, xo + e, ZT - 0.03, xi - e, ZT - 0.03, lo, y + 0.15, 0, -1);
      face(k, xi - e, ZT - 0.03, xi - e, ZN, lo, y + 0.15, d, 0);
      m.paint(KERB);
      const [k0, k1] = span(o, d, -OUT - 0.04, -OUT + 0.17), [m0, m1] = span(o, d, -OUT - 0.04, 6.04), [j0, j1] = span(o, d, 5.83, 6.04);
      box(k, k0, k1, ZT - 0.04, ZW, y, y + 0.16);
      box(k, m0, m1, ZT - 0.04, ZT + 0.17, y, y + 0.16);
      box(k, j0, j1, ZT, -968.2, y, y + 0.15);
      const rx = o - d * (OUT - 0.07), rz = ZT + 0.07, rj = xi - d * 0.07;
      railing(k, rx, rz, rx, ZW, y + 0.1);
      railing(k, rx, rz, rj, rz, y + 0.1);
      railing(k, rj, rz, rj, -968.2, y + 0.1);
    }
    const [p0, p1] = span(o, d, -OUT + 0.1, 0.05);
    for (const z of GAPS) {
      m.paint(SCREEN);
      box(k, p0, p1, z - 0.04, z + 0.04, y, y + 1.6);
      if (k.col || k.lod) continue;
      m.paint(RAIL);
      const px = o - d * (OUT - 0.16);
      box(k, px - 0.06, px + 0.06, z - 0.06, z + 0.06, y, y + 1.68);
      box(k, p0, p1, z - 0.06, z + 0.06, y + 1.6, y + 1.66, 0);
      for (let h = 0.4; h < 1.5; h += 0.4) box(k, p0, p1, z - 0.05, z + 0.05, y + h, y + h + 0.03, 3);
    }
  }
}

const C0 = -453.6, C1 = -447.9, ZL = -952.6, CB = -452.0, ZP = -941.5;

function lot(k: MassSite) {
  k.m.paint(LOT);
  slab(k, -467.8 - reach(1), -433.7 + reach(-1), ZB - 0.05, ZA, 'WE');
  for (const [o, d] of WINGS) {
    const OUT = reach(d);
    const [a0, a1] = span(o, d, 5.8, 11.2), [b0, b1] = span(o, d, -OUT, 5.8), [c0, c1] = span(o, d, -OUT, 0);
    slab(k, a0, a1, ZW - 0.05, ZB - 0.05, '');
    slab(k, b0, b1, ZW, ZB - 0.05, d > 0 ? 'W' : 'E');
    slab(k, c0, c1, ZK, ZW, d > 0 ? 'W' : 'E');
    const [h0, h1] = span(o, d, 0, 5.8);
    slab(k, h0, h1, ZK, ZW, '', 0.005);
  }
  slab(k, C0 - 0.05, C1 + 0.05, ZL, ZB - 0.05, '');
  if (k.lod) return;
  k.m.paint(LINE);
  for (const [o, d] of WINGS) for (const t of [2.95, 5.85, 8.5]) stripe(k, o + d * t, ZB + 0.4, ZA - 0.7);
}

function link(k: MassSite) {
  const m = k.m, b = k.model.base, foot = b - 1.5, z0 = -957.6, r0 = b + 5.8, r1 = b + 6.2;
  m.paint(LINK);
  face(k, C0, ZL, C1, ZL, foot, r1, 0, 1);
  m.paint(ROOF).faceTo([[C0, r0, z0], [C1, r0, z0], [C1, r1, ZL], [C0, r1, ZL]], 0, 1, 0);
  if (k.col || k.lod > 1) return;
  m.paint(FASCIA); box(k, C0, C1, ZL - 0.1, ZL + 0.15, r1 - 0.9, r1 + 0.08, 0);
  const e: Edge = edgeAB([C0, ZL], [C1, ZL]);
  const s0 = 3.0, s1 = 4.4, g = k.groundY(C0 + 3.7, ZL) + 0.08, y1 = g + 2.3;
  m.paint(PANE).wall(e, s0, s1, g, y1, 0, 0, 0.03);
  if (k.lod) return;
  m.paint(FASCIA);
  for (const s of [s0, s1]) m.relief(e, s - 0.06, s + 0.06, g, y1, 0.08);
  m.relief(e, s0 - 0.06, s1 + 0.06, y1, y1 + 0.1, 0.08);
  m.paint(RAIL).relief(e, (s0 + s1) / 2 - 0.03, (s0 + s1) / 2 + 0.03, g, y1, 0.06);
}

const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function leafTri(k: MassSite, a: P3, b: P3, c: P3, out: P3, n: P3) {
  const m = k.m, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const flip = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2] < 0;
  const i = m.v(a[0], a[1], a[2], n[0], n[1], n[2], a[0] + a[2], a[1]);
  m.v(b[0], b[1], b[2], n[0], n[1], n[2], b[0] + b[2], b[1]);
  m.v(c[0], c[1], c[2], n[0], n[1], n[2], c[0] + c[2], c[1]);
  if (flip) m.tri(i, i + 2, i + 1); else m.tri(i, i + 1, i + 2);
}

function shrub(k: MassSite, x: number, y: number, z: number, r: number, h: number, c: number, seed: number, sprays = 40) {
  const m = k.m, n = k.lod ? 5 : 6, core = k.lod ? 0.95 : 0.78;
  const rad = (t: number) => r * (Math.sqrt(Math.max(0.05, 1 - ((t - 0.38) / 0.66) ** 2)));
  const rings = [0, 0.4, 0.75];
  const first = m.nv, turn = rnd(seed) * 6.28;
  rings.forEach((t, j) => {
    m.paint(S(shade(c, (k.lod ? 0.75 : 0.55) + 0.3 * t), SURF.foliage));
    for (let i = 0; i <= n; i++) {
      const q = i % n, a = turn - (q / n) * 6.2832, w = rad(t) * core * (0.85 + 0.3 * rnd(seed * 31 + j * 11 + q));
      const cx = Math.cos(a), cz = Math.sin(a), up = 0.2 + t, l = Math.hypot(1, up);
      m.v(x + cx * w, y + h * t * 0.95, z + cz * w, cx / l, up / l, cz / l, i * 0.5, t * h);
    }
  });
  const tip = m.v(x, y + h * 0.95, z, 0, 1, 0, 0, h);
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {
    const p = first + j * (n + 1) + i;
    if (j < 2) m.q(p, p + 1, p + n + 2, p + n + 1); else m.tri(p, p + 1, tip);
  }
  if (k.lod) return;
  const count = k.close ? sprays : Math.round(sprays * 0.4), size = Math.max(0.1, r * (k.close ? 0.3 : 0.45));
  for (let i = 0; i < count; i++) {
    const s = seed * 97 + i * 7, t = 0.12 + 0.86 * ((i + rnd(s)) / count), a = turn + i * 2.4 + rnd(s + 1);
    const cx = Math.cos(a), cz = Math.sin(a), w = rad(t) * (0.72 + 0.2 * rnd(s + 2));
    const px = x + cx * w, py = y + h * t, pz = z + cz * w, L = size * (0.75 + 0.6 * rnd(s + 3));
    const lift = 0.1 + 0.8 * rnd(s + 4) + t * 0.4, roll = (rnd(s + 5) - 0.5) * 1.6;
    const dl = Math.hypot(1, lift), dx = cx / dl, dy = lift / dl, dz = cz / dl;
    const sx = -cz * Math.cos(roll), sy = Math.sin(roll), sz = cx * Math.cos(roll), W = L * 0.55;
    const mid: P3 = [px + dx * L * 0.45, py + dy * L * 0.45, pz + dz * L * 0.45];
    const root: P3 = [px - dx * L * 0.2, py - dy * L * 0.2, pz - dz * L * 0.2];
    const end: P3 = [px + dx * L, py + dy * L, pz + dz * L];
    const l1: P3 = [mid[0] + sx * W, mid[1] + sy * W - 0.03, mid[2] + sz * W], l2: P3 = [mid[0] - sx * W, mid[1] - sy * W - 0.03, mid[2] - sz * W];
    const nl = Math.hypot(1, 0.6 + t), nn: P3 = [cx / nl, (0.6 + t) / nl, cz / nl];
    m.paint(S(shade(c, 0.72 + 0.42 * t + 0.22 * (rnd(s + 6) - 0.5)), SURF.foliage));
    const out: P3 = [dy * sz - dz * sy, dz * sx - dx * sz, dx * sy - dy * sx];
    for (const f of [1, -1]) {
      const o: P3 = [out[0] * f, out[1] * f, out[2] * f];
      leafTri(k, root, l1, end, o, nn); leafTri(k, root, end, l2, o, nn);
    }
  }
}

function beds(k: MassSite) {
  const m = k.m, segs = k.lod ? 3 : 6, top = (z: number) => pave(k, CB, z) + 0.28;
  m.paint(KERB);
  for (let i = 0; i < segs; i++) {
    const za = ZL + ((ZP - ZL) * i) / segs, zb = ZL + ((ZP - ZL) * (i + 1)) / segs, ya = top(za), yb = top(zb);
    for (const sd of [-1, 1]) { const x = CB + sd * 0.08; m.faceTo([[x, ya - 0.6, za], [x, yb - 0.6, zb], [x, yb, zb], [x, ya, za]], sd, 0, 0); }
    m.faceTo([[CB - 0.08, ya, za], [CB + 0.08, ya, za], [CB + 0.08, yb, zb], [CB - 0.08, yb, zb]], 0, 1, 0);
  }
  const ge = top(ZP);
  box(k, C0, CB + 0.08, ZP, ZP + 0.16, ge - 0.6, ge);
  if (k.col) return;
  m.paint(SOIL); slab(k, C0, CB - 0.05, ZL, ZP + 0.05, '', 0.18);
  const count = k.lod ? 8 : 12;
  for (let i = 0; i < count; i++) {
    const z = ZL + 0.6 + ((ZP - ZL - 1.2) * (i + 0.5 * (rnd(i + 70) - 0.5))) / (count - 1), x = C0 + 0.8 + (rnd(i) - 0.5) * 0.35, y = pave(k, x, z) + 0.22;
    const c = mixc(LEAVES[i % 3], LEAVES[(i + 1) % 3], rnd(i + 50)), r = 0.42 + 0.2 * rnd(i + 9), h = 0.5 + 0.55 * rnd(i + 20);
    shrub(k, x, y, z, r, h, c, i + 1, 44);
  }
}

export default {
  id: 'osm:way/619863664',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 0) return;
    parking(k);
    terrace(k);
    link(k);
    if (k.lod > 1) return;
    lot(k);
    beds(k);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    parking(k);
    terrace(k);
    link(k);
    beds(k);
  },
} satisfies Site;
