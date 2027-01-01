import * as THREE from 'three/webgpu';

interface Item { id?: string; parts: readonly { geometry: THREE.BufferGeometry }[]; fit?: THREE.Matrix4 }

function shapeOf(item: Item) {
  const pts: THREE.Vector3[] = [];
  for (const p of item.parts) {
    const P = p.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(P, i); if (item.fit) v.applyMatrix4(item.fit); pts.push(v); }
  }
  const mean = pts.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(pts.length);
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const v of pts) { const d = v.clone().sub(mean).toArray(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j]; }
  const mul = (v: THREE.Vector3) => new THREE.Vector3(C[0] * v.x + C[1] * v.y + C[2] * v.z, C[3] * v.x + C[4] * v.y + C[5] * v.z, C[6] * v.x + C[7] * v.y + C[8] * v.z);
  const main = (skip?: THREE.Vector3) => {
    let v = new THREE.Vector3(0.3, 0.5, 0.8);
    for (let i = 0; i < 64; i++) { v = mul(v); if (skip) v.addScaledVector(skip, -v.dot(skip)); v.normalize(); }
    return v;
  };
  const along = main(), across = main(along), thin = new THREE.Vector3().crossVectors(along, across);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], axes = [along, across, thin];
  for (const v of pts) axes.forEach((a, i) => { const d = v.dot(a); lo[i] = Math.min(lo[i], d); hi[i] = Math.max(hi[i], d); });
  const mid = new THREE.Vector3();
  axes.forEach((a, i) => mid.addScaledVector(a, (lo[i] + hi[i]) / 2));
  const screen = thin.clone();
  if ((screen.x < 0) === !!item.id) screen.negate();
  return { mid, along, screen };
}

export function flatten(item: Item, want: { at: THREE.Vector3; along: THREE.Vector3; screen: THREE.Vector3 }) {
  const s = shapeOf(item);
  const basis = (along: THREE.Vector3, screen: THREE.Vector3, at: THREE.Vector3) => {
    const z = screen.clone().normalize(), x = along.clone().addScaledVector(z, -along.dot(z)).normalize(), y = new THREE.Vector3().crossVectors(z, x);
    return new THREE.Matrix4().makeBasis(x, y, z).setPosition(at);
  };
  const to = basis(want.along, want.screen, want.at).multiply(basis(s.along, s.screen, s.mid).invert());
  if (item.fit) to.multiply(item.fit);
  return to;
}
