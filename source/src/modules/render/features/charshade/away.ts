import { awakeTimeout } from '../../../../core/awake.ts';
import * as THREE from 'three/webgpu';
import { IRIS, KIND, STRIDE, prepare, type Piece, type Prepared } from './dress.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Head = { x: number; y: number; z: number };

export interface Dressed {
  hair: boolean; eyes: boolean;
  fit: number[];
  buf: THREE.InterleavedBuffer;
}
export interface Waiting { geo: THREE.BufferGeometry; piece: Piece; d: Dressed }

export const tune = (m: THREE.Material, k: string, d = 1, lo = 0, hi = 2) => { const v = m.userData?.[k]; return typeof v === 'number' && Number.isFinite(v) ? THREE.MathUtils.clamp(v, lo, hi) : d; };

function flat(a: Attr, k: number): Float32Array {
  if (a.array instanceof Float32Array && a.itemSize === k && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return a.array;
  const out = new Float32Array(a.count * k);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) out[i * k + c] = a.getComponent(i, c);
  return out;
}

export function dress(geo: THREE.BufferGeometry, src: { attributes: Record<string, Attr | undefined> }, mat: THREE.MeshStandardMaterial): Waiting | null {
  const A = geo.attributes, hair = geo.userData.surf === 'hair';
  if (!A.aSurf || !A.uv || !A.normal || !geo.index || !mat.map || mat.transparent) return null;
  if (!hair && (geo.userData.surf !== 'body' || mat.alphaTest > 0)) return null;
  const S = flat(A.aSurf, 4), raw = src.attributes._surf, n = S.length / 4;
  const piece: Piece = { P: flat(A.position, 3), N: flat(A.normal, 3), U: flat(A.uv, 2), S, idx: geo.index.array as Uint16Array | Uint32Array,
    hair, authored: !!geo.userData.surfAuthored, ratio: tune(mat, 'iris_ratio', IRIS, 0.3, 0.6) };
  let eyes = false;
  if (hair && raw?.itemSize === 4) { piece.codes = new Uint8Array(n); for (let i = 0; i < n; i++) piece.codes[i] = Math.round(raw.getX(i) * 255); }
  if (!hair) for (let i = 0; i < S.length && !eyes; i += 4) eyes = S[i] === KIND.eye;
  const buf = new THREE.InterleavedBuffer(new Float32Array(n * STRIDE), STRIDE);
  geo.setAttribute('csA', new THREE.InterleavedBufferAttribute(buf, 4, 0));
  geo.setAttribute('csB', new THREE.InterleavedBufferAttribute(buf, 4, 4));
  return { geo, piece, d: { hair, eyes, fit: [0, 0, 0, 0, 0, 0, 0, 0], buf } };
}

function put(list: Waiting[], out: Prepared[]) {
  list.forEach(({ d }, i) => {
    (d.buf.array as Float32Array).set(out[i].D); d.buf.needsUpdate = true;
    if (out[i].fit.length) d.fit = out[i].fit;
  });
}

const PATIENCE = 5000;
let worker: Worker | null | undefined, idle: ReturnType<typeof setTimeout> | undefined, watch: (() => void) | undefined, next = 0;
const jobs = new Map<number, { list: Waiting[]; head: Head; done: () => void; fail: (e: unknown) => void }>();
const here = (list: Waiting[], head: Head) => put(list, prepare(list.map((w) => w.piece), head));

function giveUp() {
  watch?.();
  worker?.terminate(); worker = null;
  for (const j of jobs.values()) { try { here(j.list, j.head); j.done(); } catch (e) { j.fail(e); } }
  jobs.clear();
}
const guard = () => { watch?.(); if (jobs.size) watch = awakeTimeout(giveUp, PATIENCE); };

function open() {
  if (worker !== undefined) return worker;
  if (typeof Worker === 'undefined') return null;
  try { worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { return (worker = null); }
  worker.onerror = (e) => { e.preventDefault(); giveUp(); };
  worker.onmessage = ({ data }: MessageEvent<{ id: number; out: Prepared[] }>) => {
    const j = jobs.get(data.id);
    if (!j) return;
    jobs.delete(data.id);
    put(j.list, data.out); j.done(); guard();
    if (!jobs.size) idle = setTimeout(() => { worker?.terminate(); worker = undefined; }, 20000);
  };
  return worker;
}

export async function prepareBody(list: Waiting[], at: THREE.Vector3, now: boolean): Promise<void> {
  const head = { x: at.x, y: at.y, z: at.z }, w = now ? null : open();
  if (!w) return here(list, head);
  clearTimeout(idle);
  const id = next++;
  await new Promise<void>((done, fail) => {
    jobs.set(id, { list, head, done, fail });
    if (jobs.size === 1) guard();
    w.postMessage({ id, pieces: list.map((l) => l.piece), head });
  });
}
