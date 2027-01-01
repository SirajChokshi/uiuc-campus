import { Vector3 } from 'three/webgpu';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character, Ragdoll } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { carryOn, rein } from '../move-spill/carry.ts';
import { Lot, roomToLie, standClear } from '../move-spill/ground.ts';
import { WayBack } from '../move-spill/way-back.ts';
import { FallFeel } from './feel-fall.ts';
import { hardSpill, spillStart, spillWay, type SpillCause, type SpillPlan, type SpillWay } from './spill-rules.ts';

const TRUNK = 0.35;

export interface SpillGate { open(v: Vehicle): boolean; safe(x: number, y: number, z: number): boolean;   last?: Spill | null }
const gates = new WeakMap<Ctx, SpillGate>();
export const gateSpills = (ctx: Ctx, g: SpillGate) => { gates.set(ctx, g); };

export interface Spilling {
  ctx: Ctx; bike: object; who: Character; moving: V3; pos: V3; side: number; lie: number;
  flight: object | null; tumble: object | null; thud: () => void;
}
export type SpillMaker = (s: Spilling) => Spill | null;

export function spillFor(c: SpillCause, by?: Vehicle): SpillMaker | undefined {
  return hardSpill(c) ? (s) => Spill.begin(s, c, by) : undefined;
}

export class Spill {
  readonly way: SpillWay;
  readonly guide = new Vector3();
  readonly doll: Ragdoll;
  private ctx: Ctx; private bike: Vehicle; private plan: SpillPlan | null;
  private ox = 0; private oz = 0;
  private vx = 0; private vz = 0;
  private t = 0; private since = 0;
  private thud: (() => void) | null;
  private feel: FallFeel;
  private speed: number;
  private sliding = false; private beat = 0;
  private down = true;
  private most: number;
  private was = { x: 0, z: 0 };
  private chased = -1;
  private look = 0;
  private lot: Lot;
  private back: WayBack;
  private pull = { x: 0, z: 0 };

  private constructor(s: Spilling, doll: Ragdoll, way: SpillWay, plan: SpillPlan | null, speed: number) {
    this.ctx = s.ctx; this.bike = s.bike as Vehicle; this.doll = doll; this.way = way; this.plan = plan; this.speed = speed;
    this.thud = s.thud; this.most = s.lie; this.guide.set(s.pos.x, s.pos.y, s.pos.z); this.was = { x: s.pos.x, z: s.pos.z };
    this.lot = new Lot(s.ctx, this.bike); this.back = new WayBack(this.lot, this.bike.position);
    this.feel = new FallFeel(s.ctx, 'bailout', speed, this.bike);
    s.ctx.physics.beforeStep.add(this.tick);
  }

