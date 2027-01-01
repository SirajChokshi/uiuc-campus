import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { JOG, SPRINT, WALK, type Vel } from '../feel/drive.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const ASIDE = 4.0, ASIDE_HURRY = 4.8, BEHIND = 3.0, BEHIND_HURRY = 3.5;
export const AHEAD = 0.95, SIDEWAYS = 1.5;
const BACK_FROM = 1.75, BACK_FULL = 2.35;

export const runsAhead = (off: number) => Math.abs(off) < 1.2;

function remap(pace: number, jog: number, top: number) {
  if (pace <= WALK) return pace;
  if (pace <= JOG) return mix(WALK, jog, (pace - WALK) / (JOG - WALK));
  return mix(jog, top, clamp((pace - JOG) / (SPRINT - JOG), 0, 1));
}

export function outdoorPace(pace: number, off: number, pressed = false) {
  off = Math.abs(off);
  if (pace <= WALK || off <= AHEAD) return pace;
  const side = pressed ? remap(pace, JOG, 6) : remap(pace, ASIDE, ASIDE_HURRY);
  const back = pressed ? remap(pace, 3.6, 4.3) : remap(pace, BEHIND, BEHIND_HURRY);
  return Math.min(pace, mix(mix(pace, side, ease(AHEAD, SIDEWAYS, off)), back, ease(BACK_FROM, BACK_FULL, off)));
}

export class EyeDrive {
  reach = 0;

  step(v: Vel, wx: number, wz: number, want: number, dt: number) {
    const sp = Math.hypot(v.x, v.z);
    if (want <= 0) {
      const k = sp > 0 ? Math.max(0, sp - (22 + sp * 4) * dt) / sp : 0;
      v.x *= k; v.z *= k; this.reach = 0;
      return;
    }
    let along = v.x * wx + v.z * wz, cx = v.x - wx * along, cz = v.z - wz * along;
    const c = Math.hypot(cx, cz);
    if (c > 1e-6) { const k = Math.max(0, c - (30 + c * 5) * dt) / c; cx *= k; cz *= k; }
    if (along < 0) along = Math.min(0, along + (34 - along * 5) * dt);
    else if (along < want) {
      if (sp < 0.3) along = Math.max(along, Math.min(want, 0.9));
      const a = along < JOG ? 16 + (Math.min(want, JOG) - along) * 4 : 9 + (want - along) * 3;
      along = Math.min(want, along + a * dt);
    } else along = Math.max(want, along - 14 * dt);
    v.x = wx * along + cx; v.z = wz * along + cz;
    this.reach = Math.max(Math.hypot(v.x, v.z), Math.min(want, Math.max(along, 0) + 1.5));
  }
}

const AIR = 8, AIR_MOST = 3.6, HOP = 2.4;

export class EyeAir {
  private id = -1;
  private spent = 0;
  private top = 0;

  step(v: Vel, wx: number, wz: number, want: number, id: number, v0: number, dt: number) {
    if (id !== this.id) { this.id = id; this.spent = 0; this.top = Math.max(v0, Math.hypot(v.x, v.z)); }
    if (want <= 0 || this.spent >= AIR_MOST) return;
    const most = Math.max(this.top + 0.5, HOP), goal = Math.min(Math.max(want, this.top * 0.85), most);
    const dx = wx * goal - v.x, dz = wz * goal - v.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    const r = Math.min(d, AIR * dt, AIR_MOST - this.spent);
    v.x += (dx / d) * r; v.z += (dz / d) * r;
    this.spent += r;
    const now = Math.hypot(v.x, v.z);
    if (now > most) { v.x *= most / now; v.z *= most / now; }
  }
}

export const offView = (x: number, z: number, view: number) => wrapAngle(yawFromDir(x, z) - view);
