import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { rng } from './util.ts';

type N = any;
const T = TSL as N;
const REACH = 120, STEPS = 12;

function arcs(drop: number, spread: number) {
  const R = rng(7), P: number[] = [], U: number[] = [], I: number[] = [];
  const rise = Math.min(0.7, 0.25 + drop * 0.25), n = 18;
  for (let i = 0; i < n; i++) {
    const a = ((i + R() * 0.6) / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const up = rise * (0.7 + R() * 0.5), far = spread * (0.75 + R() * 0.35), seed = R() * 10;
    const v = 2 * Math.sqrt(up), end = v / 2 + Math.sqrt(up + drop);
    for (const k of [0, 1]) {
      const b = P.length / 3;
      for (let j = 0; j <= STEPS; j++) {
        const t = (end * j) / STEPS, r = far * (j / STEPS), y = v * t - t * t, w = 0.025 + 0.06 * (j / STEPS);
        const dy = (v - 2 * t) * end, l = Math.hypot(far, dy);
        const [ox, oy, oz] = k ? [(c * -dy) / l, far / l, (s * -dy) / l] : [-s, 0, c];
        for (const q of [-1, 1]) { P.push(c * r + ox * w * q, y + oy * w * q, s * r + oz * w * q); U.push(q, t + seed); }
        if (j) { const o = b + j * 2; I.push(o - 2, o - 1, o, o - 1, o + 1, o); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

export class Spray {
  private list: THREE.Mesh[] = [];
  private time: N = T.uniform(0);
  private mat?: THREE.Material;

  add(group: THREE.Object3D, x: number, y: number, z: number, drop: number, spread: number) {
    if (!this.mat) {
      const m = new THREE.MeshStandardNodeMaterial({ color: 0xc8dcea, roughness: 0.6, forceSinglePass: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const uv = T.uv(), along = uv.y.sub(this.time.mul(2.2)).mul(14);
      const streak = T.smoothstep(0.1, 0.9, T.sin(along).mul(0.25).add(T.sin(along.mul(0.43)).mul(0.2)).add(T.sin(along.mul(2.3)).mul(0.1)).add(0.5));
      m.opacityNode = streak.mul(0.32).add(0.08).mul(T.oneMinus(T.smoothstep(0.2, 1, T.abs(uv.x))));
      m.name = 'world.spray'; m.userData.weather = false;
      this.mat = m;
    }
    const mesh = new THREE.Mesh(arcs(drop, spread), this.mat);
    mesh.name = 'world.spray'; mesh.visible = false;
    mesh.position.set(x, y, z); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    group.add(mesh);
    this.list.push(mesh);
  }
  update(x: number, z: number, t: number, on = true) {
    this.time.value = t;
    for (const s of this.list) s.visible = on && Math.hypot(s.position.x - x, s.position.z - z) < REACH;
  }
}
