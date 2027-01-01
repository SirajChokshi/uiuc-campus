
import { SURF, at, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';

const CREAM: Surf = { c: 0xe6dcc6, s: SURF.plain };
const DARK: Surf = { c: 0x2c2824, s: SURF.plain };
const RAIL: Surf = { c: 0xd85a38, s: SURF.plain };
const STONE: Surf = { c: 0x7c6e5e, s: SURF.gravel };
const PAVE: Surf = { c: 0xaaa69e, s: SURF.concrete };
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function arch(k: MassSite, e: Edge, s0: number, s1: number, y: number, rise: number, t: number, d: number, top: number) {
  const m = k.m, n = k.lod ? 5 : 10, c = (s0 + s1) / 2, hw = (s1 - s0) / 2, R = (hw * hw + rise * rise) / (2 * rise);
  const Y = (s: number) => y + rise - R + Math.sqrt(R * R - (s - c) ** 2);
  const P = (s: number, h: number, o: number): P3 => at(e, s, h, o);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, ya = Y(a), yb = Y(b);
    m.paint(CREAM).faceTo([P(a, ya, d), P(b, yb, d), P(b, yb + t, d), P(a, ya + t, d)], e.nx, 0, e.nz);
    if (!k.lod) m.faceTo([P(a, ya, -0.3), P(b, yb, -0.3), P(b, yb, d), P(a, ya, d)], 0, -1, 0);
    m.paint(k.detail.style.wall).faceTo([P(a, ya + t - 0.05, 0), P(b, yb + t - 0.05, 0), P(b, top, 0), P(a, top, 0)], e.nx, 0, e.nz);
  }
}

function sideOpening(k: MassSite, w: Wall, y: number) {
  const m = k.m, e = w.e, r = w.runs.find((q) => q.hide < y && q.s1 - q.s0 > 0.7);
  if (!r) return;
  const c = (r.s0 + r.s1) / 2, a = c - 0.24, b = c + 0.24, y0 = y + 0.75, y1 = y + 2.25;
  m.paint(DARK).wall(e, a, b, y0, y1, 0, 0, 0.02);
  m.paint(CREAM);
  if (k.lod) { m.wall(e, a - 0.08, b + 0.08, y1, y1 + 0.2, 0, 0, 0.03); return; }
  m.relief(e, a - 0.1, b + 0.1, y1, y1 + 0.22, 0.06);
  m.relief(e, a - 0.06, b + 0.06, y0 - 0.1, y0, 0.07);
  m.paint(RAIL).wall(e, a, b, y + 1.0, y + 1.06, 0, 0, 0.03);
  for (let s = a + 0.08; s < b; s += 0.16) m.wall(e, s - 0.02, s + 0.02, y0, y + 1.0, 0, 0, 0.03);
}

function plant(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, c: number, cone: boolean, n: number, seed: number) {
  const rows = cone ? [[0, 0.7, -0.2, 0.65], [0.2, 1, 0.2, 0.85], [0.6, 0.6, 0.45, 1.0]] : [[0, 0.75, -0.2, 0.7], [0.45, 1, 0.3, 0.95], [0.85, 0.6, 0.8, 1.1]];
  const s0 = m.nv, st = n + 1;
  m.surf = SURF.foliage;
  rows.forEach(([t, rr, ny, f], j) => {
    const l = Math.hypot(1, ny);
    m.col = shade(c, f);
    for (let i = 0; i <= n; i++) {
      const q = i % n, a = (-(q + (j % 2) * 0.5) / n) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), w = rr * r * (0.85 + 0.3 * rnd(seed * 3.1 + q + j * 11));
      m.v(x + cx * w, y + h * t, z + cz * w, cx / l, ny / l, cz / l, (i / n) * 6.28 * r + seed, h * t);
    }
  });
  m.col = shade(c, 1.15);
  const tip = m.v(x, y + h, z, 0, 1, 0, seed, h + r * 0.5);
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const a = s0 + j * st + i; m.q(a, a + 1, a + st + 1, a + st); }
  for (let i = 0; i < n; i++) m.tri(s0 + 2 * st + i, s0 + 2 * st + i + 1, tip);
}

