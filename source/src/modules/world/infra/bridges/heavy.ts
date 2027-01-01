import { B_HARD, B_PATH } from '../../build-roads.ts';
import { ROAD_Y } from '../../layout.ts';
import { L as WL } from '../../surfaces.ts';
import { clamp, dist, lerp, noise } from '../../util.ts';
import type { V } from '../kit.ts';
import { CAP, SEAT, capOf, columns, paveQuad, raised, stemOf, uOf } from './furnish.ts';
import { DOWN, Frame, UP, apply, dim, fin, grid, ibeam, quadK, rect, sided, type Draft, type Fin } from './geo.ts';
import { Ctx, baking, barrier, panel, stations } from './parts.ts';
import { SIGNS, lettering, numberOf, type Atlas } from './signs.ts';
import type { Bridge, EndPlan, Side } from './survey.ts';
import { Wall, drips, stain, type Recess, type Stain } from './walls.ts';

interface Span { a: number; ka: number; b: number; kb: number }
const DARKIRON = fin('steel', 0x4a4440, 1, 0.7);
const PAD = fin('matte', 0x1c1c1c, 1, 0.2);

const steelStyle = (b: Bridge) => b.style === 'through' || b.style === 'girder' || b.style === 'beams';

function spansOf(b: Bridge): Span[] {
  const end = (en: EndPlan) => {
    if (!raised(b, en)) return en.k ? b.len : 0;
    const edge = en.k ? b.len : 0;
    return edge + (en.k ? -0.04 : 0.04);
  };
  const L = [{ s: end(b.ends[0]), skew: 0 }, ...b.supports, { s: end(b.ends[1]), skew: 0 }];
  const gap = b.style === 'slab' ? 0 : 0.05;
  return L.slice(1).map((q, i) => ({ a: L[i].s + (i ? gap : 0), ka: L[i].skew, b: q.s - (i < L.length - 2 ? gap : 0), kb: q.skew }));
}

export const crownOf = (b: Bridge) => {
  if (b.cls !== 'rail') return b.top;
  if (b.style === 'through') return clamp(1.75 - b.depth, 0.75, 1.35);
  if (b.style === 'slab') return 0.75;
  if (b.style === 'precast') return 0.6;
  return 0.35;
};

function girders(b: Bridge): number[] {
  const lo = -b.sides[0].out, hi = b.sides[1].out, W = hi - lo;
  if (b.style === 'through') return [lo + 0.25, hi - 0.25];
  const [gap, inset] = b.style === 'beams' ? (b.cls === 'rail' ? [0.75, 0.18] : [1.6, 0.5]) : b.style === 'precast' ? (b.cls === 'rail' ? [1.0, 0.5] : [2.2, 1.1]) : b.cls === 'rail' ? [2.2, 0.7] : [2.6, 1.0];
  const n = Math.max(2, Math.round((W - 2 * inset) / gap) + 1);
  return Array.from({ length: n }, (_, i) => lerp(lo + inset, hi - inset, i / (n - 1)));
}

function over(c: Ctx, d: Draft, sp: Span, sec: number[][], caps = c.q > 0) {
  const b = c.b, ss = c.q === 2 && caps ? b.A.stations(sp.a, sp.b, b.over ? 2.5 : 5) : stations(c, sp.a, sp.b);
  const at = (s: number, o: number) => s + lerp(sp.ka, sp.kb, (s - sp.a) / (sp.b - sp.a || 1)) * o;
  d.loft(ss, () => sec, (s) => b.deck(s), { caps, at: sp.ka || sp.kb ? at : undefined });
}

function cross(d: Draft, s: number, k: number, o0: number, o1: number, y0: number, y1: number, t: number, r = 0) {
  const a = d.P(s + k * o0, o0, (y0 + y1) / 2), e = d.P(s + k * o1, o1, (y0 + y1) / 2);
  d.bar(a, e, t, y1 - y0, r);
}

export function drawHeavy(c: Ctx, atlas: Atlas) {
  const b = c.b, sps = spansOf(b);
  const whole = stations(c, 0, b.len);
  const G = girders(b);

  const done = c.q ? baking(c, weather(c, sps)) : null;
  for (const sp of sps) superstructure(c, sp, G);
  done?.();
  joints(c, sps);
  if (b.cls === 'rail') track(c, whole);
  else {
    for (const sd of b.sides) c.big.use(c.cast).run(whole, sided(sd.d, sd.w, rect(-0.05, Math.max(0.1, sd.out - sd.w), -0.3, sd.h + (steelStyle(b) ? 0.02 : 0.1), c.q ? 0.03 : 0, 0.8, 1.05)), b.deck);
    for (const sd of b.sides) for (const [s0, s1] of sd.runs) barrier(c, sd, s0, s1, sd.guard, sd.w + (sd.guard === 'jersey' ? 0.08 : 0.14), sd.h);
  }

  for (const q of b.supports) pier(c, q, G, atlas);
  for (const en of b.ends) {
    if (raised(b, en)) abutment(c, en, G);
    else if (!en.through && !b.ramp) stub(c, en);
  }
  if (b.over) pave(c);
  if (b.over && c.q) {
    for (const l of b.lamps) fixture(c, l);
    for (const pl of b.placards) placard(c, pl, atlas);
    if (b.known.banner) banner(c, atlas);
    if (c.q === 2) stencil(c, atlas);
  }
}

function weather(c: Ctx, sps: Span[]) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, steel = steelStyle(b);
  return (s: number, o: number, y: number, up: number): V => {
    const h = y - b.deck(s), inside = clamp((Math.min(o - lo, hi - o) - 0.5) / 2.2, 0, 1);
    let end = 99;
    for (const sp of sps) end = Math.min(end, Math.abs(s - sp.a - sp.ka * o), Math.abs(s - sp.b - sp.kb * o));
    const n = noise(s / 3.1 + 40, o / 2.3 + 40, b.seed), r = noise(s / 1.7 + 70, h / 1.2 + o, b.seed + 9);
    const below = h < -0.05 ? 1 : 0, damp = (1 - clamp(end / 2.5, 0, 1)) * below;
    let k = (0.88 + 0.24 * n) * (1 - 0.35 * inside * below) * (up < -0.5 ? 0.85 : 1) * (1 - 0.18 * damp);
    if (steel) {
      const low = 1 - clamp((h + b.depth) / Math.max(0.3, b.depth * 0.7), 0, 1), rust = clamp(low * (r - 0.35) * 1.3 + damp * 0.35, 0, 1) * (b.cls === 'rail' ? 1 : 0.4);
      k *= 1 + rust * 0.3;
      return [k * (1 + rust * 0.7), k * (1 + rust * 0.08), k * (1 - rust * 0.25)];
    }
    const dirt = clamp((0.5 - r) * 0.8, 0, 0.3) + damp * 0.1;
    return [k * (1 - dirt * 0.7), k * (1 - dirt * 0.85), k * (1 - dirt * 1.1)];
  };
}

function stencil(c: Ctx, atlas: Atlas) {
  const b = c.b, cell = atlas.find.get(`stencil:${numberOf(b)}`);
  if (cell === undefined) return;
  for (const sd of b.sides) {
    const through = b.style === 'through', o = sd.d * (sd.out - (through ? 0.25 : 0.7) + 0.03);
    const h = through ? 0.16 : Math.min(0.13, b.depth * 0.18), w = h * 3, s = sd.d > 0 ? Math.min(b.len - 3.3, 3.3) : b.len - 3.3, y = b.deck(s) + (through ? crownOf(b) * 0.5 : -b.depth * 0.55);
    faceQuad(c, o, sd.d, s, y, w, h, atlas, cell, 0.8);
  }
}

function faceQuad(c: Ctx, o: number, d: number, s: number, y: number, hw: number, hh: number, atlas: Atlas, cell: number, shade = 1) {
  const P = (u: number, v: number) => c.b.A.P(s + d * u, o, y + v);
  lettering(c.o.own(SIGNS), atlas, cell, [P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, hh)], 0, 1, shade);
}

