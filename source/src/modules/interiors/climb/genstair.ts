
import { refreshQueries } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { clearSeated } from '../ewperf/cause-seat-clear.ts';
import { Held, type Live, type Owner } from '../ewperf/inwalk-hold.ts';
import type { Npc } from '../furnish.ts';
import { rectOf, rPoly } from '../geom.ts';
import { openTerrain } from '../../player/body.ts';
import type { Interiors } from '../index.ts';
import { fitNow, fittedOf } from './beside-plan.ts';
import { holdNow } from './walkstair-hold.ts';
import { hideEnd, keepOff, openEnd, stairBox, stairsOf, standFloor, whenOpening, type End } from './genstair-build.ts';
import { LID_BLOCKED, lidBlocks } from './genstair-lid.ts';
import { endOf, runsOn } from './genstair-plan.ts';
import { sunkFor } from './genstair-sink.ts';
import { legAt, legY, sideAfter, wayUp } from './genstair-shape.ts';
import { setBeyond, type Beyond } from './walkstair-both.ts';
import { wellsOn } from './walkstair-plan.ts';
import { landOf } from './walkstair-fit.ts';
import { letWalksGo } from './walkstair.ts';
import { beginCrossing, endCrossing, stairCrossings } from './walkstair-cross.ts';
import { aligned } from './stack-align.ts';
import { clearLowered, clearStairwells } from './stack-clear.ts';
import { Kept } from './walkstair-kept.ts';
import { shareOf, type Share } from './walkstair-share.ts';
import { dipAt } from './walkstair-sides.ts';
import { StairLight } from './walkstair-light.ts';
import { accept, buildRefusal, refusals, refuse } from './walkstair-why.ts';

type Open = Owner & {
  hero: Interiors['hero']; entrances: Interiors['entrances'];
  update: Interiors['update']; travel: Interiors['travel'];
};
type Floor = Held | Kept;
interface Side { F: Floor; level: number; up: boolean; stood: boolean; off: (() => void)[]; lamps: (() => void)[]; wells: Beyond['wells'] }

const NEAR = 18, HURRY = 7, FAR = 35, SHOW = 12;
const AGAIN = 8;
const SEEN = 22;
const SLICE = 3;

export function hostGenStairs(ctx: Ctx, svc: object) {
  const O = svc as Open;
  if (typeof O.load !== 'function' || typeof O.update !== 'function' || typeof O.travel !== 'function' || !O.heroes) return;
  new GenStairs(ctx, O);
}


type Judge = (h: Held) => boolean;
class Judging {
  judge: Judge | null;
  ask: Judge = (h) => this.judge?.(h) ?? false;
  constructor(judge: Judge) { this.judge = judge; }
}
const shower = (l: Live) => (on: boolean) => standFloor(l.plan, l.built.group, on);

const clearOf = (l: Live, above: boolean) => wellsOn(l.plan.floor).map((w) => ({ box: rectOf([...w.well, ...landOf(w)]), lo: l.y - (w.up ? w.rise + 0.5 : above ? 0.5 : 0.2), hi: l.y + (w.up || w.level ? w.height : w.rise + w.height) }));

class GenStairs {
  private ctx: Ctx; private O: Open;
  private B: { load: Open['load']; put: Open['put']; unload: Open['unload']; use: Owner['lib']['use'] };
  private here: Floor | null = null;
  private sides: Side[] = [];
  private crossing = false;
  private later = 0;
  private crossed = 0;
  private off: (() => void)[] = [];
  private npcs = new WeakMap<object, Npc[]>();
  private share: Share<object>;
  private on: Live | null = null;
  private keys = new Map<Floor, object>();
  private judges = new Map<Floor, { judge: Judge | null }>();
  private dipped = false;
  private light: StairLight;
  private holder = false;
  private refused = new Set<string>();
  private failed = new Set<string>();
  private walked = false;
  private onward: boolean | null = null;
  private seen = stairCrossings.count;

