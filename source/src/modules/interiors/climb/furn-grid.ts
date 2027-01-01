
import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { Plan } from '../plan.ts';
import { fittedOf } from './beside-plan.ts';
import { endOf, runsOn } from './genstair-plan.ts';
import { coredOf } from './staircore-plan.ts';
import { standOf, wellsOn } from './walkstair-plan.ts';

const PAD = 0.3, TIGHT = 0.15;
const WALKED = /(^|_)(rugs?|mats?|ramps?|stairs?|steps?|platforms?|stage|risers?|floor|deck|bridge|carpet|tiles?|tiers?|bleachers?|dais|catwalk|basin|surface)(_|$)/i;
const SEAT = 1.5, DOOR = 0.8;

interface Foot { it: Item; body: number[]; tight: number[]; wide: number[] }

const marked = new WeakMap<Plan, number[]>();
const stands = (it: Item) => it.solid && it.y < 1.2 && !WALKED.test(it.kind) && !(it as { deck?: unknown }).deck;

function footOf(p: Plan, it: Item): Foot {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), g = p.grid, body = new Set<number>(), tight = new Set<number>(), wide = new Set<number>();
  const parts = it.kind === 'hoop' ? [[0, it.d / 2 - 0.5, 1, 1.8, 1]] : it.parts ?? [[0, 0, it.w, Math.max(it.h, 0.5), it.d]];
  for (const [px, pz, w, h, d] of parts) {
    if (h < 0.3) continue;
    const x = it.x + px * c + pz * s, z = it.z - px * s + pz * c, ex = (Math.abs(c) * w + Math.abs(s) * d) / 2 + PAD, ez = (Math.abs(s) * w + Math.abs(c) * d) / 2 + PAD;
    g.forRect({ x0: x - ex, z0: z - ez, x1: x + ex, z1: z + ez }, (k) => {
      if (p.cellRoom[k] < 0) return;
      const dx = g.cx(k) - x, dz = g.cz(k) - z, u = Math.abs(c * dx - s * dz) - w / 2, v = Math.abs(s * dx + c * dz) - d / 2;
      const gap = Math.hypot(Math.max(0, u), Math.max(0, v));
      if (gap <= 0) body.add(k);
      if (gap <= TIGHT) tight.add(k);
      if (gap <= PAD) wide.add(k);
    });
  }
  return { it, body: [...body], tight: [...tight], wide: [...wide] };
}

function anchors(p: Plan): XZ[] {
  const out: XZ[] = [];
  for (const d of p.doors) if (d.kind !== 'window') for (const s of [0.6, -0.6]) out.push([d.at[0] + d.n[0] * s, d.at[1] + d.n[1] * s]);
  for (const e of p.exits) { out.push(e.spot); if (e.land) out.push(e.land); }
  for (const a of fittedOf(p.floor)?.arrivals ?? []) out.push(p.frame.toLocal(...a.to));
  for (const l of p.links) out.push(l.spot);
  for (const r of runsOn(p)) out.push(endOf(r));
  for (const w of wellsOn(p.floor)) out.push(p.frame.toLocal(...standOf(w)));
  for (const d of coredOf(p.floor)?.doors ?? []) out.push(p.frame.toLocal(...d.stand));
  return out;
}

function crossing(p: Plan, was: Uint8Array, got: Uint8Array, lost: Set<number>, cost: (k: number) => number) {
  const g = p.grid, prev = new Int32Array(g.n).fill(-1), best = new Float64Array(g.n).fill(Infinity), levels: number[][] = [[]];
  for (let k = 0; k < g.n; k++) if (got[k]) { prev[k] = k; best[k] = 0; levels[0].push(k); }
  const nb = [1, -1, g.w, -g.w], hit = new Set<number>();
  for (let c = 0; c < levels.length && lost.size; c++) {
    const level = levels[c];
    if (!level) continue;
    for (let h = 0; h < level.length; h++) {
      const k = level[h];
      if (best[k] !== c) continue;
      if (lost.delete(k)) for (let q = k; prev[q] !== q && !got[q]; q = prev[q]) hit.add(q);
      for (const o of nb) {
        const m = k + o;
        if (m < 0 || m >= g.n || !was[m]) continue;
        const next = c + cost(m);
        if (next >= best[m]) continue;
        best[m] = next; prev[m] = k;
        (levels[next] ??= []).push(m);
      }
    }
    level.length = 0;
  }
  return hit;
}

