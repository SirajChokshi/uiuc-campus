import { Quaternion, Vector3 } from 'three/webgpu';
import { propFoot } from '../animseat/prop.ts';
import { CHEST, HEAD, JAW, NECK, SPINE, type Rig, foot, thigh, upper } from '../rig.ts';
import { Spring } from './additive.ts';
import { TAU, addBend, clamp, damp, ease } from './pose.ts';

export interface Riding { kind: string; effort: number; winded: boolean; cadence: number; hopping: boolean; skid: number; lean: number; x: number; y: number; z: number; speed: number }

const ENDS = [upper(0), upper(1), thigh(0), thigh(1)];
const at = ENDS.map(() => new Vector3()), turn = ENDS.map(() => new Quaternion()), ground = new Vector3(), sole = new Quaternion();
const SEATED = new Set(['seated', 'moped']);

export class Rider {
  private up = 0; private prop = 0; private skid = 0; private tired = 0; private side = 0; private beat = 0; private air = false;
  private tuck = new Spring();

  copy(o: Rider) { const t = this.tuck; Object.assign(this, o, { tuck: t }); t.x = o.tuck.x; t.v = o.tuck.v; }
  reset() { this.up = this.prop = this.skid = this.tired = 0; this.air = false; this.tuck.clear(); }

  apply(R: Rig, r: Riding, dt: number, standing: boolean, lift = 0) {
    const pedals = !standing && !SEATED.has(r.kind) && r.kind !== 'cargo';
    const still = pedals && Math.abs(r.speed) < 0.8 && !r.hopping;
    if (still && this.prop < 0.05) this.side = r.lean < -0.005 ? 1 : 0;
    if (dt > 0) {
      this.up += ((pedals && r.cadence > 0.5 ? ease(0.35, 0.8, r.effort) : 0) - this.up) * damp(6, dt);
      this.prop += ((still ? 1 : 0) - this.prop) * damp(7, dt);
      this.skid += (clamp(r.skid) - this.skid) * damp(10, dt);
      this.tired += ((r.winded ? 1 : 0) - this.tired) * damp(2, dt);
      if (this.air && !r.hopping) this.tuck.v += 9;
      this.air = r.hopping;
      this.tuck.step(dt, 12, 0.6, r.hopping ? 1 : 0);
      this.beat = (this.beat + dt * 1.3) % 1;
    }
    const tuck = clamp(this.tuck.x, -0.3, 1.3), k = ease(0, 1, this.prop), breath = Math.sin(TAU * this.beat) * this.tired;
    if (this.up + k + this.skid + this.tired + Math.abs(tuck) < 0.01) return;
    ENDS.forEach((b, i) => { at[i].copy(R.at[b + 2]); turn[i].copy(R.world[b + 2]); });
    const dir = this.side ? 1 : -1;
    let lean: number;
    if (standing) {
      R.root.y -= 0.1 * tuck + 0.06 * this.skid; R.root.z += 0.04 * tuck + 0.07 * this.skid;
      lean = 0.3 * tuck - 0.15 * this.skid;
    } else {
      const rock = clamp((R.at[foot(0)].y - R.at[foot(1)].y) * 1.5, -0.5, 0.5) * this.up;
      R.root.x += rock * 0.06 + dir * 0.12 * k;
      R.root.y += 0.11 * this.up + 0.05 * tuck * (1 - this.up) - 0.1 * k - 0.03 * this.skid;
      R.root.z += -0.1 * this.up + 0.08 * this.skid + 0.03 * tuck - 0.06 * k;
      lean = 0.12 * this.up + 0.2 * tuck - 0.2 * this.skid - 0.12 * k;
      if (k > 0) {
        const i = 2 + this.side;
        R.root.y -= propFoot(R, this.side, lift, r.lean, ground, sole) * k;
        at[i].lerp(ground, k);
        turn[i].slerp(sole, k);
      }
    }
    lean += 0.08 * this.tired + 0.025 * breath;
    addBend(R, SPINE, lean * 0.6); addBend(R, CHEST, lean * 0.4);
    addBend(R, NECK, -lean * 0.4 + 0.15 * this.tired); addBend(R, HEAD, -lean * 0.4);
    addBend(R, JAW, (0.12 + 0.06 * breath) * this.tired);
    R.fk();
    ENDS.forEach((b, i) => { R.reach(b, at[i], i < 2 ? -0.02 : 0.05); R.turnTo(b + 2, turn[i]); });
  }
}
