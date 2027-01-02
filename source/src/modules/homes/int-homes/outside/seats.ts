
import { wrapAngle } from '../../../../core/geo.ts';
import type { Action } from '../../../../core/input.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Estate } from '../../estate.ts';
import { outdoorSeats, type OutdoorSeat } from './marks.ts';

interface Host { ctx: Ctx; busy: boolean; dead: boolean; sites: { estate?: Estate }[] }
interface Pose extends V3 { yaw: number }
interface Seat extends OutdoorSeat { estate: Estate; at: Pose; patio: object | null }
type Mover = { sidestep?(p: V3): void };
interface Held { seat: Seat; from: Pose; foot: V3; carry: V3 | null; t: number; length: number; freed: boolean }

const HOLD = 600;
const REACH = 1.4;
const PATIO_PRIORITY = 3;
const SETTLE = 0.4;
const KEYS: readonly Action[] = ['forward', 'back', 'left', 'right', 'jump'];
const DOWN = { x: 0, y: -1, z: 0 };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const flat = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

class OutdoorSitting {
  private h: Host;
  private held: Held | null = null;
  private now: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  private back: { off: Pose; t: number; length: number } | null = null;
  private ticket = 0;
  private unbend = 0;

  constructor(h: Host, seats: Seat[]) {
    this.h = h;
    const { ctx } = h;
    for (const s of seats) ctx.interactions.add({ label: 'Sit down', at: s.stand, radius: REACH, priority: s.patio ? PATIO_PRIORITY : 0, enabled: () => this.open(s), run: () => this.take(s) });
    ctx.interactions.add({ label: 'Stand up', at: null, priority: 5, enabled: () => !!this.held, run: () => this.rise() });
    ctx.events.on('player:teleport', () => this.drop());
    ctx.events.on('player:died', () => this.drop());
    ctx.events.on('player:mode', (e) => { if (e.mode !== 'foot') this.drop(); });
  }

  private get P() { return this.h.ctx.services.player; }
  private outdoors({ estate: e, patio }: Seat) {
    if (!e.active || this.h.busy || this.h.dead) return false;
    if (patio) return !!e.here && e.patioAt(this.P.position) === patio;
    return !e.here && !this.h.ctx.services.interiors?.inside;
  }

  private open(s: Seat) {
    const P = this.P, S = this.h.ctx.services;
    if (this.held || !this.outdoors(s) || Math.abs(P.position.y - s.stand.y) > 1) return false;
    if (P.mode !== 'foot' || !P.perform || P.dead || P.grounded === false || P.performing || P.traversing || P.boarding || P.swimming || P.wipingOut) return false;
    const A = S.activities;
    if ((A?.active && (A.holdsTravel ?? true)) || (S as { skate?: { riding?: boolean } }).skate?.riding) return false;
    return !S.pedestrians?.near?.(s.at.x, s.at.z, 0.6).some((f) => f.state === 'sit' || f.state === 'npc');
  }

  private hold(q: Held) {
    const n = ++this.ticket;
    void this.P.perform!('sit', HOLD, { hold: true, face: q.seat.yaw }).then((done) => {
      if (n !== this.ticket || this.held !== q) return;
      if (done && this.hold(q)) return;
      this.held = null; this.leave();
    });
    return !!this.P.performing;
  }

  private floor(p: V3): V3 | null {
    const hit = this.h.ctx.physics.raycast({ x: p.x, y: p.y + 0.5, z: p.z }, DOWN, 1, GROUP.ground | GROUP.static);
    return hit ? { x: p.x, y: hit.point.y, z: p.z } : null;
  }

  private way(a: V3, b: V3): V3 | null {
    const to = this.floor(b), d = flat(a, b);
    if (!to || d < 0.02 || Math.abs(to.y - a.y) > 0.4) return null;
    const dir = { x: (b.x - a.x) / d, y: 0, z: (b.z - a.z) / d };
    return [0.5, 1.2].some((up) => this.h.ctx.physics.raycast({ x: a.x, y: a.y + up, z: a.z }, dir, d, GROUP.static | GROUP.prop)) ? null : to;
  }