  static begin(s: Spilling, c: SpillCause, by?: Vehicle): Spill | null {
    const { ctx, who, moving } = s, v = s.bike as Vehicle, gate = gates.get(ctx);
    if (!gate || !(who as { hero?: boolean }).hero || !who.ragdoll || !v.object || (!s.flight && !s.tumble) || !gate.open(v)) return null;
    const plan = (s.flight as { p?: SpillPlan } | null)?.p ?? null;
    const spot = (s.tumble as { spot?: { x: number; z: number; hx: number; hz: number } } | null)?.spot;
    if (!plan && !spot) return null;
    const B = v.position, [fx, fz] = yawForward(v.yaw), sp = Math.hypot(moving.x, moving.z);
    const ahead = sp > 0.5 ? (moving.x * fx + moving.z * fz) / sp : 1;
    let tx: number, tz: number, ty: number, ox = 0, oz = 0;
    if (plan) { tx = plan.x + plan.dx * plan.land; tz = plan.z + plan.dz * plan.land; ty = plan.landY; }
    else {
      ox = spot!.hx * TRUNK; oz = spot!.hz * TRUNK;
      tx = B.x + spot!.x + ox; tz = B.z + spot!.z + oz; ty = B.y;
    }
    const rx = plan ? plan.x + plan.dx * plan.rest : tx, rz = plan ? plan.z + plan.dz * plan.rest : tz;
    const l = v.body?.isValid() ? v.body.linvel() : { x: 0, z: 0 };
    const safe = (x: number, y: number, z: number) => gate.safe(x, y, z);
    if (!(plan ? roomToLie(new Lot(ctx, v), safe, rx, plan.restY, rz) : roomToLie(new Lot(ctx, v), safe, rx + l.x * 0.5, ty, rz + l.z * 0.5, B))) return null;
    const way = spillWay(c, plan, ahead);
    const lean = (tx - B.x) * -fz + (tz - B.z) * fx, out = Math.abs(lean) > 0.15 ? Math.sign(lean) : -s.side;
    const M = (v as { model?: { anim?: Anim; surface?: readonly number[] } }).model, seat = v.seat ?? { x: 0, y: 0.8, z: 0 };
    const anim: Anim = M?.anim ?? (v.kind === 'scooter' ? 'ride_stand' : 'ride'), [sx, sy, sz] = M?.surface ?? [seat.x, seat.y, seat.z];
    const off = ctx.services.characters?.seatOffset?.(anim) ?? { x: 0, y: 0.9, z: 0 };
    v.object.updateWorldMatrix(true, false);
    const at = v.object.localToWorld(new Vector3(sx - off.x, sy - off.y, sz - off.z));
    const trunk = { x: at.x, y: at.y + 1.1, z: at.z };
    const o = spillStart(way, c, trunk, moving.x, moving.z, tx, tz, trunk.y - ty, s.lie, plan, v.yaw, out);
    if (!plan) carryOn(o.velocity, l.x, l.z, way === 'shoved' ? 0.8 : 0.95);
    o.from = { aboard: v.object, anim, at: { x: at.x, y: at.y, z: at.z }, yaw: v.yaw };
    if (by && c.rammed) { o.ignore = by; o.ignoreFor = 0.6; }
    const doll = who.ragdoll();
    if (!doll.start(o)) return null;
    const S = new Spill(s, doll, way, plan, Math.max(sp, c.impact));
    S.ox = ox; S.oz = oz;
    return (gate.last = S);
  }

  private tick = (dt: number) => {
    const d = this.doll, g = this.guide, P = this.plan;
    if (!this.down || !d.active) return;
    this.t += dt; this.since += dt;
    const gx = g.x + this.vx * this.since + this.ox, gz = g.z + this.vz * this.since + this.oz;
    let k: number;
    if (P?.kind === 'over') k = this.t < P.air + 0.1 ? 10 : 6;
    else if (this.way === 'wall') k = this.t < 0.2 ? 0 : 6;
    else if (this.way === 'slide') k = this.t < 0.15 ? 1.5 : 5;
    else k = this.t < 0.15 ? 2 : 6;
    const left = this.most - this.t;
    if (d.landed && left < 0.2 && Math.hypot(gx - d.centre.x, gz - d.centre.z) < 0.3) k = 0;
    if (P) d.lead(gx, gz, this.vx, this.vz, k);
    else { const c = d.centre, w = rein(c, gx, gz, this.vx, this.vz, this.speed, this.pull); d.lead(c.x, c.z, w.x, w.z, this.t < 0.15 ? Math.max(k, 4) : k); }
    d.step(dt);
    this.felt(dt);
  };

