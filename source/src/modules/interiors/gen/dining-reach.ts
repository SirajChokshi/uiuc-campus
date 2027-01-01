
import { Ways } from '../climb/prep-furnish.ts';
import type { Item } from '../furnish.ts';
import { inRect, inset, rCenter, type Rect } from '../geom.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { curated } from './dining.ts';
import { approach } from './ease-clear.ts';
import { cluster, foot, inwardOf } from './spacing.ts';

const PAD = 0.3;
const ENCLOSING = new Set<string>(['stairs', 'elevator', 'stands', 'reserved', 'garage']);
const ENCLOSED = /^(barn_floor|ice_rink|stage|apparatus_bay|bowling_alley)$/;
const FIXED = new Set(['pillar', 'column', 'stage', 'pool_basin', 'hot_tub', 'dasher_boards', 'ring_fence', 'backstop', 'sport_net', 'cage_tunnel', 'climbing_wall', 'engine_truck', 'bowling_pair', 'hoop', 'partition', 'altar', 'torah_cabinet', 'minbar_steps']);
const PEN = /animal_stall|fence|corral|(^|_)pen$|cage/;
const DEAR = /^(reception|counter|serving_counter|bar_counter|back_bar|instructor|lectern|bed|twin_bed|kitchen_counter|stove|fridge|toilet|stall|shower|bathtub|vanity|fume_hood|hospital_bed|exam_table|piano|pool_table|statue|aquarium|bleachers|fireplace)$/;
const CHEAP = /^(plant|trash|crates|nightstand|armchair|coffee_table|chair|stool|office_chair|signboard)$/;

const divided = new WeakMap<Plan, Set<string>>();
function partOf(plan: Plan, r: PRoom) {
  let units = divided.get(plan);
  if (!units) {
    divided.set(plan, (units = new Set()));
    const unitOf = new Map(plan.rooms.map((q) => [q.src.id, q.src.unit]));
    for (const q of plan.rooms) { const m = q.src.unit && /^(.*)-(bed|bath)\d+_*$/.exec(q.src.id); if (m && unitOf.get(m[1]) === q.src.unit) units.add(q.src.unit!); }
  }
  return !!r.src.unit && units.has(r.src.unit);
}

export function opensUp(plan: Plan, r: PRoom) {
  return r.reached && !curated(plan, r) && !partOf(plan, r) && !ENCLOSING.has(r.kind) && !ENCLOSED.test(String(r.src.furnishingSet || r.src.kind)) && !Array.isArray(r.src.furniture);
}

export type Fault = 'blocked' | 'pocket' | 'approach';
export interface Access {
  room: number;
  empty: number; open: number; reached: number; lost: number;
  fault: Fault | null;
  pockets: number[][];
  shut: Door[];
}

const LEAST = 2.5;
const isPocket = (lost: number, open: number) => lost >= 10 && lost >= open * 0.2;

function stepIn(plan: Plan, r: PRoom, d: Door, base: Uint8Array) {
  if (d.kind === 'window' || d === r.faces?.door || (d.kind === 'open' && d.w > 4)) return [];
  const out: number[] = [], g = plan.grid, q = approach(d, r.i, d.gap + 1.8, 0.1, 2.4), n = inwardOf(d, r.i), deep = d.gap * 0.5 + 0.8;
  const i0 = Math.max(0, g.ci(q.x0)), i1 = Math.min(g.w - 1, g.ci(q.x1)), j1 = Math.min(g.h - 1, g.cj(q.z1));
  for (let j = Math.max(0, g.cj(q.z0)); j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * g.w + i;
    if (base[k] && plan.cellRoom[k] === r.i && (g.x0 + (i + 0.5) * g.cell - d.at[0]) * n[0] + (g.z0 + (j + 0.5) * g.cell - d.at[1]) * n[1] > deep) out.push(k);
  }
  return out;
}