  constructor(ctx: Ctx, O: Open) {
    this.ctx = ctx; this.O = O;
    this.light = new StairLight(ctx);
    this.B = { load: O.load.bind(O), put: O.put.bind(O), unload: O.unload.bind(O), use: O.lib.use.bind(O.lib) };
    this.share = shareOf(O, O.surf, this.B.use, O.lib);
    const update = O.update.bind(O), populate = O.populate.bind(O), furnish = O.setFurniture.bind(O);
    O.update = (dt) => {
      try { this.update(dt); } catch (err) { console.warn('[interiors] generated stair', err); const l = O.live; this.drop(); if (l) for (const r of runsOn(l.plan)) this.failed.add(r.j.id); }
      update(dt);
    };
    O.populate = (l, npcs) => { this.npcs.set(l.plan, npcs); if (!aligned(l.R.L) && sunkFor(l.plan.floor)) clearLowered(this.ctx, l); populate(l, npcs); };
    O.lib.use = (keys, first, gently) => this.B.use(this.on ? this.share.all(keys) : keys, first, gently);
    O.load = (R, f, at, prev, door) => {
      if (this.crossing && prev && this.sides[0]?.F.f === f && this.sides[0].F.state === 'ready') {
        this.park(prev);
        return Promise.resolve(this.take());
      }
      this.drop();
      return this.B.load(R, f, at, prev, door).then((l) => { this.shut(l); return l; });
    };
    O.put = (at, yaw, y, out) => (this.crossing && !out ? Promise.resolve() : this.B.put(at, yaw, y, out));
    O.unload = () => {
      if (this.crossing) return;
      this.drop();
      this.B.unload();
    };
    O.setFurniture = (id, items) => { const w = this.walked; this.drop(); this.walked = w; furnish(id, items); };
    whenOpening((p, r) => (this.walked || this.sides.some((s) => s.stood)) && O.live?.plan === p && !this.refused.has(r.j.id) && !this.failed.has(r.j.id));
    (globalThis as { __genStairs?: unknown }).__genStairs = { state: () => this.state() };
  }

  private pin(l: Live) {
    const k = this.share.lend(l);
    this.on = l;
    this.share.pin(k);
    return k;
  }

  private state() {
    const l = this.O.live, b = l && stairsOf(l.plan), [a, c] = this.sides;
    return {
      level: l?.plan.floor.level ?? null, next: a?.F.state ?? null, nextLevel: a?.level ?? null, stood: !!a?.stood, crossed: this.crossed,
      second: c ? { next: c.F.state, nextLevel: c.level, stood: c.stood } : null,
      stairs: (b?.ends ?? []).map((e) => {
        const fr = l!.plan.frame, base = e.run.up ? l!.y : l!.y - e.run.s.rise;
        return {
          id: e.run.j.id, up: e.run.up, open: e.open, form: e.run.s.form, rise: e.run.s.rise,
          way: wayUp(e.run.s).map(([x, y, z]) => { const [u, v] = fr.toWorld(x, z); return [u, base + y, v]; }),
        };
      }),
      refused: l ? refusals(l.R.b.id) : {},
    };
  }

