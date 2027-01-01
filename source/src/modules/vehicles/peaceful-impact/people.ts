import { offeredWards } from '../../../core/peaceful-vehicles.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { Walks } from './walk.ts';

export interface V3 { x: number; y: number; z: number }
export interface Ward {
  x: number; y: number; z: number; vx: number; vz: number;
  r: number; h: number;
  ride: object | null;
  boards: object | null;
  kind: string;
  ref: object;
}
export interface WardOpts { vx?: number; vz?: number; r?: number; h?: number; ride?: object | null; boards?: object | null; kind?: string }
export type AddWard = (ref: object, at: V3, o?: WardOpts) => void;
export type WardSource = (ctx: Ctx, x: number, z: number, r: number, add: AddWard) => void;

const CELL = 8, REACH = 220, MOST = 1500;
export const asides: { step: ((t: number) => void) | null; ctx: Ctx | null; by: object | null; ux: number; uz: number } = { step: null, ctx: null, by: null, ux: 0, uz: 0 };
const sources = new Set<WardSource>();
const exempt: ((v: Vehicle, w: Ward) => boolean)[] = [];

export function extendGuard(source: WardSource, skip?: (v: Vehicle, w: Ward) => boolean) {
  sources.add(source);
  if (skip) exempt.push(skip);
  return () => {
    sources.delete(source);
    const i = skip ? exempt.indexOf(skip) : -1;
    if (i >= 0) exempt.splice(i, 1);
  };
}

export function passes(v: Vehicle, w: Ward) {
  if (w.ride === v || w.boards === v) return true;
  for (let i = 0; i < exempt.length; i++) if (exempt[i](v, w)) return true;
  return false;
}

const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
const ABOARD = new Set(['drive', 'ride', 'ride_stand', 'car_enter', 'car_exit']);
const SEATED = /^(drive|ride|passenger|car_enter|car_exit|bus_)/;

interface Ped { position: V3; velocity?: V3; anim?: string; alive?: boolean; mind?: { rider?: string } | null; npc?: { actor?: { vehicle?: object | null; state?: string; alive?: boolean; hidden?: boolean } } | null }
interface Actor { vehicle?: object | null; state?: string; hidden?: boolean }
interface Drawn { object: { matrixWorld: { elements: ArrayLike<number> }; visible: boolean; parent: Node | null }; anim?: string; member?: { anim?: { anim?: string } } }
interface Node { name?: string; parent?: Node | null }
interface Services {
  pedestrians?: { near(x: number, z: number, r: number): Ped[] };
  police?: { officers?: readonly { position: V3; speed?: number; yaw?: number; ch?: object }[] };
  player?: { position: V3; velocity?: V3; vehicle?: object | null; mode: string; character?: object; indoors?: boolean };
  real?: { people: readonly { position: V3; alive: boolean; actor: Actor | null; ped: object | null; body?: object | null; role: string }[] };
  characters?: { drawn?(): { bodies: readonly Drawn[] } };
  vehicles?: { near(x: number, z: number, r: number): Vehicle[] };
  transit?: { riding?: unknown };
}

export class Wards {
  private list: Ward[] = [];
  private cells = new Map<number, Ward[]>();
  private used: Ward[][] = [];
  private walks = new Walks();
  private now = 0;
  private seen = new Set<object>();
  private at = { x: 0, y: 0, z: 0 };
  n = 0;
  private o: WardOpts = {};
  private opts(kind: string, vx = 0, vz = 0, boards: object | null = null) { const o = this.o; o.kind = kind; o.vx = vx; o.vz = vz; o.boards = boards; return o; }
  private add: AddWard = (ref, p, o) => {
    if (this.n >= MOST || this.seen.has(ref) || !Number.isFinite(p.x + p.y + p.z)) return;
    this.seen.add(ref);
    const w = this.list[this.n] ?? (this.list[this.n] = { x: 0, y: 0, z: 0, vx: 0, vz: 0, r: 0.35, h: 1.8, ride: null, boards: null, kind: '', ref });
    this.n++;
    w.x = p.x; w.y = p.y; w.z = p.z; w.vx = o?.vx ?? 0; w.vz = o?.vz ?? 0;
    w.r = o?.r ?? 0.35; w.h = o?.h ?? 1.8; w.ride = o?.ride ?? null; w.boards = o?.boards ?? null; w.kind = o?.kind ?? 'person'; w.ref = ref;
    const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    if (!c.length) this.used.push(c);
    c.push(w);
  };

