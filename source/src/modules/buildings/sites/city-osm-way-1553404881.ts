import { SURF, mixc, shade, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const X0 = -1298.8, X1 = -1270, Z0 = 1998.1, Z1 = 2039.1;
const GRASS: Surf = { s: SURF.plain, c: 0x55702e };
const CONC: Surf = { s: SURF.concrete, c: 0x9a9993 };
const TEAL: Surf = { s: SURF.panel, c: 0x2f7a70 };
const GLASS: Surf = { s: SURF.glass, c: 0x26383a };
const FRAME: Surf = { s: SURF.metal, c: 0x2c3433 };
const FASCIA: Surf = { s: SURF.plain, c: 0xc2c6c6 };
const STACK: Surf = { s: SURF.metal, c: 0x8d9294 };

const CREST = 1.8;
const REACH = 8.0;

interface Side { ox: number; oz: number; tx: number; tz: number; nx: number; nz: number; len: number; gaps: [number, number][] }
const W = X1 - X0, L = Z1 - Z0;
const SIDES: Side[] = [
  { ox: X0, oz: Z0, tx: 1, tz: 0, nx: 0, nz: -1, len: W, gaps: [[-1283.0 - X0, -1279.6 - X0]] },
  { ox: X1, oz: Z0, tx: 0, tz: 1, nx: 1, nz: 0, len: L, gaps: [] },
  { ox: X0, oz: Z1, tx: 1, tz: 0, nx: 0, nz: 1, len: W, gaps: [[-1284.2 - X0, -1280.8 - X0]] },
  { ox: X0, oz: Z0, tx: 0, tz: 1, nx: -1, nz: 0, len: L, gaps: [[2006.5 - Z0, 2031.5 - Z0]] },
];

const prof = (lod: number): [number, number][] =>
  lod === 0 ? [[0, 1], [1.4, 1], [2.4, 0.95], [3.4, 0.82], [4.5, 0.62], [5.6, 0.4], [6.8, 0.17], [REACH, 0]]
  : lod === 1 ? [[0, 1], [2.2, 0.97], [5.2, 0.48], [REACH, 0]]
  : [[0, 1], [2.0, 1], [REACH, 0]];

function lift(k: MassSite, x: number, z: number, f: number) {
  const g = k.groundY(x, z), top = Math.max(k.model.base + CREST, g + 1.1);
  const wob = 0.5 * Math.sin(x * 0.45 + z * 0.3) + 0.5 * Math.sin(z * 0.7 - x * 0.2);
  const ff = f > 0 && f < 1 ? Math.min(1, Math.max(0, f + wob * 0.07 * Math.sin(f * Math.PI))) : f;
  return g - 0.25 + (top - g + 0.25) * ff;
}

function patch(k: MassSite, rows: P3[][]) {
  const m = k.m;
  m.paint(GRASS);
  if (k.col || k.lod > 0) {
    for (let i = 1; i < rows.length; i++) for (let j = 1; j < rows[i].length; j++) {
      const a = rows[i - 1][j - 1], b = rows[i][j - 1], c = rows[i][j], d = rows[i - 1][j];
      if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 1e-3) m.faceTo([a, c, d], 0, 1, 0);
      else m.faceTo([a, b, c, d], 0, 1, 0);
    }
    return;
  }
  const start = m.nv, n = rows[0].length;
  for (let i = 0; i < rows.length; i++) for (let j = 0; j < n; j++) {
    const p = rows[i][j];
    const jj = Math.max(j, 1);
    const A = rows[Math.max(0, i - 1)][jj], B = rows[Math.min(rows.length - 1, i + 1)][jj];
    const C = rows[i][Math.max(0, j - 1)], D = rows[i][Math.min(n - 1, j + 1)];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - C[0], D[1] - C[1], D[2] - C[2]];
    let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    const n1 = 0.5 + 0.25 * Math.sin(p[0] * 0.9 + p[2] * 0.5) + 0.25 * Math.sin(p[2] * 1.3 - p[0] * 0.7);
    m.col = mixc(0x4c682a, 0x667a36, n1);
    m.v(p[0], p[1], p[2], nx / l, ny / l, nz / l, p[0], p[2]);
  }
  for (let i = 1; i < rows.length; i++) for (let j = 1; j < n; j++) {
    const a = rows[i - 1][j - 1], b = rows[i][j], c = rows[i - 1][j];
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const ia = start + (i - 1) * n + j - 1, ib = start + i * n + j - 1;
    if (up > 0) m.q(ia, ib, ib + 1, ia + 1); else m.q(ia, ia + 1, ib + 1, ib);
  }
}

