import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { passOn, reclaim, seeOff } from '../../nrace/farewell.ts';
import type { PackHost } from '../../packs.ts';
import { Props } from '../../packs/explore/props.ts';
import { fanLook, seatRival, type Racer } from '../../packs/racing/roster.ts';
import { gridSlots, type Track } from '../../packs/racing/track.ts';
import { prop as cone } from '../../packs/roadtrips/props.ts';
import { steedOf } from '../../play-speed/steeds.ts';
import { stock } from '../../play-popin/pursuit/backup/props.ts';
import { kit } from '../../plan.ts';
import { actorOf } from '../../play-uniforms/gender.ts';
import { rngFrom, type Sites } from '../../sites.ts';
import { offered } from '../hooks.ts';
import { makeRoom } from '../leftovers.ts';
import { questWorld, type Area, type QuestSet, type QuestWorld } from '../index.ts';

export interface Venue { key: string; t: Track; bike: boolean; field: Racer[] }
export interface Spot { at: XZ; yaw: number }

const xz = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const on = (t: Track, s: number, o = 0): XZ => { const q = t.at(s, o); return [q.x, q.z]; };

export function gridKey(t: Track, bike: boolean) {
  const a = on(t, 0), b = on(t, t.length);
  return `race:${bike ? 'bike' : 'car'}:${[...a, ...b].map((v) => Math.round(v / 5) * 5).join(',')}`;
}
export const venueOf = (t: Track, bike: boolean, field: Racer[]): Venue => ({ key: gridKey(t, bike), t, bike, field });

function stretch(t: Track, from: number, to: number, r: number): Area {
  const path: XZ[] = [];
  for (let s = from; s < to; s += 15) path.push(on(t, s));
  path.push(on(t, to));
  return { path, r };
}
const slotsOf = (v: Venue) => gridSlots(v.t, v.field.length + 1);
export function gridArea(v: Venue): Area { const g = slotsOf(v); return stretch(v.t, 0, g[0].s + (v.bike ? 100 : 60), v.bike ? 4 : 7); }
const opts = (v: Venue) => ({ key: v.key, area: gridArea(v), layout: `${v.field.length}` });

export function lineup(v: Venue): Spot[] { return slotsOf(v).slice(0, v.field.length).map((q) => ({ at: on(v.t, q.s, q.o), yaw: v.t.yaw(q.s) })); }

export function beside(sites: Pick<Sites, 'blocked' | 'onRoadway'>, t: Track, bike: boolean, key: string, count: number, from = 6, out = 0): Spot[] {
  const rng = rngFrom(key + from), spots: Spot[] = [];
  for (let k = 0; k < 16 && spots.length < count; k++) {
    const s = from + k * 4 + rng() * 3, i = t.i(s), side = k % 2 ? 1 : -1;
    const at = on(t, s, side * (t.width[i] / 2 + (bike ? 2.5 : 1.8) + out + rng()));
    if (sites.blocked(at, 0.8) || sites.onRoadway(at) || spots.some((q) => far(q.at, at) < 2)) continue;
    spots.push({ at, yaw: kit.yawTo(at, [t.x[i], t.z[i]]) });
  }
  return spots;
}

interface Held { v: Vehicle; who: Racer; }

export function comeback(off: number, facing: number, seen: boolean, bike: boolean, racing: boolean): 'stay' | 'move' | 'no' {
  if (off <= 1.5) return 'stay';
  if (!seen) return 'move';
  return racing && ((off < (bike ? 4 : 8) && facing > 0.7) || off < (bike ? 2.5 : 5)) ? 'stay' : 'no';
}

export const rivalAt = (set: QuestSet, i: number): Vehicle | undefined => set.get<Held>(set.data.ids?.[i] ?? `rival${i}`)?.v;

