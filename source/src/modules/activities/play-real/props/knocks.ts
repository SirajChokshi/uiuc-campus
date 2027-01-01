import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { GROUP, groups, type RAPIER, type V3 } from '../../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../../core/types.ts';
import type {} from '../../../pedestrians/api.ts';
import type { Prop, PropHit } from '../../../propphys/api.ts';
import type {} from '../../../skate/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Offence, RealService, Thing } from '../api.ts';
import { may, spares } from '../../peaceful-people/rules.ts';
import { attached, carry, Held, measure, shown, touch, type Frame } from './frame.ts';
import { Reins } from './hard-real-props/rein.ts';
import { lend, lends, SOURCE, type Lent } from './lend.ts';
import { heftOf, type Heft } from './weight.ts';

const SETTLE = 0.3, LOOK = 0.1;
const REACH = 90;
export const GEAR_BACK = 5;
const GEAR_PACE = 3.5, GEAR_ROAM = 12;
const FLOATS = 0.6, RAISED = 1.3;
const AGAIN = 1.5;
const ARM = 1.25;
const BUMPABLE = 12, SPRINT = 5.5;

type State = 'wait' | 'stand' | 'down' | 'glide' | 'never';

interface One {
  t: Thing; o: Object3D; state: State;
  parent: Object3D | null;
  home: Held; put: Held;
  still: number;
  f: Frame | null; heft: Heft | null; r: number;
  lent: Lent | null; own: RAPIER.Collider | null;
  age: number; struck: number; told: boolean; lost: boolean;
  inside: Vehicle | null; retry: number;
  glide: { t: number; len: number; hop: number; p: Vector3; q: Quaternion } | null;
  mid: V3;
}

interface Blow { vx: number; vz: number; mass: number; vehicle?: Vehicle; byPlayer: boolean; force: number; quiet?: boolean }

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const isBike = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';
const Q = new Quaternion(), V = new Vector3();

export class Knocks {
  private ctx: Ctx; private real: RealService;
  private all = new Map<Thing, One>();
  private live: One[] = [];
  private byProp = new Map<Prop, One>();
  private clock = 0; private look = 0; private seq = 0;
  private blow: Blow | null = null;
  private swing: GameEvents['player:attack'] | null = null;
  private fought = -9;
  private letting = false;
  private reins: Reins;

  constructor(ctx: Ctx, real: RealService) {
    this.ctx = ctx; this.real = real; this.reins = new Reins(ctx.physics);
    const ev = ctx.events;
    for (const t of real.things) this.enrol(t);
    ev.on('real:enrolled', (e) => { if (e.thing) this.enrol(e.thing); });
    ev.on('real:gone', (e) => { if (e.thing) this.forget(e.thing); });
    ev.on('propphys:hit', (e) => { if (e.prop?.source === SOURCE) this.hit(e); });
    ev.on('player:attack', (e) => { if (this.live.length && !e.target && e.officer === undefined) this.swing = { ...e }; });
    ev.on('real:offence', (o) => this.heard(o));
    ev.on('ped:hit', (e) => { if (e.byPlayer && !e.vehicle) { this.fought = this.clock; this.swing = null; } });
  }

  get count() { return this.live.length; }

  private enrol(t: Thing) {
    if (!may('prop-knock')) return;
    if (this.all.has(t) || !t.object?.isObject3D) return;
    const o = t.object;
    this.all.set(t, {
      t, o, state: 'wait', parent: o.parent, home: new Held().keep(o), put: new Held(), still: 0, f: null, heft: null, r: 0,
      lent: null, own: null, age: 0, struck: -9, told: false, lost: false, inside: null, retry: 0, glide: null, mid: { x: 0, y: 0, z: 0 },
    });
  }

  private forget(t: Thing) {
    const k = this.all.get(t);
    if (!k) return;
    this.all.delete(t);
    this.rest(k, true);
  }

