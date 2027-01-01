import * as THREE from 'three/webgpu';
import { texture, uv, vertexColor } from 'three/tsl';
import { TEAL } from './panel.ts';

const MAX = 6;
export type Badge = 0 | 1 | 2 | 3;

function atlas() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  const disc = (x: number, fill: string, ink: string) => {
    g.setTransform(1, 0, 0, 1, x, 112);
    g.fillStyle = '#0b1218'; g.beginPath(); g.arc(0, 0, 104, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(-34, 90); g.lineTo(0, 138); g.lineTo(34, 90); g.fill();
    g.fillStyle = fill; g.beginPath(); g.arc(0, 0, 92, 0, Math.PI * 2); g.fill();
    g.strokeStyle = g.fillStyle = ink; g.lineWidth = 13;
  };
  disc(128, TEAL, '#fff');
  const ring = (x: number, y: number) => { g.beginPath(); g.arc(x, y, 25, 0, Math.PI * 2); g.stroke(); };
  ring(-40, 22); ring(40, 22);
  g.beginPath(); g.moveTo(-40, 22); g.lineTo(-14, -20); g.lineTo(26, -20); g.lineTo(0, 22); g.lineTo(-14, -20);
  g.moveTo(40, 22); g.lineTo(21, -40); g.lineTo(38, -40); g.stroke();
  disc(384, '#0b1218', TEAL);
  g.lineWidth = 12; g.beginPath(); g.arc(0, 0, 84, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 20;
  g.beginPath(); g.moveTo(-22, 44); g.lineTo(-22, -42); g.lineTo(8, -42); g.arc(8, -15, 27, -Math.PI / 2, Math.PI / 2); g.lineTo(-22, 12); g.stroke();
  for (const [x, k] of [[640, -1], [896, 1]]) {
    disc(x, TEAL, '#fff'); g.scale(k, 1); g.lineWidth = 22;
    g.beginPath(); g.moveTo(-28, 48); g.lineTo(-28, 8); g.quadraticCurveTo(-28, -14, -6, -14); g.lineTo(10, -14); g.stroke();
    g.beginPath(); g.moveTo(0, -52); g.lineTo(50, -14); g.lineTo(0, 24); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Pins {
  readonly mesh: THREE.Mesh;
  private pos = new THREE.BufferAttribute(new Float32Array(MAX * 12), 3).setUsage(THREE.DynamicDrawUsage);
  private uvs = new THREE.BufferAttribute(new Float32Array(MAX * 8), 2).setUsage(THREE.DynamicDrawUsage);
  private col = new THREE.BufferAttribute(new Float32Array(MAX * 16), 4).setUsage(THREE.DynamicDrawUsage);
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private o = new THREE.Vector3();
  count = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos); geo.setAttribute('uv', this.uvs); geo.setAttribute('color', this.col);
    geo.setIndex(Array.from({ length: MAX }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => k + i * 4)).flat());
    geo.setDrawRange(0, 0);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, fog: false });
    const t = texture(atlas(), uv());
    m.colorNode = t.rgb; m.opacityNode = t.a.mul(vertexColor().a);
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = 'veo_pins'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.visible = false;
  }

  begin(cam: THREE.Camera) {
    this.count = 0;
    this.o.copy(cam.position);
    this.mesh.position.copy(this.o);
    this.right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
  }

  add(x: number, y: number, z: number, size: number, alpha: number, badge: Badge = 0) {
    if (this.count >= MAX || alpha <= 0.01) return;
    const n = this.count++, u = badge * 0.25, r = this.right, v = this.up;
    for (let i = 0; i < 4; i++) {
      const a = i === 1 || i === 2 ? 1 : 0, b = i >= 2 ? 1 : 0, s = (a - 0.5) * size, t = b * size, k = n * 4 + i;
      this.pos.setXYZ(k, x - this.o.x + r.x * s + v.x * t, y - this.o.y + r.y * s + v.y * t, z - this.o.z + r.z * s + v.z * t);
      this.uvs.setXY(k, u + a * 0.25, b);
      this.col.setXYZW(k, 1, 1, 1, alpha);
    }
  }

  end() {
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.mesh.geometry.setDrawRange(0, this.count * 6);
    this.pos.needsUpdate = this.uvs.needsUpdate = this.col.needsUpdate = true;
  }
}
