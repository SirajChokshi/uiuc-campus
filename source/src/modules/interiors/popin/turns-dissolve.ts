
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { wakeMatrix } from '../../../core/matrices.ts';

type N = any;
const T: N = TSL;

export interface CutPart { mesh: THREE.Mesh; g: THREE.BufferGeometry; kept: number; shown: boolean }

let grainNode: N = null;
function grain(): N {
  if (grainNode) return grainNode;
  const p = T.floor(T.screenCoordinate.xy);
  const cell = (q: N) => { const c = T.fract(q.mul(0.5)).mul(2); return T.fract(c.x.mul(0.5).add(c.y.mul(0.75))); };
  return (grainNode = cell(p).add(cell(T.floor(p.mul(0.5))).mul(0.25)).add(cell(T.floor(p.mul(0.25))).mul(0.0625)).add(0.5 / 64));
}

export const arriving = (share: N): N => grain().lessThan(share);

let leavingNode: N = null, shareNode: N = null;
const share = (): N => (shareNode ??= T.materialReference('_peekShare', 'vec2').x);
const leaving = (): N => (leavingNode ??= grain().greaterThanEqual(share()));

export const arrivingStep = (): N => T.step(grain(), share());

export function follow(m: THREE.Material, s = new THREE.Vector2(1, 0)) { (m as N)._peekShare = s; }

const PATIENCE = 2;

const stepped = (k: number) => Math.round(Math.min(1, Math.max(0, k)) * 4096) / 4096;

const PLAIN: Record<string, new () => THREE.NodeMaterial> = {
  MeshStandardMaterial: THREE.MeshStandardNodeMaterial, MeshPhysicalMaterial: THREE.MeshPhysicalNodeMaterial, MeshBasicMaterial: THREE.MeshBasicNodeMaterial,
};
const OWN = new Set(['uuid', 'version', 'type', 'maskNode', '_peekShare', '_listeners']);

function copyable(m: N) {
  if (m.maskNode || m.fragmentNode || m.vertexNode || m.depthNode || m.transmission > 0 || m.transmissionNode || m.backdropNode || m._uber || m.alphaToCoverage) return false;
  return m.isNodeMaterial ? true : !!PLAIN[m.type];
}

function mirror(to: N, src: N) {
  for (const k of Object.keys(src)) if (!OWN.has(k)) to[k] = src[k];
}

function twinOf(src: N, s: THREE.Vector2): N {
  const m: N = src.isNodeMaterial ? src.clone() : new PLAIN[src.type]();
  mirror(m, src);
  m.maskNode = leaving(); follow(m, s);
  return m;
}

interface Twin { part: CutPart; mesh: THREE.Mesh; src: N; mat: N; free: () => void }

export class Dissolve {
  readonly group = new THREE.Group();
  readonly share = new THREE.Vector2(0, 0);
  private twins: Twin[] = [];
  private gone = false; private on = true; private waited = 0;
  private readonly lost = () => this.dispose();

  static of(parts: readonly CutPart[]): Dissolve | null {
    const live = parts.filter((p) => p.shown && p.g.index!.count > p.kept);
    if (!live.length || !live.every((p) => copyable(p.mesh.material) && (p.mesh.layers.mask & 1) !== 0)) return null;
    const d = new Dissolve();
    try { for (const p of live) d.add(p); } catch { d.dispose(); return null; }
    d.group.name = 'peek:stand-in';
    return d;
  }

  private add(part: CutPart) {
    const { mesh, g, kept } = part, src = mesh.material as N, mat = twinOf(src, this.share);
    const own = new THREE.BufferGeometry(), names = Object.keys(g.attributes);
    for (const k of names) own.setAttribute(k, g.attributes[k]);
    own.setIndex(new THREE.BufferAttribute((g.index!.array as Uint16Array | Uint32Array).slice(kept), 1));
    own.userData = { ...g.userData, shared: true };
    if (!g.boundingSphere) g.computeBoundingSphere();
    own.boundingSphere = g.boundingSphere!.clone(); own.boundingBox = g.boundingBox?.clone() ?? null;
    const twin = new THREE.Mesh(own, mat);
    twin.name = `${mesh.name}:dissolve`; twin.receiveShadow = mesh.receiveShadow; twin.renderOrder = mesh.renderOrder; twin.layers.mask = mesh.layers.mask;
    twin.matrixAutoUpdate = false; twin.raycast = () => {}; twin.userData.noOcclude = true;
    this.place(twin, mesh);
    this.group.add(twin);
    g.addEventListener('dispose', this.lost);
    const free = () => { g.removeEventListener('dispose', this.lost); for (const k of names) own.deleteAttribute(k); own.dispose(); mat.dispose(); };
    this.twins.push({ part, mesh: twin, src, mat, free });
  }

  private place(twin: THREE.Mesh, mesh: THREE.Mesh) {
    mesh.updateWorldMatrix(true, false);
    twin.matrix.copy(mesh.matrixWorld); twin.matrixWorld.copy(twin.matrix); twin.matrixWorldNeedsUpdate = true; wakeMatrix(twin);
  }

  get live() { return !this.gone; }

  fade(k: number) {
    if (this.gone) return 1;
    const s = stepped(k), on = s < 1;
    if (on && (!this.on || k < 0)) for (const t of this.twins) {
      if (t.part.mesh.geometry !== t.part.g || t.part.mesh.material !== t.src) { this.dispose(); return 1; }
      mirror(t.mat, t.src); this.place(t.mesh, t.part.mesh);
    }
    if (on !== this.on) { this.on = on; for (const t of this.twins) t.mesh.visible = on; }
    this.share.x = k < 0 ? 1 : s;
    return s;
  }

  holds(left: Set<object>, dt: number) {
    const mine = (o: object) => (o as THREE.Object3D).parent === this.group;
    if (this.gone || ([...left].every(mine) && (this.waited += dt) > PATIENCE)) {
      for (const o of left) if (mine(o)) left.delete(o);
      this.dispose();
    }
    return left.size > 0;
  }

  dispose() {
    if (this.gone) return;
    this.gone = true; this.share.x = 1; this.group.removeFromParent();
    for (const t of this.twins) { t.free(); t.mesh.visible = false; }
    this.twins = [];
  }
}