  private take(seat: Seat) {
    if (!this.open(seat)) return;
    const P = this.P, o = P.character.object, from = { x: o.position.x, y: o.position.y, z: o.position.z, yaw: o.rotation.y };
    const foot = { x: P.position.x, y: P.position.y, z: P.position.z };
    const q: Held = { seat, from, foot, carry: (P as Mover).sidestep ? this.way(foot, seat.stand) : null, t: 0, length: Math.min(0.9, 0.45 + Math.max(0, flat(from, seat.at) - 0.8) * 0.35), freed: false };
    this.held = q; this.back = null; this.bend();
    Object.assign(this.now, from);
    if (!this.hold(q)) { this.held = null; return; }
    this.h.ctx.services.audio?.play('sit', { volume: 0.7 });
  }

  private letGo() {
    this.ticket++;
    this.held = null;
    void this.P.perform?.('idle', 0);
  }

  private rise() {
    if (!this.held) return;
    const ch = this.P.character;
    this.letGo();
    ch.play('idle');
    this.leave();
    this.unbend = ch.oneShot?.('idle', { seconds: 0.3, upper: false }) ?? 0;
  }

  private leave() {
    const p = this.P.position, a = this.now, far = flat(a, p);
    this.back = far > 3 ? null : { off: { x: a.x - p.x, y: a.y - p.y, z: a.z - p.z, yaw: wrapAngle(a.yaw - this.P.yaw) }, t: 0, length: Math.min(0.7, 0.3 + far * 0.3) };
  }

  private drop() {
    if (this.held) this.letGo();
    this.back = null; this.bend();
  }

  private bend() {
    if (this.unbend > 0) this.P.character.oneShot?.(null);
    this.unbend = 0;
  }

  update(dt: number) {
    if (dt <= 0) return;
    const i = this.h.ctx.input, P = this.P;
    if (this.unbend > 0) {
      if (P.grounded === false || P.performing || P.traversing || P.boarding || i.pressed('attack')) this.bend();
      else this.unbend -= dt;
    }
    if (this.back && (this.back.t += dt) >= this.back.length) this.back = null;
    const q = this.held;
    if (!q) return;
    if (i.pressed('unstick') || !this.outdoors(q.seat)) { this.drop(); return; }
    const push = Math.max(...KEYS.map((k) => (i.pressed(k) ? 1 : i.value?.(k) ?? 0)));
    if (i.blocked || push < 0.2) q.freed = !i.blocked;
    else if (q.t > SETTLE && ((q.freed && push > 0.5) || KEYS.some((k) => i.pressed(k)))) { this.rise(); return; }
    q.t += dt;
    const k = ease(q.t / q.length), a = q.from, b = q.seat.at, n = this.now;
    n.x = mix(a.x, b.x, k); n.y = mix(a.y, b.y, k); n.z = mix(a.z, b.z, k);
    n.yaw = wrapAngle(a.yaw + wrapAngle(b.yaw - a.yaw) * ease(q.t / (q.length * 0.7)));
    if (q.carry) {
      const c = q.carry, f = q.foot, x = mix(f.x, c.x, k), z = mix(f.z, c.z, k), y = mix(f.y, c.y, k);
      (P as Mover).sidestep?.({ x, y: this.floor({ x, y, z })?.y ?? y, z });
      if (k >= 1) q.carry = null;
    }
  }

  pose() {
    const q = this.held, b = this.back;
    if (!q && !b) return;
    const ch = this.P.character, o = ch.object;
    ch.steer?.(null);
    if (q) { o.position.set(this.now.x, this.now.y, this.now.z); o.rotation.y = this.now.yaw; return; }
    const { off, t, length } = b!, k = 1 - ease(t / length);
    const p = this.P.position;
    o.position.set(p.x + off.x * k, p.y + off.y * k, p.z + off.z * k);
    o.rotation.y = wrapAngle(this.P.yaw + off.yaw * k);
  }
}

const all = new WeakMap<Host, OutdoorSitting>();

export function offerOutdoorSeats(h: Host) {
  const cushion = h.ctx.services.characters?.seatOffset?.('sit')?.y ?? 0.47;
  const seats = h.sites.flatMap(({ estate }) => (estate ? outdoorSeats(estate.entry.extra) : []).map((s) => ({
    ...s, estate: estate!, at: { x: s.top.x, y: Math.max(s.stand.y - 0.1, s.top.y - cushion), z: s.top.z, yaw: s.yaw }, patio: estate!.patioAt(s.stand),
  })));
  if (seats.length) all.set(h, new OutdoorSitting(h, seats));
}
export function stepOutdoorSeats(h: Host, dt: number) { all.get(h)?.update(dt); }
export function poseOutdoorSeats(h: Host) { all.get(h)?.pose(); }
