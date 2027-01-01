import * as THREE from 'three/webgpu';
import type { DetailRig, Part, Place } from '../../detail/bind.ts';
import type { Poser } from '../../detail/pose.ts';
import type { ExpressionState } from '../../express/driver.ts';
import { NB, type Rig } from '../../rig.ts';
import { bindLife, forgetLife, poseLife } from './helpers/index.ts';
import { tuning as shared, type Tune } from '../life/tune.ts';
import { tuning } from './authored.ts';
import { bindPose, forgetPose, poseLanes } from './index.ts';
import type { Binding } from './lane.ts';
import { LANES } from './lanes.ts';
import { asks } from './opted.ts';
import { FIRST } from './slots.ts';
import { mark } from './store.ts';

export function bindOwn(D: DetailRig, rig: Rig, parts: Part[], skins: THREE.SkinnedMesh[], set: Place, carry?: DetailRig['carry']) {
  const b: Binding = { D, rig, parts, skins, set }, own = asks(b);
  const kept = LANES.filter((l) => l.own).map((l) => [l, l.attrs] as const);
  for (const [l] of kept) l.attrs = undefined;
  D.carry = carry;
  try { bindPose(D, rig, parts, skins, set); } finally {
    D.carry = undefined;
    for (const [l, a] of kept) l.attrs = a;
  }
  if (own) for (const p of parts) {
    for (const [, a] of kept) for (const name of a ?? []) {
      if (!p.g.attributes[name]) p.g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(p.n * 4), 4));
    }
    mark(p.g);
  }
  try { bindLife(b); } catch (err) { console.warn('characters: living face', err); }
}

const SPAN = (NB + FIRST) * 8;
const kept = new Float32Array(SPAN), face = new Float64Array(7);
let armed: { table: Float32Array; out: number; state: ExpressionState } | null = null, taken = false;
const watched = new WeakSet<Tune>();

function watch(t: Tune) {
  if (watched.has(t)) return;
  watched.add(t);
  let asked = t.asked;
  Object.defineProperty(t, 'asked', {
    enumerable: true, configurable: true,
    get: () => {
      if (armed) {
        const { table, out, state: s } = armed;
        for (let i = 0; i < SPAN; i++) kept[i] = table[out + i];
        face[0] = s.blink; face[1] = s.jaw; face[2] = s.smile; face[3] = s.frown; face[4] = s.surprise; face[5] = s.gaze[0]; face[6] = s.gaze[1];
        armed = null; taken = true;
      }
      return asked;
    },
    set: (v) => { asked = v; },
  });
}

export const poseOwn: typeof poseLanes = (D, P, rig, anim, state, table, src, out, w, dt, jumped, hero) => {
  if (!tuning(D)?.asked) return poseLanes(D, P, rig, anim, state, table, src, out, w, dt, jumped, hero);
  poseLife(D, P, rig, anim, state, table, src, out, w, dt, jumped);
  const other = shared(D);
  if (other) { watch(other); armed = { table, out, state }; taken = false; }
  poseLanes(D, P, rig, anim, state, table, src, out, w, dt, jumped, hero);
  armed = null;
  if (!other || !taken) return;
  taken = false;
  table.set(kept, out);
  state.blink = face[0]; state.jaw = face[1]; state.smile = face[2]; state.frown = face[3]; state.surprise = face[4];
  state.gaze[0] = face[5]; state.gaze[1] = face[6];
};

export function forgetOwn(P: Poser) { forgetPose(P); forgetLife(P); }
