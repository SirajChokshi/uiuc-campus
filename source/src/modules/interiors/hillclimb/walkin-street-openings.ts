
import * as THREE from 'three/webgpu';
import { Enclosure, type Shell } from '../../../core/enclosure.ts';
import { gather, type Enclosed } from '../../../core/enclosure-view.ts';

const SLICE = 0.8;
const MOVED = 0.6;
const MOST = 8000, KEPT = 3;
const ACROSS = 16, UP = 5, BAND = 0.3;
const OUT = 400;

export interface Loaded { group: THREE.Object3D; nodes: Map<number, THREE.Object3D>; walls?: THREE.Mesh[]; parts?: { walls: THREE.Mesh[]; here: THREE.Object3D[] } }
interface Known { key: string; shell: Shell | null; job: Generator<void, Shell> | null }

const known = new WeakMap<object, Known[]>();
const keyOf = (g: Loaded) => {
  let k = '';
  for (const o of g.nodes.values()) k += o.visible ? 1 : 0;
  if (g.parts) for (const o of g.parts.here) k += o.visible ? 1 : 0;
  return k;
};

function find(g: Loaded, key: string): Known {
  let list = known.get(g);
  if (!list) known.set(g, (list = []));
  let k = list.find((q) => q.key === key);
  if (!k) {
    k = { key, shell: null, job: gather(g.group, (g.parts ? g.parts.walls : g.walls) ?? [], MOST) };
    list.push(k);
    if (list.length > KEPT) list.shift();
  }
  return k;
}

function work(k: Known) {
  const t = performance.now();
  while (k.job) {
    const r = k.job.next();
    if (r.done) { k.shell = r.value; k.job = null; }
    if (performance.now() - t > SLICE) break;
  }
}

const dir = new THREE.Vector3();

export class Openings {
  turn = 0;
  private k: Known | null = null;
  private of: Loaded | null = null;
  private due = 0;
  private shell: Shell | null = null;
  private all: Enclosure | null = null;
  private on = false;

  follow(g: Loaded | null | undefined, cam: THREE.Camera, shared?: Enclosed | null) {
    this.on = false;
    if (!g?.group || !g.nodes) return;
    let s: Shell | null;
    if (shared) {
      shared.work();
      const v = (shared as unknown as { view?: Enclosure | null }).view;
      s = v && shared.steady(v) ? v.shell : null;
    } else {
      if (!this.k || this.of !== g || this.due-- <= 0) {
        this.due = 10;
        const key = keyOf(g);
        if (!this.k || this.of !== g || this.k.key !== key) { this.k = find(g, key); this.of = g; }
      }
      if (this.k.job) work(this.k);
      s = this.k.shell;
    }
    if (s !== this.shell) { this.shell = s; this.all = null; this.turn++; }
    if (!s?.tris) return;
    const e = cam.matrixWorld.elements, x = e[12], y = e[13], z = e[14], b = s.box;
    if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) return;
    if (!this.all) { this.all = new Enclosure(s); this.all.face(null); }
    if (!(Math.abs(x - this.all.x) + Math.abs(y - this.all.y) + Math.abs(z - this.all.z) < MOVED)) { this.all.place(x, y, z); this.turn++; }
    this.on = true;
  }

  get ready() { return this.on; }
  get tris() { return this.shell?.tris ?? 0; }

  share(cam: THREE.Camera): number | null {
    if (!this.on) return null;
    const A = this.all!, P = cam.projectionMatrix.elements, e = cam.matrixWorld.elements;
    const pitch = Math.asin(Math.max(-1, Math.min(1, -e[9]))), half = Math.atan(1 / P[5]);
    if (Math.abs(pitch) > half + BAND) return 0;
    let n = 0;
    for (let i = 0; i < ACROSS; i++) for (let j = 0; j < UP; j++) {
      const a = (((j + 0.5) / UP) * 2 - 1) * BAND - pitch;
      if (Math.abs(a) > half) continue;
      dir.set((((i + 0.5) / ACROSS) * 2 - 1) / P[0], Math.tan(a), -1).transformDirection(cam.matrixWorld).multiplyScalar(OUT);
      const x = A.x + dir.x, y = A.y + dir.y, z = A.z + dir.z;
      if (!A.hides(x - 1, y - 1, z - 1, x + 1, y + 1, z + 1)) n++;
    }
    return n / (ACROSS * UP);
  }

  shows = (x: number, y: number, z: number, r: number, h = 1.8) => !this.on || !this.all!.hides(x - r, y, z - r, x + r, y + h, z + r);

  clear() { this.k = this.of = this.shell = this.all = null; this.on = false; }
}
