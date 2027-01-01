
import { clip } from '../poly.ts';
import { FIN, hash } from '../realism/roofwork-kit.ts';
import { MODE, SURF, at, edgeAB, mixc, pt2, shade, type Edge, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';

type V2 = [number, number];
const WOOD = { s: SURF.wood, c: 0x5c3a36 }, DARK = { s: SURF.plain, c: 0x4a2e2c };
const OAK = { s: SURF.wood, c: 0x9a6238 }, STONE = { s: SURF.stone_rough, c: 0x8c8374 };
const BLOCKS = [0x8f8574, 0x857d70, 0x968c78, 0x7c766c, 0x8a7f6e, 0x888174];

const GX0 = 1406.8, GX1 = 1413.6, GZ = 952.0, RIDGE = 1413.6 - 1410.54;
const F = edgeAB([GX1, GZ], [GX0, GZ]), FW = edgeAB([GX0, GZ], [GX0, 955.4]), FE = edgeAB([GX1, 955.4], [GX1, GZ]);
const N = edgeAB([GX0, 955.4], [1402.4, 955.4]), W = edgeAB([1402.4, 955.4], [1402.4, 964.0]);
const PC = RIDGE - 0.25, HW = 1.0, DEP = 0.42;

const poly = (k: MassSite, e: Edge, p: V2[], o: number) => { if (p.length > 2) k.m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz); };
const slope = (k: MassSite) => k.m.paint(k.detail.style.roof, k.fine ? FIN.slope : 0);

function glass(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, rows: number, o: number) {
  const w = b - a, h = y1 - y0;
  const id = k.kit.id(`zook-${w.toFixed(2)}-${h.toFixed(2)}-${rows}`, { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.03, cols: 1, rows, group: 1, trimBits: 0, band: 0, lift: 0, frame: WOOD.c, frameW: 0.03, lit: 0.35, glass: 0x4a5a66 });
  k.m.paint(WOOD, id, w).wall(e, a, b, y0, y1, 0, 0, o);
}

function prow(k: MassSite) {
  const m = k.m, B = k.model.base, c = PC, y0 = B + 0.22, ym = B + 1.3, y1 = B + 3.25;
  const ring = (g: number) => [pt2(F, c - HW - g, 0), pt2(F, c, DEP + g), pt2(F, c + HW + g, 0)];
  const sides = (g: number) => { const r = ring(g); return [edgeAB(r[0], r[1]), edgeAB(r[1], r[2])]; };
  const q = (s: number, o: number, y: number): P3 => at(F, s, y, o);
  const cap = (y: number, g: number) => [q(c - HW - g, 0, y), q(c, DEP + g, y), q(c + HW + g, 0, y)];
  for (const e of sides(0)) {
    m.paint(WOOD).wall(e, 0, e.len, y0, y1, 0, 0);
    glass(k, e, 0.07, e.len - 0.07, ym + 0.04, y1 - 0.1, 3, 0.02);
    if (k.lod < 2) {
      m.paint(OAK);
      if (k.lod === 0) { const h = (ym - y0) / 2; for (let i = 0; i < 2; i++) m.wall(e, 0.07, e.len - 0.07, y0 + i * h + 0.04, y0 + (i + 1) * h - 0.03, 0, 0, 0.02); }
      else m.wall(e, 0.07, e.len - 0.07, y0 + 0.04, ym - 0.03, 0, 0, 0.02);
    }
  }
  m.paint(WOOD);
  for (const e of sides(0.14)) m.wall(e, 0, e.len, y1, y1 + 0.16, 0, 0);
  if (k.lod < 2) m.faceTo(cap(y1, 0.14), 0, -1, 0);
  m.paint({ s: SURF.metal, c: 0x5e5a5c });
  for (const g of [-1, 1]) m.faceTo([q(c + g * (HW + 0.14), 0, y1 + 0.16), q(c, DEP + 0.14, y1 + 0.16), q(c, 0, y1 + 0.4)], -g * 0.4, 1, -1);
  m.paint(STONE).faceTo(cap(y0, 0.16), 0, 1, 0);
  for (const e of sides(0.16)) m.wall(e, 0, e.len, B - 0.6, y0, 0, 0);
}

