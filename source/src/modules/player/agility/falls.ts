import { Vector3 } from 'three/webgpu';
import { refuse } from '../../../core/peaceful-vehicles.ts';
import { yawForward } from '../../../core/geo.ts';
import { underfoot } from '../../../core/paved-floors.ts';
import { GROUP, type RAPIER, type V3 } from '../../../core/physics.ts';
import { harmAllowed } from '../peaceful-harm/block.ts';
import type { GameEvents } from '../../../core/types.ts';
import type { Anim, RagdollStart } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { memberOf } from '../body.ts';
import { impactOf, timeToLand } from '../jumpb/arc.ts';
import type { Impact } from '../moves/impact.ts';
import type { Player } from '../player.ts';
import { contact, otherSide, pushOf, type Contact } from '../tumble/choice.ts';
import { allowsFall, SOAKS, underWay, bailsLoose, bailStart, dropStart, fallDamage, HARD_FALL, knockoutStart, LOSE_AFTER, LOSE_LEFT, LOSE_TOTAL, struckStart, twoWheels, type Start } from './falls-rules.ts';
import type { Host } from './host.ts';
import { gateSpills, type SpillGate } from './spill.ts';
import { allowsSpill } from './spill-rules.ts';

const FOOTING = GROUP.ground | GROUP.static | GROUP.prop;
const LOOSE = 13;
const EDGE = 2.5;
const GRACE = 4;

interface More {
  settled: boolean; bail: unknown; act: { playing: boolean; hold: boolean };
  dive?: { stop?(): void }; crawl?: { t: number };
  melee: { stop?(): void }; striding: boolean;
  wading: { canSwim?: boolean; line?: number; at?(x: number, y: number, z: number): number; splash?(f: V3, k: number): void };
  wipes: { run?: { up: boolean } | null; end?(r: object): void };
}
type Blow = GameEvents['melee:hit'];
interface Owed { land: number; damage: number; source: string; crest?: number; by: number }

export class Falls {
  protected h: Host;
  private p: More;
  private owed: Owed | null = null;
  private shed: Start['shed'] | null = null;
  private deck: { y: number; ax: number; az: number; lane: NonNullable<Start['begin']['avoid']> | null } | null = null;
  private spills: SpillGate | null = null;
  private t = 0;
  private limit = 0;
  private scout = 0;
  private wade = 0;
  private blow: Blow | null = null;
  private blowAt = -10;
  private last: { at: number; source?: string; amount: number; free: boolean; car: Vehicle | null; vx: number; vz: number } | null = null;

  constructor(h: Host) {
    this.h = h; this.p = h as unknown as More;
    if (!h.wipes?.ragdoll) return;
    const ev = h.ctx.events;
    gateSpills(h.ctx, (this.spills = {
      open: (v) => {
        const S = h.ctx.services, A = S.activities, f = v.position;
        return harmAllowed() && h.wipes.lends(v) && h.vehicle === v && !h.dead && !h.locked && !h.moving && !h.indoors && !h.cam.director?.active && !h.cam.firstPerson && !S.player.cameraFocused
          && (S.police?.arrest ?? 0) <= 0.7 && !S.vehicles?.status?.(v)?.water && allowsSpill(underWay(A), A?.objective?.timeLeft) && !this.wet(f.x, f.y, f.z) && !h.where.enclosure(f.x, f.y, f.z);
      },
      safe: (x, y, z) => !this.wet(x, y, z) && !h.where.enclosure(x, y, z),
    }));
    ev.on('melee:hit', (e) => { if (e.by === 'opponent' && e.health <= 0) { this.blow = e; this.blowAt = h.ctx.time; } });
    ev.on('player:damaged', (e) => {
      if (h.ctx.state.health > 0) return;
      this.last = { at: h.ctx.time, source: e.source, amount: e.amount, free: this.free(true), car: h.vehicle, vx: h.velocity.x, vz: h.velocity.z };
    });
    ev.on('player:wipeout-impact', (e) => { if (e.first && this.owed) this.pay(); });
    ev.on('player:wipeout', (e) => {
      if (e.phase === 'start') return;
      if (e.phase !== 'cancel') this.pay();
      this.owed = null;
      h.ctx.physics.beforeStep.delete(this.tick);
    });
  }
  static of(p: Player) { return new Falls(p as unknown as Host); }

