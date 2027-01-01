
import { site, type SiteKit } from '../realism/mf-site-kit.ts';
import { Section } from '../realism/mf-parts.ts';
import { Face, JOINT, NO, hash, joints, profileNormals, type Q2 } from '../realism/brickwork-kit.ts';
import { MODE, SURF, mixc, type Model, type Surf, type Wall } from './_api.ts';
import { helper } from './_629-e-green-st-helper.ts';
import { shops } from './_629-e-green-st-shops.ts';
import { course as onEndCourse, gridOf, laid, run, single } from './_629-e-green-st-bond.ts';

const SILL = 5.53, HEAD = 8.33, BAND = 0.13, SOLDIER = 0.2032, COURSE = 0.0677;
const BELT = 9.271, BELT_H = 0.287, DEEP = 0.2;
const FOOT = 9.38 - BELT;
const SEAM = 6.8, STEP = 0.035;
const SKIN = 0.004, FLUSH = 0.008;
const RAILS = [0.4, 0.75];
const LIT = new Set([1, 3, 5, 7]);
const STOOL = 0.4;
const FRAME: Surf = { s: SURF.plain, c: 0x1c1a19 };
const BEAD: Surf = { s: SURF.plain, c: 0x242220 };
const STONE: Surf = { s: SURF.plain, c: 0xbcb29c };
const COVE: Surf = { s: SURF.plain, c: 0x756e64 };
const LIP: Surf = { s: SURF.plain, c: 0xe2d9c4 };
const EDGE: Surf = { s: SURF.plain, c: 0x928a7c };

