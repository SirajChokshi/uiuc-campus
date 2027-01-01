import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { clamp } from '../hold/hand.ts';
import type { Arms } from '../types.ts';
import { Digits } from './arm.ts';

export interface Fit {
  shape: Shape; shape2: Shape; mix: number; radius: number;
  seat: THREE.Vector3;
  curl: Float32Array;
  axis: THREE.Vector3;
  sunk: number;
}

const SKIN = 0.007;
const CROWN = 0.7;

const digits = new Digits(), p = new THREE.Vector3(), one = [0, 0, 0, 0, 0];
const cache = new WeakMap<Arms, Map<number, Fit>>();
const pose = (arms: Arms, k: Fit, curl: ArrayLike<number>) => digits.of(arms, 1, k.shape, k.shape2, k.mix, k.radius, curl);

function clear(k: Fit, d: number, r: number) {
  let low = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = digits.j[d * 4 + i], b = digits.j[d * 4 + i + 1];
    for (let s = 0; s <= 4; s++) {
      p.lerpVectors(a, b, s / 4).sub(k.seat);
      const h = p.dot(k.axis);
      if (h > 0) p.addScaledVector(k.axis, h * (1 / CROWN - 1));
      low = Math.min(low, p.length());
    }
  }
  return low - r - SKIN;
}

function meet(arms: Arms, k: Fit, d: number, r: number, most: number) {
  one.fill(0);
  const gap = (v: number) => { one[d] = v; pose(arms, k, one); return clear(k, d, r); };
  let lo = -0.7;
  if (gap(lo) < 0) return lo;
  for (let v = lo + 0.05; v <= most + 1e-6; v += 0.05) {
    if (gap(v) < 0.001) {
      let hi = v;
      for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (gap(m) < 0.001) hi = m; else lo = m; }
      return lo;
    }
    lo = v;
  }
  return most;
}

export function fitKnob(arms: Arms, r: number): Fit {
  let m = cache.get(arms);
  if (!m) cache.set(arms, (m = new Map()));
  const key = Math.round(r * 500);
  const had = m.get(key);
  if (had) return had;
  r = key / 500;
  const radius = clamp(r + 0.002, 0.02, 0.04);
  const fit: Fit = {
    shape: 'grip', shape2: 'loose', mix: 0.25, radius, seat: new THREE.Vector3(), curl: new Float32Array(5),
    axis: new THREE.Vector3(-0.55, 0.65, 0.45).normalize(), sunk: 0,
  };
  fit.seat.copy(arms.hold(1, fit.shape, radius).at);
  fit.seat.x -= 0.008; fit.seat.y += 0.004; fit.seat.z -= 0.012;
  if (pose(arms, fit, fit.curl).known) {
    fit.seat.y = Math.min(fit.seat.y, digits.j[4].y - 0.013 - r);
    for (let d = 0; d < 5; d++) fit.curl[d] = meet(arms, fit, d, r, d < 3 || d === 4 ? 0.5 : Math.min(0.6, fit.curl[2] + 0.3));
    pose(arms, fit, fit.curl);
    for (let d = 0; d < 5; d++) fit.sunk = Math.max(fit.sunk, -clear(fit, d, r));
  }
  m.set(key, fit);
  return fit;
}