  private rest(k: One, home: boolean) {
    const moved = k.state === 'down' || k.state === 'glide';
    this.unlend(k);
    if (moved && home && k.o.parent === k.parent) k.home.put(k.o);
    k.t.down = false; k.glide = null; k.state = 'wait'; k.still = 0; k.f = null; k.heft = null; k.own = null; k.inside = null;
    const i = this.live.indexOf(k);
    if (i >= 0) this.live.splice(i, 1);
    k.parent = k.o.parent; k.home.keep(k.o);
  }

  private unlend(k: One) {
    const l = k.lent;
    if (!l) return;
    k.lent = null; this.byProp.delete(l.prop);
    this.letting = true;
    try { l.withdraw(); } finally { this.letting = false; }
  }


  private floor(x: number, z: number, y: number) {
    const hit = this.ctx.physics.raycast({ x, y: y + 0.5, z }, { x: 0, y: -1, z: 0 }, 6, GROUP.ground | GROUP.static);
    return hit ? hit.point.y : this.ctx.services.world?.groundY?.(x, z, y) ?? this.ctx.geo?.height?.(x, z) ?? y;
  }

  private borne(o: Object3D) {
    const S = this.ctx.services, me = S.player?.character?.object;
    for (let p = o.parent; p && p !== this.ctx.scene; p = p.parent) {
      if (p === me || (p as { isBone?: boolean }).isBone || this.real.find(p)) return true;
      for (const v of S.vehicles?.all ?? []) if (v.object === p) return true;
    }
    return false;
  }

  private ownCollider(f: Frame): RAPIER.Collider | null {
    const ph = this.ctx.physics, R = ph.R;
    let found: RAPIER.Collider | null = null;
    const shape = new R.Cuboid(Math.max(0.05, f.size.x * 0.4), Math.max(0.05, f.size.y * 0.4), Math.max(0.05, f.size.z * 0.4));
    ph.world.intersectionsWithShape({ x: f.x, y: f.y + f.size.y / 2, z: f.z }, { x: 0, y: Math.sin(f.yaw / 2), z: 0, w: Math.cos(f.yaw / 2) }, shape, (c) => {
      if (ph.tagOf(c)?.kind !== 'prop' || c.shapeType() !== R.ShapeType.Cuboid || c.parent()) return true;
      const e = c.halfExtents(), at = c.translation();
      if (!e || Math.hypot(at.x - f.x, at.z - f.z) > 0.5 || Math.max(e.x, e.z) * 2 > Math.max(f.size.x, f.size.z) + 0.6) return true;
      found = c; return false;
    }, undefined, groups(GROUP.all, GROUP.static | GROUP.prop));
    return found;
  }

  private tethered(t: Thing) { return t.kind === 'gear'; }
  private after(t: Thing): number | null {
    const r = t.opts.restore;
    if (typeof r === 'number' && Number.isFinite(r) && r >= 0) return r;
    return t.kind === 'gear' && !t.opts.moved ? GEAR_BACK : null;
  }

  private arm(k: One) {
    const { t, o } = k;
    if (this.borne(o)) { k.still = -2; return; }
    const f = measure(o, t.opts.size);
    if (!f) { k.still = -2; return; }
    const what = t.opts.what ?? (o.name || t.name || '');
    const heft = heftOf(what, f.size, this.tethered(t));
    if (!heft) { k.state = 'never'; return; }
    k.own = this.ownCollider(f);
    if (!k.own) {
      const gap = f.y - this.floor(f.x, f.z, f.y);
      if (gap > (t.opts.what ? RAISED : FLOATS) && !t.opts.size) { k.still = -3; return; }
    }
    k.f = f; k.heft = heft; k.r = Math.hypot(heft.size.x, heft.size.z) / 2;
    k.mid.x = f.x; k.mid.y = f.y + heft.size.y / 2; k.mid.z = f.z;
    const at = t.position; t.home.x = at.x; t.home.y = at.y; t.home.z = at.z;
    k.state = 'stand';
    const v = this.driven();
    k.inside = v && this.meets(k, v, 0) ? v : null;
    this.live.push(k);
  }

  private driven(): Vehicle | null {
    const S = this.ctx.services;
    return S.vehicles?.current ?? (S.player?.mode === 'drive' ? S.player.vehicle : null);
  }


