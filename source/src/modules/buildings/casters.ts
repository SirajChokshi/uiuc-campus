import * as THREE from 'three/webgpu';
import { castReach, type Reach } from '../../core/shadow-reach.ts';
import { keeps, measureFaces, measureSteps, type Cut } from '../../core/small-faces.ts';
import { INDICES, whole } from './lead-facades/pieces.ts';
import type { Run } from '../../core/insets.ts';
import { gappedFaces, prepareGaps } from './gaps.ts';
import type { Packed, Slice } from './scene.ts';
import { casterBreaks } from './popin/match-casters.ts';

export const TIERS: (Cut & { texel: number })[] = [
  { texel: 0.06, thin: 0.07, long: 0.2 },
  { texel: 0.25, thin: 0.3, long: 0.8 },
];

export function tierFor(texel: number) {
  let t = -1;
  for (let i = 0; i < TIERS.length; i++) if (texel >= TIERS[i].texel) t = i;
  return t;
}

const depthOnly = new THREE.MeshBasicNodeMaterial();
depthOnly.name = 'buildings-caster';

export interface Runs { cuts: Uint32Array; b: Float64Array }

const vp = new THREE.Matrix4(), view = new THREE.Frustum(), planes = new Float64Array(24);

const shared: [number, number] = [0, 0];
export function castRuns(cam: THREE.Camera, reach: Reach | null, b: Float64Array, n: number): [number, number] | null {
  view.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
  for (let i = 0; i < 6; i++) { const p = view.planes[i]; planes[i * 4] = p.normal.x; planes[i * 4 + 1] = p.normal.y; planes[i * 4 + 2] = p.normal.z; planes[i * 4 + 3] = p.constant; }
  const on = (k: number) => {
    for (let o = 0; o < 24; o += 4) {
      const x = planes[o], y = planes[o + 1], z = planes[o + 2];
      if (x * (x > 0 ? b[k + 3] : b[k]) + y * (y > 0 ? b[k + 4] : b[k + 1]) + z * (z > 0 ? b[k + 5] : b[k + 2]) + planes[o + 3] < -2) return false;
    }
    return !reach || reach.hits(b[k], b[k + 1], b[k + 2], b[k + 3], b[k + 4], b[k + 5]);
  };
  let i = 0, j = n - 1;
  while (i < n && !on(i * 6)) i++;
  if (i === n) return null;
  while (j > i && !on(j * 6)) j--;
  shared[0] = i; shared[1] = j;
  return shared;
}

export interface CastRun { g: THREE.BufferGeometry; s: Slice; run: Run }

export const prepareCaster = (p: Packed) => {
  const breaks = casterBreaks(p);
  return prepareGaps(p.f, p.idx, p.spans, TIERS[1], (f, idx) => measureFaces(f, idx, 10, undefined, breaks));
};

export interface CastLists { at: Uint32Array; moved: Uint32Array; list: Uint32Array; nt: number }

export function* castLists(p: Packed, skip = 0): Generator<void, CastLists> {
  const faces = yield* measureSteps(p.f, p.idx, 10, casterBreaks(p), INDICES), src = p.idx;
  if (!skip) { yield* prepareGaps(p.f, src, p.spans, TIERS[1], () => faces); gappedFaces(p.f, src, p.spans, TIERS[1], () => faces); }
  const tiers = TIERS.filter((_, t) => t >= skip), nt = tiers.length + 1, nf = faces.at.length - 1;
  const moved = new Uint32Array((nf + 1) * nt);
  moved.set(faces.at);
  let n = src.length;
  for (let q = 0; q < tiers.length; q++) {
    yield;
    const base = (q + 1) * (nf + 1), cut = tiers[q];
    for (let i = 0; i < nf; i++) {
      if (i && !(i & 0xffff)) yield;
      moved[base + i] = n;
      if (keeps(faces, i, cut)) n += faces.at[i + 1] - faces.at[i];
    }
    moved[base + nf] = n;
  }
  yield;
  const list = new Uint32Array(n);
  list.set(src);
  for (let q = 1; q < nt; q++) {
    const base = q * (nf + 1);
    yield;
    for (let i = 0; i < nf; i++) {
      if (i && !(i & 0x7fff)) yield;
      let o = moved[base + i];
      if (o < moved[base + i + 1]) for (let k = faces.at[i]; k < faces.at[i + 1]; k++) list[o++] = src[k];
    }
  }
  return { at: faces.at, moved, list, nt };
}

function casterGeometry(mesh: THREE.Mesh, p: Packed, runs: Runs, lists: CastLists, cast?: CastRun[]) {
  const cutRuns = p.clipped?.runs, { moved, nt } = lists, faces = lists, nf = faces.at.length - 1;
  const faceAt = (o: number) => { let a = 0, b = nf; while (a < b) { const m = (a + b) >> 1; if (faces.at[m] < o) a = m + 1; else b = m; } return a; };
  const g0 = mesh.geometry, g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', g0.attributes.position);
  const attr = new THREE.BufferAttribute(lists.list, 1);
  g.setIndex(attr);
  g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere;
  g.instanceCount = 0;
  const W = runs.cuts.length, count = W - 1, cuts = new Uint32Array(W * nt);
  for (let i = 0; i < W; i++) { const f = faceAt(runs.cuts[i]); for (let q = 0; q < nt; q++) cuts[q * W + i] = moved[q * (nf + 1) + f]; }
  const slices = p.spans.map(([, a, b]) => {
    const fa = faceAt(a), fb = faceAt(b), mine: Slice[] = [];
    for (let q = 0; q < nt; q++) {
      const s: Slice = { attr, start: moved[q * (nf + 1) + fa], end: moved[q * (nf + 1) + fb] };
      if (s.end > s.start) mine.push(s);
    }
    return mine;
  });
  if (cutRuns && cast) for (const r of cutRuns) {
    const f0 = faceAt(r.start), f1 = faceAt(r.end), mine = slices[p.spans.findIndex(([, a, b]) => a <= r.start && r.end <= b)] ?? [];
    for (let q = 0; q < nt; q++) {
      const start = moved[q * (nf + 1) + f0], end = moved[q * (nf + 1) + f1], s = start < end && mine.find((c) => c.start <= start && end <= c.end);
      if (s) cast.push({ g, s, run: { cut: r.cut, start, end } });
    }
  }
  return { g, W, count, cuts, slices };
}

export function addCaster(mesh: THREE.Mesh, p: Packed, runs: Runs, skip = 0, cast?: CastRun[], lists = whole(castLists(p, skip))): Slice[][] {
  const g0 = mesh.geometry, { g, W, count, cuts, slices } = casterGeometry(mesh, p, runs, lists, cast), B = runs.b;
  const c = new THREE.Mesh(g, depthOnly);
  c.name = 'caster'; c.castShadow = true; c.receiveShadow = false; c.matrixAutoUpdate = false;
  c.raycast = () => {};
  c.onBeforeShadow = (_r, _o, cam) => {
    const r = castReach(cam), q = Math.max(0, (r ? tierFor(r.texel) : -1) - skip + 1) * W, span = castRuns(cam, r, B, count);
    if (!span) return;
    const a = cuts[q + span[0]], b = cuts[q + span[1] + 1];
    if (b > a) { g.setDrawRange(a, b - a); g.instanceCount = 1; }
  };
  c.onAfterShadow = () => { g.instanceCount = 0; };

  g.addEventListener('dispose', () => c.dispose());
  const free = () => { g0.removeEventListener('dispose', free); g.dispose(); };
  g0.addEventListener('dispose', free);
  mesh.castShadow = false;
  mesh.add(c);
  return slices;
}
