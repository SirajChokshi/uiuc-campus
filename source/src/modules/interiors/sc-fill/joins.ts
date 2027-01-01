
import type { XZ } from '../../../core/data.ts';
import { drawnCuts } from '../fix/cores-liftfront.ts';
import { corners } from '../fix/walls-corners.ts';
import { runsOn } from '../fix/walls-trim.ts';
import { rw, rd } from '../geom.ts';
import type { Finish } from '../looks/stage.ts';
import { chords, gridOf } from '../ornament.ts';
import { HALF, type Cut, type Plan, type PRoom, type Wall } from '../plan.ts';
import { holdRuns, type Beam, type Run } from './runs.ts';

const same = (p: XZ, q: XZ) => p === q || Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02;
const away = (w: Wall, p: XZ): XZ => (same(w.a, p) ? [w.dx, w.dz] : [-w.dx, -w.dz]);
const inner = (w: Wall) => w.left >= 0 && w.right >= 0;

function trims(P: Plan) {
  const open = new Set<XZ>();
  for (const w of P.walls) for (const c of w.cuts) { if (c.t0 < 0.2) open.add(w.a); if (c.t1 > w.len - 0.2) open.add(w.b); }
  const C = corners(P, open);
  const next = (w: Wall, p: XZ, i: number) => {
    const u = away(w, p);
    return P.rooms[i].walls.find((o) => {
      if (o === w || o.gap || !inner(o) || !(same(o.a, p) || same(o.b, p))) return false;
      const v = away(o, p);
      return u[0] * v[0] + u[1] * v[1] < -0.995;
    });
  };
  return (w: Wall, r: PRoom): Run => {
    if (!inner(w)) return { lo: 0, hi: w.len, shift: 0 };
    const sg = w.left === r.i ? 1 : -1;
    const on = (p: XZ) => runsOn(P, w, p, r.i) || !!next(w, p, r.i);
    const lo = on(w.a) ? 0 : C.from(w, sg), hi = on(w.b) ? w.len : C.to(w, sg);
    const shift = sg > 0 ? w.a[0] * w.dx + w.a[1] * w.dz : -(w.a[0] * w.dx + w.a[1] * w.dz);
    return { lo, hi, shift };
  };
}

 
const REACH = 6, LONGEST = 20;

interface Hit { w: Wall; t: number; s: number }

