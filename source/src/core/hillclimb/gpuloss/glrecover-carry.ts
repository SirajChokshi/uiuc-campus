import type { EnvService, Weather } from '../../../modules/render/api.ts';
import type { SpawnOpts, SpawnSpot, Vehicle, VehicleKind, VehiclesService } from '../../../modules/vehicles/api.ts';
import type {} from '../../../modules/player/api.ts';
import type {} from '../../../modules/interiors/api.ts';
import type {} from '../../../modules/homes/api.ts';
import { savedInterior, type SavedInterior } from '../../indoor-save.ts';
import { borrow } from '../../peaceful-borrow/borrow.ts';
import { beforeBorrowedSave, borrowedReloaded, borrowFrom, borrowSpot, carryBorrowed, readOneBorrow } from '../../peaceful-saves/borrowed.ts';
import { borrowedRide, calmCarry, forgetTaken, noteTaken, rideMark } from '../../peaceful-saves/carry.ts';
import { progressOf, takeProgress } from '../../peaceful-saves/index.ts';
import { calmResume } from '../../peaceful-saves/resume.ts';
import { GROUP, refreshQueries } from '../../physics.ts';
import { savedPosition, type GameState, type SavedPosition } from '../../state.ts';
import type { Ctx } from '../../types.ts';
import { looksOf, namesTaxi } from '../../../modules/vehicles/cabby-fleet/retired.ts';
import { rideOwner } from './glrecover-owners.ts';
import { keep, type Store } from './glrecover-policy.ts';

export const CARRY = 'commons-campus.gpu-carry';
const FRESH_FOR = 2 * 60_000;

const WEATHERS: readonly Weather[] = ['clear', 'cloudy', 'overcast', 'rain', 'storm', 'fog'];
const KINDS: readonly VehicleKind[] = ['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police', 'ambulance', 'firetruck', 'bus', 'truck', 'bike', 'scooter'];
const OWNERS = new Set(['vehicles', 'traffic', 'police', 'veo']);

interface Sky { time: number; weather: Weather; auto: boolean; frozen: boolean }
interface Ride { kind: VehicleKind; x: number; y: number; z: number; yaw: number; health: number; model?: string; color?: string; share?: boolean; grounded: boolean; owner?: string; stolen?: true; keyed?: true; borrowed?: true; spot?: string }
type Progress = Pick<GameState, 'money' | 'waypoint' | 'flags'>;

export interface Carried {
  at: number;
  jumped: boolean;
  position: SavedPosition | null;
  interior: SavedInterior | null;
  health?: number;
  stamina?: number;
  progress?: Progress;
  sky?: Sky;
  ride?: Ride;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pct = (v: unknown) => (num(v) && v > 0 ? Math.min(100, v) : undefined);
const str = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length < 200 ? v : undefined);

function skyOf(env: EnvService | undefined): Sky | undefined {
  if (!env || !num(env.time) || !WEATHERS.includes(env.weather)) return undefined;
  return { time: env.time, weather: env.weather, auto: env.autoWeather !== false, frozen: env.timeScale === 0 };
}

function rideOf(ctx: Ctx): Ride | undefined {
  const { player: p, vehicles: vs, interiors, homes } = ctx.services, v = vs?.current;
  if (!v || p.mode !== 'drive' || interiors?.inside || homes?.current || !KINDS.includes(v.kind)) return undefined;
  const lent = borrowedRide(v), owner = lent || !OWNERS.has(v.owner) ? v.owner : undefined;
  if (owner !== undefined && !lent && !rideOwner(ctx, owner)) return undefined;
  const st = vs.status?.(v);
  if (st ? !st.drivable || st.locked : v.health <= 0) return undefined;
  const { x, y, z } = v.position;
  if (![x, y, z, v.yaw].every(num)) return undefined;
  return {
    kind: v.kind, x, y, z, yaw: v.yaw, health: v.health, model: str(v.modelId), color: str(v.object?.userData?.paint),
    share: !!vs.share?.is(v), grounded: !st?.flipped && !v.handling?.airborne, owner,
    ...(lent ? { borrowed: true as const, spot: str(borrowSpot(v)) } : owner === undefined && rideMark(v, v.owner, !!vs.share?.is(v) || (v as { leftAt?: number }).leftAt === Infinity)),
  };
}

export function beforeSave(ctx: Ctx) {
  const v = ctx.services.vehicles?.current;
  if (v) rideOwner(ctx, v.owner)?.keep();
}

export function capture(ctx: Ctx, saved: boolean, jumped: boolean, now = Date.now()): Carried {
  const s = ctx.state, dead = !!ctx.services.player?.dead;
  const c: Carried = { at: now, jumped, position: savedPosition(s.position), interior: savedInterior(s.interior), sky: skyOf(ctx.services.env) };
  if (!dead) { c.health = pct(s.health); c.stamina = pct(s.stamina); c.ride = rideOf(ctx); }
  beforeBorrowedSave(s);
  if (!saved) c.progress = progressOf(s);
  return calmCarry(c);
}

export const hand = (store: Store | null, c: Carried) => keep(store, CARRY, JSON.stringify(calmCarry({ ...c })));

