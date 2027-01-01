import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { DamageOpts, Vehicle } from '../../../vehicles/api.ts';
import type { ActivityInfo } from '../../api.ts';
import { dist } from '../../graph.ts';
import { spare } from '../../nrace/spared.ts';
import { awayFrom } from '../../packs/story/sight.ts';
import type { Person as Cast, Role } from '../../play-real/api.ts';
import type { Sites } from '../../sites.ts';
import type { Keep, QuestSet, QuestWorld } from '../api.ts';
import { adoptPerson, type Adopted } from '../hooks.ts';
import { castName, fitsLook, shownLook, suitsName } from '../persona.ts';
import type { Stamped } from '../../persona.ts';

export const xz = (o: { position: { x: number; z: number } }): XZ => [o.position.x, o.position.z];
export const me = (ctx: Ctx): XZ => xz(ctx.services.player);
export const safely = <T>(fn: () => T, or: T): T => { try { return fn(); } catch (e) { console.warn('[world] tours', e); return or; } };
export const layoutOf = (pts: readonly XZ[]) => pts.map((p) => `${Math.round(p[0])},${Math.round(p[1])}`).join(';');

export const layer = (ctx: Ctx | undefined): QuestWorld | undefined => ctx?.services?.questWorld;

export function cast(ctx: Ctx, a: Actor, role: Role, activity: ActivityInfo | null, name?: string) {
  const look = shownLook(a, undefined, { name, role }, ctx.services.characters);
  safely(() => ctx.services.real?.person(a, { role, activity, source: 'missions', ...(a.gender ? { look, ...(name ? { name: castName(name, look) } : {}) } : name ? { name } : {}) }), null);
}
const shaken = (ctx: Ctx, a: Actor) => {
  const p = ctx.services.real?.find(a) as Cast | null | undefined;
  return !!p && (!!p.released || !!p.hurt || (p.seized && !p.yielding));
};

export const GRACE = 6;
const LONGEST = 40;

export interface Guest {
  a: Actor | null;
  out: Adopted | null;
  wait: number;
  gone: number;
  tries: number;
  home?: { at: XZ; arrive(a: Actor): boolean };
  handed?: boolean;
}

export interface GuestOpts {
  make(): Actor | null;
  bye?(a: Actor, won: boolean): number;
  home?(a: Actor): Guest['home'];
  fits?(a: Actor): boolean;
  look?: Stamped;
  role?: Role;
  name?: string;
}

const guestAt = (g: Guest): XZ => xz(g.a ?? g.out!.ped);

