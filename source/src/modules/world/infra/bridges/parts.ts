import { clamp, hash2 } from '../../util.ts';
import type { Kit, V } from '../kit.ts';
import type { Sink } from '../types.ts';
import { Draft, UP, bake, fin, quadK, rect, sided, type Fin, type Frame } from './geo.ts';
import type { Guard } from './known.ts';
import type { Bridge, Side } from './survey.ts';

export const concreteOf = (b: Bridge) => (b.style === 'precast' || b.style === 'flat' || (b.style === 'girder' && b.cls !== 'rail') ? { id: 'concrete', tint: 0xffffff, k: 1.08 } : { id: 'concrete', tint: 0xece6dc, k: 0.95 });

export class Ctx {
  b: Bridge; o: Sink; big: Draft; mid: Draft; flat: Draft; small: Draft;
  q: number;
  conc: Fin; cast: Fin; steel: Fin; guard: Fin; grim: Fin;
  constructor(b: Bridge, o: Sink) {
    this.b = b; this.o = o;
    this.q = o.lod ? 0 : o.near ? 2 : 1;
    const mk = (k: Kit) => { const d = new Draft(b.A, k); d.fine = this.q === 2; d.far = !this.q; if (this.q === 2) { k.u0 = (b.seed % 97) * 0.37; } return d; };
    this.big = mk(o.big); this.mid = mk(o.mid); this.flat = mk(o.flat);
    const [x, z] = b.A.xz(b.len / 2);
    this.small = mk(o.fine(x, z));
    this.conc = { ...concreteOf(b), wear: b.wear };
    this.cast = fin('concrete', 0xffffff, 1.15, b.wear * 0.8);
    this.grim = fin('concrete', 0xb8b4ac, 0.9, Math.min(1, b.wear + 0.2));
    this.steel = b.style === 'truss' && b.known.paint === undefined ? fin('rust', 0xd6d0cc, 0.95, 0.35) : fin('painted', b.paint, b.cls === 'rail' ? 1.5 : 1.15, b.cls !== 'rail' ? 0.2 : b.style === 'beams' ? 0.4 : 0.45);
    this.guard = fin('painted', b.rail, 1.1, 0.15);
  }
  fine(s: number, o = 0): Draft | null {
    if (this.q < 2) return null;
    const [x, z] = this.b.A.xz(s, o), k = this.o.fine(x, z);
    k.u0 = this.big.k.u0;
    if (this.small.used && !this.small.used.has(k)) this.small.used.set(k, k.n);
    return this.small.on(k);
  }
  get step() { return this.q === 2 ? 4 : this.q ? 8 : 16; }
}

export function baking(c: Ctx, f: (s: number, o: number, y: number, up: number) => V) {
  const b = c.b, kits = new Map<Kit, number>(), a = b.A.at(0), m = b.A.side(0);
  for (const k of [c.o.big, c.o.mid, c.o.flat]) kits.set(k, k.n);
  c.small.used = kits;
  return () => {
    c.small.used = null;
    for (const [k, from] of kits) bake(k, from, (x, y, z, _nx, ny) => {
      if (b.A.straight) return f((x - a[0]) * a[2] + (z - a[1]) * a[3], (x - a[0]) * m[0] + (z - a[1]) * m[1], y, ny);
      const [s, o] = b.A.so(x, z);
      return f(s, o, y, ny);
    });
  };
}

