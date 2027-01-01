import * as THREE from 'three/webgpu';



export const COLS = 96, ROWS = 64, CELL = 9;
export const NEAR = 0.3, FAR = 2000;
const BEYOND = 0.22, GUARD = 0.04;
export const STRAY = 0.08;
const DEEP = 400;

const half = (cam: THREE.PerspectiveCamera): [number, number] => { const P = cam.projectionMatrix.elements; return [Math.atan(1 / P[0]), Math.atan(1 / P[5])]; };

export interface Stand { eye: THREE.Vector3; turn: THREE.Quaternion; tx: number; ty: number }

export function standFor(cam: THREE.PerspectiveCamera, eye: THREE.Vector3, turn: THREE.Quaternion): Stand {
  const [hx, hy] = half(cam);
  return { eye, turn, tx: Math.tan(Math.min(hx + BEYOND, 1.35)), ty: Math.tan(Math.min(hy + BEYOND, 1.35)) };
}

export function matrixOf(s: Stand, out: THREE.Matrix4) {
  const P = new THREE.Matrix4().makePerspective(-s.tx * NEAR, s.tx * NEAR, s.ty * NEAR, -s.ty * NEAR, NEAR, FAR, THREE.WebGPUCoordinateSystem);
  return out.multiplyMatrices(P, new THREE.Matrix4().compose(s.eye, s.turn, new THREE.Vector3(1, 1, 1)).invert());
}

const v = new THREE.Vector3(), at = new THREE.Vector3();

export class Ahead {
  readonly stand: Stand;
  readonly open: number;
  readonly nearest: number;
  private axes = new THREE.Matrix4();
  private cells: Float32Array;

  static of(stand: Stand, data: Float32Array) {
    for (let i = 0; i < COLS * ROWS; i++) if (data[i * 2 + 1] !== 2 && data[i * 2 + 1] !== 3) return null;
    return new Ahead(stand, data);
  }

  private constructor(stand: Stand, data: Float32Array) {
    this.stand = stand;
    this.axes.makeRotationFromQuaternion(stand.turn);
    let nearest = FAR;
    for (let i = 0; i < COLS * ROWS; i++) nearest = Math.min(nearest, data[i * 2]);
    this.nearest = nearest;
    const list: number[] = [], span = Math.hypot(stand.tx / COLS, stand.ty / ROWS);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const i = (y * COLS + x) * 2;
      if (data[i + 1] !== 3) continue;
      let z = data[i];
      for (let j = Math.max(0, y - 3); j <= Math.min(ROWS - 1, y + 3); j++) for (let k = Math.max(0, x - 3); k <= Math.min(COLS - 1, x + 3); k++) z = Math.min(z, data[(j * COLS + k) * 2]);
      v.set((((x + 0.5) / COLS) * 2 - 1) * stand.tx, (1 - ((y + 0.5) / ROWS) * 2) * stand.ty, -1);
      const len = v.length();
      v.divideScalar(len).applyMatrix4(this.axes);
      list.push(v.x, v.y, v.z, span / len, Math.max(0.1, z * len));
    }
    this.cells = Float32Array.from(list);
    this.open = list.length / 5;
  }

  holds(cam: THREE.PerspectiveCamera) {
    const e = cam.matrixWorld.elements, s = this.stand, A = this.axes.elements;
    at.set(e[12], e[13], e[14]);
    const stray = at.distanceTo(s.eye);
    if (stray > STRAY) return false;
    const P = cam.projectionMatrix.elements;
    if (cam.near * Math.hypot(1, 1 / P[0], 1 / P[5]) > NEAR) return false;
    const [hx, hy] = half(cam), g = GUARD + stray / Math.max(this.nearest, 1);
    const cx = Math.tan(Math.min(hx + g, 1.5)), cy = Math.tan(Math.min(hy + g, 1.5));
    for (let k = 0; k < 4; k++) {
      const x = k & 1 ? cx : -cx, y = k & 2 ? cy : -cy;
      const wx = e[0] * x + e[4] * y - e[8], wy = e[1] * x + e[5] * y - e[9], wz = e[2] * x + e[6] * y - e[10];
      const f = -(wx * A[8] + wy * A[9] + wz * A[10]);
      if (f <= 0) return false;
      if (Math.abs(wx * A[0] + wy * A[1] + wz * A[2]) > s.tx * f || Math.abs(wx * A[4] + wy * A[5] + wz * A[6]) > s.ty * f) return false;
    }
    return true;
  }

  closed(cam: THREE.PerspectiveCamera) {
    const e = cam.matrixWorld.elements, s = this.stand.eye, C = this.cells;
    const ox = s.x - e[12], oy = s.y - e[13], oz = s.z - e[14], stray = Math.hypot(ox, oy, oz);
    const [hx, hy] = half(cam);
    for (let i = 0; i < C.length; i += 5) {
      const dx = C[i], dy = C[i + 1], dz = C[i + 2], near = C[i + 4];
      const g = C[i + 3] + GUARD + stray / near;
      const ax = Math.min(hx + g, 1.57), ay = Math.min(hy + g, 1.57), cax = Math.cos(ax), sax = Math.sin(ax), cay = Math.cos(ay), say = Math.sin(ay);
      for (let k = 0; k < 2; k++) {
        const d = k ? DEEP : near, x = ox + dx * d, y = oy + dy * d, z = oz + dz * d, l = Math.hypot(x, y, z) || 1;
        const f = -(x * e[8] + y * e[9] + z * e[10]) / l;
        if (f < -Math.sin(Math.min(g, 1.5))) continue;
        if ((Math.abs(x * e[0] + y * e[1] + z * e[2]) / l) * cax - f * sax > 0) continue;
        if ((Math.abs(x * e[4] + y * e[5] + z * e[6]) / l) * cay - f * say > 0) continue;
        return false;
      }
    }
    return true;
  }
}