function superstructure(c: Ctx, sp: Span, G: number[]) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, D = b.depth, T = b.top, cr = crownOf(b);
  const len = sp.b - sp.a, B = c.big.use(c.steel), K = (s: number) => lerp(sp.ka, sp.kb, (s - sp.a) / (len || 1));
  const rail = b.cls === 'rail';
  switch (b.style) {
    case 'through': {
      over(c, B.use(c.steel, 0.55), sp, rect(lo + 0.3, hi - 0.3, T - 0.06, T), false);
      for (const o of G) {
        const w = 0.5;
        if (!c.q) { over(c, B.use(c.steel), sp, rect(o - 0.2, o + 0.2, -D, cr), false); continue; }
        over(c, B.use(c.steel), sp, ibeam(o, w, -D, cr, 0.05, 0.04));
        if (c.q === 2) for (const [h0, h1] of [[cr - 0.09, cr - 0.05], [-D + 0.05, -D + 0.09]]) over(c, B.use(c.steel, 0.9), sp, rect(o - 0.2, o + 0.2, h0, h1), false);
        plate(c, sp, o, w, -D + 0.05, cr - 0.05, [-1, 1], 1.5);
        if (c.q) {
          const n = Math.max(1, Math.round(len / 1.5)), inn = o < 0 ? 1 : -1;
          for (let i = 1; i < n; i += 2) { const s = sp.a + (len * i) / n + K(sp.a + (len * i) / n) * o, y = b.deck(s); c.mid.use(c.steel, 0.9).bar(c.mid.P(s, o + inn * 0.08, y + cr - 0.25), c.mid.P(s, o + inn * 0.5, y), 0.04, 0.22); }
        }
      }
      floor(c, sp, G[0], G[1], -D, T - 0.06, 1.5);
      if (c.q) { const n = Math.floor((G[1] - G[0]) / 1.2); for (let i = 1; i < n; i++) { const o = lerp(G[0], G[1], i / n); over(c, B.use(c.steel, 0.75), sp, ibeam(o, 0.2, lerp(-D, T, 0.25), T - 0.06, 0.025, 0.016), false); } }
      return;
    }
    case 'girder': {
      const sl = rail ? 0.12 : Math.min(0.25, D * 0.3);
      if (rail) {
        over(c, B.use(c.steel, 0.6), sp, rect(lo + 0.15, hi - 0.15, T - sl, T), false);
        for (const sd of b.sides) over(c, B.use(c.steel), sp, sided(sd.d, sd.out - 0.12, c.q ? [[-0.04, T - 0.14, 0.8], [0.12, T - 0.14, 0.9], [0.12, T - 0.1, 1], [0, T - 0.1, 0.8], [0, cr - 0.04, 0.85], [0.1, cr - 0.04, 1], [0.1, cr, 1.1], [-0.04, cr, 1]] : rect(-0.05, 0.1, T - 0.14, cr)));
        if (c.q) for (const sd of b.sides) for (let s = sp.a + 0.5; s < sp.b - 0.3; s += 1.2) {
          const o = sd.d * (sd.out - 0.1), y = b.deck(s), q = s + K(s) * o, gi = (sd.d > 0 ? G[G.length - 1] : G[0]);
          B.use(c.steel, 0.85).box(q, o + sd.d * 0.04, y + T - 0.1, y + cr - 0.04, 0.025, 0.1);
          c.mid.use(c.steel, 0.7).bar(c.mid.P(q, gi, y - D * 0.75), c.mid.P(q, o - sd.d * 0.05, y - 0.18), 0.04, 0.08);
          c.mid.bar(c.mid.P(q, gi, y - 0.2), c.mid.P(q, o - sd.d * 0.04, y - 0.2), 0.1, 0.08);
        }
      } else over(c, B.use(c.conc, 0.75), sp, rect(lo, hi, T - sl, T), false);
      const w = clamp(D * 0.5, 0.35, 0.55);
      G.forEach((o, i) => {
        over(c, B.use(c.steel, i && i < G.length - 1 ? 0.8 : 1), sp, ibeam(o, w, -D, T - sl, 0.045, 0.035, !c.q));
        plate(c, sp, o, w, -D + 0.045, T - sl - 0.045, i === 0 ? [-1] : i === G.length - 1 ? [1] : c.q === 2 ? [-1] : [], 1.3);
      });
      if (c.q) for (let s = sp.a + 0.3; s < sp.b - 0.2; s += Math.max(2.6, (len - 0.6) / Math.max(1, Math.round((len - 0.6) / 3.9)))) for (let i = 0; i + 1 < G.length; i++) {
        const y = b.deck(s), k = K(s), o0 = G[i] + 0.05, o1 = G[i + 1] - 0.05, y0 = y - D + 0.12, y1 = y + T - sl - 0.1;
        B.use(c.steel, 0.7);
        cross(B, s, k, o0, o1, y0 - 0.05, y0 + 0.05, 0.08); cross(B, s, k, o0, o1, y1 - 0.05, y1 + 0.05, 0.08);
        if (y1 - y0 > 0.35) { B.bar(B.P(s + k * o0, o0, y0), B.P(s + k * o1, o1, y1), 0.07, 0.07); if (c.q === 2) B.bar(B.P(s + k * o0 + 0.08, o0, y1), B.P(s + k * o1 + 0.08, o1, y0), 0.07, 0.07); }
      }
      return;
    }
    case 'beams': {
      const sl = Math.min(rail ? 0.1 : 0.22, D * 0.3);
      over(c, B.use(rail ? dim(c.steel, 0.55) : dim(c.conc, 0.7)), sp, rect(lo, hi, T - sl, T), false);
      const n = G.length, w = Math.min(0.32, ((G[n - 1] - G[0]) / (n - 1)) * 0.6);
      G.forEach((o, i) => {
        const edge = i === 0 || i === n - 1;
        if (!c.q && !edge) return;
        over(c, B.use(c.steel, edge ? 1 : 0.72), sp, ibeam(o, w, -D, T - sl, 0.035, 0.025, !c.q), edge && c.q > 0);
      });
      if (!c.q) over(c, B.use(c.steel, 0.5), sp, rect(lo + 0.2, hi - 0.2, -D + 0.02, T - sl), false);
      if (c.q && D - sl > 0.4) {
        plate(c, sp, G[0], w + 0.04, -D + 0.035, T - sl - 0.035, [-1], 2);
        plate(c, sp, G[n - 1], w + 0.04, -D + 0.035, T - sl - 0.035, [1], 2);
      }
      if (rail) {
        for (const sd of b.sides) over(c, B.use(c.steel, 1.05), sp, sided(sd.d, sd.out - 0.1, c.q ? [[-0.15, T - sl, 0.8], [0.13, T - sl, 1], [0.13, cr - 0.08, 1], [0.17, cr - 0.08, 0.9], [0.17, cr, 1.1], [-0.19, cr, 1.1], [-0.19, cr - 0.08, 0.8], [-0.15, cr - 0.08, 0.8]] : rect(-0.15, 0.13, T - sl, cr)));
        if (c.q === 2) for (const sd of b.sides) {
          const N = c.big.out(sp.a, sd.d);
          for (let s = sp.a + 0.15; s < sp.b - 0.1; s += 0.16) {
            const o = sd.d * (sd.out + 0.03), F = c.fine(s, o)!.use(c.steel, 2);
            for (const h of [cr - 0.15, T - sl + 0.07]) F.rivet(F.P(s + K(s) * o, o, b.deck(s) + h), N, 0.022);
          }
        }
      }
      if (c.q) { const m = Math.max(1, Math.round(len / 3)); for (let i = 0; i <= m; i++) { const s = sp.a + 0.35 + ((len - 0.7) * i) / m, y = b.deck(s); cross(B.use(c.steel, 0.65), s, K(s), G[0], G[n - 1], y - D + 0.1, y + T - sl - 0.06, 0.03); } }
      return;
    }
    case 'precast': {
      const sl = Math.min(rail ? 0.1 : 0.22, D * 0.3);
      over(c, B.use(c.conc, 0.8), sp, rect(lo, hi, T - sl, T), true);
      const n = G.length, pitch = (G[n - 1] - G[0]) / (n - 1);
      if (!c.q) over(c, B.use(c.conc, 0.7), sp, rect(lo, hi, -D, T - sl), false);
      else for (const o of G) {
        const h0 = -D, h1 = T - sl, h = h1 - h0;
        const sec = rail ? rect(o - pitch / 2 + 0.012, o + pitch / 2 - 0.012, h0, h1, 0.04, 0.85, 0.7)
          : [[-0.32, 0, 0.9], [0.32, 0, 0.9], [0.32, 0.2, 1], [0.09, 0.4, 0.8], [0.09, 0.78, 0.7], [0.3, 0.9, 0.8], [0.3, 1, 0.8], [-0.3, 1, 0.8], [-0.3, 0.9, 0.8], [-0.09, 0.78, 0.7], [-0.09, 0.4, 0.8], [-0.32, 0.2, 1]].map((q) => [o + q[0], h0 + q[1] * h, q[2]]);
        over(c, B.use(c.conc, 0.95), sp, sec, true);
      }
      if (c.q && !rail) for (const s of [sp.a + 0.3, sp.b - 0.3, (sp.a + sp.b) / 2]) cross(B.use(c.conc, 0.7), s, K(s), G[0], G[n - 1], b.deck(s) - D + 0.2, b.deck(s) + T - sl, 0.25);
      if (rail) {
        for (const sd of b.sides) {
          over(c, B.use(c.cast), sp, sided(sd.d, sd.out, c.q ? [[-0.35, T - sl, 0.7], [-0.02, T - sl, 0.8], [0.08, T + 0.02, 0.95], [0.08, cr - 0.05, 1.02], [0.03, cr, 1.1], [-0.3, cr, 1.1], [-0.35, cr - 0.05, 0.9]] : rect(-0.35, 0.08, T - sl, cr)));
          if (c.q) over(c, B.use(c.conc, 0.45), sp, sided(sd.d, sd.out, rect(-0.05, 0.005, -D + (D - sl) * 0.5, -D + (D - sl) * 0.5 + 0.04)), false);
        }
        pipeRail(c, sp, cr);
      }
      return;
    }
    default: {
      over(c, B.use(c.conc, 0.85), sp, c.q ? rect(lo, hi, -D, T, 0.05, 0.7, 0.95) : rect(lo, hi, -D, T), true);
      for (const sd of b.sides) {
        const top = rail ? cr : 0.12;
        over(c, B.use(c.conc, 1), sp, sided(sd.d, sd.out, rail ? rect(-0.4, 0.02, -D + 0.05, top, c.q ? 0.04 : 0, 0.85, 1) : rect(-0.3, 0.05, -D + 0.05, top, 0.03, 0.85, 1)));
        if (rail) {
          over(c, B.use(c.cast, 1), sp, sided(sd.d, sd.out, rect(-0.48, 0.12, top, top + 0.16, c.q ? 0.04 : 0, 0.75, 1.1)));
          over(c, B.use(c.cast, 0.95), sp, sided(sd.d, sd.out, rect(-0.1, 0.08, -D + 0.02, -D + 0.16, 0.03, 0.8, 1)));
          if (c.q && len > 4) {
            const n = Math.max(1, Math.round(len / 4.2));
            for (let i = 0; i < n; i++) {
              const s0 = sp.a + (len * i) / n, s1 = sp.a + (len * (i + 1)) / n, o = sd.d * (sd.out + 0.02), y = b.deck((s0 + s1) / 2);
              const f = Frame.between(b.A.xz(s0 + K(s0) * o, o), b.A.xz(s1 + K(s1) * o, o));
              panel(B, f, 0.45, s1 - s0 - 0.45, y - D + 0.24, y + top - 0.14, 0, sd.d, c.conc, 0.05, 0.1);
            }
          }
        }
      }
      if (c.q && len > 6) for (const sd of b.sides) over(c, B.use(c.conc, 0.6), sp, sided(sd.d, sd.out - 0.6, rect(-0.02, 0.02, -D - 0.004, -D)), false);
      return;
    }
  }
}