function rubble(k: MassSite, e: Edge, s: number, g: number, h: number, reach: number, seed: number) {
  const m = k.m, B = k.model.base, C = 0.3, rows = Math.round(h / C);
  const span = (j: number) => reach * (1 - 0.6 * (j / rows) ** 1.2) + (hash(j, seed) - 0.5) * 0.45;
  if (k.lod > 0) {
    m.paint(STONE);
    const p: V2[] = [[s, B - 0.6], [s + g * reach, B - 0.6], [s + g * reach * 0.8, B + h * 0.5], [s + g * reach * 0.45, B + h], [s, B + h]];
    poly(k, e, p, 0.03);
    return;
  }
  const joint = (j: number, u: number) => B + j * C + 0.06 * Math.sin(u * 4.1 + j * 2.3 + seed);
  for (let j = -2; j < rows; j++) {
    const end = span(Math.max(0, j));
    m.paint({ s: SURF.stone_rough, c: 0x6e675c }).wall(e, Math.min(s, s + g * end), Math.max(s, s + g * end), B + j * C - 0.06, B + (j + 1) * C - 0.08, 0, 0, 0.022);
    for (let u = 0, i = 0; u < end - 0.08; i++) {
      const t = hash(i, j, seed), w = Math.min(end - u, 0.3 + t * 0.45), v = u + w, lean = (hash(j, i, seed) - 0.5) * 0.03;
      const u0 = u ? u + 0.006 : 0, u1 = v - 0.006, top = j === rows - 1 ? (t - 0.5) * 0.15 : 0;
      const q = (a: number, y: number): V2 => [s + g * Math.max(0, a), y];
      m.paint({ s: SURF.stone_rough, c: BLOCKS[Math.floor(hash(j, i, seed + 9) * BLOCKS.length)] });
      poly(k, e, [q(u0, joint(j, u0) + 0.006), q(u1, joint(j, u1) + 0.006), q(u1 + lean, joint(j + 1, u1) - 0.006 + top), q(u0 + lean, joint(j + 1, u0) - 0.006 + top)], 0.03 + t * 0.01);
      u = v;
    }
  }
}

function herringbone(k: MassSite, T: number, R: number) {
  const m = k.m, wall = k.detail.style.wall, L = F.len, c = PC;
  const fit = (p: V2[]) => clip(clip(clip(clip(clip(p, (v) => v[1] - (T - 0.4)), (v) => T + (R * v[0]) / RIDGE - 0.12 - v[1]), (v) => T + (R * (L - v[0])) / (L - RIDGE) - 0.12 - v[1]), (v) => v[0]), (v) => L - v[0]);
  const step = 0.2;
  for (const g of [-1, 1]) for (let i = -24; i < 20; i++) {
    const y = T + i * step, far = 4.2;
    let p: V2[] = [[c, y], [c + g * far, y + far], [c + g * far, y + far + 0.09], [c, y + 0.09]];
    p = fit(p);
    const edge = c + g * (HW + 0.05), lid = k.model.base + 3.5;
    m.paint({ s: wall.s, c: mixc(shade(wall.c, 0.86 + 0.3 * hash(i, g, 2)), 0x7a5040, 0.2) });
    poly(k, F, clip(p, (v) => (v[0] - edge) * g), 0.015);
    poly(k, F, clip(clip(p, (v) => (edge - v[0]) * g), (v) => v[1] - lid), 0.015);
  }
}

function gableFront(k: MassSite) {
  const m = k.m, T = k.mass.y1, R = k.detail.roof.top - T, L = F.len;
  if (k.lod === 0) herringbone(k, T, R);
  if (k.lod < 2) {
    rubble(k, F, L, -1, 1.75, 1.5, 3); rubble(k, F, 0, 1, 1.2, 1.2, 7);
    rubble(k, F, PC - HW, -1, 0.7, 0.7, 11); rubble(k, F, PC + HW, 1, 0.7, 0.7, 13);
    if (k.lod === 0) {
      rubble(k, FW, 0, 1, 1.7, 1.3, 17); rubble(k, FE, FE.len, -1, 1.2, 1.1, 19);
      const B = k.model.base;
      for (const [x, h] of [[GX0, 1.75], [GX1, 1.15]] as const) for (let j = -2; j * 0.3 < h; j++) {
        m.paint({ s: SURF.stone_rough, c: BLOCKS[(j + 2) % BLOCKS.length] }).box(x, B + j * 0.3, GZ, 0.1, 0.3, 0.1, 1, 0, j * 0.3 + 0.3 < h ? 3 : 1);
      }
    }
  }
  prow(k);
  m.paint(WOOD);
  const o = 0.23, top = T + R + 0.04;
  for (const [s, run] of [[0, RIDGE], [L, L - RIDGE]] as const) {
    const g = s ? 1 : -1, x = s + g * 0.2, y = T - (0.2 * R) / run + 0.04;
    poly(k, F, [[x, y - 0.24], [RIDGE, top - 0.24], [RIDGE, top], [x, y]], o);
    if (k.lod === 0) for (let i = 1; i < 5; i++) { const t = i / 5, u = s + (RIDGE - s) * t; m.ebox(F, u - 0.05, u + 0.05, T + R * t - 0.2, T + R * t - 0.06, 0, 0.2, 2); }
  }
}

