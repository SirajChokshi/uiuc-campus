import type { Edge, MassSite, MeshBuf, Site, Wall } from './_api.ts';

type Balcony = NonNullable<Wall['fit']>['balconies'][number];
const taken = new WeakSet<Balcony>();

function strip(m: MeshBuf, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, nx: number, nz: number) {
  const w = Math.hypot(bx - ax, bz - az), h = y1 - y0;
  if ((bz - az) * nx - (bx - ax) * nz > 0) { const x = ax, z = az; ax = bx; az = bz; bx = x; bz = z; }
  const i = m.v(ax, y0, az, nx, 0, nz, 0, 0);
  m.v(bx, y0, bz, nx, 0, nz, w, 0); m.v(bx, y1, bz, nx, 0, nz, w, h); m.v(ax, y1, az, nx, 0, nz, 0, h);
  m.q(i, i + 1, i + 2, i + 3);
}

function level(m: MeshBuf, ax: number, az: number, bx: number, bz: number, ox: number, oz: number, y: number, up: number) {
  const w = Math.hypot(bx - ax, bz - az), d = 2 * Math.hypot(ox, oz);
  const i = m.v(ax - ox, y, az - oz, 0, up, 0, 0, 0);
  m.v(bx - ox, y, bz - oz, 0, up, 0, w, 0); m.v(bx + ox, y, bz + oz, 0, up, 0, w, d); m.v(ax + ox, y, az + oz, 0, up, 0, 0, d);
  if (((bz - az) * ox - (bx - ax) * oz) * up > 0) m.q(i, i + 1, i + 2, i + 3); else m.q(i, i + 3, i + 2, i + 1);
}

function run(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, out: number, front: boolean) {
  const m = k.m, L = Math.hypot(s1 - s0, o1 - o0);
  if (L < 0.2) return;
  const ax = e.a[0] + e.tx * s0 + e.nx * o0, az = e.a[1] + e.tz * s0 + e.nz * o0;
  const bx = e.a[0] + e.tx * s1 + e.nx * o1, bz = e.a[1] + e.tz * s1 + e.nz * o1;
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const nx = front ? e.nx : e.tx * out, nz = front ? e.nz : e.tz * out;
  const far = k.lod > 0;

  const beam = (lo: number, hi: number, t: number, under: boolean, inner: boolean, over: boolean) => {
    const ox = nx * t, oz = nz * t;
    strip(m, ax + ox, az + oz, bx + ox, bz + oz, lo, hi, nx, nz);
    if (inner) strip(m, ax - ox, az - oz, bx - ox, bz - oz, lo, hi, -nx, -nz);
    if (under) level(m, ax, az, bx, bz, ox, oz, lo, -1);
    if (over) level(m, ax, az, bx, bz, ox, oz, hi, 1);
  };
  beam(y + 0.98, y + 1.04, 0.03, !far, !front, !far);
  if (!far && k.fine) beam(y + 0.1, y + 0.14, 0.02, false, !front, true);

  const n = Math.max(1, Math.round(L / (far ? 1.6 : k.fine ? 0.35 : 0.7)));
  const r = 0.018, top = y + 0.98;
  for (let i = 0; i <= n; i++) {
    if (!front && (i === n || i === 0)) continue;
    const c = (L * i) / n, cx = ax + tx * c, cz = az + tz * c;
    if (far) {
      strip(m, cx - tx * r, cz - tz * r, cx + tx * r, cz + tz * r, y, top, nx, nz);
      if (!front) strip(m, cx - tx * r, cz - tz * r, cx + tx * r, cz + tz * r, y, top, -nx, -nz);
      continue;
    }
    const w = 0.021, f = 0.012, b = 0.024;
    const px = cx - tx * w + nx * f, pz = cz - tz * w + nz * f, qx = cx + tx * w + nx * f, qz = cz + tz * w + nz * f, rx = cx - nx * b, rz = cz - nz * b;
    strip(m, px, pz, qx, qz, y, top, nx, nz);
    const l = Math.hypot(w, f + b), u = (f + b) / l, v = w / l;
    strip(m, qx, qz, rx, rz, y, top, tx * u - nx * v, tz * u - nz * v);
    strip(m, rx, rz, px, pz, y, top, -tx * u - nx * v, -tz * u - nz * v);
  }
}

export default {
  id: 'osm:way/619863663',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) for (const w of d.walls) for (const b of w.fit?.balconies ?? []) {
      if (w.arc || b.kind !== 'balcony' || b.rail !== 'bars' || b.curved || b.access) continue;
      b.rail = 'none'; taken.add(b);
    }
  },
  draw(k) {
    if (k.lod > 1) return;
    for (const w of k.detail.walls) for (const b of w.fit?.balconies ?? []) {
      if (!taken.has(b)) continue;
      const { s0, s1 } = b, o = b.depth - 0.05, y = b.y + 0.08;
      k.m.paint(b.railSurf);
      run(k, w.e, s0, o, s1, o, y, 0, true);
      run(k, w.e, s0 + 0.05, 0, s0 + 0.05, o, y, -1, false);
      run(k, w.e, s1 - 0.05, 0, s1 - 0.05, o, y, 1, false);
    }
  },
} satisfies Site;