function floor(c: Ctx, sp: Span, o0: number, o1: number, h0: number, h1: number, gap: number) {
  const len = sp.b - sp.a, n = Math.max(1, Math.round(len / gap));
  if (!c.q) { over(c, c.big.use(c.steel, 0.5), sp, rect(o0, o1, h0 + 0.1, h1), false); return; }
  for (let i = 0; i <= n; i++) {
    const s = lerp(sp.a + 0.15, sp.b - 0.15, i / n), k = lerp(sp.ka, sp.kb, i / n), y = c.b.deck(s), d = c.big.use(c.steel, 0.75);
    cross(d, s, k, o0, o1, y + h0, y + h1, 0.03);
    if (c.q === 2) { d.use(c.steel, 0.95); cross(d, s, k, o0, o1, y + h0, y + h0 + 0.03, 0.3); }
  }
}

function plate(c: Ctx, sp: Span, o: number, w: number, h0: number, h1: number, sides: number[], gap: number) {
  if (!c.q || !sides.length) return;
  const b = c.b, len = sp.b - sp.a, n = Math.max(1, Math.round(len / gap)), ext = w / 2 - 0.04, deep = h1 - h0;
  const older = b.cls === 'rail', K = (s: number) => lerp(sp.ka, sp.kb, (s - sp.a) / (len || 1));
  const mid = (b.sides[1].out - b.sides[0].out) / 2;
  const leg = clamp(deep * 0.12, 0.07, 0.13), web = 0.02;
  const seen = Math.abs(o - mid) > (b.sides[1].out + b.sides[0].out) / 2 - 1.6;
  if (older && seen && c.q === 2) for (const d of sides) {
    for (const [a, e] of [[h0, h0 + leg], [h1 - leg, h1]]) over(c, c.mid.use(c.steel, 1.25), sp, rect(o + d * 0.01, o + d * (web + 0.014), a, e), false);
    const faceN = c.mid.out(sp.a, d);
    for (let s0 = sp.a + 0.1; s0 < sp.b - 0.05; s0 += 0.15) {
      const s = s0 + K(s0) * o, y = b.deck(s), F = c.fine(s, o)!.use(c.steel, 1.5);
      for (const h of [h0 + leg * 0.55, h1 - leg * 0.55]) F.rivet(F.P(s, o + d * (web + 0.014), y + h), faceN, 0.021);
      if (h0 + b.depth < 0.1 && d * (o - mid) > 0) F.rivet(F.P(s, o + d * (w / 2 - 0.08), y - b.depth), DOWN, 0.02);
    }
  }
  for (let i = 0; i <= n; i++) {
    const s0 = lerp(sp.a + 0.3, sp.b - 0.3, i / n), s = s0 + lerp(sp.ka, sp.kb, i / n) * o, y = b.deck(s), end = i === 0 || i === n;
    for (const d of sides) {
      for (const e of end && c.q > 0 ? [-0.13, 0.13] : [0]) {
        c.big.use(c.steel, 1.35).box(s + e, o + (d * ext) / 2, y + h0, y + h1, end ? 0.04 : 0.028, ext);
        const F = c.fine(s, o);
        if (!F) continue;
        if (older) {
          F.use(c.steel, 1.25).box(s + e + 0.055, o + d * (web + 0.012), y + h0 + leg, y + h1 - leg, 0.09, 0.024);
          if (d === sides[0] || b.style === 'through') for (let h = h0 + leg + 0.1; h < h1 - leg - 0.05; h += 0.15) F.use(c.steel, 1.6).rivet(F.P(s + e + 0.06, o + d * (web + 0.024), y + h), F.out(s, d), 0.02);
        }
      }
      if (d === sides[0] && deep > 1.6 && i < n && c.q === 2) {
        const s1 = lerp(sp.a + 0.3, sp.b - 0.3, (i + 1) / n) + lerp(sp.ka, sp.kb, (i + 1) / n) * o;
        if (i !== Math.max(1, Math.round(n / 4)) && i !== Math.min(n - 2, Math.round((3 * n) / 4))) c.fine(s, o)!.use(c.steel, 1.2).bar(c.big.P(s, o + d * 0.07, y + h0 + deep * 0.72), c.big.P(s1, o + d * 0.07, b.deck(s1) + h0 + deep * 0.72), 0.1, 0.022);
      }
    }
    const splice = len > 9 ? i === Math.max(1, Math.round(n / 4)) || i === Math.min(n - 2, Math.round((3 * n) / 4)) : len > 5 && i === Math.floor(n / 2);
    if (splice && i < n) {
      const m = s + (len - 0.6) / n / 2, Y = b.deck(m), ih = Math.min(0.1, deep * 0.14);
      for (const d of sides) {
        const D = c.mid;
        D.use(c.steel, 1.4).box(m, o + d * 0.032, Y + h0 + leg + 0.02, Y + h1 - leg - 0.02, 0.46, 0.028);
        D.use(c.steel, 0.4).box(m, o + d * 0.02, Y + h0 + leg, Y + h1 - leg, 0.02, 0.02);
        const F = c.fine(m, o);
        if (!F) continue;
        const N = F.out(m, d);
        F.use(c.steel, 1.9);
        for (let h = h0 + leg + 0.08; h < h1 - leg - 0.06; h += Math.max(0.1, ih * 0.9)) for (const e of [-0.17, -0.08, 0.08, 0.17]) F.rivet(F.P(m + e, o + d * 0.046, Y + h), N, 0.022);
        F.use(c.steel, 1.3).box(m, o + (d * (w / 2 + 0.03)) / 2, Y + h0, Y + h0 + 0.018, 0.9, w / 2 - 0.05);
      }
      const F = c.fine(m, o);
      if (F && h0 < 0 && Math.abs(h0 + b.depth) < 0.1) {
        F.use(c.steel, 1.2).box(m, o, Y - b.depth - 0.016, Y - b.depth, 0.9, w);
        for (let e = -0.38; e <= 0.39; e += 0.095) for (const g of [-1, 1]) F.use(c.steel, 1.8).rivet(F.P(m + e, o + g * (w / 2 - 0.1), Y - b.depth - 0.016), DOWN, 0.022);
      }
    }
  }
}