  private update(dt: number) {
    const { O, ctx } = this, p = ctx.services.player?.position;
    if (!p) return;
    if (!this.holder && O.memory) this.hold();
    this.here?.tick(dt);
    for (const s of this.sides) s.F.tick(dt);
    this.share.hold();
    if (this.dipped) openTerrain.add(ctx.physics);
    if (this.crossing || O.transit || O.fading || O.moving) return;
    const l = O.live;
    if (!l || !O.inside || O.hero) { if (this.sides.length || this.here || this.on) this.drop(); this.walked = false; this.seen = stairCrossings.count; return; }
    if ((this.here && this.here.live !== l) || (this.on && this.on !== l)) this.drop();
    if (this.seen !== stairCrossings.count) { this.seen = stairCrossings.count; this.walked = true; }
    const b = stairsOf(l.plan);
    if (!b?.ends.length) { const w = this.walked; if (this.sides.length) this.drop(); this.walked = w; return; }
    const q = l.plan.frame.toLocal(p.x, p.z), floors = l.R.L.floors;
    const on = b.ends.find((e) => this.onStair(l, e, q, p.y));
    const gap = (e: End) => { const a = endOf(e.run); return Math.hypot(a[0] - q[0], a[1] - q[1]); };
    const levelOf = (e: End) => floors[l.plan.index + (e.run.up ? 1 : -1)].level;
    const ends = b.ends.filter((e) => !this.refused.has(e.run.j.id));
    const nearest = (up: boolean) => ends.filter((e) => e.run.up === up).sort((a, c) => gap(a) - gap(c))[0];
    const away = (up: boolean) => { const e = nearest(up); return on?.run.up === up ? 0 : e ? gap(e) : Infinity; };
    const best = on && !this.refused.has(on.run.j.id) ? on : ends.slice().sort((a, c) => gap(a) - gap(c))[0];
    if (on?.open) this.walked = true;
    for (const s of this.sides.slice()) if (s.F.over || (on?.run.up !== s.up && away(s.up) > FAR)) this.dropSide(l, s);
    const [first, second] = this.sides;
    if (second && best && best.run.up === second.up && (on === best || (!on && gap(best) < 1 && away(first.up) > gap(best) + 0.3))) {
      this.sides.reverse();
      this.tell();
    }
    const busy = this.sides.find((s) => s.F.state !== 'ready');
    if (busy && best && busy.up !== best.run.up && !this.sides.some((s) => s.up === best.run.up) && (on === best || (!on && gap(best) < 1 && away(busy.up) > gap(best) + 0.3))) this.dropSide(l, busy);
    if (!this.building() && ctx.time >= this.later) {
      const want = [true, false].filter((up) => !this.sides.some((s) => s.up === up) && away(up) < NEAR).sort((m, n) => away(m) - away(n));
      const e = want.length ? (on?.run.up === want[0] && ends.includes(on) ? on : nearest(want[0])) : undefined;
      if (e) this.start(l, e, levelOf(e));
    }
    if (!this.sides.length) return;
    for (const s of this.sides) {
      const d = away(s.up);
      if (s.F.state === 'ready') {
        if (!s.stood && d < SHOW && (on || d < 4 || !this.walkIn())) this.show(l, s);
        else if (s.stood && d > SHOW + 6) this.hide(l, s);
      } else {
        s.F.near(d / 3);
        if (d < HURRY || (s.up === this.onward && d < SHOW)) s.F.hurry();
      }
    }
    this.light.update(dt, Math.min(...this.sides.map((s) => away(s.up))) < 2);
    const s = on && this.sides.find((q) => q.up === on.run.up);
    if (!s?.stood || !on?.open || !O.free()) return;
    const y = p.y - (on.run.up ? l.y : l.y - on.run.s.rise), side = on.run.up ? 'lower' : 'upper';
    if (sideAfter(on.run.s, side, y) !== side) {
      if (this.sides[0] !== s) this.sides.reverse();
      void this.cross(l, on);
    }
  }

  private hold() {
    const m = this.O.memory!, was = m.holder;
    this.holder = true;
    m.holder = () => (this.building() ? 'entering' : was?.() ?? null);
  }

  private building() { return this.sides.some((s) => !s.F.over && s.F.state !== 'ready'); }

  private walkIn() { return (globalThis as { __inwalk?: { status?(): { state: string } } }).__inwalk?.status?.().state === 'inside'; }

  private onStair(l: Live, e: End, q: [number, number], y: number) {
    const k = legAt(e.run.s, q[0], q[1], 0.1);
    if (k < 0) return false;
    const base = e.run.up ? l.y : l.y - e.run.s.rise, h = legY(e.run.s.legs[k], q[0], q[1]);
    return Math.abs(y - base - h) < 0.6 && (e.run.up ? h > 0.05 : h < e.run.s.rise - 0.05);
  }

