
import type * as THREE from 'three/webgpu';
import { pacingOf } from '../../core/pipelines.ts';
import { aheadOf } from '../../core/prepare-ahead.ts';
import { choose, type Budget, type Candidate } from './budget.ts';
import { within } from './blur/near.ts';

export const ARRIVAL = {
  most: 5000,
  near: 120,
  heroes: 4,
  behind: 60,
  view: (55 * Math.PI) / 180,
  rank: -2e6,
  beside: 3,
  early: 20000,
  idle: 750,
};

interface Spot { at: readonly [number, number]; yaw?: number }
interface Trip { most: number; finish?: () => Promise<void>; stop?: () => void }
let trip: Trip | null = null;
let expect: ((s: Spot) => void) | null = null;

export function expectArrival(find: () => Spot) {
  if (!expect) return;
  try { expect(find()); } catch (e) { console.warn('[heroes]', e); }
}

export async function arriving<T>(go: () => Promise<T>, most = ARRIVAL.most): Promise<T> {
  const mine: Trip = (trip = { most });
  try {
    const out = await go();
    await mine.finish?.();
    return out;
  } finally { mine.stop?.(); if (trip === mine) trip = null; }
}

export interface Arriving extends Candidate {
  slots: { has(k: number): boolean };
  loading: { has(k: number): boolean };
  hidden: boolean;
  object: THREE.Object3D | null;
  group: THREE.Object3D;
  leaving: unknown;
}
interface Job<H> { h: H; k: number; rank: number }

export interface Drawing {
  paced(): boolean;
  frames(): number;
  drew(o: object): boolean;
  waited(o: object): boolean;
  compile(roots: THREE.Object3D[]): { finished: Promise<void>; stop(): void } | null;
}

export function drawingOf(r: THREE.WebGPURenderer): Drawing {
  return {
    paced: () => !!pacingOf(r)?.pacing,
    frames: () => pacingOf(r)?.frames ?? 0,
    drew: (o) => !!pacingOf(r)?.drew(o),
    waited: (o) => !!pacingOf(r)?.waited(o),
    compile: (roots) => aheadOf(r)?.need({ roots, passes: ['view'] }) ?? null,
  };
}

export interface Host<H extends Arriving> {
  live: readonly H[];
  budget: Budget;
  on(): boolean;
  yaw(): number;
  load(h: H, k: number, rank: number): Promise<void>;
  proxy(h: H): Promise<void> | undefined;
  show(h: H): void;
  pump(): void;
  drawing: Drawing;
}

const coarsest = (h: Candidate) => { for (let k = h.levels.length - 1; k >= 0; k--) if (!h.broken.has(k)) return k; return -1; };
const SIN = Math.sin(ARRIVAL.view), COS = Math.cos(ARRIVAL.view);

export function inView(h: Candidate, x: number, z: number, yaw: number) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), dx = h.x - x, dz = h.z - z;
  return Math.abs(dx * fz - dz * fx) * COS - (dx * fx + dz * fz) * SIN <= h.radius;
}

export function pick<H extends Candidate & { hidden: boolean }>(live: readonly H[], x: number, z: number, yaw: number): H[] {
  const cost = (h: H) => h.d + (inView(h, x, z, yaw) ? 0 : ARRIVAL.behind);
  return live.filter((h) => h.want >= 0 && h.d <= ARRIVAL.near && !h.hidden && h.want < coarsest(h))
    .sort((p, q) => cost(p) - cost(q)).slice(0, ARRIVAL.heroes);
}

const nap = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Landing<H> { chosen: H[]; each: Promise<void>[]; ready: number; over: boolean; jobs: { stop(): void }[] }

export class Arrival<H extends Arriving> {
  private host: Host<H> | null;
  private lead = new Map<H, number>();
  private soon = new Map<H, number>();
  private until = 0;
  private sharing = false;
  private now: Landing<H> | null = null;
  last = { heroes: 0, ready: 0, ms: 0 };

  constructor(host: Host<H> | null = null) {
    this.host = host;
    expect = host && ((s) => this.begin(host, s));
  }

  holds(h: H, k: number) { return this.soon.size > 0 && this.soon.get(h) === k && performance.now() < this.until; }

  private goal(h: H) { return this.soon.size && performance.now() < this.until ? this.soon.get(h) : h.want; }

