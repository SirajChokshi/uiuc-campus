import { Quaternion, Vector3 } from 'three';
import { GROUP, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { On } from '../carfx/index.ts';
import { clamp } from '../dsp.ts';
import { isHeavy, isOpen, type Engines } from '../engines.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import { Rub, brushed, facadeOf, knockCues, leanOf, reportedStuff, rubOf, spotOf, strengthOf, zoneOf, type Spot, type Touch } from './contact.ts';
import { throughCabin, type Cue, type Stuff } from './model.ts';

interface Soft extends Touch { vehicle?: Vehicle; other?: Vehicle; force?: number; handled?: boolean; phase?: string; speed?: number }
type Body = Vehicle & { chassis?: { preVel?: { x: number; z: number } } | null };

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const nrm = { x: 0, y: 0, z: 0 }, pt = { x: 0, y: 0, z: 0 }, rel = { x: 0, z: 0 };
const at = new Vector3(), rot = new Quaternion();

export const sideOf = (m: Mixer, v: Vehicle, spot: Spot, reach?: number) => leanOf(spot, v.yaw || 0, m.facing.x, m.facing.z, reach);

function motion(v: Body | null | undefined, out: { x: number; z: number }) {
  const pre = v?.chassis?.preVel;
  if (!v) out.x = out.z = 0;
  else if (pre) { out.x = pre.x; out.z = pre.z; }
  else { out.x = -Math.sin(v.yaw) * v.speed; out.z = -Math.cos(v.yaw) * v.speed; }
  return out;
}

interface Met { c: RAPIER.Collider; o: Vehicle | null; x: number; z: number; nx: number; nz: number; into: number; slide: number; pace: number; key: string | number }

export class Touches {
  live = false;
  readonly rub = new Rub();
  private ctx: Ctx; private m: Mixer; private e: Engines;
  private play: (cues: Cue[], o: PlayOpts) => void;
  private stuff: (c: RAPIER.Collider) => Stuff;
  private car: Vehicle | null = null;
  private hull!: RAPIER.Collider; private other!: RAPIER.Collider;
  private found: Met[] = []; private n = 0; private reach = 0.05;
  private pre = { x: 0, z: 0 }; private clock = 0;
  private seen = new Map<string | number, number>();
  private bumped = -9; private bumpedBy = 0; private shaken = -9;
  private held: Met = { c: null!, o: null, x: 0, z: 0, nx: 0, nz: 0, into: 0, slide: 0, pace: 0, key: 0 }; private loose = 9; private apart = 0;
  private pending: Soft | null = null;
  private spot: Spot = { x: 0, z: 0 };

  constructor(ctx: Ctx, m: Mixer, e: Engines, play: (cues: Cue[], o: PlayOpts) => void, stuff: (c: RAPIER.Collider) => Stuff, on: On, guard: (f: () => void) => void) {
    this.ctx = ctx; this.m = m; this.e = e; this.play = play; this.stuff = stuff;
    const hears = on as unknown as (k: string, f: (p: Soft) => void) => void;
    const mine = (v?: Vehicle): v is Vehicle => !!v && v === ctx.services.player.vehicle;
    hears('vehicle:bump', (p) => {
      const v = p.vehicle;
      this.live = true;
      if (!mine(v) || isOpen(v.kind) || p.handled) return;
      p.handled = true;
      this.knock(v, p);
    });
    hears('vehicle:scrape', (p) => {
      const v = p.vehicle;
      this.live = true;
      if (!v || (p.phase !== 'end' && !mine(v))) return;
      this.rub.take(v, p.phase, rubOf(strengthOf(p, p.speed, 25)), reportedStuff(p) ?? 'wall', p.speed || Math.abs(v.speed), ctx.time);
      if (p.phase !== 'end') spotOf(v, p, false, this.rub.spot);
    });
    const step = (dt: number) => this.sense(dt);
    let gap = 0;
    const run = () => step(gap);
    ctx.physics?.afterStep?.add((dt) => { if (this.car && !this.live) { gap = dt; guard(run); } });
  }

  private knock(v: Vehicle, p: Soft) {
    const c = this.e.ear.cabin, pan = sideOf(this.m, v, spotOf(v, p, false, this.spot));
    this.play(knockCues(reportedStuff(p) ?? 'wall', strengthOf(p, p.force, 4), !!p.glancing, p.slide || 0, isHeavy(v.kind), c, p.zone), { cutoff: c > 0.05 ? throughCabin(c, 14000, 3500) : undefined, pan });
  }

  stuffOf(c: RAPIER.Collider): Stuff {
    const s = this.stuff(c);
    if (s === 'car') { const o = this.ctx.physics.tagOf(c)?.ref as Vehicle | undefined; return o && isOpen(o.kind) ? 'fence' : s; }
    if (s !== 'wall' || !c.isValid()) return s;
    const tag = this.ctx.physics.tagOf(c), id = tag?.kind === 'building' ? tag.id : undefined;
    const material = id ? facadeOf(this.ctx.geo?.buildings?.get(id)?.facade?.material) : '';
    return material ? reportedStuff({ stuff: 'wall', material })! : s;
  }

  mount(v: Vehicle | null) {
    this.car = v && !isOpen(v.kind) ? v : null;
    this.seen.clear(); this.pending = null; this.loose = 9; this.bumped = this.shaken = -9; this.n = 0;
  }

  flush() {
    const p = this.pending;
    this.pending = null;
    if (p && !this.live && p.vehicle === this.ctx.services.player.vehicle) this.knock(p.vehicle!, p);
  }

  crash(v: Vehicle, o: Vehicle | undefined, c: RAPIER.Collider | undefined, force: number): Touch | null {
    this.pending = null; this.shaken = this.clock;
    const b = v.body;
    if (v !== this.car || !b?.isValid() || !(v as Body).chassis?.preVel) return null;
    const pre = motion(v, this.pre), post = b.linvel(), jolt = Math.hypot(post.x - pre.x, post.z - pre.z);
    let nx = post.x - pre.x, nz = post.z - pre.z;
    if (o) { nx = v.position.x - o.position.x; nz = v.position.z - o.position.z; }
    const l = Math.hypot(nx, nz);
    if (l < 0.2) return null;
    nx /= l; nz /= l;
    motion(o, rel);
    const rvx = pre.x - rel.x, rvz = pre.z - rel.z;
    if (!o && c?.isValid()) {
      let best = 0.5;
      const px = nx, pz = nz;
      for (let i = 0; i < b.numColliders(); i++) this.ctx.physics.world.contactPair(b.collider(i), c, (m, flipped) => {
        if (!m.numContacts()) return;
        const n = m.normal(nrm), len = Math.hypot(n.x, n.z);
        if (Math.abs(n.y) > 0.6 || len < 0.5) return;
        const s = (flipped ? 1 : -1) / len, agree = (n.x * px + n.z * pz) * s;
        if (agree > best) { best = agree; nx = n.x * s; nz = n.z * s; }
      });
    }
    const shove = o ? Math.min(jolt, force) : force, slide = Math.abs(rvz * nx - rvx * nz);
    return { nx, nz, slide, jolt: o ? shove : undefined, glancing: brushed(shove, slide), kind: !o && c?.isValid() ? this.ctx.physics.tagOf(c)?.kind : undefined };
  }

  private pair = (o: RAPIER.Collider) => {
    if (!((o.collisionGroups() >>> 16) & SOLID)) return;
    this.other = o;
    this.ctx.physics.world.contactPair(this.hull, o, this.take);
  };

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const count = m.numContacts();
    if (!count) return;
    const n = m.normal(nrm), len = Math.hypot(n.x, n.z);
    if (Math.abs(n.y) > 0.6 || len < 0.5) return;
    let x = 0, z = 0, used = 0;
    rot.copy(this.hull.rotation());
    const h = this.hull.translation(), hx = h.x, hz = h.z;
    for (let i = 0; i < count; i++) {
      if (m.contactDist(i) > this.reach) continue;
      const p = flipped ? m.localContactPoint2(i, pt) : m.localContactPoint1(i, pt);
      if (!p) continue;
      at.copy(p).applyQuaternion(rot);
      x += at.x + hx; z += at.z + hz; used++;
    }
    if (!used) return;
    const c = this.other, tag = this.ctx.physics.tagOf(c), car = tag?.kind === 'vehicle' ? (tag.ref as Vehicle) : null;
    if (car === this.car || tag?.kind === 'ground') return;
    motion(car, rel);
    const s = (flipped ? 1 : -1) / len, nx = n.x * s, nz = n.z * s, rvx = this.pre.x - rel.x, rvz = this.pre.z - rel.z;
    const t = this.found[this.n++] ?? (this.found[this.n - 1] = {} as Met);
    t.c = c; t.o = car; t.x = x / used; t.z = z / used; t.nx = nx; t.nz = nz;
    t.into = Math.max(0, -(rvx * nx + rvz * nz)); t.slide = Math.abs(rvz * nx - rvx * nz); t.pace = Math.hypot(rvx, rvz);
    t.key = car ? `v${car.id}` : tag?.id ?? c.handle;
  };

  private sense(dt: number) {
    const v = this.car!, b = v.body, pre = (v as Body).chassis?.preVel;
    this.clock += dt; this.loose += dt;
    if (!pre || v.kinematic || !b?.isValid() || b.isSleeping() || !b.numColliders() || this.ctx.services.player?.vehicle !== v) return;
    this.pre.x = pre.x; this.pre.z = pre.z;
    this.reach = 0.04 + Math.min(0.3, Math.hypot(pre.x, pre.z) * dt * 0.5);
    this.n = 0; this.hull = b.collider(0);
    this.ctx.physics.world.contactPairsWith(this.hull, this.pair);
    if ((this.apart += dt) > 0.3) this.rub.take(v, 'end', 0, 'wall', 0, this.ctx.time);
    if (!this.n) return;
    if (this.seen.size > 32) this.seen.clear();
    let top: Met | null = null, rub: Met | null = null;
    const H = this.held;
    for (let i = 0; i < this.n; i++) {
      const t = this.found[i], was = this.seen.get(t.key) ?? -9;
      this.seen.set(t.key, this.clock);
      const again = this.loose < 2 && !t.o && t.into < 4 && t.nx * H.nx + t.nz * H.nz > 0.85;
      if (!again && this.clock - was > 0.5 && (!top || t.into > top.into)) top = t;
      if (t.slide > 3 && (!rub || t.slide > rub.slide)) rub = t;
    }
    if (rub) {
      this.apart = 0;
      if (rub.o) this.loose = 9; else { Object.assign(H, rub); this.loose = 0; }
      this.rub.take(v, 'hold', rubOf(clamp(rub.pace / 25, 0.1, 1)), this.stuffOf(rub.c), rub.pace, this.ctx.time);
      spotOf(v, rub, false, this.rub.spot);
    }
    if (!top || this.clock - this.shaken < 0.4) return;
    const force = Math.min(top.into, 6);
    if (force > 0.8 && (this.clock - this.bumped > 0.5 || force > this.bumpedBy * 2)) {
      this.bumped = this.clock; this.bumpedBy = force;
      this.pending = { vehicle: v, x: top.x, z: top.z, nx: top.nx, nz: top.nz, slide: top.slide, force, intensity: clamp(force / 4, 0.1, 1), glancing: brushed(force, top.slide), stuff: this.stuffOf(top.c), zone: zoneOf(spotOf(v, top, false, this.spot)) };
    }
  }
}
