import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CAST: Surf = { s: SURF.dressed, c: 0xddd2bd };
const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const ROOF: Surf = { s: SURF.shingle, c: 0x5a5b5e };
const SAGE: Surf = { s: SURF.siding, c: 0xb8b99c };
const DARK: Surf = { s: SURF.plain, c: 0x2a2b2c };

const IRON: Surf = { s: SURF.metal, c: 0x2c2c2c };
const GOLD: Surf = { s: SURF.metal, c: 0xd2a640 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };

const C1 = 5.75, C2 = 10.2, GF = 3.4, FH = 3.0, BAY = 0.8, DRIVE = 12, G0 = 4.3, G1 = 11.8, DOOR = 13.38;
const PAVE: Surf = { s: SURF.concrete, c: 0x9c988f };
const CAVE: Surf = { s: SURF.concrete, c: 0x3e3c3a };

function arch(b: MeshBuf, e: Edge, s0: number, s1: number, spring: number, rise: number, top: number, o: number, n: number, key: boolean, back = 0) {
  const mid = (s0 + s1) / 2, hw = (s1 - s0) / 2, R = (hw * hw + rise * rise) / (2 * rise), cy = spring + rise - R;
  const Y = (s: number) => cy + Math.sqrt(Math.max(0, R * R - (s - mid) ** 2));
  b.paint(CAST);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, ya = Y(a), yc = Y(c);
    b.faceTo([at(e, a, ya, o), at(e, c, yc, o), at(e, c, top, o), at(e, a, top, o)], e.nx, 0, e.nz);
    if (n > 4) b.faceTo([at(e, a, ya, o), at(e, c, yc, o), at(e, c, yc, back), at(e, a, ya, back)], 0, -1, 0);
  }
  if (n > 4) {
    b.faceTo([at(e, s0, top, o), at(e, s1, top, o), at(e, s1, top, back), at(e, s0, top, back)], 0, 1, 0);
    b.faceTo([at(e, s0, spring, back), at(e, s0, spring, o), at(e, s0, top, o), at(e, s0, top, back)], -e.tx, 0, -e.tz);
    b.faceTo([at(e, s1, spring, back), at(e, s1, spring, o), at(e, s1, top, o), at(e, s1, top, back)], e.tx, 0, e.tz);
  }
  if (key) b.paint({ s: CAST.s, c: shade(CAST.c, 0.93) }).ebox(e, mid - 0.17, mid + 0.17, spring + rise - 0.06, top + 0.04, o, o + 0.07);
}

function gable(b: MeshBuf, e: Edge, c: number, hw: number, y: number, rise: number, o: number, depth: number, wall: Surf, lod: number) {
  const ov = 0.45, k = rise / hw, back = o - depth;
  b.paint(wall).faceTo([at(e, c - hw, y - 0.2, o), at(e, c + hw, y - 0.2, o), at(e, c + hw, y, o), at(e, c, y + rise, o), at(e, c - hw, y, o)], e.nx, 0, e.nz);
  const f = o + ov, lo = y - ov * k, w = hw + ov;
  for (const d of [-1, 1]) {
    const nx = e.tx * d, nz = e.tz * d;
    b.paint(ROOF).faceTo([at(e, c + d * w, lo, f), at(e, c, y + rise + 0.02, f), at(e, c, y + rise + 0.02, back), at(e, c + d * w, lo, back)], nx, 1, nz);
    if (lod < 2) {
      b.paint(WHITE);
      b.faceTo([at(e, c + d * w, lo, f), at(e, c, y + rise, f), at(e, c, y + rise - 0.24, f), at(e, c + d * w, lo - 0.24, f)], e.nx, 0, e.nz);
      b.faceTo([at(e, c + d * w, lo - 0.24, f), at(e, c, y + rise - 0.24, f), at(e, c, y + rise - 0.24, o), at(e, c + d * w, lo - 0.24, o)], -nx * 0.5, -1, -nz * 0.5);
    }
  }
  if (lod < 2) b.paint(WHITE).ebox(e, c - hw - 0.1, c + hw + 0.1, y - 0.28, y + 0.02, -0.2, o + 0.2);
}

