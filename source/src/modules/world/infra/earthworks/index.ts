import type { XZ } from '../../../../core/data.ts';
import type { Street } from '../../layout.ts';
import { besideCreek, solidBesideCreek } from '../../terrainfix/rail/seams-bridges-creek.ts';
import { joined } from '../../terrainfix/rail/seams-bridges.ts';
import { drawPaving, joinWorks } from '../../terrainfix/rail/seams-bridges-draw.ts';
import { behind } from '../../terrainfix/rail/swept-fill.ts';
import { clamp, lerp, noise, rng, smooth } from '../../util.ts';
import type { Kit, V } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import type { Part, Sink } from '../types.ts';
import { fills as railFills } from '../rail/track.ts';
import { Bank, bridgeFrom, fillsOf, hold, type Near, type Run } from './bank.ts';
import { ballast, endCap, fillBehind, headAt, headwall, plainWall, surfaceOf, wall, wallOf } from './hard.ts';
import { abutments, bedOf, type Bed } from './meet.ts';
import { CREST } from './shared.ts';
import { Face, blank, scratch } from './slope.ts';
import { verges, type Guard, type Verge } from './verge.ts';

export interface Works { banks: Bank[]; verges: Verge[]; guards: Guard[] }
export const works = new WeakMap<InfraPlan, Works>();

function rock(k: Kit) {
  k.paint('rockface', 0xffffff, 1, 0.3);
  const R = rng(4), cuts = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4, y = -0.2 + (i / 8) * 1.15, r = Math.sqrt(Math.max(0, 1 - y * y));
    return { n: [Math.cos(a) * r, y, Math.sin(a) * r], d: 0.62 + R() * 0.25 };
  });
  const NU = 7, NV = 4, P: V[][] = [];
  for (let j = 0; j <= NV; j++) {
    P.push([]);
    for (let i = 0; i < NU; i++) {
      if (j === NV && i) { P[j].push(P[j][0]); continue; }
      const el = lerp(-0.7, Math.PI / 2 - 0.3, j / (NV - 1)), az = (i / NU) * Math.PI * 2 + j * 0.4, c = j === NV ? 0 : Math.cos(el);
      const d = [Math.cos(az) * c, j === NV ? 1 : Math.sin(el), Math.sin(az) * c];
      let t = 1.25;
      for (const q of cuts) { const f = d[0] * q.n[0] + d[1] * q.n[1] + d[2] * q.n[2]; if (f > 0.1) t = Math.min(t, q.d / f); }
      P[j].push([d[0] * t * 1.25, d[1] * t * (j ? 0.85 : 1.8) + 0.15, d[2] * t]);
    }
  }
  const tri = (a: V, b: V, c: V) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...nn);
    if (l < 1e-6) return;
    const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (nn[0] * m[0] + nn[1] * (m[1] - 0.05) + nn[2] * m[2] < 0) { [b, c] = [c, b]; nn = nn.map((v) => -v); }
    nn = nn.map((v) => v / l);
    const i = k.n, steep = Math.abs(nn[1]) < 0.6;
    for (const v of [a, b, c]) {
      k.shade(0xfff6ea, 0.4 + 0.5 * clamp((v[1] + 0.1) / 0.8, 0, 1));
      const s = nn.map((e, q) => e * 0.7 + [v[0], v[1] - 0.1, v[2]][q] * 0.35), sl = Math.hypot(...s);
      k.v(v[0], v[1], v[2], s[0] / sl, s[1] / sl, s[2] / sl, (steep ? (Math.abs(nn[0]) > Math.abs(nn[2]) ? v[2] : v[0]) : v[0]) * 0.4, (steep ? v[1] : v[2]) * 0.4);
    }
    k.idx.push(i, i + 1, i + 2);
  };
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const q = (i + 1) % NU; tri(P[j][i], P[j][q], P[j + 1][q]); tri(P[j][i], P[j + 1][q], P[j + 1][i]); }
}