export function take(store: Store | null, now = Date.now()): Carried | null {
  try {
    const raw = store?.getItem(CARRY);
    if (!raw) return null;
    store!.removeItem(CARRY);
    const q = JSON.parse(raw) as Carried;
    if (!num(q?.at) || now - q.at > FRESH_FOR || now < q.at - 5000) return null;
    const c: Carried = { at: q.at, jumped: q.jumped === true, position: savedPosition(q.position), interior: savedInterior(q.interior), health: pct(q.health), stamina: pct(q.stamina) };
    const g = q.progress;
    if (g && num(g.money) && g.flags && typeof g.flags === 'object' && !Array.isArray(g.flags)) {
      const w = g.waypoint;
      c.progress = { money: g.money, flags: g.flags, waypoint: Array.isArray(w) && num(w[0]) && num(w[1]) ? [w[0], w[1]] : null };
    }
    const k = q.sky;
    if (k && num(k.time) && WEATHERS.includes(k.weather)) c.sky = { time: k.time, weather: k.weather, auto: k.auto !== false, frozen: k.frozen === true };
    const r = q.ride;
    if (r && KINDS.includes(r.kind) && [r.x, r.y, r.z, r.yaw, r.health].every(num) && r.health > 0) {
      const old = namesTaxi(r.model) || (r.kind === 'taxi' && !str(r.model));
      c.ride = { kind: looksOf(r.kind), x: r.x, y: r.y, z: r.z, yaw: r.yaw, health: Math.min(100, r.health), model: old ? undefined : str(r.model), color: old ? undefined : str(r.color), share: r.share === true, grounded: r.grounded === true, owner: str(r.owner), ...(r.stolen === true && { stolen: true as const }), ...(r.keyed === true && { keyed: true as const }), ...(r.borrowed === true && { borrowed: true as const, spot: str(r.spot) }) };
    }
    return calmCarry(c);
  } catch { return null; }
}

export function prepare(c: Carried, params: URLSearchParams) {
  params.delete('at');
  if (c.jumped) params.set('nointro', '');
  if (c.sky) { params.set('time', c.sky.time.toFixed(4)); params.set('weather', c.sky.weather); }
}

export function seed(c: Carried, s: GameState) {
  calmCarry(c);
  if (c.progress) { takeProgress(s, c.progress); borrowedReloaded(s); }
  s.position = c.position; s.interior = c.interior;
  if (c.health !== undefined) s.health = c.health;
  if (c.stamina !== undefined) s.stamina = c.stamina;
}

const DOWN = { x: 0, y: -1, z: 0 };

function spotFor(ctx: Ctx, vs: VehiclesService, r: Ride): SpawnSpot | null {
  const p = ctx.services.player.position;
  if (Math.hypot(p.x - r.x, p.z - r.z) > 30) return null;
  if (ctx.physics) refreshQueries(ctx.physics);
  const taken = vs.near(r.x, r.z, 4).some((o) => Math.abs(o.position.y - r.y) < 3);
  if (r.grounded && !taken && vs.canSpawn?.(r.kind, r.x, r.z, r.yaw, r.y) !== false) {
    const hit = ctx.physics?.raycast({ x: r.x, y: r.y + 1, z: r.z }, DOWN, 2.5, GROUP.ground | GROUP.static);
    if (hit) return { x: r.x, y: Math.max(hit.point.y, r.y - 0.5), z: r.z, yaw: r.yaw };
  }
  const two = r.kind === 'bike' || r.kind === 'scooter';
  return (two ? null : vs.findSpawnSpot?.(r.kind, r.x, r.z, { yaw: r.yaw, radius: 25, where: 'lane' }))
    ?? vs.findSpawnSpot?.(r.kind, r.x, r.z, { yaw: r.yaw, radius: 25, where: 'any' }) ?? null;
}

const within = <T>(p: Promise<T>, ms: number) => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<void>((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t));
};

async function remount(ctx: Ctx, r: Ride) {
  const { player: p, vehicles: vs, interiors, homes } = ctx.services;
  if (!vs || p?.mode !== 'foot' || interiors?.inside || homes?.current) return;
  if (r.borrowed) {
    const b = readOneBorrow({ ...r, owner: r.owner ?? 'vehicles', seated: true });
    if (!b) return;
    if (carryBorrowed(ctx.state, b)) return;
    const to = spotFor(ctx, vs, r);
    if (!to) return;
    const v = vs.spawn(r.kind, to.x, to.z, to.yaw, { y: to.y, owner: b.owner, driver: 'none', enterable: true, ...(r.color && { color: r.color }), ...(r.model && { modelId: r.model }) });
    v.health = r.health;
    forgetTaken(v);
    borrowFrom(v, b.spot);
    borrow(v);
    vs.enter(v);
    return;
  }
  if (r.model && !r.share && vs.loadModel) await within(vs.loadModel(r.kind, r.model).catch(() => false), 4000);
  const at = spotFor(ctx, vs, r);
  if (!at) return;
  if (r.owner) {
    const own = rideOwner(ctx, r.owner)?.bring(at);
    if (own) vs.enter(own);
    return;
  }
  const o: SpawnOpts = { y: at.y, ...(r.color && { color: r.color }), ...(r.model && !r.share && { modelId: r.model }) };
  const v: Vehicle = r.share && vs.share ? vs.share.spawn(at.x, at.z, at.yaw, o) : vs.spawn(r.kind, at.x, at.z, at.yaw, o);
  v.health = r.health;
  if (!vs.enter(v)) vs.remove(v);
  else if (r.stolen) noteTaken(v);
}

export async function restore(c: Carried, ctx: Ctx) {
  const env = ctx.services.env;
  if (env && c.sky) {
    if (Math.abs(env.time - c.sky.time) > 0.01) env.setTime(c.sky.time);
    if (env.weather !== c.sky.weather) env.setWeather(c.sky.weather, true);
    env.autoWeather = c.sky.auto;
    if (c.sky.frozen) ctx.events.on('game:ready', () => { env.timeScale = 0; });
  }
  calmCarry(c);
  if (c.ride) await remount(ctx, c.ride);
  calmResume(ctx);
}
