
import type { XZ } from '../../../core/data.ts';
import { cutOf, hangs, RISER, TREAD } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Rim, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Stair } from '../furnish.ts';
import { arrival } from '../gen/stairs.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rectOf, type Rect } from '../geom.ts';
import type { Cut, Exit, Plan, PRoom } from '../plan.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const FIXED = /pillar|column|pool|stage|court|bleacher|altar|organ|escalator|fountain|reception/;
const vec = (d: number): XZ => [DX[d], DZ[d]];
const sg = (d: number) => (d < 2 ? 1 : -1);
const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0];
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const P = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
const beyond = (r: Rect, d: number, len: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d), front(r, d) + sg(d) * len, c0, c1);

export const axisOf = (n: XZ) => (Math.abs(n[0]) >= Math.abs(n[1]) ? (n[0] > 0 ? 0 : 2) : n[1] > 0 ? 1 : 3);
export const slanted = (n: XZ) => Math.abs(n[0]) <= 0.999 && Math.abs(n[1]) <= 0.999;

export interface Leg { r: Rect; d: number; n: number }
interface Fit { legs: Leg[]; top: XZ; cost: number; n: number; run: number }

export interface Cross { reach: number; half: number; lean: number; through: boolean; land: number }
export type Mine = Well & { cross?: Cross; slant?: boolean; own?: unknown };

export interface Around { stairs: Stair[]; avoid: XZ[]; others: readonly Well[];   idle?: Set<Exit> }

export function joiner(plan: Plan, A: Around) {
  const g = plan.grid, cell = g.cell * g.cell;
  const cells = (legs: readonly Rect[], pad: number) => {
    const out: number[] = [];
    for (const l of legs) { const r = inset(l, -pad); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  };
  const taken = A.others.filter((w) => Math.abs(w.drop) > GUARDED).flatMap((w) => cells(w.legs, 0.3));
  const near = (p: XZ) => plan.nearest(p[0], p[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]);
  const starts = A.others.map((w) => w.top);
  const count = (m: Uint8Array) => { const c = new Int32Array(plan.rooms.length); for (let k = 0; k < g.n; k++) if (m[k] && plan.reach[k] && !plan.block[k]) c[plan.cellRoom[k]]++; return c; };
  return (legs: Rect[], top: XZ, self: Exit) => {
    const mine = [...taken, ...cells(legs, 0.25)], was = mine.map((k) => plan.block[k]);
    const before = count(plan.reach);
    for (const k of mine) plan.block[k] = 1;
    let ok = false;
    const s = near(top);
    if (s >= 0) {
      const got = plan.flood([s]), rest = plan.starts().filter((k) => plan.free(k));
      const all = plan.flood([...rest, s, ...starts.map(near)]);
      const after = count(all), held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1, (q) => !!plan.reach[q]); return k < 0 || !!all[k] || !!plan.block[k]; };
      let n = 0;
      for (let k = 0; k < g.n; k++) if (got[k]) n++;
      ok = n * cell > 6 && (plan.wings.length > 0 || !rest.length || rest.some((k) => got[k]));
      const own = self.door.a;
      for (let i = 0; ok && i < before.length; i++) {
        if (!before[i]) continue;
        const left = i === own ? after[i] >= before[i] * 0.5 && (before[i] - after[i]) * cell < 25 : after[i] >= before[i] * 0.6;
        if (!left) ok = false;
      }
      if (ok) ok = plan.links.every((l) => held(l.spot)) && A.avoid.every(held) && starts.every(held);
      if (ok) for (const e of plan.exits) {
        if (e === self || A.idle?.has(e) || A.others.some((w) => w.exit === e)) continue;
        if (!held([e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8])) { ok = false; break; }
      }
    }
    for (let i = mine.length - 1; i >= 0; i--) plan.block[mine[i]] = was[i];
    return ok;
  };
}