const tint = (c: number, r: number, g: number, b: number) =>
  (Math.min(255, Math.round((c >> 16) * r)) << 16) | (Math.min(255, Math.round(((c >> 8) & 255) * g)) << 8) | Math.min(255, Math.round((c & 255) * b));

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j);
  const a = hash(i, j, seed), b = hash(i + 1, j, seed), c = hash(i, j + 1, seed), d = hash(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const frontOf = (walls: Wall[]) => walls.find((w) => w.front && !w.ring && w.e.nz < -0.9);

const insetOn = (m: Model) => !!m.cover?.some((c) => c.width === 0 && c.top === 0 && c.bottom === 0);

interface Opening { s: number; s0: number; s1: number }
interface Work { F: Face; brick: Surf; dark: Surf; ring: Surf; laid: boolean; dv: number; L: number; step: number; near: boolean; close: boolean; pat: boolean; y: (v: number) => number }

export default site({
  id: 'osm:way/265508791',
  far: true,

  style(st) { st.bands = false; },

  arrange(city, model) {
    const walls = model.detail?.[0]?.walls ?? [], fit = frontOf(walls)?.fit;
    const fixed = { mode: MODE.curtain, lift: -2, trimBits: 0 };
    if (!fit) return;
    let i = 0;
    fit.panels = fit.panels.flatMap((p) => {
      const was = p.win;
      if (!was) return [p];
      return Array.from({ length: p.n }, (_, j) => {
        const a = p.a + j * p.bw, lit = LIT.has(i) ? 1 : 0;
        const win = { ...was, ...fixed, sill: STOOL, h: HEAD - SILL, floorH: HEAD - SILL + STOOL + 0.08, recess: DEEP, deep: true, cols: 1, rows: 1, frameW: 0.045, frame: FRAME.c, lit };
        return { ...p, index: i++, a, n: 1, s0: a, s1: a + p.bw, base: model.base + SILL - STOOL, win, id: city.addStyle(win) };
      });
    });
  },

  build(k: SiteKit) {
    if (k.raw.col) return;
    const wall = frontOf(k.raw.detail.walls);
    if (wall) { front(k, wall); shops(k, wall.style.wall); }
    if (k.lod < 2) helper(k);
  },
});

function front(k: SiteKit, wall: Wall) {
  const m = k.raw.m, e = wall.e, L = e.len, Y = k.raw.model.base;
  const F = new Face(m, e);
  F.gr = k.raw.gr;
  const near = k.lod === 0 && k.fine;
  F.lite = !near;
  const carved = !!m.facade?.whole;
  const y = (v: number) => Y + v;
  const brick = wall.style.wall;
  const grid = k.lod < 2 && laid(k.id, brick);
  const W: Work = { F, brick, laid: near && grid, dv: grid ? gridOf(y(SILL - STOOL)) : 0, dark: { s: brick.s, c: tint(brick.c, 0.9, 0.94, 0.9) }, ring: near && grid ? brick : { s: brick.s, c: tint(brick.c, 0.84, 0.82, 0.8) }, L, step: insetOn(k.raw.model) && carved ? STEP : 0, near, close: near && k.raw.close, pat: !!k.raw.bw, y };

  const wins: Opening[] = [];
  for (const p of wall.fit?.panels ?? []) {
    if (!p.win) continue;
    for (let i = 0; i < p.n; i++) { const s = p.a + (i + 0.5) * p.bw; wins.push({ s, s0: s - p.win.w / 2, s1: s + p.win.w / 2 }); }
  }
  wins.sort((a, b) => a.s - b.s);
  const gaps = wins.length >= 9 ? [2, 5].map((i) => (wins[i].s1 + wins[i + 1].s0) / 2) : [];
  const crown = k.raw.top - Y, crest = wall.fit?.crests[0];

  if (k.lod === 2) {
    F.paint(STONE);
    F.front(0, L, y(SILL - BAND), y(SILL), 0.04);
    F.paint(LIP).front(0, L, y(BELT), y(BELT + FOOT), 0.04);
    F.paint(EDGE).front(0, L, y(BELT + FOOT), y(BELT + BELT_H), 0.04);
    F.paint(FRAME);
    for (const o of wins) for (const r of RAILS) { const h = y(SILL + (HEAD - SILL) * r); F.front(o.s0, o.s1, h - 0.04, h + 0.04, 0.03); }
    return;
  }

  const b0 = SILL - BAND, from = m.nv;
  soldiers(W, 0, L, 5.2, b0);
  course(W, L, [[-0.04, b0], [0.045, b0], [0.045, SILL - 0.02], [-0.04, SILL]], [0.045, b0, SILL - 0.02], { s: SURF.plain, c: 0xbdb29e });

  soldiers(W, 0, L, HEAD, HEAD + SOLDIER);

  soldiers(W, 0, L, BELT - SOLDIER, BELT);

  for (const o of wins) window(W, o, carved);

  const plaque = (s: number, lo: number, hw = 0.16, h = 0.23) => {
    if (W.close) F.paint(STONE, 0, 0.55).front(s - hw - 0.01, s + hw + 0.01, y(lo) - 0.01, y(lo + h) + 0.01, FLUSH);
    F.paint(STONE).block(s - hw, s + hw, y(lo), y(lo + h), 0.018, 0.008);
  };
  plaque(0.52, HEAD + 0.4);
  gaps.forEach((c, i) => {
    arch(W, c, HEAD - 0.15, HEAD, i ? 0.05 : 0.016);
    plaque(c, HEAD + 0.4);
  });
  if (W.step) raise(W, from);
  if (W.step) clad(W, wins);

  belt(W, L);
  soldiers(W, 0, L, BELT + BELT_H, BELT + BELT_H + SOLDIER);

  const under = crown - 0.16;
  if (crest) {
    const top = crest.y - Y + crest.rise;
    soldiers(W, 0, crest.s0, under - SOLDIER, under);
    soldiers(W, crest.s1, L, under - SOLDIER, under);
    soldiers(W, crest.s0, crest.s1, top - 0.16 - SOLDIER, top - 0.16);
    coping(W, crest.s0, crest.s1, y(top), crest.cap);
  } else soldiers(W, 0, L, under - SOLDIER, under);

  m.style = 0;
}

function soldiers(W: Work, a: number, b: number, lo: number, hi: number) {
  const { F, y } = W, len = b - a;
  if (len < 0.05) return;
  if (W.laid) {
    F.paint(W.brick);
    if (W.step && a < SEAM && b > SEAM) { onEndCourse(F, a, b, y(lo), y(hi), FLUSH, a, SEAM); onEndCourse(F, a, b, y(lo), y(hi), FLUSH, SEAM, b); }
    else onEndCourse(F, a, b, y(lo), y(hi), FLUSH);
    return;
  }
  const p = len / Math.max(1, Math.round(len / COURSE));
  F.du = -a;
  F.paint(W.dark, W.pat && W.near ? joints(JOINT.brick, p) : 0);
  if (W.step && a < SEAM && b > SEAM) { F.front(a, SEAM, y(lo), y(hi), FLUSH); F.front(SEAM, b, y(lo), y(hi), FLUSH); } else F.front(a, b, y(lo), y(hi), FLUSH);
  F.du = 0;
}

const lift = (W: Work, s: number) => Math.max(SKIN, W.step * (s < SEAM ? s / SEAM : (W.L - s) / (W.L - SEAM)));

function raise(W: Work, from: number) {
  const { F } = W, m = F.m, e = F.e;
  for (let i = from; i < m.nv; i++) {
    const q = i * 10, f = m.f, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1];
    const s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    if (o < -0.005) continue;
    const d = lift(W, s);
    f[q] += e.nx * d; f[q + 2] += e.nz * d;
  }
}