function pieces(B: Bank, r: Run, max = 32) {
  const a = B.S[r.i0].s, b = B.S[r.i1].s, n = Math.max(1, Math.ceil((b - a) / max));
  return Array.from({ length: n }, (_, i): [number, number] => [lerp(a, b, i / n), lerp(a, b, (i + 1) / n)]);
}

function scar(p: InfraPlan, B: Bank, r: Run) {
  if (r.plain || r.hold !== 'grass') return;
  const R = p.rng(`scar${B.key}:${r.i0}:${Math.round(B.s0)}`);
  for (let i = r.i0 + 2; i < r.i1 - 2; i++) {
    const q = B.S[i], h = q.top - q.gy, a = R(), b = R(), c = R();
    if (q.free < 0.9 || q.join > 0 || h < 1.2 || B.culverts.some((k) => Math.abs(B.S[k].s - q.s) < 6)) continue;
    const bend = (b - 0.5) * 2;
    if (a < 0.07) B.scars.push({ kind: 'gully', s0: q.s, s1: q.s + bend * 1.2, t0: 0.05 + c * 0.2, t1: 1, w: 0.5 + c * 0.4, depth: 0.12 + h * 0.05 });
    else if (a < 0.12) B.scars.push({ kind: 'spill', s0: q.s, s1: q.s + bend, t0: 0, t1: 0.5 + c * 0.4, w: 0.7 + b * 0.8, depth: 0.12 });
    else if (a < 0.15) B.scars.push({ kind: 'slip', s0: q.s, s1: q.s + bend, t0: 0.15, t1: 0.85, w: 1.8 + c * 1.8, depth: 0.12 + 0.04 * h });
    else if (a < 0.22 && h < 4.5 && !B.scars.some((k) => k.kind === 'path' && Math.abs(k.s0 - q.s) < 45)) {
      const s1 = q.s + (b < 0.5 ? -1 : 1) * (4 + h * 2.5);
      if (s1 > B.S[r.i0].s + 3 && s1 < B.S[r.i1].s - 3 && !B.culverts.some((k) => Math.abs(B.S[k].s - (q.s + s1) / 2) < 10)) B.scars.push({ kind: 'path', s0: q.s, s1, t0: 0, t1: 1, w: 0.5, depth: 0.06 });
    }
  }
  for (let i = r.i0; i <= r.i1; i++) {
    const q = B.S[i];
    if (q.ditch === 0 && q.room >= 3 && q.free === 1) q.trail = smooth(0.68, 0.78, noise(q.s / 60, 3.3, B.key + 40)) * smooth(0, 10, Math.min(q.s - B.S[r.i0].s, B.S[r.i1].s - q.s));
  }
}

function culverts(p: InfraPlan, l: Bank, r: Bank) {
  const pair = l.S.map((q) => { const j = r.cellAt(q.s); return Math.abs(r.S[j].s - q.s) < 0.1 ? j : Math.abs(r.S[j + 1].s - q.s) < 0.1 ? j + 1 : -1; });
  const g = l.S.map((q, i) => Math.min(q.gy, pair[i] < 0 ? q.gy : r.S[pair[i]].gy)), N = 12;
  const ok = (B: Bank, i: number) => {
    for (let k = i - 2; k <= i + 2; k++) { const q = B.S[k]; if (!q || q.free < 1 || q.join > 0 || q.hold !== 'grass' || q.top - q.gy < 1.5) return false; if (B.run(k).hold !== 'grass' || k >= B.run(i).i1 - 1 || k <= B.run(i).i0 + 1) return false; }
    const q = B.S[i];
    return q.room >= 3.5 && [1, 2.5].every((o) => p.free(q.x + q.nx * (q.foot + o), q.z + q.nz * (q.foot + o), 1.2));
  };
  const cands: [number, number][] = [];
  for (let i = 4; i < l.S.length - 4; i++) {
    const L = g[Math.max(0, i - N)], R = g[Math.min(g.length - 1, i + N)], dip = (L + R) / 2 - g[i];
    if (g[i] > Math.min(...g.slice(Math.max(0, i - 5), i + 6)) + 0.02) continue;
    cands.push([dip + (l.S[i].ditch + r.S[i].ditch) * 0.3, i]);
  }
  cands.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of cands) {
    if (l.culverts.some((c) => Math.abs(l.S[c].s - l.S[i].s) < 140) || pair[i] < 0 || !ok(l, i) || !ok(r, pair[i])) continue;
    l.culverts.push(i); r.culverts.push(pair[i]);
  }
}