class Ground {
  plan: Plan; room: PRoom; exit: Exit; d: number; slant: boolean;
  keep: Rect[] = []; things: { r: Rect; cost: number }[] = [];
  constructor(plan: Plan, exit: Exit, drop: number, A: Around) {
    this.plan = plan; this.exit = exit; this.room = plan.rooms[exit.door.a]; this.d = axisOf(exit.door.n); this.slant = slanted(exit.door.n);
    const R = this.room, o = exit.door.at, high = Math.abs(drop), low = high <= GUARDED;
    const near = (p: XZ, m = 14) => Math.abs(p[0] - o[0]) < m && Math.abs(p[1] - o[1]) < m;
    const around = (p: XZ, m: number) => { if (near(p)) this.keep.push({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m }); };
    const idle = new Set([...(A.idle ?? [])].map((e) => e.door));
    for (const q of plan.doors) {
      if (q === exit.door || !near(q.at) || (q.a !== R.i && q.b !== R.i) || idle.has(q)) continue;
      if (low && q.kind === 'open') continue;
      const n = inward(q, R.i), half = Math.min(q.w / 2, q.kind === 'open' ? 0.6 : 0.45), deep = (q.gap || 0) + (low ? 0.2 : q.kind === 'open' ? 0.1 : 0.7);
      this.keep.push(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]));
    }
    for (const s of A.stairs) { this.keep.push(stairRect(s, 0.2)); if (!low) around(s.at, 0.5); }
    for (const l of plan.links) { if (!low) { around(l.spot, 0.5); around(arrival(plan, l).at, 0.5); } if (!A.stairs.some((s) => s.link.room === l.room)) around(l.at, 0.8); }
    if (!low) for (const p of A.avoid) around(p, 0.5);
    for (const w of A.others) { for (const l of w.legs) this.keep.push(inset(l, low ? -0.2 : -0.8)); around(w.top, 0.5); }
    if (drop < 0) for (const w of R.walls) for (const c of w.cuts) {
      if (c.kind !== 'window' || c.y0 > high + 0.05) continue;
      const s = w.left === R.i ? 1 : -1, Q = (t: number, f: number): XZ => [w.a[0] + w.dx * t - w.dz * s * f, w.a[1] + w.dz * t + w.dx * s * f];
      if (near(Q(c.t0, 0))) this.keep.push(rectOf([Q(c.t0 + 0.05, 0), Q(c.t1 - 0.05, 0.3)]));
    }
    for (const it of plan.items) {
      if (!near([it.x, it.z], 16) || hangs(it) || (it.y > 0.5 && Math.min(it.w, it.d) < 0.25)) continue;
      const r = itemRect(it), a = it.w * it.d;
      if (FIXED.test(`${it.kind} ${it.src ?? ''}`) || a > 12) { this.keep.push(inset(r, -0.1)); continue; }
      if (it.room === R.i && it.h > 0.05) this.things.push({ r, cost: it.solid ? 0.4 + a * 0.5 : 0.1 });
    }
  }
  inside(p: XZ) { return inRect(this.room.box, p[0], p[1]) && inPoly(this.room.poly, p[0], p[1]); }
  within(r: Rect, pad = false) {
    const q = inset(r, 0.03), door = this.exit.door;
    const ok = (p: XZ) => this.inside(p) || (pad && this.slant && (p[0] - door.at[0]) * door.n[0] + (p[1] - door.at[1]) * door.n[1] < 0.05 && this.plan.roomAt(p[0], p[1]) < 0);
    const nx = Math.max(1, Math.ceil((q.x1 - q.x0) / 0.4)), nz = Math.max(1, Math.ceil((q.z1 - q.z0) / 0.4));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (!ok([q.x0 + ((q.x1 - q.x0) * i) / nx, q.z0 + ((q.z1 - q.z0) * j) / nz])) return false;
    for (const ring of this.room.poly) for (const v of ring) if (inRect(q, v[0], v[1], -0.02) && !(pad && this.slant)) return false;
    return true;
  }
  holds(r: Rect, pad = false) { return rArea(r) < 1e-6 || (!this.keep.some((k) => overlaps(k, inset(r, 0.02))) && this.within(r, pad)); }
  reach(d: number, at: number, c0: number, c1: number, max: number) {
    const ax = d & 1, s = sg(d);
    let best = max;
    const m = Math.max(1, Math.ceil((c1 - c0) / 0.4));
    for (let i = 0; i <= m; i++) {
      const c = c0 + 0.04 + ((c1 - c0 - 0.08) * i) / m;
      let t = 0;
      while (t < best && this.inside(P(ax, at + s * (t + 0.05), c))) t += 0.1;
      if (t < best) { let f = Math.max(0, t - 0.1); while (f < t + 0.1 && this.inside(P(ax, at + s * (f + 0.005), c))) f += 0.01; best = Math.min(best, Math.round(f * 100) / 100); }
    }
    return best;
  }
  clutter(r: Rect) { let c = 0; for (const t of this.things) if (overlaps(t.r, inset(r, -0.2))) c += t.cost; return c; }
}

