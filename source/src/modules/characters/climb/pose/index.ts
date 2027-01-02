import * as THREE from 'three/webgpu';
import type { DetailRig, Part, Place } from '../../detail/bind.ts';
import type { Poser } from '../../detail/pose.ts';
import type { ExpressionState } from '../../express/driver.ts';
import type { Animator } from '../../motion.ts';
import { NB, type Rig } from '../../rig.ts';
import { withIdle } from '../idle/lane.ts';
import { bindLife, forgetLife, poseLife } from '../life/index.ts';
import type { Frame, N } from './lane.ts';
import { LANES } from './lanes.ts';
import { FIRST, TOTAL } from './slots.ts';

const bound = new WeakMap<DetailRig, N[]>();

export function bindPose(D: DetailRig, rig: Rig, parts: Part[], skins: THREE.SkinnedMesh[], set: Place) {
  const b = { D, rig, parts, skins, set };
  for (const l of LANES) if (l.name === 'relax') withIdle(l);
  bound.set(D, LANES.map((l) => {
    let got: N = null;
    try { got = l.bind(b); } catch (err) { console.warn(`characters: pose lane ${l.name}`, err); }
    for (const name of l.attrs ?? []) for (const p of parts) {
      if (!p.g.attributes[name]) p.g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(p.n * 4), 4));
    }
    return got;
  }));
  try { bindLife(b); } catch (err) { console.warn('characters: living face', err); }
}

export function packPose(g: THREE.BufferGeometry) {
  const own = [...new Set(LANES.flatMap((l) => (l.own ? [] : l.attrs ?? [])))];
  if (!own.length) return;
  const names = ['aBones', 'aWeights', ...own];
  const list = names.map((k) => g.attributes[k] as THREE.BufferAttribute | undefined);
  const n = list[0]?.count ?? 0;
  if (!list.every((a) => a?.isBufferAttribute && a.itemSize === 4 && !a.normalized && a.array instanceof Float32Array && a.count === n)) return;
  const stride = names.length * 4, all = new Float32Array(n * stride);
  list.forEach((a, k) => {
    const src = a!.array as Float32Array;
    for (let i = 0, o = k * 4; i < n * 4; i += 4, o += stride) for (let c = 0; c < 4; c++) all[o + c] = src[i + c];
  });
  const buf = new THREE.InterleavedBuffer(all, stride);
  names.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
}

const states = new WeakMap<Poser, N[]>();
const F = {} as Frame;

export function poseLanes(D: DetailRig, P: Poser, rig: Rig, anim: Animator, state: ExpressionState, table: Float32Array, src: number, out: number,
  w: number, dt: number, jumped: boolean, hero: boolean) {
  const B = bound.get(D);
  restLanes(table, out);
  if (!B) return;
  let S = states.get(P);
  if (!S) states.set(P, (S = LANES.map((l) => l.state?.())));
  F.D = D; F.P = P; F.rig = rig; F.anim = anim; F.state = state; F.table = table; F.src = src; F.out = out;
  F.w = w; F.dt = dt; F.jumped = jumped; F.hero = hero;
  for (let i = 0; i < LANES.length; i++) {
    if (B[i] == null) continue;
    try { LANES[i].pose(F, B[i], S[i]); } catch (err) { console.warn(`characters: pose lane ${LANES[i].name}`, err); B[i] = null; }
  }
  poseLife(D, P, rig, anim, state, table, src, out, w, dt, jumped, hero);
}

export function forgetPose(P: Poser) { states.delete(P); forgetLife(P); }

export function restLanes(table: Float32Array, out: number) {
  for (let k = FIRST; k < TOTAL; k++) {
    const i = out + (NB + k) * 8;
    table.fill(0, i, i + 8); table[i + 3] = 1;
  }
}