function joints(c: Ctx, sps: Span[]) {
  const b = c.b, cr = crownOf(b), D = b.depth, steel = steelStyle(b);
  if (!c.q) return;
  const marks: [number, number, number][] = [];
  for (const q of b.supports) marks.push([q.s, q.skew, 0]);
  for (const en of b.ends) if (raised(b, en)) marks.push([en.k ? b.len - 0.1 : 0.1, 0, en.k ? -1 : 1]);
  const edge = (sd: Side) => (b.style === 'precast' && b.cls === 'rail' ? sd.out + 0.08 : b.cls === 'rail' ? sd.out + (b.style === 'beams' ? 0.07 : b.style === 'girder' ? 0.01 : b.style === 'slab' ? 0.12 : 0) : sd.out);
  for (const [s, k, into] of marks) for (const sd of b.sides) {
    if (b.style === 'through') continue;
    const o = sd.d * edge(sd), q = s + k * o, y = b.deck(s), h0 = b.cls === 'rail' ? y + (b.style === 'slab' ? -D + 0.05 : b.style === 'precast' ? b.top - 0.02 : -0.12) : y - 0.3, h1 = y + (b.cls === 'rail' ? cr : sd.h + 0.02);
    if (steel) {
      const m = q + into * 0.12;
      c.mid.use(c.steel, 1.4).box(m, o, h0, h1, 0.28, 0.025);
      const F = c.fine(m, o);
      if (F) for (let h = h0 + 0.07; h < h1 - 0.04; h += 0.12) F.use(c.steel, 1.9).rivet(F.P(m + 0.08, o + sd.d * 0.013, h), F.out(m, sd.d), 0.018);
    } else {
      c.mid.use(PAD).box(q + into * 0.02, o - sd.d * 0.12, h0, h1 + 0.006, 0.07, 0.26);
      if (c.q === 2) for (const e of [-0.07, 0.07]) c.fine(q, o)!.use(c.cast, 0.75).box(q + e + into * 0.02, o - sd.d * 0.12, h0 + 0.02, h1 + 0.004, 0.05, 0.27);
    }
  }
  if (b.cls === 'drive' && c.q === 2) for (const [s, k, into] of marks) {
    const hw = b.st.e.hw, q = s + into * 0.1, y = b.deck(s) + ROAD_Y;
    const F = c.fine(q);
    const strip = (a: number, e: number, h: number, f: Fin) => { F!.use(f); const P = (ds: number, o: number) => F!.P(q + ds + k * o, o, y + h); quadK(F!.k, [P(a, -hw), P(a, hw), P(e, hw), P(e, -hw)], UP, [1, 1, 1, 1]); };
    strip(-0.05, 0.05, 0.012, PAD); strip(-0.13, -0.05, 0.01, DARKIRON); strip(0.05, 0.13, 0.01, DARKIRON);
  }
  if (!b.over) return;
  for (const sp of sps) for (const sd of b.sides) {
    const len = sp.b - sp.a, n = len > 6 ? Math.max(1, Math.round(len / 9)) : 0;
    for (let i = 0; i < n; i++) {
      let s0 = lerp(sp.a, sp.b, (i + 0.5) / n);
      if (b.placards.some((p) => p.d === sd.d && Math.abs(p.s - s0) < 2)) s0 += 2.6;
      if (s0 > sp.b - 1) continue;
      const o = sd.d * edge(sd), s = s0 + lerp(sp.ka, sp.kb, (s0 - sp.a) / len) * o, y = b.deck(s);
      if (b.cls !== 'rail') { c.fine(s, o)?.use(DARKIRON).box(s, sd.d * (b.st.e.hw - 0.25), y + ROAD_Y, y + ROAD_Y + 0.012, 0.6, 0.35); continue; }
      if (b.style === 'through') continue;
      const h = y + (b.style === 'slab' ? 0.02 : 0.1);
      c.mid.use(DARKIRON, 1.3).rod(c.mid.P(s, o - sd.d * 0.05, h), c.mid.P(s, o + sd.d * 0.22, h - 0.05), 0.05, 8);
      c.mid.k.tube(c.mid.P(s, o - sd.d * 0.02, h - 0.01), c.mid.P(s, o + sd.d * 0.04, h - 0.02), 0.09, 8);
      const m = o + sd.d * 0.225, N = c.mid.out(s, sd.d), ctr = c.mid.P(s, m, h - 0.05);
      const K = c.mid.use(PAD).k;
      for (let e = 0; e < 6; e++) K.tri(ctr, c.mid.P(s + Math.cos(e * 1.0472) * 0.05, m, h - 0.05 + Math.sin(e * 1.0472) * 0.05), c.mid.P(s + Math.cos((e + 1) * 1.0472) * 0.05, m, h - 0.05 + Math.sin((e + 1) * 1.0472) * 0.05), N);
      if (!steel) spoutStain(c, s, o, sd.d, h - 0.08, Math.min(0.6, h - (y - D) - 0.1));
    }
  }
}

function spoutStain(c: Ctx, s: number, o: number, d: number, y: number, len: number) {
  if (len < 0.15) return;
  const w = o + d * 0.006, K = c.mid.use(faceLook(c)).k, U = [-0.16, -0.05, 0.05, 0.16];
  grid(K, 3, 2, c.mid.out(s, d), (i, j) => {
    const core = i === 1 || i === 2 ? [0, 0.45, 0.7][j] : 0, taper = [0.5, 0.8, 1][j];
    return [c.mid.P(s + U[i] * taper, w, y - len * (1 - j / 2)), [1 - core * 0.4, 1 - core * 0.5, 1 - core * 0.58]];
  });
}
const faceLook = (c: Ctx) => (c.b.style === 'precast' ? dim(c.cast, 1.02) : c.conc);

function pipeRail(c: Ctx, sp: Span, h: number) {
  for (const sd of c.b.sides) {
    const saved = c.guard; c.guard = fin('steel', 0x8e918f, 1.1, 0.3);
    barrier(c, sd, sp.a + 0.2, sp.b - 0.2, 'pipe', sd.out - 0.14, h - 0.35);
    c.guard = saved;
  }
}

