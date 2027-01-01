import type { Road } from '../core/data.ts';
import { outDir, type Edge, type GNode, type Graph } from '../modules/world/graph.ts';
import type { Controller, Light, Signals, WalkLight } from '../modules/world/signals.ts';

export const RED = 1, YELLOW = 2, GREEN = 4, WALK = 8, STOP = 16, LEFT = 32, RIGHT = 64;
const TRAFFIC = RED | YELLOW | GREEN, CROSSING = WALK | STOP, BEACON = LEFT | RIGHT;

export type Drive =
  | { node: string; road: string; at: [number, number]; phase: number }
  | { flash: number; hz: number }
  | { beacon: [number, number, number, number, number, number] };
export interface Table { version: number; drives: Drive[]; heads: [number, number, number, number, number][] }

export interface Head { x: number; y: number; z: number; yaw: number; lamps: number; readonly gone: boolean; readonly alive: boolean; show(mask: number): void }
export interface Asked { signal(node: string, road: Road): Light; walkSignal?(node: string, road: Road): WalkLight }
export interface Crowd { player?: { mode: string; dead?: boolean; position: { x: number; z: number } }; pedestrians?: { near(x: number, z: number, r: number): { state: string; position: { x: number; z: number } }[] } }

type Source =
  | { kind: 'signal'; node: string; road: Road; mask: number; wants: number }
  | { kind: 'flash'; bit: number; hz: number; mask: number }
  | { kind: 'beacon'; x: number; z: number; dx: number; dz: number; w: number; hw: number; until: number; mask: number };

const NEAR = 0.75, TURN = 0.35;
const REACH = 70;
const LINGER = 8;
const cell = (x: number, z: number) => (Math.floor(x / 4) + 4096) * 8192 + Math.floor(z / 4) + 4096;

export function lampsFor(light: Light, walk: WalkLight, t: number) {
  const blink = Math.floor(t * 1.5) % 2 === 0;
  return (light === 'red' ? RED : light === 'yellow' ? YELLOW : light === 'green' ? GREEN : 0) | (walk === 'walk' ? WALK : walk === 'stop' || (walk === 'flash' && blink) ? STOP : 0);
}

function asker(sig: Signals, g: Graph, c: Controller, k: number): { node: string; road: Road } | null {
  for (const [e, ph] of c.phase) {
    if (ph !== k) continue;
    for (const n of [e.a, e.b]) {
      if (!c.nodes.has(n)) continue;
      const f = sig.find(n.id, e.road);
      if (f && f[0] === c && f[1] === k && g.byId.has(n.id)) return { node: n.id, road: e.road };
    }
  }
  return null;
}

const nearest = (sig: Signals, x: number, z: number, r: number) => {
  let best: Controller | null = null, bd = r;
  for (const c of sig.list) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
  return best;
};

export function guess(sig: Signals, x: number, z: number, yaw: number, lamps: number): [Controller, number] | null {
  const c = nearest(sig, x, z, REACH);
  if (!c) return null;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), walk = !(lamps & TRAFFIC);
  let best: number | null = null, bc = Infinity;
  for (const [e, k] of c.phase) {
    const n: GNode = c.nodes.has(e.a) ? e.a : e.b, [dx, dz] = outDir(e, n, 15);
    const along = (x - n.x) * dx + (z - n.z) * dz, off = Math.abs((z - n.z) * dx - (x - n.x) * dz), dot = fx * dx + fz * dz;
    const cost = walk ? Math.abs(dot) * 20 + Math.abs(off - e.hw) + Math.max(0, -along) * 2 + Math.max(0, along - 30) : (1 - dot) * 40 + Math.hypot(x - n.x, z - n.z) * 0.2;
    if (cost < bc) { bc = cost; best = k; }
  }
  return best === null ? null : [c, best];
}

export class Heads {
  stats = { recorded: 0, guessed: 0, lost: 0, live: 0 };
  private grid = new Map<number, Table['heads']>();
  private made: (Source | null | undefined)[];
  private shared = new Map<string, Source>();
  private live: { h: Head; s: Source }[] = [];
  private used = new Set<Source>();
  private look = 0;
  private table: Table; private sig: Signals; private g: Graph; private world: Asked;

  constructor(table: Table | null, g: Graph, sig: Signals, world: Asked) {
    this.table = table?.version === 1 ? table : { version: 1, drives: [], heads: [] };
    this.g = g; this.sig = sig; this.world = world;
    this.made = new Array(this.table.drives.length);
    for (const h of this.table.heads) { const k = cell(h[0], h[2]), l = this.grid.get(k); if (l) l.push(h); else this.grid.set(k, [h]); }
  }

  private signal(c: Controller, k: number, node?: string, road?: Road): Source | null {
    const id = `${c.i}:${k}`;
    let s = this.shared.get(id);
    if (s) return s;
    const a = node !== undefined && road ? { node, road } : asker(this.sig, this.g, c, k);
    if (!a) return null;
    this.shared.set(id, (s = { kind: 'signal', ...a, mask: 0, wants: 0 }));
    return s;
  }