const P = (s: Side, t: number, o: number, y: number): P3 => [s.ox + s.tx * t + s.nx * o, y, s.oz + s.tz * t + s.nz * o];
const Y = (k: MassSite, s: Side, t: number, o: number, f: number) => lift(k, s.ox + s.tx * t + s.nx * o, s.oz + s.tz * t + s.nz * o, f);
const G = (k: MassSite, s: Side, t: number, o: number) => k.groundY(s.ox + s.tx * t + s.nx * o, s.oz + s.tz * t + s.nz * o);

function sbox(k: MassSite, s: Side, t0: number, t1: number, o0: number, o1: number, y0: number, y1: number, open = 1) {
  const c = P(s, (t0 + t1) / 2, (o0 + o1) / 2, 0);
  k.m.box(c[0], y0, c[2], t1 - t0, y1 - y0, o1 - o0, s.tx, s.tz, open);
}

function sface(k: MassSite, s: Side, t0: number, t1: number, o: number, y0: number, y1: number) {
  k.m.faceTo([P(s, t0, o, y0), P(s, t1, o, y0), P(s, t1, o, y1), P(s, t0, o, y1)], s.nx, 0, s.nz);
}
const slab = (k: MassSite, s: Side, t0: number, t1: number, o0: number, o1: number, y: number, up: number) =>
  k.m.faceTo([P(s, t0, o0, y), P(s, t1, o0, y), P(s, t1, o1, y), P(s, t0, o1, y)], 0, up, 0);

function retainer(k: MassSite, s: Side, t: number, dir: number, pr: [number, number][]) {
  const m = k.m, th = 0.35, u = t + dir * th;
  m.paint(CONC);
  const crest = Y(k, s, t, 0, 1) + 0.8, wide = s === SIDES[3], foot = G(k, s, t, REACH) + (wide ? 1.0 : 0.1), run = wide ? 5.2 : REACH;
  const hi = (o: number, f: number) => Math.max(Y(k, s, t, o, f) + 0.08, crest + (foot - crest) * Math.min(1, Math.max(0, (o - 1.2) / (run - 1.2))));
  for (let j = 1; j < pr.length; j++) {
    const [o0, f0] = pr[j - 1], [o1, f1] = pr[j];
    const a = hi(o0, f0), b = hi(o1, f1), ga = G(k, s, t, o0) - 0.6, gb = G(k, s, t, o1) - 0.6;
    m.faceTo([P(s, t, o0, ga), P(s, t, o1, gb), P(s, t, o1, b), P(s, t, o0, a)], -s.tx * dir, 0, -s.tz * dir);
    const lean = !k.col && k.lod > 0;
    if (!lean) m.faceTo([P(s, u, o0, ga), P(s, u, o1, gb), P(s, u, o1, b), P(s, u, o0, a)], s.tx * dir, 0, s.tz * dir);
    else if (k.lod === 1) m.faceTo([P(s, u, o0, Y(k, s, t, o0, f0) - 0.1), P(s, u, o1, Y(k, s, t, o1, f1) - 0.1), P(s, u, o1, b), P(s, u, o0, a)], s.tx * dir, 0, s.tz * dir);
    if (!lean || k.lod === 1) m.faceTo([P(s, t, o0, a), P(s, t, o1, b), P(s, u, o1, b), P(s, u, o0, a)], 0, 1, 0);
  }
  if (!k.col && k.lod > 0 && !(wide && k.lod === 1)) return;
  const e = hi(REACH, 0), ge = G(k, s, t, REACH) - 0.6;
  m.faceTo([P(s, t, REACH, ge), P(s, u, REACH, ge), P(s, u, REACH, e), P(s, t, REACH, e)], s.nx, 0, s.nz);
}

function runs(s: Side): [number, number][] {
  const out: [number, number][] = [];
  let t = 0;
  for (const [a, b] of s.gaps) { out.push([t, a]); t = b; }
  out.push([t, s.len]);
  return out;
}