function casements(k: MassSite, e: Edge, a: number, b: number, n: number, wrapA: boolean, wrapB: boolean) {
  const m = k.m, B = k.model.base, y0 = B + 1.0, y1 = B + 2.4, w = (b - a) / n;
  m.paint(WOOD).wall(e, a, b, y0, y1, 0, 0, 0.03);
  for (let i = 0; i < n; i++) glass(k, e, a + i * w + 0.09, a + (i + 1) * w - 0.09, y0 + 0.08, y1 - 0.08, 3, 0.045);
  if (k.lod === 2) return;
  const A = a - (wrapA ? 0.16 : 0.12), Z = b + (wrapB ? 0.16 : 0.12);
  m.paint(WOOD).ebox(e, A, Z, y0 - 0.14, y0, 0, 0.16);
  m.ebox(e, a - (wrapA ? 0.08 : 0.06), b + (wrapB ? 0.08 : 0.06), y1, y1 + 0.14, 0, 0.08);
  if (k.lod > 0) return;
  for (let i = 0; i <= n; i++) { const u = Math.min(b - 0.06, Math.max(a + 0.06, a + i * w)); m.relief(e, u - 0.06, u + 0.06, y0, y1, 0.07, true); }
  const seg = 10, lo = (i: number) => y0 - 0.3 - 0.06 * Math.sin((i / seg) * Math.PI * 5);
  for (let i = 0; i < seg; i++) {
    const u = a + ((b - a) * i) / seg, v = a + ((b - a) * (i + 1)) / seg;
    poly(k, e, [[u, lo(i)], [v, lo(i + 1)], [v, y0 - 0.14], [u, y0 - 0.14]], 0.1);
  }
  for (const u of [a + 0.3, b - 0.3]) m.ebox(e, u - 0.1, u + 0.1, y0 - 0.55, y0 - 0.14, 0, 0.12);
}

function hood(k: MassSite) {
  const m = k.m, T = k.mass.y1, z = 955.4, fall = (k.detail.roof.top - T) / 3;
  const nu = k.lod === 0 ? 10 : k.lod === 1 ? 4 : 2, nv = k.lod === 0 ? 6 : k.lod === 1 ? 2 : 1;
  const x0 = 1404.7, x1 = GX0 + 0.9;
  const gable = (x: number) => T - 1 + (x - GX0) * (3.8 / 3.74);
  const under = (x: number, w: number) => Math.max(T + (w - z) * fall, x > GX0 ? gable(x) : -1e9);
  const P = (i: number, j: number, dn = 0): P3 => {
    const u = i / nu, v = j / nv, x = x0 + (x1 - x0) * u;
    const f = Math.sin(Math.PI * 0.5 * Math.min(1, u / 0.55)) ** 2;
    const reach = 0.25 + 0.7 * f, back = 0.3 + 1.2 * f, w = z + back - (back + reach) * v;
    const y0 = under(x, z + back) - 0.03, lip = T - 0.22 - 0.02 * f;
    const t = 1 - (1 - v) ** 1.8;
    return [x, Math.max(y0 + (lip - y0) * t, T + (w - z) * fall - 0.03 + 0.1 * Math.min(1, v * 4)) - dn, w];
  };
  slope(k);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
  m.paint(WOOD);
  for (let i = 0; i < nu; i++) {
    const a = P(i, nv, 0.12), b = P(i + 1, nv, 0.12);
    m.faceTo([a, b, [b[0], T - 0.46, z], [a[0], T - 0.46, z]], 0, -1, 0);
    if (k.lod < 2) m.faceTo([a, b, P(i + 1, nv), P(i, nv)], 0, 0, -1);
  }
  if (k.lod < 2) for (let j = 0; j < nv; j++) {
    const a = P(nu, j), b = P(nu, j + 1);
    m.faceTo([a, b, [b[0], Math.min(b[1], T - 0.46), b[2]], [a[0], Math.min(a[1], T - 0.46), a[2]]], 1, 0, 0);
  }
}

