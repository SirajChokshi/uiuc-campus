
import { gateOf } from './walkstair-gate.ts';
import type * as THREE from 'three/webgpu';
import { refreshQueries, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor } from '../api.ts';
import { Held, type Live, type Owner } from '../ewperf/inwalk-hold.ts';
import type { Npc } from '../furnish.ts';
import type { Hero } from '../hero.ts';
import type { HeroHop } from '../hero-spec.ts';
import type { Interiors } from '../index.ts';
import { fillAhead } from '../sc-fill/travel.ts';
import type { Carve } from '../carve.ts';
import { fitNow, fittedOf } from './beside-plan.ts';
import { capStairEnds } from './walkstair-doors.ts';
import { capDoors, capPending, capSettled, capShut, isCapDoor } from './staircore-cap.ts';
import { TRAP, capWayOut } from './staircore-escape.ts';
import { doorShut } from './staircore-spec.ts';
import { openKeeps } from './tall-keep.ts';
import { approach, pairOf } from './walkstair-ahead.ts';
import { followGuards } from './tall-guard.ts';
import { setBoth } from './walkstair-both.ts';
import { Below, belowSpace, climbed } from './walkstair-below.ts';
import { Clear, clearSpace } from './walkstair-clear.ts';
import { Climb, type CoreFloors } from './walkstair-core.ts';
import { beginCrossing, endCrossing } from './walkstair-cross.ts';
import { Kept } from './walkstair-kept.ts';
import { holdNow, noteWalkCollider } from './walkstair-hold.ts';
import { refuseLids } from './walkstair-lid.ts';
import { OnStair } from './walkstair-on.ts';
import { landingOf } from './walkstair-doors.ts';
import { laidOn, misses } from './walkstair-plan.ts';
import { accept, buildRefusal, refusal, refusals, refuse } from './walkstair-why.ts';
import { meets, wellFor, wellsOn } from './walkstair-plan.ts';
import { CoreSight, isCap } from './walkstair-seen.ts';
import { hiddenIn } from './walkstair-parts.ts';
import { drumCore } from './tall-core.ts';
import { shareOf, type Share } from './walkstair-share.ts';
import { Sides } from './walkstair-sides.ts';
import { Stacked } from './walkstair-stacked.ts';
import { Through } from './walkstair-through.ts';
import { beyond, setWalking, sideAfter, stairGap, walksOf, type WalkStair } from './walkstair-spec.ts';

type Open = Owner & {
  hero: Interiors['hero']; walked: Interiors['walked']; came: Interiors['came']; entrances: Interiors['entrances'];
  dropHero: Interiors['dropHero']; enterHero: Interiors['enterHero']; light: Interiors['light']; update: Interiors['update']; late: Interiors['late'];
};
type Floor = Held | Kept;

const NEAR = 25, HURRY = 10, FAR = 45;
const AGAIN = 8;
const BESIDE = 12, AWAY = 18;
const NEXT = 16, PAST = 20;

const tag = (id: string) => ({ kind: 'interior', id, ref: id });

export function hostWalks(ctx: Ctx, svc: object) {
  const O = svc as Open;
  if (typeof O.load !== 'function' || typeof O.update !== 'function' || !O.heroes) return;
  hosts.set(svc, new Walks(ctx, O));
}
const hosts = new WeakMap<object, Walks>();
export const letWalksGo = (svc: object) => hosts.get(svc)?.release();

class Walks {
  private ctx: Ctx; private O: Open;
  private B: { load: Open['load']; put: Open['put']; unload: Open['unload']; dropHero: Open['dropHero']; use: Owner['lib']['use'] };
  private floor: Floor | null = null;
  private second: { f: Floor; level: number; stood: boolean; sides: Sides } | null = null;
  private spare: Sides;
  private climb = new Climb();
  private on = new OnStair();
  private stacked = new Stacked();
  private passed = new Through();
  private core: CoreFloors | null = null;
  private share: Share<object>;
  private hero: Hero | null = null;
  private level = 0;
  private crossing: 'in' | 'out' | null = null;
  private refused = new WeakSet<HeroHop>();
  private later = 0;
  private gates = new Map<WalkStair, RAPIER.Collider>();
  private gateOf: Hero | null = null;
  private shown: (() => void)[] = [];
  private npcs = new WeakMap<object, Npc[]>();
  private loading: Hero | null = null;
  private opened = new Set<WalkStair>();
  private holder = false;
  private stood = false;
  private sides: Sides;
  private dt = 0;
  private gateSide = 1;
  private seen: Hero | null = null;
  private capSeen = new WeakMap<object, { items: unknown; n: number; ends: number }>();
  private why = '';
  private sight = new CoreSight();
  private undrawn = new Set<Live>();
  private clears: { l: Live; c: Clear }[] = [];
  private belows = new Map<Live, { c: Carve | null; b: Below | null; up: boolean }>();
  private cleared = '';
  private next = 0;
  private look = 0;
  private moves = 0;
  private told() {
    const s = this.state(), refused = this.seen ? refusals(this.seen.spec.id) : {};
    return { ...s, why: s.why || (s.open.length ? '' : this.why || Object.values(refused)[0] || ''), refused };
  }
  private see(h: Hero) {
    if (this.seen === h) return;
    this.seen = h;
    this.why = Object.values(refusals(h.spec.id))[0] ?? '';
  }
  private no(h: Hero, w: WalkStair, why: string) { refuse(h.spec.id, w.hop.id, why); this.why = why; }

