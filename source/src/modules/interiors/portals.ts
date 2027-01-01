import type { Building, Business, Entrance, XZ } from '../../core/data.ts';
import { yawForward, yawFromDir } from '../../core/geo.ts';
import type { ActivePrompt } from '../../core/interactions.ts';
import { GROUP, type V3 } from '../../core/physics.ts';
import { gradeDoor } from './climb/gradedoor.ts';
import { applySpec, exitHeight, exteriorOf, fit, mergeSpecs, modelDoor, plainDoor, portalSpec, unplaced, streetDoor, type Drawn } from '../../core/portal-doors.ts';
import { portalsFor, type Crossing, type PortalDoor, type PortalSpec } from '../../core/portals.ts';
import type { Ctx } from '../../core/types.ts';
import { stairCrossing } from './fix/stairs-crossing.ts';
import { exitRow } from './gameplay/door-pairs.ts';
import { arrival } from './gen/stairs.ts';
import type { Hero } from './hero.ts';
import { exitFor, type HeroExit, type HeroHop } from './hero-spec.ts';
import { leaveAt } from './leave-way.ts';
import type { Exit, PLink, Plan } from './plan.ts';
import { ShopFronts } from './portal-shops.ts';
import { markOf } from './portal-marks.ts';
import { doorY } from './threshold.ts';

interface Threshold { b: Building; e: Entrance; at: V3 }
interface Floor { plan: Plan; y: number; R: { b: Building }; ways: { to: string; spot: XZ; exit?: Exit }[] }
type Via = { enter: Threshold } | { exit: Exit } | { hero: HeroExit } | { hop: HeroHop } | { link: PLink; up: boolean } | { to?: string;   through?: Exit } | { any: true };

export interface Owner {
  inside: { building: Building; level: number } | null;
  live: Floor | null;
  hero: Hero | null;
  heroes: Map<string, Hero> & { pick?(id: string, ask: {}, door: Entrance | undefined, near: (spec: Hero['spec']) => undefined): Hero | null };
  tenants: Map<string, Business[]>;
  shown: Map<Threshold, unknown>;
  came: { floor: unknown; at: XZ; land: XZ; door: Entrance } | null;
}

const PASSAGE: Partial<PortalDoor> = { kind: 'open', width: 1.5, leaves: 2, finish: 'metal', color: 0x8a8478 };
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const xz = (p: V3): XZ => [p.x, p.z];
const world = (f: Floor, p: XZ) => f.plan.frame.toWorld(p[0], p[1]);
function nearest<T>(list: Iterable<T>, cost: (t: T) => number, most = Infinity): T | undefined {
  let best: T | undefined, c = most;
  for (const t of list) { const k = cost(t); if (k < c) { c = k; best = t; } }
  return best;
}

class Doorways {
  private ctx: Ctx; private o!: Owner;
  private shops = new ShopFronts();
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private heroFor(id: string, e?: Entrance): Hero | null {
    const R = this.o.heroes;
    if (R.pick) return R.pick(id, {}, e, () => undefined);
    const h = R.get(id);
    return h && !h.broken ? h : null;
  }
  private wayOut(f: Floor, e: Exit): Entrance {
    const c = this.o.came, P = this.ctx.services.player.position;
    return c && c.floor === f.plan.floor && (gap(c.at, world(f, e.door.at)) < 0.5 || gap(c.land, xz(P)) < 3) ? c.door : e.out;
  }

  private tenant(id: string, at: XZ) {
    let best: Business | undefined, bd = 18;
    for (const t of this.o.tenants.get(id) ?? []) { const g = t.at ? gap(t.at, at) : 99; if (g < bd && !(typeof t.level === 'number' && t.level > 0)) { bd = g; best = t; } }
    return best;
  }
  private spec(b: Building, at: XZ, x?: HeroExit, out = false, h: Hero | null = null): PortalSpec | undefined {
    const A = this.ctx.assets;
    const ext = portalSpec(this.outer(b), at);
    if (!h) return ext;
    const e = x ?? (h.spec.exits.find((q) => q.at && gap(q.at.at, at) < 6)), own = portalSpec(A?.get?.(h.spec.id), undefined, e && (out || gap(e.at.at, at) < 15) ? e.id : undefined);
    if (out) return mergeSpecs(unplaced(ext), own);
    const spec = mergeSpecs(unplaced(own), ext);
    if (!spec || !e || !own?.offsets || ext?.offsets) return spec;
    const row = exitRow(A?.get?.(h.spec.id)?.extra?.interior, h.spec, e, { at, yaw: e.at.yaw });
    return row ? { ...spec, offsets: row.offsets } : spec;
  }
  private outer(b: Building) {
    const A = this.ctx.assets, id = this.ctx.services.heroes?.get?.(b.id)?.id;
    return (id && A?.get?.(id)) || exteriorOf(A?.entries, b);
  }
  private here(): XZ { return xz(this.ctx.services.player.position); }

