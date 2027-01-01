import { groundAt, paint, type Plan } from '../fixes/foellinger-kit.ts';
import * as R from '../realism/mf-craft-rails.ts';
import { at, edgeAB, mixc, pt2, shade, SURF, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';

const COURT = paint(0xb4b0a7, SURF.concrete);
const STEP = paint(0xbcb8af, SURF.concrete);
const NOSE = paint(0xc8c4bb, SURF.concrete);
const SAWCUT = paint(0x8f8b83, SURF.concrete);
const BAND = paint(0x9a4a3a, SURF.brick);
const TURF = paint(0x58752f, SURF.foliage);
const COVER = paint(0x4c5a30, SURF.foliage);
const STEEL = paint(0xb4b8bb, SURF.metal);
const CARD = paint(0x2a2c2e, SURF.metal);
const GLOW = paint(0x9a8266, SURF.lamp);
const POST = paint(0x4a4642, SURF.metal);
const STONE = paint(0xbdb7aa, SURF.concrete);

const SX = 104.0, SZ = -729.5, EX = 110.0, EZ = -727.6, NZ = -733.8;
const southZ = (x: number) => (x <= SX ? SZ : SZ + ((x - SX) / (EX - SX)) * (EZ - SZ));
const TOWER = edgeAB([108.7, -743.4], [112.1, -751.8]);
const WALK0 = 1.6, WALK1 = 3.8, HOLD = 2, FALL = 10;
const off = (s: number, o: number) => pt2(TOWER, s, o + (o > 0 ? Math.max(0, s - HOLD) * 0.3 : 0));
const W0 = off(0, WALK0), W1 = off(0, WALK1), H0 = off(HOLD, WALK0), H1 = off(HOLD, WALK1);
const RING: XZ[] = [[101.0, SZ], [SX, SZ], [EX, EZ], [EX, NZ], W1, H1, H0, [108.6, -743.4], [106.1, -743.4], [106.1, -741.9]];
const BED: XZ[] = [[107.9, -735.6], [108.6, -734.9], [110.0, -734.8], [110.5, -735.0], [112.25, -740.0], [111.4, -740.7], [110.3, -740.6], [109.4, -739.8]];
const STRIP: XZ[] = [[108.6, -743.4], W0, H0, off(HOLD, -0.1)];
const TREAD = 0.46, BANK = 1.7, SOIL = 0.02;

function eased(b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, ch: number) {
  const y = y1 - ch;
  b.ebox(e, s0, s1, y0, y, o0, o1, 3);
  const lo: P3[] = [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)];
  const hi: P3[] = [at(e, s0 + ch, y1, o0 + ch), at(e, s1 - ch, y1, o0 + ch), at(e, s1 - ch, y1, o1 - ch), at(e, s0 + ch, y1, o1 - ch)];
  b.faceTo(hi, 0, 1, 0);
  for (let i = 0; i < 4; i++) b.faceTo([lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]], 0, 1, 0);
}