  constructor(ctx: Ctx, O: Open) {
    this.ctx = ctx; this.O = O;
    this.sides = new Sides(ctx, O, (l) => this.floor?.live === l);
    this.spare = new Sides(ctx, O, (l) => this.floor?.live === l, false);
    const light = O.light.bind(O);
    O.light = (l) => { if (this.floor?.live === l) this.sides.show(l); else light(l); };
    this.B = { load: O.load.bind(O), put: O.put.bind(O), unload: O.unload.bind(O), dropHero: O.dropHero.bind(O), use: O.lib.use.bind(O.lib) };
    this.share = shareOf(O, O.surf, this.B.use, O.lib);
    const update = O.update.bind(O), late = O.late.bind(O), populate = O.populate.bind(O), enterHero = O.enterHero.bind(O), furnish = O.setFurniture.bind(O);
    O.update = (dt) => {
      try { this.update(dt); this.dt = dt; this.clear(); } catch (err) { console.warn('[interiors] walkable stair', err); this.drop(); }
      update(dt);
    };
    O.late = () => { late(); if (this.hero?.parked) this.hero.late(); };
    O.populate = (l, npcs) => { this.npcs.set(l.plan, npcs); populate(l, npcs); };
    O.lib.use = (keys, first, gently) => (this.floor?.state !== 'inside' && this.floor && !this.floor.over && ![...keys].length && this.hero && (this.O.hero === this.hero || this.crossing) ? Promise.resolve() : this.B.use(this.second ? this.share.all(keys) : keys, first, gently));
    O.dropHero = (keep) => {
      const h = this.O.hero;
      if (h && h === this.hero && keep && this.floor && !this.floor.over) {
        const p = this.ctx.services.player.position, w = this.stairs(h).sort((a, b) => stairGap(a, p) - stairGap(b, p))[0];
        if (w) { this.O.hero = null; this.park(h, w); return; }
      }
      if (h && h === this.hero) this.drop();
      this.B.dropHero(keep);
    };
    O.load = (R, f, at, prev, door) => {
      if (this.second?.f.f === f && !prev) this.swap();
      this.dropSecond();
      const F = this.floor;
      if (F) this.share.show(F, true);
      if (!F) return this.B.load(R, f, at, prev, door);
      if (!prev && F.state !== 'inside' && !F.over && F.R === R && F.f === f) {
        const take = () => {
          this.whole(F.live);
          this.unshow();
          this.redraw(F.live);
          return F.take();
        };
        if (F.state === 'ready') return Promise.resolve(take());
        return F.rush().then((ok) => {
          if (ok && this.floor === F) return take();
          this.drop();
          return this.B.load(R, f, at, prev, door);
        });
      }
      this.drop();
      return this.B.load(R, f, at, prev, door);
    };
    O.put = (at, yaw, y, out) => (this.crossing === 'in' && !out ? Promise.resolve() : this.B.put(at, yaw, y, out));
    O.unload = () => {
      const F = this.floor, l = this.O.live;
      if (l && this.crossing !== 'out') this.sides.unloaded(l);
      if (l && F?.state === 'inside' && F.live === l) {
        if (this.crossing === 'out') { F.park(); return; }
        this.drop();
      } else if (l && this.hero?.parked) this.drop();
      this.B.unload();
    };
    O.enterHero = (h, o, via) => {
      this.passed.reset();
      if (this.hero && this.hero !== h) this.drop();
      if (this.hero === h && h.parked) {
        this.hero = null;
        this.drop();
        h.hide();
      }
      return enterHero(h, o, via);
    };
    O.setFurniture = (id, items) => { this.dropSecond(); if (this.floor?.state === 'inside') { const F = this.floor; this.share.keep(() => F.dispose(), F); this.floor = null; } furnish(id, items); };
    (globalThis as { __walkStairs?: unknown }).__walkStairs = { state: () => ({ ...this.told(), undrawn: [...this.undrawn].map((l) => l.plan.floor.level) }), landing: (id: string) => this.landing(id) };
  }

  release() { if (!this.O.hero) this.drop(); }

