import * as THREE from 'three/webgpu';

export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  get empty() { return !this.idx.length; }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v);
  }

  quad(o: number[], a: number[], b: number[], [u0, v0, u1, v1]: [number, number, number, number]) {
    let nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[0] * b[1] - a[1] * b[0];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.pos.length / 3;
    this.vert(o[0], o[1], o[2], nx, ny, nz, u0, v0);
    this.vert(o[0] + a[0], o[1] + a[1], o[2] + a[2], nx, ny, nz, u1, v0);
    this.vert(o[0] + a[0] + b[0], o[1] + a[1] + b[1], o[2] + a[2] + b[2], nx, ny, nz, u1, v1);
    this.vert(o[0] + b[0], o[1] + b[1], o[2] + b[2], nx, ny, nz, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