  update(dt: number) {
    if (!this.all.size) return;
    this.clock += dt;
    if ((this.look -= dt) <= 0) { this.look = LOOK; this.scan(); }
    if (!this.live.length) { this.swing = null; return; }
    const v = this.driven();
    if (v) this.drive(v, dt); else this.bump();
    if (this.swing) { const s = this.swing; this.swing = null; if (this.clock - this.fought > 0.15) this.punch(s); }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const k = this.live[i];
      if (k?.state === 'down') this.tend(k, dt);
      else if (k?.state === 'glide') this.slide(k, dt);
    }
  }

  private scan() {
    const S = this.ctx.services, me = S.player?.position;
    if (!me || !lends(S.propphys)) return;
    for (const k of this.all.values()) {
      if (k.state === 'down' || k.state === 'glide') continue;
      const { o, t } = k;
      if (k.state === 'stand') {
        if (t.kind === 'exempt' || o.parent !== k.parent || !k.home.same(o) || !attached(o, this.ctx.scene) || !shown(o)) this.rest(k, false);
        continue;
      }
      if (t.kind === 'exempt') continue;
      if (o.parent !== k.parent || !k.home.same(o)) { k.parent = o.parent; k.home.keep(o); k.still = 0; k.state = 'wait'; continue; }
      if (k.state === 'never' || !o.parent) continue;
      if ((k.still += LOOK) < SETTLE) continue;
      if (!attached(o, this.ctx.scene) || !shown(o)) { k.still = 0; continue; }
      const at = t.position;
      if (Math.abs(at.x - me.x) > REACH || Math.abs(at.z - me.z) > REACH) continue;
      this.arm(k);
    }
  }

  private taken(k: One) {
    const o = k.o;
    if (o.parent !== k.parent || !attached(o, this.ctx.scene) || !k.home.sized(o)) return true;
    return !k.put.placed(o) && !k.home.placed(o);
  }


  private meets(k: One, v: Vehicle, lead: number, dir = 1) {
    const p = v.position, dx = k.mid.x - p.x, dz = k.mid.z - p.z, far = v.size.z / 2 + k.r + lead;
    if (Math.abs(dx) > far || Math.abs(dz) > far) return false;
    const h = k.heft!.size, bike = isBike(v);
    if (k.mid.y - h.y / 2 > p.y + v.size.y || k.mid.y + h.y / 2 < p.y - 0.3) return false;
    const fx = -Math.sin(v.yaw) * dir, fz = -Math.cos(v.yaw) * dir;
    const along = dx * fx + dz * fz, across = Math.abs(dx * -fz + dz * fx);
    const c = Math.abs(Math.cos(k.f!.yaw - v.yaw)), s = Math.abs(Math.sin(k.f!.yaw - v.yaw));
    const deep = (c * h.z + s * h.x) / 2, wide = (c * h.x + s * h.z) / 2;
    const hw = bike ? 0.35 : v.size.x / 2, hl = v.size.z / 2;
    return across < hw + wide * 0.85 && along > -hl && along < hl + deep * 0.85 + lead;
  }

  private drive(v: Vehicle, dt: number) {
    if (!v.size || !may('prop-knock')) return;
    const b = v.body?.isValid() && v.body.isDynamic() ? v.body : null;
    let vx: number, vz: number;
    if (b) { const l = b.linvel(); vx = l.x; vz = l.z; } else { vx = -Math.sin(v.yaw) * v.speed; vz = -Math.cos(v.yaw) * v.speed; }
    const speed = Math.hypot(vx, vz), bike = isBike(v);
    const dir = vx * -Math.sin(v.yaw) + vz * -Math.cos(v.yaw) < 0 ? -1 : 1;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const k = this.live[i];
      if (!k) continue;
      if (k.inside) { if (k.inside !== v || !this.meets(k, v, 0.5)) k.inside = null; continue; }
      if (speed < 0.6 || k.state !== 'stand' || this.clock < k.retry) continue;
      if (!this.meets(k, v, speed * Math.min(dt, 0.05) + 0.1, dir)) continue;
      const ux = vx / speed, uz = vz / speed, dx = k.mid.x - v.position.x, dz = k.mid.z - v.position.z;
      if (dx * ux + dz * uz < 0) continue;
      const prof = k.heft!.profile;
      if (bike && !prof.bikes) continue;
      const side = clamp((dx * -uz + dz * ux) / (v.size.x / 2), -1, 1) * 0.45;
      let wx = ux - uz * side, wz = uz + ux * side;
      const n = Math.hypot(wx, wz); wx /= n; wz /= n;
      const mass = bike ? clamp(b?.mass() ?? 100, 90, 140) : Math.max(500, b?.mass() || 1400);
      const pace = this.pace(k, speed, mass);
      if (this.strike(k, { vx: wx * pace, vz: wz * pace, mass, vehicle: v, byPlayer: true, force: clamp(speed / (bike ? 10 : 20), 0.1, 1) }, speed) === false) k.retry = this.clock + 0.3;
    }
  }

  private bump() {
    if (!may('prop-knock')) return;
    const S = this.ctx.services, P = S.player, vel = P?.velocity;
    if (!vel || P.mode !== 'foot') return;
    const speed = Math.hypot(vel.x, vel.z);
    if (speed < 2.5 || (speed < SPRINT && !S.skate?.riding)) return;
    const me = P.position, ux = vel.x / speed, uz = vel.z / speed;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const k = this.live[i];
      if (!k || k.state !== 'stand' || k.t.kind !== 'scenery' || k.own || k.heft!.profile.mass > BUMPABLE || k.heft!.profile.fixing !== 'loose') continue;
      const dx = k.mid.x - me.x, dz = k.mid.z - me.z, reach = 0.3 + Math.min(k.r, 0.8) * 0.8;
      if (dx * dx + dz * dz > reach * reach || Math.abs(k.f!.y - me.y) > 1 || dx * ux + dz * uz <= 0) continue;
      const pace = Math.min(speed, 4.5);
      this.strike(k, { vx: ux * pace, vz: uz * pace, mass: 80, byPlayer: true, force: 0.2, quiet: true });
    }
  }

  private pace(k: One, speed: number, mass: number) {
    const p = k.heft!.profile;
    if (p.fixing === 'fixed' && p.outcome === 'bend') return Math.max(speed, Math.sqrt((2.2 * p.threshold) / mass));
    return this.tethered(k.t) && p.fixing !== 'fixed' ? Math.min(speed, GEAR_PACE) : speed;
  }


  private punch(e: GameEvents['player:attack']) {
    const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
    let best: One | null = null, score = Infinity, bx = fx, bz = fz;
    for (const k of this.live) {
      if (k.state === 'glide' || !k.heft!.punchable) continue;
      const dx = k.mid.x - e.x, dz = k.mid.z - e.z, d = Math.hypot(dx, dz), h = k.heft!.size;
      const gap = d - Math.min(k.r, 1.2) * 0.8;
      if (gap > ARM || Math.abs(k.mid.y - e.y) > 1.6 + h.y / 2) continue;
      const face = d > 0.05 ? (dx * fx + dz * fz) / d : 1;
      if (face < 0.5 && gap > 0.2) continue;
      const s = gap + (1 - face) * 1.5;
      if (s < score) {
        score = s; best = k;
        const w = d > 0.2 ? 0.5 / d : 0;
        bx = fx + dx * w; bz = fz + dz * w;
      }
    }
    if (!best) return;
    const n = Math.hypot(bx, bz) || 1, heavy = (e.combo ?? 0) >= 2;
    this.fist(best, bx / n, bz / n, heavy ? 0.8 : 0.45 + 0.1 * (e.combo ?? 0), true, false);
  }

  private fist(k: One, dx: number, dz: number, force: number, byPlayer: boolean, quiet: boolean) {
    if (spares('prop-punch')) return;
    const mass = 60, p = k.heft!.profile, tip = p.bands?.find((b) => b.outcome === 'tip')?.speed ?? 0;
    let speed = 2.6 + force * 3.2;
    if (p.outcome !== 'shove') speed = Math.max(speed, tip * 1.25);
    speed = this.pace(k, speed, mass);
    this.strike(k, { vx: dx * speed, vz: dz * speed, mass, byPlayer, force, quiet });
  }

  private heard(o: Offence) {
    if (spares('prop-knock')) return;
    if (o.cause === 'knock') return;
    if (o.person && o.cause === 'punch' && o.byPlayer) { this.fought = this.clock; this.swing = null; return; }
    const k = o.thing && this.all.get(o.thing);
    if (!k || (k.state !== 'stand' && k.state !== 'down')) return;
    const from = o.vehicle?.position ?? this.ctx.services.player?.position;
    if (!from) return;
    let dx = k.mid.x - from.x, dz = k.mid.z - from.z;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const force = clamp(o.force || 0.5, 0.1, 1);
    if (o.cause === 'punch') { this.fist(k, dx, dz, force, o.byPlayer, true); return; }
    const mass = o.vehicle && isBike(o.vehicle) ? 110 : 1400, speed = this.pace(k, o.speed ?? 3 + force * 12, mass);
    this.strike(k, { vx: dx * speed, vz: dz * speed, mass, vehicle: o.vehicle, byPlayer: o.byPlayer, force, quiet: true });
  }


  private speed = 0;

  private strike(k: One, b: Blow, real = Math.hypot(b.vx, b.vz)) {
    if (spares('prop-knock')) return false;
    const sys = this.ctx.services.propphys;
    if (!lends(sys)) return false;
    if (k.state === 'stand' && (k.t.kind === 'exempt' || !k.home.same(k.o) || k.o.parent !== k.parent || !attached(k.o, this.ctx.scene) || !shown(k.o))) { this.rest(k, false); return false; }
    if (!k.lent) {
      const f = k.f!;
      k.lent = lend(sys, this.ctx.physics, {
        id: `thing${k.t.id}.${++this.seq}`, kind: k.heft!.profile.family, x: f.x, y: f.y, z: f.z, yaw: f.yaw, size: k.heft!.size, profile: k.heft!.profile, collider: k.own,
        take: () => {
          if (k.state !== 'stand' || !k.t.alive) return false;
          k.state = 'down'; k.t.down = true; k.age = 0; k.told = false; k.lost = false; k.put.keep(k.o);
          return true;
        },
        back: () => this.returned(k),
      });
      if (!k.lent) { this.rest(k, false); k.state = 'never'; return false; }
      this.byProp.set(k.lent.prop, k);
    }
    this.blow = b; this.speed = real;
    try {
      const prop = k.lent.prop, went = sys.strike(prop, { vx: b.vx, vz: b.vz, mass: b.mass, vehicle: b.vehicle }) !== 'hold';
      if (went && this.tethered(k.t) && k.f && k.heft?.profile.fixing === 'loose') this.reins.hold(prop, k.f, () => this.tethered(k.t));
      return went;
    }
    finally { this.blow = null; }
  }

  private hit(e: PropHit) {
    const k = this.byProp.get(e.prop);
    if (!k || e.outcome === 'hold') return;
    const b = this.blow;
    if (!b) { k.told = false; return; }
    e.player = b.byPlayer;
    k.told = false;
    if (e.again && this.clock - k.struck < AGAIN) return;
    k.struck = this.clock;
    if (b.quiet) return;
    const o: Parameters<RealService['offend']>[0] = { cause: 'knock', thing: k.t, byPlayer: b.byPlayer, force: b.force, down: true, at: { x: k.mid.x, y: k.mid.y, z: k.mid.z } };
    if (b.vehicle) { o.vehicle = b.vehicle; o.speed = this.speed; }
    this.real.offend(o);
  }


  private tend(k: One, dt: number) {
    const p = k.lent?.prop;
    if (!p) return;
    if (this.taken(k)) { this.rest(k, false); return; }
    if (k.t.kind === 'exempt') { this.goHome(k); return; }
    k.age += dt;
    const body = p.body;
    if (body?.isValid()) {
      const c = body.worldCom();
      k.mid.x = c.x; k.mid.y = c.y; k.mid.z = c.z;
    }
    if (p.asleep && !k.told) {
      k.told = true;
      this.follow(k);
      if (this.tethered(k.t) && this.strayed(k)) k.lost = true;
      else this.tell(k);
      if (k.state !== 'down') return;
    } else if (!p.asleep) k.told = false;
    const wait = k.lost ? Math.min(1.5, k.age) : this.after(k.t);
    if (wait !== null && k.age >= wait && this.clear(k)) this.goHome(k);
  }

  private strayed(k: One) {
    const f = k.f!, m = k.mid, S = this.ctx.services;
    if (Math.hypot(m.x - f.x, m.z - f.z) > GEAR_ROAM || Math.abs(m.y - (f.y + k.heft!.size.y / 2)) > 2.5) return true;
    if (S.interiors?.inside) return false;
    if (S.world?.channelAt?.(m.x, m.z, m.y) && !S.world.channelAt(f.x, f.z, f.y)) return true;
    if (S.world?.surfaceAt?.(m.x, m.z, m.y) === 'water') return true;
    const geo = this.ctx.geo;
    return !!geo?.buildingAt?.(m.x, m.z) && !geo.buildingAt(f.x, f.z);
  }

  private clear(k: One) {
    const v = this.driven();
    if (!v) return true;
    return Math.hypot(v.position.x - k.f!.x, v.position.z - k.f!.z) > v.size.z / 2 + k.r;
  }

  private tell(k: One) {
    const fn = k.t.opts.moved;
    if (!fn) return;
    const at = k.t.position;
    try { fn({ x: at.x, y: at.y, z: at.z }); } catch (e) { console.warn('[real] moved', e); }
  }

  private returned(k: One) {
    if (this.letting || k.state !== 'down') return;
    this.arrived(k);
  }

  private arrived(k: One) {
    k.home.put(k.o);
    k.state = 'stand'; k.glide = null; k.t.down = false; k.lost = false;
    const f = k.f!;
    k.mid.x = f.x; k.mid.y = f.y + k.heft!.size.y / 2; k.mid.z = f.z;
    this.tell(k);
  }

  private goHome(k: One) {
    this.unlend(k);
    const d = k.o.position.distanceTo(k.home.p);
    k.state = 'glide';
    k.glide = { t: 0, len: clamp(0.45 + d * 0.06, 0.45, 1.1), hop: clamp(0.25 + d * 0.08, 0.25, 1), p: k.o.position.clone(), q: k.o.quaternion.clone() };
    k.put.keep(k.o);
  }

  private slide(k: One, dt: number) {
    const g = k.glide!;
    if (this.taken(k)) { this.rest(k, false); return; }
    const u = Math.min(1, (g.t += dt) / g.len);
    if (u >= 1) { this.arrived(k); return; }
    const e = u * u * (3 - 2 * u);
    k.o.position.lerpVectors(g.p, k.home.p, e);
    k.o.position.y += Math.sin(u * Math.PI) * g.hop;
    k.o.quaternion.slerpQuaternions(g.q, k.home.q, e);
    touch(k.o); k.put.keep(k.o);
  }

  private follow(k: One) {
    const p = k.lent?.prop, b = p?.body;
    if (!p || !b?.isValid()) return;
    const view = p.view;
    if (view && typeof (this.ctx.services.propphys as { add?: unknown }).add === 'function') carry(k.o, k.f!, view.position, view.quaternion);
    else { const t = b.translation(), r = b.rotation(); carry(k.o, k.f!, V.set(t.x, t.y, t.z), Q.set(r.x, r.y, r.z, r.w)); }
    k.put.keep(k.o);
  }

  lateUpdate() {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const k = this.live[i];
      if (k.state !== 'down' && k.state !== 'glide') continue;
      if (this.taken(k)) { this.rest(k, false); continue; }
      if (k.state === 'down') this.follow(k); else k.put.put(k.o);
    }
  }
}