  private street(b: Building, e: Entrance, from: XZ, spec?: PortalSpec): PortalDoor {
    let drawn: Drawn | null = null;
    try { drawn = this.ctx.services.buildings?.drawnDoor?.(b.id, e.at, from) ?? null; } catch {   }
    let t = this.tenant(b.id, e.at);
    const low = doorY(e), level = (q: Drawn | null) => (q && (low === undefined || Math.abs(q.y - low) < 1.5) ? q : null);
    drawn = level(drawn);
    const model = drawn ? undefined : modelDoor(this.outer(b), e.at);
    const shop = !drawn && !model ? this.shops.find(this.ctx.services.signage, b.id, e, from) : null;
    if (shop && level(shop.door)) { drawn = shop.door; t = shop.t; }
    const y = low ?? this.ctx.services.world?.groundY(e.at[0], e.at[1]) ?? this.ctx.geo.height(e.at[0], e.at[1]);
    const d = streetDoor(b, e, y, t, drawn, spec, model, from);
    if (drawn && shop?.fixed) d.exact = false;
    if (!drawn && low === undefined && model?.y === undefined) d.y = this.sill(d, y);
    return d;
  }
  private sill(d: PortalDoor, y: number) {
    const [fx, fz] = yawForward(d.yaw), p = this.ctx.services.player?.position, top = Math.max(y, p && p.y < y + 3 ? p.y : y) + 1.2;
    const hit = this.ctx.physics?.raycast?.({ x: d.at[0] - fx * 0.8, y: top, z: d.at[1] - fz * 0.8 }, { x: 0, y: -1, z: 0 }, 4, GROUP.static | GROUP.ground);
    return hit ? hit.point.y : y;
  }
  private seat(d: PortalDoor): PortalDoor {
    const [fx, fz] = yawForward(d.yaw), from = 1.5;
    const hit = this.ctx.physics?.raycast?.({ x: d.at[0] - fx * from, y: d.y + 1.2, z: d.at[1] - fz * from }, { x: fx, y: 0, z: fz }, 3.5, GROUP.static);
    if (hit && hit.dist > 0.05 && Math.abs(hit.normal.x * fx + hit.normal.z * fz) > 0.8) d.at = [d.at[0] + fx * (hit.dist - from), d.at[1] + fz * (hit.dist - from)];
    return d;
  }

  private exitDoor(f: Floor, e: Exit): { door: PortalDoor; out: Entrance } {
    const mark = markOf(e), out = this.wayOut(f, e), m = mark ?? { at: e.door.at, n: e.door.n, w: e.door.w - 0.12, h: e.door.h - 0.06, leaves: (e.door.w > 1.7 ? 2 : 1) as 1 | 2, wood: false };
    const fr = f.plan.frame, outer = streetDoor(f.R.b, out, f.y, this.tenant(f.R.b.id, out.at)), wide = m.w > 2.8;
    const door = plainDoor(fr.toWorld(...m.at), f.y, yawFromDir(-m.n[0], -m.n[1]) + fr.angle, {
      width: wide ? 2.4 : m.w, height: m.h, leaves: m.leaves, kind: outer.kind === 'sliding' && m.leaves === 2 ? 'sliding' : 'glass',
      finish: m.wood ? 'glazed_wood' : 'glass', color: m.wood ? 0x5a3a24 : 0x6a6c70, hinge: -1, exact: !!mark && !wide,
    });
    return { door: applySpec(gradeDoor(f.plan, e, door), unplaced(this.spec(f.R.b, out.at)), true), out };
  }

