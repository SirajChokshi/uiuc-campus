
import { L, R, T, worldPart, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import type { SiteKit } from '../realism/mf-site-kit.ts';
import { SURF, edgeAB, type Detail, type P3, type Surf } from './_api.ts';
import { sf } from './_johnstowne-apartments-finish.ts';

export const X0 = -378.3, X1 = -326, ZM = -224.8, EAVE = 10.1, RISE = 3, HALF = 7.7;
const LEN = X1 - X0, PITCH = RISE / HALF;
export const GAP = 2.5;
const COURTS: [number, number, number][] = [[-371.7, -362.6, 2.1], [-359.2, -345.1, 1.6], [-341.7, -332.6, 2.1]];
const RUN = COURTS[0][0] - X0, CREST = RUN / 2;
const FLOOR = 4.1, WALK = 7.1, HEAD = 2.6, HEAD_TOP = EAVE + 1.45;
const COURT = sf(0xd9d4c8), TRIM = sf(0xe6e2d8), IRON = sf(0x2a2c2e, SURF.metal), SLAB = sf(0xa29d93, SURF.concrete), DECK = sf(0x5f6163, SURF.membrane), DOOR = sf(0x3d4448);

const main = (d: number) => PITCH * Math.min(d, 2 * HALF - d);
function lift(u: number, d: number) {
  const m = main(d);
  if (u >= RUN || d >= CREST) return m;
  const cross = PITCH * Math.min(u, RUN - u);
  return d < GAP ? cross : Math.max(m, cross);
}
export const roofY = (x: number, z: number) => EAVE + lift(Math.min(x - X0, X1 - x), Math.abs(z - ZM));

function pieces(): P3[][] {
  const out: P3[][] = [];
  const slope = (pts: P2[]) => out.push(pts.map(([u, d]) => [u, main(d), d]));
  const rect = (u0: number, u1: number, d0: number, d1: number) => slope([[u0, d0], [u1, d0], [u1, d1], [u0, d1]]);
  for (const east of [false, true]) {
    const U = (u: number) => (east ? LEN - u : u);
    const cross = (pts: P2[]) => out.push(pts.map(([u, d]) => [U(u), PITCH * Math.min(u, RUN - u), d]));
    cross([[0, 0], [CREST, 0], [CREST, CREST], [GAP, GAP], [0, GAP]]);
    cross([[CREST, 0], [RUN, 0], [CREST, CREST]]);
    slope([[U(0), GAP], [U(GAP), GAP], [U(CREST), CREST], [U(0), CREST]]);
    slope([[U(CREST), CREST], [U(RUN), 0], [U(RUN), CREST]]);
  }
  COURTS.forEach(([a, b, h], i) => {
    rect(a - X0, b - X0, h, CREST);
    if (i) rect(COURTS[i - 1][1] - X0, a - X0, 0, CREST);
  });
  rect(0, LEN, CREST, HALF);
  rect(0, LEN, HALF, 2 * HALF);
  return out;
}

export function openRoof(d: Detail, base: number, fallback: Surf) {
  const R0 = d.roof, dir = R0.box.cz > ZM ? 1 : -1, Y = base + EAVE;
  const gable = d.gables?.find((q) => q.surf)?.surf ?? fallback;
  const W = (u: number, h: number, v: number): P3 => [X0 + u, Y + h, ZM + dir * v];
  const walls: Detail['roof']['walls'] = [];
  const wall = (pts: P3[], nx: number, nz: number, surf: Surf) => {
    const a = pts[0], b = pts[1];
    const e = edgeAB([a[0], a[2]], [b[0], b[2]]);
    walls.push({ e: e.nx * nx + e.nz * nz > 0 ? e : edgeAB([b[0], b[2]], [a[0], a[2]]), pts, surf });
  };
  const g = main(GAP), foot = FLOOR - EAVE;
  for (const east of [false, true]) {
    const U = (u: number) => (east ? LEN - u : u);
    wall([W(U(0), 0, GAP), W(U(0), 0, 2 * HALF), W(U(0), RISE, HALF), W(U(0), g, GAP)], east ? 1 : -1, 0, gable);
    wall([W(U(0), 0, GAP), W(U(GAP), g, GAP), W(U(0), g, GAP)], 0, -dir, gable);
  }
  for (const [a, b, h] of COURTS) {
    const u0 = a - X0, u1 = b - X0, top = main(h);
    wall([W(u0, foot, h), W(u1, foot, h), W(u1, top, h), W(u0, top, h)], 0, -dir, COURT);
    if (dir > 0) for (const [u, nx] of [[u0, 1], [u1, -1]]) wall([W(u, foot, -h), W(u, foot, h), W(u, top, h), W(u, top, -h)], nx, 0, COURT);
  }
  d.roof = {
    ...R0, faces: pieces().map((p) => p.map((q) => W(q[0], q[1], q[2]))), walls, withGable: undefined,
    ridges: [[W(0, RISE, HALF), W(LEN, RISE, HALF)]],
    heightAt: (x, z) => base + roofY(x, z),
  };
  d.gables = undefined;
}

const level = (g: Brush, x0: number, x1: number, z0: number, z1: number, y: number, up = 1, ao = 1) => g.quad([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], 0, up, 0, ao);
const along = (g: Brush, x0: number, x1: number, y0: number, y1: number, z: number, f: number, ao = 1, ao1 = ao) => g.quad([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], 0, 0, f, ao, ao1);

function walkway(g: Brush, x0: number, x1: number, z0: number, z1: number) {
  const f = Math.sign(z1 - z0);
  g.use(SLAB);
  level(g, x0, x1, Math.min(z0, z1), Math.max(z0, z1), WALK);
  if (!g.hi) return;
  along(g, x0, x1, WALK - 0.2, WALK, z1, f, 0.9);
  g.use(IRON);
  along(g, x0, x1, WALK + 0.96, WALK + 1.05, z1, f);
  const n = Math.round((x1 - x0) / (g.close ? 2 : 3));
  for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; along(g, x, x + 0.05, WALK, WALK + 0.96, z1, f); }
}