  private free(dying = false) {
    const h = this.h, b = h.body, p = this.p, S = h.ctx.services, f = h.position;
    if (!h.wipes?.ragdoll || h.wipes.active || h.locked || h.moving || !p.settled || h.indoors || b.ghost || b.underground || b.descent?.active) return false;
    if (!dying && (h.dead || h.vehicle)) return false;
    if (h.wading.depth > 0 || h.wading.swimming || S.transit?.riding || h.cam.director?.active || h.cam.firstPerson) return false;
    if ((S.police?.arrest ?? 0) > 0.7 || (p.act?.playing && p.act.hold)) return false;
    const A = S.activities;
    if (!allowsFall(underWay(A), A?.objective?.timeLeft)) return false;
    return !this.wet(f.x, f.y, f.z) && !h.where.enclosure(f.x, f.y, f.z);
  }

  private wet(x: number, y: number, z: number) {
    const W = this.h.ctx.services.world;
    if (!W) return false;
    const c = W.channelAt?.(x, z, y);
    if (c) return c.depth > 0 && y - c.level < 0.6;
    return W.surfaceAt(x, z, y) === 'water' && y - W.groundY(x, z, y) < 0.6;
  }

  private room(x: number, y: number, z: number, dx: number, dz: number, far: number) {
    return this.h.ctx.physics.raycast({ x, y: y + 0.6, z }, { x: dx, y: 0, z: dz }, far, GROUP.static)?.dist ?? far;
  }

  private own(anim: Anim = 'idle'): RagdollStart['from'] {
    const h = this.h, o = h.character.object.position, f = h.position;
    if (Math.hypot(o.x - f.x, o.y - f.y, o.z - f.z) > 1.5) return { anim, at: { x: f.x, y: f.y, z: f.z }, yaw: h.yaw };
    o.set(f.x, f.y, f.z);
    return undefined;
  }

  private start(s: Start, owed: Owed | null = null) {
    const h = this.h, p = this.p;
    if (!h.wipes.fall(s.begin, s.watch)) return false;
    h.jumps.release(); h.jumped = false; h.absorb = h.turnVel = 0; h.steps.release();
    p.striding = false; p.melee?.stop?.(); p.dive?.stop?.();
    if (p.crawl) p.crawl.t = -1;
    this.owed = owed; this.shed = s.shed ?? null; this.t = this.wade = 0; this.deck = null;
    this.limit = (s.begin.most ?? 3) + s.begin.rest + s.begin.rise + GRACE;
    h.ctx.physics.beforeStep.add(this.tick);
    return true;
  }

  private tick = (dt: number) => {
    const h = this.h;
    if (!h.wipes.active) { this.owed = null; h.ctx.physics.beforeStep.delete(this.tick); return; }
    this.t += dt;
    if (this.owed && this.t > this.owed.by) this.pay();
    const d = h.wipes.ragdoll!;
    if (this.shed && this.t > 0.15) {
      const v = d.velocity, sp = Math.hypot(v.x, v.z);
      if (d.landed || sp <= this.shed.to) this.shed = null;
      else { const k = Math.min(sp - this.shed.to, this.shed.rate * dt) / sp; d.push(-v.x * k, 0, -v.z * k); }
    }
    if (this.deck) this.keepOn(this.deck);
    if ((this.wade -= dt) <= 0) { this.wade = 0.1; if (this.soak()) return; }
    if (h.indoors || (!h.dead && this.t > this.limit)) h.wipes.cancel(0.3);
  };