function rival(ctx: Ctx, set: QuestSet, v: Venue, i: number, who: Racer, spot: Spot, ground: (p: XZ) => number, racing = false): Held | null {
  const S = ctx.services, vs = S.vehicles, w = questWorld(ctx), kind: VehicleKind = v.bike ? 'bike' : who.kind, how = (c: Vehicle) => comeback(far(xz(c), spot.at), Math.cos(c.yaw - spot.yaw), w.seen(xz(c), 3) || w.seen(spot.at, 3), v.bike, racing);
  const ids: string[] = (set.data.ids ??= []), turns: number = (set.data.turns = (set.data.turns ?? 0) + 1);
  let id = ids[i] ?? `rival${i}`;
  const had = set.get<Held>(id);
  if (had && how(had.v) === 'no') {
    set.release(id, 'leave'); passOn(had.v);
    id = ids[i] = `rival${i}.${turns}`;
  }
  return set.keep<Held | null>(id, {
    size: 3, at: (h) => xz(h!.v), after: 'leave',
    build: () => {
      let c: Vehicle | null = null;
      makeRoom(ctx, spot.at);
      try { c = vs.spawn(kind, spot.at[0], spot.at[1], spot.yaw, { owner: 'activities', driver: 'ai', color: who.color, enterable: false, modelId: v.bike ? steedOf(vs, who.name) : undefined }); } catch { return null; }
      if (!c) return null;
      vs.setDamageRules?.(c, { floor: 95 }); seatRival(S.characters, c, who);
      c.control(0, 0, 1);
      return { v: c, who };
    },
    alive: (h) => !!h && vs.all.includes(h.v) && h.v.driver !== 'player',
    reuse: (h) => {
      const c = h!.v, k = how(c);
      if (k === 'no') return false;
      reclaim(c);
      if (c.health < 100) { if (vs.repair) vs.repair(c); else c.health = 100; }
      c.driver = 'ai'; c.indicator = null;
      seatRival(S.characters, c, who); h!.who = who;
      if (c.kinematic) c.setKinematic(false);
      if (k === 'move') c.place(spot.at[0], ground(spot.at) + 0.1, spot.at[1], spot.yaw, 0);
      c.control(0, 0, 1);
      return true;
    },
    rest: (h) => { if (!h!.v.kinematic) h!.v.control(0, 0, 1); },
    drop: (h) => {
      const c = h!.v;
      if (!vs.all.includes(c) || c.driver === 'player') return;
      reclaim(c); vs.remove(c);
    },
  });
}

const look = (q: Spot): XZ => [q.at[0] - Math.sin(q.yaw) * 5, q.at[1] - Math.cos(q.yaw) * 5];

function fan(ctx: Ctx, set: QuestSet, i: number, spot: Spot, ground: (p: XZ) => number, cheer: boolean) {
  const P = ctx.services.pedestrians, pose = cheer ? 'cheer' : 'idle';
  if (!P?.spawnActor) return;
  const who = actorOf(fanLook(i, 4100 + i * 977 + Math.round(Math.abs(spot.at[0]))));
  set.keep<Actor | null>(`fan${i}`, {
    at: spot.at, size: 1, blocks: false,
    build: () => { try { return P.spawnActor!({ x: spot.at[0], y: ground(spot.at), z: spot.at[1] }, spot.yaw, { name: 'Race fan', appearance: who.appearance, gender: who.gender, role: who.role, anim: pose, indoor: false, greet: false, invulnerable: true, crime: false }); } catch { return null; } },
    alive: (a) => !!a && a.state !== 'removed',
    reuse: (a) => { a!.face(look(spot)); a!.play(pose); },
    rest: (a) => a!.play('idle'),
    drop: (a) => { if (a && a.state !== 'removed') a.remove(); },
  });
}

function dress(ctx: Ctx, sites: Sites, set: QuestSet, v: Venue, ground: (p: XZ) => number) {
  set.keep('dressing', {
    at: on(v.t, 0), size: 12, blocks: false,
    build: () => {
      const low = ctx.config?.quality === 'low', props = new Props(ctx.config?.quality ?? 'low'), models = stock(ctx.assets, low);
      set.root.add(props.root);
      for (const q of beside(sites, v.t, v.bike, v.key, 4, 0, 0.6)) {
        const g = { x: q.at[0], y: ground(q.at), z: q.at[1] };
        props.make('pennant', g, q.yaw);
        const c: THREE.Object3D = models.cone ? models.cone.clone() : cone('cone', !low);
        c.position.set(g.x + Math.cos(q.yaw) * 1.2, g.y, g.z - Math.sin(q.yaw) * 1.2);
        props.root.add(c);
      }
      return props;
    },
    drop: (p) => p.dispose(),
  });
}

const fans = (ctx: Ctx) => (ctx.config?.quality === 'low' ? 2 : 5);
type Host = Pick<PackHost, 'ctx' | 'sites' | 'ground'>;
const crowds = new Map<string, Spot[]>();
const crowd = (h: Host, v: Venue) => { let c = crowds.get(v.key); if (!c) crowds.set(v.key, (c = beside(h.sites, v.t, v.bike, v.key, fans(h.ctx), 8, 1.5))); return c; };

