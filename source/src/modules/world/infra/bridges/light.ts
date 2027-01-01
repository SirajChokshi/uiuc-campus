import { PATH_Y, ROAD_Y } from '../../layout.ts';
import { drawCheek } from '../../terrainfix/bridges/cheeks.ts';
import { clamp, hash2, lerp, noise } from '../../util.ts';
import type { V } from '../kit.ts';
import { stemOf, uOf } from './furnish.ts';
import { Frame, UP, bake, fin, ibeam, quadK, rect, sided, type Fin } from './geo.ts';
import { Ctx, baking, barrier, stations } from './parts.ts';
import type { Bridge, EndPlan, Side } from './survey.ts';
import { Wall, drips, type Stain } from './walls.ts';

const STONE = fin('stone', 0xf0e6d6, 1.1, 0.5), LIME = fin('tinted', 0xc8bca4, 1, 0.45);
const WOOD = fin('timber', 0xb8a898, 0.72, 0.6), OLDWOOD = fin('timber', 0x8c8078, 0.7, 0.8);
const IRON = fin('steel', 0x4a4440, 1.1, 0.7), SEAL = fin('matte', 0x1e1d1c, 1, 0.2);

const railAt = (sd: Side) => (sd.mate ? Math.max(0.06, (sd.out - sd.w) * 0.5) : sd.guard === 'jersey' ? 0.12 : Math.min(0.13, (sd.out - sd.w) * 0.6 + 0.03));

const clear = (b: Bridge): [number, number] => [b.ends[0].seat?.reach ?? 0, b.len - (b.ends[1].seat?.reach ?? 0)];

function skirt(c: Ctx, a: number, e: number, lo: number, hi: number, top: number, deep: number, f: Fin) {
  const b = c.b;
  c.big.use(f).loft(b.A.stations(a, e, c.q === 2 ? 2 : 8), (s) => {
    const y = b.deck(s), bot = (o: number) => { const g = b.ground(s, o) - y; return g > -deep - 0.45 ? Math.min(-deep, g - 0.4) : -deep; };
    const l = bot(lo), r = bot(hi), m = b.ground(s) - y, low = m > -deep - 0.45;
    return [[lo, low ? Math.min(l, m - 0.3) : l, 0.55], [hi, low ? Math.min(r, m - 0.3) : r, 0.55], [hi, top, 1], [lo, top, 1]];
  }, (s) => b.deck(s), { caps: true });
}

