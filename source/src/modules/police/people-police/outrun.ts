
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { clamp, dist } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';

export const GIVE_UP = 35, FURTHEST = 55, REJOIN = 30;
export const CALL = 3, WATCH = 6;

const LINES = [
  'Suspect is getting away in a car! I need units on this!',
  '{She} is driving off. I cannot catch that on foot!',
  'All units, suspect fled in a vehicle. Look for a {person} at the wheel.',
  'Lost {him} to traffic. Somebody with wheels, take over!',
];

const WAITING = ['Suspect is sitting in a car down the street. Send a unit over.', 'I have eyes on {his} car, too far to reach on foot. Need a cruiser.'];

type Ride = { mode: string; vehicle?: { size: { x: number } } | null };
const driving = (p: Ride) => p.mode === 'drive' && !!p.vehicle && p.vehicle.size.x >= 1.2;

export function beyond(gap: number, speed: number, away: number) {
  return gap > FURTHEST || (gap > GIVE_UP && speed > 7 && away > 4);
}

interface Beat extends Officer { car?: { mode: string; d: { x: number; z: number } } | null; barred?: boolean }
export interface Pursuit {
  readonly feet: { busy(c: Officer): boolean };
  track(dt: number): void;
  reset(): void;
  carry(c: Officer, dt: number): boolean;
}
interface Stand { t: number; ran: boolean; said: boolean }

export class Outrun {
  private ctx: Ctx;
  private h: Host;
  private T: Pursuit;
  private say: (text: string) => void;
  private standing = new Map<Beat, Stand>();
  private off = new Set<Beat>();
  private told = -99;
  private n = 0;

  constructor(T: Pursuit, ctx: Ctx, h: Host, say: (text: string) => void) { this.T = T; this.ctx = ctx; this.h = h; this.say = say; }

  reset() { this.standing.clear(); this.off.clear(); }

  has(c: Officer) { return this.standing.has(c) || this.off.has(c); }

  private gap(c: Officer) {
    const [kx, kz] = this.h.known, [vx, vz] = this.h.knownVel, dx = kx - c.position.x, dz = kz - c.position.z, d = Math.hypot(dx, dz);
    return { d, speed: Math.hypot(vx, vz), away: (vx * dx + vz * dz) / (d || 1) };
  }

  private worth(c: Officer) {
    const p = this.ctx.services.player, { d, speed } = this.gap(c);
    if (this.h.wanted.gaveUp || this.h.indoors || p.mode === 'locked') return false;
    if (driving(p)) return d < REJOIN && speed < 5;
    return d < 150 && (d < 120 || this.h.seen);
  }

  private rejoin(c: Beat) {
    this.standing.delete(c); this.off.delete(c);
    c.state = this.h.wanted.searching ? 'search' : 'chase'; c.path = null; c.repath = 0; c.timer = 0; c.wait = 0; c.stuck = 0;
  }

  private drives(c: Beat) {
    const k = c.car, h = this.h;
    if (!k || k.mode !== 'parked') return false;
    const d = dist(k.d.x, k.d.z, h.known[0], h.known[1]);
    return (d > 30 && Math.hypot(h.knownVel[0], h.knownVel[1]) > 5) || d > (h.wanted.level <= 2 ? 400 : 200) || h.wanted.searching;
  }

  track() {
    if (!this.off.size && !this.standing.size) return;
    for (const c of this.standing.keys()) if (!this.h.cops.includes(c) || (c.state !== 'chase' && c.state !== 'search')) this.standing.delete(c);
    for (const c of this.off) {
      if (!this.h.cops.includes(c) || (c.state !== 'patrol' && c.state !== 'return')) this.off.delete(c);
      else if (this.worth(c)) this.rejoin(c);
    }
  }

  carry(c: Beat, dt: number) {
    let s = this.standing.size ? this.standing.get(c) : undefined;
    const p = this.ctx.services.player, h = this.h;
    if (!s) {
      if (c.state !== 'chase' || !driving(p) || !h.wanted.level || h.indoors || h.bust) return false;
      if (c.car?.mode === 'block' || c.wait > 0 || this.T.feet.busy(c)) return false;
      const { d, speed, away } = this.gap(c);
      if (!beyond(d, speed, away)) return false;
      this.standing.set(c, (s = { t: 0, ran: c.speed > 3, said: false }));
      c.path = null; c.barred = false;
    } else if (this.worth(c)) { this.rejoin(c); return false; }

    s.t += dt;
    const o = c.position, [kx, kz] = h.known, near = dist(o.x, o.z, p.position.x, p.position.z);
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0;
    c.speed = Math.max(0, c.speed - 9 * dt);
    if (c.speed > 0) {
      const [fx, fz] = yawForward(c.yaw), nx = o.x + fx * c.speed * dt, nz = o.z + fz * c.speed * dt;
      if (h.obs.free(nx, nz, 0.35) && !h.obs.crosses(o.x, o.z, nx, nz, false) && !this.ctx.services.vehicles.near(nx, nz, 2.5).length) { o.x = nx; o.z = nz; o.y = h.groundY(nx, nz, o.y); }
      else c.speed = 0;
    }
    if (c.speed > 0.4) h.anim(c, c.speed > 2.6 ? 'run' : 'walk', c.speed);
    else {
      c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(yawFromDir(kx - o.x, kz - o.z) - c.yaw), -6 * dt, 6 * dt));
      const pose: Anim = s.t < 1.2 ? (s.ran ? 'catch_breath' : 'idle') : s.t < CALL + 2 ? 'phone_call' : 'hands_on_hips';
      h.anim(c, pose);
      if (!s.said && s.t >= 0.6) {
        s.said = true;
        if (this.ctx.time - this.told > 20 && near < 130 && !h.wanted.searching) { this.told = this.ctx.time; const lines = this.gap(c).speed > 3 ? LINES : WAITING; this.say(lines[this.n++ % lines.length]); }
      }
    }
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.y = c.yaw;
    if (near < 160) c.ch.update(dt);
    if (s.t < CALL) return true;
    const home = this.drives(c);
    if (home || (!c.car && (!c.sees || s.t > CALL + WATCH))) {
      this.standing.delete(c); this.off.add(c);
      c.state = home ? 'return' : 'patrol'; c.path = null; c.repath = 0; c.timer = 0.5;
    }
    return true;
  }
}

export function outrun(T: Pursuit, ctx: Ctx, h: Host, say: (text: string) => void) {
  const O = new Outrun(T, ctx, h, say);
  const track = T.track.bind(T), reset = T.reset.bind(T), carry = T.carry.bind(T);
  T.track = (dt) => { track(dt); O.track(); };
  T.reset = () => { O.reset(); reset(); };
  T.carry = (c, dt) => carry(c, dt) || O.carry(c, dt);
  return O;
}