export function access(plan: Plan, base: Uint8Array, got: Uint8Array): Access[] {
  const g = plan.grid, W = g.w, A = g.cell * g.cell, N = plan.rooms.length, R = plan.cellRoom, B = plan.block;
  const empty = new Int32Array(N), reached = new Int32Array(N), off = new Int32Array(N);
  for (let k = 0; k < g.n; k++) {
    if (!base[k]) continue;
    const i = R[k];
    empty[i]++;
    if (got[k]) reached[i]++; else if (!B[k]) off[i]++;
  }
  const watched = plan.rooms.filter((r) => empty[r.i] && opensUp(plan, r));
  const pockets = new Map<number, number[][]>();
  const cut = new Uint8Array(N);
  for (const r of watched) if (off[r.i] * A >= LEAST) cut[r.i] = 1;
  if (cut.includes(1)) {
    const loose = (k: number) => !!cut[R[k]] && !!base[k] && !got[k] && !B[k];
    const seen = new Uint8Array(g.n);
    for (let k = 0; k < g.n; k++) {
      if (got[k] || !base[k] || B[k] || seen[k] || !cut[R[k]]) continue;
      const cells = [k], i = R[k];
      seen[k] = 1;
      for (let h = 0; h < cells.length; h++) for (let s = 0; s < 4; s++) {
        const c = cells[h], q = s === 0 ? c + 1 : s === 1 ? c - 1 : s === 2 ? c + W : c - W;
        if (R[q] === i && !seen[q] && loose(q)) { seen[q] = 1; cells.push(q); }
      }
      if (cells.length * A >= LEAST) { const l = pockets.get(i); if (l) l.push(cells); else pockets.set(i, [cells]); }
    }
  }
  return watched.map((r) => {
    const i = r.i, mine = (pockets.get(i) ?? []).sort((p, q) => q.length - p.length);
    const lost = (mine[0]?.length ?? 0) * A, open = (reached[i] + off[i]) * A, now = reached[i] * A;
    let fault: Fault | null = lost && now < open * 0.6 && lost >= open * 0.3 ? 'blocked' : isPocket(lost, open) ? 'pocket' : null;
    const shut = reached[i] === empty[i] ? [] : r.doors.filter((d) => { const c = stepIn(plan, r, d, base); return c.length * A >= 0.6 && !c.some((k) => got[k]); });
    fault ??= shut.length ? 'approach' : null;
    return { room: i, empty: empty[i] * A, open, reached: now, lost, fault, shut, pockets: mine.filter((p, n) => (n === 0 && fault === 'blocked') || isPocket(p.length * A, open)) };
  });
}

interface Solid { it: Item; cells: Rect; cost: number;   sole: boolean }

const family = (k: string) => (/^(bed|twin_bed)$/.test(k) ? 'bed' : /^(toilet|stall)$/.test(k) ? 'toilet' : /^(reception|counter|serving_counter|bar_counter)$/.test(k) ? 'counter' : k);

function costOf(plan: Plan, r: PRoom | undefined, it: Item, copies: number, held: Set<Item>) {
  if (!r || held.has(it) || !opensUp(plan, r) || FIXED.has(it.kind) || it.parts || it.w * it.d > 12 || it.d > 5 || it.w > 6.5) return Infinity;
  if (it.kind === 'custom' && (!it.model || PEN.test(it.src ?? ''))) return Infinity;
  if (it.kind === 'bar_counter' && it.d > 3) return Infinity;
  const rank = DEAR.test(it.kind) ? (copies > 1 ? 4 : 10) : CHEAP.test(it.kind) ? 1 : 2.5;
  return Math.max(1, Math.round((3 + Math.min(14, it.w * it.d * 1.5)) * rank * (copies > 2 && !DEAR.test(it.kind) ? 0.7 : 1)));
}