export function drawLight(c: Ctx) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, D = b.depth, ss = stations(c, 0, b.len);
  const road = b.cls === 'drive', edge = (sd: Side) => sd.out - sd.w, [a0, a1] = clear(b);
  const open = b.high >= D + 0.5;

  switch (b.style) {
    case 'truss': truss(c); break;
    case 'arch': case 'masonry': arch(c); break;
    case 'timber': case 'dock': timber(c); break;
    case 'precast': precast(c); break;
    default: {
      const steel = b.style === 'stringer' || b.style === 'girder' || b.style === 'beams';
      const sl = steel ? Math.min(0.18, D * 0.5) : D;
      if (!open || !steel) skirt(c, 0, b.len, lo, hi, b.top, open ? sl : Math.max(D, 0.35), c.conc);
      else c.big.use(c.cast, 0.85).run(ss, rect(lo, hi, -sl, b.top, c.q ? 0.02 : 0, 0.75, 1), b.deck);
      if (steel && open) {
        const W = hi - lo, n = Math.max(2, Math.round(W / (road ? 2 : 1.1)) + 1), inset = road ? 0.5 : 0.2, run = stations(c, Math.max(0, a0 - 0.4), Math.min(b.len, a1 + 0.4));
        for (let i = 0; i < n; i++) {
          const outer = i === 0 || i === n - 1;
          if (!c.q && !outer) continue;
          const o = lerp(lo + inset, hi - inset, i / (n - 1));
          c.big.use(c.steel, outer ? 1.15 : 0.7).run(run, ibeam(o, road ? 0.35 : 0.2, -D, -sl, 0.022, 0.015, !c.q), b.deck, false);
          if (outer && c.q === 2 && D - sl > 0.22) {
            const d = i ? 1 : -1;
            for (let s = a0 + 0.3; s < a1 - 0.2; s += 1.5) c.fine(s, o)!.use(c.steel, 1.5).box(s, o + d * 0.05, b.deck(s) - D + 0.02, b.deck(s) - sl - 0.02, 0.02, road ? 0.14 : 0.09);
          }
        }
        if (c.q) for (let s = a0 + 0.5; s < a1 - 0.3; s += road ? 5 : 3) c.big.use(c.steel, 0.7).box(s, (lo + hi) / 2, b.deck(s) - D + 0.05, b.deck(s) - sl - 0.03, 0.03, W - 2 * inset);
      } else if (steel) {
        for (const sd of b.sides) for (const [s0, s1] of sd.runs) if (!sd.mate) c.big.use(c.steel).run(stations(c, s0, s1), sided(sd.d, sd.out, rect(-0.12, 0.03, -Math.min(D, 0.35), 0.06, c.q ? 0.015 : 0, 0.75, 1.1)), b.deck);
      }
    }
  }
  if (b.style !== 'timber' && b.style !== 'dock' && b.style !== 'truss' && b.style !== 'masonry') for (const sd of b.sides) {
    const lip = sd.guard === 'none' || sd.runs.length < 1 || sd.runs[0][1] - sd.runs[0][0] < b.len - 0.1 ? 0 : 0.01;
    c.big.use(c.cast).run(ss, sided(sd.d, sd.w, rect(sd.mate ? -0.02 : 0, edge(sd) + 0.03, -0.16, sd.h + lip, c.q ? 0.025 : 0, 0.75, 1.05)), b.deck);
  }

  if (b.style !== 'truss') for (const sd of b.sides) for (const [s0, s1] of sd.runs) {
    barrier(c, sd, s0, s1, sd.guard, sd.w + railAt(sd), sd.h);
  }
  if (b.style !== 'arch' && b.style !== 'masonry') for (const q of b.supports) bent(c, q.s, q.skew);
  for (const en of b.ends) {
    if (!en.seat) continue;
    if (b.style !== 'arch' && b.style !== 'masonry') seat(c, en, en.seat);
    if (!c.q || b.len < 5) continue;
    for (const sd of b.sides) {
      const cheek = en.seat.at[sd.d > 0 ? 1 : 0] - en.seat.flank, inset = cheek + 0.25, s = en.k ? b.len - inset : inset, y = b.deck(s), o = sd.d * (sd.w + railAt(sd) + 0.06);
      if (sd.mate || !sd.runs.some((r) => r[0] < s - 0.2 && r[1] > s + 0.2)) continue;
      if (road && b.style === 'flat') {
        const f = sd.guard === 'stone' ? STONE : c.conc, g0 = b.ground(s, o + sd.d);
        c.big.use(f, 0.95).box(s, o, g0 - 0.5, y + sd.h + (sd.guard === 'beam' ? 0.3 : 1.0), 0.6, 0.5, 0.04, false);
        if (sd.guard !== 'beam') c.big.use(c.cast, 1.08).box(s, o, y + sd.h + 1.0, y + sd.h + 1.12, 0.72, 0.62, 0.035);
      } else if (!road && !b.st.gaps && (b.style === 'flat' || b.style === 'stringer') && (b.seed % 3 === 0 || sd.guard === 'stone')) {
        c.mid.use(c.conc).box(s, o, b.ground(s, o) - 0.4, y + 1.15, 0.4, 0.36, 0.03, false);
        c.mid.use(c.cast, 1.1).box(s, o, y + 1.15, y + 1.24, 0.48, 0.44, 0.03);
      }
    }
  }
}

const rests = (b: Bridge) => (b.style === 'timber' || b.style === 'dock' ? Math.min(b.depth, 0.45) : b.style === 'truss' ? b.depth + 0.05 : b.style === 'precast' && !b.under.length ? Math.max(b.depth, 0.45) : b.depth);

