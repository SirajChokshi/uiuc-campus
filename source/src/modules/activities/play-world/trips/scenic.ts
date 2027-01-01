import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { dist, type Path } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { clamp, local, relative, streetUnder, type PullUp } from '../../packs/roadtrips/routes.ts';
import { dressed } from '../../packs/roadtrips/trip.ts';
import type { Guest } from '../../packs/roadtrips/voices.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { TripWorld, type Folk, type Want } from './cast.ts';

export interface Party { guest: Guest; partner: Guest | null; sights: readonly { stop: PullUp }[] }

const place = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;
export const guestId = (g: Guest) => `guest:${g.name}`;

export function posts(sites: Sites, at: XZ, yaw: number, home: PullUp): [XZ, XZ | null] {
  const side = clamp(relative(at, yaw, home.curb)[1], 2.2, 3.5);
  const first = [2.5, 3.5, 1.5].map((f) => local(at, yaw, f, side)).find((q) => !sites.blocked(q, 0.5)) ?? home.curb;
  const second = [-1.2, -2.4, 0.4].map((f) => local(at, yaw, f, side + 0.3)).find((q) => !sites.blocked(q, 0.5)) ?? null;
  return [first, second];
}
const guestAt = (ctx: Ctx, g: Guest, p: XZ, car: XZ, anim: Anim): Want => ({ look: dressed(ctx, g.look, g.sex, g.part), at: p, yaw: kit.yawTo(p, car), anim, walkUp: true });

export function scenicWorld(ctx: Ctx, h: PackHost, o: Party, home: PullUp, car: { at: XZ; yaw: number }, ahead = false) {
  const who = [o.guest, ...(o.partner ? [o.partner] : [])];
  const tw = new TripWorld(ctx, 'trips:scenic', who.map((g) => g.name).join('+'), car.at, o.sights.map((q) => q.stop.at), h.sites);
  tw.travelling = ahead;
  const curb = { at: local(car.at, car.yaw, 1, 2), r: 7 };
  tw.clear({ parked: true }, curb);
  tw.clearFor('start', { traffic: 0 }, { at: car.at, r: 7 });
  const spots = posts(h.sites, car.at, car.yaw, home);
  who.forEach((g, i) => {
    const p = spots[i], id = guestId(g);
    if (!p) return;
    const w = guestAt(ctx, g, p, car.at, 'wave');
    if (!tw.left(id) || tw.canMeet(id, w)) tw.personSoon(id, id, w);
  });
  tw.set.data.guests = who.map(guestId); tw.set.data.cast = 0; tw.set.data.start = car.at;
  return tw;
}

export function awaitGuest(ctx: Ctx | undefined, activity: string, sites: Sites, home: PullUp, car: { at: XZ; yaw: number }, next: (h: PackHost) => Guest) {
  const w = ctx?.services?.questWorld;
  if (!w || !ctx) return;
  const [post] = posts(sites, car.at, car.yaw, home);
  w.fixture({
    key: 'trips:scenic:start', activity, layout: place(car.at), area: { at: car.at, r: 8 },
    stage(set, h) {
      set.clear({ parked: true }, { at: local(car.at, car.yaw, 1, 2), r: 7 });
      const tw = new TripWorld(ctx, set.key, '', car.at, [], sites, set);
      let wait = 0;
      set.keep('keeper', {
        build: () => ({}), drop() {}, blocks: false,
        idle(_k, dt) {
          if (h.active || (wait -= dt) > 0) return;
          wait = 2;
          const g = next(h), id = guestId(g);
          tw.dismissOthers(new Set([id]));
          if (!tw.left(id)) tw.expect(id, id, guestAt(ctx, g, post, car.at, 'idle'));
        },
      });
    },
  });
}

export function castFor(tw: TripWorld, n: number, look: Appearance, at: XZ, yaw: number, anim: Anim, seated: boolean): Folk | null {
  const guests = (tw.set.data.guests ?? []) as string[];
  if (n < guests.length) {
    const id = guests[n];
    const m = tw.person(id, id, { look, at, yaw, anim, rider: seated, walkUp: !seated });
    if (m && !seated) {
      if (m.a.vehicle) void m.a.exit?.({ instant: true });
      else if (m.a.state !== 'walk') m.f.play(anim);
    }
    return m;
  }
  const id = `scenic@${place(at)}`;
  return tw.person(id, id, { look, at, yaw, anim, walkUp: true });
}

export function unused(tw: TripWorld) {
  tw.settled();
  for (const id of (tw.set.data.guests ?? []) as string[]) {
    tw.forget(id);
    const m = tw.set.get<Folk>(id);
    if (m && !m.trip && !m.resting) tw.dismiss(m.f);
  }
}

export function canAppear(tw: TripWorld, p: XZ, me: XZ) {
  if (tw.left(`scenic@${place(p)}`)) return true;
  const d = dist(p, me);
  return d >= 60 && !(d < 110 && tw.seen(p, 1));
}

export function friendSpot(tw: TripWorld, sites: Sites, way: Path): XZ | null {
  let seen: XZ | null = null;
  for (let s = Math.min(110, way.length * 0.55); s > 60 && s < Math.min(320, way.length - 35); s += 15) {
    const q = way.sample(s), h = streetUnder(sites, q.at, q.dx, q.dz, 4);
    if (!h) continue;
    for (const e of [2.5, 4, -2.5]) {
      const o = (h.road.width / 2 + Math.abs(e)) * Math.sign(e), c: XZ = [q.at[0] - q.dz * o, q.at[1] + q.dx * o];
      if (sites.blocked(c, 0.8) || sites.onRoadway(c)) continue;
      if (!tw.seen(c, 1)) return c;
      if (e > 0 && s < 240) seen ??= c;
      break;
    }
  }
  return seen;
}
