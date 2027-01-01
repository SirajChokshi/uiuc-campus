

import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { FloorInfo } from '../api.ts';
import type { Npc, Stair } from '../furnish.ts';
import { inRect, inset, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Exit, Plan } from '../plan.ts';
import { firstOf, fixesOn } from '../hillclimb/walkin-rest.ts';
import { clearWells, cutOf, fitWell } from './sidegrade-fit.ts';
import { depthOf, guarded, keepBevels, keepWells, levelAt, wellAt, wellOf, wellsOf, type Bevel, type Well } from './sidegrade-well.ts';

const UNFIT = new Set(['reserved', 'stairs', 'elevator', 'pool', 'garage', 'stage']);
const PRIVATE = new Set(['dorm', 'bedroom', 'apartment', 'living', 'storage', 'mechanical', 'kitchen', 'kitchen_pro', 'locker']);

export interface Opts {
  stairs?: Stair[]; npcs?: Npc[]; ways?: { spot: XZ; exit?: Exit }[]; keep?: XZ[];
  widths?: Map<Exit, number>;
  keeps?: () => boolean;
}

export function sinkEntries(plan: Plan, drops: Map<Exit, number>, o: Opts = {}): Well[] {
  const steps = sinking(plan, drops, o);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

export function* sinking(plan: Plan, drops: Map<Exit, number>, o: Opts = {}, left?: Map<Exit, string>): Generator<void, Well[]> {
  const wells: Well[] = [], stairs = o.stairs ?? [], avoid = [...(o.ways ?? []).filter((w) => !w.exit).map((w) => w.spot), ...(o.keep ?? [])];
  const order = [...drops].sort(([a, m], [b, n]) => +!!b.out.main - +!!a.out.main || Math.abs(n) - Math.abs(m));
    const g = plan.grid;
  const cellsOf = (legs: Rect[], pad: number) => {
    const out: number[] = [];
    for (const l of legs) { const r = inset(l, -pad); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  };
  const taken: number[] = [];
  const joins = (legs: Rect[], top: XZ) => {
    const cells = [...taken, ...cellsOf(legs, 0.3)], was = cells.map((k) => plan.block[k]);
    for (const k of cells) plan.block[k] = 1;
    const start = plan.nearest(top[0], top[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]);
    let ok = start >= 0;
    if (ok) {
      const starts = [...wells.map((w) => w.top), top].map((p) => plan.nearest(p[0], p[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]));
      const mine = plan.flood([start]);
      const rest = plan.starts().filter((k) => plan.free(k));
      const all = plan.flood([...rest, ...starts]);
      const before = new Int32Array(plan.rooms.length), after = new Int32Array(plan.rooms.length);
      let lost = 0, got = 0;
      for (let k = 0; k < g.n; k++) {
        if (!plan.reach[k] || plan.block[k]) continue;
        before[plan.cellRoom[k]]++;
        if (all[k]) after[plan.cellRoom[k]]++; else lost++;
        if (mine[k]) got++;
      }
      ok = lost * g.cell * g.cell < 6 && got * g.cell * g.cell > 4;
      for (let i = 0; ok && i < before.length; i++) if (before[i] && after[i] < before[i] * 0.8) ok = false;
      const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.0, (q) => !!plan.reach[q]); return k < 0 || !!all[k]; };
      if (ok) ok = plan.links.every((l) => held(l.spot)) && avoid.every(held);
      if (ok) for (const e of plan.exits) {
        if (wells.some((w) => w.exit === e)) continue;
        const p: XZ = [e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8];
        if (legs.some((l) => inRect(l, p[0], p[1]))) continue;
        if (!held(p)) { ok = false; break; }
      }
      if (ok && rest.length && !rest.some((k) => mine[k]) && !plan.wings.length) ok = false;
    }
    for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i];
    return ok;
  };

  for (const [e, drop] of order) {
    const r = plan.rooms[e.door.a];
    const no = (why: string) => { left?.set(e, why); };
    if (!r || !r.reached) { no('room not reached'); continue; }
    const more = fixesOn(plan);
    let w: Well | string = UNFIT.has(r.kind) || r.faces || r.src.home ? `room is ${r.kind}` : (o.ways ?? []).some((w) => w.exit === e) ? 'way to another building' : fitWell(plan, e, drop, stairs, avoid, wells, joins, o.widths?.get(e));
    if (typeof w === 'string' && more.length) { const why = w; w = firstOf(more, (f) => f.well?.({ plan, exit: e, drop, width: o.widths?.get(e) ?? e.door.w, why, others: wells, avoid, joins })) ?? why; }
    if (typeof w === 'string') no(w);
    else {
      const on = e.land && plan.rooms[plan.cellRoom[g.idx(e.land[0], e.land[1])]];
      if (on && on !== r && isCirculation(on.kind) && (PRIVATE.has(r.kind) || r.src.unit)) w.lands = false;
      wells.push(w); taken.push(...cellsOf(w.legs, 0.3));
    }
    yield;
  }
  if (!wells.length) return wells;
  const undo = snapshot(plan, o.npcs);
  settle(plan, wells, o);
  if (!o.keeps || o.keeps()) return wells;
  undo();
  const kept: Well[] = [];
  for (const w of wells) {
    yield;
    settle(plan, [...kept, w], o);
    const ok = o.keeps();
    undo();
    if (ok) kept.push(w); else left?.set(w.exit, 'would shut a door');
  }
  if (kept.length) settle(plan, kept, o);
  return kept;
}