export function fitMore(plan: Plan, exit: Exit, drop: number, width: number, A: Around): Mine | null {
  const door = exit.door, cut = cutOf(exit), room = plan.rooms[door.a];
  if (!cut || !room?.reached) return null;
  const h = Math.abs(drop), G = new Ground(plan, exit, drop, A), d = G.d, ax = d & 1, cx = 1 - ax, s = sg(d), guard = h > GUARDED;
  const head = drop < 0 ? Math.min(cut.y1 - drop, room.h - 0.06, Math.max(room.h - 0.44, h + 2.05)) : cut.y1 - drop;
  if (drop < 0 && head + drop < 1.95) return null;
  const n = Math.max(1, Math.ceil(h / RISER - 1e-6)), run = h / n < 0.15 ? 0.3 : TREAD, len = (n - 1) * run;
  const wide = Math.min(width, door.w);
  const tan: XZ = [-door.n[1], door.n[0]], e0: XZ = [door.at[0] - tan[0] * door.w / 2, door.at[1] - tan[1] * door.w / 2], e1: XZ = [door.at[0] + tan[0] * door.w / 2, door.at[1] + tan[1] * door.w / 2];
  const wallAt = (c: number) => (G.slant ? door.at[ax] - ((c - door.at[cx]) * door.n[cx]) / door.n[ax] : door.at[ax]);
  const k0 = Math.min(e0[cx], e1[cx]), k1 = Math.max(e0[cx], e1[cx]), mid = door.at[cx];
  const span = Math.max(wide, Math.min(k1 - k0, wide + 0.2));
  const joins = joiner(plan, A), fits: Fit[] = [];

  const backOf = (c0: number, c1: number) => (s > 0 ? Math.min(wallAt(c0), wallAt(c1)) : Math.max(wallAt(c0), wallAt(c1)));
  const foreOf = (c0: number, c1: number) => (s > 0 ? Math.max(wallAt(c0), wallAt(c1)) : Math.min(wallAt(c0), wallAt(c1)));

  const add = (legs: Leg[], cost: number) => {
    const last = legs[legs.length - 1], e = last.d, ea = e & 1, c0 = lo(last.r, 1 - ea), c1 = hi(last.r, 1 - ea), m = (c0 + c1) / 2, f = front(last.r, e);
    const top = P(ea, f + sg(e) * 0.6, m), ahead = beyond(last.r, e, 0.7, m - 0.35, m + 0.35);
    if (!G.within(ahead)) {
      const q = P(ea, f + sg(e) * 0.8, m), k = plan.grid.idx(q[0], q[1]);
      if (k < 0 || !plan.reach[k] || !plan.doors.some((o) => o !== door && (o.a === room.i || o.b === room.i) && Math.hypot(o.at[0] - q[0], o.at[1] - q[1]) < 1.1)) return;
      cost += 1;
    }
    if (A.others.some((w) => w.legs.some((l) => inRect(l, top[0], top[1], 0.5)))) return;
    if (legs.some((l, i) => i < legs.length - 1 && overlaps(l.r, inset(ahead, 0.02)))) return;
    for (const l of legs) cost += rArea(l.r) * 0.3 + G.clutter(l.r);
    cost += Math.max(0, Math.min(door.w, 1.6) - (c1 - c0)) * 4;
    if (guard) for (const [e2, c] of [[ea ? 2 : 3, c0], [ea ? 0 : 1, c1]]) {
      const r = legs.length === 2 && e === d && !G.slant ? legs[0].r : last.r, u = Math.min(lo(r, ea), lo(last.r, ea)), v = Math.max(hi(r, ea), hi(last.r, ea));
      const side = G.reach(e2, c, u + 0.05, v - 0.05, 1.4);
      if (side > 0.05 && side < 1.4) cost += 3;
    }
    fits.push({ legs, top, cost: cost + G.clutter(ahead), n, run });
  };

  const widen = (e: number, a0: number, a1: number, c0: number, c1: number, most: number): [number, number] => {
    const ea = e & 1, [u, v] = a0 < a1 ? [a0, a1] : [a1, a0], L = G.reach(ea ? 2 : 3, c0, u, v, most), R = G.reach(ea ? 0 : 1, c1, u, v, most);
    const p = L < most && G.holds(mk(ea, u, v, c0 - L, c0)) ? c0 - L : c0, q = R < most && G.holds(mk(ea, u, v, c1, c1 + R)) ? c1 + R : c1;
    return [p, q];
  };

  const W = door.wall, lim = [W.a[cx], W.b[cx]].sort((m, n) => m - n);
  const lanes: [number, number][] = [];
  const lane = (c: number, w: number) => {
    let l: [number, number] = [c - w / 2, c + w / 2];
    if (G.slant) { l = [Math.max(l[0], lim[0]), Math.min(l[1], lim[1])]; if (l[1] - l[0] < wide) { if (lim[1] - lim[0] < wide) return; const m = clamp(c, lim[0] + wide / 2, lim[1] - wide / 2); l = [m - wide / 2, m + wide / 2]; } } if (!lanes.some((q) => Math.abs(q[0] - l[0]) < 0.03 && Math.abs(q[1] - l[1]) < 0.03)) lanes.push(l); };
  const w0 = G.slant ? Math.max(span, k1 - k0 + 0.5) : Math.max(span + 0.1, Math.min(door.w, 1.6));
  const drift = G.slant ? clamp((door.n[cx] / Math.abs(door.n[ax])) * (0.8 + len / 2), -0.4, 0.4) : 0;
  lane(mid + drift, w0); lane(mid, w0); lane(mid, span + 0.1); lane(mid, Math.max(wide, G.slant ? k1 - k0 : wide));
  if (!G.slant) for (const o of [0.15, -0.15, 0.3, -0.3]) if (Math.abs(o) <= (door.w - wide) / 2 + 0.05) lane(mid + o, wide);

  const lands = G.slant ? [1.1, 0.8, 0.6] : guard ? [1.2, 0.8, 0.6, 0.4] : [0.7, 0.5, 0.35];
  lanes.forEach(([c0, c1], li) => {
    const back = backOf(c0, c1), fore = G.slant ? door.at[ax] + (Math.abs(door.n[cx]) * 0.3) / Math.abs(door.n[ax]) * s : door.at[ax];
    for (const [i, land] of lands.entries()) {
      const end = fore + s * (land + len);
      const tries: [number, number][] = [[c0, c1]];
      if (!G.slant && li < 2) { const w = widen(d, back + s * 0.05, end, c0, c1, guard ? 0.9 : 0.5); if (w[0] !== c0 || w[1] !== c1) tries.unshift(w); }
      for (const [p, q] of tries) {
        const pad = mk(ax, back, fore + s * land, p, q), fl = mk(ax, fore + s * land, end, p, q);
        if (!G.holds(pad, true) || !G.holds(fl)) continue;
        if (G.slant && (fore + s * land - foreOf(p, q)) * s < 0.1) continue;
        add([{ r: pad, d, n: 0 }, { r: fl, d, n }], i * 0.6 + li * 0.3);
      }
    }
  });

  const pick = () => {
    fits.sort((a, b) => a.cost - b.cost);
    for (const f of fits.splice(0).slice(0, 14)) if (!guard || joins(f.legs.map((l) => l.r), f.top, exit)) return build(G, cut, f, drop, head);
    return null;
  };
  const straight = pick();
  if (straight || n < 2) return straight;

  const tw = Math.max(wide, 1.1);
  for (const [c0, c1] of lanes.slice(0, 2)) {
    const back = backOf(c0, c1), fore = foreOf(c0, c1);
    for (const deep of [tw, tw + 0.4, tw + 1, tw + 1.8, tw + 2.6, tw + 3.5]) {
      const end = fore + s * deep;
      const tries: [number, number][] = [[c0, c1]];
      if (!G.slant) { const w = widen(d, back + s * 0.05, end, c0, c1, 1.6); if (w[0] !== c0 || w[1] !== c1) tries.unshift(w); }
      for (const [p, q] of tries) {
        const pad = mk(ax, back, end, p, q);
        if (!G.holds(pad, true)) continue;
        const first: Leg = { r: pad, d, n: 0 };
        for (const turn of [0, 1, 3]) {
          const e = (d + turn) & 3, ea = e & 1, u0 = lo(pad, 1 - ea), u1 = hi(pad, 1 - ea);
          const from = turn && G.slant ? (s > 0 ? Math.max(u0, fore) : u0) : u0, to = turn && G.slant && s < 0 ? Math.min(u1, fore) : u1;
          if (to - from < wide - 0.03) continue;
          const w = Math.min(to - from, tw), opts = new Set([from, to - w, (from + to - w) / 2]);
          for (const o of opts) {
            const fl = beyond(pad, e, len, o, o + w);
            if (G.holds(fl)) add([first, { r: fl, d: e, n }], (turn ? 2 : 1) + deep * 0.5);
          }
          if (to - from > w + 0.1 && to - from < 3) { const fl = beyond(pad, e, len, from, to); if (G.holds(fl)) add([first, { r: fl, d: e, n }], (turn ? 1.2 : 0.6) + deep * 0.5); }
          if (turn) for (const go of [1, 2, 3]) {
            const o = s > 0 ? to - w : from, side = beyond(pad, e, go, o, o + w);
            if (!G.holds(side)) continue;
            for (const t2 of [0, 1, 3]) {
              const e2 = (e + t2) & 3;
              if (t2 && go < w - 0.01) continue;
              const v0 = lo(side, 1 - (e2 & 1)), v1 = hi(side, 1 - (e2 & 1)), z = t2 ? (sg(e) > 0 ? v1 - w : v0) : v0;
              const fl = beyond(side, e2, len, z, z + w);
              if (G.holds(fl) && !overlaps(fl, inset(pad, 0.02))) add([first, { r: side, d: e, n: 0 }, { r: fl, d: e2, n }], 4 + go * 0.5 + deep * 0.5);
            }
          }
        }
      }
    }
  }
  return pick();
}

