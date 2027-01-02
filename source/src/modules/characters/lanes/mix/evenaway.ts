import * as THREE from 'three/webgpu';
import { evenSteps, evenWeights } from '../../animdeform/even.ts';
import { Rig } from '../../rig.ts';

export interface EvenMesh { pos: Float32Array; bones: Float32Array; wts: Float32Array; index: Uint32Array; skin: boolean; apart?: Uint8Array }
export interface EvenJob { joints: number[]; meshes: EvenMesh[] }
export interface Evened { bones: Float32Array; wts: Float32Array }
export const SLICE = 3;

function geometry(m: EvenMesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('aBones', new THREE.BufferAttribute(m.bones, 4));
  g.setAttribute('aWeights', new THREE.BufferAttribute(m.wts, 4));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  return g;
}

export function evenAway(job: EvenJob): Evened[] {
  const rig = new Rig(job.joints);
  return job.meshes.map((m) => {
    const a = m.apart;
    evenWeights(geometry(m), rig, m.skin, a && ((i) => a[i]));
    return { bones: m.bones, wts: m.wts };
  });
}
export const evenBuffers = (l: Evened[]) => l.flatMap((m) => [m.bones.buffer as ArrayBuffer, m.wts.buffer as ArrayBuffer]);

const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));
export async function inSlices<T>(steps: Generator<void, T, void>, slice = SLICE, rest = nextTask): Promise<T> {
  await rest();
  for (;;) {
    const t = performance.now();
    do {
      const s = steps.next();
      if (s.done) return s.value;
    } while (performance.now() - t < slice);
    await rest();
  }
}

export function* evenHere(job: EvenJob): Generator<void, Evened[], void> {
  const rig = new Rig(job.joints), out: Evened[] = [];
  for (const m of job.meshes) {
    const a = m.apart;
    yield* evenSteps(geometry(m), rig, m.skin, a && ((i) => a[i]));
    out.push({ bones: m.bones, wts: m.wts });
  }
  return out;
}

let deferring = false;
export function deferEvening<T>(bind: () => T): T {
  deferring = true;
  try { return bind(); } finally { deferring = false; }
}
export const eveningDeferred = () => deferring;

type Away = (job: EvenJob) => Promise<Evened[] | null>;
type Later = (away: Away) => Promise<void>;
const waiting = new WeakMap<object, Later>();
export const keepEvening = (w: object, f: Later) => { waiting.set(w, f); };
export async function finishEvening(pieces: { geometry: THREE.BufferGeometry }[], away: Away) {
  for (const { geometry: g } of pieces) {
    const W = g.attributes.aWeights?.array, go = W && waiting.get(W);
    if (!go) continue;
    for (const p of pieces) if (p.geometry.attributes.aWeights) waiting.delete(p.geometry.attributes.aWeights.array);
    await go(away);
    return;
  }
}
