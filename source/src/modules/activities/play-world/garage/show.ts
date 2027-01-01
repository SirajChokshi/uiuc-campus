import { shield } from '../../peaceful-missions/jobs/people.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import type { Driver } from '../../packs/story/driver.ts';
import { local, type Venue } from '../../play-remix/show/venues.ts';
import { kit } from '../../plan.ts';
import { questWorld, type QuestSet, type SetOpts } from '../index.ts';
import { keepCar, keepFolk, letCarGo, sendOff, spotKey } from './keep.ts';

export const venueSet = (v: Venue): SetOpts => ({ key: `garage:show:${spotKey(v.at)}`, area: { at: v.at, r: 20 }, layout: `stands${v.stands.length}` });

function fan(ctx: Ctx, v: Venue, i: number, shirt: string, pose: Anim, rng: () => number) {
  const p = v.stands[i];
  return ctx.services.pedestrians?.spawnActor?.(p, kit.yawTo(p, v.at), { appearance: kit.student(rng, { outfit: 'casual', shirt, backpack: false }), anim: pose, indoor: false, greet: false, invulnerable: true, crime: false, unseen: true }) ?? null;
}

const kerb = (v: Venue) => ({ path: [local(v.at, v.yaw, -16), local(v.at, v.yaw, 16)], r: v.width / 2 + 1 });

export class Stand {
  readonly set: QuestSet;
  private s: Session; private v: Venue;

  constructor(s: Session, v: Venue) {
    this.s = s; this.v = v;
    this.set = questWorld(s.ctx).take(venueSet(v));
    this.set.clear({ parked: true }, kerb(v));
  }

  gather(n: number, shirts: [string, string], poses: Anim[], rng: () => number): Actor[] {
    const ctx = this.s.ctx, out: Actor[] = [], v = this.v;
    for (let i = 0; i < Math.min(n, v.stands.length); i++) {
      const p = v.stands[i], pose = poses[i % poses.length];
      const a = keepFolk(ctx, this.set, `fan${i}`, p, kit.yawTo(p, v.at), () => fan(ctx, v, i, shirts[i % 2], pose, rng), {
        anim: pose, bye: { delay: 8 + i * 2, linger: 4 },
        rest: (q) => { ctx.services.real?.person(q, { role: 'extra', source: 'garage', activity: null, judge: undefined }); },
      });
      if (a) { shield(ctx.services.real?.person(a, { activity: this.s.activity })); out.push(a); }
    }
    return out;
  }

  car(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts, id: string): Vehicle | null {
    const ctx = this.s.ctx;
    this.set.clear({ traffic: 0 }, { at, r: 12 });
    return keepCar(ctx, this.set, `rival:${id}`, kind, at, yaw, o, { fate: 'go', make: () => this.s.spawn(kind, at, yaw, o) });
  }

  thin(path: Path) { this.set.clear({ traffic: 0.4 }, { path: path.points.map((q) => q.at), r: 15 }); }

  close(fans: Actor[], happy: boolean, d: Driver | null) {
    const ctx = this.s.ctx;
    fans.forEach((a, i) => {
      if (a.state === 'removed') return;
      ctx.services.real?.person(a, { activity: null, judge: undefined });
      sendOff(a, { delay: (happy ? 10 : 4) + i * 1.5, linger: 4 });
    });
    if (d) sendAway(ctx, d);
    this.set.done(happy);
  }
}

export function sendAway(ctx: Ctx, d: Driver) {
  const v = d.car, S = ctx.services;
  if (!S.vehicles.all.includes(v)) return;
  const speed = Math.max(0, d.v);
  d.park();
  v.indicator = null;
  if (v.kinematic) v.setKinematic(false);
  if (speed > 1) v.place(v.position.x, v.position.y + 0.05, v.position.z, v.yaw, speed);
  letCarGo(v, 'go');
}

let opened: { from: XZ; venues: Venue[] } | null = null;
export function remember(from: XZ, venues: Venue[]) { opened = { from: [from[0], from[1]], venues }; }
export function recalled(from: XZ): Venue[] { return opened && Math.hypot(opened.from[0] - from[0], opened.from[1] - from[1]) < 60 ? opened.venues : []; }
