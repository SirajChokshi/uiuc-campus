import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const GRAY: Surf = { s: SURF.plain, c: 0x66635f }, DARK: Surf = { s: SURF.plain, c: 0x4f4c49 }, WHITE: Surf = { s: SURF.plain, c: 0xf1efe9 };
const IRON: Surf = { s: SURF.plain, c: 0x1f2022 }, WOOD: Surf = { s: SURF.plain, c: 0x8a7d70 }, STEP: Surf = { s: SURF.concrete, c: 0xb0aca4 };
const E = edgeAB([1181.4, -501.9], [1181.3, -511.7]), N = edgeAB([1181.3, -511.7], [1162.4, -511.5]);
const C = 4.9, HALF = 1.55, DEP = 0.9, CANT = 0.65;

const F = 1, L = 2, R = 4, T = 8, U = 16, K = 32, ALL = 31;
function blk(k: MassSite, p: Surf, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, f = ALL) {
  const m = k.m.paint(p), P = (s: number, y: number, o: number) => at(e, s, y, o);
  if (f & F) m.wall(e, a, b, y0, y1, a, y0, o1);
  if (f & K) m.faceTo([P(a, y0, o0), P(b, y0, o0), P(b, y1, o0), P(a, y1, o0)], -e.nx, 0, -e.nz);
  if (f & L) m.faceTo([P(a, y0, o0), P(a, y0, o1), P(a, y1, o1), P(a, y1, o0)], -e.tx, 0, -e.tz);
  if (f & R) m.faceTo([P(b, y0, o0), P(b, y0, o1), P(b, y1, o1), P(b, y1, o0)], e.tx, 0, e.tz);
  if (f & T) m.faceTo([P(a, y1, o0), P(b, y1, o0), P(b, y1, o1), P(a, y1, o1)], 0, 1, 0);
  if (f & U) m.faceTo([P(a, y0, o0), P(b, y0, o0), P(b, y0, o1), P(a, y0, o1)], 0, -1, 0);
}

const plan = (g: number, back = 0): [number, number][] => [[C - HALF - g, back], [C - HALF + CANT - g * 0.45, DEP + g], [C + HALF - CANT + g * 0.45, DEP + g], [C + HALF + g, back]];
const ring = (g: number, y: number, back = 0): P3[] => plan(g, back).map(([s, o]) => at(E, s, y, o));
const FACES = [0, 1, 2].map((i) => { const p = plan(0); return edgeAB(pt2(E, ...p[i]), pt2(E, ...p[i + 1])); });

function prism(k: MassSite, p: Surf, g: number, y0: number, y1: number, caps = 0, back = 0) {
  const A = ring(g, y0, back), B = ring(g, y1, back);
  k.m.paint(p);
  for (let i = 0; i < 3; i++) k.m.faceTo([A[i], A[i + 1], B[i + 1], B[i]], FACES[i].nx, 0, FACES[i].nz);
  if (caps & U) k.m.faceTo(A, 0, -1, 0);
  if (caps & T) k.m.faceTo(B, 0, 1, 0);
}

function bay(k: MassSite) {
  const B = k.model.base, lo = B + 2.95, hi = B + 9.5, st = k.detail.style;
  prism(k, GRAY, 0, lo, k.lod === 2 && !k.col ? hi + 0.18 : hi, k.lod === 2 && !k.col ? 0 : U);
  if (k.col) return;
  const eave = ring(0.3, hi + 0.18, -2.6), ridge = [at(E, C - 0.3, hi + 0.95, -0.5), at(E, C + 0.3, hi + 0.95, -0.5), at(E, C + 0.3, hi + 0.95, -2.6), at(E, C - 0.3, hi + 0.95, -2.6)];
  if (k.lod < 2) prism(k, DARK, 0.3, hi, hi + 0.18, U, -2.6);
  k.m.paint(st.roof);
  k.m.faceTo([eave[0], eave[1], ridge[0], ridge[3]], FACES[0].nx, 1, FACES[0].nz);
  k.m.faceTo([eave[1], eave[2], ridge[1], ridge[0]], E.nx, 1, E.nz);
  k.m.faceTo([eave[2], eave[3], ridge[2], ridge[1]], FACES[2].nx, 1, FACES[2].nz);
  k.m.faceTo(ridge, 0, 1, 0);

  const win = { ...st.win, frame: 0xf1efe9 };
  const rows: [number, number][] = k.lod === 2 ? [[3.4, 8.95]] : [[3.4, 5.75], [6.1, 7.4], [7.65, 8.95]];
  for (const e of FACES) {
    const a = 0.2, b = e.len - 0.2;
    for (const [y0, y1] of rows) {
      k.pane(e, a, b, B + y0, B + y1, 0.02, win, MODE.punched, WHITE);
      if (k.lod === 0) {
        const c = (a + b) / 2;
        blk(k, WHITE, e, c - 0.05, c + 0.05, B + y0, B + y1, 0.02, 0.06, F | L | R);
        blk(k, WHITE, e, a - 0.05, b + 0.05, B + y0 - 0.06, B + y0 + 0.03, 0.02, 0.07, F | T);
        blk(k, WHITE, e, a - 0.05, b + 0.05, B + y1 - 0.03, B + y1 + 0.05, 0.02, 0.06, F | U);
        for (const s of [a, b]) blk(k, WHITE, e, s - 0.05, s + 0.05, B + y0, B + y1, 0.02, 0.06, F);
      }
    }
    if (k.lod < 2) k.m.paint(st.wall).wall(e, a, b, B + 9.15, hi - 0.05, a, 0, 0.02);
  }
  if (k.lod === 2) return;
  prism(k, DARK, 0.06, lo - 0.05, lo + 0.25, U | T);
  const r0 = B + 3.35, r1 = B + 4.35, A = ring(0.22, r0), Z = ring(0.22, r1);
  k.m.paint(IRON);
  for (let i = 0; i < 3; i++) {
    const e = edgeAB([A[i][0], A[i][2]], [A[i + 1][0], A[i + 1][2]]);
    k.m.beam(Z[i], Z[i + 1], 0.05);
    if (k.lod) continue;
    k.m.beam(at(e, 0, r0 + 0.1, 0), at(e, e.len, r0 + 0.1, 0), 0.04);
    const n = Math.round(e.len / 0.14);
    for (let j = 0; j <= n; j++) blk(k, IRON, e, (j * e.len) / n - 0.012, (j * e.len) / n + 0.012, r0, r1, -0.012, 0.012, F | K);
  }
}

