
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, dist } from '../nav.ts';
import { nextPaint, PAINTABLE, PAINTS, resprayCost } from '../tactics/disguise.ts';
import { BAY, bayHalf, fits, local, type Cover, type Covers, type Lane } from './covers.ts';
import { driven, NEAR } from './hideout.ts';

export interface BayPose { door: number; pass: number | null; car: Vehicle | null; color: string; lit: boolean }
export interface BayView {
  place(c: Cover, l: Lane): void;
  pose(p: BayPose, dt: number): void;
  film(on: boolean): void;
  remove(): void;
}

export interface Shop { at: XZ; yaw: number; cover: Cover }
const shopAt = (cover: Cover): Shop => ({ at: cover.lane.at, yaw: cover.lane.yaw, cover });

const LOOSE = new Set(['vehicles', 'traffic']);
export const SHUT = 0.6, PASS = 2.2, LIFT = 0.6;
const BUILD = 130, DROP = 170;

interface Job { v: Vehicle; t: number; cost: number; name: string; from: string | null; to: string; hiss: number; paid: boolean; roll: number }

const hex = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
export function blend(a: string, b: string, k: number) {
  let out = '#';
  for (const i of [1, 3, 5]) { const p = parseInt(a.slice(i, i + 2), 16), q = parseInt(b.slice(i, i + 2), 16); out += Math.round(p + (q - p) * k).toString(16).padStart(2, '0'); }
  return out;
}

export function inBay(l: Lane, v: Pick<Vehicle, 'position' | 'yaw' | 'size'>) {
  const [o, s] = local({ at: l.at, dir: l.way.dir }, v.position.x, v.position.z), [fx, fz] = yawForward(v.yaw);
  const side = Math.max(0.7, bayHalf(l) - v.size.x / 2);
  return o > -Math.max(2.5, (l.len - v.size.z) / 2) && o < Math.max(1.5, (l.len - v.size.z) / 2) && Math.abs(s) < side && Math.abs(fx * l.way.dir[0] + fz * l.way.dir[1]) > 0.85;
}

export function creepIn(l: Lane, v: Pick<Vehicle, 'position' | 'yaw' | 'size'>) {
  const [o] = local({ at: l.at, dir: l.way.dir }, v.position.x, v.position.z), [fx, fz] = yawForward(v.yaw);
  const room = Math.max(0.15, (l.len - v.size.z) / 2 - 0.5), over = Math.abs(o) - room;
  if (over <= 0) return 0;
  const facing = fx * l.way.dir[0] + fz * l.way.dir[1] > 0 ? 1 : -1;
  return -Math.sign(o) * facing * clamp(0.8 + over * 1.2, 0.8, 2.5);
}

export class SprayBay {
  busy = false;
  marked: { shop: Shop; off?: () => void }[] = [];
  private ctx: Ctx;
  private covers: Covers;
  private level: () => number;
  private done: (paint: string) => void;
  private make: () => BayView;
  private view: BayView | null = null;
  built: Cover | null = null;
  private job: Job | null = null;
  private pose: BayPose = { door: 0, pass: null, car: null, color: '#ffffff', lit: false };
  private tint = 0;
  private told = false;
  private retry = 0;
  private shut = new Map<Cover, number>();

  constructor(ctx: Ctx, covers: Covers, level: () => number, done: (paint: string) => void, make: () => BayView) {
    this.ctx = ctx; this.covers = covers; this.level = level; this.done = done; this.make = make;
  }

  start() {
    this.ctx.interactions.add({
      label: () => `Quick respray ($${resprayCost(this.level())})`, at: null, priority: 2,
      enabled: () => !this.busy && !!this.here(),
      run: () => this.paint(),
    });
  }

  suits(v: Vehicle | null) { return !!v && PAINTABLE.has(v.kind) && LOOSE.has(v.owner) && v.health > 0 && typeof v.repaint === 'function'; }

  get all(): Shop[] { return this.covers.sprayBays().map(shopAt); }

  private here() {
    const v = driven(this.ctx), c = this.built;
    if (!c || !this.level() || !v || !this.suits(v) || Math.abs(v.speed) > 5 || !this.marked.some((m) => m.shop.cover === c)) return null;
    return inBay(c.lane, v) ? c : null;
  }

  show(on: boolean) {
    const v = driven(this.ctx);
    if (!on || !v || !this.suits(v)) { if (!this.busy) this.hide(); return; }
    if (this.marked.length || this.ctx.time < this.retry) return;
    const hud = this.ctx.services.hud, { x, z } = v.position;
    const near = this.covers.sprayBays(x, z, 700, 2, (c) => !((this.shut.get(c) ?? -1) > this.ctx.time) && fits(c, v) && c.lane.way.clear > v.size.y + 0.45).map(shopAt);
    if (!near.length) this.retry = this.ctx.time + 4;
    this.marked = near.map((shop, i) => {
      if (shop.cover !== this.built) this.covers.offer(shop.cover, x, z);
      return { shop, off: hud?.addMarker({ id: `police:respray${i}`, at: () => shop.cover.lane.at, kind: 'car', icon: 'car', color: '#3fbf7f', label: 'Quick respray' }) };
    });
  }
  get shown() { return this.marked.length > 0; }
  hide() { for (const m of this.marked) m.off?.(); this.marked = []; }

