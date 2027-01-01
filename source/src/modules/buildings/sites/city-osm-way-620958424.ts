import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xdcd5c4 };
const PIPE: Surf = { s: SURF.plain, c: 0xd8d2c4 };
const BAR: Surf = { s: SURF.metal, c: 0xa39d92 };
const MULL: Surf = { s: SURF.plain, c: 0x3c3d3e };
const INK: Surf = { s: SURF.plain, c: 0x2c2f33 };
const D = 0.24;

const openings = (w: Wall) => (w.fit?.panels ?? []).flatMap((p) => {
  const win = p.win;
  if (!win) return [];
  return Array.from({ length: p.n }, (_, i) => {
    const c = p.a + (i + 0.5) * p.bw;
    return { s: c, s0: c - win.w / 2, s1: c + win.w / 2, y0: p.base + win.sill };
  });
}).sort((a, b) => a.s0 - b.s0);

function piers(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, lo = y0 + 1.0, hi = y0 + 3.95;
  for (const w of k.detail.walls) {
    const e = w.e, st = w.style;
    if (w.ring || !(e.nx > 0.9 || e.nz > 0.9)) continue;
    for (const r of w.runs) {
      if (r.hide > y0 + 0.5 || r.s1 - r.s0 < 3) continue;
      const wins = openings(w).filter((o) => o.s > r.s0 && o.s < r.s1).sort((a, b) => a.s0 - b.s0);
      const a0 = r.s0 < 0.01 && e.nx > 0.9 ? -D : r.s0, a1 = r.s1;
      m.paint(st.wall).relief(e, a0, a1, y0 - 0.5, lo - 0.12, D);
      m.paint(STONE).relief(e, a0 < 0 ? a0 - 0.05 : a0, a1, lo - 0.12, lo, D + 0.05);
      for (let i = 0; i <= wins.length; i++) {
        const s0 = i === 0 ? a0 : wins[i - 1].s1 + 0.03, s1 = i === wins.length ? a1 : wins[i].s0 - 0.03;
        m.paint(st.wall).relief(e, s0, s1, lo, hi, D);
        m.paint(STONE).relief(e, s0 - 0.05, s1 + 0.05, hi, hi + 0.16, D + 0.06);
        if (i < wins.length && k.lod === 0) {
          const o = wins[i], y = lo + (hi - lo) * 0.5;
          m.paint(BAR).ebox(e, o.s0 - 0.03, o.s1 + 0.03, y - 0.04, y + 0.04, -0.25, 0.02);
        }
      }
      if (e.nx > 0.9 && r.s0 < 0.01) {
        m.paint(PIPE).ebox(e, 0.02, 0.12, y0 - 0.3, k.mass.y1 - 0.85, D + 0.1, D + 0.2, 1);
        m.beam(at(e, 0.07, k.mass.y1 - 0.88, D + 0.15), at(e, 0.07, k.mass.y1 - 0.6, 0.72), 0.1);
      }
    }
  }
}

function gutters(k: MassSite) {
  const m = k.m.paint(PIPE);
  for (const { q: [A, B, C, E], rake, inner } of k.detail.roof.eaves) {
    if (rake || inner) continue;
    let lx = C[0] - E[0], lz = C[2] - E[2];
    const L = Math.hypot(lx, lz);
    if (L < 0.4) continue;
    lx /= L; lz /= L;
    let nx = -lz, nz = lx;
    if ((C[0] + E[0] - A[0] - B[0]) * nx + (C[2] + E[2] - A[2] - B[2]) * nz < 0) { nx = -nx; nz = -nz; }
    const P = (I: P3, O: P3, g: number, y: number): P3 => {
      const dx = O[0] - I[0], dz = O[2] - I[2], over = dx * nx + dz * nz || 1;
      return [O[0] + (dx / over) * g, O[1] + y, O[2] + (dz / over) * g];
    };
    const run = (g0: number, y0: number, g1: number, y1: number, up: number) =>
      m.faceTo([P(A, E, g0, y0), P(B, C, g0, y0), P(B, C, g1, y1), P(A, E, g1, y1)], nx, up, nz);
    run(0, -0.27, 0.2, -0.27, -1);
    run(0.2, -0.27, 0.285, -0.17, -0.8);
    run(0.285, -0.17, 0.285, -0.05, 0);
    run(0.285, -0.05, 0.1, -0.05, 1);
  }
}