function blade(m: MeshBuf, a: P3, b: P3, side: P3, w: number, n: P3, c0: number, c1: number, both: boolean, belly = 0.4) {
  const mx = a[0] + (b[0] - a[0]) * belly, my = a[1] + (b[1] - a[1]) * belly, mz = a[2] + (b[2] - a[2]) * belly;
  const l = Math.hypot(n[0], n[1], n[2]), nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
  m.col = c0;
  const i = m.v(a[0], a[1], a[2], nx, ny, nz, 0, 0);
  m.col = c1;
  m.v(mx - side[0] * w, my - side[1] * w, mz - side[2] * w, nx, ny, nz, -w, 0.2);
  m.v(b[0], b[1], b[2], nx, ny, nz, 0, 0.5);
  m.v(mx + side[0] * w, my + side[1] * w, mz + side[2] * w, nx, ny, nz, w, 0.2);
  const ux = mx - side[0] * w - a[0], uy = my - side[1] * w - a[1], uz = mz - side[2] * w - a[2], vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
  const flip = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0;
  if (!flip || both) m.q(i, i + 1, i + 2, i + 3);
  if (flip || both) m.q(i, i + 3, i + 2, i + 1);
}

function sprays(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, c: number, cone: boolean, bloom: boolean, seed: number) {
  const count = Math.round(28 + 14 * h);
  m.surf = SURF.foliage;
  for (let i = 0; i < count; i++) {
    const t = 0.08 + 0.86 * ((i + 0.5) / count), a = i * 2.4 + seed, cx = Math.cos(a), cz = Math.sin(a);
    const prof = cone ? (t < 0.2 ? 0.7 + t * 1.5 : t < 0.6 ? 1 - (t - 0.2) : 0.6 * (1 - (t - 0.6) / 0.4)) : t < 0.45 ? 0.75 + (t / 0.45) * 0.25 : t < 0.85 ? 1 - (t - 0.45) : 0.6 * (1 - (t - 0.85) / 0.15);
    const rr = r * prof + 0.03, up = cone ? 0.4 : t, size = 0.1 + 0.05 * rnd(seed * 7 + i);
    const px = x + cx * rr, py = y + h * t, pz = z + cz * rr, spin = rnd(seed * 3 + i) * 6.28, cs = Math.cos(spin), sn = Math.sin(spin);
    const flower = bloom && t > 0.3 && i % 3 === 0, col = flower ? 0xc8608a : shade(c, (0.9 + 0.35 * t) * (0.9 + 0.25 * rnd(i + seed)));
    const L: P3 = [-cz * sn * size + cx * 0.04, cs * size, cx * sn * size + cz * 0.04];
    blade(m, [px - L[0], py - L[1], pz - L[2]], [px + L[0], py + L[1], pz + L[2]], [-cz * cs, -sn, cx * cs], size * 0.6, [cx, up + 0.5, cz], shade(col, 0.85), col, false, 0.45);
  }
}

function slab(k: MassSite, x0: number, z0: number, x1: number, z1: number, lift: number) {
  const step = k.lod ? 20 : 3, nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
  const G = (i: number, j: number): P3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x, k.groundY(x, z) + lift, z]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
}