  private landing(id: string) {
    const p = this.O.live?.plan;
    if (!p) return null;
    const list = laidOn(p), l = list.find((q) => q.w.id === id);
    return l ? landingOf(p, list, l) : null;
  }

  private state() {
    return { floor: this.floor?.state ?? null, why: this.floor?.why ?? '', level: this.level, parked: !!this.hero?.parked, cleared: this.clears.reduce((n, q) => n + q.c.cut, 0), clearing: this.clears.some((q) => q.c.busy) || this.next < this.clears.length || [...this.belows.values()].some((q) => q.b?.c.busy), below: [...this.belows.values()].reduce((n, q) => n + (q.b?.c.cut ?? 0), 0), stood: this.stood, open: [...this.opened].map((w) => w.hop.id), gates: this.gates.size, ...this.sides.stats, second: this.second ? { floor: this.second.f.state, level: this.second.level, stood: this.second.stood } : null };
  }

  private clear() {
    const h = this.hero, g = h?.loaded, list: Live[] = [];
    if (g) {
      const a = this.O.hero ? (this.stood ? this.floor?.live : null) : this.O.live, b = this.second?.stood ? this.second.f.live : null;
      if (a && !this.undrawn.has(a)) list.push(a);
      if (b && b !== a && !this.undrawn.has(b)) list.push(b);
    }
    const k = g ? `${g.group.id}` : '', moves = g?.parts?.moves ?? 0;
    if (k !== this.cleared) this.unclear();
    if (h && g) {
      h.folding = true;
      h.unfold = () => { this.unclear(); h.folding = false; };
      if (h.foldDue()) { this.unclear(); h.fold(true); }
      h.fold();
    }
    if (h && this.below(h, list)) this.unclear();
    this.cleared = k;
    let same = 0;
    while (same < this.clears.length && list.includes(this.clears[same].l)) same++;
    for (const q of this.clears.splice(same).reverse()) q.c.end();
    this.next = Math.min(this.next, same);
    if (h) for (const l of list) if (!this.clears.some((q) => q.l === l)) this.clears.push({ l, c: new Clear(clearSpace(h.spec, l.plan, l.y, this.belows.get(l)?.b?.C.prisms)) });
    for (const q of this.clears) q.c.follow();
    this.look -= this.dt;
    if (moves !== this.moves || this.look <= 0) {
      if (this.clears.length === 1 || (this.clears.length === 2 && this.next < 2)) { this.next = 0; this.moves = moves; this.look = 1; }
      else if (this.clears.length === 2 && !this.clears[1].c.busy) {
        if (moves !== this.moves && h) { this.clears[1].c.end(); this.clears[1].c = new Clear(clearSpace(h.spec, this.clears[1].l.plan, this.clears[1].l.y, this.belows.get(this.clears[1].l)?.b?.C.prisms)); this.next = 0; }
        else this.next = 1;
        this.moves = moves; this.look = 1;
      }
    }
    if (g && this.next < this.clears.length && !this.clears.some((q) => q.c.busy)) this.clears[this.next++].c.add(g.group);
  }
  private below(h: Hero, list: Live[]) {
    const p = this.ctx.services.player.position;
    let moved = false;
    for (const [l, q] of this.belows) if (!list.includes(l)) { q.b?.end(); this.belows.delete(l); }
    for (const l of list) {
      let q = this.belows.get(l);
      if (!q) this.belows.set(l, (q = { c: belowSpace(h.spec, l.plan, l.y), b: null, up: false }));
      if (!q.c) continue;
      q.up = !p || this.O.hero !== h || p.y > l.y - 0.8 || climbed(this.stairs(h, l.plan.floor.level), p, q.up, this.on.now);
      if (q.up && q.b) { q.b.end(); q.b = null; moved = true; }
      else if (!q.up && !q.b) { q.b = new Below(q.c); moved = true; }
      q.b?.update(l.built.group, this.dt);
    }
    return moved;
  }
  private whole(l: Live | null) {
    const q = l && this.belows.get(l);
    if (!q) return;
    if (q.b) { q.b.end(); this.unclear(); }
    this.belows.delete(l!);
  }
  private unclear() {
    for (const q of this.clears.reverse()) q.c.end();
    this.clears = [];
    this.cleared = '';
    this.next = 0;
    this.moves = 0;
  }

  private stairs(h: Hero, level = this.level) { return walksOf(h.spec).filter((w) => w.hop.to.level === level && !this.refused.has(w.hop) && !capShut(w.hop)); }

  private update(dt: number) {
    const { O, ctx } = this, p = ctx.services.player?.position;
    if (!p) return;
    if (!this.holder && O.memory) this.holdMemory();
    this.floor?.tick(dt);
    this.second?.f.tick(dt);
    this.dt = dt;
    this.sides.follow();
    this.second?.sides.follow();
    if (!O.hero) this.passed.reset();
    else if (this.crossing || O.transit || O.fading || O.moving) this.passed.follow(walksOf(O.hero.spec), p);
    if (this.crossing || O.transit || O.fading || O.moving) return;
    if (this.floor?.over) this.drop();
    if (O.hero) this.authored(O.hero);
    else if (O.live && O.inside) this.generated(O.live);
    else if (this.hero || this.floor || this.gates.size) { this.through.clear(); this.drop(); this.bar(null, []); }
  }

