import * as THREE from 'three/webgpu';
import type { Character } from '../../characters/api.ts';
import { ROW } from '../../characters/material.ts';
import { HEAD, NB } from '../../characters/rig.ts';

interface Figure extends Character {
  m?: { slot: number; anim: { size: number; pivot: number } };
  R?: { data: Float32Array; livePoses: Float32Array; joints: ArrayLike<number> };
  holder?: THREE.Object3D;
}

const UP = 0.09, AHEAD = 0.06;

const q = new THREE.Quaternion(), v = new THREE.Vector3();

export function faceOf(c: Character, out: THREE.Vector3): boolean {
  const f = c as Figure, R = f.R, m = f.m, holder = f.holder ?? c.object.children[0];
  if (!R?.data || !R.livePoses || !R.joints || !m || !holder?.visible) return false;
  const d = R.data, o = m.slot * ROW * 4, row = d[o + 4], size = d[o + 7];
  if (!(size > 0.3 && size < 3) || !Number.isInteger(row) || row < 0) return false;
  const P = R.livePoses, b = (row * NB + HEAD) * 8, J = R.joints;
  if (b + 8 > P.length || P[b + 7] !== 1) return false;
  v.set(J[HEAD * 3], J[HEAD * 3 + 1] + UP, J[HEAD * 3 + 2] - AHEAD).applyQuaternion(q.fromArray(P, b));
  const x = (v.x + P[b + 4]) * size, y = (v.y + P[b + 5]) * size, z = (v.z + P[b + 6]) * size;
  const cs = Math.cos(d[o + 3]), sn = Math.sin(d[o + 3]);
  out.set(x * cs + z * sn + d[o], y + d[o + 1], z * cs - x * sn + d[o + 2]);
  if (holder.scale.x < 0) out.x = -out.x;
  return Number.isFinite(out.x + out.y + out.z);
}

interface Pace { readonly pacing: boolean; drew(o: object): boolean }

export function bodyDrawn(c: Character, pace: Pace | undefined): boolean {
  const f = c as Figure & { shown?: THREE.Object3D; shared?: boolean };
  if (!f.R || !f.holder) return true;
  if (!f.holder.visible || (!f.shown && !f.shared)) return false;
  if (!pace?.pacing || !f.shown) return true;
  let ok = true;
  f.shown.traverseVisible((o) => { if (ok && (o as THREE.Mesh).isMesh && !pace.drew(o)) ok = false; });
  return ok;
}
