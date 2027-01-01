
import * as THREE from 'three/webgpu';
import type { Car } from '../vehicle.ts';

export const SETTLE = 14;
const MOST = 1.05;
const DIP = 0.42;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export interface Settle { sunk: number; pitch: number; roll: number }

export function settleAt(t: number, from: number, to: number, length: number, seed: number, rear = false, out: Settle = { sunk: 0, pitch: 0, roll: 0 }): Settle {
  const u = clamp01(t / SETTLE), on = ease(0, 1.2, t), calm = 1 - ease(0.55, 1, u), ph = (seed * 2.399) % 6.28;
  const fill = u * u * (3 - 2 * u) * 0.7 + u * 0.3;
  const bob = (Math.sin(t * 2.3 + ph) * 0.035 + Math.sin(t * 3.7 + ph * 2) * 0.012) * on * calm;
  out.sunk = Math.max(0, from + (to - from) * fill + bob);
  const steep = Math.min(0.2, DIP / Math.max(1.5, length / 2));
  const tip = steep * (ease(0.3, 6, t) - 0.45 * ease(8, SETTLE, t));
  const nod = Math.sin(t * 1.9 + ph) * 0.025 * on * calm;
  out.pitch = (rear ? tip : -tip) + nod * Math.min(1, 5 / length);
  const list = (seed % 2 ? 1 : -1) * 0.035 * ease(2, 10, t);
  out.roll = list + (Math.sin(t * 1.5 + ph * 3) * 0.04 + Math.sin(t * 2.6 + ph) * 0.015) * on * calm;
  return out;
}

interface Afloat { t: number; from: number; to: number; pose: Settle; base: THREE.Quaternion; shown: THREE.Quaternion; tilted: boolean }

const live = new Map<Car, Afloat>();
const turn = new THREE.Quaternion(), eul = new THREE.Euler();

export function level(v: Car) {
  if (!live.size) return;
  const a = live.get(v);
  if (a?.tilted && v.object.quaternion.equals(a.shown)) v.object.quaternion.copy(a.base);
  if (a) a.tilted = false;
}

export const riding = (v: Car, want: number) => (v.depth >= 1 && !v.spec.two && !v.trailer ? Math.min(want, v.spec.h * 0.36) : want);

export function afloat(v: Car, above: number) {
  if (!v.flooded || v.spec.two || v.trailer) return false;
  if (live.has(v)) return true;
  const to = Math.max(v.sunk, Math.min(MOST, v.spec.h * 0.72) - above);
  live.set(v, { t: 0, from: v.sunk, to, pose: { sunk: v.sunk, pitch: 0, roll: 0 }, base: new THREE.Quaternion(), shown: new THREE.Quaternion(), tilted: false });
  return true;
}

export function settleAll(dt: number) {
  if (!live.size) return;
  for (const [v, a] of live) {
    if (!v.alive || !v.flooded || v.kinematic) { level(v); live.delete(v); continue; }
    const q = v.object.quaternion;
    if (a.t >= SETTLE && !v.chassis && a.tilted && q.equals(a.shown)) continue;
    a.t = Math.min(SETTLE, a.t + dt);
    const p = settleAt(a.t, a.from, a.to, v.spec.l, v.id, v.kind === 'bus', a.pose);
    v.position.y -= p.sunk - v.sunk;
    v.sunk = p.sunk;
    if (!(a.tilted && q.equals(a.shown))) a.base.copy(q);
    const up = 1 - 2 * (a.base.x * a.base.x + a.base.z * a.base.z);
    if (up < 0.8) { a.tilted = false; continue; }
    q.copy(a.base).multiply(turn.setFromEuler(eul.set(p.pitch, 0, p.roll)));
    a.shown.copy(q); a.tilted = true;
  }
}