function disc(b: MeshBuf, e: Edge, c: number, y: number, r: number, o: number, n: number) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push(at(e, c + Math.cos(a) * r, y + Math.sin(a) * r, o)); }
  b.faceTo(p, e.nx, 0, e.nz);
}

function rim(b: MeshBuf, e: Edge, y: number, lod: number) {
  const L = e.len, D = 26.2, ov = 0.6, run = 3.4, h = 1.9;
  const ring = (i: number, yy: number): P3[] => [at(e, i, yy, -i), at(e, L - i, yy, -i), at(e, L - i, yy, i - D), at(e, i, yy, i - D)];
  const out = ring(-ov, y), top = ring(run, y + h), low = ring(-ov, y - 0.3), wall = ring(0, y - 0.3), foot = ring(run, y);
  const dirs: [number, number][] = [[e.nx, e.nz], [e.tx, e.tz], [-e.nx, -e.nz], [-e.tx, -e.tz]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, [dx, dz] = dirs[i];
    b.paint(ROOF).faceTo([out[i], out[j], top[j], top[i]], dx, 1.5, dz);
    if (lod < 2) {
      b.paint(WHITE).faceTo([low[i], low[j], out[j], out[i]], dx, 0, dz);
      b.faceTo([low[i], low[j], wall[j], wall[i]], 0, -1, 0);
      b.paint({ s: SURF.membrane, c: 0x4a4b4d }).faceTo([foot[i], foot[j], top[j], top[i]], -dx, 0, -dz);
    }
  }
}

const A: XZ = [651.9, 180], B: XZ = [633.1, 180.4];