  private start(l: Live, e: End, level: number) {
    const { O, ctx } = this, id = l.R.b.id, f = l.R.L.floors.find((q) => q.level === level);
    if (!f) return;
    const fr = l.plan.frame, at = fr.toWorld(...(e.run.up ? e.run.s.head : e.run.s.foot)), door = O.entrances(l.R.b)[0] ?? { at, yaw: 0 };
    const key = {};
    this.pin(l);
    const box = new Judging((h) => { this.share.planned(key, h.st.plan); return this.usable(l, h.st.plan, h.st.y, level); });
    const F = this.held(l.R, f, at, door, key, box.ask);
    this.share.add(key, true);
    this.share.name(key, key);
    this.keys.set(F, key);
    this.judges.set(F, box);
    const s: Side = { F, level, up: e.run.up, stood: false, off: [], lamps: [], wells: [] };
    this.sides.push(s);
    void F.done.then((ok) => {
      this.unjudge(F);
      if (!this.sides.includes(s)) return;
      if (ok && F.live) { this.share.built(key, F.live); return; }
      for (const r of runsOn(l.plan)) if (r.up === e.run.up) this.failed.add(r.j.id);
      if (F.why === 'stair' || F.why === 'home' || F.why === 'unknown' || F.why === 'door') {
        for (const r of runsOn(l.plan)) if (l.R.L.floors[l.plan.index + (r.up ? 1 : -1)].level === level) {
          this.refused.add(r.j.id);
          refuse(id, r.j.id, refusals(id)[r.j.id] ?? buildRefusal(F.why, level));
        }
      } else { this.later = ctx.time + AGAIN; refuse(id, e.run.j.id, buildRefusal(F.why, level)); }
      this.dropSide(l, s);
    });
  }

  private held(R: Live['R'], f: Live['plan']['floor'], at: [number, number], door: ConstructorParameters<typeof Held>[4], key: object, usable: Judge) {
    const id = R.b.id;
    return new Held(this.ctx, this.O, {
      admit: () => true, settled: () => {},
      stair: { R, at, yaw: 0, also: [at], floor: () => { fitNow(f); if (fittedOf(f)) holdNow(f); return f; } },
      usable,
    }, id, door, SLICE, this.share.models(key) as Owner['lib']['use']);
  }

  private unjudge(F: Floor) {
    const box = this.judges.get(F);
    if (box) box.judge = null;
    this.judges.delete(F);
  }

  private usable(l: Live, plan: Live['plan'], y: number, level: number) {
    let any = false;
    for (const r of runsOn(l.plan)) {
      if (l.R.L.floors[l.plan.index + (r.up ? 1 : -1)].level !== level) continue;
      const t = runsOn(plan).find((q) => q.j.id === r.j.id && q.up !== r.up), off = Math.abs(Math.abs(y - l.y) - r.s.rise);
      const blocked = lidBlocks(l.R.L, r.j.i, r.j.low, l.plan, l.plan.rooms[r.room]);
      if (t && off < 0.05 && !blocked) { any = true; this.failed.delete(r.j.id); accept(l.R.b.id, r.j.id); continue; }
      if (blocked) { this.refused.add(r.j.id); refuse(l.R.b.id, r.j.id, LID_BLOCKED); continue; }
      this.refused.add(r.j.id);
      refuse(l.R.b.id, r.j.id, t ? `height: floor ${level} stands ${off.toFixed(2)} m off the stair` : refusals(l.R.b.id)[r.j.id] ?? `build: floor ${level} has no place for this stair`);
    }
    return any;
  }

  private tell() {
    const [a, b] = this.sides.filter((s) => s.stood && s.F.live);
    setBeyond(a ? { live: a.F.live!, wells: [...a.wells, ...(b?.wells ?? [])], ...(b && { also: b.F.live! }) } : null);
  }

