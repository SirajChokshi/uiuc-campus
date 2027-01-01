import { wrapAngle, yawFromDir } from '../../../core/geo.ts';

const WAIT = 0.04;
const GRACE = 0.1;
const HELD = 0.15;

interface Keys { axis(neg: 'back' | 'left', pos: 'forward' | 'right'): number; readonly usingPad: boolean }
interface Gait { rest(yaw: number): void }

export class Release {
  x = 0;
  z = 0;
  private f = 0;
  private r = 0;
  private held = 0;
  private since = -1;
  private dx = 0;
  private dz = 0;
  private was = 0;
  private ax = 0;
  private az = 0;

  step(keys: Keys, gait: Gait, wx: number, wz: number, speed: number, dt: number) {
    if (this.since >= 0 && wx === this.dx && wz === this.dz) { wx = this.ax; wz = this.az; }
    this.ax = this.x = wx; this.az = this.z = wz;
    const f = speed > 0 ? Math.sign(keys.axis('back', 'forward')) : 0, r = speed > 0 ? Math.sign(keys.axis('left', 'right')) : 0;
    if (keys.usingPad || (speed > 0 && !f && !r)) { this.f = this.r = this.held = 0; this.since = -1; return; }
    if (this.since >= 0) {
      this.since += dt;
      if (!f && !r) { if (this.since <= GRACE + 1e-6) gait.rest(yawFromDir(this.dx, this.dz)); this.since = -1; }
      else if (f !== this.f || r !== this.r || this.since > GRACE + 1e-6) this.since = -1;
      else {
        const turn = wrapAngle(yawFromDir(wx, wz) - this.was);
        const c = Math.cos(turn), s = Math.sin(turn), x = this.dx;
        this.dx = x * c + this.dz * s; this.dz = this.dz * c - x * s; this.was += turn;
        if (this.since <= WAIT + 1e-6) { this.x = this.dx; this.z = this.dz; }
      }
    } else if (this.f && this.r && this.held >= HELD && ((f === this.f && !r) || (r === this.r && !f))) {
      this.since = 0; this.was = yawFromDir(wx, wz);
      this.x = this.dx; this.z = this.dz;
    }
    if (f && r) {
      this.held = f === this.f && r === this.r ? this.held + dt : dt;
      this.dx = wx; this.dz = wz;
    } else this.held = 0;
    this.f = f; this.r = r;
  }
}

const releases = new WeakMap<Gait, Release>();

export function release(keys: Keys, gait: Gait, wx: number, wz: number, speed: number, dt: number) {
  let r = releases.get(gait);
  if (!r) releases.set(gait, r = new Release());
  r.step(keys, gait, wx, wz, speed, dt);
  return r;
}