function skin(W: Work, s0: number, s1: number, y0: number, y1: number, out: (s: number) => number) {
  const { F } = W, d0 = out(s0), d1 = out(s1);
  F.paint(W.brick);
  F.dv = W.dv;
  F.m.q(F.v(s0, y0, d0, 0, 0, 1), F.v(s1, y0, d1, 0, 0, 1), F.v(s1, y1, d1, 0, 0, 1), F.v(s0, y1, d0, 0, 0, 1));
  F.dv = 0;
}

function clad(W: Work, wins: Opening[]) {
  const { F, y, brick } = W, lo = y(SILL), hi = y(HEAD), out = (s: number) => lift(W, s);
  const span = (s0: number, s1: number, y0: number, y1: number) => {
    if (s0 < SEAM && s1 > SEAM) { skin(W, s0, SEAM, y0, y1, out); skin(W, SEAM, s1, y0, y1, out); } else skin(W, s0, s1, y0, y1, out);
  };
  let s = 0;
  for (const o of wins) {
    span(s, o.s0, lo, hi);
    s = o.s1;
    const d0 = out(o.s0), d1 = out(o.s1);
    F.paint(brick);
    F.quad([o.s0, lo, 0], [o.s0, lo, d0], [o.s0, hi, d0], [o.s0, hi, 0], 1, 0, 0);
    F.quad([o.s1, lo, 0], [o.s1, lo, d1], [o.s1, hi, d1], [o.s1, hi, 0], -1, 0, 0);
    F.paint(STONE).quad([o.s0, lo + 0.004, 0], [o.s1, lo + 0.004, 0], [o.s1, lo + 0.004, d1], [o.s0, lo + 0.004, d0], 0, 1, 0);
    F.paint(FRAME).quad([o.s0, hi - 0.004, 0], [o.s1, hi - 0.004, 0], [o.s1, hi - 0.004, d1], [o.s0, hi - 0.004, d0], 0, -1, 0, 0.8);
  }
  span(s, W.L, lo, hi);
  span(0, W.L, hi, y(BELT));
}

const blocks = (L: number) => { const n = Math.round(L / 1.1); return { n, p: L / n }; };

function moulding(F: Face, s0: number, s1: number, P: Q2[], N: [Q2, Q2][], segs: number[], tone: (j: number) => [number, number]) {
  const m = F.m, v0 = m.nv, n = segs.length * 2;
  let top = 1e-3;
  for (const q of P) top = Math.max(top, q[0]);
  for (const s of [s0, s1]) for (const j of segs) {
    const [o0, y0] = P[j], [o1, y1] = P[j + 1], ny = (o0 - o1) / Math.hypot(o1 - o0, y1 - y0), dim = 1 + Math.min(0, ny) * 0.12;
    const [c, k] = tone(j);
    F.col = c;
    for (const e of [0, 1]) {
      const [o, v] = P[j + e], [no, up] = N[j][e];
      F.v(s, v, o, 0, up, no, k * (0.78 + 0.22 * Math.max(0, o / top)) * dim, s, Math.abs(ny) > 0.7 ? -o * Math.sign(ny) : v);
    }
  }
  for (let i = 0; i < n; i += 2) m.q(v0 + i, v0 + n + i, v0 + n + i + 1, v0 + i + 1);
}