function walk(k: MassSite) {
  if (k.lod === 2) return;
  const n = k.lod ? 3 : 10, z0 = 955.0, z1 = 943.6;
  const X = (t: number) => 1406.0 - 1.3 * Math.sin(t * Math.PI * 0.9) * Math.min(1, t * 3);
  const P = (i: number, g: number, dn = 0): P3 => { const t = i / n, x = X(t) + g * 0.6, z = z0 + (z1 - z0) * t; return [x, k.groundY(x, z) + 0.06 - dn, z]; };
  k.m.paint({ s: SURF.concrete, c: 0xa39d92 });
  for (let i = 0; i < n; i++) {
    k.m.faceTo([P(i, -1), P(i, 1), P(i + 1, 1), P(i + 1, -1)], 0, 1, 0);
    if (k.lod === 0) for (const g of [-1, 1]) k.m.faceTo([P(i, g), P(i + 1, g), P(i + 1, g, 0.3), P(i, g, 0.3)], g, 0, 0);
  }
}

function entry(k: MassSite) {
  const d = k.doors.find((q) => q.main);
  if (!d || k.lod === 2) return;
  const e = d.wall.e, y = d.ground + d.rise, h = d.w / 2;
  k.m.paint(WOOD);
  for (const g of [-1, 1]) { const u = d.s + g * (h + 0.06); k.m.relief(e, u - 0.06, u + 0.06, y, y + d.h, 0.06, true); }
  k.m.relief(e, d.s - h - 0.12, d.s + h + 0.12, y + d.h, y + d.h + 0.12, 0.06, true);
}