  private soak() {
    const h = this.h, d = h.wipes.ragdoll!, W = this.p.wading, run = this.p.wipes.run, c = d.centre;
    if (!run || run.up || h.dead || !d.landed || c.y - d.ground > 1 || !W.canSwim || !this.p.wipes.end) return false;
    const line = W.line, depth = W.at?.(c.x, d.ground, c.z) ?? 0;
    W.line = line;
    if (!(depth > SOAKS)) return false;
    const [x, z] = h.where.clampToWorld(c.x, c.z, 1), y = h.where.groundY(x, z, c.y);
    this.pay();
    if (h.dead || this.p.wipes.run !== run) return false;
    this.p.wipes.end(run);
    h.body.place(x, y, z); h.position.set(x, y, z); h.prev.copy(h.position);
    h.crest = y; h.airTime = 0;
    W.splash?.(h.position, 0.7);
    return true;
  }

  private over(x: number, y: number, z: number) {
    return y - this.h.ctx.geo.height(x, z) > EDGE && !this.h.body.floorAt(x, y + 1.5, z, 1.5 + EDGE, FOOTING);
  }

  private brink(f: V3, ax: number, az: number, ox: number, oz: number) {
    for (const [a, o] of [[1.5, 2.5], [4, 4], [7, 5.5], [10, 7]]) if (this.over(f.x + ax * a + ox * o, f.y, f.z + az * a + oz * o)) return true;
    return false;
  }

  private guard(y: number, ax: number, az: number, s: Start) {
    if (y - this.h.ctx.geo.height(this.h.position.x, this.h.position.z) > EDGE) this.deck = { y, ax, az, lane: s.begin.avoid ?? null };
  }

  private keepOn(D: NonNullable<Falls['deck']>) {
    const d = this.h.wipes.ragdoll!, c = d.centre, v = d.velocity;
    if (d.settled || c.y < D.y - 0.5) { this.deck = null; return; }
    const along = v.x * D.ax + v.z * D.az, sx = v.x - D.ax * along, sz = v.z - D.az * along, side = Math.hypot(sx, sz);
    if (side < 0.3) return;
    const reach = 1 + side * 0.5, lead = along * 0.4;
    if (!this.over(c.x + (sx / side) * reach + D.ax * lead, D.y, c.z + (sz / side) * reach + D.az * lead)) return;
    if (D.lane) D.lane.seconds = -1;
    d.push(-sx, 0, -sz);
  }

  private surface(x: number, y: number, z: number, c?: RAPIER.Collider | null) {
    const { ctx, where } = this.h;
    if (c && c !== ctx.physics.ground && y > where.groundY(x, z, y) + 0.5) {
      const kind = ctx.physics.tagOf(c)?.kind;
      if (kind === 'vehicle' || memberOf(c, GROUP.vehicle)) return 'steel';
      if (kind === 'building') return 'concrete';
    }
    return underfoot(ctx.services, ctx.services.world?.surfaceAt(x, z, y) || 'concrete', x, y, z);
  }

  private pay() {
    const o = this.owed, h = this.h, d = h.wipes.ragdoll;
    if (!o || !d) return;
    this.owed = null;
    const { x, z } = d.centre, ev = h.ctx.events, y = d.ground;
    if (o.source === 'vehicle') { ev.emit('player:land', { surface: h.ctx.services.world?.surfaceAt(x, z, y) || 'concrete', speed: o.land }); return; }
    const g = h.body.floorAt(x, d.centre.y + 0.3, z, 4), at = g?.y ?? y;
    if (o.crest !== undefined) {
      o.land = Math.max(0.01, impactOf(o.crest - at)); o.damage = fallDamage(o.land);
      if (this.wet(x, at, z)) { ev.emit('player:land', { surface: 'water', speed: Math.min(o.land, 7) }); h.cam.land(1.2); return; }
      h.cam.land(4.5);
    }
    ev.emit('player:land', { surface: this.surface(x, at, z, g?.collider), speed: o.land });
    if (o.damage > 0) h.damage(o.damage, o.source);
  }