function course(W: Work, L: number, prof: Q2[], face: [number, number, number], stone = STONE, vary = 0.07, segs = [1, 0, 2], under = stone, split = 0) {
  const { F, y } = W, P = prof.map(([o, v]): Q2 => [o, y(v)]), N = profileNormals(P);
  F.paint(stone);
  for (const [s, d] of [[0, -1], [L, 1]]) F.capPoly([[0, P[P.length - 1][1]], ...P].map(([o, v]) => [s, v, o]), d, 0);
  const { n, p } = W.near ? blocks(L) : { n: 1, p: L }, [o, y0, y1] = face;
  for (let i = 0; i < n; i++) {
    const k = W.near ? 1 - vary * 0.7 + hash(i, P[0][1]) * vary : 1;
    moulding(F, i * p, (i + 1) * p, P, N, segs, (j) => [(j < split ? under : stone).c, k]);
  }
  if (!W.close) return;
  F.paint(split ? under : stone, 0, 0.72);
  for (let i = 1; i < n; i++) F.front(i * p - 0.006, i * p + 0.006, y(y0), y(y1), o + 0.004);
}

function belt(W: Work, L: number) {
  const { F, y } = W, b = BELT + FOOT, top = BELT + BELT_H, o = 0.09, reach = 0.075, lip = top - 0.045, h = lip - b;
  const rows = 2, foot = BELT - 0.008;
  const at = (q: number): [number, number, number, number] => {
    const t = q * Math.PI * 0.46, ny = -Math.sin(t) * (reach / h), no = Math.cos(t), l = Math.hypot(ny, no);
    return [o + reach * (1 - Math.cos(t)), b + (h * Math.sin(t)) / Math.sin(Math.PI * 0.46), ny / l, no / l];
  };
  const sec = new Section(foot).out(o).up(b - foot);
  for (let j = 1; j <= rows; j++) { const [u, v] = at(j / rows); sec.to(u, v); }
  const P = sec.out(0.012).up(0.03).close(0.015) as Q2[];
  if (!W.close) {
    const segs = [1, 0];
    for (let j = 2; j < P.length - 1; j++) segs.push(j);
    course(W, L, P, [o, foot, b], COVE, 0.08, segs, EDGE, 2);
    return;
  }
  const Q = P.map(([u, v]): Q2 => [u, y(v)]), N = profileNormals(Q), l = 2 + rows;
  F.paint(EDGE);
  for (const [s, d] of [[0, -1], [L, 1]]) F.capPoly([[0, Q[Q.length - 1][1]], ...Q].map(([u, v]) => [s, v, u]), d, 0);
  moulding(F, 0, L, Q, N, [l + 1, 0, l, l + 2], () => [EDGE.c, 1]);
  const { n, p } = blocks(L), R: [number, number, number, number][] = [[o, foot, 0, 1], [o, foot + 0.06, 0, 1], at(0.35), at(1)];
  F.paint(COVE);
  for (let i = 0; i < n; i++) {
    const first = F.m.nv, own = 0.93 + hash(i, 3, 5) * 0.12;
    const joint = (c: number, u: number): [number, number, number] => [u, 0.3 + 0.5 * hash(c, 7, 1), 0.6 + 0.6 * hash(c, 7, 2)];
    const cols = [joint(i, 0), [0.025, 0, 0.1] as [number, number, number]], m = 7, cell = 0.95 / m;
    for (let c = 0; c < m; c++) {
      const half = Math.min(cell * 0.45, 0.012 + 0.03 * hash(c, i, 53) ** 2), mid = 0.025 + c * cell + half + (cell - 2 * half) * hash(c, i, 51);
      const drift = noise((i + mid) * p * 1.3, 0, 57);
      if (drift + 0.35 * hash(c, i, 58) < 0.68) continue;
      cols.push([mid - half, 0, 0.1], [mid, 0.45 + 0.5 * hash(c, i, 54), 0.4 + 0.8 * hash(c, i, 55)], [mid + half, 0, 0.1]);
    }
    cols.push([0.975, 0, 0.1], joint(i + 1, 1));
    cols.forEach(([u, k, up], c) => {
      const s = (i + u) * p, base = 0.45 + 0.4 * noise(s * 3, 0, 52);
      R.forEach(([d, v, ny, no], j) => {
        const q = (v - foot) / (lip - foot);
        const lime = Math.min(1, Math.max(j ? 0 : base, k * Math.max(0, 1 - q / up)));
        F.col = mixc(COVE.c, LIP.c, lime);
        F.v(s, y(v), d, 0, ny, no, own);
        if (c && j) { const w = first + (c - 1) * 4 + j - 1; F.m.q(w, w + 4, w + 5, w + 1); }
      });
    });
  }
}

