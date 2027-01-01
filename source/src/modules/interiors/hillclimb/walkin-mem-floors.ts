
import * as THREE from 'three/webgpu';
import { Trickle, type Pace } from '../../../core/early-trickle.ts';
import { yawForward } from '../../../core/geo.ts';
import { pacingOf } from '../../../core/pipelines.ts';
import { aheadOf, rankOf, type Preparation, type Preparer } from '../../../core/prepare-ahead.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { Rehearsal } from '../../render/hillclimb/walkin-portal-rehearse.ts';
import type { Load } from '../hero.ts';
import { draws } from '../hero-parts-plan.ts';
import { levelOf, type HeroLevel, type HeroSpec, type Place } from '../hero-spec.ts';
import { elevatorsOf } from '../int-interiors/elevator-ride.ts';

type Any = any;

export const STAIR_MB: Record<Quality, number> = { low: 16, medium: 32, high: 64, ultra: 96 };
export const NEAR = 4, GONE = 8;
const EVERY = 0.2;
const SETTLE = 1;
const RIDE = 2;
const PACE: Pace = { rest: 4, least: 30, most: 300 };

export interface Bound { level: number; at: THREE.Vector3; look: THREE.Vector3; sure: boolean }

export interface Ride { phase: string; to: { s: { level: number; x: number; y: number; z: number; ox: number; oz: number } } }

function off(x: number, z: number, a: readonly number[], b: readonly number[]) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

const facing = (yaw: number) => { const [x, z] = yawForward(yaw); return new THREE.Vector3(x, 0, z); };

export function boundFor(spec: HeroSpec, here: HeroLevel, p: { x: number; y: number; z: number }, was: number | null = null, fresh: (level: number) => boolean = () => true, ride: Ride | null = elevatorsOf(spec)?.ride ?? null): Bound | null {
  if (ride && (ride.phase === 'closing' || ride.phase === 'riding')) {
    const s = ride.to.s;
    return { level: s.level, at: new THREE.Vector3(s.x, s.y + 1.6, s.z), look: new THREE.Vector3(s.ox, 0, s.oz), sure: true };
  }
  let best: Bound | null = null, least = Infinity;
  for (const k of spec.stairs) {
    const [from, to]: [Place, Place] = k.at.level === here.level ? [k.at, k.to] : [k.to, k.at];
    if (from.level !== here.level || to.level === here.level) continue;
    const l = levelOf(spec, to.level);
    if (!l || draws(spec, here, l)) continue;
    if (p.y < Math.min(from.y, to.y) - 1 || p.y > Math.max(from.y, to.y) + 1) continue;
    const d = off(p.x, p.z, from.at, to.at);
    if (d > (to.level === was ? GONE : NEAR)) continue;
    const climb = to.y !== from.y ? (p.y - from.y) / (to.y - from.y) : 0;
    const rank = d - (climb > 0.15 ? 20 : 0) + (fresh(to.level) ? 0 : 10) - (to.level === was ? 2 : 0);
    if (rank >= least) continue;
    least = rank;
    const look = new THREE.Vector3(to.at[0] - from.at[0], 0, to.at[1] - from.at[1]);
    best = { level: to.level, at: new THREE.Vector3(to.at[0], to.y + 1.6, to.at[1]), look: look.lengthSq() > 0.01 ? look.normalize() : facing(to.yaw), sure: false };
  }
  return best;
}

export function meshesUnder(level: THREE.Object3D, skip?: (m: THREE.Mesh) => boolean): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry?.attributes.position && !skip?.(m)) out.push(m);
    for (const c of o.children) if (c.visible) walk(c);
  };
  for (const c of level.children) if (c.visible) walk(c);
  return out;
}

export interface Sender { readonly over: boolean; readonly sent: number; stop(): void }

