import { Quaternion, Vector3 } from 'three/webgpu';
import { depth } from '../cabinfit/fit.ts';
import type { CabinSpace } from '../cabinfit/types.ts';
import { HEAD, foot, thigh, type Rig } from '../rig.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const CROWN = 0.17;
const MOST = 0.18;
const hd = new Vector3(), back = new Quaternion(), feet = [new Vector3(), new Vector3()], soles = [new Quaternion(), new Quaternion()];

export function duck(r: Rig, by: number) {
  for (let s = 0; s < 2; s++) { feet[s].copy(r.at[foot(s)]); soles[s].copy(r.world[foot(s)]); }
  r.root.y -= by; r.fk();
  for (let s = 0; s < 2; s++) { r.reach(thigh(s), feet[s]); r.turnTo(foot(s), soles[s]); }
}

export function duckUnder(r: Rig, c: CabinSpace, turn: Quaternion, origin: Vector3, size: number, seated: number) {
  if (c.open) return 0;
  const H = r.rest[HEAD], g = c.top;
  r.carry(HEAD, 0, H.y + CROWN, H.z - 0.02, hd).sub(origin).applyQuaternion(back.copy(turn).invert()).multiplyScalar(size);
  const edge = g.u0 + (g.nu - 1) * g.step, inside = 1 - ease(edge - 0.05, edge + 0.3, Math.abs(hd.x));
  if (inside <= 0) return 0;
  const mid = depth(g, 0, 0.1), here = depth(g, clamp(hd.x, -0.15, 0.15), hd.z);
  if (!Number.isFinite(mid)) return 0;
  const roof = Number.isFinite(here) ? Math.max(here, mid - 0.05) : mid - 0.05;
  const by = clamp(hd.y - roof - 0.01, 0, MOST) * inside * (1 - ease(0.85, 1, seated));
  if (by > 0.001) duck(r, by / size);
  return by;
}