export function guest(ctx: Ctx, sites: Sites, set: QuestSet, id: string, o: GuestOpts): Keep<Guest | null> {
  const w = layer(ctx)!;
  const walk = (g: Guest) => {
    const a = g.a!, p = xz(a);
    if (g.home) {
      const far = dist(p, g.home.at), home = g.home;
      void Promise.resolve(a.walkTo(home.at, { speed: far > 15 ? 2.6 : 1.6, within: 0.4 })).then(() => {
        if (g.home !== home || g.a !== a) return;
        if (dist(xz(a), home.at) < 3 && home.arrive(a)) { g.handed = true; g.a = null; }
        else g.home = undefined;
      });
      return;
    }
    const out = adoptPerson(ctx, a);
    if (out) { g.out = out; g.a = null; return; }
    void Promise.resolve(a.walkTo(awayFrom(ctx, sites, p, g.tries++), { speed: 1.5 })).catch(() => false);
  };
  const join = (g: Guest) => { if (g.a) cast(ctx, g.a, o.role ?? 'client', ctx.services.real?.activity() ?? null, o.name); return g; };
  return {
    size: 1, blocks: false, after: 'stay', at: (g) => guestAt(g!),
    build: () => { const a = safely(o.make, null); return a ? join({ a, out: null, wait: 0, gone: -1, tries: 0 }) : null; },
    alive: (g) => !!g && !g.handed && (g.a ? g.a.state !== 'removed' : !!g.out),
    reuse: (g) => {
      if (g!.out) { g!.a = g!.out.release(); g!.out = null; }
      const a = g!.a;
      if (!a || a.state === 'removed' || shaken(ctx, a) || (o.fits && !o.fits(a)) || !suitsName(a, o.name) || (o.look && !fitsLook(a, o.look))) return false;
      g!.home = undefined; g!.gone = -1; g!.wait = 0;
      a.stop(); a.play('idle');
      join(g!);
      return true;
    },
    rest: (g, won) => {
      const a = g!.a;
      if (!a || g!.gone >= 0) return;
      a.stop();
      g!.wait = o.bye?.(a, won) ?? 0;
      g!.gone = 0; g!.tries = 0;
      g!.home = o.home?.(a);
      cast(ctx, a, 'extra', null);
    },
    idle: (g, dt) => {
      const q = g!;
      if (q.gone < 0) return;
      q.gone += dt;
      if (q.a && q.wait >= 0 && (q.wait -= dt) < 0) walk(q);
      if (q.home) { if (q.gone > 90) { q.home = undefined; if (q.a) walk(q); } return; }
      if (q.gone < GRACE) return;
      const p = guestAt(q);
      if (!w.seen(p, 1)) { set.release(id, 'now'); return; }
      if (!q.a) return;
      if (q.gone > LONGEST && q.a.dismiss) { const a = q.a; q.handed = true; q.a = null; void a.dismiss!(); return; }
      if (q.wait < 0 && (!q.a.state || q.a.state === 'idle') && q.tries < 6) walk(q);
    },
    drop: (g) => { if (g?.a && g.a.state !== 'removed') g.a.remove(); },
  };
}

export const farewell = (ctx: Ctx, secs: (won: boolean) => number, anim?: Anim) => (a: Actor, won: boolean) => {
  a.face(me(ctx));
  a.play(anim ?? (won ? 'cheer' : 'wave'), 2.2);
  return secs(won);
};

export interface RideOpts {
  make(): Vehicle | null;
  fits(v: Vehicle): boolean;
  rules?: DamageOpts;
  hand?(v: Vehicle): void;
}

const ridden = (ctx: Ctx, v: Vehicle) => v.driver === 'player' || ctx.services.player?.vehicle === v;

export function rideKeep(ctx: Ctx, o: RideOpts): Keep<Vehicle | null> {
  const S = ctx.services, V = S.vehicles;
  const live = (v: Vehicle | null) => !!v && V.all.includes(v) && v.owner === 'activities';
  return {
    size: 2, at: (q) => xz(q!),
    build: () => { const v = safely(o.make, null); if (v) spare(v); return v; },
    alive: live,
    reuse: (q) => o.fits(q!),
    rest: (q) => { V.setDamageRules?.(q!, null); },
    drop: (q) => {
      if (!live(q)) return;
      if (ridden(ctx, q!)) o.hand?.(q!);
      else { S.traffic?.release?.(q!); V.remove(q!); }
    },
  };
}

export function lend(ctx: Ctx, set: QuestSet, id: string, o: RideOpts): Vehicle | null {
  const V = ctx.services.vehicles;
  if (!V) return null;
  const v = set.keep(id, rideKeep(ctx, o));
  if (v) { spare(v); if (o.rules) V.setDamageRules?.(v, o.rules); }
  return v;
}

export function shift(ctx: Ctx, v: Vehicle, to: XZ, yaw: number, y?: number) {
  v.place(to[0], y ?? ctx.services.world?.groundY(to[0], to[1]) ?? ctx.geo.height(to[0], to[1]), to[1], yaw, 0);
}

export const noticed = (ctx: Ctx, p: XZ, r = 2, far = 110) => dist(p, me(ctx)) < far && layer(ctx)!.seen(p, r);