  struck(hit: Impact, car: Vehicle): boolean {
    if (refuse('player')) return false;
    if (!hit.knock || !this.free()) return false;
    const h = this.h, f = h.body.feet, k = Math.hypot(hit.vx, hit.vz) || 1;
    if (!harmAllowed()) return false;
    let c = contact(car, f);
    const speed = Math.max(c.speed, k * 0.8), room = (q: Contact) => this.room(f.x, f.y, f.z, q.ox, q.oz, 4);
    const near = room(c);
    if (near < Math.min(2, c.exit) && room(otherSide(c)) > near + 1) c = otherSide(c);
    const [dx, dz] = pushOf(c, true);
    const edge = (q: Contact) => this.brink(f, q.ax, q.az, q.ox, q.oz);
    let held = edge(c);
    if (held && !edge(otherSide(c)) && room(otherSide(c)) >= Math.min(2, c.exit)) { c = otherSide(c); held = false; }
    const y = f.y, s = struckStart(car, c, f, h.velocity.x, h.velocity.z, speed);
    s.begin.from = this.own();
    if (held) { s.begin.avoid = undefined; s.begin.velocity.y = Math.min(s.begin.velocity.y, 2); }
    if (!this.start(s, { land: s.land!, damage: 0, source: 'vehicle', by: 1.5 })) return false;
    this.guard(y, c.ax, c.az, s);
    h.ctx.events.emit('player:knocked', { kind: 'knockdown', dx, dz, strength: k, source: 'vehicle' });
    return true;
  }

  private seated(v: Vehicle, out: number, exit: V3): RagdollStart['from'] {
    const C = this.h.ctx.services.characters, s = v.seat ?? { x: -0.37, y: 0.55, z: 0 };
    const small = twoWheels(v), anim: Anim = v.kind === 'bike' ? 'ride' : v.kind === 'scooter' ? 'ride_stand' : 'drive';
    const cushion = small ? s : v.cabin?.find('driver')?.at ?? { x: s.x, y: s.y - 0.08, z: s.z };
    const off = C?.seatOffset?.(anim)?.y ?? (small ? 0.9 : 0.47);
    const same = small || (Math.sign(cushion.x) || -1) === out;
    v.object.updateWorldMatrix(true, false);
    const at = v.object.localToWorld(new Vector3(same ? cushion.x : out * Math.abs(cushion.x), cushion.y - off, cushion.z));
    if (v.size.z >= 8 || Math.hypot(at.x - exit.x, at.z - exit.z) > 3.5) return { anim: 'jump', at: { x: exit.x, y: exit.y, z: exit.z }, yaw: v.yaw };
    return { ...(same && { aboard: v.object }), anim, at: { x: at.x, y: at.y, z: at.z }, yaw: v.yaw };
  }

  bail(e: GameEvents['vehicle:bailout']): boolean { if (!harmAllowed()) return false;
    const h = this.h, v = e.vehicle, { x, z } = e.velocity, speed = Math.hypot(x, z), S = h.ctx.services;
    if (!bailsLoose(v, speed) || !this.free() || S.spareGlass?.sheltered(v) || S.vehicles?.status?.(v)?.water) return false;
    const [fx, fz] = yawForward(v.yaw), exit = { x: h.position.x, y: h.position.y, z: h.position.z }, c = v.position;
    const out = Math.sign((exit.z - c.z) * fx - (exit.x - c.x) * fz) || -1;
    const s = bailStart(v, x, z, -fz * out, fx * out);
    s.begin.from = this.seated(v, out, exit);
    if (!this.start(s, { land: s.land!, damage: Math.max(0, e.damage || 0), source: 'bailout', by: 0.8 })) return false;
    this.guard(exit.y, x / speed, z / speed, s);
    h.position.set(exit.x, exit.y, exit.z);
    h.ctx.events.emit('player:knocked', { kind: 'knockdown', dx: x / speed, dz: z / speed, strength: speed, source: 'bailout' });
    return true;
  }

  landed(speed: number, _drop: number): boolean { if (!harmAllowed()) return false;
    const h = this.h;
    if (!(speed > HARD_FALL) || h.busy || !this.free()) return false;
    const [fx, fz] = yawForward(h.yaw), s = dropStart(h.position, speed, h.velocity.x, 0, h.velocity.z, fx, fz);
    s.begin.from = this.own('fall');
    if (!this.start(s)) return false;
    h.damage(fallDamage(speed), 'fall');
    return true;
  }