function coping(W: Work, a: number, b: number, top: number, surf: Surf) {
  const { F } = W;
  F.paint(surf);
  const P: Q2[] = [[0, top - 0.16], [0.06, top - 0.16], [0.06, top], [0.024, top + 0.03], [-0.15, top + 0.05], [-0.35, top + 0.01], [-0.35, top - 0.13], [-0.3, top - 0.13]];
  if (W.close) {
    const n = Math.round((b - a) / 1.1), p = (b - a + 0.12) / n, N = profileNormals(P), segs = [1, 0, 2, 3, 4, 5, 6];
    for (let i = 0; i < n; i++) {
      const k = 0.96 + hash(i, top) * 0.06;
      moulding(F, a - 0.06 + i * p, a - 0.06 + (i + 1) * p, P, N, segs, () => [surf.c, k]);
    }
    F.paint(surf, 0, 0.72);
    for (let i = 1; i < n; i++) F.front(a - 0.06 + i * p - 0.006, a - 0.06 + i * p + 0.006, top - 0.16, top, 0.064);
    F.paint(surf);
  } else F.run(a - 0.06, b + 0.06, P, 0);
  for (const [s, d] of [[a - 0.06, -1], [b + 0.06, 1]]) F.capPoly(P.map(([o, v]) => [s, v, o]), d, 0);
}

function member(F: Face, s0: number, s1: number, y0: number, y1: number, d: number, g: number, sides: number) {
  F.front(s0, s1, y0, y1, d);
  if (sides & NO.left) F.quad([s0, y0, g], [s0, y1, g], [s0, y1, d], [s0, y0, d], -1, 0, 0, 0.5, 0.6);
  if (sides & NO.right) F.quad([s1, y0, g], [s1, y1, g], [s1, y1, d], [s1, y0, d], 1, 0, 0, 0.5, 0.6);
  if (sides & NO.top) F.quad([s0, y1, g], [s1, y1, g], [s1, y1, d], [s0, y1, d], 0, 1, 0, 0.9, 1.1);
  if (sides & NO.bottom) F.quad([s0, y0, g], [s1, y0, g], [s1, y0, d], [s0, y0, d], 0, -1, 0, 0.6, 0.75);
}

