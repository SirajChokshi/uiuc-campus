import * as THREE from 'three/webgpu';
import { yawForward } from '../core/geo.ts';
import type { PortalDoor } from '../core/portals.ts';
import { C, CLUSTER, HIDE, PASS, type GlCore, type GlMaterial, type GlPiece } from './gl-api.ts';

const BUILT = /facade|hero|build|landmark|sign|shop/;
const NOT = /tree|road|furn|detail|dayfront/;
const REACH = 8;

const glass = (m: GlMaterial | undefined) => !!m && ([4, 33, 34, 97, 98, 99].includes(m.family) || /glass|glaz|window/i.test(m.src?.name ?? ''));
const MATS = [new THREE.MeshBasicMaterial({ name: 'wall' }), new THREE.MeshBasicMaterial({ name: 'wood' }), new THREE.MeshBasicMaterial({ name: 'glass' }), new THREE.MeshBasicMaterial({ name: 'glass', transparent: true, opacity: 0.4 })];
const kindOf = (m: GlMaterial | undefined, pass: number) => (pass === PASS.blend ? (glass(m) || (m?.color[3] ?? 1) >= 0.3 ? 3 : -1) : glass(m) ? 2 : /wood|oak|walnut|mahogany|timber/i.test(m?.src?.name ?? '') ? 1 : 0);

export function wallsNear(gl: GlCore, d: Pick<PortalDoor, 'at' | 'y' | 'yaw'>): THREE.Object3D {
  const root = new THREE.Group(), out: number[][] = [[], [], [], []];
  const [x, z] = d.at, y = d.y + 2, [fx, fz] = yawForward(d.yaw);
  const cx = x + fx * 3, cz = z + fz * 3;
  const finest = new Map<string, number>(), found: { p: GlPiece; k: number; key: string }[] = [];
  const note = (key: string, near: number) => { const f = finest.get(key); if (f === undefined || near < f) finest.set(key, near); };
  const place = (p: GlPiece, gx: number, gz: number) => `${p.layer}|${Math.round(gx * 2)}|${Math.round(gz * 2)}`;
  const emit = (p: GlPiece, k: number, G: { F: Float32Array; I: Uint32Array }, X: Float32Array | null, o: number) => {
    const q = k * CLUSTER, K = p.clusters, { F, I } = G, kind = kindOf(gl.materials[p.material[k]], K[q + C.pass]);
    if (kind < 0) return;
    const to = out[kind];
    for (let i = K[q + C.first], e = i + K[q + C.count]; i < e; i++) {
      const v = I[i] * 8, A = F[v], B = F[v + 1], D = F[v + 2];
      if (X) to.push(X[o] * A + X[o + 1] * B + X[o + 2] * D + X[o + 3], X[o + 4] * A + X[o + 5] * B + X[o + 6] * D + X[o + 7], X[o + 8] * A + X[o + 9] * B + X[o + 10] * D + X[o + 11]);
      else to.push(A, B, D);
    }
  };
  const read = new Map<GlPiece, { F: Float32Array; I: Uint32Array } | null>();
  const geometry = (p: GlPiece) => {
    let g = read.get(p);
    if (g === undefined) { const r = gl.store.geometry(p); read.set(p, (g = r && r.index.length ? { F: new Float32Array(r.verts), I: r.index } : null)); }
    return g;
  };
  const models: { p: GlPiece; o: number; L: GlPiece; key: string; near: number }[] = [];
  for (const p of gl.store.pieces.values()) {
    if (p.model >= 0 || !BUILT.test(p.layer) || NOT.test(p.layer)) continue;
    if (p.nClusters && p.hi[0] > cx - REACH && p.lo[0] < cx + REACH && p.hi[2] > cz - REACH && p.lo[2] < cz + REACH) {
      const K = p.clusters;
      for (let k = 0, q = 0; k < p.nClusters; k++, q += CLUSTER) {
        if (K[q + C.pass] > PASS.blend || p.hidden[k] !== HIDE.shown) continue;
        const dx = K[q] - cx, dy = K[q + 1] - y, dz = K[q + 2] - cz, r = K[q + 3] + REACH;
        if (dx * dx + dy * dy + dz * dz > r * r) continue;
        const key = place(p, K[q + C.gx], K[q + C.gz]);
        note(key, K[q + C.near]);
        found.push({ p, k, key });
      }
    }
    for (let i = 0, o = 0; i < p.nInst; i++, o += 16) {
      if (p.instHidden[i] !== HIDE.shown) continue;
      const M = gl.store.models.get(p.instModel[i]);
      if (!M) continue;
      const X = p.inst, s = Math.hypot(X[o], X[o + 4], X[o + 8]), [a, b, c] = M.center, r = M.radius * s + REACH;
      const dx = X[o] * a + X[o + 1] * b + X[o + 2] * c + X[o + 3] - cx, dz = X[o + 8] * a + X[o + 9] * b + X[o + 10] * c + X[o + 11] - cz;
      if (dx * dx + dz * dz > r * r) continue;
      let L: GlPiece | undefined;
      for (const l of M.levels) if (l.nClusters && (!L || l.near < L.near)) L = l;
      if (!L) continue;
      const key = `i${place(p, X[o + 3], X[o + 11])}`, near = Math.max(L.near, X[o + 14]);
      note(key, near);
      models.push({ p, o, L, key, near });
    }
  }
  for (const { p, k, key } of found) {
    if (p.clusters[k * CLUSTER + C.near] > finest.get(key)! + 0.5) continue;
    const G = geometry(p);
    if (G) emit(p, k, G, null, 0);
  }
  for (const { p, o, L, key, near } of models) {
    if (near > finest.get(key)! + 0.5) continue;
    const G = geometry(L);
    if (G) for (let k = 0; k < L.nClusters; k++) if (L.clusters[k * CLUSTER + C.pass] <= PASS.blend) emit(L, k, G, p.inst, o);
  }
  out.forEach((v, k) => {
    if (!v.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    root.add(new THREE.Mesh(g, MATS[k]));
  });
  root.name = 'buildings:gl';
  return root;
}