function balcony(b: MeshBuf, e: Edge, y: number, lod: number) {
  if (lod === 2) return;
  const hw = 1.5, n = lod ? 3 : 8, out = (t: number) => -0.25 + 0.55 * Math.sin(Math.PI * t), S = (t: number) => C1 - hw + 2 * hw * t;
  const top = (t: number, h: number, i = 0) => at(e, S(t), y + h, out(t) - i);
  b.paint(CAST);
  const ring = (h: number) => [at(e, S(0), y + h, -BAY), ...Array.from({ length: n + 1 }, (_, i) => top(i / n, h)), at(e, S(1), y + h, -BAY)];
  b.faceTo(ring(0), 0, 1, 0);
  b.faceTo(ring(-0.22), 0, -1, 0);
  for (let i = 0; i < n; i++) b.faceTo([top(i / n, -0.22), top((i + 1) / n, -0.22), top((i + 1) / n, 0), top(i / n, 0)], e.nx, 0, e.nz);
  b.paint(IRON);
  for (let i = 0; i < n; i++) for (const h of lod ? [1.0] : [0.12, 1.0]) {
    const q = [top(i / n, h, 0.06), top((i + 1) / n, h, 0.06), top((i + 1) / n, h + 0.06, 0.06), top(i / n, h + 0.06, 0.06)];
    b.faceTo(q, e.nx, 0, e.nz);
    if (!lod) b.faceTo(q, -e.nx, 0, -e.nz);
  }
  const m = lod ? 4 : 22;
  for (let i = 1; i < m; i++) {
    const t = i / m, w = (lod ? 0.05 : 0.018) / (2 * hw);
    b.faceTo([top(t - w, 0.15, 0.06), top(t + w, 0.15, 0.06), top(t + w, 1.0, 0.06), top(t - w, 1.0, 0.06)], e.nx, 0, e.nz);
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const e = edgeAB(A, B);
  for (const u of [3.6, 7.85]) k.m.ebox(e, u - 0.65, u + 0.65, k.mass.y0 - 0.3, k.mass.y1, 0, 0.6, 3);
  k.m.ebox(e, 7.2, 8.6, k.mass.y0 - 0.5, k.mass.y0 + 3.1, -0.6, 0, 3);
}

const curb = (e: Edge, s: number) => { const [x, z] = pt2(e, s); return z - (174.13 + (644 - x) * 0.009); };

function forecourt(k: MassSite, e: Edge) {
  const b = k.m, far = k.lod > 0;
  const g = (s: number, o: number, lift: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + lift, z]; };
  const quad = (p: P3, q: P3, r: P3, t: P3) => b.faceTo([p, q, r, t], 0, 1, 0);
  const edge = (s: number) => curb(e, s) - 2.2;
  const n = far ? 1 : 8, O = far ? [-0.8, 9] : [-0.8, 0.5, 2, 9];
  const F = (i: number, j: number) => { const s = (e.len * i) / n; return g(s, Math.min(O[j], edge(s)), 0.07); };
  b.paint(PAVE);
  for (let i = 0; i < n; i++) for (let j = 0; j < O.length - 1; j++) quad(F(i, j), F(i + 1, j), F(i + 1, j + 1), F(i, j + 1));
  const skirt = (p: P3, q: P3, d: number) => b.faceTo([p, q, [q[0], q[1] - 0.3, q[2]], [p[0], p[1] - 0.3, p[2]]], e.tx * d, 0, e.tz * d);
  if (!far) { skirt(F(0, 0), F(0, O.length - 1), -1); skirt(F(n, 0), F(n, O.length - 1), 1); }
  const rows: [number, number, number][] = far ? [[-2.2, 0.07, 0], [-0.2, 0.19, 0.5], [0.7, 0.05, 0.9]] : [[-2.2, 0.07, 0], [-1.2, 0.08, 0], [-0.35, 0.19, 0.4], [0.02, 0.19, 0.6], [0.7, 0.05, 0.9]];
  const m = far ? 1 : 4;
  const P = (r: number, i: number) => { const [d, lift, fl] = rows[r], s = G0 - 0.2 - fl + ((G1 - G0 + 0.4 + 2 * fl) * i) / m; return g(s, curb(e, s) + d, lift); };
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < m; i++) quad(P(r, i), P(r, i + 1), P(r + 1, i + 1), P(r + 1, i));
  if (!far) for (let r = 1; r < rows.length - 1; r++) { skirt(P(r, 0), P(r + 1, 0), -1); skirt(P(r, m), P(r + 1, m), 1); }
}

