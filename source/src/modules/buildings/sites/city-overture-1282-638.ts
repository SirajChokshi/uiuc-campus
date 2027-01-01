import { SURF, type MassSite, type P3, type Site } from './_api.ts';

const STEEL = { s: SURF.metal, c: 0x8d9397 };
const DARK = { s: SURF.metal, c: 0x5d6266 };
const PIPE = { s: SURF.metal, c: 0xc9cccc };
const RAIL = { s: SURF.plain, c: 0xc9a63a };
const GEAR = { s: SURF.panel, c: 0xa9aca6 };

const X0 = -1286.2, X1 = -1283.8, Z0 = 634.2, Z1 = 642.0, TOP = 11.25, FLIGHTS = 4, LAND = 1.2;
const RUN = 7.5, END = -1275.2, BENTS = [-1283.2, -1278.6], BZ = [639.0, 641.4];
const MAINS: [number, number][] = [[639.6, -1274.6], [640.8, -1275.8]];

function posts(k: MassSite) {
  const b = k.model.base;
  for (const x of [X0, X1]) for (const z of [Z0, Z1]) {
    const g = k.groundY(x, z) - 0.3;
    k.m.box(x, g, z, 0.22, b + TOP + 1.1 - g, 0.22);
  }
  for (const x of BENTS) for (const z of BZ) {
    const g = k.groundY(x, z) - 0.3;
    k.m.box(x, g, z, 0.28, b + RUN - 0.5 - g, 0.28);
  }
}

function pipe(k: MassSite, a: P3, c: P3, r: number, n: number) {
  const alongX = Math.abs(c[0] - a[0]) > Math.abs(c[2] - a[2]);
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2, mid = (t0 + t1) / 2;
    const p = (q: P3, t: number): P3 => [q[0] + (alongX ? 0 : Math.cos(t) * r), q[1] + Math.sin(t) * r, q[2] + (alongX ? Math.cos(t) * r : 0)];
    k.m.faceTo([p(a, t0), p(c, t0), p(c, t1), p(a, t1)], alongX ? 0 : Math.cos(mid), Math.sin(mid), alongX ? Math.cos(mid) : 0);
  }
}

function gear(k: MassSite) {
  const b = k.model.base;
  k.m.box(-1280.6, b, 636.8, 3.2, 1.7, 1.4);
}

export default {
  id: 'overture:-1282_638',
  draw(k) {
    if (k.index !== 0) return;
    const b = k.model.base, m = k.m, rise = TOP / FLIGHTS, xm = (X0 + X1) / 2, zm = (Z0 + Z1) / 2;
    m.paint(STEEL);
    if (k.lod === 2) {
      for (const x of [X0, X1]) for (const z of [Z0, Z1]) m.box(x, b - 0.3, z, 0.3, TOP + 1.4, 0.3, 1, 0, 3);
      for (let i = 1; i <= 2; i++) m.box(xm, b + (i * TOP) / 2 - 0.3, zm, X1 - X0, 0.3, Z1 - Z0, 1, 0, 0);
      m.box(BENTS[1], b - 0.3, 640.2, 0.3, RUN, 2.4, 1, 0, 3);
      m.paint(PIPE).box((-1286.5 + END) / 2, b + RUN - 0.45, 640.2, END + 1286.5, 0.9, 2.1, 1, 0, 0);
      m.box(END, b + RUN - 0.45, 644.2, 2.1, 0.9, 8, 1, 0, 0);
      return;
    }
    posts(k);
    const near = k.lod === 0;
    for (const x of BENTS) m.box(x, b + RUN - 0.8, 640.2, 0.3, 0.32, 3.0, 1, 0, 0);
    for (let i = 0; i < FLIGHTS; i++) {
      const y = b + i * rise, south = i % 2 === 0;
      const za = south ? Z0 + LAND : Z1 - LAND, zb = south ? Z1 - LAND : Z0 + LAND, x = south ? X1 - 0.6 : X0 + 0.6;
      const lz = south ? Z1 - LAND / 2 : Z0 + LAND / 2;
      m.paint(DARK).box(xm, y + rise - 0.15, lz, X1 - X0, 0.15, LAND, 1, 0, 0);
      const q: P3[] = [[x - 0.5, y, za], [x - 0.5, y + rise, zb], [x + 0.5, y + rise, zb], [x + 0.5, y, za]];
      m.faceTo(q, 0, 1, 0); m.faceTo(q.map(([px, py, pz]) => [px, py - 0.15, pz] as P3), 0, -1, 0);
      const xo = south ? X1 - 0.1 : X0 + 0.1;
      m.paint(STEEL).beam([xo, y - 0.05, za], [xo, y + rise - 0.05, zb], 0.22);
      if (near) {
        m.paint(DARK);
        for (let s = 1; s < 14; s++) { const t = s / 14; m.box(x, y + rise * t, za + (zb - za) * t, 1.0, 0.05, 0.3); }
        m.paint(RAIL).beam([xo, y + 1, za], [xo, y + rise + 1, zb], 0.06);
        m.beam([xo, y, za], [xo, y + 1, za], 0.06);
        const ez = south ? Z1 : Z0;
        m.beam([X0, y + rise + 1, ez], [X1, y + rise + 1, ez], 0.06);
      }
    }
    m.paint(DARK).box(X0 - 0.35, b + TOP - 0.15, Z0 + LAND / 2, 0.7, 0.15, LAND, 1, 0, 0);
    if (near) for (const z of [Z0, Z0 + LAND]) m.paint(RAIL).beam([X0 - 0.7, b + TOP + 1, z], [X0, b + TOP + 1, z], 0.06);
    m.paint(STEEL);
    for (const z of [Z0, Z1]) for (let i = 0; i < FLIGHTS; i++) {
      const y = b + i * rise;
      m.beam([X0, y, z], [X1, y + rise, z], 0.1);
      if (near) m.beam([X1, y, z], [X0, y + rise, z], 0.1);
    }
    if (near) for (let i = 1; i <= 2; i++) m.box(X1, b + i * 2 * rise - 0.3, zm, 0.15, 0.2, Z1 - Z0, 1, 0, 0);
    m.paint(PIPE);
    const n = near ? 10 : 6, y = b + RUN;
    for (const [z, x] of MAINS) {
      pipe(k, [-1286.6, y, z], [x, y, z], 0.45, n);
      pipe(k, [x, y, z], [x, y, 648.2], 0.45, n);
      m.cyl(x, y - 0.48, z, 0.5, 0.5, 0.96, n);
      m.cyl(x, b + 5.7, 648.2, 0.45, 0.45, RUN - 5.7, n, false);
      m.cyl(x, y - 0.48, 648.2, 0.5, 0.5, 0.96, n);
    }
    m.paint(STEEL);
    for (const x of [END - 1.4, END + 1.4]) m.box(x, b - 0.3, 645, 0.28, RUN - 0.2, 0.28);
    m.box(END, b + RUN - 0.8, 645, 3.1, 0.32, 0.3, 1, 0, 0);
    m.paint(GEAR); gear(k);
    if (near) {
      m.paint(DARK);
      for (let i = 0; i < 4; i++) m.box(-1281.8 + i * 0.8, b + 0.5, 636.08, 0.6, 0.9, 0.04);
      m.box(-1280.6, b + 1.7, 636.8, 3.3, 0.08, 1.5);
    }
  },
  collide(k) {
    if (k.index !== 0) return;
    posts(k);
    gear(k);
    for (const x of [END - 1.4, END + 1.4]) k.m.box(x, k.model.base - 0.3, 645, 0.28, 3, 0.28);
  },
} satisfies Site;