function seat(c: Ctx, en: EndPlan, S: NonNullable<EndPlan['seat']>) {
  const b = c.b, road = b.cls === 'drive', g = en.k ? -1 : 1, s0 = en.k ? b.len : 0, face = s0 + g * S.reach;
  const f = stemOf(b, { ...en, s: face }), y = b.deck(face), D = rests(b), wood = b.style === 'timber' || b.style === 'dock';
  const pad = wood ? 0.03 : 0.07, bed = y - D - pad;
  const ext = [0, 1].map((si) => Math.min(S.flare[si], road ? 0.5 : 0.42)), under = ext.map((e, si) => (S.at[si] > S.reach + 0.01 ? 0 : e));
  const [u0, u1] = [uOf(en, -(b.sides[0].out + under[0])), uOf(en, b.sides[1].out + under[1])].sort((p, q) => p - q);
  const gAt = (u: number, w = 0.25) => { const p = f.xz(u, w); return b.t.at(p[0], p[1]); };
  const seed = b.seed + en.k * 31, back = -S.reach - 0.4, low = Math.min(gAt(u0), gAt(u1), gAt(0), bed) - 1.2;
  const shown = bed - Math.min(gAt(u0), gAt(u1), gAt(0));
  const metal = b.style === 'truss' || b.style === 'stringer' || b.style === 'girder' || b.style === 'beams';
  const K = c.big.k;
  if (shown > 0.05) {
    const stains: Stain[] = c.q < 2 ? [] : b.style === 'truss' ? b.sides.map((sd) => ({ u: uOf(en, sd.d * (sd.w + 0.16)), y: bed + 0.02, len: 1.6, w: 0.32, rust: 1, k: 1.1 })) : drips(u0, u1, () => bed, seed, 1.1, -0.01).map((q) => ({ ...q, rust: metal ? 1 : 0.2, k: 1 }));
    const W = new Wall({ f, u0, u1, w: 0, dir: 1, ground: gAt, top: () => bed, look: c.conc, seed, q: c.q, lip: 0.55, crown: 0.7, stains });
    W.draw(K);
    const F = c.fine(face);
    if (F && shown > 0.9) W.ties(F, 0.6, 0.5);
    c.big.use(c.conc, 0.9);
    for (const [u, d] of [[u0, -1], [u1, 1]]) quadK(K, [f.P(u, low, back), f.P(u, low, 0), f.P(u, bed, 0), f.P(u, bed, back)], [f.ax * d, 0, f.az * d], [0.55, 0.55, 0.95, 0.95]);
    quadK(K, [f.P(u0, bed, back), f.P(u1, bed, back), f.P(u1, bed, 0), f.P(u0, bed, 0)], UP, [0.6, 0.6, 0.85, 0.85]);
    const i0 = uOf(en, -b.sides[0].out), i1 = uOf(en, b.sides[1].out), behind = -Math.min(0.55, S.reach * 0.8);
    f.box(c.big.use(c.conc, 0.7).k, i0 + (i0 < i1 ? 0.04 : -0.04), i1 + (i0 < i1 ? -0.04 : 0.04), bed - 0.05, Math.min(y, b.deck(s0)) + b.top - 0.005, back + 0.05, behind, 0, false);
    if (c.q && !wood) {
      const at = b.style === 'truss' ? b.sides.map((sd) => sd.d * (sd.w + 0.16)) : [0.1, 0.5, 0.9].map((t) => lerp(-b.sides[0].out, b.sides[1].out, t));
      for (const o of at) {
        const u = uOf(en, o), hw = b.style === 'truss' ? 0.2 : 0.3;
        f.box(c.mid.use(metal ? IRON : SEAL).k, u - hw, u + hw, bed, y - D + (metal ? 0.01 : 0.02), -0.5, -0.1, 0, false);
        if (F && metal) { F.use(IRON, 1.5); f.box(F.k, u - hw - 0.06, u + hw + 0.06, bed, bed + 0.025, -0.55, -0.05, 0, false); for (const e of [-1, 1]) F.bolt(f.P(u + e * (hw + 0.03), bed + 0.025, -0.3), UP, 0.02); }
      }
    }
  }

  for (const [si, sd] of b.sides.entries()) {
    if (ext[si] <= 0) continue;
    if (S.run) { drawCheek(c, en, S, si); continue; }
    const c0 = s0 + g * S.at[si], f = stemOf(b, { ...en, s: c0 }), y = b.deck(c0), top = Math.min(b.deck(c0 - g * S.flank), y) + (road ? 0.12 : 0.1);
    const gAt = (u: number, w = 0.25) => { const p = f.xz(u, w); return b.t.at(p[0], p[1]); };
    const inner = uOf(en, sd.d * (sd.out + (b.style === 'truss' ? 0.1 : 0.04))), outer = uOf(en, sd.d * (sd.out + ext[si])), dir = Math.sign(outer - inner);
    const rear = -S.flank - (S.at[si] - S.flank < 0.3 ? 0.4 : 0);
    const lift = b.bank && !b.bank.walled ? 0.1 : 0;
    const gw = Math.min(gAt(outer, 0), gAt(outer, rear), bed) - 1, tp = Math.min(Math.max(top, S.cap, gAt(outer) + 0.15 + lift), Math.max(y, gAt(outer)) + 0.4);
    const from = K.n;
    const Q = Frame.between(f.xz(0, 0), f.xz(0, 1)), lead = Math.min(0.3, S.flank * 0.4);
    Q.prism(c.big.use(c.conc).k, [[rear, gw], [0, gw], [0, Math.max(gw + 0.05, Math.min(bed, tp - 0.15))], [-lead, tp], [rear, tp]], -inner, -outer);
    bake(K, from, (_x, h) => { const k = lerp(0.55, 1, clamp((h - Math.max(gw + 1, tp - 0.6)) / 0.6, 0, 1)); return [k, k * 0.98, k * 0.94]; });
    if (c.q) f.box(c.mid.use(c.cast, 0.85).k, inner, outer + dir * 0.03, tp - 0.02, tp + 0.07, rear - 0.03, -lead + 0.02, 0.02);
    const reach = S.flare[si] - ext[si];
    if (reach < 0.3) continue;
    const at = -S.flank * 0.6, A = f.xz(outer, at), len = reach + 0.05, B = f.xz(outer + dir * len, at - len * 0.6);
    const w = Frame.between(A, B), n = Math.hypot(B[0] - A[0], B[1] - A[1]), into = f.W, side = -w.az * into[0] + w.ax * into[2] > 0 ? 1 : -1;
    const g0 = b.t.at(A[0], A[1]), g1 = b.t.at(B[0], B[1]), t0 = Math.max(tp - 0.12, g0 + 0.2), t1 = g1 + 0.08 + lift;
    const th = road ? 0.4 : 0.3, bot = Math.min(g0, g1) - 0.6, i = K.n;
    w.prism(c.big.use(c.conc).k, [[-0.15, bot], [n, bot], [n, t1], [-0.15, t0]], -side * th, 0);
    bake(K, i, (_x, h) => { const k = h < bot + 0.1 ? 0.45 : 1; return [k, k * 0.98, k * 0.95]; });
    if (c.q) w.prism(c.mid.use(c.cast, 0.85).k, [[-0.1, t0 - 0.04], [n + 0.03, t1 - 0.04], [n + 0.03, t1 + 0.05], [-0.1, t0 + 0.05]], -side * (th + 0.03), side * 0.03);
  }
  if (c.q && !wood && b.style !== 'flat') {
    const q = s0 + g * Math.max(0.12, S.reach - 0.55), [l, r] = road ? [-b.st.e.hw, b.st.e.hw] : [-b.sides[0].w, b.sides[1].w], h = (road ? ROAD_Y : PATH_Y) + 0.012, M = c.q === 2 ? c.fine(q)! : c.flat;
    const strip = (a: number, e: number, up: number, look: Fin) => quadK(M.use(look).k, [M.P(q + a, l, b.deck(q + a) + up), M.P(q + a, r, b.deck(q + a) + up), M.P(q + e, r, b.deck(q + e) + up), M.P(q + e, l, b.deck(q + e) + up)], UP, [1, 1, 1, 1]);
    strip(-0.07, 0.07, h, IRON); strip(-0.025, 0.025, h + 0.004, SEAL);
  }
}