  private holdMemory() {
    const m = this.O.memory!, was = m.holder;
    this.holder = true;
    m.holder = () => (this.floor && !this.floor.over && this.floor.state !== 'inside' ? 'entering' : was?.() ?? null);
  }

  private authored(h: Hero) {
    const all = walksOf(h.spec);
    this.see(h);
    if (all.length) noteWalkCollider(h.spec, h.loaded);
    if (this.hero && (this.hero !== h || this.floor?.state === 'inside')) this.drop();
    if (!all.length) { this.bar(null, []); return; }
    this.through.clear();
    const p = this.ctx.services.player.position, ok = all.filter((w) => !this.refused.has(w.hop) && !this.O.heroes.inward(w.hop) && (!doorShut(w.hop) || capPending(w.hop)));
    for (const w of all) if (this.O.heroes.inward(w.hop)) this.no(h, w, 'closed: an inner authored interior claims this stair');
    const on = this.on.follow(h.spec, ok, p, h.loaded, this.floor ? this.level : undefined);
    this.passed.follow(all, p, on);
    const core = (this.core = this.climb.floors(h.spec, ok, p, on));
    const near = core ? { w: core.first, d: core.gap(core.first) } : on ? { w: on, d: 0 } : ok.map((w) => ({ w, d: approach(h.spec, w, p) })).sort((a, b) => a.d - b.d)[0];
    const gapTo = (level: number) => {
      if (on?.hop.to.level === level) return 0;
      const w = core?.doors.find((q) => q.hop.to.level === level);
      return w ? core!.gap(w) : Math.min(...ok.filter((q) => q.hop.to.level === level).map((q) => approach(h.spec, q, p)));
    };
    if (on) this.keepOn(on);
    if (core) this.along(h, core);
    else if (this.floor && !on) {
      const d = gapTo(this.level);
      const other = near && near.w.hop.to.level !== this.level && near.d < NEAR && (near.d + 6 < d || (near.d < 1.5 && d > near.d + 0.5));
      if (this.second?.stood && near?.w.hop.to.level === this.second.level && near.d + 0.3 < d) this.swap();
      else if (this.second && near?.w.hop.to.level === this.second.level && !this.second.stood) this.second.f.hurry();
      else if (d > FAR || other) this.drop();
    }
    if (!this.floor && near && near.d < NEAR && this.ctx.time >= this.later) this.start(h, near.w);
    const F = this.floor;
    if (F) {
      if (F.state === 'ready') this.show(h, F);
      else {
        const d = gapTo(this.level);
        F.near(d / 4);
        if (d < HURRY) F.hurry();
      }
    }
    if (F && this.stood) this.beside(h, ok, on);
    if (this.stacked.hold(this.stood ? this.floor?.live : null, this.second?.stood ? this.second.f.live : null)) refreshQueries(this.ctx.physics);
    if (F?.live && this.stood) this.keepCaps(h, F.live);
    if (this.second?.f.live && this.second.stood) this.keepCaps(h, this.second.f.live);
    const open = this.stood ? this.stairs(h).filter((w) => this.capOut(h, w)) : [], more = this.second?.stood ? this.stairs(h, this.second.level).filter((w) => this.capOut(h, w)) : [], both = [...open, ...more];
    this.open(h, both);
    this.bar(h, all.filter((w) => !both.includes(w) && !this.O.heroes.inward(w.hop)));
    if (this.stood && F?.live) this.guards(h, F.live, this.second?.stood ? this.second.f.live : null);
    this.sides.update(this.dt, h, this.stood ? F?.live ?? null : null, open);
    if (this.second) this.second.sides.update(this.dt, h, this.second.stood ? this.second.f.live : null, more);
    if (!this.O.free()) return;
    const w = both.find((q) => this.passed.crossed(q, p));
    if (w && more.includes(w)) this.swap();
    if (w) void this.enter(h, w);
  }

  private keepOn(on: WalkStair) {
    const level = on.hop.to.level;
    if (!this.floor || this.level === level) return;
    if (this.second?.level === level && !this.second.f.over) this.swap();
    else this.drop(undefined, true);
  }