function hood(k: MassSite, s: number, floor: number, ground: number, inner: number) {
  const B = k.model.base, y = B + 2.7, up = B + 3.6, a = s - (inner < 0 ? 1.1 : 1.3), b = s + (inner > 0 ? 1.1 : 1.3), d = 1.35;
  blk(k, STEP, E, s - 0.95, s + 0.95, ground - 0.4, floor, -0.9, 0.55, k.lod === 2 && !k.col ? T : F | L | R | T);
  if (k.col) return;
  const P = (q: number, h: number, o: number) => at(E, q, h, o), t = 0.2;
  if (k.lod < 2) {
    const G = (q: number, o: number) => { const p = at(E, q, 0, o); p[1] = k.groundY(p[0], p[2]) + 0.05; return p; };
    k.m.paint(STEP);
    for (let o = 0.5; o < 4.3; o += 0.95) k.m.faceTo([G(s - 0.7, o), G(s + 0.7, o), G(s + 0.7, o + 0.95), G(s - 0.7, o + 0.95)], 0, 1, 0);
  }
  k.m.paint(k.detail.style.roof).faceTo([P(a, up, 0), P(b, up, 0), P(b, y + t, d), P(a, y + t, d)], E.nx, 1.5, E.nz);
  if (k.lod === 2) return;
  k.m.paint(GRAY).faceTo([P(a, y, 0), P(b, y, 0), P(b, y, d), P(a, y, d)], 0, -1, 0);
  blk(k, DARK, E, a, b, y, y + t, d, d, F);
  for (const [q, g] of [[a, -1], [b, 1]]) k.m.faceTo([P(q, y, 0), P(q, y, d), P(q, y + t, d), P(q, up, 0)], E.tx * g, 0, E.tz * g);
  const q = s + inner * 0.97;
  k.m.paint(WOOD).beam(P(q, y - 1.05, 0.02), P(q, y - 0.02, 1.1), 0.15);
  if (k.lod === 0) { blk(k, WOOD, E, q - 0.07, q + 0.07, y - 0.12, y, 0, 1.25, F | L | R | U); blk(k, WOOD, E, q - 0.07, q + 0.07, y - 1.25, y, 0, 0.1, F | L | R); }
}

function build(k: MassSite) {
  bay(k);
  for (const d of k.doors) if (d.wall.e.nx > 0.9) hood(k, d.s, d.ground + d.rise, d.ground, d.s > C ? -1 : 1);
  if (k.col || k.lod === 2) return;
  const B = k.model.base;
  blk(k, GRAY, N, 10.77, 18.83, B + 5.95, B + 6.17, 0, 0.93, F | L | R | T | U);
  blk(k, GRAY, N, 10.77, 18.83, B + 2.95, B + 3.17, 0, 0.93, F | L | R | T | U);
  blk(k, DARK, N, 10.7, 18.9, B + 8.75, B + 9.05, 0, 1.05, F | L | R | T | U);
  if (k.lod === 0) {
    blk(k, WHITE, N, 0, 0.14, B + 3.17, B + 8.7, 0, 0.03, F | R);
    blk(k, WHITE, E, E.len - 0.14, E.len, B + 3.17, B + 8.7, 0, 0.03, F | L);
    blk(k, WHITE, E, 0, 0.14, B + 3.17, B + 8.7, 0, 0.03, F | R);
  }
}

export default { id: 'osm:way/1549475885', keepCorrections: true, draw: build, collide: build } satisfies Site;
