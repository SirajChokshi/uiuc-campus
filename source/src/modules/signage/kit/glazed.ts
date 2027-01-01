
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { glassReflection } from '../glass.ts';
import { interleave, isGlazed } from './model.ts';

type N = any;
const T = TSL as N;

const UNIT = 1.6, ACROSS = 0.9;
const RIM = 0.06;
const GLOSS = 1.6;
const LIFT = 0.002;

export function glazeMaterial(glass: THREE.MeshStandardNodeMaterial) {
  const m = new THREE.MeshStandardNodeMaterial({
    name: 'signage.glazed', metalness: 1, roughness: 0.08, transparent: true, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  m.colorNode = glass.colorNode; m.roughnessNode = glass.roughnessNode; m.metalnessNode = glass.metalnessNode;
  m.aoNode = glass.aoNode; m.normalNode = glass.normalNode; m.emissiveNode = glassReflection.mirror;
  m.outputNode = T.vec4(T.output.rgb, T.saturate(glassReflection.share));
  m.userData.weather = false; m.userData.borrowsGlass = true;
  return m;
}

interface Face { geo: THREE.BufferGeometry; two?: boolean }

export function glazeGeometry(list: Face[], seed = 0): THREE.BufferGeometry | undefined {
  const P: number[] = [], Nn: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const { geo, two } of list) {
    const pos = geo.attributes.position, idx = geo.index, count = Math.floor((idx?.count ?? pos.count) / 3);
    const at = (i: number) => (idx ? idx.getX(i) : i);
    const weld = new Map<string, number>(), id = new Int32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = `${Math.round(pos.getX(i) * 500)},${Math.round(pos.getY(i) * 500)},${Math.round(pos.getZ(i) * 500)}`;
      let w = weld.get(k); if (w === undefined) weld.set(k, (w = weld.size));
      id[i] = w;
    }
    const tris: { v: number[]; n: THREE.Vector3; area: number }[] = [], around = new Map<number, number[]>();
    for (let t = 0; t < count; t++) {
      const v = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)];
      a.fromBufferAttribute(pos, v[0]); b.fromBufferAttribute(pos, v[1]); c.fromBufferAttribute(pos, v[2]);
      n.subVectors(b, a).cross(c.sub(a));
      const area = n.length();
      if (area < 1e-8 || Math.abs(n.y) > area * 0.5) continue;
      for (const w of v) { let l = around.get(id[w]); if (!l) around.set(id[w], (l = [])); l.push(tris.length); }
      tris.push({ v, n: n.clone().divideScalar(area), area });
    }
    const done = new Uint8Array(tris.length);
    for (let s = 0; s < tris.length; s++) {
      if (done[s]) continue;
      const pane = [s], sum = new THREE.Vector3();
      done[s] = 1;
      for (let k = 0; k < pane.length; k++) {
        const q = tris[pane[k]];
        sum.addScaledVector(q.n, q.area);
        for (const w of q.v) for (const o of around.get(id[w])!) if (!done[o] && tris[o].n.dot(tris[s].n) > 0.98) { done[o] = 1; pane.push(o); }
      }
      sum.normalize();
      for (const side of two ? [1, -1] : [1]) {
        const f = sum.clone().multiplyScalar(side), r = new THREE.Vector3(f.z, 0, -f.x).normalize();
        const own = new Map<number, number>(), first = P.length / 3;
        let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
        for (const k of pane) {
          const v = tris[k].v;
          for (const w of side > 0 ? v : [v[0], v[2], v[1]]) {
            let o = own.get(id[w]);
            if (o === undefined) {
              own.set(id[w], (o = P.length / 3));
              a.fromBufferAttribute(pos, w);
              const u = a.dot(r) * ACROSS / UNIT, h = a.y / UNIT;
              u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, h); v1 = Math.max(v1, h);
              a.addScaledVector(f, LIFT);
              P.push(a.x, a.y, a.z); Nn.push(f.x, f.y, f.z); U.push(u, h);
            }
            I.push(o);
          }
        }
        for (let o = first; o < P.length / 3; o++) C.push(u0 - RIM, v0 - RIM, u1 + RIM, v1 + RIM);
      }
    }
  }
  const nv = P.length / 3;
  if (!nv) return;
  const R = new Float32Array(nv * 4), off = (seed % 97) / 37;
  for (let i = 0; i < nv; i++) R.set([0, 1, off, GLOSS], i * 4);
  const g = new THREE.BufferGeometry();
  const put = (k: string, d: Float32Array | number[], size: number) => g.setAttribute(k, new THREE.BufferAttribute(d instanceof Float32Array ? d : new Float32Array(d), size));
  put('position', P, 3); put('normal', Nn, 3); put('uv', U, 2); put('cell', C, 4); put('room', R, 4);
  put('glow', new Float32Array(nv * 3), 3); put('color', new Float32Array(nv * 3).fill(1), 3);
  g.setIndex(I);
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData = { shared: true };
  return interleave(g);
}

interface Part { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }
interface Drawn { fx: { id: string; kit?: { border?: unknown }; board?: { border?: unknown } }; parts: Part[]; shadow: boolean; merged?: unknown }

export class Glazing<D extends Drawn> {
  readonly over = new Map<D, D>();
  private glass: THREE.MeshStandardNodeMaterial;
  private mat?: THREE.MeshStandardNodeMaterial;
  constructor(glass: THREE.MeshStandardNodeMaterial) { this.glass = glass; }

  add(m: D) {
    if ((m.fx.kit ?? m.fx.board)?.border) return;
    const faces = m.parts.filter((p) => isGlazed(p.mat.name ?? '') && !p.mat.transparent && !(p.mat.alphaTest > 0))
      .map((p) => ({ geo: p.geo, two: p.mat.side === THREE.DoubleSide }));
    if (!faces.length) return;
    let seed = 0;
    for (const ch of m.fx.id) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
    const geo = glazeGeometry(faces, seed);
    if (!geo) return;
    const part = { geo, mat: (this.mat ??= glazeMaterial(this.glass)), local: new THREE.Matrix4() };
    this.over.set(m, { ...m, parts: [part], shadow: false, merged: undefined });
  }

  drop(m: D) {
    const o = this.over.get(m);
    if (o) { this.over.delete(m); o.parts[0].geo.dispose(); }
    return o;
  }
}