function track(c: Ctx, whole: number[]) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, g = c.o.world.g;
  const inset = b.style === 'through' ? 0.3 : b.style === 'slab' || b.style === 'precast' ? 0.3 : 0.12;
  g.use(WL.gravel, 0xc8c0b8, 0.8, B_PATH);
  for (let i = 0; i + 1 < whole.length; i++) {
    const s0 = whole[i], s1 = whole[i + 1], y0 = b.deck(s0) - 0.015, y1 = b.deck(s1) - 0.015;
    const v = [[s0, lo + inset, y0], [s0, hi - inset, y0], [s1, hi - inset, y1], [s1, lo + inset, y1]].map(([s, o, y]) => { const p = b.A.P(s, o, y); return g.v(p[0], p[1], p[2], 0, 1, 0, o, s); });
    g.up(v[0], v[1], v[2]); g.up(v[0], v[2], v[3]);
  }
  if (b.style === 'girder' || b.style === 'beams') {
    const saved = c.guard; c.guard = fin('painted', 0x77797a, 1.1, 0.35);
    for (const sd of b.sides) if (!(b.known.banner && b.known.banner.side === sd.d && b.over)) barrier(c, sd, 0.3, b.len - 0.3, 'pipe', sd.out - 0.12, 0.3);
    c.guard = saved;
  }
  if (c.q === 2 && (b.style === 'girder' || b.style === 'slab')) {
    const o = hi - (b.style === 'slab' ? -0.1 : inset + 0.15), path = stations(c, 0.2, b.len - 0.2, 8).map((s) => b.A.P(s, o, b.deck(s) + (b.style === 'slab' ? crownOf(b) - 0.07 : 0.2)));
    c.mid.use(fin('steel', 0x8a8a86, 1, 0.4)).k.pipe(path, 0.03, 6);
  }
}

function bearing(c: Ctx, s: number, o: number, y: number, w: number) {
  const d = c.mid, base = y - SEAT, plinth = 0.07, top = base + plinth;
  d.use(c.cast, 0.8).box(s, o, base - 0.02, top, 0.42, w + 0.26, 0.015, false);
  if (steelStyle(c.b)) {
    if (c.q < 2) { d.use(DARKIRON).box(s, o, top, y, 0.24, w); return; }
    d.use(DARKIRON).box(s, o, top, top + 0.035, 0.34, w + 0.16, 0, false);
    const f = Frame.between(c.b.A.xz(s, o), c.b.A.xz(s + 1, o));
    f.prism(d.use(fin('rust', 0xd8d0c8, 0.9, 0.5)).k, [[-0.1, top + 0.035], [0.1, top + 0.035], [0.05, y - 0.035], [-0.05, y - 0.035]], -w * 0.45, w * 0.45);
    d.use(DARKIRON).box(s, o, y - 0.035, y + 0.005, 0.3, w + 0.02, 0, true);
    const F = c.fine(s, o)!;
    F.use(DARKIRON, 1.6);
    for (const e of [-0.13, 0.13]) for (const g of [-1, 1]) F.post(s + e, o + g * (w / 2 + 0.04), top + 0.035, top + 0.075, 0.018, 5);
    F.rod(F.P(s, o - w * 0.5, y - 0.06), F.P(s, o + w * 0.5, y - 0.06), 0.03, 6);
  } else d.use(PAD).box(s, o, top, y, 0.28, Math.min(w, 0.6) * 0.9);
}

function pier(c: Ctx, q: Bridge['supports'][number], G: number[], atlas: Atlas) {
  const b = c.b, lo = -b.sides[0].out, hi = b.sides[1].out, at = (o: number) => q.s + q.skew * o;
  const a = b.A.xz(at(lo + 0.4), lo + 0.4), e = b.A.xz(at(hi - 0.4), hi - 0.4), n = dist(a, e), f = Frame.between(a, e);
  const y = b.deck(q.s) - b.depth, seat = y - (b.style === 'slab' ? 0 : SEAT), cols = columns(b, n, q.kind);
  const gAt = (u: number) => { const p = f.xz(u); return b.t.at(p[0], p[1]); };
  const k = c.big.use(c.conc).k, ext = 0.35;
  if (cols.length === 1) {
    const t = cols[0].t / 2, lip = t + 0.08;
    const core = c.q ? t - 0.08 : t;
    f.box(k, -ext + t, n + ext - t, Math.min(gAt(0), gAt(n)) - 0.6, seat - 0.3, -core, core, 0, false);
    const g0 = Math.min(gAt(0), gAt(n)) - 0.6;
    for (const u of [-ext + t, n + ext - t]) k.tube(f.P(u, g0), f.P(u, seat - 0.3), t, c.q ? 12 : 6);
    f.box(c.big.use(c.cast, 0.8).k, -ext, n + ext, seat - 0.32, seat, -Math.max(lip, capOf(b) / 2 - 0.1), Math.max(lip, capOf(b) / 2 - 0.1), c.q ? 0.03 : 0);
    pierWall(c, f, q, G, -ext + t, n + ext - t, t, Math.max(gAt(0), gAt(n)) + 0.6, seat - 0.32);
    if (c.q) f.box(c.big.use(c.grim).k, -ext + t, n + ext - t, Math.min(gAt(0), gAt(n)) - 0.6, Math.max(gAt(0), gAt(n)) + 0.35, -t - 0.05, t + 0.05, 0.02, false);
  } else {
    const t = capOf(b) / 2, ch = CAP;
    f.prism(c.big.use(c.conc, 0.75).k, [[-ext - 0.1, seat], [n + ext + 0.1, seat], [n + ext + 0.1, seat - 0.35], [n - 0.2, seat - ch], [0.2, seat - ch], [-ext - 0.1, seat - 0.35]], -t, t);
    if (c.q && n > 1) for (const d of [-1, 1]) {
      const stains = stainsFrom(c, G, f, q, seat - 0.02, d, 0.5);
      new Wall({ f, u0: 0.2, u1: n - 0.2, w: d * (t + 0.005), dir: d, ground: () => seat - ch, top: () => seat, look: c.conc, seed: b.seed + d, q: c.q, cover: () => 0.8, lip: 0.6, stains }).draw(k);
    }
    for (const col of cols) {
      const u = (col.u0 + col.u1) / 2, r = col.t / 2, g = gAt(u), top = seat - ch + 0.05;
      if (b.style === 'precast' || b.cls === 'drive') column(c, f.P(u, 0), r, g, top); else if (!c.q) f.box(c.big.use(c.conc, 0.85).k, u - r, u + r, g - 0.5, top, -r, r, 0, false);
      else for (const turn of [0, 1]) for (const d of [-1, 1]) {
        const at3 = f.P(u, 0), fr = turn ? new Frame(at3[0], at3[2], -f.az, f.ax) : new Frame(at3[0], at3[2], f.ax, f.az);
        const W = new Wall({ f: fr, u0: -r, u1: r, w: d * r, dir: d, ground: () => g, top: () => top, look: c.conc, seed: b.seed + turn, q: 1, cover: () => 0.85, lip: 0.5, crown: 1 });
        W.draw(k);
      }
    }
    if (b.over && b.cls === 'rail' && b.under.filter((u) => u.e.cls === 'drive' && Math.abs(u.s - q.s) < u.half + 6).length > 1) {
      f.box(c.big.use(c.grim).k, 0, n, Math.min(gAt(0), gAt(n)) - 0.5, Math.max(gAt(0), gAt(n)) + 0.9, -0.3, 0.3, c.q ? 0.04 : 0, false);
    }
  }
  if (c.q && b.style !== 'slab' && !(b.style === 'precast' && b.cls === 'rail')) for (const o of G) {
    if (b.style === 'beams' && c.q < 2 && o !== G[0] && o !== G[G.length - 1]) continue;
    for (const d of [-0.24, 0.24]) bearing(c, at(o) + d, o, y, 0.3);
  }
  const cell = atlas.find.get('marker:');
  if (cell !== undefined && c.q && b.over) for (const d of [-1, 1]) {
    const col = d > 0 ? cols[cols.length - 1] : cols[0];
    const u = cols.length === 1 ? (d > 0 ? n + ext : -ext) + d * 0.04 : (d > 0 ? col.u1 + 0.05 : col.u0 - 0.05), g = gAt(u);
    const P = (w: number, h: number) => f.P(u, g + h, -w * d);
    f.box(c.mid.use(fin('steel', 0x666666)).k, u - d * 0.2, u - d * 0.01, g + 1.6, g + 1.7, -0.03, 0.03);
    f.box(c.mid.k, u - d * 0.02, u - d * 0.005, g + 1.3, g + 2.2, -0.15, 0.15);
    lettering(c.o.own(SIGNS), atlas, cell, [P(-0.15, 1.3), P(0.15, 1.3), P(0.15, 2.2), P(-0.15, 2.2)]);
  }
}