const waves = new WeakMap<object, { c: number; p: P3[] }[]>();
function courses(k: MassSite) {
  const R = k.detail.roof, roof = k.detail.style.roof;
  let out = waves.get(R);
  if (!out) {
    const made: { c: number; p: P3[] }[] = [];
    out = made;
    const others = k.model.detail!.filter((d) => d !== k.detail);
    const hidden = (p: P3) => others.some((d) => { const b = d.roof.box, dx = p[0] - b.cx, dz = p[2] - b.cz; return Math.abs(dx * b.ux + dz * b.uz) < b.hl && Math.abs(-dx * b.uz + dz * b.ux) < b.hw && d.roof.heightAt(p[0], p[2]) > p[1] + 0.02; });
    const planes = new Map<string, { n: P3; pts: P3[][]; d: number }>();
    for (const f of R.faces) {
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
      const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1), n: P3 = [nx / l, ny / l, nz / l];
      if (n[1] > 0.98 || n[2] > 0.5) continue;
      const key = n.map((v) => v.toFixed(2)).join();
      let P = planes.get(key);
      if (!P) planes.set(key, (P = { n, pts: [], d: n[0] * f[0][0] + n[1] * f[0][1] + n[2] * f[0][2] }));
      P.pts.push(f);
    }
    for (const { n, pts, d } of planes.values()) {
      const h = Math.hypot(n[0], n[2]), tx = -n[2] / h, tz = n[0] / h;
      const U = (p: P3) => p[0] * tx + p[2] * tz;
      const P = (u: number, y: number, lift: number): P3 => { const w = (d + lift - n[1] * y) / h; return [tx * u + (n[0] / h) * w, y, tz * u + (n[2] / h) * w]; };
      const span = (y: number): V2 | null => {
        let a = Infinity, b = -Infinity;
        for (const f of pts) for (let i = 0; i < f.length; i++) {
          const p = f[i], q = f[(i + 1) % f.length];
          if ((p[1] - y) * (q[1] - y) > 0 || Math.abs(p[1] - q[1]) < 1e-5) continue;
          const u = U(p) + ((U(q) - U(p)) * (y - p[1])) / (q[1] - p[1]);
          a = Math.min(a, u); b = Math.max(b, u);
        }
        return b - a > 0.3 ? [a, b] : null;
      };
      const pitch = 0.36;
      const all = pts.flat().map((p): V2 => [U(p), p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const turn = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const chain = (l: V2[]) => { const c: V2[] = []; for (const p of l) { while (c.length > 1 && turn(c[c.length - 2], c[c.length - 1], p) <= 1e-6) c.pop(); c.push(p); } c.pop(); return c; };
      const hull = [...chain(all), ...chain([...all].reverse())];
      const sides = hull.map((a, i) => { const b = hull[(i + 1) % hull.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return (v: number[]) => turn(a, b, v as V2) / l - 0.04; });
      const put = (c: number, q: number[][]) => {
        for (const f of sides) { q = clip(q, f); if (q.length < 3) return; }
        made.push({ c, p: q.map(([u, y, lift]) => P(u, y, lift)) });
      };
      for (let r = 0, y = R.eave + 0.22; y < R.top - 0.45; r++, y += pitch) {
        const s = span(y - 0.15) ?? span(y + 0.1); if (!s) continue;
        const cnt = Math.max(2, Math.round((s[1] - s[0]) / 0.75));
        const wave = (u: number) => y + 0.11 * Math.sin(u * 1.5 + r * 0.9) + 0.05 * Math.sin(u * 3.1 - r * 1.7);
        for (let i = 0; i < cnt; i++) {
          const u0 = s[0] + ((s[1] - s[0]) * i) / cnt, u1 = s[0] + ((s[1] - s[0]) * (i + 1)) / cnt, y0 = wave(u0), y1 = wave(u1);
          if (hidden(P((u0 + u1) / 2, y + 0.15, 0))) continue;
          const tone = 0.9 + 0.2 * hash(i >> 1, r, 5);
          put(shade(roof.c, tone), [[u0, y0, 0.07], [u1, y1, 0.07], [u1, y1 + pitch, 0.035], [u0, y0 + pitch, 0.035]]);
          put(shade(roof.c, 0.55), [[u0, y0 - 0.02, 0.03], [u1, y1 - 0.02, 0.03], [u1, y1, 0.07], [u0, y0, 0.07]]);
        }
      }
    }
    waves.set(R, out);
  }
  k.m.paint(roof, k.fine ? FIN.slope : 0);
  for (const { c, p } of out) { k.m.col = c; k.m.faceTo(p, 0, 1, 0); }
}

function chimney(k: MassSite) {
  const m = k.m, x = 1412.1, z = 955.55, y = k.mass.y1, cap: Surf = { s: SURF.concrete, c: 0x9c968a };
  m.paint(cap).box(x, y - 0.05, z, 1.72, 0.12, 1.22, 1, 0, 0);
  m.box(x, y + 0.07, z, 1.0, 0.2, 0.65);
  if (k.lod === 2) return;
  m.paint(DARK).box(x, y + 0.27, z, 0.85, 0.16, 0.5, 1, 0, 3);
  m.paint({ s: SURF.metal, c: 0x4e4a48 }).box(x, y + 0.43, z, 1.25, 0.08, 0.9, 1, 0, 0);
}

function draw(k: MassSite) {
  const part = k.mass.part;
  if (part === 1) gableFront(k);
  if (part === 3) chimney(k);
  if (part === 0) {
    casements(k, N, N.len - 2.3, N.len, 3, false, true);
    casements(k, W, 0, 1.6, 2, true, false);
    hood(k); entry(k); walk(k);
  }
  if (k.lod === 0 && (part === 0 || part === 1)) courses(k);
}

function arrange(_: unknown, model: Model) {
  const g = model.detail?.[model.masses.findIndex((q) => q.part === 1)];
  if (g) g.roof.eaves = g.roof.eaves.filter((v) => v.rake);
  const i = model.masses.findIndex((q) => q.part === 0), d = model.detail?.[i];
  if (!d) return;
  const R = d.roof, y = R.eave, o = 0.3, lo = y - (o * (R.top - y)) / 3;
  if (!R.eaves.some((v) => !v.rake && Math.abs(v.q[0][2] - 955.4) < 0.05 && Math.abs(v.q[1][2] - 955.4) < 0.05)) {
    R.eaves = [...R.eaves,
      { q: [[GX0, y, 955.4], [1402.4, y, 955.4], [1402.4 - o, lo, 955.4 - o], [GX0, lo, 955.4 - o]], rake: false },
      { q: [[1415.4, y, 955.4], [GX1, y, 955.4], [GX1, lo, 955.4 - o], [1415.4 + o, lo, 955.4 - o]], rake: false }];
  }
}

export default {
  id: 'osm:way/402081521', keepCorrections: true, arrange, draw,
  collide: (k: MassSite) => { if (k.mass.part === 1) k.m.ebox(F, PC - HW * 0.7, PC + HW * 0.7, k.model.base - 0.5, k.model.base + 3.2, 0, DEP * 0.8); },
} satisfies Site;
