
import * as THREE from 'three';
import type { Source } from '../../assets.ts';
import { islandsOf, worldFaces, type Island } from './islands.ts';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();

function tread(tris: readonly number[], pos: Float32Array, idx: Uint32Array, hub: THREE.Vector3, r: number) {
  let sum = 0;
  for (const f of tris) {
    a.fromArray(pos, idx[f * 3] * 3).sub(hub); b.fromArray(pos, idx[f * 3 + 1] * 3).sub(hub); c.fromArray(pos, idx[f * 3 + 2] * 3).sub(hub);
    const y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3, d = Math.hypot(y, z);
    if (d < r * 0.8) continue;
    n.crossVectors(b.sub(a), c.sub(a));
    sum += (n.y * y + n.z * z) / d / 2;
  }
  return sum;
}

function turnedIn(s: Island, pos: Float32Array, idx: Uint32Array, hub: THREE.Vector3) {
  const side = Math.sign(hub.x);
  if (((s.box.min.x + s.box.max.x) / 2 - hub.x) * side <= 0) return false;
  let out = 0, inn = 0;
  for (const f of s.tris) {
    a.fromArray(pos, idx[f * 3] * 3); b.fromArray(pos, idx[f * 3 + 1] * 3); c.fromArray(pos, idx[f * 3 + 2] * 3);
    const x = (n.crossVectors(b.sub(a), c.sub(a)).x * side) / 2;
    if (x > 0) out += x; else inn -= x;
  }
  return inn > s.area * 0.3 && out < inn * 0.1;
}

function rimTurned(s: Island, pos: Float32Array, idx: Uint32Array, hub: THREE.Vector3, r: number) {
  const across = Math.min(s.box.max.y - s.box.min.y, s.box.max.z - s.box.min.z);
  if (across < r || across > r * 1.75 || s.clash > s.edges * 0.05) return false;
  let lo = Infinity, hi = 0;
  for (const f of s.tris) for (let k = 0; k < 3; k++) {
    const i = idx[f * 3 + k] * 3, d = Math.hypot(pos[i + 1] - hub.y, pos[i + 2] - hub.z);
    lo = Math.min(lo, d); hi = Math.max(hi, d);
  }
  if (lo < hi * 0.6) return false;
  const mid = (s.box.min.x + s.box.max.x) / 2, w = s.box.max.x - s.box.min.x;
  let barrel = 0, lips = 0;
  for (const f of s.tris) {
    a.fromArray(pos, idx[f * 3] * 3).sub(hub); b.fromArray(pos, idx[f * 3 + 1] * 3).sub(hub); c.fromArray(pos, idx[f * 3 + 2] * 3).sub(hub);
    const x = (a.x + b.x + c.x) / 3 + hub.x - mid, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3, d = Math.hypot(y, z) || 1;
    n.crossVectors(b.sub(a), c.sub(a));
    if (d < lo + (hi - lo) * 0.3) barrel += (n.y * y + n.z * z) / d / 2;
    if (Math.abs(x) > w * 0.3) lips += (n.x * Math.sign(x)) / 2;
  }
  return barrel > s.area * 0.15 && lips < -s.area * 0.1;
}

export function mendTyres(scene: THREE.Object3D, two = false): number {
  scene.updateMatrixWorld(true);
  let turned = 0;
  scene.traverse((wheel) => {
    if (!wheel.name.startsWith('wheel_') || wheel.parent?.name.startsWith('wheel_')) return;
    const hub = wheel.getWorldPosition(new THREE.Vector3());
    wheel.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.side === THREE.DoubleSide || !mesh.geometry.attributes.position) return;
      const { pos, idx } = worldFaces(mesh);
      let r = 0;
      for (let i = 0; i < pos.length; i += 3) r = Math.max(r, Math.hypot(pos[i + 1] - hub.y, pos[i + 2] - hub.z));
      let bad: Island[];
      if (two) bad = islandsOf(pos, idx).filter((s) => rimTurned(s, pos, idx, hub, r));
      else {
        const every = Array.from({ length: idx.length / 3 }, (_, i) => i);
        if (tread(every, pos, idx, hub, r) >= 0) return;
        const all = islandsOf(pos, idx);
        bad = all.filter((s) => {
          if (s.vol >= 0 || s.clash > s.edges * 0.05) return false;
          const across = Math.min(s.box.max.y - s.box.min.y, s.box.max.z - s.box.min.z);
          return across > r * 1.8 && tread(s.tris, pos, idx, hub, r) < -s.area * 0.15;
        });
        if (bad.length) for (const s of all) if (!bad.includes(s) && turnedIn(s, pos, idx, hub)) bad.push(s);
      }
      if (!bad.length) return;
      const g = mesh.geometry.clone(), I = g.index, N = g.attributes.normal, seen = new Uint8Array(g.attributes.position.count);
      const faces = I ? Uint32Array.from(I.array) : Uint32Array.from({ length: seen.length }, (_, i) => i);
      for (const s of bad) for (const f of s.tris) {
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
    });
  });
  return turned;
}

const HEAVY = new Set(['bus', 'articulated', 'cutaway', 'coach', 'school', 'van', 'truck', 'foodtruck', 'ambulance', 'firetruck', 'scooter', 'moped']);

export function mended(src: Source, role: string): Source {
  if (!HEAVY.has(role)) return src;
  return { owned: src.owned, maxTex: src.maxTex, texture: (...q) => src.texture(...q), gltf: async (...q) => { const g = await src.gltf(...q); if (g) mendTyres(g.scene, role === 'scooter' || role === 'moped'); return g; } };
}