  private along(h: Hero, core: CoreFloors) {
    if (!this.floor) return;
    const first = core.first.hop.to.level, next = core.next?.hop.to.level, S = this.second;
    const wanted = (level: number) => level === first || level === next;
    if (!wanted(this.level)) {
      if (S && !S.f.over && wanted(S.level)) this.swap();
      else { this.drop(undefined, true); return; }
    } else if (this.level === next && S?.level === first && !S.f.over && (S.stood || !this.stood)) this.swap();
    if (this.second && next !== undefined && !wanted(this.second.level)) {
      this.dropSecond();
      if (this.stood) this.both(h, this.floor.live!);
    }
  }

  private beside(h: Hero, ok: WalkStair[], on: WalkStair | null) {
    const p = this.ctx.services.player.position, S = this.second, core = this.core;
    if (S) {
      const onward = core?.next ? core.doors.find((w) => w.hop.to.level === S.level) ?? core.next : undefined;
      const d = onward ? core!.gap(onward) : Math.min(...this.stairs(h, S.level).map((w) => stairGap(w, p)));
      if (S.f.over || d > (onward ? PAST : AWAY)) { this.dropSecond(); this.both(h, this.floor!.live!); return; }
      if (S.stood) return;
      if (S.f.state === 'ready' && S.f.live) {
        S.f.stand(true);
        S.stood = true;
        S.sides.show(S.f.live, 60);
        this.sight.follow(h.spec, p);
        this.draw(S.f.live, S.sides, this.sight.draws(this.stairs(h, S.level), S.level, p));
        S.sides.join(h, S.f.live, this.stairs(h, S.level));
        this.share.show(this.floor!, true);
        this.both(h, this.floor!.live!);
        refreshQueries(this.ctx.physics);
      } else {
        S.f.near(d / 4);
        if (core?.next || d < HURRY) S.f.hurry();
      }
      return;
    }
    if (this.ctx.time < this.later) return;
    let w: WalkStair | undefined;
    if (core?.next) {
      w = core.next.hop.to.level === this.level ? core.first : core.next;
      if (core.gap(w) >= NEXT) return;
    }
    else {
      w = (on && pairOf(on, ok)) || this.stairs(h).filter((q) => stairGap(q, p) < BESIDE).sort((a, b) => stairGap(a, p) - stairGap(b, p)).map((q) => pairOf(q, ok)).find(Boolean);
      if (!w || stairGap(w, p) >= (on ? AWAY : BESIDE)) return;
    }
    const level = w.hop.to.level, F = this.hold(h, w);
    this.second = { f: F as Floor, level, stood: false, sides: this.spare };
    if (core?.next) F.hurry();
    void F.done.then((built) => this.built(h, w!, F, built));
  }

  private built(h: Hero, w: WalkStair, F: Held, ok: boolean) {
    if (ok && F.live) this.share.built(F, F.live);
    const level = w.hop.to.level, mine = this.floor === F, other = this.second?.f === F;
    if (!mine && !other) return;
    if (ok) { if (mine) this.why = ''; return; }
    const refused = F.why === 'stair' || F.why === 'door' || F.why === 'home';
    const list = walksOf(h.spec).filter((q) => q.hop.to.level === level && !this.refused.has(q.hop) && (!capShut(q.hop) || capPending(q.hop)));
    if (refused) for (const q of list) { this.refused.add(q.hop); this.no(h, q, refusal(h.spec.id, q.hop.id) ?? buildRefusal(F.why, level)); }
    else this.later = this.ctx.time + AGAIN;
    if (other) { this.dropSecond(); return; }
    if (!refused) for (const q of list) this.no(h, q, buildRefusal(F.why, level));
    this.why = refusal(h.spec.id, w.hop.id) ?? buildRefusal(F.why, level);
    if (this.second && !this.second.f.over) { this.swap(); this.dropSecond(); return; }
    this.drop(undefined, true);
  }

  private swap() {
    const S = this.second, F = this.floor;
    if (!S || !F) return;
    this.second = { f: F, level: this.level, stood: this.stood, sides: this.sides };
    this.spare = this.sides;
    this.floor = S.f; this.level = S.level; this.stood = S.stood; this.sides = S.sides;
    this.share.show(S.f);
    if (this.core && this.stood && this.hero && S.f.live) this.both(this.hero, S.f.live);
  }

  private dropSecond() {
    const S = this.second;
    if (!S) return;
    if (this.stacked.end()) refreshQueries(this.ctx.physics);
    this.second = null;
    if (S.f.live && followGuards(S.f.live.plan, [])) refreshQueries(this.ctx.physics);
    this.whole(S.f.live);
    S.sides.end();
    this.redraw(S.f.live);
    this.spare = S.sides;
    this.share.keep(() => S.f.dispose(), S.f);
  }

  private start(h: Hero, w: WalkStair) {
    const level = w.hop.to.level;
    (globalThis as { __inwalk?: { release?(): void } }).__inwalk?.release?.();
    this.hero = h; this.level = level;
    const F = this.hold(h, w);
    this.floor = F;
    void F.done.then((ok) => this.built(h, w, F, ok));
  }