  private ahead(by: number, o: Partial<PortalDoor> = {}): PortalDoor {
    const P = this.ctx.services.player, [fx, fz] = yawForward(P.cameraYaw ?? P.yaw), p = P.position;
    return this.seat(plainDoor([p.x + fx * by, p.z + fz * by], p.y, P.cameraYaw ?? P.yaw, o));
  }

  find(o: Owner, sound?: string): Via {
    this.o = o;
    const I = this.ctx.interactions, p = this.ctx.services.player.position, me = xz(p);
    const used: ActivePrompt | undefined = I.using ?? I.active?.find((q) => q.action === 'interact');
    const at = used?.item.at, spot = used ? (typeof at === 'function' ? at() : at) : p, here = spot ? xz(spot) : me;
    const label = used?.label ?? '';
    if (!o.inside) {
      if (sound) return { any: true };
      const t = nearest(o.shown.keys(), (q) => (q.at === at ? -1 : Math.hypot(q.at.x - here[0], q.at.z - here[1]) + Math.abs(q.at.y - (spot ?? p).y) * 0.1), 4);
      return t ? { enter: t } : { any: true };
    }
    const h = o.hero, f = o.live, high = (spot ?? p).y;
    if (h) {
      const s = h.spec;
      if (!sound) {
        if (!spot || !s.exits.length) return { any: true };
        const x0 = s.exits[0];
        if (used?.item.radius === 1.8 && gap(here, s.spawn.at) < 0.01) return { hero: x0 };
        const off = (x: HeroExit) => gap(leaveAt(x), here) + Math.abs(x.at.y - high) * 4;
        return { hero: nearest(s.exits, off)! };
      }
      const lift = sound === 'elevator_ding', up = / up\b/.test(label), down = / down\b/.test(label);
      const off = (k: HeroHop) => {
        if ((k.kind === 'elevator') !== lift) return Infinity;
        const lean = k.to.level - k.at.level;
        const wrong = !lift && (k.label ? k.label !== label : (up && lean <= 0) || (down && lean >= 0));
        return gap(k.at.at, here) + Math.abs(k.at.y - high) * 4 + (wrong ? 1 : 0);
      };
      const k = nearest(s.hops, off, lift ? 14 : 3);
      return k ? { hop: k } : {};
    }
    if (!f) return { any: true };
    const { plan } = f;
    if (!sound) {
      const free = plan.exits.filter((e) => !f.ways.some((w) => w.exit === e));
      if (!spot || !free.length) return { any: true };
      const off = (e: Exit) => {
        const n = e.door.n, d = Math.min(1, gap(e.spot, e.door.at));
        const a = gap(world(f, [e.door.at[0] + n[0] * d, e.door.at[1] + n[1] * d]), here);
        return e.land ? Math.min(a, gap(world(f, [e.land[0] - n[0], e.land[1] - n[1]]), here)) : a;
      };
      return { exit: nearest(free, off)! };
    }
    if (sound === 'elevator_ding') {
      const k = nearest(plan.links.filter((q) => q.kind === 'elevator'), (q) => gap(world(f, q.spot), me));
      return k ? { link: k, up: !/ down\b/.test(label) } : {};
    }
    const up = / up to /.test(label);
    if (up || / down to /.test(label) || !used) {
      const exact = (q: PLink) => gap(world(f, q.spot), here);
      const links = plan.links.filter((q) => q.kind !== 'elevator' && (!used || (up ? q.up : q.down)));
      const k = nearest(links, exact, 0.05) ?? nearest(links, (q) => gap(world(f, arrival(plan, q).at), here), used ? 0.5 : 3);
      if (k) return { link: k, up: up || (!used && k.up) };
    }
    const w = nearest(f.ways, (q) => gap(world(f, q.spot), here), 0.5);
    return w ? { to: w.to, through: w.exit } : {};
  }