  private paint() {
    const S = this.ctx.services, v = driven(this.ctx), cost = resprayCost(this.level());
    if (!v || this.busy || !this.here()) return;
    if (this.ctx.state.money < cost) { S.audio?.play('no_money'); S.hud?.toast(`A respray costs $${cost}`, 2.5); return; }
    const now = v.object?.userData?.paint;
    this.tint = nextPaint(this.tint + 1 + (v.id % 3), now);
    const [name, to] = PAINTS[this.tint];
    this.busy = true;
    this.job = { v, t: 0, cost, name, from: hex(now) ? now : null, to, hiss: 0, paid: false, roll: 0 };
    this.pose.car = v; this.pose.color = to;
    this.hold(v, true);
  }

  private hold(v: Vehicle, on: boolean) {
    v.creep = on ? 0 : null;
    this.ctx.services.vehicles?.holdDriver?.(v, on ? 'Wait for the paint' : null);
  }

  private end(j: Job) {
    this.hold(j.v, false);
    if (!j.paid && j.from) j.v.repaint?.(j.from);
    this.job = null; this.busy = false;
    this.pose.pass = null; this.pose.car = null;
    this.view?.film(false);
  }

  update(dt: number) {
    const S = this.ctx.services, p = S.player.position, P = this.pose;
    if (this.job) this.work(this.job, dt);
    else if (P.door > 0) P.door = Math.max(0, P.door - dt / LIFT);

    if (!this.job) {
      const far = (c: Cover) => dist(c.lane.at[0], c.lane.at[1], p.x, p.z);
      const want = this.marked.map((m) => m.shop.cover).find((c) => far(c) < BUILD) ?? null;
      if (this.built && far(this.built) > DROP) this.clear();
      if (want && want !== this.built && far(want) < NEAR) {
        if (this.covers.check(want)) { this.clear(); (this.view ??= this.make()).place(want, want.lane); this.built = want; }
        else {
          this.shut.set(want, this.ctx.time + 60);
          for (const m of this.marked) if (m.shop.cover === want) m.off?.();
          this.marked = this.marked.filter((m) => m.shop.cover !== want);
        }
      }
      if (this.built && !this.told && want === this.built && far(want) < 45) { this.told = true; S.hud?.toast('Pull into the spray bay', 3); }
    }
    if (this.built) { P.lit = this.busy || this.marked.some((m) => m.shop.cover === this.built); this.view!.pose(P, dt); }
  }

  private clear() { if (this.built) this.view?.remove(); this.built = null; this.pose.door = 0; }

  private work(j: Job, dt: number) {
    const S = this.ctx.services, v = j.v, P = this.pose, c = this.built;
    const gone = driven(this.ctx) !== v || this.ctx.state.health <= 0 || !c || dist(c.lane.at[0], c.lane.at[1], v.position.x, v.position.z) > BAY.len;
    if (gone || (!j.paid && !this.level())) { this.end(j); return; }
    if (j.roll >= 0) {
      const go = j.roll < 2.5 ? creepIn(c.lane, v) : 0;
      v.creep = go;
      if (go || (Math.abs(v.speed) > 0.6 && j.roll < 2.5)) { j.roll += dt; return; }
      j.roll = -1;
      S.audio?.play('elevator_door', { at: v.position, volume: 0.7, pitch: 1.3 });
      this.view?.film(true);
    }
    const was = j.t;
    j.t += dt;
    if (j.t < SHUT) { P.door = j.t / SHUT; return; }
    if (was < SHUT) S.audio?.play('door_metal', { at: v.position, volume: 0.5 });
    const k = clamp((j.t - SHUT) / PASS, 0, 1);
    if (k < 1) {
      P.door = 1; P.pass = k;
      if ((j.hiss -= dt) <= 0) { j.hiss = 0.55; S.audio?.play('spray', { at: v.position, volume: 0.8 }); }
      if (j.from) v.repaint?.(blend(j.from, j.to, k * k * (3 - 2 * k)));
      return;
    }
    if (!j.paid) {
      j.paid = true; P.pass = null;
      v.repaint?.(j.to);
      this.hide();
      S.activities?.pay(j.cost, 'Quick respray');
      S.fx?.accent?.('rise', { x: v.position.x, y: v.position.y, z: v.position.z }, { color: j.to, radius: 1.6, height: 1.4, strength: 0.6 });
      S.audio?.play('elevator_door', { at: v.position, volume: 0.6, pitch: 1.4 });
      this.done(j.name);
    }
    P.door = clamp(1 - (j.t - SHUT - PASS) / LIFT, 0, 1);
    if (P.door <= 0.3) this.end(j);
  }
}