function emblem(k: MassSite, e: Edge, s: number, y: number, R: number) {
  const N = k.lod ? 16 : 32, t = 0.1, o = 0.05, z = R / 0.95;
  const right = e.tx * e.nz - e.tz * e.nx > 0 ? 1 : -1;
  const P = (u: number, v: number) => at(e, s + u * right, y + v, o);
  const Q = (u: number, v: number) => P(u * z, v * z);
  k.m.paint(INK);
  for (let i = 0; i < N; i++) {
    const p = (j: number, r: number) => P(Math.cos((j / N) * 6.2832) * r, Math.sin((j / N) * 6.2832) * r);
    k.m.faceTo([p(i, R), p(i + 1, R), p(i + 1, R - t), p(i, R - t)], e.nx, 0, e.nz);
  }
  const quad = (a: number[], b: number[], c: number[], d: number[]) => k.m.faceTo([a, b, c, d].map(([u, v]) => Q(u, v)), e.nx, 0, e.nz);
  quad([-0.34, -0.52], [-0.12, -0.52], [0.14, 0.46], [-0.08, 0.46]);
  quad([-0.24, 0.3], [0.46, 0.3], [0.5, 0.48], [-0.2, 0.48]);
  quad([-0.14, -0.1], [0.26, -0.1], [0.3, 0.06], [-0.1, 0.06]);
}

function cap(k: MassSite) {
  const m = k.m, top = k.mass.y1, lite = k.lod > 0;
  for (const { e } of k.detail.walls) {
    const L = e.len;
    const O = 0.7, drop = 0.3, y = top - drop, u = y - 0.18;
    const A = at(e, 0, top, 0), B = at(e, L, top, 0), C = at(e, L + O, y, O), E = at(e, -O, y, O);
    const C2 = at(e, L + O, u, O), E2 = at(e, -O, u, O);
    m.paint(k.detail.style.roof).faceTo([A, B, C, E], e.nx, 2, e.nz);
    m.paint(PIPE).faceTo([E2, C2, C, E], e.nx, 0, e.nz);
    m.faceTo([at(e, 0, u, 0), at(e, L, u, 0), C2, E2], 0, -1, 0);
    if (!lite) for (let s = 0.3; s < L; s += 0.6) m.ebox(e, s - 0.04, s + 0.04, u - 0.1, u, 0, O - 0.06);
  }
}

function tower(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, top = k.mass.y1, lite = k.lod === 1;
  const brick = k.model.detail![0].style.wall;
  for (const w of k.detail.walls) {
    const e = w.e, L = e.len;
    if (w.ring) continue;
    const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
    const span = (p: number, q: number): [number, number] => [Math.min(p, q), Math.max(p, q)];
    const pier = (s0: number, s1: number, d: number) => {
      m.paint(brick).relief(e, s0, s1, y0 - 0.5, y0 + 5.28, d);
      m.paint(STONE).relief(e, s0 - 0.03, s1 + 0.03, y0 + 5.28, y0 + 5.4, d + 0.04);
    };
    if (e.nz > 0.9) {
      pier(...span(along(-1449.7, 517), along(-1448.72, 517)), 0.3);
      pier(...span(along(-1446.18, 517), along(-1445.0, 517)), 0.3);
      emblem(k, e, along(-1447.45, 517), y0 + 6.6, 1.0);
    } else if (e.nx > 0.9) {
      pier(...span(along(-1445.2, 512.8), along(-1445.2, 513.3)), 0.25);
      const [q0, q1] = span(along(-1445.2, 512.8), along(-1445.2, 513.2));
      m.paint(brick).relief(e, q0, q1, y0 + 5.4, top - 0.48, 0.12);
    }
    if (e.nz > 0.9 || e.nx > 0.9) for (const o of openings(w)) if (o.y0 > y0 + 5) {
      m.paint(MULL).wall(e, o.s0, o.s1, y0 + 5.95, y0 + 6.01, 0, 0, 0.02);
    }
  }
}

export default {
  id: 'osm:way/620958424',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 1) cap(k);
    if (k.lod === 2) return;
    if (k.mass.part === 0) { piers(k); gutters(k); }
    else if (k.mass.part === 1) tower(k);
  },
} satisfies Site;
