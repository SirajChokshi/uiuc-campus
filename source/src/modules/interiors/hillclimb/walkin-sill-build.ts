import * as THREE from 'three/webgpu';
import { piece, readable, type Attr } from './walkin-leaf-cut.ts';
import type { Quad } from './walkin-sill-fit.ts';
import { toWorld, type Frame, type Soup } from './walkin-sill-probe.ts';

const PATCH = 0.12;

let plainMat: THREE.MeshStandardNodeMaterial | null = null;

function wound(f: Frame, q: Quad) {
  const P = q.p.map(([s, y, a]) => { const w = toWorld(f, s, y, a); return new THREE.Vector3(w.x, w.y, w.z); });
  const [s, y, a] = q.n, n = new THREE.Vector3(f.nx * a - f.nz * s, y, f.nz * a + f.nx * s).normalize();
  const c = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0]));
  if (c.dot(n) < 0) P.reverse();
  const t = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0])).normalize();
  return { P, n: t.lengthSq() > 0.5 ? t : n };
}

function dress(m: THREE.Mesh, name: string) {
  m.name = `walkin-sill:${name}`;
  m.userData = { walkinSill: true, walkinRest: true, noOcclude: true };
  m.castShadow = false; m.raycast = () => {};
  return m;
}

export function like(S: Soup, t: number, f: Frame, quads: Quad[], name: string): { mesh: THREE.Mesh; src: THREE.Mesh } | null {
  if (t < 0 || !quads.length) return null;
  const { mesh: src, M } = S.srcs[S.src[t]], g = src.geometry, at = S.at[t];
  if (!readable(g) || !g.attributes.normal || !src.parent) return null;
  const ix = g.index?.array, tri = at / 3, ids = [0, 1, 2].map((k) => (ix ? ix[at + k] : at + k));
  const corners: { t: number; w: [number, number, number] }[] = [], tex: ([number, number] | null)[] = [];
  const pos: THREE.Vector3[] = [], nor: THREE.Vector3[] = [];
  const inv = M.clone().invert(), N = new THREE.Matrix3().getNormalMatrix(inv), flip = M.determinant() < 0;
  const T = S.t, o = t * 9;
  const size = Math.max(0.05, Math.hypot(T[o + 3] - T[o], T[o + 4] - T[o + 1], T[o + 5] - T[o + 2]));
  const U = g.attributes.uv as Attr | undefined, map = (src.material as THREE.MeshStandardMaterial).map;
  const D = [0, 3, 6].map((k) => { const w = toWorld(f, T[o + k], T[o + k + 1], T[o + k + 2]); return new THREE.Vector3(w.x, w.y, w.z); });
  const e1 = D[1].clone().sub(D[0]), e2 = D[2].clone().sub(D[0]), dn = e1.clone().cross(e2).normalize();
  const d11 = e1.dot(e1), d12 = e1.dot(e2), d22 = e2.dot(e2), den = d11 * d22 - d12 * d12;
  const tiled = !!U && U.array instanceof Float32Array && !!map && map.wrapS === THREE.RepeatWrapping && map.wrapT === THREE.RepeatWrapping && !map.channel && den > 1e-8;
  const carry = (p: THREE.Vector3): [number, number] => {
    const q = p.clone().sub(D[0]), a = q.dot(e1), b = q.dot(e2), u = (d22 * a - d12 * b) / den, v = (d11 * b - d12 * a) / den;
    return [U!.getX(ids[0]) + u * (U!.getX(ids[1]) - U!.getX(ids[0])) + v * (U!.getX(ids[2]) - U!.getX(ids[0])), U!.getY(ids[0]) + u * (U!.getY(ids[1]) - U!.getY(ids[0])) + v * (U!.getY(ids[2]) - U!.getY(ids[0]))];
  };
  for (const q of quads) {
    const { P, n } = wound(f, q);
    const len = Math.max(P[0].distanceTo(P[1]), P[1].distanceTo(P[2]));
    const k = Math.min(0.5, PATCH / Math.max(size, len, 0.01));
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    const ln = n.clone().applyMatrix3(N).normalize();
    for (const c of order) {
      const b = 1 / 3 + (uv[c][0] - 0.5) * k * 0.6, d = 1 / 3 + (uv[c][1] - 0.5) * k * 0.6;
      corners.push({ t: tri, w: [1 - b - d, b, d] });
      tex.push(tiled && Math.abs(dn.dot(n)) > 0.95 ? carry(P[c]) : null);
      pos.push(P[c].clone().applyMatrix4(inv)); nor.push(ln);
    }
  }
  if (ids.some((i) => i >= g.attributes.position.count)) return null;
  const geo = piece(g, [], corners);
  const A = geo.attributes.position as Attr, B = geo.attributes.normal as Attr;
  if (!(A.array instanceof Float32Array)) { geo.dispose(); return null; }
  pos.forEach((p, i) => { A.setXYZ(i, p.x, p.y, p.z); B.setXYZ(i, nor[i].x, nor[i].y, nor[i].z); });
  const V = geo.attributes.uv as Attr | undefined;
  if (V) tex.forEach((q, i) => { if (q) V.setXY(i, q[0], q[1]); });
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const m = dress(new THREE.Mesh(geo, src.material), name);
  m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder; m.layers.mask = src.layers.mask;
  m.matrixAutoUpdate = false;
  if (src.matrixAutoUpdate) src.updateMatrix();
  m.matrix.copy(src.matrix);
  return { mesh: m, src };
}

export function bare(f: Frame, quads: Quad[], name: string, color: THREE.ColorRepresentation): THREE.Mesh | null {
  if (!quads.length) return null;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], c = new THREE.Color(color);
  for (const q of quads) {
    const { P, n } = wound(f, q);
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(P[i].x - f.x, P[i].y - f.y, P[i].z - f.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  plainMat ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1, name: 'walkin-sill' });
  const m = dress(new THREE.Mesh(g, plainMat), name);
  m.receiveShadow = true; m.position.set(f.x, f.y, f.z);
  return m;
}