function stainsFrom(c: Ctx, G: number[], f: Frame, q: Bridge['supports'][number], y: number, d: number, scale: number): Stain[] {
  const b = c.b, out: Stain[] = [];
  if (c.q < 2) return out;
  if (b.style === 'slab') return drips(-0.3, b.sides[0].out + b.sides[1].out - 0.5, () => y, b.seed + d, 1.3, 0.02);
  const pitch = G.length > 1 ? G[1] - G[0] : 5;
  G.forEach((o, i) => {
    const [x, z] = b.A.xz(q.s + q.skew * o, o), u = (x - f.x) * f.ax + (z - f.z) * f.az;
    const s = stain(u, y, b.seed + i + d * 7 + Math.round(q.s), steelStyle(b) ? 1 : 0.1, scale, pitch < 1.2 ? 0.35 : 0.85);
    if (s) out.push(s);
  });
  return out;
}

function pierWall(c: Ctx, f: Frame, q: Bridge['supports'][number], G: number[], u0: number, u1: number, t: number, g: number, top: number) {
  if (!c.q) return;
  const n = Math.max(1, Math.round((u1 - u0) / 3.2));
  for (const d of [-1, 1]) {
    const panels: Recess[] = [];
    for (let i = 0; i < n; i++) { const a = lerp(u0, u1, i / n) + 0.35, e = lerp(u0, u1, (i + 1) / n) - 0.35; if (e - a > 1 && top - g > 2.2) panels.push({ u0: a, u1: e, y0: g + 0.5, y1: top - 0.85, depth: 0.07 }); }
    const W = new Wall({ f, u0, u1, w: d * t, dir: d, ground: () => g, top: () => top, look: c.conc, seed: c.b.seed + d, q: c.q, cover: () => 0.82, lip: 0.45, crown: 1.4, stains: stainsFrom(c, G, f, q, top, d, 1.2), panels });
    W.draw(c.big.k);
    const F = c.fine(q.s);
    if (F) W.ties(F);
  }
}

function column(c: Ctx, p: V, r: number, g: number, top: number) {
  const K = c.big.use(c.conc, 0.95).k, from = K.n;
  K.sweep(Array.from({ length: c.q ? 16 : 8 }, (_, i) => { const a = (i / (c.q ? 16 : 8)) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; }), c.q && top - g > 2 ? [g - 0.5, g + 0.8, top - 0.8, top].map((y) => [p[0], y, p[2]]) : [[p[0], g - 0.5, p[2]], [p[0], top, p[2]]], { smooth: true });
  for (let i = from; i < K.n; i++) { const y = K.pos[i * 3 + 1], m = y < g ? 0.5 : top - y < 0.1 ? 0.5 : 0.9; for (let j = 0; j < 3; j++) K.col[i * 4 + j] *= m * (y < g ? 1 - j * 0.08 : 1); }
}

const IRONPIPE = fin('steel', 0x55504a, 1.2, 0.75);

function abutment(c: Ctx, en: EndPlan, G: number[]) {
  const b = c.b, f = stemOf(b, en), top = b.deck(en.s), slab = b.style === 'slab', steel = steelStyle(b);
  const low = [b.sides[0], b.sides[1]].map((sd) => ({ sd, u: uOf(en, sd.d * (sd.out + 0.35)) })).sort((p, q) => p.u - q.u);
  const u0 = low[0].u, u1 = low[1].u, seed = b.seed + en.k * 101;
  const gAt = (u: number) => { const p = f.xz(u, 0.3); return b.t.at(p[0], p[1]); };
  const adv = Math.abs(en.s - (en.k ? b.len : 0)), back = -adv - 0.5, g = en.k ? -1 : 1;
  const beam = top - b.depth, seat = slab ? beam : beam - SEAT;
  const lowest = Math.max(gAt(u0), gAt(u1), gAt((u0 + u1) / 2));
  const tight = b.under.some((q) => q.e.cls !== 'walk' && Math.min(...[u0, u1].map((u) => Math.abs(q.s + q.skew * uOf(en, u) - en.s) - q.half)) < 0.8);
  const shelf = slab ? 0 : adv > 0.4 ? -1 : seat - lowest > 3.4 && !tight ? 0.42 : 0;
  const band = shelf > 0 ? 0.75 : 0.3;
  const n = Math.max(1, Math.round((u1 - u0) / 3.4)), cuts = Array.from({ length: n + 1 }, (_, i) => lerp(u0, u1, i / n));
  const mains = c.q > 0 && en.drain !== undefined, drain = uOf(en, en.drain ?? 0);

  const lamps = b.lamps.filter((l) => l.mount === 'wall' && Math.abs(l.s - en.s) < 0.01);
  const ceil = Math.min(seat - band - 0.35, ...lamps.map((l) => l.y - 0.4));
  const panels: Recess[] = [];
  for (let i = 0; i < n; i++) {
    let a = cuts[i] + (i ? 0.3 : 0.65), e = cuts[i + 1] - (i < n - 1 ? 0.3 : 0.65);
    if (mains && drain > cuts[i] && drain < cuts[i + 1]) { if (drain < (a + e) / 2) a = Math.max(a, drain + 0.4); else e = Math.min(e, drain - 0.4); }
    const y0 = Math.max(gAt(a), gAt(e)) + 0.85;
    if (e - a > 1.1 && ceil - y0 > 0.9) panels.push({ u0: a, u1: e, y0, y1: ceil, depth: 0.09 });
  }

  const stains: Stain[] = [];
  const pitch = G.length > 1 ? G[1] - G[0] : 5;
  if (c.q === 2) {
    if (!slab) G.forEach((o, i) => { const q = stain(uOf(en, o), seat - band * 0.8, seed + i, steel ? 1 : 0.1, 1.3, pitch < 1.2 ? 0.35 : 0.85); if (q) stains.push({ ...q, w: q.w * (pitch < 1.2 ? 0.8 : 1.5) }); });
    else stains.push(...drips(u0, u1, () => seat, seed, 1.4, band));
    if (mains) stains.push({ u: drain + 0.05, y: seat - band - 0.2, len: 3, w: 0.36, rust: 0.6, k: 0.6 });
  }
  const weeps = Array.from({ length: n }, (_, i) => (cuts[i] + cuts[i + 1]) / 2).map((u) => [u, gAt(u) + 0.45]);
  if (c.q === 2) for (const [u, y] of weeps) stains.push({ u, y, len: 0.7, w: 0.2, rust: 0.5, k: 0.9 });
  const mid = (u0 + u1) / 2, W = new Wall({
    f, u0, u1, w: 0, dir: 1, ground: gAt, top: () => seat, look: c.conc, seed, q: c.q, lip: 0.42, crown: 1.6, stains, panels,
    cover: (u) => lerp(0.92, 0.66, 1 - clamp((Math.abs(u - mid) - (u1 - u0) * 0.18) / ((u1 - u0) * 0.36), 0, 1)),
  });
  const K = c.big.k;
  W.draw(K);
  apply(K, c.conc);
  for (const [u, d] of [[u0, -1], [u1, 1]]) quadK(K, [f.P(u, gAt(u) - 0.4, back), f.P(u, gAt(u) - 0.4, 0), f.P(u, top, 0), f.P(u, top, back)], [f.ax * d, 0, f.az * d], [0.6, 0.6, 0.95, 0.95]);
  const lipW = Math.max(0.05, shelf);
  quadK(K, [f.P(u0, seat, back), f.P(u1, seat, back), f.P(u1, seat, lipW), f.P(u0, seat, lipW)], UP, [0.45, 0.45, 0.7, 0.7]);
  quadK(K, [f.P(u0, seat - 0.05, -adv + 0.03), f.P(u1, seat - 0.05, -adv + 0.03), f.P(u1, top, -adv + 0.03), f.P(u0, top, -adv + 0.03)], f.W, [0.4, 0.4, 0.6, 0.6]);
  quadK(K, [f.P(u0, top - 0.02, back), f.P(u1, top - 0.02, back), f.P(u1, top - 0.02, -adv + 0.03), f.P(u0, top - 0.02, -adv + 0.03)], UP, [1, 1, 1, 1]);
  for (const { sd, u } of low) {
    const inn = uOf(en, sd.d * (sd.out + (b.style === 'precast' ? 0.1 : 0.06))), cr = b.cls === 'rail' ? Math.min(crownOf(b), 0.8) + 0.2 : 0;
    const out = Math.max(0.02, shelf + 0.02);
    f.box(c.big.use(c.conc, 0.9).k, u, inn, seat - band, top + cr, -adv - 0.4, out, c.q ? 0.04 : 0, true);
    if (b.cls === 'rail') f.box(c.big.use(c.cast).k, u + (u - inn) * 0.2, inn, top + cr, top + cr + 0.14, -adv - 0.45, out + 0.06, c.q ? 0.03 : 0);
  }
  if (c.q) {
    const Q = Frame.between(f.xz(0, 0), f.xz(0, 1));
    const profile = shelf > 0 ? [[-0.1, seat], [shelf, seat], [shelf, seat - 0.28], [shelf - 0.03, seat - 0.31], [0, seat - band], [-0.1, seat - band]] : [[-0.1, seat], [lipW, seat], [lipW, seat - band + 0.05], [lipW - 0.04, seat - band], [-0.1, seat - band]];
    Q.prism(c.big.use(c.cast, 0.8).k, profile, -u0, -u1, false);
    if (shelf) for (const [i, o] of G.entries()) {
      if (b.style === 'precast' && b.cls === 'rail') continue;
      if (b.style === 'beams' && c.q < 2 && i && i < G.length - 1) continue;
      bearing(c, shelf > 0 ? en.s + g * 0.2 : en.s - g * 0.3, o, beam, Math.min(0.36, pitch * 0.5));
    }
    for (let i = 1; i < n; i++) { W.joint(c.mid, cuts[i], seat - band); f.box(c.mid.use(PAD).k, cuts[i] - 0.02, cuts[i] + 0.02, seat - 0.22, seat, lipW - 0.05, lipW + 0.006, 0, false); }
    const F = c.fine(en.s);
    if (F) {
      W.ties(F, 0.75, 0.6, seat - band);
      for (let y = Math.floor(lowest) + 2.4; y < seat - band - 0.5; y += 1.2) W.pour(F, y);
      for (const [u, y] of weeps) W.weep(F, u, y);
      if (lamps.length) {
        const y = Math.max(...lamps.map((l) => l.y)) + 0.12;
        F.use(fin('steel', 0x808482, 1, 0.4)).rod(f.P(u0 + 0.3, y, 0.05), f.P(u1 - 0.2, y, 0.05), 0.025, 6);
        for (let u = u0 + 0.8; u < u1 - 0.4; u += 1.6) f.box(F.k, u - 0.03, u + 0.03, y - 0.06, y + 0.06, 0, 0.085, 0, false);
      }
    }
    if (mains) downpipe(c, f, drain, gAt(drain), seat - 0.3, lipW);
  }
  for (const w of b.wings) if (w.end === en) wing(c, w);
}