function precast(c: Ctx) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, D = rests(b), [a0, a1] = clear(b);
  const from = Math.max(0.04, a0 - 0.55), to = Math.min(b.len - 0.04, a1 + 0.55), n = Math.max(2, Math.round((hi - lo) / 1.2));
  const ss = c.q === 2 ? b.A.stations(from, to, 1.5) : stations(c, from, to);
  if (b.high < D + 0.4) {
    skirt(c, 0, b.len, lo, hi, b.top, D, c.conc);
    if (c.q) for (const sd of b.sides) c.mid.use(c.conc, 0.45).run(stations(c, a0, a1), sided(sd.d, sd.out, rect(0, 0.006, -D * 0.55, -D * 0.55 + 0.03)), b.deck, false);
    return;
  }
  if (!c.q) { c.big.use(c.conc).run(ss, rect(lo, hi, -D, b.top), b.deck); return; }
  const done = baking(c, (s, o, y) => { const k = 0.9 + 0.16 * noise(s / 2.5, o / 2 + y, b.seed); return [k, k, k]; });
  for (let i = 0; i < n; i++) c.big.use(c.conc, 0.95 + hash2(i, b.seed) * 0.1).run(ss, rect(lerp(lo, hi, i / n) + 0.008, lerp(lo, hi, (i + 1) / n) - 0.008, -D, b.top, 0.04, 0.8, 0.9), b.deck);
  done();
  if (c.q === 2) for (const sd of b.sides) for (let s = a0 + 1.5; s < a1 - 1; s += 3) { const F = c.fine(s, sd.d * sd.out)!; F.use(IRON).box(s, sd.d * (sd.out + 0.01), b.deck(s) - D * 0.62, b.deck(s) - D * 0.62 + 0.1, 0.1, 0.03); }
}

