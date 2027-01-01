
import * as THREE from 'three/webgpu';
import { openLine, type Line } from '../../cabinfit/line.ts';
import type { EyeFrame } from '../../eyes.ts';
import { shapeFace, sm, type Lids, type Shape, type ShapeJob, type ShapeOut } from './face-shape.ts';
import { crowded } from '../../kit/apart.ts';
import { pick } from '../../kit/layout.ts';
import { HEAD, type Rig } from '../../rig.ts';
import { SURF } from '../../roles.ts';
import { at, flat, pixels, triangles, type Attr } from '../../surface-read.ts';
import { settleStrands } from './hair-strands.ts';
import { settleStrands as settlePlayerStrands } from '../playershade/hair-strands.ts';

export type { Lids };

export interface FaceForm {
  nose: THREE.Vector3;
  tone: number;
  lids: [Lids, Lids];
  eye: number;
}

interface Part { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }
interface Read extends Shape { part: Part }
interface Pending { job: ShapeJob; face: FaceForm; done: Promise<void> | null }
const pending = new WeakMap<THREE.BufferGeometry, Pending>();

export function formFace(parts: Part[], eyes: (EyeFrame | null)[], rig: Rig): FaceForm {
  const head = rig.rest[HEAD];
  const reads: Read[] = parts.map((part) => {
    const A = part.geo.attributes;
    return { P: flat(A.position as Attr, 3), N: flat(A.normal as Attr, 3), S: A.aSurf.array as Float32Array, idx: triangles(part.geo), part };
  });
  const one = eyes[0] ?? eyes[1];
  const mid = eyes[0] && eyes[1] ? (eyes[0].c.x + eyes[1].c.x) / 2 : 0;
  const eyeY = one ? one.c.y : head.y + 0.04;

  const nose = new THREE.Vector3(mid, eyeY - 0.045, 1e9);
  for (const { P, S } of reads) for (let i = 0; i < S.length / 4; i++) {
    if (S[i * 4] !== SURF.skin) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (Math.abs(x - mid) < 0.02 && y < eyeY - 0.018 && y > eyeY - 0.075 && z < nose.z && z < head.z) { nose.y = y; nose.z = z; }
  }
  if (nose.z === 1e9) nose.z = one ? one.c.z - 0.04 : head.z - 0.12;

  const r = one?.r ?? 0.012;
  const lids = [0, 1].map((s) => ({ x: eyes[s]?.c.x ?? mid + (s ? 0.032 : -0.032), y: eyes[s]?.c.y ?? eyeY, w: r * 0.95, h: r * 0.42 })) as [Lids, Lids];
  const face: FaceForm = { nose, tone: toneOf(reads, nose), lids, eye: r };
  const job: ShapeJob = {
    parts: reads.map(({ P, N, S, idx }) => ({ P, N, S, idx })),
    eyes: eyes.map((e) => (e ? { c: { x: e.c.x, y: e.c.y, z: e.c.z }, r: e.r } : null)),
    nose: { x: nose.x, y: nose.y, z: nose.z }, mid, eyeY,
  };
  const kits = parts.map((p) => crowded(p.geo)), count = Math.max(0, ...kits.map((k) => k?.layers.length ?? 0));
  if (count) {
    const seen = kits.map(() => new Set<number>());
    job.layers = Array.from({ length: count }, (_, k) => reads.map((r, i) => {
      const l = kits[i];
      if (!l) return { idx: r.idx, own: [] };
      const which = l.layers[k < l.layers.length ? k : 0], own: [number, number][] = [];
      for (const q of which) if (!seen[i].has(q)) { seen[i].add(q); own.push([l.ranges[q].v, l.ranges[q].vn]); }
      return { idx: pick(r.idx, l, which), own };
    })).filter((layer, k) => !k || layer.some(({ own }, i) => own.some(([v, n]) => {
      const { P, S } = reads[i];
      for (let q = v; q < v + n; q++) if (S[q * 4] === SURF.skin && Math.abs(P[q * 3 + 1] - nose.y) < 0.2) return true;
      return false;
    })));
  }
  if (line()) {
    const p: Pending = { job, face, done: null };
    for (const { geo } of parts) pending.set(geo, p);
  } else apply(job, face, shapeFace(job));
  return face;
}

export function settleFace(geos: THREE.BufferGeometry[]): Promise<void> | null {
  const g = geos.find((q) => pending.has(q)), p = g && pending.get(g), hair = settleStrands(geos) ?? settlePlayerStrands(geos);
  const face = p ? (p.done ??= run(p.job).then((out) => {
    if (out) apply(p.job, p.face, out);
    for (const q of geos) pending.delete(q);
  })) : null;
  if (!hair) return face;
  return Promise.all([face, hair]).then(() => {});
}

function apply(job: ShapeJob, face: FaceForm, out: ShapeOut) {
  face.lids = out.lids;
  job.parts.forEach(({ S }, k) => {
    const occ = out.occ[k];
    for (let i = 0; i < occ.length; i++) if (occ[i] < 1) S[i * 4 + 2] *= 1 - (1 - occ[i]) * sm(S[i * 4 + 2], 0.55, 0.95);
  });
}

type Ask = { id: number; job: ShapeJob };
type Answer = { id: number; out: ShapeOut | null };
let thread: Line<Ask, Answer> | null | undefined, next = 0;
const waiting = new Map<number, { job: ShapeJob; done: (o: ShapeOut | null) => void }>();
function line() {
  if (thread !== undefined) return thread;
  thread = openLine<Ask, Answer>(() => new Worker(new URL('./face-worker.ts', import.meta.url), { type: 'module' }));
  thread?.listen(({ id, out }) => { waiting.get(id)?.done(out); waiting.delete(id); }, () => {
    thread = null;
    for (const w of waiting.values()) w.done(shapeFace(w.job));
    waiting.clear();
  });
  return thread;
}
function run(job: ShapeJob): Promise<ShapeOut | null> {
  const t = line();
  if (!t) return Promise.resolve(shapeFace(job));
  return new Promise((done) => {
    const id = next++;
    waiting.set(id, { job, done });
    try { t.send({ id, job }); } catch { waiting.delete(id); done(shapeFace(job)); }
  });
}

function toneOf(reads: Read[], nose: THREE.Vector3) {
  const seen: number[] = [], lin = (v: number) => (v / 255) ** 2.2;
  for (const { P, S, part } of reads) {
    const uv = part.geo.attributes.uv as Attr | undefined, map = part.mat.map;
    if (!uv || !map) continue;
    let px: Uint8ClampedArray | null | undefined;
    const n = S.length / 4, step = Math.max(1, Math.floor(n / 6000));
    const k = part.mat.color ? part.mat.color.r * 0.2126 + part.mat.color.g * 0.7152 + part.mat.color.b * 0.0722 : 1;
    for (let i = 0; i < n; i += step) {
      if (S[i * 4] !== SURF.skin) continue;
      const dx = P[i * 3] - nose.x, dy = P[i * 3 + 1] - nose.y, dz = P[i * 3 + 2] - nose.z;
      if (Math.abs(dx) > 0.06 || dy < -0.06 || dy > 0.09 || dz > 0.06) continue;
      if (px === undefined) px = pixels(map);
      if (!px) break;
      const o = at(uv.getX(i), uv.getY(i));
      seen.push((0.2126 * lin(px[o]) + 0.7152 * lin(px[o + 1]) + 0.0722 * lin(px[o + 2])) * k);
    }
  }
  if (seen.length < 20) return 0;
  seen.sort((a, b) => a - b);
  return seen[seen.length >> 1];
}