export function fitGrid(p: Plan, keep: readonly XZ[] = []) {
  const B = p.block, R = p.cellRoom;
  for (const k of marked.get(p) ?? []) if (B[k] === 2) B[k] = 0;
  const was = p.flood(p.starts()), starts = p.starts().slice(), feet = p.items.filter(stands).map((it) => footOf(p, it));
  const rooms = new Set<number>();
  for (let k = 0; k < was.length; k++) if (was[k] && R[k] >= 0) rooms.add(R[k]);
  const near = (at: XZ, r: number, ok: (k: number) => boolean) => p.nearest(at[0], at[1], r, ok);
  const goals = [...anchors(p), ...keep].map((at) => {
    const room = p.roomAt(at[0], at[1]), ok = (k: number) => !!was[k] && (room < 0 || R[k] === room);
    return { at, ok, had: near(at, DOOR, ok) >= 0 };
  }).filter((q) => q.had);
  const seats = p.items.filter((it) => it.seat).map((it) => ({ it, ok: (k: number) => !!was[k] && R[k] === it.room })).filter((q) => near([q.it.x, q.it.z], SEAT, q.ok) >= 0);
  const gone = new Set<Item>(), eased = new Set<Item>(), opened = new Set<number>();
  let closed: number[] = [], got = was, owner = new Map<number, Item>();
  const lay = () => {
    for (const k of closed) B[k] = 0;
    closed = []; owner = new Map();
    const put = (k: number, it: Item) => { if (B[k]) return; B[k] = 2; closed.push(k); owner.set(k, it); };
    for (const f of feet) if (!gone.has(f.it)) for (const k of f.body) put(k, f.it);
    for (const f of feet) if (!gone.has(f.it)) for (const k of eased.has(f.it) ? f.tight : f.wide) if (!opened.has(k)) put(k, f.it);
    const from = starts.map((k) => {
      if (!B[k]) return k;
      const [x, z] = p.pt(k), c = near([x, z], 3, (q) => !B[q] && !!was[q]);
      return c >= 0 ? c : k;
    });
    got = p.flood(from);
    return from;
  };
  const body = new Set(feet.flatMap((f) => f.body));
  const losses = () => {
    const seen = new Set<number>(), lost = new Set<number>();
    for (let k = 0; k < got.length; k++) if (got[k] && R[k] >= 0) seen.add(R[k]);
    for (const i of rooms) if (!seen.has(i)) {
      const [x, z] = p.rooms[i].spot, k = near([x, z], 20, (q) => !!was[q] && R[q] === i && !body.has(q));
      const j = k >= 0 ? k : near([x, z], 20, (q) => !!was[q] && R[q] === i);
      if (j >= 0) lost.add(j);
    }
    for (const q of goals) if (near(q.at, DOOR, (k) => !!got[k] && q.ok(k)) < 0) {
      const k = near(q.at, DOOR, (c) => q.ok(c) && !body.has(c)), j = k >= 0 ? k : near(q.at, DOOR, q.ok);
      if (j >= 0) lost.add(j);
    }
    for (const q of seats) {
      if (gone.has(q.it)) continue;
      const at: XZ = [q.it.x, q.it.z];
      if (near(at, SEAT, (k) => !!got[k] && q.ok(k)) >= 0) continue;
      const k = near(at, SEAT, (c) => q.ok(c) && !body.has(c) && (!B[c] || owner.has(c)));
      if (k >= 0) lost.add(k);
    }
    return lost;
  };
  let from = lay(), lost = losses();
  for (let pass = 0; pass < 4 && lost.size; pass++) {
    const hit = crossing(p, was, got, new Set(lost), (k) => (!owner.has(k) ? 0 : body.has(k) ? 20 : 1));
    let moved = false;
    for (const k of hit) {
      const it = owner.get(k);
      if (!it) continue;
      if (body.has(k)) { if (!gone.has(it)) { gone.add(it); moved = true; } }
      else if (!eased.has(it)) { eased.add(it); moved = true; }
      else if (!opened.has(k)) { opened.add(k); moved = true; }
    }
    if (!moved) break;
    from = lay();
    lost = losses();
  }
  if (lost.size) {
    const hit = crossing(p, was, got, new Set(lost), (k) => (!owner.has(k) ? 0 : body.has(k) ? 20 : 1));
    for (const f of feet) if (f.body.some((k) => hit.has(k) && owner.has(k))) gone.add(f.it);
    for (const k of hit) opened.add(k);
    from = lay();
  }
  if (gone.size) p.items = p.items.filter((it) => !gone.has(it) && !(it.y > 0.3 && it.y < 1.8 && !it.solid && [...gone].some((q) => q.room === it.room && Math.hypot(q.x - it.x, q.z - it.z) < Math.min(q.w, q.d) / 2)));
  marked.set(p, closed);
  if (from[0] >= 0) { p.root = from[0]; p.wings = from.slice(1); }
  p.reach = got;
  for (const r of p.rooms) {
    const k = p.grid.idx(r.spot[0], r.spot[1]);
    if (!r.reached || k < 0 || got[k]) continue;
    const j = near(r.spot, 6, (q) => !!got[q] && R[q] === r.i);
    if (j >= 0) r.spot = p.pt(j);
  }
  return gone;
}
