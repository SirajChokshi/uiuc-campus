import * as THREE from 'three/webgpu';
import { occlusion } from '../../core/occlusion.ts';

interface Part { a: number; b: number; box: THREE.Box3; on: boolean }

const vp = new THREE.Matrix4(), frustum = new THREE.Frustum();

export function trimBatch(mesh: THREE.Mesh, parts: { span: [number, number]; box: number[] }[]) {
  const list: Part[] = parts.filter((p) => p.span[1] > p.span[0]).map(({ span: [a, b], box: B }) => ({ a, b, on: false, box: new THREE.Box3(new THREE.Vector3(B[0], B[1], B[2]), new THREE.Vector3(B[3], B[4], B[5])).expandByScalar(0.5) }));
  const by = new Map(list.map((p) => [p.a, p])), g = mesh.geometry;
  mesh.onBeforeRender = (_r, _s, cam) => {
    if ((cam as THREE.ArrayCamera).isArrayCamera) return;
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    const walls = occlusion(cam);
    const seen = (p: Part) => {
      if (!p.on || !frustum.intersectsBox(p.box)) return false;
      const { min: l, max: h } = p.box;
      return !walls?.hidesBox(l.x, l.y, l.z, h.x, h.y, h.z);
    };
    let i = 0, j = list.length - 1;
    while (i <= j && !seen(list[i])) i++;
    if (i > j) { mesh.count = 0; return; }
    while (j > i && !seen(list[j])) j--;
    g.setDrawRange(list[i].a, list[j].b - list[i].a);
  };
  mesh.onAfterRender = () => { mesh.count = 1; g.setDrawRange(0, Infinity); };
  return (a: number, on: boolean) => { const p = by.get(a); if (p) p.on = on; };
}

export function weave({ x, z }: { x: number; z: number }) {
  const a = Math.floor(x / 64) & 255, b = Math.floor(z / 64) & 255;
  let k = 0;
  for (let i = 0; i < 8; i++) k |= ((a >> i) & 1) << (2 * i) | ((b >> i) & 1) << (2 * i + 1);
  return k;
}