  private hold(h: Hero, w: WalkStair) {
    const { O, ctx } = this, id = h.spec.b.id, level = w.hop.to.level;
    const ents = O.entrances(h.spec.b), door = ents[0] ?? { at: w.at, yaw: w.yaw };
    const at = beyond(w, Math.min(1, w.landing / 2));
    noteWalkCollider(h.spec, h.loaded);
    const key = {};
    const use = this.share.models(key) as typeof this.B.use;
    const F: Held = new Held(ctx, O, {
      admit: () => true, settled: () => {},
      stair: {
        floor: (R) => {
          const f = R.L.floors.find((q) => q.level === level);
          if (!f) { this.no(h, w, refusal(h.spec.id, w.hop.id) ?? `missing: the building has no generated floor ${level}`); return undefined; }
          if (fillAhead(R.L, w.hop, f) !== f) { this.no(h, w, refusal(h.spec.id, w.hop.id) ?? `closed: fill leaves generated floor ${level} closed`); return undefined; }
          fitNow(f);
          for (const q of capDoors(h.spec)) if (q.hop.to.level === level) capSettled(q.hop);
          if (fittedOf(f)) holdNow(f);
          if (wellFor(f, w.hop)) return f;
          this.no(h, w, refusal(h.spec.id, w.hop.id) ?? `build: generated floor ${level} has no well for the stair`);
          if (!this.stairs(h, level).some((q) => wellFor(f, q.hop))) return undefined;
          this.refused.add(w.hop);
          return f;
        },
        at, yaw: w.yaw, also: walksOf(h.spec).filter((q) => q.hop.to.level === level && !this.refused.has(q.hop) && (!capShut(q.hop) || capPending(q.hop))).map((q) => beyond(q, q.landing / 2)),
      },
      usable: (q) => { const ok = this.usable(h, q.st.plan, q.st.y, level); if (!ok) refuseLids(q.R.L, q.f); return ok; },
    }, id, door, 4, use);
    this.share.add(F);
    this.share.name(key, F);
    return F;
  }

  private usable(h: Hero, plan: Live['plan'], y: number, level = this.level) {
    let any = false;
    for (const w of this.stairs(h, level)) {
      const well = wellFor(plan.floor, w.hop);
      const miss = well ? misses(plan, well) : 'the floor has no well for the stair';
      if (well && (this.through.has(w.hop) || (!miss && meets(plan, well))) && Math.abs(y - w.y) < 0.05) { any = true; accept(h.spec.id, w.hop.id); }
      else {
        this.refused.add(w.hop);
        this.no(h, w, refusal(h.spec.id, w.hop.id) ?? (miss ? `build: ${miss}` : `height: generated floor ${level} stands ${Math.abs(y - w.y).toFixed(2)} m off the crossing`));
      }
    }
    return any;
  }

  private show(h: Hero, F: Floor) {
    const l = F.live;
    if (this.stood || !l) return;
    this.stood = true;
    F.stand(true);
    const ph = this.ctx.physics;
    this.sides.show(l);
    this.sight.follow(h.spec, this.ctx.services.player.position);
    this.draw(l, this.sides, this.sight.draws(this.stairs(h), this.level, this.ctx.services.player.position));
    this.both(h, l);
    refreshQueries(ph);
  }

  private unshow() {
    for (const off of this.shown.splice(0)) off();
    this.stood = false;
  }

  private guards(h: Hero, l: Live, also: Live | null) {
    let moved = followGuards(l.plan, h.colliders);
    if (also) moved = followGuards(also.plan, h.colliders) || moved;
    if (moved) refreshQueries(this.ctx.physics);
  }

  private both(h: Hero, l: Live) {
    this.sides.join(h, l, this.stairs(h));
    const also = this.second?.stood ? this.second.f.live : null, list = also ? [...this.stairs(h), ...this.stairs(h, this.second!.level)] : this.stairs(h);
    this.guards(h, l, also);
    setBoth({ hero: h, live: l, wells: list.map((w) => ({ poly: [w.well], lo: Math.min(w.y, w.hop.at.y) - 0.3, hi: Math.max(w.y, w.hop.at.y) + w.height })), ...(also && { also }) });
  }

  private keepCaps(h: Hero, l: Live) {
    const caps = this.stairs(h, l.plan.floor.level).filter((w) => isCapDoor(w.hop));
    if (!caps.length) return;
    const items = l.plan.items, seen = this.capSeen.get(l.plan), ends = capStairEnds(l.plan).length;
    if (seen && seen.items === items && seen.n === items.length && seen.ends === ends) return;
    this.capSeen.set(l.plan, { items, n: items.length, ends });
    for (const w of caps) {
      if (this.through.has(w.hop)) continue;
      const well = wellFor(l.plan.floor, w.hop), miss = well ? misses(l.plan, well) : 'the floor has no well for the stair';
      if (!miss) continue;
      this.refused.add(w.hop);
      this.no(h, w, `build: ${miss}`);
    }
  }