class Sending implements Sender {
  sent = 0;
  private run: Rehearsal; private unhook: () => void;
  constructor(ctx: Ctx, root: THREE.Object3D, level: THREE.Object3D, list: THREE.Mesh[], sure: boolean, most: number) {
    const r: Any = ctx.renderer, { scene, camera } = ctx;
    this.run = sure ? new Rehearsal(r, scene, camera, root, list) : new Rehearsal(r, scene, camera, root, []);
    if (sure) this.run.due = RIDE; else { this.run.entered(0); this.run.more(list, level); }
    const before = r._renderObjects;
    let on = true;
    const hook = (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) => {
      if (on && s === scene && cam === camera && pass === null && items.length && !s.overrideMaterial && r._precompilationState == null && !r._currentRenderBundle && r._currentRenderObjectFunction === r.renderObject && items === r._renderLists.get(s, cam, r.lighting).opaque) {
        if (level.visible || this.sent >= most) this.stop();
        else {
          const rc = r._currentRenderContext, mem = r.info?.memory, was = mem?.total ?? 0;
          this.run.step(lights, items[0].clippingContext ?? rc?.clippingContext ?? null);
          if (mem) this.sent += Math.max(0, mem.total - was);
          if (this.run.over) this.stop();
        }
      }
      return before.call(r, items, cam, s, lights, pass);
    };
    r._renderObjects = hook;
    this.unhook = () => { on = false; if (r._renderObjects === hook) r._renderObjects = before; };
  }
  get over() { return this.run.over; }
  stop() { this.unhook(); this.run.release(); }
}

export interface Means {
  ahead: Pick<Preparer, 'prepare'> | null;
  drew(o: object): boolean;
  busy(): boolean;
  send(root: THREE.Object3D, level: THREE.Object3D, list: THREE.Mesh[], sure: boolean, most: number): Sender | null;
  now(): number;
  ride?(spec: HeroSpec): Ride | null;
}

function meansOf(ctx: Ctx): Means {
  const r = ctx.renderer, pace = pacingOf(r) as (ReturnType<typeof pacingOf> & { backlog?: number }) | undefined;
  return {
    ahead: aheadOf(r),
    drew: (o) => !!pace?.drew(o),
    busy: () => (pace?.backlog ?? 0) > 0,
    send: (root, level, list, sure, most) => (Rehearsal.needed(r) ? new Sending(ctx, root, level, list, sure, most) : null),
    now: () => performance.now(),
  };
}

type Model = Pick<Load, 'group' | 'nodes' | 'parts'>;

export class Floors {
  readonly stats = { built: 0, compiled: 0, sent: 0 };
  private ctx: Ctx; private spec: HeroSpec; private load: Model; private M: Means;
  private most: number;
  private offered = new WeakSet<object>();
  private jobs: { level: THREE.Object3D; t: Trickle; list: THREE.Mesh[] }[] = [];
  private spent = new Map<number, number>();
  private known = new Set<number>();
  private going: { to: Bound; key: string; send: Sender[]; job: Preparation | null } | null = null;
  private key = ''; private came = ''; private wait = SETTLE; private look = 0;

  constructor(ctx: Ctx, spec: HeroSpec, load: Model, means: Means = meansOf(ctx)) {
    this.ctx = ctx; this.spec = spec; this.load = load; this.M = means;
    this.most = (STAIR_MB[ctx.config?.quality] ?? STAIR_MB.high) * 1048576;
  }

  private state() {
    let k = '';
    for (const o of this.load.parts?.here ?? []) k += o.visible ? '1' : '0';
    k += '|';
    for (const [i, n] of this.load.nodes) { k += n.visible ? '1' : '0'; if (n.visible) this.known.add(i); }
    return k;
  }

  update(dt: number, here: HeroLevel | undefined, hold = false) {
    if (!here) return;
    const key = this.state();
    if ((this.wait -= dt) <= 0 && key !== this.key) { this.key = key; this.offer(here); }
    if ((this.look -= dt) <= 0 || (this.going && this.going.key !== key)) { this.look = EVERY; this.follow(here, key); }
    if (!this.jobs.length) return;
    const now = this.M.now(), wait = hold || !!this.going?.send.some((s) => !s.over) || this.M.busy();
    this.settle();
    let first = true;
    for (const j of this.jobs) {
      j.t.update(now, wait || !first, PACE);
      first = false;
    }
  }

  private settle() {
    this.jobs = this.jobs.filter((j) => {
      if (!j.t.over) return true;
      this.stats.built += j.t.job.stats.built; this.stats.compiled += j.t.job.stats.compiled;
      return false;
    });
  }

