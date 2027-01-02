
import { awakeTimeout } from '../../../core/awake.ts';
import * as THREE from 'three/webgpu';
import { laying } from '../climb/pose/folds/layout.ts';
import type { Rig } from '../rig.ts';
import { isHair, pixels, supplyPixels } from '../surface.ts';
import { layoutOf } from '../kit/layout.ts';
import { deferEvening, evenBuffers, finishEvening, type EvenJob, type Evened } from '../lanes/mix/evenaway.ts';
import { keepFit } from '../lanes/mix/fitaway.ts';
import { NONE, UNSENT, flat, send, surface, type Attr, type Job, type Posed, type Px, type SentMesh } from './fzdrive-repose.ts';

const IDLE = 20000, PATIENCE = 4000, MOST = 2;
const WORTH = 4000;
const POSE = ['position', 'normal', 'skinIndex', 'skinWeight'], DRESS = [...POSE, 'uv', '_surf'];

type Runner = (job: Job, moved: ArrayBuffer[]) => Promise<Posed[] | null>;
interface Lane { w: Worker; jobs: Map<number, (d: Posed[] | null) => void> }
const lanes: Lane[] = [];
let next = 0, broken = false, timer: ReturnType<typeof setTimeout> | undefined, runner: Runner | null = null;

function stop() {
  for (const l of lanes.splice(0)) { l.w.terminate(); for (const done of l.jobs.values()) done(null); l.jobs.clear(); }
}
function fail(e?: Event) { e?.preventDefault(); broken = true; stop(); }