  private capWays = new WeakMap<HeroHop, { ok: boolean; n: number; t: number }>();
  private through = new Set<HeroHop>();
  private capOut(h: Hero, w: WalkStair) {
    if (!isCapDoor(w.hop)) return true;
    const cols = h.colliders;
    if (!cols.length) return false;
    const t = this.ctx.time, seen = this.capWays.get(w.hop);
    if (seen && seen.n === cols.length && t - seen.t < 1 && t >= seen.t) return seen.ok;
    const skip = new Set<number>();
    for (const c of cols) if (h.capBar(c)) skip.add(c.handle);
    for (const c of this.gates.values()) skip.add(c.handle);
    const ok = !!capWayOut(this.ctx.physics, w, skip);
    this.capWays.set(w.hop, { ok, n: cols.length, t });
    if (!ok) this.no(h, w, TRAP);
    else if (refusal(h.spec.id, w.hop.id) === TRAP) accept(h.spec.id, w.hop.id);
    return ok;
  }

  private open(h: Hero, list: WalkStair[]) {
    for (const w of this.opened) if (!list.includes(w)) { setWalking(w.hop, false); this.opened.delete(w); }
    for (const w of list) { setWalking(w.hop, true); this.opened.add(w); }
    for (const w of walksOf(h.spec)) if (!list.includes(w)) h.openStair(w, false);
    const veiled = this.veil(h, list), g = h.loaded?.group, scenery: THREE.Object3D[] = [];
    for (const w of list) {
      h.openStair(w, true);
      if (g && veiled.has(w)) for (const o of hiddenIn(g, w, h.loaded?.parts?.moves, !!drumCore(h.spec))) if (!isCap(o, w)) scenery.push(o);
    }
    if (g && scenery.length) {
      const kept = new Set(list.filter((w) => !veiled.has(w)).flatMap((w) => hiddenIn(g, w, h.loaded?.parts?.moves, !!drumCore(h.spec))));
      for (const o of scenery) if (!kept.has(o)) o.visible = true;
    }
    const kept = openKeeps(h.spec, list);
    h.loaded?.parts?.keep(kept.keep, kept.more, kept.doors);
  }

  private draw(l: Live, sides: Sides, on: boolean) {
    l.built.group.visible = on;
    sides.hush(l, !on);
    if (on) this.undrawn.delete(l); else this.undrawn.add(l);
    return on;
  }
  private redraw(l: Live | null) {
    if (!l || !this.undrawn.delete(l)) return;
    l.built.group.visible = true;
    for (const s of [this.sides, this.spare]) s.hush(l, false);
  }

  private veil(h: Hero, list: WalkStair[]) {
    const p = this.ctx.services.player.position, veiled = new Set<WalkStair>();
    if (this.O.hero !== h) {
      for (const l of this.undrawn) this.redraw(l);
      this.sight.on(h.spec, list, p);
      return veiled;
    }
    this.sight.follow(h.spec, p);
    const F = this.floor, S = this.second;
    const one = list.filter((w) => w.hop.to.level === this.level), two = S ? list.filter((w) => w.hop.to.level === S.level) : [];
    if (this.stood && F?.live && !this.draw(F.live, this.sides, this.sight.draws(one, this.level, p))) for (const w of one) veiled.add(w);
    if (S?.stood && S.f.live && !this.draw(S.f.live, S.sides, this.sight.draws(two, S.level, p))) for (const w of two) veiled.add(w);
    return veiled;
  }

  private bar(h: Hero | null, list: WalkStair[], side = 1) {
    const ph = this.ctx.physics, id = h?.spec.b.id ?? '';
    let moved = false;
    for (const [w, c] of this.gates) if (this.gateOf !== h || this.gateSide !== side || !list.includes(w)) { ph.remove(c); this.gates.delete(w); moved = true; }
    this.gateOf = h; this.gateSide = side;
    for (const w of list) {
      if (this.gates.has(w)) continue;
      const { c, s } = gateOf(w, side);
      this.gates.set(w, ph.addBox(c, s, w.yaw, tag(id)));
      moved = true;
    }
    if (moved) refreshQueries(ph);
  }

  private park(h: Hero, w: WalkStair) {
    this.bar(null, []);
    h.park(w.hop.at);
  }

