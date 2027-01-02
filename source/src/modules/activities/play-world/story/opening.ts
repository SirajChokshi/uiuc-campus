import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { admits, setReach } from '../../free-roam/arrival.ts';
import { dist } from '../../graph.ts';
import { GERALD } from '../../packs/story/cast.ts';
import type { Script } from '../../packs/story/chapter.ts';
import { attempt } from '../../packs/story/hooks.ts';
import type { PackHost } from '../../packs.ts';
import type { QuestWorld } from '../index.ts';
import { LOAD } from '../world.ts';
import { kerbNear } from './kerb.ts';
import { layerOf } from './lanes.ts';
import type { Opening } from './plan.ts';
import { storyDriver } from './persona.ts';
import { openingOf, rehearsable } from './rehearse.ts';
import { bookOf, restCar, restProp, retake, setAt, setsOf, standProp, takeCar } from './sets.ts';

export interface Venue { id: string; at: XZ;   script(): Script }

const height = (ctx: Ctx, p: XZ) => { const y = ctx.services.world?.groundY?.(p[0], p[1]) ?? NaN; return Number.isFinite(y) ? y : ctx.geo.height(p[0], p[1]); };

function furnish(ctx: Ctx, w: QuestWorld, id: string, o: Opening, now: boolean) {
  const made = new Set<ReturnType<typeof setAt>>();
  const hold = (at: XZ) => { const s = setAt(w, id, at); made.add(s); return s; };
  for (const q of o.props) {
    if (!now && w.seen(q.at, 3)) continue;
    hold(q.at);
    const { k } = standProp(ctx, w, id, q.kind, q.at, q.yaw ?? 0, height(ctx, q.at));
    restProp(k);
  }
  const c = o.car, vs = ctx.services.vehicles;
  if (c && vs && (now || !w.seen(c.lane, 3))) {
    const s = hold(c.lane), [fx, fz] = yawForward(c.yaw);
    s.clear({ parked: true }, { at: c.lane, r: 10 });
    const spot = (old?: unknown) => [0, 7, -7, 13, -13].map((k): XZ => [c.lane[0] + fx * k, c.lane[1] + fz * k]).find((k) => !vs.near(k[0], k[1], 4.5).some((v) => v !== old)) ?? c.lane;
    const k = now ? null : kerbNear(ctx, GERALD.kind, c.lane, c.yaw), to: XZ = k ? [k.x, k.z] : c.lane;
    const r = takeCar(ctx, w, id, `${GERALD.kind}:${GERALD.color}`, GERALD.kind, to, k?.yaw ?? c.yaw, { color: GERALD.color, driver: 'none', room: GERALD.room }, k?.y ?? height(ctx, c.lane), k ? {} : { spot });
    if (r) { restCar(ctx, r); r.v.indicator = 'hazard'; }
  }
  const l = o.lead;
  if (l && vs && (now || !w.seen(l.at, 3))) {
    hold(l.at);
    const r = takeCar(ctx, w, id, `${l.ride.kind}:${l.ride.color}`, l.ride.kind, l.at, l.yaw, { color: l.ride.color, driver: 'ai', kinematic: true, enterable: false }, height(ctx, l.at));
    if (r) { storyDriver(ctx.services.characters, r.v, l.ride); r.waits = true; restCar(ctx, r, 'stay'); }
  }
  return made;
}

const stands = (w: QuestWorld, id: string) => setsOf(w, id).some((s) => bookOf(s).props.length || bookOf(s).cars.length);

export function prepare(w: QuestWorld, h: PackHost, id: string, sc: Script, at: XZ, ahead: boolean, resumed: boolean) {
  for (const s of setsOf(w, id)) retake(w, s);
  if (ahead && !resumed && rehearsable(id)) attempt(() => furnish(h.ctx, w, id, openingOf(sc.setup, h.sites, at), true));
}

export class Openings {
  private known = new Map<string, Opening | null>();
  private done = '';

  tend(h: PackHost, next: Venue | undefined) {
    const w = layerOf(h.ctx);
    if (!w) return;
    if (!next || h.active) { if (h.active) this.done = ''; return; }
    const d = dist(next.at, h.here);
    if (d > LOAD + 100) { this.done = ''; return; }
    if (this.done === next.id || d > setReach(h.ctx, LOAD, (p) => dist(p, next.at)) || !rehearsable(next.id)) return;
    if (stands(w, next.id)) { this.done = next.id; return; }
    if (w.seen(next.at, 20)) return;
    if (!admits(h.ctx, 'set', `story:${next.id}`, d, next.at)) return;
    if (!this.known.has(next.id)) this.known.set(next.id, attempt(() => openingOf(next.script().setup, h.sites, next.at)) ?? null);
    this.done = next.id;
    const o = this.known.get(next.id);
    if (o) for (const s of attempt(() => furnish(h.ctx, w, next.id, o!, false)) ?? []) s.done(false);
  }
}