function build(G: Ground, cut: Cut, f: Fit, drop: number, head: number): Mine {
  const door = G.exit.door, d = G.d, ax = d & 1, cx = 1 - ax, s = sg(d), by = drop / f.n, treads: Tread[] = [], path: XZ[] = [];
  let k = 0, width = Infinity;
  for (const l of f.legs) {
    const la = l.d & 1, len = hi(l.r, la) - lo(l.r, la), back = front(l.r, (l.d + 2) & 3), c0 = lo(l.r, 1 - la), c1 = hi(l.r, 1 - la);
    if (!l.n) treads.push({ r: l.r, y: -drop + k * by, up: vec(l.d), flat: true });
    else {
      const m = l.n - 1, step = len / m;
      width = Math.min(width, c1 - c0);
      for (let i = 0; i < m; i++) treads.push({ r: mk(la, back + sg(l.d) * i * step, back + sg(l.d) * (i + 1) * step, c0, c1), y: -drop + ++k * by, up: vec(l.d), flat: false });
      k++;
    }
    path.push(rCenter(l.r));
  }
  path.push(f.top);
  const pad = f.legs[0].r, go = f.legs[1].d, lane = rCenter(f.legs[1].r), deep = (front(pad, d) - door.at[ax]) * s;
  const straight = f.legs.length === 2 && go === d, run = straight ? (front(f.legs[1].r, d) - door.at[ax]) * s : 0;
  const lands = deep >= 1.15 - 1e-6;
  const into = go === d ? clamp(deep - 0.55, Math.min(0.9, deep - 0.4), 2.2) : Math.max(0.8, (lane[ax] - door.at[ax]) * s);
  const across = go === d ? clamp(door.at[cx], lo(f.legs[1].r, cx) + 0.45, hi(f.legs[1].r, cx) - 0.45) : door.at[cx];
  const stand = lands ? P(ax, door.at[ax] + s * into, G.slant ? door.at[cx] + (door.n[cx] / Math.abs(door.n[ax])) * into : across) : f.top;
  if (lands) path[0] = stand;
  const legs = f.legs.map((l) => l.r).filter((r) => rArea(r) > 1e-6);
  const w: Mine = { exit: G.exit, cut, room: G.room.i, drop, rise: Math.abs(by), n: f.n, tread: f.run, width, head, run, lands, treads, legs, rims: rims(G, treads, f.legs[f.legs.length - 1]), box: rectOf(legs.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]])), stand, face: vec(go), top: f.top, path };
  w.cross = crossing(w, f, deep);
  if (G.slant && w.cross.through) {
    const c = w.cross, [nx, nz] = door.n;
    w.top = [door.at[0] + nx * c.reach - nz * c.lean, door.at[1] + nz * c.reach + nx * c.lean];
    path[path.length - 1] = w.top;
    if (!lands) w.stand = w.top;
  }
  if (G.slant) w.slant = true;
  return w;
}