function garage(k: MassSite, e: Edge, stone: Surf) {
  const b = k.m, y0 = k.mass.y0, top = k.detail.hollows?.[0]?.top ?? y0 + 3, lod = k.lod;
  b.paint(stone);
  if (lod === 2) b.wall(e, 7.2, 8.6, y0 - 0.5, top + 0.05, 0, 0, 0.6);
  else b.ebox(e, 7.2, 8.6, y0 - 0.5, top + 0.05, -0.6, 0.6, 3);
  if (lod === 2) { b.paint({ s: CAVE.s, c: 0x2e2d2b }).wall(e, G0, G1, y0 - 0.5, top, 0, 0, -DRIVE + 0.03); return; }
  b.paint({ s: CAVE.s, c: 0x403e3b });
  b.faceTo([at(e, G0 + 0.03, y0 - 0.5, -0.5), at(e, G0 + 0.03, y0 - 0.5, -DRIVE), at(e, G0 + 0.03, top, -DRIVE), at(e, G0 + 0.03, top, -0.5)], e.tx, 0, e.tz);
  b.faceTo([at(e, G1 - 0.03, y0 - 0.5, -0.5), at(e, G1 - 0.03, y0 - 0.5, -DRIVE), at(e, G1 - 0.03, top, -DRIVE), at(e, G1 - 0.03, top, -0.5)], -e.tx, 0, -e.tz);
  b.paint({ s: CAVE.s, c: 0x2e2d2b }).wall(e, G0, G1, y0 - 0.5, top, 0, 0, -DRIVE + 0.03);
  b.paint({ s: SURF.concrete, c: 0x55534f });
  const fl = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.09, z]; };
  const steps = lod ? [-0.7, -DRIVE] : [-0.7, -3, -6, -9, -DRIVE];
  for (let i = 0; i < steps.length - 1; i++) b.faceTo([fl(G0, steps[i]), fl(G1, steps[i]), fl(G1, steps[i + 1]), fl(G0, steps[i + 1])], 0, 1, 0);
  b.paint({ s: SURF.plain, c: 0xb8b4a8 });
  for (const s of [G0 + 0.5, G1 - 0.5, 7.9]) for (let i = 1; i < steps.length - 1; i++) {
    const up = (u: number, o: number): P3 => { const p = fl(u, o); return [p[0], p[1] + 0.02, p[2]]; };
    b.faceTo([up(s - 0.06, steps[i]), up(s + 0.06, steps[i]), up(s + 0.06, steps[i + 1]), up(s - 0.06, steps[i + 1])], 0, 1, 0);
  }
  b.paint(CAVE);
  b.faceTo([at(e, G0, top - 0.03, -0.5), at(e, G1, top - 0.03, -0.5), at(e, G1, top - 0.03, -DRIVE), at(e, G0, top - 0.03, -DRIVE)], 0, -1, 0);
  for (const o of lod ? [] : [-3, -7.5]) {
    b.ebox(e, G0, G1, top - 0.4, top, o - 0.2, o + 0.2, 2);
    b.ebox(e, 7.7, 8.1, y0 - 0.5, top - 0.4, o - 0.2, o + 0.2, 3);
  }
  b.paint(LAMP);
  for (const c of [C1, C2]) for (const o of lod ? [-5.2] : [-1.6, -5.2, -9.8]) b.ebox(e, c - 0.6, c + 0.6, top - 0.2, top - 0.08, o - 0.1, o + 0.1, 2);
  b.paint({ s: SURF.plain, c: 0xcfc8b8 });
  for (const s of lod ? [] : [7.0, 8.8]) { const [x, z] = pt2(e, s, 0.3); b.cyl(x, y0 - 0.3, z, 0.09, 0.09, 1.3, lod ? 5 : 8); }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const b = k.m, lod = k.lod, y0 = k.mass.y0, y1 = k.mass.y1;
  const e = edgeAB(A, B);
  rim(b, e, y1, lod);
  gable(b, e, 7.9, 4.5, y1, 3.1, 0.62, 5.8, SAGE, lod);
  gable(b, e, C1, 3.4, y1, 2.35, 1.05, 4.4, SAGE, lod);
  const brick = k.detail.style.wall, west = edgeAB(B, pt2(e, e.len, -26.2));
  if (lod < 2) for (const s of [10.1, 19.6]) gable(b, west, s, 2.2, y1, 1.6, 0.62, 3.8, brick, lod);
  if (lod < 2) gable(b, edgeAB(pt2(e, 0, -26.2), A), 26.2 - 14.3, 2.3, y1, 1.7, 0.62, 3.8, brick, lod);
  for (const f of [0, 1, 2]) balcony(b, e, y0 + GF + f * FH + (f ? 0.1 : 0.12), lod);
  const n = lod === 2 ? 1 : lod ? 4 : 10, key = lod === 0;
  const stone = k.detail.style.ground?.wall ?? CAST;
  for (const [c, hw] of [[C1, 1.45], [C2, 1.6]]) {
    arch(b, e, c - hw - 0.05, c + hw + 0.05, y0 + 2.55, 0.4, y0 + GF - 0.1, 0.25, n, key, -0.5);
    if (lod) continue;
    b.paint(stone);
    b.ebox(e, c - hw - 0.3, c - hw + 0.02, y0 - 0.4, y0 + 2.8, -0.5, 0.2, 3);
    b.ebox(e, c + hw - 0.02, c + hw + 0.3, y0 - 0.4, y0 + 2.8, -0.5, 0.2, 3);
  }
  garage(k, e, stone);
  forecourt(k, e);
  if (lod === 2) return;
  b.paint(stone);
  if (!lod) {
  b.ebox(e, DOOR - 1.05, DOOR - 0.8, y0 - 0.3, y0 + 2.75, -0.7, 0.12, 3);
  b.ebox(e, DOOR + 0.8, DOOR + 1.05, y0 - 0.3, y0 + 2.75, -0.7, 0.12, 3);
  b.ebox(e, DOOR - 1.05, DOOR + 1.05, y0 + 2.7, y0 + 3.0, -0.7, 0.12);
  b.paint({ s: SURF.plain, c: 0x8a7a62 }).relief(e, DOOR + 1.25, DOOR + 1.5, y0 + 1.4, y0 + 1.65, 0.04);
  }
  disc(b.paint(WHITE), e, 7.9, y1 + 2.15, 0.36, 0.65, lod ? 8 : 14);
  disc(b.paint(DARK), e, 7.9, y1 + 2.15, 0.25, 0.68, lod ? 8 : 14);
  for (const f of lod ? [] : [1, 2]) arch(b, e, C1 - 1.5, C1 + 1.5, y0 + GF + f * FH - 0.5, 0.28, y0 + GF + f * FH - 0.1, -0.3, n, key, -BAY);
  b.paint(CAST).relief(e, 0, 2.95, y0 + GF - 0.25, y0 + GF + 0.05, 0.05, !!lod);
  b.relief(e, C2 + 1.75, e.len, y0 + GF - 0.25, y0 + GF + 0.05, 0.05, !!lod);
  const sc = 15.3, sy = y0 + 8.4;
  b.paint(GOLD);
  for (let i = -3; i <= 3; i += lod ? 3 : 1) {
    const a = (i / 3) * 1.1, p = (r: number, da: number) => at(e, sc + Math.sin(a + da) * r, sy + Math.cos(a + da) * r, 0.08);
    b.faceTo([p(0.12, -0.3), p(0.12, 0.3), p(0.7 - Math.abs(i) * 0.06, 0)], e.nx, 0, e.nz);
  }
  if (!lod) for (const [text, s, y, w, h] of [['The Nevadan', sc, 8.05, 4.8, 0.85], ['903', 13.0, 3.9, 0.9, 0.4]] as const)
    k.signs.push({ text, p: at(e, s, y0 + y, 0.1), nx: e.nx, nz: e.nz, w, h, fg: 0xe6dcc6, bg: brick.c, serif: true, lit: false, bare: { depth: 0.05, layers: 3, markColor: 0xe9e6df, shadow: 0x2a1812 } });
  const front = D.wallsFacing(k, 'N')[0];
  if (!front) return;
  const wins = D.windows(k, front, { all: true });
  for (const q of wins) {
    if (q.y0 < y0 + GF) continue;
    const f = q.wall.e, o = q.o + 0.03, h = q.y1 - q.y0;
    b.paint(WHITE);
    if (Math.abs(q.s - C1) < 1) continue;
    const m = q.y1 - h * 0.42, bar = (s0: number, s1: number, a: number, z: number) => b.wall(f, s0, s1, a, z, 0, 0, o);
    bar(q.s0, q.s1, m - 0.04, m + 0.04);
    if (lod) continue;
    bar(q.s0, q.s1, (m + q.y1) / 2 - 0.02, (m + q.y1) / 2 + 0.02);
    for (const t of [1, 2]) { const s = q.s0 + ((q.s1 - q.s0) * t) / 3; bar(s - 0.02, s + 0.02, m, q.y1); }
  }
  if (lod) return;
  b.paint(WHITE);
  for (const c of [1.75, C2]) for (const d of [-0.62, 0.62]) b.relief(e, c + d - 0.06, c + d + 0.06, y0 + GF + 0.9, y1 - 0.3, 0.05);
}

export default { id: 'osm:way/175628242', keepCorrections: true, draw, collide } satisfies Site;