export function furnish(h: Host, set: QuestSet, v: Venue, cheer = false, now = false) {
  const ground = (p: XZ) => h.ground(p).y, w = questWorld(h.ctx);
  set.clear({ parked: true });
  if (now || set.get('dressing') || !w.seen(on(v.t, 0), 12)) dress(h.ctx, h.sites, set, v, ground);
  crowd(h, v).forEach((q, i) => { if (now || set.get(`fan${i}`) || !w.seen(q.at, 1)) fan(h.ctx, set, i, q, ground, cheer); });
}

export function keepGrid(h: PackHost, id: string, v: Venue) {
  stock(h.ctx.assets, h.ctx.config?.quality === 'low');
  return questWorld(h.ctx).fixture({ ...opts(v), activity: id, stage: (set, q) => furnish(q, set, v, false, true) });
}

let coming: { h: Host; set: QuestSet; v: Venue; t: number } | null = null;

function muster(h: Host, set: QuestSet, v: Venue) {
  const w = questWorld(h.ctx), ground = (p: XZ) => h.ground(p).y;
  let all = true;
  lineup(v).forEach((q, i) => {
    const had = rivalAt(set, i);
    if (had && far(xz(had), q.at) <= 1.5) { rival(h.ctx, set, v, i, v.field[i], q, ground); return; }
    if (w.seen(q.at, 3) || (had && w.seen(xz(had), 3))) { all = false; return; }
    rival(h.ctx, set, v, i, v.field[i], q, ground);
  });
  return all;
}

export function tendGrids(dt: number) {
  if (!coming) return;
  if (!coming.set.held) { coming = null; return; }
  if ((coming.t -= dt) > 0) return;
  coming.t = 0.25;
  if (muster(coming.h, coming.set, coming.v)) coming = null;
}

export function stageGrid(w: QuestWorld, h: PackHost, v: Venue, ahead = true) {
  if (!h?.ctx?.services?.vehicles) return;
  const set = w.take(opts(v));
  furnish(h, set, v, true);
  coming = ahead && !muster(h, set, v) ? { h, set, v, t: 0 } : null;
}

export interface Grid { set: QuestSet; rivals: (Held | null)[] }

export function takeGrid(h: Host, v: Venue, mine?: Vehicle): Grid {
  const { ctx } = h, w = questWorld(ctx), set = w.take(opts(v)), ground = (p: XZ) => h.ground(p).y;
  coming = null;
  furnish(h, set, v, true);
  if (!offered(ctx).traffic) set.clear({ traffic: 'closed', buses: true }, stretch(v.t, 0, v.t.length, v.bike ? 6 : 12));
  const vs = ctx.services.vehicles;
  for (const q of slotsOf(v)) { const p = on(v.t, q.s, q.o); for (const o of vs.near(p[0], p[1], v.bike ? 1.5 : 3.5)) if (o !== mine && o.driver !== 'player' && (o.owner === 'vehicles' || o.owner === 'traffic')) vs.remove(o); }
  clearLaunch(ctx, v, mine);
  return { set, rivals: lineup(v).map((q, i) => rival(ctx, set, v, i, v.field[i], q, ground, true)) };
}

function clearLaunch(ctx: Ctx, v: Venue, mine?: Vehicle) {
  const S = ctx.services, w = questWorld(ctx), front = slotsOf(v)[0].s, gone = new Set<Vehicle>();
  for (let d = -8; d < front + 120; d += 10) {
    const p = on(v.t, d);
    for (const o of S.vehicles.near(p[0], p[1], v.bike ? 3 : 6)) {
      if (o === mine || o.driver !== 'ai' || (o.owner !== 'traffic' && o.owner !== 'police')) continue;
      if ((d <= front + 15 && o.owner === 'traffic') || !w.seen(xz(o), 3)) gone.add(o);
    }
  }
  for (const o of gone) { S.traffic?.release(o); S.vehicles.remove(o); }
}

export function leaveGrid(ctx: Ctx, t: Track, racers: readonly { v: Vehicle; s: number }[], bike: boolean) { seeOff(ctx, t, racers, bike, true); }

export function clearWay(set: QuestSet | undefined, path: readonly XZ[], r: number) {
  if (set && path.length > 1) set.clear({ parked: true, stay: false }, { path: path.filter((_, i) => i % 3 === 0 || i === path.length - 1).map((p) => [p[0], p[1]] as XZ), r });
}