function berms(k: MassSite) {
  const lod = k.col ? 1 : k.lod, pr = prof(lod);
  const step = lod === 0 ? 2 : lod === 1 ? (k.col ? 8 : 16) : 50;
  for (const s of SIDES) for (const [a, b] of runs(s)) {
    const n = Math.max(1, Math.ceil((b - a) / step)), rows: P3[][] = [];
    for (let i = 0; i <= n; i++) {
      const t = a + ((b - a) * i) / n;
      rows.push(pr.map(([o, f]) => P(s, t, o, Y(k, s, t, o, f))));
    }
    patch(k, rows);
    if (a > 0) retainer(k, s, a, 1, pr);
    if (b < s.len) retainer(k, s, b, -1, pr);
    if (!k.col && lod < 2) {
      k.m.paint(CONC);
      if (lod === 1) { sface(k, s, a, b, 0.45, k.model.base + 1.6, k.model.base + CREST + 0.9); slab(k, s, a, b, 0, 0.45, k.model.base + CREST + 0.9, 1); }
      else sbox(k, s, a, b, -0.05, 0.45, k.model.base + 0.5, k.model.base + CREST + 0.9);
    }
  }
  const seg = lod === 0 ? 6 : lod === 1 ? 3 : 2;
  for (const [cx, cz, sx, sz] of [[X0, Z0, -1, -1], [X1, Z0, 1, -1], [X1, Z1, 1, 1], [X0, Z1, -1, 1]]) {
    const rows: P3[][] = [];
    for (let i = 0; i <= seg; i++) {
      const an = (i / seg) * Math.PI / 2, dx = sx * Math.cos(an), dz = sz * Math.sin(an);
      rows.push(pr.map(([o, f]): P3 => [cx + dx * o, lift(k, cx + dx * o, cz + dz * o, f), cz + dz * o]));
    }
    patch(k, rows);
    if (!k.col && lod === 0) k.m.paint(CONC).box(cx + sx * 0.2, k.model.base + 0.5, cz + sz * 0.2, 0.5, CREST + 0.4, 0.5);
  }
}

function skin(k: MassSite) {
  const m = k.m, b = k.model.base, top = k.top;
  for (const s of SIDES) {
    const y0 = b + 2.8, y1 = top - 0.95;
    m.paint(TEAL);
    if (k.lod) sface(k, s, -0.08, s.len + 0.08, 0.08, y0, y1);
    else sbox(k, s, -0.08, s.len + 0.08, -0.05, 0.08, y0, y1);
    if (k.lod < 2) {
      const n = Math.round(s.len / 4.8), w = s.len / n;
      for (let i = 0; i < n; i++) {
        const t0 = i * w;
        if (i % 3 === 1) {
          m.paint(GLASS);
          m.faceTo([P(s, t0 + 0.5, 0.11, y0 + 0.2), P(s, t0 + w - 0.5, 0.11, y0 + 0.2), P(s, t0 + w - 0.5, 0.11, y1 - 0.2), P(s, t0 + 0.5, 0.11, y1 - 0.2)], s.nx, 0, s.nz);
          if (k.lod === 0) { m.paint(FRAME); for (const f of [0.36, 0.64]) sbox(k, s, t0 + w * f - 0.04, t0 + w * f + 0.04, 0.08, 0.14, y0 + 0.2, y1 - 0.2); }
        }
        if (k.lod === 0 && i > 0) { m.paint({ s: SURF.panel, c: shade(TEAL.c, 0.75) }); sbox(k, s, t0 - 0.06, t0 + 0.06, 0.08, 0.13, y0, y1); }
      }
    }
    const d = 1.4;
    m.paint(FASCIA);
    if (k.lod) { sface(k, s, -d, s.len + d, d, top - 0.95, top - 0.2); slab(k, s, -d, s.len + d, 0, d, top - 0.95, -1); }
    else sbox(k, s, -d, s.len + d, -0.05, d, top - 0.95, top - 0.2, 0);
    if (k.lod === 0) {
      m.paint({ s: SURF.plain, c: shade(FASCIA.c, 0.8) });
      for (let t = -d + 0.4; t < s.len + d - 0.2; t += 0.45)
        m.faceTo([P(s, t, d + 0.02, top - 0.95), P(s, t + 0.06, d + 0.02, top - 0.95), P(s, t + 0.06, d + 0.02, top - 0.2), P(s, t, d + 0.02, top - 0.2)], s.nx, 0, s.nz);
    }
  }
}

