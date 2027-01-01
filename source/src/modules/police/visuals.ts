import * as THREE from 'three/webgpu';

function glowTexture() {
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.hypot((i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5) * 2;
    const a = Math.max(0, 1 - r), v = Math.round(Math.min(1, a * a * a * 0.9 + Math.max(0, 1 - r * 5)) * 255);
    d.set([v, v, v, 255], (j * n + i) * 4);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function strobe(t: number, side: number, id = 0) {
  const p = (t * 1.6 + id * 0.37) % 1;
  return (p * 8) % 1 < 0.65 && (p < 0.5 ? 0 : 1) === side ? 1 : 0;
}

const m4 = new THREE.Matrix4(), one = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color(), flat = new THREE.Quaternion();

export class Glows {
  readonly group = new THREE.Group();
  private halo: THREE.InstancedMesh;
  private pool: THREE.InstancedMesh;
  private nh = 0;
  private np = 0;
  private max: number;
  gain = 1;

  constructor(max = 48) {
    this.max = max;
    const mat = new THREE.MeshBasicNodeMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const make = (geo: THREE.BufferGeometry) => {
      const mesh = new THREE.InstancedMesh(geo, mat, max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, col.setRGB(1, 1, 1));
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      return mesh;
    };
    this.halo = make(new THREE.PlaneGeometry(1, 1));
    this.pool = make(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  }

  begin() { this.nh = this.np = 0; }

  addHalo(cam: THREE.Camera, x: number, y: number, z: number, size: number, r: number, g: number, b: number, k: number) {
    if (this.nh >= this.max || k <= 0) return;
    pos.set(cam.position.x - x, cam.position.y - y, cam.position.z - z);
    const l = pos.length() || 1, s = size * Math.max(1, l / 50);
    pos.multiplyScalar(Math.min(1.3, l * 0.3) / l);
    pos.set(x + pos.x, y + pos.y, z + pos.z);
    this.halo.setMatrixAt(this.nh, m4.compose(pos, cam.quaternion, one.set(s, s, s)));
    this.halo.setColorAt(this.nh++, col.setRGB(r, g, b).multiplyScalar(k * this.gain));
  }

  addPool(x: number, y: number, z: number, size: number, r: number, g: number, b: number, k: number) {
    if (this.np >= this.max || k <= 0) return;
    this.pool.setMatrixAt(this.np, m4.compose(pos.set(x, y + 0.15, z), flat, one.set(size, 1, size)));
    this.pool.setColorAt(this.np++, col.setRGB(r, g, b).multiplyScalar(k * this.gain));
  }

  end() {
    for (const [mesh, n] of [[this.halo, this.nh], [this.pool, this.np]] as const) {
      mesh.count = n; mesh.visible = n > 0;
      if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
    }
  }
}