function framing(P: Plan, fin: Finish[]) {
  const beamed = (r: PRoom | undefined) => !!r && r.kind !== 'reserved' && fin[r.i]?.ceil === 'beam' && !fin[r.i].deep;
  const cutsOf = new Map<Wall, Cut[]>(), cuts = (w: Wall) => cutsOf.get(w) ?? cutsOf.set(w, drawnCuts(w)).get(w)!;

  const hits = (list: Iterable<Wall>, up: boolean, at: number, s: number, dir: number, back: number, far: number) => {
    const i = up ? 1 : 0, j = 1 - i, out: Hit[] = [];
    for (const w of list) {
      const a = w.a[j] - at, b = w.b[j] - at;
      if ((a > 0.02 && b > 0.02) || (a < -0.02 && b < -0.02) || Math.abs(a - b) < 0.05 * w.len) continue;
      const k = Math.min(1, Math.max(0, a / (a - b))), q = w.a[i] + (w.b[i] - w.a[i]) * k, d = (q - s) * dir;
      if (d >= -back && d <= far) out.push({ w, t: k * w.len, s: q });
    }
    return out.sort((m, n) => (m.s - n.s) * dir);
  };
  const bears = (h: Hit, H: number, deep: number, half: number) => {
    const top = Math.max(P.rooms[h.w.left]?.h ?? 0, P.rooms[h.w.right]?.h ?? 0);
    if (top < H - 0.05) return false;
    return !cuts(h.w).some((c) => c.t0 < h.t + half && c.t1 > h.t - half && c.y1 > H - deep + 0.02 && c.y0 < H);
  };
  const rest = (r: PRoom, up: boolean, at: number, s: number, dir: number, deep: number, half: number, far: number) => {
    const H = r.h, own = hits(new Set(r.walls), up, at, s, dir, 0.3, 0.3)[0];
    if (own && bears(own, H, deep, half)) return { s: own.s, through: [] as number[] };
    if (far <= 0) return null;
    const through: number[] = [];
    let here = r.i;
    for (const h of hits(P.walls, up, at, s, dir, 0.3, far)) {
      if (bears(h, H, deep, half)) return { s: h.s, through };
      if (h.w.left !== here && h.w.right !== here) { if (h.w.gap) continue; return null; }
      const o = P.rooms[h.w.left === here ? h.w.right : h.w.left];
      if (!o || o.kind === 'reserved' || Math.abs(o.h - H) > 0.03 || fin[o.i]?.deep || /coffer|sky|dome|open/.test(fin[o.i]?.ceil ?? '')) return null;
      here = o.i; through.push(o.i);
    }
    return null;
  };

  const lines = (r: PRoom, want: number, up: boolean) => {
    const len = up ? rw(r.box) : rd(r.box), lo = up ? r.box.x0 : r.box.z0, n = Math.max(1, Math.round(len / want)), out: Beam[] = [];
    for (let i = 1; i < n; i++) { const at = lo + (i * len) / n; for (const [a, b] of chords(r.poly, at, up)) out.push({ at, a, b, upright: up }); }
    return out;
  };
  const laid: Beam[] = [];
  const clashes = (q: Beam) => laid.some((o) => (o.upright === q.upright
    ? Math.abs(o.at - q.at) < 1.2 && o.a < q.b - 0.2 && q.a < o.b - 0.2
    : o.at > q.a + 0.2 && o.at < q.b - 0.2 && q.at > o.a + 0.2 && q.at < o.b - 0.2));
   
  const hugs = (q: Beam, deep: number, H: number) => {
    const i = q.upright ? 1 : 0, j = 1 - i;
    return P.walls.some((w) => {
      if (Math.abs(w.a[j] - q.at) > 0.6 || Math.abs(w.b[j] - q.at) > 0.6) return false;
      const lo = Math.max(q.a, Math.min(w.a[i], w.b[i])), hi = Math.min(q.b, Math.max(w.a[i], w.b[i]));
      if (hi - lo < 0.8) return false;
      return bears({ w, t: Math.abs((lo + hi) / 2 - w.a[i]), s: 0 }, H, deep, 0.1);
    });
  };
  const fit = (r: PRoom, list: Beam[], deep: number, far: number, strict = false) => {
    const half = Math.min(0.15, deep * 0.4), out: Beam[] = [];
    for (const q of list) {
      const A = rest(r, q.upright, q.at, q.a, -1, deep, half, far), B = A && rest(r, q.upright, q.at, q.b, 1, deep, half, far);
      if (!A || !B) continue;
      const got = { ...q, a: A.s, b: B.s };
      if ((A.through.length || B.through.length) && got.b - got.a > LONGEST) continue;
      if (far < 0 || (!clashes(got) && !(strict && hugs(got, deep, r.h)))) out.push(got);
    }
    return out;
  };
  const total = (l: Beam[]) => l.reduce((s, q) => s + q.b - q.a, 0);

  const choose = (r: PRoom, want: number, up: boolean, deep: number): Beam[] => {
    const usual = lines(r, want, up), all = total(usual);
    if (!all) return [];
    const kept = fit(r, usual, deep, 0);
    if (kept.length === usual.length) return kept;
    const other = lines(r, want, !up), turned = fit(r, other, deep, 0, true), share = (k: Beam[], l: Beam[]) => (l.length ? total(k) / total(l) : 0);
    const k0 = share(kept, usual), k1 = share(turned, other);
    if (k0 >= 0.75) return kept;
    if (k1 >= 0.5 && k1 > k0) return turned;
    const far0 = fit(r, usual, deep, REACH, true), far1 = fit(r, other, deep, REACH, true);
    if (far0.length && total(far0) >= total(far1) * 0.8) return far0;
    if (far1.length) return far1;
    return k1 > k0 ? turned : kept;
  };

  let made: Map<number, Beam[]> | undefined;
  return (r: PRoom, want: number, up: boolean, deep: number, both: boolean): Beam[] => {
    if (both) return fit(r, lines(r, want, up), deep, -1);
    if (!made) {
      made = new Map();
      for (const q of P.rooms.filter(beamed).sort((m, n) => n.area - m.area || m.i - n.i)) {
        const got = choose(q, gridOf(q.h), rw(q.box) >= rd(q.box), 0.3);
        made.set(q.i, got); laid.push(...got);
      }
    }
    const got = made.get(r.i);
    if (got) return got;
    const own = choose(r, want, up, deep);
    made.set(r.i, own); laid.push(...own);
    return own;
  };
}

export function joinRuns(P: Plan, fin: Finish[]) {
  holdRuns(P, { run: trims(P), beams: framing(P, fin) });
}
