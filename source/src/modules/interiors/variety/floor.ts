import type { AssetEntry } from '../../../core/assets.ts';
import type { Business, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { Quality } from '../../../core/types.ts';
import { itemKind } from '../catalog.ts';
import type { Item, Npc } from '../furnish.ts';
import { edgeDist } from '../geom.ts';
import type { Library } from '../library.ts';
import { styleOfRoom, type Choice, type Local, type Style } from '../match.ts';
import type { Plan, PRoom } from '../plan.ts';
import { isHeld } from '../v2/kits-held.ts';

export type Size3 = [number, number, number];
interface Asked { kind?: string; asset?: string; color?: unknown }
export interface LookSpace {
  furniture?: Asked[]; features?: (Asked & { feature?: string })[];
  layout?: string; ceilingShape?: string; stair?: string; signs?: unknown[];
}
export const spaceOf = (r: PRoom): LookSpace | undefined => (r.src as { space?: LookSpace }).space;

export const usableEntry = (e: AssetEntry) => e?.category === 'furniture' && Array.isArray(e.scale?.size_m) && e.scale.size_m.length >= 3 && e.scale.size_m.every((v) => v > 0);
export const listOf = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x): x is string => typeof x === 'string' && !!x);
export const hashOf = (s: string) => Math.floor(makeRng(11, s)() * 2 ** 31);

type Measured = NonNullable<AssetEntry['lods']>[number] & { draw_calls?: number; release_bytes?: number };
export function costOf(e: AssetEntry) {
  const l = (e.lods?.[0] ?? {}) as Measured;
  const calls = Number(l.draw_calls) > 0 ? Number(l.draw_calls) : 2;
  const bytes = [e.extra?.release_bytes, e.extra?.shipped_bytes_est, l.release_bytes, e.bytes, e.hifi?.bytes, l.bytes].map(Number).find((v) => v > 0) ?? 400e3;
  return { calls, bytes };
}

export class Budget {
  calls: number; bytes: number;
  constructor(calls: number, megabytes: number) { this.calls = calls; this.bytes = megabytes * 1e6; }
  take(e: AssetEntry, share = 1) {
    const c = costOf(e), bytes = c.bytes * share;
    if (c.calls > this.calls || bytes > this.bytes) return false;
    this.calls -= c.calls; this.bytes -= bytes;
    return true;
  }
}

export class Room {
  f: Floor; r: PRoom; items: Item[];
  private held: Set<string>; private kinds: Set<string>;
  constructor(f: Floor, r: PRoom, items: Item[]) {
    this.f = f; this.r = r; this.items = items;
    this.held = new Set(); this.kinds = new Set();
    const s = spaceOf(r);
    for (const p of [...(s?.furniture ?? []), ...(s?.features ?? [])]) {
      if (!p || (!p.asset && p.color === undefined)) continue;
      if (p.asset) this.held.add(p.asset);
      if (p.kind) { this.kinds.add(p.kind); this.kinds.add(itemKind(p.kind) ?? p.kind); }
    }
    for (const id of r.look?.items ?? []) this.held.add(id);
  }
  private st?: Style;
  get style() { return (this.st ??= styleOfRoom(this.r.kind, this.f.host, !!this.r.src.unit)); }
  get raw() { return String(this.r.src.furnishingSet || this.r.src.kind).toLowerCase(); }
  get unit() { return this.r.src.unit || this.r.src.id; }
  get local() { return this.f.local(this.r); }
  get about() {
    const t = this.r.src.tenant ? this.f.tenant(this.r.src.tenant) : undefined;
    return `${this.r.src.name ?? ''} ${this.r.src.use ?? ''} ${t?.name ?? this.r.src.tenant ?? ''} ${t?.category ?? ''} ${t?.subcategory ?? ''}`.toLowerCase();
  }
  rng(what: string) { return makeRng(this.f.seed, `${what}:${this.r.src.id}`); }
  kept(it: Item) {
    if (isHeld(this.f.plan, it.room, it.model)) return true;
    const id = this.choice(it)?.e.id ?? it.model?.split('|')[0];
    return (!!id && (it.src === id || this.held.has(id))) || this.kinds.has(it.kind) || (!!it.src && this.kinds.has(it.src));
  }
  choice(it: Item) { return it.model ? this.f.lib.chosen.get(it.model) : undefined; }
}

export interface DressOpts { building: string; host: string; quality: Quality; keep?: XZ[]; local?: (r: PRoom) => Local[] | undefined; tenant?: (id: string) => Business | undefined }

export class Floor {
  plan: Plan; lib: Library; npcs: Npc[]; rooms: Room[]; o: DressOpts; seed: number;
  constructor(plan: Plan, lib: Library, npcs: Npc[], o: DressOpts) {
    this.plan = plan; this.lib = lib; this.npcs = npcs; this.o = o;
    this.seed = hashOf(`${o.building}:${plan.floor.level}`);
    const by = plan.rooms.map((): Item[] => []);
    for (const it of plan.items) by[it.room]?.push(it);
    this.rooms = plan.rooms.map((r, i) => new Room(this, r, by[i]));
  }
  get host() { return this.o.host; }
  local(r: PRoom) { return this.o.local?.(r); }
  tenant(id: string) { return this.o.tenant?.(id); }
  use(c: Choice) {
    if (this.lib.broken.has(c.key)) return null;
    const had = this.lib.chosen.get(c.key);
    if (had) return had;
    this.lib.chosen.set(c.key, c);
    return c;
  }
}

export function swap(c: Choice, e: AssetEntry): Choice {
  if (e === c.e) return c;
  const a = c.e.scale!.size_m!, b = e.scale!.size_m!, side = Math.abs(Math.sin(c.turn)) > 0.5;
  const k = [b[0] / a[0], b[1] / a[1], b[2] / a[2]], [w, h, d] = c.def.size;
  return { ...c, e, key: c.key.replace(c.e.id, e.id), def: { ...c.def, size: [w * k[side ? 2 : 0], h * k[1], d * k[side ? 0 : 2]] } };
}

export function beside(it: { x: number; z: number; yaw: number }, side: number, fwd: number): XZ {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  return [it.x + side * c - fwd * s, it.z - side * s - fwd * c];
}
export function within(it: { x: number; z: number; yaw: number }, x: number, z: number): XZ {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z;
  return [dx * c - dz * s, -(dx * s + dz * c)];
}
export function gapTo(it: Item, x: number, z: number) {
  const [u, v] = within(it, x, z);
  return Math.hypot(Math.max(0, Math.abs(u) - it.w / 2), Math.max(0, Math.abs(v) - it.d / 2));
}
export function atWall(r: PRoom, it: { x: number; z: number; yaw: number; d: number }, slack = 0.35) {
  const [fx, fz] = yawForward(it.yaw);
  return edgeDist(r.poly, it.x - (fx * it.d) / 2, it.z - (fz * it.d) / 2) < slack;
}