function bent(c: Ctx, s: number, k: number) {
  const b = c.b, lo = -b.sides[0].out + 0.4, hi = b.sides[1].out - 0.4, y = b.deck(s) - rests(b);
  const a = b.A.xz(s + k * lo, lo), e = b.A.xz(s + k * hi, hi), f = Frame.between(a, e), n = hi - lo;
  if (b.style === 'timber' || b.style === 'dock') {
    const M = c.mid.use(OLDWOOD);
    f.box(M.k, -0.35, n + 0.35, y - 0.28, y + 0.01, -0.14, 0.14, 0.015);
    const m = Math.max(2, Math.round(n / 2) + 1), us = Array.from({ length: m }, (_, i) => lerp(0.15, Math.max(0.2, n - 0.15), i / (m - 1)));
    const g = Math.min(...us.map((u) => { const p = f.xz(u); return b.t.at(p[0], p[1]); }));
    const from = M.k.n;
    for (const u of us) M.use(OLDWOOD, 0.9).rod(f.P(u, g - 0.6), f.P(u, y - 0.27), 0.14, c.q ? 10 : 5);
    bake(M.k, from, (_x, h) => (h < g ? [0.5, 0.52, 0.45] : [1, 1, 1]));
    if (c.q && y - g > 1.2) { M.bar(f.P(0, g - 0.1, 0.17), f.P(n, y - 0.35, 0.17), 0.06, 0.2); M.bar(f.P(n, g - 0.1, -0.17), f.P(0, y - 0.35, -0.17), 0.06, 0.2); }
    const F = c.fine(s);
    if (F) for (const u of us) F.use(IRON, 1.4).bolt(f.P(u, y - 0.14, 0.14), f.W, 0.02);
    return;
  }
  const road = b.cls === 'drive', ch = road ? 0.6 : 0.3, r = road ? 0.4 : 0.2, K = c.big.use(c.conc, 0.8).k;
  f.box(K, -0.3, n + 0.3, y - ch, y - 0.05, -r - 0.1, r + 0.1, c.q ? 0.03 : 0);
  f.box(c.big.use(SEAL).k, -0.2, n + 0.2, y - 0.05, y + 0.01, -r, r);
  c.big.use(c.conc, 0.95);
  const m = Math.max(2, Math.round(n / (road ? 5 : 3)) + 1);
  for (let i = 0; i < m; i++) {
    const u = lerp(r, n - r, i / (m - 1)), p = f.xz(u), g = b.t.at(p[0], p[1]), from = K.n;
    K.tube(f.P(u, g - 0.5), f.P(u, Math.min(g + 0.8, y - ch - 0.3)), r, c.q ? 12 : 6);
    K.tube(f.P(u, Math.min(g + 0.8, y - ch - 0.3)), f.P(u, y - ch + 0.02), r, c.q ? 12 : 6);
    bake(K, from, (_x, h) => (h < g ? [0.5, 0.5, 0.4] : h > y - ch ? [0.6, 0.6, 0.6] : [1, 1, 1]));
  }
}

function member(c: Ctx, k: Ctx['big']['k'], a: V, e: V, w: number, h: number, k0: number, k1: number, tint: V, r = 0) {
  const from = k.n, L2 = (e[0] - a[0]) ** 2 + (e[1] - a[1]) ** 2 + (e[2] - a[2]) ** 2 || 1;
  k.strut(a, e, w, h, c.q === 2 ? r : 0);
  bake(k, from, (x, y, z, _nx, ny) => {
    const t = clamp(((x - a[0]) * (e[0] - a[0]) + (y - a[1]) * (e[1] - a[1]) + (z - a[2]) * (e[2] - a[2])) / L2, 0, 1);
    const m = lerp(k0, k1, t) * (ny < -0.3 ? 0.7 : ny > 0.5 ? 1.12 : 1);
    return [m * tint[0], m * tint[1], m * tint[2]];
  });
}

export const trussRise = (b: Bridge) => [clamp(0.9 + b.len / 30, 1.35, 2.1), clamp(b.len * 0.012, 0.1, 0.4)];