  private show(l: Live, s: Side) {
    const F = s.F, n = F.live, a = stairsOf(l.plan), b = n && stairsOf(n.plan);
    if (!n || !a || !b) return;
    s.stood = true;
    (globalThis as { __inwalk?: { release?(): void } }).__inwalk?.release?.();
    F.stand(true);
    const kids = this.ctx.scene.children, i = kids.indexOf(n.built.group), k = kids.indexOf(l.built.group);
    if (i >= 0 && k > i) { kids.splice(i, 1); kids.push(n.built.group); }
    s.wells = a.ends.filter((e) => b.ends.some((t) => t.run.j.id === e.run.j.id)).map((e) => {
      const lo = e.run.up ? l.y : l.y - e.run.s.rise;
      return { poly: l.plan.frame.polyToWorld(rPoly(e.run.s.box)), lo, hi: lo + e.run.s.rise + 2.2 };
    });
    this.tell();
    s.off.push(clearStairwells(this.ctx, s.wells));
    const above = n.y > l.y, line = above ? n.y - 0.05 : l.y - 0.05;
    keepOff(n.plan, above ? 'above' : 'below', line, clearOf(l, above));
    this.seat(l);
    for (const e of a.ends) {
      if (e.run.up !== above) continue;
      const t = b.ends.find((q) => q.run.j.id === e.run.j.id && q.run.up !== e.run.up);
      if (!t) { hideEnd(e); continue; }
      openEnd(e, true, false);
      openEnd(t, true, true);
    }
    for (const t of b.ends) if (!t.open) { if (t.run.up === above) openEnd(t, false); else hideEnd(t); }
    const p = this.ctx.services.player.position;
    for (const t of n.built.tiles) t.g.visible = Math.hypot(t.x - p.x, t.z - p.z) - t.r < SEEN;
    clearSeated(this.ctx, { plan: n.plan, y: n.y, off: s.off });
    clearLowered(this.ctx, { plan: n.plan, y: n.y, off: s.off });
    this.sink(l, a);
    const env = this.ctx.services.env;
    if (env?.addLamp) for (const q of n.built.lamps.slice().sort((u, v) => Math.hypot(u.x - p.x, u.z - p.z) - Math.hypot(v.x - p.x, v.z - p.z)).slice(0, 6)) s.lamps.push(env.addLamp({ x: q.x, y: q.y, z: q.z }, q.color, q.power, q.range));
    refreshQueries(this.ctx.physics);
  }

  private seat(l: Live) {
    const up = this.sides.find((s) => s.stood && s.up)?.F.live, down = this.sides.some((s) => s.stood && !s.up);
    if (down) keepOff(l.plan, 'over', l.y - 0.05, [], up ? up.y - 0.05 : Infinity);
    else keepOff(l.plan, up ? 'below' : null, up ? up.y - 0.05 : 0);
  }