function solid(p: InfraPlan, B: Bank, r: Run, sA: number, sB: number) {
  const [x, z] = B.st.e.line.pt((sA + sB) / 2, B.d * 3);
  const make = () => {
    const pos: number[] = [], idx: number[] = [], q = blank(), n = Math.max(1, Math.ceil((sB - sA) / 3)), F = new Face(B), E = F.edge(r), P = scratch();
    for (let i = 0; i <= n; i++) {
      B.sect(lerp(sA, sB, i / n), q);
      const add = (o: number, y: number) => pos.push(...behind(B, q, o, y));
      if (r.hold === 'wall') {
        const w = wallOf(B, q);
        add(CREST - 0.4, fillBehind(B, q)); add(w.head, fillBehind(B, q)); add(w.head, w.top); add(w.head + 0.05, w.top); add(w.base + 0.05, q.gy - 0.5);
      } else for (const u of [0, 0.25, 0.5, 0.75, 1]) { F.on(q, u, E, P); add(P.o, P.y); }
      if (i) for (let j = 0; j < 4; j++) { const a = (i - 1) * 5 + j, b = a + 5; if (B.d > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    return { pos, idx };
  };
  p.mesh(x, z, r.hold === 'wall' ? make : solidBesideCreek(B, sA, sB, surface(B), make), true);
}
const surface = (B: Bank) => { const F = new Face(B); return (s: number, o: number, g: number) => surfaceOf(B, F, s, o, g); };

function bed(o: Sink, l: Bank, sA: number, sB: number) {
  const k = l.bed.laid ? o.flat : o.big, n = Math.max(1, Math.ceil((sB - sA) / 8)), L = l.M.L, st = l.st;
  if (l.bed.laid) ballast(k, l, 0.8); else k.paint('ballast', 0xffffff, 0.8, 0);
  const at = (s: number, off: number) => { const [x, z] = st.e.line.pt(s, off); return [x, L.deck(st, s) - 0.04, z]; };
  for (let i = 0; i < n; i++) {
    const a = lerp(sA, sB, i / n), b = lerp(sA, sB, (i + 1) / n);
    k.faceTo(at(a, -CREST + 0.3), at(a, CREST - 0.3), at(b, CREST - 0.3), at(b, -CREST + 0.3), 0, 1, 0);
  }
}

function outline(B: Bank, i0: number, i1: number, extra: number): XZ[][] {
  const inner: XZ[] = [], outer: XZ[] = [];
  for (let i = i0; i <= i1; i++) { const q = B.S[i], f = (q.join > 0 ? q.mid : q.foot + extra); inner.push([q.x + q.nx * 1.5, q.z + q.nz * 1.5]); outer.push([q.x + q.nx * f, q.z + q.nz * f]); }
  return [[...inner, ...outer.reverse()]];
}

export const part: Part = {
  name: 'earthworks',
  layers: [
    { id: 'rockface', scans: ['infra_earthworks_rock'], key: 'limestone', tile: 1.6, color: 0x8f8a80, rough: 0.9, vary: 0.4, age: 'grime', bump: 1.2 },
  ],
  plan(p) {
    const M = p.M, L = M.L;
    const list = L.streets.filter((st: Street) => st.prof && st.e.cls === 'rail' && !st.e.bridge && !st.e.hidden);
    const fills = fillsOf(list), banks: Bank[] = [];
    p.proto('earthworks.rock', { reach: 70, shadow: true, build: rock });
    const beds = new Map<Street, Bed>(), bySt = new Map<Street, [Bank, Face][]>();
    const near: Near = {
      bed: (st) => { let b = beds.get(st); if (!b) beds.set(st, (b = bedOf(p, st))); return b; },
      walls: abutments(p),
      built: (e, n) => { const b = bridgeFrom(M, e, n); return !!b && p.took.deck.has(L.streets[b.i]); },
    };
    for (const st of list) {
      p.took.fill.add(st);
      for (const [s0, s1] of st.vis ?? []) {
        if (s1 - s0 < 0.3) continue;
        const pair = [new Bank(M, st, -1, s0, s1, fills, near), new Bank(M, st, 1, s0, s1, fills, near)];
        for (const B of pair) B.survey(p);
        culverts(p, pair[0], pair[1]);
        for (const B of pair) joinWorks(p, B);
        for (const B of pair) {
          banks.push(B);
          const F = new Face(B);
          const on = bySt.get(st) ?? [];
          on.push([B, F]); bySt.set(st, on);
          for (const r of B.runs) {
            scar(p, B, r);
            if (r.plain && r.hold === 'wall') { const q = B.S[r.i0]; p.add(q.x, q.z, (o) => plainWall(o, B, r)); continue; }
            if (!r.plain && r.hold !== 'grass') p.clearGround(outline(B, r.i0, r.i1, 0.3));
            else if (!r.plain) {
              for (let i = r.i0; i < r.i1;) {
                if (B.rise(i) < 0.25) { i++; continue; }
                let j = i; while (j < r.i1 && j - i < 12 && B.rise(j) >= 0.25) j++;
                if (j > i) p.clearGround(outline(B, i, j, 0));
                i = Math.max(j, i + 1);
              }
            }
            for (const [a, b] of pieces(B, r)) {
              const [x, z] = st.e.line.at((a + b) / 2);
              switch (r.hold) {
                case 'grass': case 'riprap':
                  p.add(x, z, besideCreek(B, a, b, (s, o, g) => surfaceOf(B, F, s, o, g), (o) => F.draw(o, r, a, b, p.scale)));
                  if (!r.plain && B.S.some((q) => q.s >= a - 3 && q.s <= b + 3 && (q.join > 0.5 || hold(q.off) > 0.3)) || (!r.plain && joined(B, a, b))) solid(p, B, r, a, b);
                  break;
                case 'wall': p.add(x, z, (o) => wall(o, B, r, a, b)); solid(p, B, r, a, b); break;
                case 'slab': p.add(x, z, (o) => drawPaving(o, B, r, a, b)); break;
                default: { const never: never = r.hold; throw never; }
              }
              if (B.d < 0) p.add(x, z, (o) => bed(o, B, a, b));
            }
          }
          for (const c of B.culverts) {
            const { q, R, H, o: off, W } = headAt(B, c), x = q.x + q.nx * off, z = q.z + q.nz * off, y = M.t.at(x, z);
            p.hold(x, z, 3);
            p.add(x, z, (o) => headwall(o, x, y, z, q.nx, q.nz, R, H, W, 1.0 + R, 1.0, B.key + c));
            p.box(x - q.nx * 0.7, y, z - q.nz * 0.7, W, H + 0.12, 1.4, Math.atan2(q.nx, q.nz));
          }
        }
        for (const k of [0, 1] as const) if (pair[0].abuts[k] || pair[0].open[k]) {
          const q = pair[0].S[k ? pair[0].S.length - 1 : 0];
          p.add(q.x, q.z, (o) => endCap(o, pair[0], pair[1], k));
        }
      }
    }
    railFills.set(M, (t, x, z, g) => {
      const on = bySt.get(t.st);
      if (!on) return undefined;
      const [s, , off] = t.e.line.project(x, z), d = off > 0 ? 1 : -1;
      for (const [B, F] of on) if (B.d === d && s > B.s0 - 0.05 && s < B.s1 + 0.05) return surfaceOf(B, F, clamp(s, B.s0, B.s1), Math.abs(off), g);
      return undefined;
    });
    const v = verges(p);
    works.set(p, { banks, verges: v.verges, guards: v.guards });
  },
};