function truss(c: Ctx) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, D = b.depth, S = c.steel, wooden = b.st.s.key === 'wood';
  const [H, camber] = trussRise(b), a0 = 0.15, a1 = b.len - 0.15;
  const ss = stations(c, 0, b.len), n = Math.max(2, 2 * Math.round(b.len / (H + D) / 2.4)), xs = Array.from({ length: n + 1 }, (_, i) => lerp(a0, a1, i / n));
  c.big.use(wooden ? WOOD : c.cast, 0.75).run(ss, rect(-b.sides[0].w - 0.08, b.sides[1].w + 0.08, -0.16, b.top), b.deck);
  const chord = Math.max(0.26, D - 0.08), yb = (s: number) => b.deck(s) - D + chord / 2 - 0.04, yt = (s: number) => { const t = (s - a0) / (a1 - a0); return b.deck(s) + H + camber * 4 * t * (1 - t); };
  for (const sd of b.sides) {
    c.big.use(S, 0.85).run(ss, sided(sd.d, sd.w, rect(0.06, 0.27, -D + chord - 0.1, 0.08, 0, 0.8, 1)), b.deck);
    if (!wooden) c.mid.use(c.cast, 0.75).run(ss, sided(sd.d, sd.w, rect(0, 0.07, -0.02, 0.1, 0, 0.8, 1)), b.deck, false);
  }
  for (const sd of b.sides) {
    const o = sd.d * (sd.w + 0.16), P = (s: number, y: number, e = 0) => c.big.P(s, o + sd.d * e, y), K = c.big.use(S).k;
    const hue = (i: number, j: number): V => { const u = hash2(i, b.seed + sd.d * 7, j), v = hash2(j, i, b.seed + sd.d); const m = 0.86 + 0.28 * u; return [m * (1 + (v - 0.5) * 0.14), m, m * (1 - (v - 0.5) * 0.25)]; };
    for (let i = 0; i < n; i++) {
      const a = xs[i], e = xs[i + 1], left = i < n / 2, foot = left ? e : a, up = left ? a : e;
      c.big.use(S);
      member(c, K, P(a, yb(a)), P(e, yb(e)), 0.22, chord, 0.85, 0.8, hue(i, 1), 0.012);
      member(c, K, P(a, yt(a)), P(e, yt(e)), 0.2, 0.18, 1.05, 0.98, hue(i, 2), 0.018);
      const dk = (c.q ? c.big : c.mid).use(S).k;
      member(c, dk, P(foot, yb(foot)), P(up, yt(up)), 0.11, 0.12, 0.62, 1.05, hue(i, 3), 0.01);
    }
    xs.forEach((s, i) => {
      const end = i === 0 || i === n, w = end ? 0.18 : 0.12;
      member(c, c.big.use(S).k, P(s, yb(s) - 0.12), P(s, yt(s) + 0.08), w, w, 0.6, 1.08, hue(i, 4), 0.01);
      if (!c.q) return;
      const at = (e: number) => Frame.between(b.A.xz(s, o + e), b.A.xz(s + 1, o + e));
      for (const [y, up] of [[yb(s), 1], [yt(s), -1]] as const) {
        const L = i === 0 ? 0.05 : 0.32, R = i === n ? 0.05 : 0.32, el = [[-L, -up * 0.1], [R, -up * 0.1], [R, up * 0.16], [Math.min(R, 0.14), up * 0.34], [-Math.min(L, 0.14), up * 0.34], [-L, up * 0.16]];
        const fr = at(0);
        fr.prism(c.mid.use(S, up > 0 ? 0.75 : 1.05).k, el.map(([u, v]) => [u, y + v]), sd.d * 0.09, sd.d * 0.13);
        const F = c.fine(s, o);
        if (F) { F.use(S, 1.5); const N = fr.dir(sd.d); for (const [u, v] of [[-0.2, 0.06], [-0.08, 0.2], [0.08, 0.2], [0.2, 0.06], [0, 0.02]]) if (u > -L && u < R) F.rivet(fr.P(u, y + up * v, sd.d * 0.13), N, 0.024); }
      }
    });
    const gi = sd.d * (sd.w + 0.035), G = b.known.paint === undefined ? fin('rust', 0xb8b0b0, 0.8, 0.4) : c.guard, rr = stations(c, a0, a1);
    c.mid.use(G, 1.1).run(rr, rect(gi - 0.035, gi + 0.035, 1.02, 1.08, c.q ? 0.01 : 0, 0.8, 1.15), b.deck);
    if (c.q) for (const h of c.q === 2 ? [0.28, 0.46, 0.64, 0.82] : [0.45, 0.75]) c.mid.use(G, 0.75 + h * 0.3).run(rr, rect(gi - 0.01, gi + 0.01, h, h + 0.05, 0, 0.75, 1.1), b.deck, false);
    if (c.q === 2) for (const s of xs) c.fine(s, gi)!.use(G, 0.8).box(s, sd.d * (sd.w + 0.08), b.deck(s) + 1.03, b.deck(s) + 1.07, 0.05, 0.1);
  }
  if (c.q) {
    for (const s of xs) { const y = b.deck(s); c.big.use(S, 0.6).k.strut(c.big.P(s, lo, y - (D + 0.16) / 2), c.big.P(s, hi, y - (D + 0.16) / 2), 0.16, D - 0.12); }
    const m = Math.max(2, Math.round((hi - lo) / 0.9));
    for (let i = 1; i < m; i++) { const o = lerp(lo, hi, i / m); c.big.use(S, 0.55).run(ss, rect(o - 0.05, o + 0.05, -Math.min(D, 0.4), -0.16), b.deck, false); }
  } else c.big.use(S, 0.6).run(ss, rect(lo, hi, -D, -0.16), b.deck, false);
  if (b.known.mains && c.q) {
    const [count, dia] = b.known.mains, [c0, c1] = clear(b), path = b.A.stations(c0 - 0.2, c1 + 0.2, 4), pipe = fin('steel', 0x4c504e, 1.2, 0.5);
    const r = dia / 2, drop = -D - r * 0.7;
    for (let i = 0; i < count; i++) {
      const o = (i - (count - 1) / 2) * (dia + 0.35);
      c.mid.use(pipe).k.pipe(path.map((s) => c.mid.P(s, o, b.deck(s) + drop)), r, c.q === 2 ? 12 : 6);
      if (c.q === 2) for (let s = a0 + 3; s < a1; s += 6) c.fine(s, o)!.use(pipe, 1.3).rod(c.mid.P(s - 0.08, o, b.deck(s) + drop), c.mid.P(s + 0.08, o, b.deck(s) + drop), r + 0.035, 12);
    }
    const span = ((count - 1) / 2) * (dia + 0.35) + r + 0.12;
    xs.forEach((s, i) => {
      if (i % 2) return;
      const y = b.deck(s) + drop - r - 0.04;
      c.mid.use(S, 0.6).box(s, 0, y - 0.05, y + 0.04, 0.1, span * 2 + 0.1);
      for (const d of [-1, 1]) c.mid.box(s, d * span, y, b.deck(s) - D + 0.02, 0.05, 0.05);
    });
  }
}

