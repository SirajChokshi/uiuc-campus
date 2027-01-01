import * as THREE from 'three/webgpu';
import type { InsetCut } from '../../insets.ts';
import { addOccluder, solid } from '../../occlusion.ts';
import { hasDrawn } from '../../pipelines.ts';
import { hasValues } from '../../slim/geometry.ts';
import { facesOf, type Fit, type FitJob, type Hole, type Piece } from './frvis-fit.ts';


const WITHIN = 340;
const SMALLEST = 15;
const IDLE = 20;

export interface Model {
  group: THREE.Object3D;
  radius: number;
  d: number;
  object: THREE.Object3D | null;
  shown: number;
  leaving: { readonly k: number } | null;
  carved: readonly InsetCut[];
  slots: ReadonlyMap<number, { p: { object: THREE.Object3D } }>;
}

interface Level {
  walls: THREE.Mesh | null;
  of: THREE.Object3D | null; body: THREE.Mesh | null; drawn: boolean;
}
interface Held { m: Model; levels: Map<number, Level>; seed: Fit | null; on: Level | null; last: Level | null }

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const count = (g: THREE.BufferGeometry) => Math.floor(((g.index ?? g.attributes.position)?.count ?? 0) / 3) * 3;

function opaque(mat: THREE.Material | THREE.Material[]) {
  const m = mat as THREE.MeshStandardNodeMaterial;
  return solid(mat) && !m.alphaToCoverage && !m.alphaTestNode && !m.vertexNode && !m.depthNode && m.depthTest && m.blending === THREE.NormalBlending;
}

function parts(o: THREE.Object3D) {
  return (o.children as THREE.Mesh[]).filter((m) => {
    const g = m.geometry as THREE.InstancedBufferGeometry | undefined;
    return m.isMesh && m.visible && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !!g && hasValues(g.attributes.position)
      && (!g.index || g.index.array?.length > 0) && !g.isInstancedBufferGeometry && !g.morphAttributes.position && opaque(m.material);
  });
}

function largest(list: readonly THREE.Mesh[]) {
  let best: THREE.Mesh | null = null;
  for (const p of list) if (!best || count(p.geometry) > count(best.geometry)) best = p;
  return best;
}

export function gather(list: readonly THREE.Mesh[]): Piece[] {
  return list.map((m) => {
    const g = m.geometry, a = g.attributes.position as Attr, src = g.index?.array;
    let pos: Float32Array;
    if (!('data' in a) && a.array instanceof Float32Array && a.itemSize === 3) pos = a.array.slice();
    else { pos = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { pos[i * 3] = a.getX(i); pos[i * 3 + 1] = a.getY(i); pos[i * 3 + 2] = a.getZ(i); } }
    const idx = !src ? null : src instanceof Uint16Array || src instanceof Uint32Array ? src.slice() : Uint32Array.from(src);
    return { pos, idx, m: m.matrix.elements.slice(), two: (m.material as THREE.Material).side === THREE.DoubleSide, flip: m.matrix.determinant() < 0 };
  });
}

let blank: THREE.MeshBasicMaterial | null = null;
function wallsOf(f: Fit) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(facesOf(f), 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const w = new THREE.Mesh(g, (blank ??= new THREE.MeshBasicMaterial()));
  w.name = 'occluder'; w.layers.mask = 0; w.visible = false; w.matrixAutoUpdate = w.matrixWorldAutoUpdate = false; w.raycast = () => {};
  addOccluder(w);
  return w;
}

function follow(L: Level, o: THREE.Object3D | null) {
  L.of = o; L.body = o && largest(parts(o)); L.drawn = false;
  const w = L.walls!;
  w.parent = o;
  if (o) { o.updateWorldMatrix(true, false); w.matrixWorld = o.matrixWorld; }
}

export type Fitter = (job: FitJob) => Promise<Fit | null>;

function workerFitter(): Fitter {
  let w: Worker | null = null, timer: ReturnType<typeof setTimeout> | undefined, broken = typeof Worker === 'undefined';
  const stop = () => { w?.terminate(); w = null; };
  return (job) => new Promise((done) => {
    if (broken) { done(null); return; }
    clearTimeout(timer);
    const fail = () => { broken = true; stop(); done(null); };
    try {
      w ??= new Worker(new URL('./frvis-worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Fit | null>) => { timer = setTimeout(stop, IDLE * 1000); done(e.data); };
      w.onerror = fail;
      w.postMessage(job, job.pieces.flatMap((p) => (p.idx ? [p.pos.buffer, p.idx.buffer] : [p.pos.buffer])) as ArrayBuffer[]);
    } catch { fail(); }
  });
}

export class ModelOccluders {
  private held: Held[];
  private ground: (x: number, z: number) => number;
  private fitter: Fitter;
  private busy = false;

  constructor(models: readonly Model[], ground: (x: number, z: number) => number, fitter: Fitter = workerFitter()) {
    this.held = models.filter((m) => m.radius >= SMALLEST).map((m) => ({ m, levels: new Map(), seed: null, on: null, last: null }));
    this.ground = ground; this.fitter = fitter;
  }

  update(off = false) {
    let next: Held | null = null;
    for (const H of this.held) {
      const m = H.m, k = m.leaving ? m.leaving.k : m.shown, o = m.object && !off ? m.slots.get(k)?.p.object : undefined;
      let on = o ? H.levels.get(k) ?? null : null;
      if (H.last && H.last.of !== o) follow(H.last, null);
      H.last = null;
      if (on?.walls) {
        if (on.of !== o) follow(on, o!);
        H.last = on;
        if (!on.drawn) on.drawn = !!on.body && hasDrawn(on.body);
      }
      if (!on?.drawn) on = null;
      if (on !== H.on) {
        if (H.on) H.on.walls!.visible = false;
        if (on) on.walls!.visible = true;
        H.on = on;
      }
      if (!this.busy && !off && m.object && m.d < WITHIN && !H.levels.has(m.shown) && (!next || m.d < next.m.d)) next = H;
    }
    if (next) void this.start(next);
  }

  private async start(H: Held) {
    const m = H.m, [ox, oy, oz] = [m.group.position.x, m.group.position.y, m.group.position.z];
    let k = m.shown;
    if (!H.seed) for (const q of m.slots.keys()) if (q > k && !H.levels.has(q)) k = q;
    const list = parts(m.slots.get(k)!.p.object);
    const L: Level = { walls: null, of: null, body: null, drawn: false };
    H.levels.set(k, L);
    if (!list.length) return;
    const holes: Hole[] = m.carved.flatMap((c) => c.volumes.map((v) => ({ ring: v.polygon.map(([x, z]) => [x - ox, z - oz]), bottom: v.bottom - oy, top: v.top - oy })));
    this.busy = true;
    const f = await this.fitter({ pieces: gather(list), floor: this.ground(ox, oz) - oy, holes, seed: H.seed });
    this.busy = false;
    if (!f) return;
    H.seed ??= f;
    if (f.boxes.length) L.walls = wallsOf(f);
  }
}
