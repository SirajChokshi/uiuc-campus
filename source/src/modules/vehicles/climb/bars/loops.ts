
import * as THREE from 'three';
import type { Source } from '../../assets.ts';
import type { P3 } from '../../mesh.ts';

const v = new THREE.Vector3();

export function layLoops(scene: THREE.Object3D, hand: P3): number {
  const steer = scene.getObjectByName('steer');
  if (!steer) return 0;
  scene.updateMatrixWorld(true);
  let laid = 0;
  const meshes: THREE.Mesh[] = [];
  steer.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.attributes.position && !m.parent?.name.startsWith('wheel_') && !m.name.startsWith('wheel_')) meshes.push(m); });
  const top = new THREE.Box3();
  for (const m of meshes) {
    const P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      const x = Math.abs(v.x);
      if (x > 0.08 && x < 0.13 && Math.abs(v.y - hand[1]) < 0.04 && v.z > hand[2] + 0.05 && v.z < hand[2] + 0.2) top.expandByPoint(v);
    }
  }
  if (top.isEmpty()) return 0;
  const ty = top.min.y + 0.002, tz = (top.min.z + top.max.z) / 2 - 0.006;
  for (const m of meshes) {
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.index, n = P.count;
    const pos = new Float32Array(n * 3);
    let high = false;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3);
      if (v.y > hand[1] + 0.05) high = true;
    }
    if (!high) continue;
    const count = I ? I.count : n, at = (t: number) => (I ? I.getX(t) : t);
    const weld = new Map<string, number>(), id = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(pos[i * 3] * 2000)},${Math.round(pos[i * 3 + 1] * 2000)},${Math.round(pos[i * 3 + 2] * 2000)}`;
      let w = weld.get(k);
      if (w === undefined) weld.set(k, (w = weld.size));
      id[i] = w;
    }
    const up = Int32Array.from({ length: weld.size }, (_, i) => i);
    const find = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let t = 0; t + 2 < count; t += 3) { const a = find(id[at(t)]); up[find(id[at(t + 1)])] = a; up[find(id[at(t + 2)])] = a; }
    const pieces = new Map<number, { tris: number[]; area: number; box: THREE.Box3 }>();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t + 2 < count; t += 3) {
      const r = find(id[at(t)]);
      let s = pieces.get(r);
      if (!s) pieces.set(r, (s = { tris: [], area: 0, box: new THREE.Box3() }));
      a.fromArray(pos, at(t) * 3); b.fromArray(pos, at(t + 1) * 3); c.fromArray(pos, at(t + 2) * 3);
      s.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
      s.area += v.subVectors(b, a).cross(c.sub(a)).length() / 2;
      s.tris.push(at(t), at(t + 1), at(t + 2));
    }
    const loops = [...pieces.values()].filter((s) => s.box.max.y > hand[1] + 0.05 && s.area / s.box.getSize(v).length() < 0.035 && s.box.max.x * s.box.min.x >= 0);
    if (!loops.length) continue;
    const inv = m.matrixWorld.clone().invert(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), inm = nm.clone().invert();
    const outP = new Float32Array(n * 3), outN = N ? new Float32Array(n * 3) : null;
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { outP[i * 3 + k] = P.getComponent(i, k); if (outN) outN[i * 3 + k] = N.getComponent(i, k); }
    for (const s of loops) {
      const verts = [...new Set(s.tris)], links = new Map<number, Set<number>>(), spot = new Map<number, THREE.Vector3>();
      for (const i of verts) { spot.set(id[i], new THREE.Vector3().fromArray(pos, i * 3)); if (!links.has(id[i])) links.set(id[i], new Set()); }
      for (let t = 0; t < s.tris.length; t += 3) for (let k = 0; k < 3; k++) {
        const i = id[s.tris[t + k]], j = id[s.tris[t + ((k + 1) % 3)]];
        if (i !== j) { links.get(i)!.add(j); links.get(j)!.add(i); }
      }
      const walk = (from: number) => {
        const d = new Map([[from, 0]]), todo = [from];
        while (todo.length) {
          const i = todo.pop()!, p = spot.get(i)!;
          for (const j of links.get(i)!) {
            const e = d.get(i)! + p.distanceTo(spot.get(j)!);
            if (e < (d.get(j) ?? Infinity) - 1e-6) { d.set(j, e); todo.push(j); }
          }
        }
        return d;
      };
      const far = (d: Map<number, number>) => [...d].reduce((p, q) => (q[1] > p[1] ? q : p))[0];
      const e0 = far(walk(id[verts[0]])), e1 = far(walk(e0));
      const start = Math.abs(spot.get(e0)!.x) > Math.abs(spot.get(e1)!.x) ? e0 : e1, end = start === e0 ? e1 : e0;
      const d = walk(start), len = d.get(end)!;
      const B = 24, mid = Array.from({ length: B + 1 }, () => new THREE.Vector3()), cnt = new Array(B + 1).fill(0);
      for (const [i, l] of d) { const k = Math.min(B, Math.round((l / len) * B)); mid[k].add(spot.get(i)!); cnt[k]++; }
      const known: number[] = [];
      mid.forEach((p, k) => { if (cnt[k]) { p.divideScalar(cnt[k]); known.push(k); } });
      const old = new THREE.CatmullRomCurve3(known.map((k) => mid[k]));
      const side = Math.sign(spot.get(start)!.x), x = Math.abs(hand[0]), to = spot.get(end)!;
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * x, hand[1] - 0.02, hand[2] + 0.01),
        new THREE.Vector3(side * x, ty - 0.01, tz - 0.05),
        new THREE.Vector3(side * (x - 0.015), ty, tz - 0.012),
        new THREE.Vector3(side * (x - 0.05), ty, tz),
        new THREE.Vector3(side * 0.08, ty, tz),
        new THREE.Vector3(side * 0.035, ty - 0.005, tz + 0.005),
        new THREE.Vector3(to.x * 1.1, (ty + to.y) / 2, (tz + to.z) / 2 + 0.01),
        to.clone(),
      ], false, 'centripetal');
      const t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), q = new THREE.Quaternion();
      const along = (l: number) => {
        let k = 0;
        while (k < known.length - 2 && known[k + 1] < l * B) k++;
        return Math.min(1, Math.max(0, (k + (l * B - known[k]) / Math.max(1, known[k + 1] - known[k])) / (known.length - 1)));
      };
      for (const i of verts) {
        const l = Math.min(1, d.get(id[i])! / len), u = along(l);
        old.getPoint(u, a); old.getTangent(u, t0);
        path.getPointAt(l, b); path.getTangentAt(l, t1);
        q.setFromUnitVectors(t0, t1);
        v.fromArray(pos, i * 3).sub(a).applyQuaternion(q).add(b).applyMatrix4(inv).toArray(outP, i * 3);
        if (outN) v.fromArray(outN, i * 3).applyMatrix3(nm).applyQuaternion(q).applyMatrix3(inm).normalize().toArray(outN, i * 3);
      }
      laid++;
    }
    const out = g.clone();
    out.setAttribute('position', new THREE.BufferAttribute(outP, 3));
    if (outN) out.setAttribute('normal', new THREE.BufferAttribute(outN, 3));
    out.computeBoundingBox(); out.computeBoundingSphere();
    m.geometry = out;
  }
  return laid;
}

export function laidLoops(src: Source, tags: readonly string[] | undefined): Source {
  if (!tags?.includes('dropbar')) return src;
  return {
    owned: src.owned, maxTex: src.maxTex, texture: (...q) => src.texture(...q),
    gltf: async (...q) => {
      const g = await src.gltf(...q), h = g?.scene.getObjectByName('anchor_hand_r');
      if (g && h) { g.scene.updateMatrixWorld(true); layLoops(g.scene, h.getWorldPosition(new THREE.Vector3()).toArray() as P3); }
      return g;
    },
  };
}