function timber(c: Ctx) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, W = hi - lo, D = Math.min(b.depth, 0.45), ss = stations(c, 0, b.len, 3), deckTop = 0.03;
  const n = Math.max(2, Math.round(W / 0.7) + 1);
  for (let i = 0; i < n; i++) {
    if (!c.q && i && i < n - 1) continue;
    const o = lerp(lo + 0.12, hi - 0.12, i / (n - 1));
    c.big.use(OLDWOOD, 0.8 + hash2(i, b.seed) * 0.3).run(ss, rect(o - 0.07, o + 0.07, -D, deckTop - 0.04, 0, 0.7, 1), b.deck);
  }
  for (const sd of b.sides) c.big.use(WOOD, 0.95).run(ss, sided(sd.d, sd.out, rect(-0.04, 0.02, -0.28, deckTop + 0.02, 0.01, 0.7, 1.05)), b.deck);
  c.big.use(WOOD, 0.4).run(ss, rect(lo, hi, deckTop - 0.1, deckTop + 0.012), b.deck, false);
  if (c.q < 2) { c.big.use(WOOD, 0.95).loft(ss, () => [[hi, deckTop + 0.03], [lo, deckTop + 0.03]], (s) => b.deck(s), { open: true }); return; }
  c.big.use(WOOD, 0.45).loft(ss, () => [[hi, deckTop + 0.02], [lo, deckTop + 0.02]], (s) => b.deck(s), { open: true });
  const m = Math.floor(b.len / 0.16), h = b.len / m / 2 - 0.007;
  const tones = [0xb8a898, 0xa89c94, 0xc0a488, 0x9c948c];
  for (let i = 0; i < m; i++) {
    const s = (i + 0.5) * (b.len / m), y = b.deck(s) + deckTop + 0.045 + (hash2(i, b.seed, 2) - 0.5) * 0.008, F = c.fine(s)!, k = F.k;
    const r = hash2(i, b.seed, 4);
    k.v0 = r * 7; k.u0 = hash2(i, b.seed, 5) * 7;
    F.use(fin('timber', tones[Math.floor(hash2(i, b.seed, 6) * 4)], 0.62 + r * 0.26, 0.6));
    const a0 = lo - 0.03, a1 = hi + 0.03, cuts = W > 1.6 ? [a0, lerp(a0, a1, 0.3), lerp(a0, a1, 0.7), a1] : [a0, (a0 + a1) / 2, a1];
    const wear = (j: number) => (j === 0 || j === cuts.length - 1 ? 0.78 : 1.12), last = cuts.length - 1;
    const N0 = F.fwd(s);
    const emit = (pt: V, nrm: V, u: number, v: number, q: number) => {
      const id = k.v(pt[0], pt[1], pt[2], nrm[0], nrm[1], nrm[2], u, v) * 4;
      for (let e = 0; e < 3; e++) k.col[id + e] = Math.min(255, k.c[e] * q);
    };
    const rows: [number, number, V, number][] = [[-h, -0.03, [-N0[0] * 0.8, 0.6, -N0[2] * 0.8], 0.5], [-h + 0.01, 0, UP, 1], [h - 0.01, 0, UP, 1], [h, -0.03, [N0[0] * 0.8, 0.6, N0[2] * 0.8], 0.5]];
    const i0 = k.n;
    for (const [ds, dy, nrm, q] of rows) cuts.forEach((o, j) => emit(F.P(s + ds, o, y + dy), nrm, o, s + ds, q * wear(j)));
    for (let e = 0; e < 3; e++) for (let j = 0; j < last; j++) {
      const A = i0 + e * cuts.length + j, B = A + 1, C = A + cuts.length, E = C + 1;
      k.idx.push(A, B, E, A, E, C);
    }
    k.v0 = 0;
  }
}