  gather(ctx: Ctx, x: number, z: number) {
    for (const c of this.used) c.length = 0;
    this.used.length = 0;
    if (this.cells.size > 4000) this.cells.clear();
    this.seen.clear();
    this.n = 0;
    this.now = ctx.time ?? 0;
    const S = ctx.services as unknown as Services, P = S.player;
    if (P) {
      if (P.character) this.seen.add(P.character);
      if (!P.vehicle && !S.transit?.riding && !P.indoors && P.mode !== 'drive' && P.mode !== 'ride') this.add(P, P.position, this.opts('player', P.velocity?.x, P.velocity?.z));
    }
    const peds = S.pedestrians?.near(x, z, REACH);
    if (peds) for (let i = 0; i < peds.length; i++) {
      const a = peds[i], b = a.npc?.actor;
      const boards = b?.vehicle && b.state === 'board' ? b.vehicle : null;
      if ((b?.vehicle && !boards) || b?.hidden || b?.state === 'removed' || (!boards && a.anim && (ABOARD.has(a.anim) || SEATED.test(a.anim)))) { this.seen.add(a); continue; }
      if (!boards && (a.mind?.rider || a.anim === 'sit') && aboard(S, a.position)) { this.seen.add(a); continue; }
      if (b) this.walks.see(a, a.position, this.now);
      this.add(a, a.position, this.opts(b ? 'actor' : 'pedestrian', a.velocity?.x, a.velocity?.z, boards));
    }
    const cops = S.police?.officers;
    if (cops) for (const c of cops) {
      const s = c.speed ?? 0, yaw = c.yaw ?? 0;
      this.add(c, c.position, this.opts('officer', -Math.sin(yaw) * s, -Math.cos(yaw) * s));
      if (c.ch) this.seen.add(c.ch);
    }
    const real = S.real?.people;
    if (real) for (const r of real) {
      if (!r.alive) continue;
      if (r.body) this.seen.add(r.body);
      if (r.ped && this.seen.has(r.ped)) { if (r.actor) this.stride(r.ped as Ped); continue; }
      const boards = r.actor?.vehicle && r.actor.state === 'board' ? r.actor.vehicle : null;
      const ref = r.ped ?? r;
      if ((r.actor?.vehicle && !boards) || r.actor?.hidden || (!r.actor && !r.ped && r.body && seated(r.body as Drawn))) { this.walks.board(ref, r.position, this.now); continue; }
      const k = this.walks.see(ref, r.position, this.now), car = r.actor ? null : hull(S, r.position);
      if (r.body && car && (car as { rider?: unknown }).rider === r.body) { k.foot = false; continue; }
      if (this.walks.aboard(k, r.position, car, r.body ? poseOf(r.body as Drawn) : undefined)) continue;
      const v = (r.ped as Ped | null)?.velocity, own = !!v && v.x * v.x + v.z * v.z > 0.01;
      this.add(ref, r.position, this.opts('mission', own ? v!.x : k.vx, own ? v!.z : k.vz, boards));
    }
    if (offeredWards.all) for (const o of offeredWards.all) {
      const q = o.who.position;
      if (!q || (typeof o.who.open === 'function' && !o.who.open())) continue;
      const k = this.walks.see(o.who, q, this.now);
      if (!this.walks.aboard(k, q, hull(S, q))) this.add(o.who, q, this.opts('mission', k.vx, k.vz));
    }
    for (const s of sources) s(ctx, x, z, REACH, this.add);
    this.drawn(S, x, z);
  }

  private stride(a: Ped) {
    if (a.velocity && a.velocity.x * a.velocity.x + a.velocity.z * a.velocity.z > 0.01) return;
    const k = this.walks.see(a, a.position, this.now), p = a.position;
    if (k.vx === 0 && k.vz === 0) return;
    const c = this.cells.get(key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)));
    if (c) for (const w of c) if (w.ref === a) { w.vx = k.vx; w.vz = k.vz; }
  }

  private drawn(S: Services, x: number, z: number) {
    const bodies = S.characters?.drawn?.().bodies;
    if (!bodies) return;
    for (let i = 0; i < bodies.length && i < 80; i++) {
      const b = bodies[i];
      if (this.seen.has(b) || !b.object.visible || !b.object.parent) continue;
      if (seated(b)) { this.walks.board(b, this.at, this.now); continue; }
      const e = b.object.matrixWorld.elements, at = this.at;
      at.x = e[12]; at.y = e[13]; at.z = e[14];
      if (Math.abs(at.x - x) > 80 || Math.abs(at.z - z) > 80) continue;
      const k = this.walks.see(b, at, this.now);
      if (this.holds(at)) { if (!hull(S, at)) this.walks.aboard(k, at, null); continue; }
      const car = hull(S, at);
      if (car && (car as { rider?: unknown }).rider === b) { k.foot = false; continue; }
      if (this.walks.aboard(k, at, car, poseOf(b))) continue;
      this.add(b, at, this.opts('character', k.vx, k.vz));
    }
  }

  private holds(p: V3) {
    for (let i = Math.floor((p.x - 1) / CELL); i <= Math.floor((p.x + 1) / CELL); i++) for (let j = Math.floor((p.z - 1) / CELL); j <= Math.floor((p.z + 1) / CELL); j++) {
      const c = this.cells.get(key(i, j));
      if (c) for (const w of c) if (Math.abs(w.x - p.x) < 0.8 && Math.abs(w.z - p.z) < 0.8 && Math.abs(w.y - p.y) < 1.5) return true;
    }
    return false;
  }

  find(x0: number, z0: number, x1: number, z1: number, out: Ward[]) {
    out.length = 0;
    const i1 = Math.floor(x1 / CELL), j1 = Math.floor(z1 / CELL);
    for (let i = Math.floor(x0 / CELL); i <= i1; i++) for (let j = Math.floor(z0 / CELL); j <= j1; j++) {
      const c = this.cells.get(key(i, j));
      if (!c) continue;
      for (let k = 0; k < c.length; k++) out.push(c[k]);
    }
    return out;
  }
}

function seated(b: Drawn) {
  const anim = b.anim ?? b.member?.anim?.anim;
  if (anim && SEATED.test(anim)) return true;
  for (let n: Node | null | undefined = b.object.parent, i = 0; n && i < 8; n = n.parent, i++) if (n.name?.startsWith('vehicle_')) return true;
  return false;
}

const poseOf = (b: Drawn) => b.anim ?? b.member?.anim?.anim;

const aboard = (S: Services, p: V3) => !!hull(S, p);

function hull(S: Services, p: V3) {
  const cars = S.vehicles?.near(p.x, p.z, 10);
  if (!cars) return null;
  for (const v of cars) {
    const dx = p.x - v.position.x, dz = p.z - v.position.z, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    if (Math.abs(p.y - v.position.y) > 2.5) continue;
    if (Math.abs(dx * fx + dz * fz) < v.size.z / 2 && Math.abs(dz * fx - dx * fz) < v.size.x / 2) return v;
  }
  return null;
}