function lane(): Lane | null {
  if (broken || typeof Worker === 'undefined') return null;
  let best: Lane | undefined;
  for (const l of lanes) if (!best || l.jobs.size < best.jobs.size) best = l;
  if (best && (!best.jobs.size || lanes.length >= MOST)) return best;
  try {
    const l: Lane = { w: new Worker(new URL('./fzdrive-repose-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map() };
    l.w.onmessage = (e: MessageEvent<{ id: number; done: Posed[] | null }>) => {
      l.jobs.get(e.data.id)?.(e.data.done); l.jobs.delete(e.data.id);
      clearTimeout(timer);
      timer = setTimeout(() => { if (!lanes.some((x) => x.jobs.size)) stop(); }, IDLE);
    };
    l.w.onerror = fail; l.w.onmessageerror = fail;
    lanes.push(l);
    return l;
  } catch { fail(); return null; }
}

const onWorker: Runner = (job, moved) => post(job, moved);
const post = (job: Job | null, moved: ArrayBuffer[], even?: EvenJob): Promise<Posed[] | null> => new Promise((done) => {
  const l = lane();
  if (!l) { done(null); return; }
  clearTimeout(timer);
  const id = next++, late = awakeTimeout(() => done(null), PATIENCE);
  l.jobs.set(id, (d) => { late(); done(d); });
  try { l.w.postMessage({ id, job, even }, moved); } catch { late(); l.jobs.delete(id); done(null); }
});

export function rebindOffThread(on: boolean | Runner) { runner = typeof on === 'function' ? on : on ? onWorker : null; }

interface Asked { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; map: number[]; toMesh: THREE.Matrix4[]; nm: THREE.Matrix3[] }
interface Pass { asked: Asked[]; M?: THREE.Matrix4[]; R?: THREE.Matrix3[]; jaw: number; done?: Posed[]; at: number }
let pass: Pass | null = null;

export function collecting(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], map: number[], toMesh: THREE.Matrix4[], nm: THREE.Matrix3[], M: THREE.Matrix4[], R: THREE.Matrix3[], jaw: number) {
  if (!pass || pass.done) return false;
  pass.M = M; pass.R = R; pass.jaw = jaw;
  pass.asked.push({ geo, mat: mat as THREE.MeshStandardMaterial, map, toMesh, nm });
  return true;
}
export const posed = () => pass?.done?.[pass.at++];
export { surface };

const plain = (a: Attr) => ArrayBuffer.isView(a.array) && !(a as THREE.Float16BufferAttribute).isFloat16BufferAttribute
  && (a.getX === THREE.BufferAttribute.prototype.getX || a.getX === THREE.InterleavedBufferAttribute.prototype.getX);

const reads = (a: Asked) => !isHair(a.mat) && a.geo.attributes._surf?.itemSize !== 4 && !!a.geo.attributes.uv
  && !/^skin|skin_|_skin|face|flesh/i.test(a.mat.name) && !/(^|[_ .])(eyes?|eyeball|cornea|iris)([_ .\d]|$)/i.test(a.mat.name) && /^(body|character|human|$)/i.test(a.mat.name);

function jobOf(p: Pass, rig: Rig, dress: boolean) {
  let n = 0;
  for (const a of p.asked) n += a.geo.attributes.position.count;
  if (!p.M || !p.R || (!dress && n < WORTH)) return null;
  const px: Px[] = [], ids = new Map<object, number>();
  const id = (t: THREE.Texture | null | undefined) => {
    const img = (t?.source?.data ?? t?.image) as object | undefined;
    if (!img) return NONE;
    let i = ids.get(img);
    if (i === undefined) { ids.set(img, (i = px.length)); px.push(pixels(t)); }
    return i;
  };
  const meshes: SentMesh[] = [];
  for (const a of p.asked) {
    const attrs: Record<string, Attr> = {};
    for (const k of dress ? DRESS : POSE) { const at = a.geo.attributes[k]; if (at) { if (!plain(at)) return null; attrs[k] = at; } }
    const m = a.mat;
    if (dress && (!m || Array.isArray(m) || (a.geo.index && !plain(a.geo.index)))) return null;
    const want = dress && reads(a), col = want ? id(m.map) : m?.map ? UNSENT : NONE;
    const orm = col >= 0 && px[col] ? id(m.roughnessMap) : m?.roughnessMap ? UNSENT : NONE;
    meshes.push({
      attrs: Object.fromEntries(Object.entries(attrs).map(([k, at]) => [k, send(at)])),
      index: dress && a.geo.index ? send(a.geo.index) : null,
      map: a.map, toMesh: flat(a.toMesh, 16), nm: flat(a.nm, 9), ...(dress && layoutOf(a.geo) && { kit: layoutOf(a.geo)! }),
      mat: dress ? { name: m.name, alphaTest: m.alphaTest, transparent: m.transparent, roughness: m.roughness, map: col, roughnessMap: orm } : null,
    });
  }
  supplyPixels(null);
  const job: Job = { M: flat(p.M, 16), R: flat(p.R, 9), jaw: p.jaw, rest: dress ? rig.rest.flatMap((v) => [v.x, v.y, v.z]) : [], meshes, pixels: px, folds: dress && laying };
  return { job, moved: px.flatMap((x) => (x ? [x.buffer as ArrayBuffer] : [])) };
}

function during<T>(p: Pass, f: () => T) { pass = p; try { return f(); } finally { pass = null; } }

export async function rebindAway<T>(bind: () => T, rig: Rig, dress: boolean): Promise<T> {
  const made = await rebound(() => deferEvening(bind), rig, dress);
  const pieces = (made as { pieces?: { geometry: THREE.BufferGeometry }[] } | null)?.pieces;
  if (pieces) await finishEvening(pieces, evening);
  return made;
}

async function evening(job: EvenJob): Promise<Evened[] | null> {
  if (runner !== onWorker) return null;
  return (await post(null, evenBuffers(job.meshes), job)) as unknown as Evened[] | null;
}

async function rebound<T>(bind: () => T, rig: Rig, dress: boolean): Promise<T> {
  if (!runner) return bind();
  const p: Pass = { asked: [], jaw: 1, at: 0 };
  const none = during(p, bind);
  if (!p.asked.length) return none;
  let done: Posed[] | null = null;
  try { const j = jobOf(p, rig, dress); if (j) done = await runner(j.job, j.moved); } catch {   }
  if (!done || done.length !== p.asked.length) return bind();
  p.done = done;
  for (const d of done) keepFit(d);
  return during(p, bind);
}