  private sink(l: Live, a: NonNullable<ReturnType<typeof stairsOf>>) {
    for (const f of this.off.splice(0)) f();
    const boxes = a.ends.filter((e) => e.open).map((e) => {
      const b = stairBox(l.plan, e), lo = e.run.up ? l.y : l.y - e.run.s.rise;
      return { x0: b.x0 - 1, z0: b.z0 - 1, x1: b.x1 + 1, z1: b.z1 + 1, lo: lo - 1, hi: lo + e.run.s.rise + 2 };
    }).filter((b) => this.ctx.geo.height((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) > b.lo + 0.8);
    if (!boxes.length) return;
    this.dipped = true;
    this.off.push(dipAt(this.ctx.physics, boxes), () => { this.dipped = false; });
  }

  private unshow(s: Side) {
    for (const f of s.off.splice(0)) f();
    for (const f of s.lamps.splice(0)) f();
    s.stood = false;
    s.wells = [];
  }

  private shut(l: Live | null | undefined) {
    const b = l && stairsOf(l.plan);
    if (!b) return;
    for (const e of b.ends) openEnd(e, false);
    keepOff(l.plan, null);
  }

  private close(l: Live | null | undefined, s: Side) {
    const was = s.stood;
    this.unshow(s);
    this.shut(s.F.live);
    if (!l) return;
    const a = stairsOf(l.plan);
    for (const e of a?.ends ?? []) if (e.run.up === s.up) openEnd(e, false);
    if (!was) return;
    this.seat(l);
    if (a) this.sink(l, a);
  }

  private hide(l: Live, s: Side) {
    this.close(l, s);
    s.F.stand(false);
    this.tell();
    refreshQueries(this.ctx.physics);
  }

  private park(l: Live) {
    const held = this.pin(l);
    letWalksGo(this.O);
    if (!this.here) {
      const k = new Kept(this.ctx, this.O, l, this.npcs.get(l.plan) ?? [], this.keptUse());
      k.shown = shower(l);
      this.here = k;
      this.keys.set(k, held);
    }
    for (const s of this.sides.slice(1)) this.dropSide(l, s);
    this.unshow(this.sides[0]);
    for (const f of this.off.splice(0)) f();
    setBeyond(null);
    this.here.park();
  }

  private keptUse() { return ((keys: Iterable<string | undefined>, first?: Iterable<string | undefined>, gently?: boolean) => this.B.use(this.share.all(keys), first, gently)) as Owner['lib']['use']; }

  private take() {
    const s = this.sides[0], F = s.F, H = this.here!, was = H.live!, level = was.plan.floor.level;
    this.pin(F.live!);
    const l = F.take();
    if (F instanceof Kept) F.stand(true);
    this.here = F;
    const back: Side = { F: H, level, up: !s.up, stood: false, off: [], lamps: [], wells: [] };
    this.sides = [back];
    this.onward = s.up;
    this.shut(l); this.shut(was);
    this.show(l, back);
    return l;
  }

  private async cross(l: Live, e: End) {
    const { O } = this, level = this.sides[0].level, p = this.ctx.services.player.position, at: [number, number] = [p.x, p.z];
    this.crossing = true;
    beginCrossing();
    const eased = this.light.cross();
    try {
      await O.serial(() => (O.live === l && this.sides[0] ? O.travel(level, { at, yaw: this.ctx.services.player.yaw }) : Promise.resolve()));
    } catch (err) { console.warn('[interiors] generated stair', err); }
    this.crossing = false;
    endCrossing();
    eased();
    if (this.here?.live && O.live === this.here.live && O.live !== l) {
      this.crossed++;
      this.walked = true;
      this.seen = stairCrossings.count;
      this.pin(this.here.live);
      this.here.arrived();
      refreshQueries(this.ctx.physics);
      return;
    }
    refuse(l.R.b.id, e.run.j.id, `build: crossing to floor ${level} failed`);
    this.drop();
    this.refused.add(e.run.j.id);
  }

  private dropSide(l: Live | null | undefined, s: Side) {
    this.sides = this.sides.filter((q) => q !== s);
    this.close(l, s);
    this.tell();
    const had = this.keys.get(s.F), k = had && this.share.holds(had) ? had : s.F.live ? this.share.of(s.F.live) : null;
    if (k) this.share.give(k);
    this.keys.delete(s.F);
    this.unjudge(s.F);
    s.F.dispose();
    if (l && this.O.live === l && this.on) this.pin(l);
    refreshQueries(this.ctx.physics);
  }

  private drop() {
    this.failed.clear();
    this.walked = false;
    this.onward = null;
    if (!this.sides.length && !this.here && !this.on && !this.keys.size) { this.refused.clear(); return; }
    for (const s of this.sides.slice()) this.dropSide(this.O.live, s);
    this.shut(this.O.live);
    for (const f of this.off.splice(0)) f();
    setBeyond(null);
    const H = this.here, l = H?.live ?? this.on, k = l && this.share.of(l), other = this.on && this.on !== l ? this.share.of(this.on) : null;
    this.here = null;
    this.on = null;
    this.share.pin(null);
    if (k) this.share.give(k);
    if (other) this.share.give(other);
    for (const q of this.keys.values()) if (q !== k && q !== other) this.share.give(q);
    this.keys.clear();
    for (const q of [...this.judges.keys()]) this.unjudge(q);
    H?.dispose();
    this.light.end();
    this.refused.clear();
  }
}