export function court(f: Plan, i: number, top: number) {
  const Y = f.m.base, foot = Y - 1.2;
  const g = (x: number, z: number) => groundAt(f.m, x, z);
  const ground = (e: Edge, s: number, o: number) => g(...pt2(e, s, o));
  const e = edgeAB(RING[2], RING[3]), n = Math.max(2, Math.ceil((top - ground(e, e.len / 2, 1.0)) / 0.15));
  const run = (n - 1) * TREAD, low = Math.min(top - 0.2, ground(e, e.len / 2, run + 0.1)), rise = (top - low) / n;
  const ramp: P3[] = [at(e, 0, top, 0), at(e, e.len, top, 0), at(e, e.len, low, run + TREAD), at(e, 0, low, run + TREAD)];
  const posts: XZ[] = [[106.0, -735.2], [106.7, -737.0], [107.4, -738.8]];
  const reader: XZ = [106.3, -733.6];
  const lamps: XZ[] = [[109.7, -734.3], [109.6, -727.95]];
  const bench = edgeAB([107.95, -737.4], [108.6, -739.2]);
  const tone = (s: Surf, k: number) => paint(shade(s.c, k), s.s);

  const rails = (k: MassSite) => {
    const h = R.frame(k, undefined, { base: 0 }), look = { surf: R.FINISH.aluminium, r: 0.02, ext: 0.3, ends: 'loop' as const, fill: 'none' as const };
    for (const t of [0.04, 0.5, 0.96]) { const s = t * e.len; R.handrail(h, [at(e, s, top, 0), at(e, s, low + rise, run - 0.1)], look); }
  };
  const turned = (b: MeshBuf, x: number, z: number, y: number, h: number, r0: number, r1: number, seg: number, k0: number, k1: number, cap = false) => {
    const v0 = b.nv;
    b.paint(POST).cyl(x, y, z, r0, r1, h, seg, cap);
    for (let v = v0; v < b.nv; v++) {
      const k = b.f[v * 10 + 1] > y + h / 2 ? k1 : k0;
      for (let c = 0; c < 3; c++) b.c[v * 4 + c] = Math.min(255, b.c[v * 4 + c] * k);
    }
  };
  const fittings = (b: MeshBuf, fine: boolean) => {
    const seg = fine ? 12 : 6;
    for (const [x, z] of posts) {
      if (!fine) { b.paint(POST).cyl(x, top, z, 0.075, 0.07, 0.75, seg); continue; }
      turned(b, x, z, top, 0.025, 0.11, 0.105, seg, 0.8, 0.9);
      turned(b, x, z, top + 0.025, 0.03, 0.105, 0.078, seg, 0.9, 0.9);
      turned(b, x, z, top + 0.055, 0.25, 0.078, 0.078, seg, 0.85, 1.05);
      turned(b, x, z, top + 0.305, 0.3, 0.078, 0.078, seg, 1.05, 1.15);
      turned(b, x, z, top + 0.605, 0.035, 0.07, 0.07, seg, 0.6, 0.6);
      turned(b, x, z, top + 0.64, 0.06, 0.08, 0.08, seg, 1.2, 1.35);
      turned(b, x, z, top + 0.7, 0.035, 0.08, 0.065, seg, 1.4, 1.6);
      turned(b, x, z, top + 0.735, 0.02, 0.065, 0.035, seg, 1.6, 1.7, true);
    }
    for (const [x, z] of lamps) {
      if (fine) turned(b, x, z, top, 0.04, 0.11, 0.085, seg, 0.8, 0.9);
      turned(b, x, z, top, 0.62, 0.08, 0.08, seg, 0.85, 1.15);
      b.paint(GLOW).cyl(x, top + 0.62, z, 0.065, 0.065, 0.1, seg, false);
      turned(b, x, z, top + 0.72, 0.03, 0.092, 0.092, seg, 1.1, 1.3);
      turned(b, x, z, top + 0.75, 0.03, 0.092, 0.06, seg, 1.4, 1.6, true);
    }
    if (!fine) {
      b.paint(tone(STONE, 0.88));
      for (const s of [0.35, bench.len - 0.35]) b.ebox(bench, s - 0.15, s + 0.15, top, top + 0.34, -0.2, 0.2, 3);
      b.paint(STONE).ebox(bench, 0, bench.len, top + 0.34, top + 0.46, -0.26, 0.26);
      return;
    }
    for (const s of [0.38, bench.len - 0.38]) {
      b.paint(tone(STONE, 0.78)).ebox(bench, s - 0.17, s + 0.17, top, top + 0.06, -0.21, 0.21, 1);
      const ring = (y: number, a: number, c: number): P3[] => [at(bench, s - a, y, -c), at(bench, s + a, y, -c), at(bench, s + a, y, c), at(bench, s - a, y, c)];
      const lo = ring(top + 0.06, 0.15, 0.19), hi = ring(top + 0.33, 0.12, 0.16), [cx, cz] = pt2(bench, s, 0);
      b.paint(tone(STONE, 0.88));
      for (let j = 0; j < 4; j++) {
        const m = (j + 1) % 4;
        b.faceTo([lo[j], lo[m], hi[m], hi[j]], (lo[j][0] + lo[m][0]) / 2 - cx, 0, (lo[j][2] + lo[m][2]) / 2 - cz);
      }
    }
    b.paint(tone(STONE, 0.9));
    eased(b, bench, 0, bench.len, top + 0.33, top + 0.46, -0.26, 0.26, 0.035);
    const v0 = b.nv, N = 8, M = 3;
    for (let a = 0; a <= N; a++) for (let c = 0; c <= M; c++) {
      const u = a / N, w = c / M, p = at(bench, 0.035 + u * (bench.len - 0.07), top + 0.463, -0.225 + w * 0.45);
      const mid = Math.sin(u * Math.PI) * Math.sin(w * Math.PI), fleck = ((a * 7 + c * 3) % 5) / 4;
      b.paint(paint(mixc(shade(STONE.c, 0.9 + mid * 0.16), 0x8a8272, (1 - mid) * 0.25 * fleck), STONE.s));
      b.v(p[0], p[1], p[2], 0, 1, 0, u * bench.len, w * 0.45);
    }
    for (let a = 0; a < N; a++) for (let c = 0; c < M; c++) {
      const p = v0 + a * (M + 1) + c, q = p + M + 1;
      b.q(p, q, q + 1, p + 1);
    }
  };

  const bank = (b: MeshBuf, line: XZ[], reach: number[], lift: number[], step: number) => {
    const dir = line.map((p, j): XZ => {
      const a = j ? edgeAB(line[j - 1], p) : edgeAB(p, line[1]), c = j < line.length - 1 ? edgeAB(p, line[j + 1]) : a;
      const k = 1 / (1 + a.nx * c.nx + a.nz * c.nz);
      return [(a.nx + c.nx) * k, (a.nz + c.nz) * k];
    });
    const rows = [0, 0.35, 0.7, 1];
    const sect = (p: XZ, d: XZ, r: number, h: number): P3[] => rows.map((t) => {
      const x = p[0] + d[0] * r * t, z = p[1] + d[1] * r * t, y0 = g(x, z) - 0.04, s = t * t * (3 - 2 * t), y1 = y0 + (top + SOIL - y0) * h;
      return [x, y1 + (y0 - y1) * s, z];
    });
    for (let j = 0; j + 1 < line.length; j++) {
      const A = line[j], B = line[j + 1], m = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / step));
      const mix = (u: number, p: number, q: number) => p + (q - p) * u;
      let prev: P3[] | undefined;
      for (let q = 0; q <= m; q++) {
        const u = q / m, cur = sect([mix(u, A[0], B[0]), mix(u, A[1], B[1])], [mix(u, dir[j][0], dir[j + 1][0]), mix(u, dir[j][1], dir[j + 1][1])], mix(u, reach[j], reach[j + 1]), mix(u, lift[j], lift[j + 1]));
        if (prev) for (let r = 0; r < 3; r++) b.faceTo([prev[r], cur[r], cur[r + 1], prev[r + 1]], 0, 1, 0);
        prev = cur;
      }
    }
  };
  const toeS = pt2(e, 0, run + 0.2), toeN = pt2(e, e.len, run + 0.2);
  const banks = (b: MeshBuf, step: number) => {
    bank(b, [RING[1], RING[2], toeS], [1.4, BANK, 0.4], [1, 1, 0], step);
    bank(b, [toeN, RING[3], W1, H1], [0.4, BANK, 1.3, 1.1], [0, 1, 1, 1], step);
  };

  const endY = g(...off(FALL, (WALK0 + WALK1) / 2)) + 0.04;
  const walkY = (s: number) => top + (endY - top) * Math.max(0, Math.min(1, (s - HOLD) / (FALL - HOLD)));
  const onWalk = (s: number, o: number, h = 0): P3 => { const [x, z] = off(s, o); return [x, walkY(s) + h, z]; };
  const onGround = (s: number, o: number): P3 => { const [x, z] = off(s, o); return [x, g(x, z) - 0.04, z]; };
  const falling = (b: MeshBuf, m: number) => {
    for (let j = 0; j < m; j++) {
      const a = HOLD + ((FALL - HOLD) * j) / m, c = HOLD + ((FALL - HOLD) * (j + 1)) / m;
      b.paint(tone(COURT, 0.97 + ((j * 3) % 4) * 0.018)).faceTo([onWalk(a, WALK0), onWalk(c, WALK0), onWalk(c, WALK1), onWalk(a, WALK1)], 0, 1, 0);
      b.paint(COVER).faceTo([onWalk(a, -0.1, SOIL), onWalk(c, -0.1, SOIL), onWalk(c, WALK0, SOIL), onWalk(a, WALK0, SOIL)], 0, 1, 0);
      b.faceTo([onWalk(a, WALK0, -0.1), onWalk(c, WALK0, -0.1), onWalk(c, WALK0, SOIL), onWalk(a, WALK0, SOIL)], TOWER.nx, 0, TOWER.nz);
      b.paint(TURF).faceTo([onWalk(a, WALK1, SOIL), onWalk(c, WALK1, SOIL), onGround(c, WALK1 + 1.1), onGround(a, WALK1 + 1.1)], 0, 1, 0);
    }
  };

  f.solid(i, (_k, col) => {
    col.prism(RING, foot, top);
    col.faceTo(ramp, 0, 1, 0);
    banks(col, 3);
    falling(col, 2);
    fittings(col, false);
  });

  const joint = (b: MeshBuf, a: XZ, c: XZ) => {
    const q = edgeAB(a, c), y = top + 0.006;
    if (q.len > 0.1) b.faceTo([at(q, 0, y, -0.01), at(q, q.len, y, -0.01), at(q, q.len, y, 0.01), at(q, 0, y, 0.01)], 0, 1, 0);
  };
  const wallX = (z: number) => (z > SZ ? SX : Math.min(106.2, 101.3 + (SZ - z) * 0.395));
  const eastX = (z: number) => (z > NZ ? EX : EX + ((NZ - z) / (NZ - W1[1])) * (W1[0] - EX));

  f.on(i, (kk) => {
    const k = kk as MassSite, b = k.m, lod = k.lod;
    b.paint(COURT).prism(RING, foot, top);
    banks(b.paint(TURF), lod ? 4 : 1.5);
    falling(b, lod ? 2 : 6);
    b.paint(COVER).cap([BED], top + SOIL);
    b.cap([STRIP], top + SOIL);
    if (lod === 2) { b.paint(STEP).faceTo(ramp, 0, 1, 0); return; }
    for (let j = 1; j < n; j++) {
      const y = top - j * rise;
      b.paint(tone(STEP, 0.97 + (j % 3) * 0.02)).ebox(e, 0, e.len, foot, y, (j - 1) * TREAD, j * TREAD, 1);
    }
    b.paint(BAND).faceTo([at(e, 0, top + 0.008, -0.55), at(e, e.len, top + 0.008, -0.55), at(e, e.len, top + 0.008, -0.12), at(e, 0, top + 0.008, -0.12)], 0, 1, 0);
    rails(k);
    fittings(b, !lod);
    if (lod) return;
    for (let j = 0; j < n; j++) {
      const y = top - j * rise, o = j * TREAD;
      b.paint(NOSE).faceTo([at(e, 0, y + 0.004, o - 0.05), at(e, e.len, y + 0.004, o - 0.05), at(e, e.len, y + 0.004, o), at(e, 0, y + 0.004, o)], 0, 1, 0);
      b.faceTo([at(e, 0, y + 0.004, o), at(e, e.len, y + 0.004, o), at(e, e.len, y - 0.03, o + 0.02), at(e, 0, y - 0.03, o + 0.02)], e.nx, 0.5, e.nz);
      b.paint(tone(STEP, 0.8)).wall(e, 0, e.len, y - rise, y - rise + 0.04, 0, 0, o + 0.004);
    }
    const [rx, rz] = reader;
    b.paint(STEEL).cyl(rx, top, rz, 0.035, 0.035, 1.05, 8, false);
    b.box(rx, top + 1.02, rz, 0.08, 0.2, 0.13, 1, 0, 0);
    b.paint(CARD).box(rx + 0.043, top + 1.06, rz, 0.01, 0.12, 0.09);
    if (!k.close) return;
    b.paint(GLOW).box(rx + 0.05, top + 1.15, rz, 0.01, 0.015, 0.04);
    const xs = [101.3, 104.0, 105.8, 107.6, 109.4, W1[0]];
    const zs = [EZ, SZ, -731.3, NZ, -736.2, -738.4, -740.2, W1[1]];
    for (let r = 0; r + 1 < zs.length; r++) for (let j = 0; j + 1 < xs.length; j++) {
      const z0 = zs[r], z1 = zs[r + 1];
      const lim = (x: number, z: number) => Math.max(wallX(z), Math.min(eastX(z), x));
      const x0 = lim(xs[j], z1), x1 = lim(xs[j + 1], z1);
      if (x1 - x0 < 0.05 || (!r && x1 <= SX)) continue;
      const y = top + 0.003;
      const q: P3[] = r ? [[lim(xs[j], z0), y, z0], [lim(xs[j + 1], z0), y, z0], [x1, y, z1], [x0, y, z1]]
        : [[x0, y, southZ(x0)], [x1, y, southZ(x1)], [x1, y, z1], [x0, y, z1]];
      b.paint(tone(COURT, 0.96 + (((r * 7 + j * 3) % 5) / 4) * 0.07)).faceTo(q, 0, 1, 0);
    }
    b.paint(SAWCUT);
    for (const z of zs.slice(1, -1)) joint(b, [wallX(z), z], [eastX(z) - (z >= NZ ? 0.6 : 0.05), z]);
    for (const x of xs.slice(1, -1)) joint(b, [x, southZ(x)], [x, Math.max(W1[1], SZ - (x - 101.3) / 0.395)]);
    for (let j = 0; j < 6; j++) {
      const s = HOLD + ((FALL - HOLD) * j) / 6;
      b.faceTo([onWalk(s - 0.01, WALK0, 0.006), onWalk(s + 0.01, WALK0, 0.006), onWalk(s + 0.01, WALK1, 0.006), onWalk(s - 0.01, WALK1, 0.006)], 0, 1, 0);
    }
  });
}
