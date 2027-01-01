import type { Character } from '../../api.ts';

const swings = new WeakMap<Character, { at: number; on: boolean; was: number; k: number }>();
const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export function showSwing(c: Character, on: boolean, to: { x: number; z: number }, now: number) {
  let s = swings.get(c);
  if (!s) { if (!on) return; swings.set(c, (s = { at: now, on, was: 0, k: 0 })); }
  else if (on && !s.on) { s.at = now; s.was = s.k; }
  s.on = on;
  const t = now - s.at;
  if (t < 0 || (!on && t > 0.75)) { swings.delete(c); return; }
  s.k = Math.max(s.was * (1 - ease(t / 0.22)), ease(t / 0.22)) * (1 - ease((t - 0.3) / 0.45));
  const p = c.object?.position;
  if (!p) return;
  const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
  if (d > 2 || d < 1e-3) return;
  const k = (Math.min(0.35, Math.max(0, d - 1.08)) * s.k) / d;
  p.x += dx * k; p.z += dz * k;
}