function window(W: Work, o: Opening, carved: boolean) {
  const { F, y, near } = W, lo = y(SILL), hi = y(HEAD), H = hi - lo;
  F.paint(STONE).prism([[o.s - 0.075, hi], [o.s + 0.075, hi], [o.s + 0.1, hi + 0.25], [o.s - 0.1, hi + 0.25]], 0.03, 0.01);
  const rails = RAILS.map((r) => lo + H * r), cols = [1 / 3, 2 / 3].map((q) => o.s0 + (o.s1 - o.s0) * q);
  if (!carved) {
    F.paint(FRAME);
    rails.forEach((r, i) => F.front(o.s0, o.s1, r - (i ? 0.05 : 0.03), r + (i ? 0.05 : 0.03), 0.012));
    if (near) for (const s of cols) F.front(s - 0.014, s + 0.014, rails[1] + 0.035, hi - 0.06, 0.012);
    return;
  }
  const g = -DEEP, d = g + 0.1, f = 0.068, a = o.s0 + f, b = o.s1 - f, c = lo + f, t = hi - f;
  const half = [0.03, 0.05];
  F.paint(STONE).quad([o.s0, lo + 0.004, 0], [o.s1, lo + 0.004, 0], [o.s1, lo + 0.015, d], [o.s0, lo + 0.015, d], 0, 1, 0, 1, 0.75);
  F.paint(FRAME).quad([o.s0, hi - 0.004, 0], [o.s1, hi - 0.004, 0], [o.s1, hi - 0.004, d], [o.s0, hi - 0.004, d], 0, -1, 0, 0.8, 0.6);
  member(F, o.s0, a, lo, hi, d, g, NO.right);
  member(F, b, o.s1, lo, hi, d, g, NO.left);
  member(F, a, b, lo, c, d, g, NO.top);
  member(F, a, b, t, hi, d, g, NO.bottom);
  rails.forEach((q, i) => member(F, a, b, q - half[i], q + half[i], d - 0.005, g, NO.top | NO.bottom));
  F.paint(BEAD);
  const top = rails[1] + half[1];
  for (const s of cols) member(F, s - 0.013, s + 0.013, top, t, g + 0.03, g, NO.left | NO.right);
  if (!W.close) return;
  const w = 0.02, e = g + 0.03, cuts = [c, rails[0] - half[0], rails[0] + half[0], rails[1] - half[1], top, t];
  for (let i = 0; i < 6; i += 2) {
    const y0 = cuts[i], y1 = cuts[i + 1];
    member(F, a, a + w, y0, y1, e, g, NO.right);
    member(F, b - w, b, y0, y1, e, g, NO.left);
    member(F, a + w, b - w, y0, y0 + w, e, g, NO.top);
    member(F, a + w, b - w, y1 - w, y1, e, g, NO.bottom);
  }
}

