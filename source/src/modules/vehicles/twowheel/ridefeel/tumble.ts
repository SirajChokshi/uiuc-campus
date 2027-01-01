import type { V3 } from '../../../../core/physics.ts';
import type { PlayerService } from '../../../player/api.ts';
import { clamp } from '../model.ts';

export interface Landing {
  x: number; z: number;
  hx: number; hz: number;
}

export interface Throw {
  view: number;
  mx: number; mz: number;
  prefer: number;
  shoved: boolean;
  spread: number;
}

const REACH = 1.3;

export function landing(q: Throw, open: (x: number, z: number, dx: number, dz: number, d: number) => boolean): Landing {
  const fx = -Math.sin(q.view), fz = -Math.cos(q.view), rx = -fz, rz = fx;
  const world = (w: number, f: number): [number, number] => [rx * w + fx * f, rz * w + fz * f];
  const make = (w: number, f: number, out: number, on: number): Landing => {
    const [x, z] = world(w, f), [hx, hz] = world(out, on), n = Math.hypot(hx, hz);
    return { x, z, hx: hx / n, hz: hz / n };
  };
  const options: { t: Landing; cost: number }[] = [];
  const add = (w: number, f: number, out: number, on: number, extra = 0) => {
    const t = make(w, f, out, on), d = Math.hypot(w, f), go = (t.x * q.mx + t.z * q.mz) / d;
    let cost = extra - go * (q.shoved ? 0.4 : 0.8);
    if (q.shoved) cost -= Math.abs(t.x * -q.mz + t.z * q.mx) * 1.2;
    if (Math.abs(w) > 0.1) cost -= Math.sign(w) * q.prefer * 0.3;
    cost += Math.max(0, Math.abs(w + (out / Math.hypot(out, on)) * REACH) - 2.2) * 2;
    options.push({ t, cost });
  };
  const s = q.spread;
  for (const k of [1, -1]) {
    add(k * 1.0 * s, 0.9 * s, k * 0.5, 1);
    add(k * 1.1, 0.15, k * 1, 0.45, 0.5);
    add(k * 0.5, 1.5 * s, k, 1, 0.5);
    add(k * 1.0, -0.2, k * 0.7, -1, 3);
  }
  options.push({ t: make(0, -1.1, 0.8 * (q.prefer || 1), -0.6), cost: 6 });
  options.sort((a, b) => a.cost - b.cost);
  for (const { t } of options) {
    const d = Math.hypot(t.x, t.z);
    if (open(0, 0, t.x / d, t.z / d, d + 0.35) && open(t.x, t.z, t.hx, t.hz, REACH)) return t;
  }
  return make(0.6 * (q.prefer || 1), 0.3, 0.5 * (q.prefer || 1), 1);
}

export class Tumble {
  private bx: number; private bz: number;
  private ox: number; private oz: number;
  private spot: Landing;

  constructor(bike: V3, rider: V3, spot: Landing) {
    this.spot = spot; this.bx = bike.x; this.bz = bike.z;
    this.ox = rider.x - bike.x; this.oz = rider.z - bike.z;
  }

  step(bike: V3, rider: V3, t: number, move: (dx: number, dz: number) => boolean) {
    const jump = Math.hypot(bike.x - this.bx, bike.z - this.bz);
    this.bx = bike.x; this.bz = bike.z;
    if (jump > 8) return 0;
    const k = 1 - (1 - clamp(t / 0.8, 0, 1)) ** 3;
    const gx = bike.x + this.ox + (this.spot.x - this.ox) * k, gz = bike.z + this.oz + (this.spot.z - this.oz) * k;
    const tx = gx - rider.x, tz = gz - rider.z;
    if (!move(tx, tz)) { move(tx, 0); move(0, tz); }
    return Math.hypot(gx - rider.x, gz - rider.z);
  }
}

const AHEAD = 8;

export class FallView {
  private player: PlayerService | null = null;
  private yaw = 0;
  private bike: V3 | null = null;
  private rider: V3 | null = null;
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly aim = () => {
    const b = this.bike!, r = this.rider!, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const lean = clamp(-(r.x - b.x) * fz + (r.z - b.z) * fx, -2.5, 2.5) * 0.6;
    this.at.x = b.x + fx * AHEAD - fz * lean; this.at.z = b.z + fz * AHEAD + fx * lean; this.at.y = b.y + 0.5;
    return this.at;
  };

  begin(player: PlayerService, eye: V3, bike: V3, rider: V3) {
    if (!player.focusCamera || player.cameraFocused) return;
    this.player = player; this.bike = bike; this.rider = rider; this.yaw = player.cameraYaw;
    const now = Math.hypot(eye.x - bike.x, eye.z - bike.z);
    player.focusCamera(this.aim, { seconds: 6, distance: clamp(now + 2.2, 6, 8) });
  }

  end() {
    if (this.player?.cameraFocused) this.player.focusCamera?.(null);
    this.player = null;
  }
}