function crossing(w: Mine, f: Fit, deep: number): Cross {
  const door = w.exit.door, d = axisOf(door.n), ax = d & 1, cx = 1 - ax, pad = f.legs[0].r, fl = f.legs[1].r;
  const side = (p: XZ) => -(p[0] - door.at[0]) * door.n[1] + (p[1] - door.at[1]) * door.n[0];
  const along = (p: XZ) => (p[0] - door.at[0]) * door.n[0] + (p[1] - door.at[1]) * door.n[1];
  const cos = Math.abs(door.n[ax]);
  if (w.run) {
    const c0 = Math.max(lo(pad, cx), lo(fl, cx)), c1 = Math.min(hi(pad, cx), hi(fl, cx));
    if (!slanted(door.n)) {
      const m = clamp(door.at[cx], c0 + 0.45, Math.max(c0 + 0.45, c1 - 0.45)), off = side(P(ax, door.at[ax], m));
      const half = Math.min(m - c0, c1 - m);
      return { reach: Math.max(w.run + 0.45, 1.2), half: Math.max(0.05, half - 0.3), lean: off, through: true, land: deep };
    }
    const a = front(fl, d) + sg(d) * 0.5, on = door.at[cx] + ((a - door.at[ax]) * door.n[cx]) / door.n[ax];
    const end = P(ax, a, clamp(on, c0 + 0.45, Math.max(c0 + 0.45, c1 - 0.45)));
    return { reach: Math.max(along(end), 1.2), half: 0.1, lean: side(end), through: true, land: deep / cos };
  }
  const reach = clamp(deep / cos - 0.4, 0.6, 1.2);
  return { reach, half: 0.15, lean: 0, through: false, land: deep / cos };
}