export function courts(k: SiteKit, white: Surf) {
  worldPart(k, 0, 0, 0, (g) => {
    for (let i = 0; i < (g.lod > 1 ? 0 : 2); i++) {
      const a = COURTS[i][1], b = COURTS[i + 1][0];
      if (g.hi) {
        g.use(white).cube(a, b, EAVE - 0.2, HEAD_TOP, ZM - HEAD, ZM + HEAD, 0, L | R);
        g.use(DECK).cube(a - 0.12, b + 0.12, HEAD_TOP, HEAD_TOP + 0.14, ZM - HEAD - 0.12, ZM + HEAD + 0.12, 0, L | R | T);
      } else {
        g.use(white);
        for (const [x, f] of [[a, -1], [b, 1]]) g.quad([x, EAVE, ZM - HEAD, x, EAVE, ZM + HEAD, x, HEAD_TOP, ZM + HEAD, x, HEAD_TOP, ZM - HEAD], f, 0, 0);
        g.use(DECK); level(g, a, b, ZM - HEAD, ZM + HEAD, HEAD_TOP);
      }
    }
    for (const [a, b, h] of COURTS) {
      g.use(SLAB, 0.75); level(g, a, b, ZM - h, ZM + h, FLOOR, 1, 0.6);
      if (g.lod > 1) continue;
      walkway(g, a, b, ZM - h, ZM - h + 1.1);
      if (h > 2) walkway(g, a, b, ZM + h, ZM + h - 1.0);
      if (!g.hi) continue;
      const top = EAVE + main(h), n = Math.round((b - a) / 3.4);
      for (const s of [-1, 1]) {
        const z = ZM + s * (h - 0.03);
        g.use(TRIM); along(g, a, b, top - 0.2, top, z, -s);
        g.use(COURT, 0.8); along(g, a, b, FLOOR, WALK - 0.2, ZM + s * (h - 0.015), -s, 0.4, 0.8);
        g.use(DOOR);
        for (let i = 0; i < n; i++) {
          const x = a + ((b - a) * (i + 0.5)) / n;
          along(g, x - 0.5, x + 0.5, WALK + 0.1, WALK + 2.2, z, -s);
          if (g.close) along(g, x - 0.5, x + 0.5, FLOOR + 0.1, FLOOR + 2.2, z, -s);
        }
      }
    }
    if (g.hi) for (const [x, s] of [[X0, -1], [X1, 1]]) {
      const e = x + s * 0.3, y = EAVE - 0.3 * PITCH;
      g.use(k.masses[0].roofFinish).quad([x, EAVE, ZM - GAP, x, EAVE, ZM + GAP, e, y, ZM + GAP, e, y, ZM - GAP], s * 0.3, 1, 0);
      g.use(TRIM).quad([e, y - 0.18, ZM - GAP, e, y - 0.18, ZM + GAP, e, y, ZM + GAP, e, y, ZM - GAP], s, 0, 0);
      level(g, Math.min(x, e), Math.max(x, e), ZM - GAP, ZM + GAP, y - 0.18, -1, 0.8);
    }
  });
}