  private source(i: number): Source | null {
    const had = this.made[i];
    if (had !== undefined) return had;
    const d = this.table.drives[i];
    let s: Source | null = null;
    if (d && 'flash' in d) s = { kind: 'flash', bit: d.flash >= 0 ? 1 << d.flash : 0, hz: d.hz || 1, mask: 0 };
    else if (d && 'beacon' in d) { const [x, z, dx, dz, w, hw] = d.beacon; s = { kind: 'beacon', x, z, dx, dz, w, hw, until: -1, mask: 0 }; }
    else if (d) {
      const road = this.g.byRoad.get(d.road)?.[0]?.road, f = road && this.sig.find(d.node, road);
      if (f && f[1] >= 0) s = this.signal(f[0], f[1], d.node, road);
      else {
        const c = nearest(this.sig, d.at[0], d.at[1], 15);
        if (c && [...c.phase.values()].includes(d.phase)) s = this.signal(c, d.phase);
      }
    }
    return (this.made[i] = s);
  }

  private find(h: Head): Source | null {
    let best: Source | null = null, bd = NEAR;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const r of this.grid.get(cell(h.x + a * 4, h.z + b * 4)) ?? []) {
      const turn = Math.abs(Math.atan2(Math.sin(r[3] - h.yaw), Math.cos(r[3] - h.yaw)));
      const d = Math.hypot(r[0] - h.x, r[2] - h.z) + Math.max(0, Math.abs(r[1] - h.y) - 1) + turn * 0.5;
      if (turn > TURN || d >= bd) continue;
      const s = this.source(r[4]);
      if (!s || (s.kind === 'beacon') !== !!(h.lamps & BEACON)) continue;
      bd = d; best = s;
    }
    return best;
  }

  private infer(h: Head): Source | null {
    if (h.lamps & BEACON) {
      const hit = this.g.near(h.x, h.z, 20, (e: Edge) => e.cls === 'drive')[0];
      return hit ? { kind: 'beacon', x: hit.x, z: hit.z, dx: hit.dx, dz: hit.dz, w: 3, hw: hit.e.hw, until: -1, mask: 0 } : null;
    }
    const f = guess(this.sig, h.x, h.z, h.yaw, h.lamps);
    return f && this.signal(f[0], f[1]);
  }

  add(h: Head, t: number) {
    let s = this.find(h);
    if (s) this.stats.recorded++;
    else if ((s = this.infer(h))) this.stats.guessed++;
    else { this.stats.lost++; h.show(0); return; }
    if (s.kind === 'signal') s.wants |= h.lamps;
    this.live.push({ h, s }); this.stats.live = this.live.length;
    this.read(s, t);
    h.show(h.gone ? 0 : s.mask);
  }

  private read(s: Source, t: number) {
    switch (s.kind) {
      case 'signal':
        s.mask = lampsFor(s.wants & TRAFFIC ? this.world.signal(s.node, s.road) : 'none', s.wants & CROSSING ? this.world.walkSignal?.(s.node, s.road) ?? 'none' : 'none', t);
        return;
      case 'flash': s.mask = Math.floor(t * 2 * s.hz) % 2 === 0 ? s.bit : 0; return;
      case 'beacon': s.mask = t < s.until ? (Math.floor(t * 2.5) % 2 ? LEFT : RIGHT) : 0; return;
      default: { const never: never = s; return never; }
    }
  }

  private sense(s: Extract<Source, { kind: 'beacon' }>, t: number, { player, pedestrians }: Crowd) {
    if (!player || Math.hypot(s.x - player.position.x, s.z - player.position.z) > 250) return;
    const on = (q: { x: number; z: number }) => Math.abs((q.x - s.x) * s.dx + (q.z - s.z) * s.dz) < s.w / 2 + 0.5 && Math.abs((q.z - s.z) * s.dx - (q.x - s.x) * s.dz) < s.hw + 2.5;
    if ((player.mode === 'foot' && !player.dead && on(player.position)) || pedestrians?.near(s.x, s.z, s.hw + 4).some((q) => /cross|wait|walk/.test(q.state) && on(q.position))) s.until = t + LINGER;
  }

  update(dt: number, t: number, crowd: Crowd) {
    const look = (this.look -= dt) <= 0;
    if (look) this.look = 0.5;
    this.used.clear();
    let n = 0;
    for (const e of this.live) {
      if (!e.h.alive) continue;
      this.live[n++] = e;
      if (!this.used.has(e.s)) {
        this.used.add(e.s);
        if (look && e.s.kind === 'beacon') this.sense(e.s, t, crowd);
        this.read(e.s, t);
      }
      e.h.show(e.h.gone ? 0 : e.s.mask);
    }
    this.live.length = n;
    this.stats.live = n;
  }

  list() {
    return this.live.filter((e) => e.h.alive).map(({ h, s }) => ({ x: h.x, y: h.y, z: h.z, yaw: h.yaw, lamps: h.lamps, gone: h.gone, shown: h.gone ? 0 : s.mask, kind: s.kind, ...(s.kind === 'signal' && { node: s.node, road: s.road.id }) }));
  }
}