function rims(G: Ground, treads: Tread[], last: Leg): Rim[] {
  const out: Rim[] = [], door = G.exit.door, dax = G.d & 1, head = front(last.r, last.d);
  treads.forEach((t, of) => {
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, cx = 1 - ax, at = front(t.r, s);
      let open: [number, number][] = [[lo(t.r, cx), hi(t.r, cx)]];
      for (const o of treads) {
        if (o === t || Math.abs(front(o.r, (s + 2) & 3) - at) > 1e-4) continue;
        const a = lo(o.r, cx), b = hi(o.r, cx);
        open = open.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([m, n]) => n - m > 1e-3)) as [number, number][]);
      }
      const isDoor = !G.slant && of === 0 && s === ((G.d + 2) & 3) && Math.abs(at - door.at[dax]) < 0.01;
      const isHead = s === last.d && Math.abs(at - head) < 1e-4;
      for (const [p, q] of open) {
        const Q = (c: number, o = 0) => P(ax, at + sg(s) * o, c);
        const wall = (c: number) => !G.inside(Q(c, 0.08));
        const cuts = [p];
        const m = Math.max(1, Math.ceil((q - p) / 0.2));
        let was = wall(p + (q - p) / m / 2);
        for (let i = 1; i < m; i++) { const now = wall(p + ((q - p) * (i + 0.5)) / m); if (now !== was) { cuts.push(p + ((q - p) * i) / m); was = now; } }
        if (isDoor) for (const c of [door.at[cx] - door.w / 2, door.at[cx] + door.w / 2]) if (c > p + 0.01 && c < q - 0.01) cuts.push(c);
        cuts.push(q); cuts.sort((u, v) => u - v);
        for (let i = 0; i + 1 < cuts.length; i++) {
          let c0 = cuts[i], c1 = cuts[i + 1];
          if (c1 - c0 < 1e-3) continue;
          if (G.slant && of === 0) {
            const f = (c: number) => { const v = Q(c); return (v[0] - door.at[0]) * door.n[0] + (v[1] - door.at[1]) * door.n[1]; };
            const f0 = f(c0), f1 = f(c1);
            if (f0 <= 0 && f1 <= 0) continue;
            if (f0 < 0) c0 = c0 + ((c1 - c0) * -f0) / (f1 - f0); else if (f1 < 0) c1 = c0 + ((c1 - c0) * f0) / (f0 - f1);
          }
          const c = (c0 + c1) / 2, [a, b] = s === 0 || s === 3 ? [Q(c0), Q(c1)] : [Q(c1), Q(c0)];
          out.push({ a, b, out: vec(s), y: t.y, of, walled: !isHead && wall(c), head: isHead, door: isDoor && Math.abs(c - door.at[cx]) < door.w / 2 });
        }
      }
    }
  });
  return out;
}