function grounds(k: MassSite) {
  const m = k.m, d = k.doors.find((q) => q.main);
  if (!d) return;
  const e = d.wall.e, [dx, dz] = pt2(e, d.s), y = d.ground + d.rise;
  m.paint(PAVE); slab(k, dx - 0.9, -338.6, dx + 0.9, dz, 0.08);
  m.paint(STONE);
  slab(k, 934.4, -330.2, 937.2, -315.2, 0.06);
  slab(k, 919, -332.2, dx - 0.9, dz, 0.06);
  slab(k, dx + 0.9, -332.2, 937.2, dz, 0.06);
  const n = k.lod ? 5 : 8;
  let i = 0;
  const put = (x: number, z: number, kind: 'cone' | 'bush' | 'rose') => {
    i++;
    const g = k.groundY(x, z), v = rnd(i);
    const cone = kind === 'cone', rose = kind === 'rose';
    const r = cone ? 0.48 + v * 0.08 : rose ? 0.8 : 0.55, h = cone ? 2.0 + v * 0.5 : rose ? 1.4 : 0.9 + v * 0.3, c = cone ? 0x46652f : 0x55753a;
    plant(m, x, g, z, r, h, c, cone, n, i);
    if (!k.lod) sprays(m, x, g, z, r, h, c, cone, rose, i);
  };
  put(936.3, -329.5, 'cone'); put(936.7, -326.4, 'cone'); put(936.1, -323.6, 'rose'); put(936.1, -322.0, 'rose');
  put(936.2, -320.2, 'cone'); put(935.6, -318.0, 'cone'); put(935.5, -316.2, 'bush');
  put(933.8, -331.2, 'bush'); put(929.6, -331.4, 'bush'); put(924.6, -331.2, 'cone'); put(922.2, -331.2, 'bush'); put(919.8, -331.2, 'cone');

  const east = k.detail.walls.find((w) => w.e.nx > 0.9 && w.e.len > 8);
  if (east) {
    const f = east.e, s = (-323.3 - f.a[1]) * f.tz;
    m.paint(CREAM).relief(f, s - 0.45, s + 0.45, y + 1.7, y + 2.2, 0.04, k.lod > 0);
    if (!k.lod) k.signs.push({ text: '701', lines: ['701'], p: at(f, s, y + 1.95, 0.07), nx: f.nx, nz: f.nz, w: 0.8, h: 0.42, fg: 0x3a3530, bg: CREAM.c, serif: true, lit: false });
  }
}

function build(k: MassSite) {
  if (k.lod > 1) return;
  if (k.mass.part === 0) { grounds(k); return; }
  const m = k.m, walls = k.detail.walls, front = walls.find((w) => w.fit?.balconies.length);
  if (!front) return;
  const e = front.e, all = [...front.fit!.balconies].sort((p, q) => p.y - q.y);
  all.forEach((b, i) => {
    const rise = 0.16, t = 0.22, head = b.y + b.h, y = Math.min(head - rise - 0.1, k.mass.y1 - 0.62);
    arch(k, e, b.s0, b.s1, y, rise, t, 0.06, Math.max(head, y + rise + t));
    m.paint(CREAM);
    if (i) m.relief(e, b.s0 - 0.25, b.s1 + 0.25, b.y - 0.24, b.y + 0.04, 0.14, k.lod > 0);
    for (const w of walls) if (Math.abs(w.e.nx * e.nx + w.e.nz * e.nz) < 0.1) sideOpening(k, w, b.y);
  });
}

export default {
  id: 'osm:way/616176652',
  keepCorrections: true,
  arrange(_city, model) {
    model.masses.forEach((q, i) => {
      for (const w of model.detail![i].walls) {
        const F = w.fit;
        if (!F) continue;
        for (const b of F.balconies) {
          const up = F.balconies.find((o) => o.y > b.y + 1 && o.y < b.y + b.h + 1), top = b.y + b.h;
          const next = Math.min(top + 0.2, up ? up.y - 0.25 : q.y1 - 0.2);
          if (next <= top) continue;
          for (const c of F.cuts) if (Math.abs(c.s0 - b.s0) < 0.01 && Math.abs(c.y1 - top) < 0.01) c.y1 = next;
          b.h = next - b.y;
        }
        if (F.balconies.length) F.cuts.push({ s0: 0, s1: w.e.len, y0: q.y0 - 6, y1: q.y0 - 5 });
      }
    });
  },
  draw: build,
} satisfies Site;