  private offer(here: HeroLevel) {
    const came = this.key.split('|')[0], left = [...this.came].some((c, i) => c === '1' && came[i] !== '1');
    this.came = came;
    for (const j of this.jobs) if (!j.t.over && (left || j.level.visible)) {
      for (const m of j.list) this.offered.delete(m);
      j.t.stop();
    }
    this.settle();
    const ahead = this.M.ahead;
    if (!ahead) return;
    const p = this.ctx.services.player.position, ways = this.ways(here, p);
    const levels = [...this.load.nodes].filter(([, n]) => !n.visible).sort((a, b) => (ways.get(a[0])?.d ?? 1e6) - (ways.get(b[0])?.d ?? 1e6));
    for (const [n, node] of levels) {
      const list = meshesUnder(node, (m) => this.offered.has(m) || this.M.drew(m));
      if (!list.length) continue;
      for (const m of list) this.offered.add(m);
      const to = ways.get(n)?.to, l = levelOf(this.spec, n);
      const eye = to ? new THREE.Vector3(to.at[0], to.y + 1.6, to.at[1]) : new THREE.Vector3(p.x, (l?.y ?? p.y) + 1.6, p.z);
      this.jobs.push({ level: node, list, t: new Trickle(ahead, { roots: list, passes: ['view'], eye }) });
    }
  }

  private ways(here: HeroLevel, p: { x: number; z: number }) {
    const out = new Map<number, { d: number; to: Place }>();
    const add = (from: Place, to: Place) => {
      if (from.level !== here.level) return;
      const d = Math.hypot(from.at[0] - p.x, from.at[1] - p.z);
      if (d < (out.get(to.level)?.d ?? Infinity)) out.set(to.level, { d, to });
    };
    for (const k of this.spec.stairs) { add(k.at, k.to); add(k.to, k.at); }
    for (const k of this.spec.hops) if (!k.leave) add(k.at, k.to);
    return out;
  }

  private owes(n: number) {
    const node = this.load.nodes.get(n);
    return !!node && !node.visible && !this.known.has(n);
  }

  private follow(here: HeroLevel, key: string) {
    const g = this.going, to = boundFor(this.spec, here, this.ctx.services.player.position, g?.to.level ?? null, (n) => this.owes(n), this.M.ride?.(this.spec));
    if (g && to && g.to.level === to.level && g.to.sure === to.sure) {
      if (g.key !== key) { g.key = key; this.start(g); }
      return;
    }
    this.halt();
    if (!to) return;
    const next = (this.going = { to, key, send: [] as Sender[], job: null as Preparation | null });
    this.start(next);
  }

  private start(g: NonNullable<Floors['going']>) {
    const l = levelOf(this.spec, g.to.level);
    if (!l) return;
    this.bank(g);
    const nodes = this.spec.levels.filter((q) => draws(this.spec, l, q)).map((q) => this.load.nodes.get(q.level)).filter((n): n is THREE.Object3D => !!n && !n.visible);
    const lists = nodes.map((n) => {
      n.updateWorldMatrix(true, true);
      const rank = new Map(meshesUnder(n, (m) => this.M.drew(m)).map((m) => [m, rankOf(m, g.to.at, g.to.look)] as const));
      return { n, list: [...rank.keys()].sort((a, b) => rank.get(a)! - rank.get(b)!) };
    }).filter((q) => q.list.length);
    if (!lists.length) return;
    this.drop(g);
    g.job = this.M.ahead?.prepare({ roots: lists.flatMap((q) => q.list), passes: ['view'], eye: g.to.at, look: g.to.look, seconds: RIDE }) ?? null;
    const most = g.to.sure ? Infinity : (this.most - (this.spent.get(g.to.level) ?? 0)) / lists.length;
    if (most <= 0) return;
    for (const { n, list } of lists) { const s = this.M.send(this.load.group, n, list, g.to.sure, most); if (s) g.send.push(s); }
  }

  private halt() {
    const g = this.going;
    if (!g) return;
    this.going = null;
    this.bank(g); this.drop(g);
  }
  private bank(g: NonNullable<Floors['going']>) {
    for (const s of g.send) {
      s.stop(); this.stats.sent += s.sent;
      if (!g.to.sure) { this.spent.set(g.to.level, (this.spent.get(g.to.level) ?? 0) + s.sent); if (this.spent.get(g.to.level)! >= this.most * 0.9) this.known.add(g.to.level); }
    }
    g.send = [];
  }
  private drop(g: NonNullable<Floors['going']>) {
    if (!g.job) return;
    this.stats.built += g.job.stats.built; this.stats.compiled += g.job.stats.compiled;
    g.job.stop(); g.job = null;
  }

  end() {
    this.halt();
    for (const j of this.jobs) j.t.stop();
    this.settle();
  }
}