function snapshot(plan: Plan, npcs?: Npc[]) {
  const items = plan.items, block = plan.block.slice(), reach = plan.reach, folk = npcs?.slice() ?? [];
  const exits = plan.exits.map((e) => ({ e, spot: e.spot, land: e.land, look: e.look })), spots = plan.rooms.map((r) => r.spot);
  return () => {
    keepWells(plan, []);
    plan.items = items; plan.block.set(block); plan.reach = reach;
    npcs?.splice(0, npcs.length, ...folk);
    for (const { e, spot, land, look } of exits) { e.spot = spot; if (land) e.land = land; if (look) e.look = look; }
    plan.rooms.forEach((r, i) => { r.spot = spots[i]; });
  };
}

function settle(plan: Plan, wells: Well[], o: Opts) {
  const g = plan.grid;
  keepWells(plan, wells);
  const gone = clearWells(plan);
  const off = (p: XZ | undefined, w: Well) => !!p && w.legs.some((l) => inRect(l, p[0], p[1], 0.4));
  for (const w of wells) {
    const e = w.exit;
    if (w.lands) { e.spot = w.stand; delete e.land; delete e.look; }
    else if (off(e.spot, w) || off(e.land, w)) {
      const k = plan.nearest(w.top[0], w.top[1], 2.5, (q) => plan.free(q) && !!plan.reach[q] && !wellAt(plan, g.cx(q), g.cz(q), 0.4));
      const to = k >= 0 ? plan.pt(k) : w.top;
      if (off(e.spot, w)) e.spot = to;
      if (off(e.land, w)) e.land = to;
    }
    const r = plan.rooms[w.room];
    if (wellAt(plan, r.spot[0], r.spot[1], 0.5)) {
      const k = plan.nearest(r.spot[0], r.spot[1], 30, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q] && !wellAt(plan, g.cx(q), g.cz(q), 0.8));
      if (k >= 0) r.spot = plan.pt(k);
    }
  }
  if (o.npcs) {
    const stay = o.npcs.filter((n) => !wellAt(plan, n.x, n.z, 0.6) && !wells.some((w) => guarded(w) && Math.hypot(w.top[0] - n.x, w.top[1] - n.z) < 1.2) && !(n.role === 'sit' && [...gone].some((it) => Math.hypot(it.x - n.x, it.z - n.z) < 0.3)));
    o.npcs.splice(0, o.npcs.length, ...stay);
  }
}

export function addWells(plan: Plan, wells: Well[], o: Opts = {}) { if (wells.length) settle(plan, [...wellsOf(plan), ...wells], o); }

export function bevelEntries(plan: Plan, ups: Map<Exit, number>) {
  const list: Bevel[] = [];
  for (const [exit, up] of ups) { const cut = cutOf(exit); if (cut && up > 0) list.push({ exit, cut, up }); }
  keepBevels(plan, list);
}

export const arrivalY = (l: { plan: Plan; y: number }, p: XZ) => l.y + levelAt(l.plan, p[0], p[1]);

export function arriveLow<S extends { at: XZ; y: number; yaw: number }>(l: { plan: Plan; y: number }, e: Exit, s: S, turned: boolean): S {
  const w = wellOf(l.plan, e);
  if (!w?.lands) return s;
  return { ...s, at: l.plan.frame.toWorld(w.stand[0], w.stand[1]), y: l.y - w.drop, yaw: turned ? s.yaw : yawFromDir(w.face[0], w.face[1]) + l.plan.frame.angle };
}

export function sinkInfo(l: { plan: Plan; info: FloorInfo }) {
  const d = depthOf(l.plan);
  if (d) l.info.sunk = d;
}
