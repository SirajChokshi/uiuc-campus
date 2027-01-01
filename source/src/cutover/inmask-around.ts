import * as THREE from 'three/webgpu';



export const FACE = 256, CELL = 8, N = FACE / CELL;
export const NEAR = 0.25, FAR = 2000;
const GUARD = 0.06;
export const STRAY = 0.03;

export const FACES: [number[], number[]][] = [
  [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]],
];

export function faceMatrix(i: number, eye: THREE.Vector3, out: THREE.Matrix4) {
  const [f, u] = FACES[i];
  const P = new THREE.Matrix4().makePerspective(-NEAR, NEAR, NEAR, -NEAR, NEAR, FAR, THREE.WebGPUCoordinateSystem);
  const W = new THREE.Matrix4().lookAt(eye, new THREE.Vector3(eye.x + f[0], eye.y + f[1], eye.z + f[2]), new THREE.Vector3(u[0], u[1], u[2])).setPosition(eye);
  return out.multiplyMatrices(P, W.invert());
}

const AXES = FACES.map(([f, u]) => {
  const F = new THREE.Vector3(...f), U = new THREE.Vector3(...u), R = new THREE.Vector3().crossVectors(F, U);
  return { F, R, U };
});

export class Around {
  readonly eye: THREE.Vector3;
  private cells: Float32Array;
  readonly open: number;

  static of(eye: THREE.Vector3, data: Float32Array) {
    for (let i = 0; i < 6 * N * N; i++) if (data[i * 2 + 1] !== 2 && data[i * 2 + 1] !== 3) return null;
    return new Around(eye, data);
  }

  private constructor(eye: THREE.Vector3, data: Float32Array) {
    this.eye = eye.clone();
    const at = (f: number, x: number, y: number) => ((Math.floor(f / 3) * N + y) * N * 3 + (f % 3) * N + x) * 2;
    const list: number[] = [], d = new THREE.Vector3();
    let least = FAR;
    for (let i = 0; i < 6 * N * N; i++) least = Math.min(least, data[i * 2]);
    for (let f = 0; f < 6; f++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (data[at(f, x, y) + 1] !== 3) continue;
      let z = data[at(f, x, y)];
      for (let j = y - 2; j <= y + 2; j++) for (let i = x - 2; i <= x + 2; i++) z = Math.min(z, i < 0 || j < 0 || i >= N || j >= N ? least : data[at(f, i, j)]);
      const { F, R, U } = AXES[f], s = ((x + 0.5) / N) * 2 - 1, t = 1 - ((y + 0.5) / N) * 2;
      d.copy(F).addScaledVector(R, s).addScaledVector(U, t);
      const len = d.length();
      d.divideScalar(len);
      list.push(d.x, d.y, d.z, (Math.SQRT2 / N) / len, Math.max(z, 0.05));
    }
    this.cells = Float32Array.from(list);
    this.open = list.length / 5;
  }

  closed(cam: THREE.PerspectiveCamera) {
    const e = cam.matrixWorld.elements, stray = Math.hypot(e[12] - this.eye.x, e[13] - this.eye.y, e[14] - this.eye.z);
    if (stray > STRAY) return false;
    const P = cam.projectionMatrix.elements, hx = Math.atan(1 / P[0]), hy = Math.atan(1 / P[5]);
    if (cam.near * Math.hypot(1, 1 / P[0], 1 / P[5]) > NEAR) return false;
    const C = this.cells;
    for (let i = 0; i < C.length; i += 5) {
      const x = C[i], y = C[i + 1], z = C[i + 2], g = C[i + 3] + GUARD + (stray * 1.5) / C[i + 4];
      const f = -(x * e[8] + y * e[9] + z * e[10]);
      if (f < -Math.sin(Math.min(g, 1.5))) continue;
      const r = Math.abs(x * e[0] + y * e[1] + z * e[2]), u = Math.abs(x * e[4] + y * e[5] + z * e[6]);
      const ax = Math.min(hx + g, 1.57), ay = Math.min(hy + g, 1.57);
      if (r * Math.cos(ax) - f * Math.sin(ax) > 0) continue;
      if (u * Math.cos(ay) - f * Math.sin(ay) > 0) continue;
      return false;
    }
    return true;
  }
}