  describe(v: Via): Crossing {
    const o = this.o;
    if ('enter' in v) {
      const { b, e } = v.enter, h = this.heroFor(b.id, e), x = h ? exitFor(h.spec, e) : undefined, spec = this.spec(b, e.at, x, false, h);
      return { way: 'enter', space: h ? 'hero' : 'generated', buildingId: b.id, asset: h?.spec.id, exit: x?.id, door: this.street(b, e, this.here(), spec), street: { at: e.at, yaw: e.yaw }, spec };
    }
    const st = o.inside;
    if (!st) return { way: 'enter', space: 'generated', buildingId: '', door: this.ahead(1.4, PASSAGE), glide: true };
    const h = o.hero, f = o.live, base = { buildingId: st.building.id, space: h ? 'hero' as const : 'generated' as const, asset: h?.spec.id };
    if ('exit' in v && f) {
      const { door, out } = this.exitDoor(f, v.exit);
      return { ...base, way: 'leave', door, street: { at: out.at, yaw: out.yaw }, spec: this.spec(st.building, out.at) };
    }
    if ('hero' in v && h) {
      const x = v.hero, spec = this.spec(st.building, x.door.at, x, true, h), outer = streetDoor(st.building, x.door, x.at.y, this.tenant(st.building.id, x.door.at));
      const { width, leaves } = fit(x.width, outer.finish, outer.kind === 'sliding' ? 2 : undefined);
      const kind = outer.kind === 'swing' || outer.kind === 'double' ? (leaves === 2 ? 'double' : 'swing') : outer.kind;
      const door = applySpec(plainDoor(x.at.at, x.at.y, x.at.yaw, { width: kind === 'sliding' ? Math.max(width, 1.8) : width, leaves, height: Math.max(2.1, Math.min(exitHeight(this.ctx.assets?.get?.(h.spec.id), x.id) ?? 2.3, 2.8)), finish: outer.finish, color: outer.color, hinge: 1, kind }), spec, true, this.here());
      return { ...base, way: 'leave', exit: x.id, door, spec, street: { at: x.door.at, yaw: x.door.yaw }, room: h.describe().object };
    }
    if ('hop' in v) {
      const k = v.hop, lift = k.kind === 'elevator';
      const door: PortalDoor = this.ahead(1.4, lift ? { kind: 'sliding', finish: 'elevator', width: 1.3, leaves: 2, color: 0xb4b8bc } : k.kind === 'door' && k.exact ? { finish: 'wood' } : PASSAGE);
      if (!lift && k.to.level !== k.at.level) door.climb = k.to.level > k.at.level ? 'up' : 'down';
      return { ...base, way: 'within', door };
    }
    if ('link' in v && f) {
      const k = v.link, fr = f.plan.frame, lift = k.kind === 'elevator', m = lift || k.kind === 'stairs' ? markOf(k) : undefined;
      const look: Partial<PortalDoor> = lift ? { kind: 'sliding', finish: 'elevator', width: 1.24, leaves: 2, color: 0xb8bcc0 } : { kind: 'swing', finish: 'metal', color: 0x5a6068, width: 1.1, leaves: 1 };
      const door = m ? plainDoor(fr.toWorld(...m.at), f.y, yawFromDir(-m.n[0], -m.n[1]) + fr.angle, { ...look, height: m.h, exact: true }) : this.ahead(1.4, lift ? look : PASSAGE);
      door.climb = v.up ? 'up' : 'down';
      return { ...base, way: 'within', door };
    }
    if ('any' in v) return { ...base, way: 'leave', door: this.ahead(1.4, PASSAGE), glide: true };
    const to = 'to' in v ? v.to : undefined, h2 = to ? this.heroFor(to) : null;
    const c = { ...base, buildingId: h2?.spec.b.id ?? to ?? base.buildingId, space: h2 ? 'hero' as const : base.space, asset: h2?.spec.id ?? base.asset, way: 'within' as const };
    if (f && 'through' in v && v.through && markOf(v.through)) return { ...c, door: this.exitDoor(f, v.through).door };
    return { ...c, door: this.ahead(1.4, PASSAGE) };
  }
}

const known = new WeakMap<Ctx, Doorways>();

export function doorway(ctx: Ctx, o: Owner, sound?: string): ((go: () => Promise<unknown>) => Promise<void>) | null {
  const run = ctx && portalsFor(ctx).crossing;
  if (!run || ctx.services.homes?.busy) return null;
  let d = known.get(ctx);
  if (!d) known.set(ctx, (d = new Doorways(ctx)));
  try { const c = stairCrossing(ctx, o.inside?.building.id) ?? d.describe(d.find(o, sound)); return (go) => run(c, go); }
  catch (e) { console.warn('[interiors] doorway', e); return null; }
}