  private felt(dt: number) {
    const d = this.doll, F = this.feel, h = d.hit, W = this.ctx.services.world;
    const ground = (p: V3) => F.groundAt(W?.surfaceAt(p.x, p.z, d.ground) || 'concrete', p);
    F.follow(d.slide);
    F.step(dt, d.velocity);
    if (h) {
      const k = Math.min(1, 0.15 + h.speed / 11 + this.speed / 40), G = ground(h);
      if (h.first) this.land();
      if (h.against === 'ground') F.dust(G, { x: h.x, y: Math.max(d.ground, h.y - 0.3), z: h.z }, k, h.first, d.velocity);
      if (!h.first) F.blow(h.against === 'ground' ? 'bump' : h.against, k, false, G, h, d.centre);
      this.ctx.input.rumble(0.2 + k * 0.5, h.first ? 200 : 90);
    }
    const sp = d.slide;
    if (!this.sliding && sp > 2) { this.sliding = true; this.beat = 0; F.slide('start', sp, ground(d.centre), true); }
    else if (this.sliding && sp < 1.2) { this.sliding = false; F.slide('end', 0, ground(d.centre), true); }
    else if (this.sliding && (this.beat += dt) >= 0.25) { this.beat = 0; F.slide('hold', sp, ground(d.centre), true); }
  }

  private land() { const f = this.thud; this.thud = null; f?.(); }

  follow(pos: V3, dt: number) {
    const g = this.guide, c = this.doll.centre, B = this.bike.position;
    if (dt > 0) {
      const vx = (g.x - this.was.x) / dt, vz = (g.z - this.was.z) / dt, jump = Math.hypot(vx, vz) > 25;
      this.vx = jump ? 0 : vx; this.vz = jump ? 0 : vz;
    }
    this.was.x = g.x; this.was.z = g.z; this.since = 0;
    pos.x = c.x; pos.z = c.z; pos.y = Math.max(this.doll.ground, c.y - 1);
    return yawFromDir(c.x - B.x, c.z - B.z);
  }

  ready(late: number) { return (this.doll.landed && this.doll.centre.y - this.doll.ground < 0.75) || late > 0.3; }

  rise(pos: V3, span: number): number | null {
    this.ctx.physics.beforeStep.delete(this.tick);
    this.land(); this.feel.stop(true); this.sliding = false;
    this.down = false;
    const d = this.doll, c = d.centre, g = this.guide, P = this.plan;
    let r = d.rise();
    if (!r) { d.release(0.3); return null; }
    const tx = g.x + this.ox, tz = g.z + this.oz;
    const short = P?.kind === 'over' && (c.x - P.x) * P.dx + (c.z - P.z) * P.dz < P.far + 0.2;
    const high = c.y - g.y > 1;
    if (short || high) r = d.rise({ x: tx, y: g.y, z: tz }) ?? r;
    else {
      const gate = gates.get(this.ctx), at = standClear(this.lot, (x, y, z) => !gate || gate.safe(x, y, z), c, r, this.bike.position);
      if (at) r = d.rise(at) ?? r;
    }
    d.getUp(r, span);
    this.feel.rise();
    pos.x = r.x; pos.y = r.y; pos.z = r.z;
    return r.yaw;
  }

  get chasing() { return this.chased === 0; }

  detour(p: V3, dt: number) {
    const P = this.plan;
    if (this.chased < 0 && P?.kind !== 'over' && (this.look -= dt) <= 0) {
      this.look = 0.15;
      const B = this.bike.position, d = Math.hypot(p.x - B.x, p.z - B.z);
      if (d <= 12 && ((P?.kind === 'crumple' && d > 1.8) || this.back.blocked(p))) this.chased = 0;
    }
    return this.chasing;
  }

  home(f: { pos: V3; yaw: number; over: number; who: Character | null }, dt: number) {
    if (this.chased < 0) {
      const B = this.bike.position, d = Math.hypot(B.x - f.pos.x, B.z - f.pos.z);
      this.chased = d < 1.3 || d > 12 ? 1 : 0;
    }
    if (this.chased === 0 && this.back.step(f, dt)) return true;
    this.chased = 1;
    return false;
  }

  end() {
    this.ctx.physics.beforeStep.delete(this.tick);
    this.feel.stop(false); this.thud = null;
    this.doll.release(0);
    const gate = gates.get(this.ctx);
    if (gate?.last === this) gate.last = null;
  }
}
