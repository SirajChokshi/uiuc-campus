import * as THREE from 'three/webgpu';
import { Ask, Solved, solve } from '../arms/solve.ts';
import { BAR0, BAR1, type Grip, type Grips } from '../drive/grip.ts';
import type { Limb } from '../fight/limb.ts';
import { clamp } from '../gait/kit.ts';

const V = () => new THREE.Vector3();
const out = V(), tan = V(), back = V(), fore = V(), at = V(), near = V(), pole = V(), home = V();
const m4 = new THREE.Matrix4(), ask = new Ask(), solved = new Solved(), limb = { upper: 0, fore: 0 };
const ULNAR = 0.22;
const STEPS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], SHIFTS = [0, 0.05, -0.05];

function strain(L: Limb) {
  ask.at.copy(L.W); ask.q.copy(L.q); ask.shoulder.copy(L.S); ask.pole.copy(L.pole);
  ask.held = ask.rooted = 1;
  solved.reset(); limb.upper = L.upper; limb.fore = L.lower;
  solve(limb, ask, solved, 1);
  const high = Math.max(0, solved.elbow.y - solved.wrist.y + 0.08) * 15 + Math.max(0, solved.elbow.x - solved.wrist.x - 0.1) * 10;
  return high + solved.hand.angleTo(L.q) * 6 + Math.abs(solved.twist) / 2 + 2 * Math.max(0, Math.abs(solved.twist) - 1.4) + L.fore.angleTo(fore.set(0, 0, -1).applyQuaternion(L.q));
}

export interface Wrapped { roll: number; swing: number; away: number; on: boolean }

export function wrapBar(L: Limb, s: number, G: Grips, g: Grip, grip: THREE.Vector3, thumb: THREE.Vector3, shoulder: THREE.Vector3, elbow: THREE.Vector3, extend: number, reach: number, was: Wrapped) {
  const x = s ? 1 : -1;
  at.set(grip.x * x, grip.y, grip.z); tan.set(thumb.x * x, thumb.y, thumb.z).normalize();
  home.set(shoulder.x * x, shoulder.y, shoulder.z);
  out.set(0.1, 1, 0.1); out.addScaledVector(tan, -out.dot(tan)).normalize();
  back.crossVectors(out, tan).normalize();
  const lay = (slant: number, roll: number, swing: number, shift: number) => {
    G.at(roll, slant, g);
    L.q.setFromRotationMatrix(m4.makeBasis(out, tan, back)).multiply(g.q);
    L.W.copy(g.lie.at).applyQuaternion(L.q).negate().add(at);
    near.copy(home); near.x += shift; L.pole.set(elbow.x * x, elbow.y, elbow.z);
    L.S.copy(near); L.chain(reach);
    L.pole.applyAxisAngle(pole.subVectors(L.W, L.S).normalize(), swing);
    L.chain(reach);
  };
  L.S.copy(home); L.W.copy(at); L.pole.set(elbow.x * x, elbow.y, elbow.z); L.chain(reach);
  fore.subVectors(L.W, L.E).normalize();
  const slant = clamp(Math.asin(clamp(fore.dot(tan), -1, 1)) - ULNAR, BAR0, BAR1);
  const nat = clamp(Math.atan2(-fore.dot(out), -fore.dot(back)) - extend, -0.6, 0.3);
  const cost = (roll: number, swing: number, shift: number) => {
    lay(slant, roll, swing, shift);
    return strain(L) + 0.3 * Math.abs(roll - nat) + 0.25 * Math.abs(swing) + 2 * Math.abs(shift);
  };
  let best = nat, bent = 0, away = 0, least = Infinity;
  if (was.on) {
    best = was.roll; bent = was.swing; away = was.away;
    least = cost(best, bent, away);
    for (let step = 0.05; step > 0.01; step /= 2) for (const [dr, ds, da] of STEPS) {
      const roll = clamp(best + dr * step, -1.5, 1), swing = clamp(bent + ds * step, -1.1, 0.6), shift = clamp(away + da * step * 0.3, -0.05, 0.05);
      const c = cost(roll, swing, shift);
      if (c < least) { least = c; best = roll; bent = swing; away = shift; }
    }
    best = clamp(best, was.roll - 0.05, was.roll + 0.05); bent = clamp(bent, was.swing - 0.05, was.swing + 0.05);
  } else {
    for (const shift of SHIFTS) for (let i = -6; i <= 6; i++) for (let j = -4; j <= 2; j++) {
      const roll = nat + i * 0.2, swing = j * 0.25;
      if (roll < -1.5 || roll > 1) continue;
      const c = cost(roll, swing, shift);
      if (c < least) { least = c; best = roll; bent = swing; away = shift; }
    }
    for (let step = 0.1; step > 0.01; step /= 2) for (const [dr, ds] of STEPS) {
      const c = cost(best + dr * step, bent + ds * step, away);
      if (c < least) { least = c; best += dr * step; bent += ds * step; }
    }
  }
  was.roll = best; was.swing = bent; was.away = away; was.on = true;
  lay(slant, best, bent, away);
  L.S.x *= x; L.E.x *= x; L.W.x *= x; L.fore.x *= x; L.pole.x *= x;
  if (!s) L.q.set(L.q.x, -L.q.y, -L.q.z, L.q.w);
}