function downpipe(c: Ctx, f: Frame, u: number, g: number, y1: number, out: number) {
  const M = c.mid.use(IRONPIPE), o = 0.16, r = 0.09;
  M.k.pipe([f.P(u, y1, out - 0.02), f.P(u, y1 - 0.35, o + 0.04), f.P(u, y1 - 0.6, o), f.P(u, g + 0.5, o), f.P(u, g + 0.32, o + 0.08), f.P(u, g + 0.24, o + 0.24)], r, c.q === 2 ? 10 : 6, true);
  f.box(M.k, u - 0.18, u + 0.18, y1 - 0.3, y1 + 0.1, 0, out + 0.1, 0.02);
  if (c.q < 2) return;
  const K = c.fine(...c.b.A.so(f.x, f.z))!.use(IRONPIPE, 1.2).k;
  for (let y = g + 1.1; y < y1 - 0.7; y += 1.4) {
    K.tube(f.P(u, y - 0.04, o), f.P(u, y + 0.04, o), r + 0.018, 10);
    f.box(K, u - 0.17, u + 0.17, y - 0.03, y + 0.03, 0, 0.1, 0, false);
    f.box(K, u - 0.05, u + 0.05, y - 0.03, y + 0.03, 0.1, o, 0, false);
  }
  M.use(PAD); const e = f.P(u, g + 0.235, o + 0.25), A = f.dir(1);
  for (let i = 0; i < 8; i++) { const P = (j: number) => { const a = (j / 8) * 6.2832; return [e[0] + f.ax * Math.cos(a) * r, e[1] + Math.sin(a) * r * 0.9, e[2] + f.az * Math.cos(a) * r]; }; M.k.tri(e, P(i), P(i + 1), A); }
}

function wing(c: Ctx, w: Bridge['wings'][number]) {
  const b = c.b, f = Frame.between(w.a, w.b), n = dist(w.a, w.b), d = w.face, t = 0.45;
  const sh = Math.min(1.2, n * 0.25), gAt = (u: number) => { const p = f.xz(u); return Math.min(b.t.at(p[0], p[1]), topAt(u) - 0.3); };
  const topAt = (u: number) => (u <= sh ? w.top0 : lerp(w.top0, w.top1, (u - sh) / (n - sh)));
  const seed = b.seed + w.end.k * 17 + w.d * 5, panels: Recess[] = [];
  const coping = 0.2;
  const m = Math.max(1, Math.round((n - 0.4) / 2.6)), bays = Array.from({ length: m + 1 }, (_, i) => lerp(0.2, n - 0.2, i / m));
  if (c.q) for (let i = 0; i < m; i++) {
    const a = bays[i] + 0.25, e = bays[i + 1] - 0.25, y0 = Math.max(gAt(a), gAt(e)) + 0.75;
    const ya = topAt(a) - coping - 0.3, ye = topAt(e) - coping - 0.3;
    if (e - a > 0.8 && ye - y0 > 0.7) panels.push({ u0: a, u1: e, y0, y1: ya, top1: ye, depth: 0.09 });
  }
  const weeps = bays.slice(0, -1).map((u, i) => (u + bays[i + 1]) / 2).filter((u) => topAt(u) - gAt(u) > 1.2).map((u) => [u, gAt(u) + 0.4]);
  const stains = c.q === 2 ? [...drips(0, n, topAt, seed, 1.3, coping), ...weeps.map(([u, y]) => ({ u, y, len: 0.7, w: 0.2, rust: 0.5, k: 0.9 }))] : [];
  const W = new Wall({ f, u0: 0, u1: n, w: 0, dir: d, ground: gAt, top: (u) => topAt(u) - 0.1, bends: [sh], look: c.conc, seed, q: c.q, lip: 0.68, crown: 0.7, stains, panels });
  W.draw(c.big.k);
  if (c.q) {
    for (let i = 1; i < m; i++) W.joint(c.mid, bays[i], topAt(bays[i]) - coping);
    const F = c.fine(w.end.s, w.d * (b.sides[w.d > 0 ? 1 : 0].out + 2));
    if (F) { W.ties(F, 0.7, 0.6); for (const [u, y] of weeps) W.weep(F, u, y); }
  }
  const lip = c.q ? 0.08 : 0;
  const prof = [[0, w.top0 - coping], [sh, w.top0 - coping], [n + lip, w.top1 - coping], [n + lip, w.top1 + 0.04], [sh + 0.05, w.top0 + 0.04], [0, w.top0 + 0.04]];
  f.prism(c.big.use(c.cast).k, prof, -d * (t + lip), d * lip);
  const B = c.big.use(c.conc, 0.85).k;
  const us = [0, sh, n];
  for (let i = 0; i + 1 < us.length; i++) {
    const a = us[i], e = us[i + 1], ww = -d * t;
    quadK(B, [f.P(a, gAt(a) - 0.4, ww), f.P(e, gAt(e) - 0.4, ww), f.P(e, topAt(e), ww), f.P(a, topAt(a), ww)], f.dir(-d), [0.7, 0.7, 0.9, 0.9]);
  }
  quadK(B, [f.P(n, gAt(n) - 0.4, -d * t), f.P(n, gAt(n) - 0.4, 0), f.P(n, w.top1, 0), f.P(n, w.top1, -d * t)], f.U, [0.6, 0.6, 1, 1]);
}

function stub(c: Ctx, en: EndPlan) {
  const b = c.b, g = en.k ? -1 : 1, s = (en.k ? b.len : 0) + g * 0.35, y = b.deck(s);
  const lo = -b.sides[0].out - 0.1, hi = b.sides[1].out + 0.1;
  const bot = Math.min(b.ground(s, lo), b.ground(s, hi), b.ground(s)) - 0.5;
  const top = y + (b.cls === 'rail' ? 0.1 : b.top);
  c.big.use(b.style === 'masonry' ? fin('stone', 0xffffff, 1, 0.5) : c.grim).box(s, (lo + hi) / 2, bot, top, 0.8, hi - lo, 0.03, false);
}

