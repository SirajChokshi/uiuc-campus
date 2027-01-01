import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Rng, Roads } from '../../packs/jobs/roads.ts';
import type { Figure, Setup, Shift } from '../../packs/jobs/shift.ts';
import type { Call, FirePlan } from '../../play-jobs/fire/api.ts';
import { preload, type PropForm } from '../../play-jobs/fire/scenery.ts';
import type { Sites } from '../../sites.ts';
import { middle } from '../area.ts';
import type { QuestWorld } from '../api.ts';
import { bodyFor, layoutOf } from './layout.ts';
import { lean, own } from './lean.ts';
import { stageAhead } from './leftovers.ts';
import { yardOf, type Grounds, type Yard } from './people.ts';
import { FireScene } from './scene.ts';

const AHEAD = 420, SURE = 300;

const hosts = new WeakMap<Sites, Ctx>();
const staged = new WeakMap<FirePlan, FireWorld>();

export function bindWorld(sites: Sites, ctx: Ctx) { hosts.set(sites, ctx); }
const worldOf = (ctx: Ctx | undefined): QuestWorld | undefined => ctx?.services?.questWorld;


interface Tried { mark: number; from: XZ; level: number; c: Setup<FirePlan>; forced: string }
const tried = new WeakMap<Roads, Tried>();
const marks = new WeakMap<Rng, { mark: number; again?: Tried }>();

export function planInWorld(roads: Roads, from: XZ, level: number, rng: Rng, forced: string, plan: (rng: Rng) => Setup<FirePlan> | null): Setup<FirePlan> | null {
  const ctx = hosts.get(roads.sites), w = worldOf(ctx);
  if (!w || !ctx) return plan(rng);
  let m = marks.get(rng), use = rng;
  if (!m) {
    const mark = rng(), last = tried.get(roads);
    m = { mark, again: last && last.mark === mark && last.level === level && dist(last.from, from) < 1 && (!forced || forced === last.forced) ? last : undefined };
    marks.set(rng, m);
    let first = true;
    use = () => { if (first) { first = false; return mark; } return rng(); };
  }
  let c: Setup<FirePlan> | null;
  if (m.again) c = { ...m.again.c, rng };
  else {
    const left = w.sets.filter((s) => s.key.startsWith('fire:') && !s.held).map((s) => middle(s.area));
    lean.shun = left; lean.seen = forced ? null : (p) => w.seen(p, 12);
    try { c = plan(use); } finally { lean.shun = []; lean.seen = null; }
    if (c) {
      const t: Tried = { mark: m.mark, from: [from[0], from[1]], level, c, forced };
      pending.set(c.plan, () => tried.set(roads, t));
    }
  }
  if (c) {
    const setup = c;
    stageAhead(c, (world: QuestWorld, h: PackHost) => { staged.set(setup.plan, new FireWorld(world, { ctx: h.ctx, sites: h.sites, ground: (p, dy) => h.ground(p, dy) }, setup)); });
  }
  return c;
}
const pending = new WeakMap<FirePlan, () => void>();


export class FireWorld {
  private w: QuestWorld; private y: Yard; private c: Setup<FirePlan>;
  private scenes: (FireScene | undefined)[] = [];
  private now = -1;
  private clock = 0;
  private over = false;

  static of(sh: Shift<FirePlan>): FireWorld | null {
    const ctx = sh.s.ctx, w = worldOf(ctx);
    if (!w || !ctx.scene) return null;
    const f = staged.get(sh.L) ?? new FireWorld(w, { ctx, sites: sh.s.sites, ground: (p, dy) => sh.s.ground(p, dy) }, sh.c);
    staged.delete(sh.L);
    pending.get(sh.L)?.();
    sh.root = f.y.root; own(sh);
    sh.s.cleanup(() => f.end(false));
    return f;
  }

  constructor(w: QuestWorld, g: Grounds, c: Setup<FirePlan>) {
    this.w = w; this.c = c; this.y = yardOf(g);
    preload(g.ctx, c.plan.scenes);
    this.scene(0).build();
    this.ahead(true);
  }

  private get cur() { return this.scenes[this.now]; }

  private scene(i: number): FireScene {
    const call: Call = this.c.plan.scenes[i];
    return (this.scenes[i] ??= new FireScene(this.w, this.y, call, layoutOf(this.y.g.ctx, call, this.c.level, this.c.roads)));
  }

  private me(): XZ { const p = this.y.g.ctx.services.player?.position; return p ? [p.x, p.z] : this.c.start.center; }

  private ahead(all = false) {
    const me = this.me(), list = this.c.plan.scenes;
    for (let i = Math.max(1, this.now + 1); i < list.length; i++) {
      if (this.scenes[i]?.built) continue;
      const at = list[i].place.center, d = dist(me, at);
      if (d > AHEAD || (d > SURE && this.w.seen(at, 15))) continue;
      this.scene(i).build();
      if (!all) return;
    }
  }

  next(sh: Shift<FirePlan>, i: number) {
    this.leave(true);
    this.now = i;
    this.scene(i).open(sh as Shift<unknown>);
  }
  settled() { this.cur?.settled(); }

  body(at: XZ): VehicleKind { return bodyFor(at); }
  car(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts) { return this.cur?.claimCar(kind, at, yaw, o) ?? null; }
  prop(form: PropForm, at: XZ, yaw: number, id?: string) { return this.cur?.claimProp(form, at, yaw, id); }
  actor(sh: Shift<FirePlan>, at: XZ, yaw: number, anim: Anim, look?: Partial<Appearance>): Figure | null {
    if (this.cur) layoutOf(this.y.g.ctx, this.cur.call, this.c.level, this.c.roads);
    return this.cur?.claim(sh as Shift<unknown>, at, yaw, anim, look) ?? null;
  }
  burnt(v: Vehicle | undefined) { if (v) this.cur?.scorch(v); }
  seen(at: XZ) { return this.w.seen(at, 4); }

  tick(dt: number) {
    if (this.over) return;
    for (let i = this.now + 1; i < this.scenes.length; i++) this.scenes[i]?.tick(dt);
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.5;
    this.ahead();
  }

  private leave(won: boolean) { const s = this.cur; if (s?.live) s.close(won); }

  end(won: boolean) {
    if (this.over) return;
    this.over = true;
    this.leave(won);
    for (let i = this.now + 1; i < this.scenes.length; i++) this.scenes[i]?.close(false);
  }
}