  private begin(host: Host<H>, { at: [x, z], yaw }: Spot) {
    if (!host.on()) return;
    const copies = host.live.map((h) => ({ h, x: h.x, z: h.z, radius: h.radius, priority: h.priority, levels: h.levels, broken: h.broken, d: h.d, want: h.want, shown: h.shown, owed: h.owed, hidden: false }));
    const chosen = pick(choose(copies, x, z, host.budget), x, z, yaw ?? host.yaw());
    this.soon = new Map(chosen.map((c) => [c.h, c.want]));
    this.lead = new Map(chosen.map((c, i) => [c.h, i]));
    this.until = performance.now() + ARRIVAL.early;
    for (const c of chosen) void host.load(c.h, c.want, ARRIVAL.rank);
    host.pump();
  }

  order(queue: Job<H>[]) {
    if (!this.lead.size) return;
    const mine = queue.filter((j) => this.lead.has(j.h) && j.k === this.goal(j.h)).sort((p, q) => this.lead.get(p.h)! - this.lead.get(q.h)!);
    if (!mine.length) return;
    let room = Infinity;
    if (this.beside()) {
      room = ARRIVAL.beside;
      for (const h of this.lead.keys()) { const k = this.goal(h); if (k !== undefined && h.loading.has(k) && !mine.some((j) => j.h === h)) room--; }
    }
    for (const j of mine) j.rank = (room-- > 0 ? ARRIVAL.rank : -1) + this.lead.get(j.h)! / 10;
  }

  private beside() { return this.sharing || (this.soon.size > 0 && performance.now() < this.until); }

  extra(rank: number) { return rank < ARRIVAL.rank + 100 && this.beside() ? ARRIVAL.beside : 0; }

  around(settle: (x: number, z: number) => Promise<void>) {
    return (x: number, z: number) => {
      const usual = settle(x, z);
      if (trip && this.host?.on()) try { this.land(this.host, trip, usual, x, z); } catch (e) { console.warn('[heroes]', e); }
      return usual;
    };
  }

  private end(l: Landing<H> | null) {
    if (!l) return;
    l.over = true;
    for (const j of l.jobs) j.stop();
  }

  private land(host: Host<H>, t: Trip, usual: Promise<void>, x: number, z: number) {
    this.end(this.now);
    this.soon.clear();
    const chosen = pick(host.live, x, z, host.yaw());
    const l: Landing<H> = (this.now = { chosen, each: [], ready: 0, over: false, jobs: [] });
    this.lead = new Map(chosen.map((h, i) => [h, i]));
    this.sharing = true;
    const loads = chosen.map((h) => host.load(h, h.want, h.d));
    host.pump();
    const done = () => { if (this.now === l) { this.sharing = false; host.pump(); } };
    usual.then(done, done);
    l.each = chosen.map((h, i) => this.one(host, h, loads[i], l).then(() => { l.ready++; }, (e) => { l.ready++; console.warn('[heroes]', e); }));
    t.finish = async () => {
      const t0 = performance.now();
      if (l.ready < chosen.length) await within(l.each, t.most);
      for (const h of chosen) host.show(h);
      this.last = { heroes: chosen.length, ready: l.ready, ms: Math.round(performance.now() - t0) };
    };
    t.stop = () => this.end(l);
  }

  private async one(host: Host<H>, h: H, load: Promise<void>, l: Landing<H>) {
    await Promise.all([load, host.proxy(h)]);
    if (l.over) return;
    host.show(h);
    const o = h.object, d = host.drawing;
    if (!o || h.shown > h.want || !d.paced()) return;
    if (!h.leaving && o.children.every((m) => d.drew(m))) return;
    const job = d.compile([h.group]);
    if (job) l.jobs.push(job);
    const from = d.frames();
    let  seen = from, at = performance.now(), compiled = !job;
    void job?.finished.then(() => { compiled = true; });
    while (!l.over) {
      await nap(30);
      if (!d.paced()) return;
      const f = d.frames(), now = performance.now();
      if (f !== seen) { seen = f; at = now; } else if (now - at > ARRIVAL.idle) return;
      if (compiled && f >= from + 2 && !h.leaving && !o.children.some((m) => d.waited(m))) return;
    }
  }
}