function court(k: MassSite) {
  const m = k.m, s = SIDES[3], [a, b] = s.gaps[0], out = 10;
  if (k.col) return;
  m.paint({ s: SURF.concrete, c: 0xa9a69e });
  const n = k.lod === 0 ? 12 : k.lod === 1 ? 6 : 3, q = k.lod === 0 ? 6 : k.lod === 1 ? 3 : 2;
  const A = (i: number, j: number): P3 => { const t = a + ((b - a) * i) / n, o = (out * j) / q; return P(s, t, o, G(k, s, t, o) + (j === q ? 0.1 : 0.14)); };
  for (let i = 0; i < n; i++) for (let j = 0; j < q; j++) m.faceTo([A(i, j), A(i + 1, j), A(i + 1, j + 1), A(i, j + 1)], 0, 1, 0);
  if (k.lod < 2) for (let i = 0; i < n; i++) {
    const p = A(i, q), r = A(i + 1, q);
    m.faceTo([p, r, [r[0] - 0.3, r[1] - 0.3, r[2]], [p[0] - 0.3, p[1] - 0.3, p[2]]], 0, 1, 0);
  }
  if (k.lod === 2) return;
  for (const d of k.doors) {
    if (!d.main) continue;
    const e = d.wall.e, w = d.w / 2 + 0.08, y = d.ground, head = y + d.h + 0.08, top = head + 0.35;
    m.paint(FRAME);
    m.ebox(e, d.s - w - 0.16, d.s - w, y - 0.2, top, 0, 0.2);
    m.ebox(e, d.s + w, d.s + w + 0.16, y - 0.2, top, 0, 0.2);
    m.ebox(e, d.s - w, d.s + w, head, top, 0, 0.2, 0);
    m.ebox(e, d.s - 0.04, d.s + 0.04, y, head, 0, 0.16);
  }
}

function stacks(k: MassSite) {
  const m = k.m, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, r = k.top + 3.1;
  const hw = 1.5, hl = 7.5, y0 = r - 0.9, y1 = r + 0.8;
  const DARK: Surf = { s: SURF.membrane, c: 0x2e3032 };
  if (k.lod === 2) { m.paint(FASCIA).box(cx, y0, cz, hw * 2, y1 - y0, hl * 2, 1, 0, 3); m.paint(DARK).faceTo([[cx - hw, y1, cz - hl], [cx + hw, y1, cz - hl], [cx + hw, y1, cz + hl], [cx - hw, y1, cz + hl]], 0, 1, 0); return; }
  m.paint(FASCIA);
  const list: [number, number, number, number][] = [[-0.4, -6.2, 0.16, 2.0], [0.4, -5.0, 0.14, 1.8], [-0.3, -3.6, 0.2, 2.1], [0.4, -1.8, 0.14, 1.7], [-0.3, 0.4, 0.2, 2.2], [0.4, 2.6, 0.18, 3.0], [-0.4, 4.4, 0.16, 2.0], [0.4, 6.0, 0.14, 1.8]];
  if (k.lod === 1) {
    m.box(cx, y0, cz, hw * 2 + 0.12, y1 - y0, hl * 2 + 0.12, 1, 0, 3);
    const f = y0 + 1.35;
    m.paint(DARK).faceTo([[cx - hw, f, cz - hl], [cx + hw, f, cz - hl], [cx + hw, f, cz + hl], [cx - hw, f, cz + hl]], 0, 1, 0);
    m.paint(STACK);
    for (const [dx, dz, rad, h] of list) m.cyl(cx + dx, r, cz + dz, rad, rad, h, 4, false);
    return;
  }
  for (const q of [-1, 1]) {
    m.box(cx + q * hw, y0, cz, 0.12, y1 - y0, hl * 2);
    m.box(cx, y0, cz + q * hl, hw * 2, y1 - y0, 0.12);
  }
  m.paint(DARK).box(cx, y0, cz, hw * 2 - 0.1, 1.35, hl * 2 - 0.1);
  m.paint(STACK);
  for (const [dx, dz, rad, h] of list) m.paint(h > 2.5 ? FRAME : STACK).cyl(cx + dx, r, cz + dz, rad, rad, h, 8);
}

export default {
  id: 'osm:way/1553404881',
  arrange(_city, model) { for (const d of model.doors ?? []) if (d.main) d.rise = 0; },
  draw(k) {
    if (k.index !== 0) return;
    berms(k); court(k); skin(k); stacks(k);
  },
  collide(k) {
    if (k.index === 0) berms(k);
  },
} satisfies Site;