function arch(c: Ctx) {
  const b = c.b, stone = b.style === 'masonry', F: Fin = stone ? STONE : c.conc, R: Fin = stone ? LIME : c.cast;
  const lo = -b.sides[0].out - 0.05, hi = b.sides[1].out + 0.05;
  const marks = [0, ...b.supports.map((q) => q.s), b.len];
  for (let k = 0; k + 1 < marks.length; k++) {
    const a = marks[k] + 0.3, e = marks[k + 1] - 0.3;
    const m = (a + e) / 2, crown = b.deck(m) - 0.15, foot = Math.min(b.ground(m), crown - 0.25);
    const n = c.q === 2 ? 16 : c.q ? 8 : 4, rise = clamp(crown - foot, 0.25, 1.6);
    const spring = crown - rise, Y = (t: number) => spring + rise * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
    const S = (t: number) => lerp(a, e, t);
    const top = (s: number) => b.deck(s) + b.top;
    for (const sd of b.sides) {
      const o = sd.d > 0 ? hi : lo, N = c.big.out(m, sd.d), end0 = marks[k], end1 = marks[k + 1];
      const K = c.big.use(F).k, bot = (s: number) => Math.min(spring, b.ground(s, o)) - 0.5;
      const wall = (s0: number, s1: number, y0: number, y1: number) => quadK(K, [c.big.P(s0, o, y0), c.big.P(s1, o, y1), c.big.P(s1, o, Math.max(y1, top(s1))), c.big.P(s0, o, Math.max(y0, top(s0)))], N, [0.75, 0.75, 1, 1]);
      wall(end0, a, bot(end0), bot(a)); wall(e, end1, bot(e), bot(end1));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, s0 = S(t0), s1 = S(t1);
        c.big.use(F); wall(s0, s1, Y(t0), Y(t1));
        if (!c.q) continue;
        const ring = stone ? 0.28 : 0.3, gap = stone ? 0.004 : 0, u0 = t0 + gap, u1 = t1 - gap;
        const oo = o + sd.d * 0.05, inset = (t: number) => S(t) + (t - 0.5) * ring * 1.2, outer = (t: number) => Math.min(top(S(t)) + 0.1, Y(t) + ring);
        c.big.use(R, stone ? 0.85 + hash2(i, b.seed) * 0.3 : 1);
        const q: V[] = [c.big.P(S(u0), oo, Y(u0)), c.big.P(S(u1), oo, Y(u1)), c.big.P(inset(u1), oo, outer(u1)), c.big.P(inset(u0), oo, outer(u0))];
        quadK(K, q, N, [0.9, 0.9, 1.05, 1.05]);
        const N2 = [N[0], -0.5, N[2]];
        quadK(K, [c.big.P(S(u0), o, Y(u0)), c.big.P(S(u1), o, Y(u1)), q[1], q[0]], N2, [0.7, 0.7, 0.8, 0.8]);
        quadK(K, [q[3], q[2], c.big.P(inset(u1), o, outer(u1)), c.big.P(inset(u0), o, outer(u0))], [N[0], 0.6, N[2]], [1, 1, 0.9, 0.9]);
      }
    }
    const K = c.big.use(F, 0.6).k;
    for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; quadK(K, [c.big.P(S(t0), lo, Y(t0)), c.big.P(S(t0), hi, Y(t0)), c.big.P(S(t1), hi, Y(t1)), c.big.P(S(t1), lo, Y(t1))], [0, -1, 0], [1, 1, 1, 1]); }
    if (k) c.big.use(F, 0.85).box(marks[k], (lo + hi) / 2, b.ground(marks[k]) - 0.6, top(marks[k]), 1.0, hi - lo + 0.1, 0.04, false);
  }
  if (stone) for (const sd of b.sides) c.big.use(LIME).run(stations(c, 0, b.len), sided(sd.d, sd.w, rect(0, sd.out - sd.w + 0.14, -0.12, 0.05, 0.02)), b.deck);
}