export function panel(d: Draft, f: Frame, u0: number, u1: number, y0: number, y1: number, w: number, dir: number, look: Fin, depth = 0.05, border = 0.12) {
  const k = d.use(look).k, N = f.dir(dir), a = w + dir * depth;
  const I = [f.P(u0 + border, y0 + border, a), f.P(u1 - border, y0 + border, a), f.P(u1 - border, y1 - border, a), f.P(u0 + border, y1 - border, a)];
  const O = [f.P(u0, y0, a), f.P(u1, y0, a), f.P(u1, y1, a), f.P(u0, y1, a)];
  const J = [f.P(u0 + border + 0.04, y0 + border + 0.04, w + dir * 0.006), f.P(u1 - border - 0.04, y0 + border + 0.04, w + dir * 0.006), f.P(u1 - border - 0.04, y1 - border - 0.04, w + dir * 0.006), f.P(u0 + border + 0.04, y1 - border - 0.04, w + dir * 0.006)];
  const G = [f.P(u0, y0, w), f.P(u1, y0, w), f.P(u1, y1, w), f.P(u0, y1, w)];
  const out = [[0, -1, 0], f.U, UP, [-f.ax, 0, -f.az]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, n = out[i].map((v, c) => v + N[c] * 0.5), m = out[i].map((v, c) => -v + N[c]);
    quadK(k, [O[i], O[j], I[j], I[i]], N, [1, 1, 1, 1]);
    quadK(k, [I[i], I[j], J[j], J[i]], m, [0.9, 0.9, 0.7, 0.7]);
    quadK(k, [G[i], G[j], O[j], O[i]], n, [0.75, 0.75, 0.95, 0.95]);
  }
  quadK(k, J, N, [0.9, 0.9, 0.78, 0.78]);
}

export function stations(c: Ctx, a: number, b: number, step = c.step) {
  const B = c.b, ss = B.A.stations(a, b, step);
  if (!B.A.straight || ss.length <= 2 || B.st.prof!.length <= 2) return ss.length > 400 ? B.A.stations(a, b, (b - a) / 400) : ss;
  const y0 = B.deck(a), y1 = B.deck(b);
  for (const s of ss) if (Math.abs(B.deck(s) - (y0 + ((y1 - y0) * (s - a)) / (b - a))) > 0.02) return ss;
  return [a, b];
}