  private async enter(h: Hero, w: WalkStair) {
    const { O } = this, F = this.floor;
    if (!F?.live) return;
    const k = w.hop;
    this.redraw(F.live);
    this.crossing = 'in';
    beginCrossing();
    const eased = this.sides.light.cross();
    try {
      await O.enterVia(h.spec.b.id, { level: k.to.level, at: k.to.at, yaw: k.to.yaw }, undefined, undefined, k);
    } catch (err) { console.warn('[interiors] walkable stair', err); this.no(h, w, `build: crossing failed (${String(err)})`); }
    this.crossing = null;
    endCrossing();
    if (this.floor === F && O.live && O.live === F.live) {
      eased();
      this.why = '';
      if (isCapDoor(k)) { this.through.add(k); this.refused.delete(k); }
      F.arrived();
      this.both(h, O.live);
      refreshQueries(this.ctx.physics);
      return;
    }
    this.drop();
    if (!O.inside && !O.hero) await O.serial(() => O.enterHero(h, {}, k.at));
  }

  private generated(l: Live) {
    const { O, ctx } = this, f: InteriorFloor = l.plan.floor, wells = wellsOn(f);
    if (!wells.length) { if (this.hero || this.floor) this.drop(); this.bar(null, []); return; }
    const h = O.heroes.of(l.R.b.id).find((q) => !q.broken && wells.some((w) => w.hero === q.spec.id));
    if (!h) return;
    this.see(h);
    if (this.hero !== h || this.level !== f.level) {
      this.drop(l);
      this.hero = h; this.level = f.level;
    }
    if (!this.floor) for (const k of this.through) if (k.to.level === f.level) this.refused.delete(k);
    if (!this.floor) this.keepCaps(h, l);
    if (!this.floor && !this.usable(h, l.plan, l.y)) { refuseLids(l.R.L, f); return; }
    if (this.floor && this.floor.live !== l) { this.drop(); return; }
    const stairs = this.stairs(h);
    if (!stairs.length) { if (capDoors(h.spec).length) this.open(h, []); return; }
    if (!h.parked) {
      if (this.loading !== h) {
        this.loading = h;
        void h.load().then(() => h.ready(stairs[0].hop.at)).then(() => {
          if (this.loading !== h || this.hero !== h || O.hero === h || O.live !== l) return;
          this.park(h, stairs[0]);
              this.both(h, l);
          refreshQueries(ctx.physics);
        }).catch((err) => { for (const w of stairs) { this.refused.add(w.hop); this.no(h, w, `build: the authored interior failed to load (${String(err)})`); } }).finally(() => { if (this.loading === h) this.loading = null; });
      }
      this.open(h, []);
      this.bar(h, stairs, -1);
      return;
    }
    const out = stairs.filter((w) => this.through.has(w.hop) || this.capOut(h, w));
    this.open(h, out);
    this.bar(null, []);
    const p = ctx.services.player.position;
    h.update(this.dt, p);
    this.why = '';
    this.guards(h, l, this.second?.stood ? this.second.f.live : null);
    this.sides.update(this.dt, h, l, out);
    if (!O.free()) return;
    const w = out.find((q) => sideAfter(q, 'generated', p) === 'authored');
    if (w) this.back(h, w, l);
  }

  private back(h: Hero, w: WalkStair, l: Live) {
    const { O, ctx } = this;
    (globalThis as { __inwalk?: { release?(): void } }).__inwalk?.release?.();
    if (!this.floor) { const key = {}; this.floor = new Kept(ctx, O, l, this.npcs.get(l.plan) ?? [], this.share.models(key) as typeof this.B.use); this.share.adopt(this.floor, l); this.share.name(key, this.floor); }
    this.on.take(w);
    this.crossing = 'out';
    beginCrossing();
    const eased = this.sides.light.cross();
    try {
      O.unload();
      O.inside = null; O.walked = null; O.came = null;
      if (O.site.far) O.site.far.visit = null;
      this.unshow();
      this.usable(h, l.plan, l.y);
      this.show(h, this.floor);
      O.hero = h;
      h.unpark(w.hop.at);
      this.through.clear();
      this.passed.reset();
      eased();
    } finally { this.crossing = null; endCrossing(); }
    refreshQueries(ctx.physics);
  }

  private drop(keep?: Live, climbing = false) {
    for (const l of this.undrawn) this.redraw(l);
    if (!climbing && !keep) this.sight.reset();
    this.unclear();
    for (const q of this.belows.values()) q.b?.end();
    this.belows.clear();
    if (!climbing && !keep) { this.climb.reset(); this.on.reset(); }
    this.dropSecond();
    const F = this.floor, h = this.hero;
    this.floor = null; this.hero = null; this.loading = null;
    this.unshow();
    if (F?.live && followGuards(F.live.plan, [])) refreshQueries(this.ctx.physics);
    this.sides.end(keep);
    if (F) this.share.keep(() => F.dispose(), F);
    for (const w of this.opened) setWalking(w.hop, false);
    this.opened.clear();
    if (h) {
      for (const w of walksOf(h.spec)) h.openStair(w, false);
      h.loaded?.parts?.keep([]);
      if (h.parked) h.hide();
    }
    setBoth(null);
    this.bar(null, []);
  }
}