export function openRooms(plan: Plan, base: Uint8Array, from: number[], got: Uint8Array, stamp: (plan: Plan) => void, held: Set<Item>): Uint8Array {
  if (!plan.items.some((it) => it.solid)) return got;
  const g = plan.grid, stuck = new Set<number>();
  const span = (it: Item): Rect => { const q = inset(foot(it), -PAD); return { x0: g.ci(q.x0), x1: g.ci(q.x1), z0: g.cj(q.z0), z1: g.cj(q.z1) }; };
  for (let pass = 0; pass < 5; pass++) {
    const faults = access(plan, base, got).filter((a) => a.fault && !stuck.has(a.room));
    if (!faults.length) break;
    const copies = new Map<string, number>(), key = (it: Item) => `${it.room}|${family(it.kind)}`;
    const solid = plan.items.filter((it) => it.solid);
    for (const it of solid) copies.set(key(it), (copies.get(key(it)) ?? 0) + 1);
    const all: Solid[] = solid.map((it) => { const n = copies.get(key(it))!; return { it, cells: span(it), cost: costOf(plan, plan.rooms[it.room], it, n, held), sole: n === 1 && DEAR.test(it.kind) }; });
    const gone = new Set<Item>();
    for (const a of faults) {
      const r = plan.rooms[a.room], box = inset(r.box, -2.5), i0 = g.ci(box.x0), i1 = g.ci(box.x1), j0 = g.cj(box.z0), j1 = g.cj(box.z1);
      const near = all.filter(({ cells: c }) => c.x0 <= i1 && c.x1 >= i0 && c.z0 <= j1 && c.z1 >= j0);
      const dire = a.reached < a.open * 0.25;
      const jobs: { start: number[]; stop: (k: number) => boolean; most: number }[] = a.pockets.map((start, n) => ({ start, stop: () => true, most: a.fault === 'blocked' && n === 0 ? Infinity : 6 }));
      for (const d of a.shut) {
        const cells = stepIn(plan, r, d, base), mid = rCenter(approach(d, r.i, d.gap + 2.4, 0.1, 2.4));
        const far = (k: number) => Math.hypot(g.cx(k) - mid[0], g.cz(k) - mid[1]);
        const target = cells.reduce((m, k) => (far(k) < far(m) ? k : m));
        jobs.push({ start: [target], stop: (k) => plan.cellRoom[k] === r.i && !cells.includes(k), most: 3 });
      }
      let fixed = false;
      const ways = new Ways(g, box, jobs.map((j) => j.start));
      for (const { it, cost, sole } of near) ways.add(inset(foot(it), -PAD), plan.block, sole && !dire ? Infinity : cost);
      for (const { start, stop, most } of jobs) {
        const path = ways.find(base, got, plan.block, start, stop);
        if (!path?.length) continue;
        const crosses = (s: Solid, m = 0) => path.some((k) => inRect(s.cells, k % g.w, Math.floor(k / g.w), m));
        const on = near.filter((s) => crosses(s));
        if (on.length > most) continue;
        for (const s of on) gone.add(s.it);
        const m = Math.ceil(0.4 / g.cell);
        for (const s of near) if (!gone.has(s.it) && s.cost < Infinity && CHEAP.test(s.it.kind) && (copies.get(key(s.it)) ?? 0) > 2 && crosses(s, m)) gone.add(s.it);
        fixed = true;
      }
      if (!fixed) stuck.add(a.room);
    }
    if (!gone.size) break;
    plan.items = without(plan.items, gone, held);
    for (let k = 0; k < plan.block.length; k++) if (plan.block[k] === 2) plan.block[k] = 0;
    stamp(plan);
    got = plan.flood(from);
  }
  return got;
}

function without(items: Item[], gone: Set<Item>, held: Set<Item>): Item[] {
  const rooms = new Set([...gone].map((it) => it.room)), here = new Map<number, Item[]>();
  for (const it of items) if (rooms.has(it.room)) { const l = here.get(it.room); if (l) l.push(it); else here.set(it.room, [it]); }
  for (const list of here.values()) for (const [lead, ...rest] of cluster(list)) {
    if (!gone.has(lead)) continue;
    const top = foot(lead);
    for (const it of [...rest, ...list.filter((q) => q.y > 0.3 && q.y <= Math.max(lead.h, 1.1) && q.h < 0.8 && inRect(top, q.x, q.z))]) if (!it.solid && !held.has(it) && it.kind !== 'rug') gone.add(it);
  }
  return items.filter((it) => !gone.has(it));
}