function arch(W: Work, c: number, top: number, key: number, d: number) {
  const { F, brick, near, y } = W;
  const r = 0.29, w = 0.11, foot = y(SILL + 0.4 + w), spring = y(top) - w - r;
  const n = near ? 15 : 8;
  const at = (t: number, R: number, o: number) => [c + Math.cos(t) * R, spring + Math.sin(t) * R, o];

  F.paint(brick, 0, 0.95);
  F.dv = W.dv;
  const o = 0.008, sh = 0.08;
  F.front(c - r + sh, c + r - sh, foot + sh, spring, o);
  F.quad([c - r, foot, o], [c - r, spring, o], [c - r + sh, spring, o], [c - r + sh, foot + sh, o], 0, 0, 1, 0.72, 1);
  F.quad([c + r, foot, o], [c + r, spring, o], [c + r - sh, spring, o], [c + r - sh, foot + sh, o], 0, 0, 1, 0.72, 1);
  F.quad([c - r, foot, o], [c + r, foot, o], [c + r - sh, foot + sh, o], [c - r + sh, foot + sh, o], 0, 0, 1, 0.8, 1);
  const i0 = F.v(c, spring, o, 0, 0, 1);
  for (let i = 0; i <= n; i++) { const [s, v] = at((Math.PI * i) / n, r - sh, o); F.v(s, v, o, 0, 0, 1); }
  for (let i = 0; i < n; i++) {
    F.m.tri(i0, i0 + 1 + i, i0 + 2 + i);
    const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n;
    F.quad(at(t0, r, o), at(t1, r, o), at(t1, r - sh, o), at(t0, r - sh, o), 0, 0, 1, 0.66, 1);
  }

  const path: Q2[] = [[c - r, foot], [c - r, spring]];
  for (let i = 1; i < n; i++) { const [s, v] = at(Math.PI * (1 - i / n), r, 0); path.push([s, v]); }
  path.push([c + r, spring], [c + r, foot], [c - r, foot]);
  if (near) {
    const e = 0.06, q = 0.006;
    F.paint(brick);
    for (const g of [-1, 1]) {
      const x = c + g * (r + w);
      F.quad([x, foot - w, q], [x, spring, q], [x + g * e, spring, q], [x + g * e, foot - w - e, q], 0, 0, 1, 0.7, 1);
    }
    F.quad([c - r - w, foot - w, q], [c + r + w, foot - w, q], [c + r + w + e, foot - w - e, q], [c - r - w - e, foot - w - e, q], 0, 0, 1, 0.62, 1);
    for (let i = 0; i < n; i++) {
      const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n;
      F.quad(at(t0, r + w, q), at(t1, r + w, q), at(t1, r + w + e, q), at(t0, r + w + e, q), 0, 0, 1, 0.75, 1);
    }
  }
  F.dv = 0;
  const pat = (len: number) => (W.pat && near ? joints(JOINT.brick, len / Math.round(len / COURSE)) : 0);
  const arc = Math.PI * (r + w / 2), seed = Math.round(c * 3);
  if (W.laid) {
    F.paint(W.ring).sweep(path.slice(1, -2), [[0, 0], [0, d]], false, false, 0.6);
    F.sweep(path.slice(1, -2), [[w, d], [w, 0]], false, false, 0.6);
    run(F, arc, w, d, seed, (t, q) => { const a = Math.PI * (1 - t), R = r + w * q; return [c + Math.cos(a) * R, spring + Math.sin(a) * R]; }, n);
  } else F.paint(W.ring, pat(arc)).sweep(path.slice(1, -2), [[0, 0], [0, d], [w, d], [w, 0]], false, false, 0.6);
  const leg = spring - foot;
  F.paint(W.ring, W.laid ? 0 : pat(leg));
  for (const x of [c - r - w, c + r]) {
    const V = (s: number, v: number) => F.v(s, v, d, 0, 0, 1, 1, v - foot, s - x);
    if (W.laid) run(F, leg, w, d, seed + (x < c ? 1 : 2), (t, q) => [x + w * q, spring - leg * t]);
    else F.m.q(V(x, foot), V(x + w, foot), V(x + w, spring), V(x, spring));
    F.m.style = 0;
    F.quad([x, foot, 0], [x, spring, 0], [x, spring, d], [x, foot, d], -1, 0, 0, 0.6, 0.9);
    F.quad([x + w, foot, 0], [x + w, spring, 0], [x + w, spring, d], [x + w, foot, d], 1, 0, 0, 0.6, 0.9);
    F.m.style = W.laid ? 0 : pat(leg);
  }
  const l = c - r - w, rr = c + r + w, b = foot - w;
  if (W.laid) {
    F.paint(W.ring);
    run(F, rr - l, w, d, seed + 3, (t, q) => [l + (rr - l) * t, b + w * q]);
  } else {
    F.paint(W.ring, pat(rr - l));
    F.du = -l; F.front(l, rr, b, foot, d); F.du = 0;
  }
  F.m.style = 0;
  F.quad([l, b, 0], [rr, b, 0], [rr, b, d], [l, b, d], 0, -1, 0, 0.6, 0.85);
  F.quad([c - r, foot, 0], [c + r, foot, 0], [c + r, foot, d], [c - r, foot, d], 0, 1, 0, 0.8, 1);
  F.quad([l, b, 0], [l, foot, 0], [l, foot, d], [l, b, d], -1, 0, 0, 0.6, 0.9);
  F.quad([rr, b, 0], [rr, foot, 0], [rr, foot, d], [rr, b, d], 1, 0, 0, 0.6, 0.9);
  const k = spring + r;
  F.paint(W.ring, W.pat && near && !W.laid ? joints(JOINT.brick, 0.6) : 0, 1.06);
  F.du = 0.2 - c;
  const key0 = F.m.nv;
  F.prism([[c - 0.045, k - 0.03], [c + 0.045, k - 0.03], [c + 0.065, y(key)], [c - 0.065, y(key)]], d + (d < 0.03 ? 0.006 : 0.025), d < 0.03 ? 0.004 : 0.008);
  if (W.laid) single(F, key0, c - 0.065, c + 0.065, k - 0.03, y(key), seed);
  F.du = 0;
}