export function barrier(c: Ctx, sd: Side, a: number, b: number, guard: Guard, o: number, base: number) {
  const B = c.b, d = sd.d, y = B.deck, len = b - a;
  if (len < 0.4 || guard === 'none') return;
  const ss = stations(c, a, b), O = d * o, M = c.mid;
  const posts = (gap: number) => { const n = Math.max(1, Math.round(len / gap)); return Array.from({ length: n + 1 }, (_, i) => a + (len * i) / n); };
  const G = c.guard;
  const kerb = (h: number, w: number, f = c.cast) => c.big.use(f).run(ss, sided(d, o, rect(-w * 0.45, w * 0.55, base - 0.12, base + h, c.q ? 0.025 : 0, 0.8, 1.05)), y);
  const rail = (h: number, w: number, t: number, off = 0, f = G, dr = M) => dr.use(f).run(ss, rect(O + d * off - w / 2, O + d * off + w / 2, base + h, base + h + t, c.q === 2 && w > 0.06 ? 0.012 : 0, 0.85, 1.1), y);
  const row = (gap: number, f: (s: number, i: number, n: number) => void) => { const p = posts(gap); p.forEach((s, i) => f(s, i, p.length - 1)); };

  switch (guard) {
    case 'picket': {
      const k0 = 0.14;
      kerb(k0, 0.3, B.style === 'masonry' ? fin('stone', 0xe8dcc8, 1, 0.5) : c.cast);
      rail(1.04, 0.07, 0.05);
      rail(k0 + 0.08, 0.04, 0.04);
      if (c.q === 0) { row(6, (s) => M.use(G).box(s, O, y(s) + base + k0, y(s) + base + 1.06, 0.08, 0.08, 0, false)); return; }
      const P = posts(2.1);
      P.forEach((s, i) => {
        M.use(G).box(s, O, y(s) + base + k0, y(s) + base + 1.12, 0.08, 0.08, 0.01, false);
        M.box(s, O, y(s) + base + 1.12, y(s) + base + 1.15, 0.1, 0.1, 0.012, false);
        const F = c.fine(s, O);
        if (F) { F.use(G).box(s, O, y(s) + base + k0, y(s) + base + k0 + 0.02, 0.18, 0.18, 0, false); for (const e of [-0.065, 0.065]) for (const g of [-0.065, 0.065]) F.bolt(F.P(s + e, O + g, y(s) + base + k0 + 0.02), UP, 0.012); }
        if (i === P.length - 1) return;
        pickets(c, s, P[i + 1], O, base + k0 + 0.12, base + 1.04, G);
      });
      return;
    }
    case 'rails': {
      const k0 = 0.12;
      kerb(k0, 0.26);
      for (const [h, w, t] of [[1.05, 0.12, 0.05], [0.8, 0.025, 0.05], [0.6, 0.025, 0.05], [0.4, 0.025, 0.05]]) if (c.q || h > 0.7) rail(h, w, t, w < 0.05 ? -0.06 : 0);
      if (c.q === 0) { row(6, (s) => M.use(G).box(s, O, y(s) + base + k0, y(s) + base + 1.06, 0.07, 0.1, 0, false)); return; }
      if (c.q === 2) for (const h of [0.22, 0.3]) rail(h, 0.02, 0.03, -0.06);
      row(1.8, (s) => {
        const Y = y(s) + base;
        M.use(G).box(s, O, Y + k0, Y + 1.06, 0.05, 0.1, 0.008, false);
        const F = c.fine(s, O);
        if (F) { F.use(G).box(s, O, Y + k0, Y + k0 + 0.02, 0.16, 0.2, 0, false); for (const g of [-0.075, 0.075]) F.bolt(F.P(s, O + g, Y + k0 + 0.02), UP, 0.012); }
      });
      return;
    }
    case 'pipe': {
      rail(1.06, 0.05, 0.05); rail(0.55, 0.045, 0.045);
      if (c.q) rail(0, 0.02, 0.1);
      row(c.q ? 2 : 6, (s) => M.use(G).box(s, O, y(s) + base - 0.1, y(s) + base + 1.08, 0.06, 0.06, 0, false));
      return;
    }
    case 'parapet': case 'stone': {
      const f = guard === 'stone' ? fin('stone', 0xffffff, 1.1, 0.5) : c.conc;
      c.big.use(f).run(ss, sided(d, o, rect(-0.12, 0.16, base - 0.2, base + 0.82, 0, 0.75, 1)), y);
      c.big.use(guard === 'stone' ? fin('tinted', 0xc9bda6, 1, 0.5) : c.cast).run(ss, sided(d, o, rect(-0.17, 0.21, base + 0.82, base + 0.96, c.q ? 0.03 : 0, 0.8, 1.1)), y);
      if (c.q) row(Math.max(3, Math.min(6, len / 2)), (s) => {
        const Y = y(s) + base, q = clamp(s, a + 0.25, b - 0.25);
        M.use(f).box(q, O + d * 0.02, Y - 0.3, Y + 1, 0.5, 0.42, 0.03, false);
        M.use(guard === 'stone' ? fin('tinted', 0xc9bda6, 1, 0.5) : c.cast, 1.05).box(q, O + d * 0.02, Y + 1, Y + 1.1, 0.6, 0.52, 0.03);
      });
      return;
    }
    case 'baluster': {
      kerb(0.2, 0.36, c.cast);
      const P = posts(c.q ? 5.5 : 11);
      P.forEach((s0, i) => {
        const s = clamp(s0, a + 0.28, b - 0.28), Y = y(s) + base;
        c.big.use(c.cast).box(s, O, Y - 0.5, Y + 1.2, 0.5, 0.46, 0.03, false);
        c.big.use(c.cast, 1.1).box(s, O, Y + 1.2, Y + 1.32, 0.62, 0.58, 0.04);
        if (c.q === 2) { c.big.use(c.cast, 0.9).box(s, O, Y + 0.05, Y + 0.3, 0.58, 0.54, 0.02); }
        if (i < P.length - 1 && c.q) pickets(c, P[i], P[i + 1], O, base + 0.32, base + 1.02, G);
      });
      rail(1.02, 0.08, 0.05); rail(0.28, 0.04, 0.04);
      if (c.q === 2) rail(0.86, 0.04, 0.03);
      return;
    }
    case 'jersey': {
      const sec = c.q ? [[-0.2, -0.1, 0.7], [0.2, -0.1, 0.75], [0.2, 0.8, 1], [0.17, 0.84, 1.1], [0.02, 0.84, 1.1], [-0.01, 0.8, 1.05], [-0.12, 0.25, 0.95], [-0.2, 0.07, 0.8]] : rect(-0.15, 0.18, -0.1, 0.84);
      c.big.use(c.cast).run(ss, sided(d, o + 0.12, sec.map((q) => [q[0], q[1] + base, q[2] ?? 1])), y);
      const walk = !!B.st.side[d > 0 ? 1 : 0].walk, top = walk ? 1.14 : 1.02, g = walk ? fin('steel', 0x9a9c9c, 1, 0.2) : G;
      rail(top, 0.09, 0.08, 0.21, g);
      row(c.q ? 2.4 : 8, (s) => M.use(g).box(s, O + d * 0.21, y(s) + base + 0.83, y(s) + base + top, 0.08, 0.08, 0, false));
      if (c.q === 2) row(6, (s, i, n) => { if (i && i < n) { const F = c.fine(s, O)!; F.use(c.cast, 0.4).box(s, O + d * 0.325, y(s) + base, y(s) + base + 0.8, 0.03, 0.01); } });
      return;
    }
    case 'beam': {
      const galv = fin('steel', 0xb4b6b4, 1.1, 0.18);
      kerb(0.16, 0.3);
      c.mid.use(galv).run(ss, sided(d, o - 0.1, c.q ? [[0.03, 0.5], [-0.03, 0.56], [0.02, 0.65], [-0.03, 0.74], [0.03, 0.8], [0.06, 0.8], [0.06, 0.5]].map((q) => [q[0], q[1] + base]) : rect(0, 0.06, base + 0.5, base + 0.8)), y);
      row(c.q ? 1.9 : 6, (s) => {
        const q = clamp(s, a + 0.08, b - 0.08), Y = y(q) + base;
        M.use(galv, 0.9).box(q, O + d * 0.04, Y + 0.15, Y + 0.82, 0.12, 0.15, 0, false);
        c.fine(q, O)?.use(galv, 1.2).bolt(M.P(q, O - d * 0.085, Y + 0.65), M.out(q, -d), 0.02);
      });
      return;
    }
    case 'wood': {
      const W = fin('timber', 0xb8aa9c, 0.72, 0.6);
      rail(1.02, 0.16, 0.06, 0, W); rail(0.62, 0.05, 0.14, -0.1, W); if (c.q) rail(0.28, 0.05, 0.14, -0.1, W);
      row(c.q ? 2 : 6, (s, i) => {
        const q = clamp(s, a + 0.06, b - 0.06), Y = y(q);
        M.use(W, 0.85 + hash2(i, B.seed, 1) * 0.25).box(q, O, Y + base - 0.35, Y + base + 1.02, 0.12, 0.14, 0.01);
        const F = c.fine(q, O);
        if (F) for (const h of [0.35, 0.69]) F.use(fin('steel', 0x555555)).bolt(F.P(q, O - d * 0.125, Y + base + h), F.out(q, -d), 0.014);
      });
      return;
    }
    default: { const never: never = guard; void never; }
  }
}

function pickets(c: Ctx, a: number, b: number, o: number, h0: number, h1: number, f: Fin) {
  const y = c.b.deck, n = Math.max(1, Math.round((b - a) / 0.14)), t = 0.011;
  const F = c.fine((a + b) / 2, o);
  for (let i = 1; i < n; i++) {
    const s = a + ((b - a) * i) / n, Y = y(s), main = i % 3 === 0;
    const D = main || !F ? c.mid : F;
    if (!F && !main) continue;
    D.use(f);
    const w = main ? 0.016 : t, P = (u: number, v: number, h: number) => D.P(s + u, o + v, Y + h);
    const C = [[-w, -w], [w, -w], [w, w], [-w, w]];
    for (let j = 0; j < 4; j++) {
      const p = C[j], q = C[(j + 1) % 4], mu = (p[0] + q[0]) / 2, mv = (p[1] + q[1]) / 2, N = mu ? D.fwd(s, mu) : D.out(s, mv);
      D.k.faceTo(P(p[0], p[1], h0), P(q[0], q[1], h0), P(q[0], q[1], h1), P(p[0], p[1], h1), N[0], 0, N[2]);
    }
  }
}