export function fixture(c: Ctx, l: Bridge['lamps'][number]) {
  const M = c.mid, body = fin('painted', 0x5c5f60, 1, 0.3), glow = fin('lamp', 0xffe0b0, 1.2, 0);
  if (l.mount === 'wall') {
    const s = l.s, d = l.d;
    M.use(body, 0.9).box(s + d * 0.04, l.o, l.y - 0.22, l.y + 0.26, 0.08, 0.95, 0.02);
    M.use(body, 1.15).box(s + d * 0.24, l.o, l.y + 0.06, l.y + 0.22, 0.4, 0.9, 0.05);
    M.use(glow).box(s + d * 0.24, l.o, l.y - 0.02, l.y + 0.07, 0.32, 0.8, 0.03);
    const F = c.fine(s, l.o);
    if (F) { F.use(DARKIRON); for (const e of [-0.27, -0.09, 0.09, 0.27]) F.box(s + d * 0.24, l.o + e, l.y - 0.05, l.y + 0.07, 0.36, 0.02); F.use(fin('steel', 0x808482, 1, 0.4)).box(s + d * 0.05, l.o + 0.62, l.y - 0.05, l.y + 0.22, 0.1, 0.18); }
  } else {
    M.use(body).box(l.s, l.o, l.y - 0.14, l.y + 0.02, 0.3, 0.6, 0.02);
    M.use(glow).box(l.s, l.o, l.y - 0.18, l.y - 0.13, 0.22, 0.5);
  }
}

function placard(c: Ctx, p: Bridge['placards'][number], atlas: Atlas) {
  const b = c.b, cr = crownOf(b), D = b.depth;
  const [h0, h1] = b.style === 'through' ? [-D + 0.12, cr - 0.12 - (cr > 1 ? 0.4 : 0)] : b.style === 'girder' ? [-D + 0.05, -0.18] : b.style === 'slab' ? [-D + 0.28, cr - 0.2] : b.style === 'precast' ? (b.cls === 'rail' ? [-D + 0.05, -0.16] : [-0.32, 0.1]) : [-D + 0.04, b.known.banner?.side === p.d ? Math.max(0.1, -D + 0.5) : Math.min(cr - 0.1, 0.2)];
  const hh = clamp((h1 - h0) / 2, 0.2, 0.31), hw = hh * 2.9;
  const y = p.y + Math.max((h0 + h1) / 2, -D + hh + 0.01);
  const o = p.d * ((b.style === 'precast' && b.cls === 'rail') ? b.sides[p.d > 0 ? 1 : 0].out + 0.03 : Math.abs(p.o) + 0.03);
  c.mid.use(fin('steel', 0x8a8c8c, 1, 0.1)).box(p.s, o - p.d * 0.02, y - hh, y + hh, hw * 2, 0.03);
  faceQuad(c, o, p.d, p.s, y, hw, hh, atlas, p.cell);
}

function banner(c: Ctx, atlas: Atlas) {
  const b = c.b, { text, side: d } = b.known.banner!, cell = atlas.find.get(`banner:${text}`);
  const road = b.under.find((u) => u.e.cls === 'drive');
  if (cell === undefined || !road) return;
  const half = Math.min(b.len / 2 - 0.4, 9.5), s0 = b.len / 2, o = d * (b.sides[d > 0 ? 1 : 0].out + 0.32);
  const y0 = b.deck(s0) - 0.12, H = 1.75, n = c.q === 2 ? 20 : 10;
  const lift = (t: number) => 0.4 * (1 - t * t);
  const board = fin('painted', 0x23262b, 1, 0.1), M = c.mid, B = c.big;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, P = (t: number, v: number, e = 0) => b.A.P(s0 + d * (t * 2 - 1) * half, o + d * e, y0 + lift(t * 2 - 1) + v * H);
    lettering(c.o.own(SIGNS), atlas, cell, [P(t0, 0, 0.01), P(t1, 0, 0.01), P(t1, 1, 0.01), P(t0, 1, 0.01)], t0, t1);
    const N = M.out(s0, -d), k = B.use(board).k;
    k.faceTo(P(t0, 0, -0.12), P(t1, 0, -0.12), P(t1, 1, -0.12), P(t0, 1, -0.12), N[0], 0, N[2]);
    k.faceTo(P(t0, 1, -0.12), P(t1, 1, -0.12), P(t1, 1, 0.01), P(t0, 1, 0.01), 0, 1, 0);
    k.faceTo(P(t0, 0, -0.12), P(t1, 0, -0.12), P(t1, 0, 0.01), P(t0, 0, 0.01), ...DOWN as [number, number, number]);
    if (i === 0 || i === n - 1) { const t = i ? 1 : 0, F = M.fwd(s0, i ? d : -d); k.faceTo(P(t, 0, -0.12), P(t, 0, 0.01), P(t, 1, 0.01), P(t, 1, -0.12), F[0], 0, F[2]); }
  }
  const edge = o - d * 0.32, on = o - d * 0.17;
  let last: V[] | null = null;
  for (let i = 0; i <= 10; i++) {
    const t = (i / 10) * 1.96 - 0.98, s = s0 + t * half, y = y0 + lift(t);
    M.use(c.steel, 1.3).bar(M.P(s, on, y + 0.05), M.P(s, on, y + H - 0.05), 0.1, 0.1);
    M.bar(M.P(s, on, b.deck(s) + 0.12), M.P(s, edge - d * 0.05, b.deck(s) + 0.12), 0.1, 0.14);
    if (c.q === 2) M.bar(M.P(s, on, y + 1.0), M.P(s, edge - d * 0.55, b.deck(s) + 0.02), 0.07, 0.07);
    const now = [M.P(s, on, y + 0.1), M.P(s, on, y + H - 0.1)];
    if (last) for (const j of [0, 1]) M.bar(last[j], now[j], 0.08, 0.1);
    last = now;
  }
}

function pave(c: Ctx) {
  const b = c.b, g = c.o.world.g, lo = -b.sides[0].out, hi = b.sides[1].out, from = g.n;
  const E0 = b.ends[0].s, E1 = b.ends[1].s, ways = [E0, ...b.under.flatMap((u) => [u.s - u.half, u.s + u.half]), E1];
  const loose = ways.some((s, i) => i % 2 && s - ways[i - 1] > 8);
  if (loose) g.use(WL.gravel, 0xd6d2cc, 0.95, B_HARD); else g.use(WL.concrete, 0xd8d4cc, 1, B_HARD);
  const step = c.q ? 2 : 6;
  for (const q of b.paving) {
    const n = Math.max(1, Math.ceil((q[1] - q[0]) / step)), m = Math.max(1, Math.round((q[3] - q[2]) / step));
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const cell: Bridge['paving'][number] = [q[0], q[1], lerp(q[2], q[3], j / m), lerp(q[2], q[3], (j + 1) / m)];
      g.drape(paveQuad(b, cell, lerp(q[0], q[1], i / n), lerp(q[0], q[1], (i + 1) / n)).map((p) => [p[0], p[1], p[0], p[1], 0.0225]));
    }
  }
  const a0 = b.A.at(0), [mx, mz] = b.A.side(0);
  const shade = (x: number, z: number) => {
    const s = b.A.straight ? (x - a0[0]) * a0[2] + (z - a0[1]) * a0[3] : b.A.so(x, z)[0], o = b.A.straight ? (x - a0[0]) * mx + (z - a0[1]) * mz : b.A.so(x, z)[1];
    const inside = clamp(Math.min(o - lo + 0.6, hi + 0.6 - o) / 3, 0, 1);
    let near = Math.min(s - E0, E1 - s);
    for (const q of b.supports) near = Math.min(near, Math.abs(s - (q.s + q.skew * o)) - 0.3);
    return lerp(0.9, 0.62, inside) * lerp(0.7, 1, clamp(near / 2, 0, 1)) * (0.93 + 0.14 * noise(x / 3, z / 3, b.seed));
  };
  for (let i = from; i < g.n; i++) { const k = shade(g.pos[i * 3], g.pos[i * 3 + 2]); for (let e = 0; e < 3; e++) g.col[i * 4 + e] *= k; }
}
