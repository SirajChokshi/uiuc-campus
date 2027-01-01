import { wrapAngle } from '../../../../core/geo.ts';
import type { GiveWay, Vehicle, VehiclesService } from '../../../vehicles/api.ts';

type Hit = Parameters<GiveWay>[0];

export interface Give {
  from?: number;
  tether?: number;
  may?: () => boolean;
}

export const yields = (h: Hit, from = 3) => h.by.driver === 'player' && h.closing >= from && h.struck >= from * 0.7 && h.struck >= h.striking * 0.8;

const live = new Set<Loose>();
let clock = 0, armed = false;
export const arm = (on = true) => { armed = on; live.clear(); };
const of = new WeakMap<Vehicle, Loose>();
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Loose {
  readonly v: Vehicle;
  on = false;
  private o: Give;
  private t = 0; private calm = 0; private most = 0; private rest = 0; private sync = 0;
  private x: number; private z: number; private at = 0;
  private ox = 0; private oz = 0; private oyaw = 0; private oy = 0; private fresh = false;
  private back: ((speed: number) => void) | null;

  constructor(v: Vehicle, o: Give, back: ((speed: number) => void) | null) {
    this.v = v; this.o = o; this.back = back; this.x = v.position.x; this.z = v.position.z;
    v.giveWay = (h) => {
      if (this.on || this.rest > 0 || !v.kinematic || (o.may && !o.may()) || !yields(h, o.from)) return false;
      this.on = true; this.t = this.calm = 0; this.most = clamp(1 + h.jolt * 0.15, 1.2, 2.6);
      live.add(this);
      return true;
    };
  }

  reeling() { return this.on; }

  place(x: number, y: number, z: number, yaw: number, speed: number) {
    const v = this.v;
    if (this.on) return;
    if (this.fresh) {
      this.fresh = false; this.at = clock;
      this.ox = v.position.x - x; this.oz = v.position.z - z; this.oy = v.position.y - y; this.oyaw = wrapAngle(v.yaw - yaw);
      if (Math.hypot(this.ox, this.oz) > 25) this.ox = this.oz = this.oy = this.oyaw = 0;
    }
    const dt = Math.min(0.1, Math.max(0, clock - this.at));
    this.at = clock;
    if (this.ox || this.oz || this.oyaw || this.oy) {
      const go = Math.abs(speed), d = Math.hypot(this.ox, this.oz), step = go > 0.3 ? (go * 0.35 + 0.8) * dt : 0;
      const k = d > step ? 1 - step / d : 0;
      this.ox *= k; this.oz *= k;
      const turn = go > 0.3 ? 1.6 * dt : 0;
      this.oyaw -= clamp(this.oyaw, -turn, turn);
      this.oy -= clamp(this.oy, -dt, dt);
    }
    v.place(x + this.ox, y + this.oy, z + this.oz, yaw + this.oyaw, speed);
  }

  clear() { this.fresh = false; this.ox = this.oz = this.oy = this.oyaw = 0; }

  settle() { if (this.on) this.regain(); }

  tick(dt: number): boolean {
    const v = this.v;
    if (this.rest > 0) this.rest -= dt;
    if (this.sync > 0) {
      this.sync -= dt;
      const b = v.body;
      if (v.kinematic && b?.isValid?.() && !b.isDynamic()) { b.setTranslation(v.position, true); b.setRotation(v.object.quaternion, true); }
    }
    if (this.on) {
      if (v.kinematic || v.driver === 'player') { this.on = false; return false; }
      if (this.t === 0) v.control(0, 0, this.o.tether ? 1 : 0.5);
      this.t += dt;
      const b = v.body, l = b?.isValid?.() ? b.linvel() : { x: 0, y: 0, z: 0 }, sp = Math.hypot(l.x, l.z), spin = Math.abs(b?.angvel?.().y ?? 0);
      this.calm = sp < 1.5 && spin < 0.5 && !v.handling?.airborne ? this.calm + dt : 0;
      const far = this.o.tether !== undefined && Math.hypot(v.position.x - this.x, v.position.z - this.z) > this.o.tether;
      if (far || (this.t > 0.5 && this.calm > 0.2) || (this.t > this.most && (this.up() || this.t > 4))) this.regain();
      return true;
    }
    return this.rest > 0 || this.sync > 0;
  }

  private up() { const q = this.v.object.quaternion; return 1 - 2 * (q.x * q.x + q.z * q.z) > 0.7; }

  private regain() {
    const v = this.v;
    this.on = false; this.rest = 0.8; this.sync = 0.3;
    if (!this.up()) v.recover?.();
    const speed = this.o.tether ? 0 : Math.max(0, v.speed);
    v.control(0, 0, 0);
    v.setKinematic(true);
    v.place(v.position.x, v.position.y, v.position.z, v.yaw, speed);
    if (this.back) { this.fresh = true; this.back(speed); }
    live.add(this);
  }
}

export function giveWay(v: Vehicle | null | undefined, o: Give = {}, back: ((speed: number) => void) | null = null): Loose | null {
  if (!armed || !v || v.kind === 'bike' || v.kind === 'scooter' || !v.object) return null;
  const had = of.get(v);
  if (had) return had;
  const l = new Loose(v, o, back);
  of.set(v, l);
  return l;
}
export const looseOf = (v: Vehicle) => of.get(v);

export function tickLoose(dt: number, vs?: VehiclesService) {
  clock += dt;
  if (!live.size) return;
  for (const l of live) if ((vs && !vs.all.includes(l.v)) || !l.tick(dt)) live.delete(l);
}
