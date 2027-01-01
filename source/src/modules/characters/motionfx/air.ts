import type { Baked, Clip } from '../anims.ts';
import type { AirOptions } from '../api.ts';
import { HIPS, sx } from '../rig.ts';
import { SIDES, air, bump, clamp, damp, ease, hang, look, mix, torso, track, tuck } from './pose.ts';


function leap(name: string, s: number): Clip {
  const o = 1 - s, k = sx(o);
  return air(name, 0.62, (r, t) => {
    const open = bump(-0.1, 0.28, 0.55, 1, t), land = ease(0.55, 1, t);
    r.root.set(0, -0.04, 0);
    r.bend(HIPS, 0.14 + 0.06 * open, 0.18 * k * open);
    torso(r, 0.16 + 0.04 * open, -0.45 * k * open);
    look(r, -0.22, 0.25 * k * open);
    r.fk();
    tuck(r, s, sx(s) * 0.1, mix(mix(0.6, 0.42, open), 0.8, land), track(t, 0, -0.22, 0.35, -0.26, 0.75, -0.4, 1, -0.26), mix(-0.3, 0.05, land));
    tuck(r, o, sx(o) * 0.1, track(t, 0, 0.76, 0.35, 0.56, 0.7, 0.48, 1, 0.52), track(t, 0, 0.3, 0.35, 0.5, 0.7, 0.46, 1, 0.36), -0.85);
    hang(r, o, mix(0.5, 0.95, open), 0.18 + 0.25 * open, 1.5 - 0.2 * open, 0.35, 0.35);
    hang(r, s, mix(-0.3, -0.8, open), 0.18 + 0.35 * open, 1.3 - 0.5 * open, 0.35, 0.2);
    r.fk();
  }, { fade: 0.08, frames: 20 });
}

const hop = air('hop', 0.62, (r, t) => {
  const up = bump(0.02, 0.38, 0.55, 0.95, t), swing = bump(-0.15, 0.2, 0.35, 0.8, t), land = ease(0.6, 1, t);
  r.root.set(0, -0.01 - 0.03 * land, 0);
  r.bend(HIPS, 0.05 + 0.08 * up + 0.05 * land); torso(r, 0.04 + 0.14 * up + 0.08 * land); look(r, -0.15 * swing + 0.05 * land);
  r.fk();
  tuck(r, 0, -0.11, mix(0.84, 0.5, up) - 0.05 * land, mix(0.04, -0.08, up) - 0.04 * land, mix(-0.7 * (1 - land), -0.35, up));
  tuck(r, 1, 0.11, mix(0.84, 0.6, up) - 0.05 * land, mix(0.08, 0.16, up) - 0.04 * land, mix(-0.7 * (1 - land), -0.5, up));
  for (const s of SIDES) hang(r, s, 0.15 + 0.55 * swing + (s ? -0.35 : 0.2) * (0.5 + up), 0.2 + 0.5 * up + 0.15 * land, 1.3 - 0.4 * up + (s ? 0 : 0.2), 0.15, s ? 0 : 0.3);
  r.fk();
}, { fade: 0.06, frames: 20 });

export const FLIGHTS: Clip[] = [hop, leap('leap_left', 0), leap('leap_right', 1)];

export class Flight {
  on = false;
  u = 0;
  clip: Baked | null = null;
  side = 1;
  told = false;
  vyIn = 0; info: AirOptions | undefined;
  speed = 0; fall = 0; time = 0;
  private v0 = 0; private vy = 0; private g = 20; private y0 = 0; private apex = -1; private at = 0;

  say(vy: number, o?: AirOptions) { if (Number.isFinite(vy)) { this.told = true; this.vyIn = vy; this.info = o; } }

  begin(clip: Baked | null, side: number, speed: number, y: number) {
    this.on = !!clip; this.clip = clip; this.side = side; this.speed = speed; this.time = this.u = this.v0 = this.vy = this.fall = 0; this.y0 = y; this.g = 20; this.apex = -1;
  }

  update(dt: number, y: number, moved: number) {
    if (dt <= 0) return;
    const o = this.told ? this.info : undefined, said = this.told;
    const was = this.vy, first = this.time === 0;
    this.time += dt;
    this.told = false;
    this.vy = said ? this.vyIn : first ? moved / dt : was + (moved / dt - was) * damp(45, dt);
    this.v0 = Math.max(this.v0, this.vy);
    this.fall = Math.max(0, -this.vy);
    if (o?.gravity !== undefined && o.gravity > 0) this.g = o.gravity;
    else if (this.time > 0.06 && was > this.vy) this.g += (clamp((was - this.vy) / dt, 8, 50) - this.g) * damp(8, dt);
    let u: number;
    if (o?.airtime !== undefined && o.airtime > 0) u = this.time / o.airtime;
    else if (this.apex < 0 && (this.vy > 0.3 || this.time < 0.06)) u = 0.5 * clamp(1 - this.vy / Math.max(this.v0, 4)) * ease(0, 0.03, this.time);
    else {
      if (this.apex < 0) { this.apex = this.u; this.at = this.time; }
      const h = Math.max(0, y - this.y0), left = (this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * this.g * h))) / this.g, spent = this.time - this.at;
      u = this.apex + ((1 - this.apex) * spent) / Math.max(0.15, spent + left);
    }
    this.u += Math.max(0, Math.min(1, u) - this.u) * damp(35, dt);
  }
}
