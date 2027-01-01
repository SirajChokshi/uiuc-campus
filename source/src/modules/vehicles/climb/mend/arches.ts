
import * as THREE from 'three';
import type { Source } from '../../assets.ts';
import { islandsOf, worldFaces } from './islands.ts';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();

export function mendArches(scene: THREE.Object3D): number {
  scene.updateMatrixWorld(true);
  const wheels: THREE.Vector3[] = [], meshes: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if (o.name.startsWith('wheel_') && !o.parent?.name.startsWith('wheel_')) wheels.push(o.getWorldPosition(new THREE.Vector3()));
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || m.material.side === THREE.DoubleSide || m.material.transparent || !m.geometry.attributes.position) return;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p.name.startsWith('wheel_')) return;
    meshes.push(m);
  });
  let turned = 0;
  for (const mesh of meshes) {
    const { pos, idx } = worldFaces(mesh), bad: number[] = [];
    const near = new Uint8Array(pos.length / 3);
    for (let i = 0; i < near.length; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      for (const q of wheels) if (Math.abs(q.z - z) < q.y * 2.2 && q.x * x > 0 && Math.abs(q.x - x) < 0.45 && y < q.y * 3.2) { near[i] = 1; break; }
    }
    const kept: number[] = [], from: number[] = [];
    for (let t = 0; t < idx.length; t += 3) if (near[idx[t]] && near[idx[t + 1]] && near[idx[t + 2]]) { kept.push(idx[t], idx[t + 1], idx[t + 2]); from.push(t / 3); }
    if (!kept.length) continue;
    const cut = new Set<number>(), key = (i: number) => Math.round(pos[i * 3] * 1000) * 1e10 + Math.round(pos[i * 3 + 1] * 1000) * 1e5 + Math.round(pos[i * 3 + 2] * 1000);
    for (let t = 0; t < idx.length; t += 3) if (!(near[idx[t]] && near[idx[t + 1]] && near[idx[t + 2]])) for (let k = 0; k < 3; k++) if (near[idx[t + k]]) cut.add(key(idx[t + k]));
    const sub = Uint32Array.from(kept);
    for (const s of islandsOf(pos, sub)) {
      if (s.area < 0.03 || s.open === 0) continue;
      if (s.tris.some((f) => cut.has(key(sub[f * 3])) || cut.has(key(sub[f * 3 + 1])) || cut.has(key(sub[f * 3 + 2])))) continue;
      const mid = s.box.getCenter(new THREE.Vector3());
      const w = wheels.find((q) => Math.abs(q.z - mid.z) < 0.3 && q.x * mid.x > 0 && Math.abs(q.x - mid.x) < 0.25);
      if (!w || s.box.max.x - s.box.min.x > 0.3 || s.box.min.y < w.y - 0.3 || s.box.max.y < w.y * 1.8 || s.box.max.y > w.y * 3 || s.box.max.z - s.box.min.z < w.y * 1.5 || s.box.max.z - s.box.min.z > w.y * 4) continue;
      const side = Math.sign(w.x);
      let out = 0, inn = 0, away = 0, toward = 0;
      for (const f of s.tris) {
        a.fromArray(pos, sub[f * 3] * 3).sub(w); b.fromArray(pos, sub[f * 3 + 1] * 3).sub(w); c.fromArray(pos, sub[f * 3 + 2] * 3).sub(w);
        const y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3, l = Math.hypot(y, z) || 1;
        n.crossVectors(b.sub(a), c.sub(a));
        const x = (n.x * side) / 2, r = (n.y * y + n.z * z) / l / 2;
        if (x > 0) out += x; else inn -= x;
        if (r > 0) away += r; else toward += r;
      }
      if (inn > s.area * 0.25 && out < inn * 0.05 && away > toward * 1.5) for (const f of s.tris) bad.push(from[f]);
    }
    if (!bad.length) continue;
    const g = mesh.geometry.clone(), I = g.index, N = g.attributes.normal, seen = new Uint8Array(g.attributes.position.count);
    const faces = I ? Uint32Array.from(I.array) : Uint32Array.from({ length: seen.length }, (_, i) => i);
    for (const f of bad) {
      const k = faces[f * 3 + 1];
      faces[f * 3 + 1] = faces[f * 3 + 2]; faces[f * 3 + 2] = k;
      for (let j = 0; j < 3; j++) {
        const v = faces[f * 3 + j];
        if (seen[v] || !N) continue;
        seen[v] = 1;
        N.setXYZ(v, -N.getX(v), -N.getY(v), -N.getZ(v));
      }
      turned++;
    }
    g.setIndex(new THREE.BufferAttribute(seen.length > 65535 ? faces : Uint16Array.from(faces), 1));
    mesh.geometry = g;
  }
  return turned;
}

export function arched(src: Source, id: string, older: boolean): Source {
  if (!older || !id.startsWith('veh_svc_')) return src;
  return { owned: src.owned, maxTex: src.maxTex, texture: (...q) => src.texture(...q), gltf: async (...q) => { const g = await src.gltf(...q); if (g) mendArches(g.scene); return g; } };
}