  died(): boolean {
    const h = this.h, now = h.ctx.time, L = this.last && now - this.last.at < 0.05 ? this.last : null, B = this.blow && now - this.blowAt < 0.05 ? this.blow : null;
    this.last = this.blow = null;
    if ((L && !L.free) || !this.free(true)) return false;
    if (L?.source === 'police' || B?.fighter?.body?.officer || B?.officer || this.p.bail || h.knocked > 0 || h.rising > 0) return false;
    const f = h.position, [fx, fz] = yawForward(h.yaw), car = L?.car;
    let s: Start;
    if (car) {
      const S = h.ctx.services;
      if (S.spareGlass?.sheltered(car) || S.vehicles?.status?.(car)?.water) return false;
      const [cx, cz] = yawForward(car.yaw), out = Math.sign((f.z - car.position.z) * cx - (f.x - car.position.x) * cz) || -1;
      s = knockoutStart(f, -cz * out, cx * out, 0.5, 0, 0);
      s.begin.from = { anim: 'idle', at: { x: f.x, y: f.y, z: f.z }, yaw: car.yaw };
      s.begin.ignore = car; s.begin.ignoreFor = 0.5;
    } else {
      const air = h.body.grounded ? 0 : Math.min(-0.1, h.body.vel.y);
      const k = B ? Math.max(0.3, B.strength) : L ? Math.min(0.6, L.amount / 60) : 0;
      s = B ? knockoutStart(B, B.dirX, B.dirZ, k, h.velocity.x, h.velocity.z, air) : knockoutStart({ x: f.x, y: f.y + 1.3, z: f.z }, -fx, -fz, k, h.velocity.x, h.velocity.z, air);
      s.begin.voiced = !!B;
      s.begin.from = this.own();
    }
    return this.start(s);
  }

  after(dt: number) {
    const h = this.h, b = h.body;
    if (b.grounded || h.crest - b.feet.y < LOSE_AFTER || (this.scout -= dt) > 0) return;
    this.scout = 0.1;
    this.plunge();
  }

  private plunge() { if (!harmAllowed()) return;
    const h = this.h, b = h.body, f = b.feet, v = b.vel;
    if (v.y > -6 || !h.active || h.swing >= 0 || h.jumps.aimedFrom !== null || !this.free()) return;
    const below = b.floorAt(f.x, f.y, f.z, 60);
    if (!below) return;
    const left = f.y - below.y;
    if (left < LOSE_LEFT || h.crest - below.y < LOSE_TOTAL) return;
    const air = timeToLand(v.y, left, LOOSE, LOOSE), sp = Math.hypot(v.x, v.z), reach = sp > 8 ? 8 / sp : 1;
    const x = f.x + v.x * reach * air, z = f.z + v.z * reach * air;
    for (const [ox, oz] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) {
      const g = b.floorAt(x + ox, f.y + 0.5, z + oz, left + 3);
      if (!g || Math.abs(g.y - below.y) > 0.8 || g.ny < 0.9 || memberOf(g.collider, GROUP.vehicle | GROUP.prop | GROUP.resting) || g.collider.parent()?.isDynamic()) return;
      if (this.wet(x + ox, g.y, z + oz)) return;
    }
    if (!b.clearLine({ x: f.x, y: f.y + 1, z: f.z }, { x, y: below.y + 1.5, z }, FOOTING | GROUP.vehicle)) return;
    if (h.where.enclosure(x, below.y, z) || h.ctx.services.vehicles?.near(x, z, 4).length) return;
    const [fx, fz] = yawForward(h.yaw), speed = impactOf(h.crest - below.y);
    const s = dropStart(f, speed, v.x, v.y, v.z, fx, fz, air);
    s.begin.from = this.own('fall');
    this.start(s, { land: speed, damage: 0, source: 'fall', crest: h.crest, by: air + 1.5 });
  }
}
