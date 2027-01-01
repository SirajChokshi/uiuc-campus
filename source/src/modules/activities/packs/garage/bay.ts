import * as THREE from 'three/webgpu';
import { texture, uniform, uv } from 'three/tsl';
import type { XZ } from '../../../../core/data.ts';

function atlas(color: string) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  g.fillStyle = color; g.globalAlpha = 0.08; g.fillRect(14, 14, 228, 484);
  g.globalAlpha = 1; g.strokeStyle = color; g.lineWidth = 12;
  for (const [x, sx] of [[16, 1], [240, -1]]) for (const [y, sy] of [[16, 1], [496, -1]]) { g.beginPath(); g.moveTo(x, y + sy * 110); g.lineTo(x, y); g.lineTo(x + sx * 70, y); g.stroke(); }
  g.lineWidth = 6; g.globalAlpha = 0.7;
  for (const x of [16, 240]) { g.setLineDash([24, 22]); g.beginPath(); g.moveTo(x, 150); g.lineTo(x, 362); g.stroke(); }
  g.setLineDash([]); g.globalAlpha = 0.85; g.lineWidth = 14;
  for (const y of [200, 256, 312]) { g.beginPath(); g.moveTo(78, y + 24); g.lineTo(128, y - 20); g.lineTo(178, y + 24); g.stroke(); }
  g.globalAlpha = 1;
  g.translate(384, 384);
  g.fillStyle = 'rgba(12,16,26,0.94)'; g.beginPath(); g.arc(0, 0, 112, 0, Math.PI * 2); g.fill();
  g.lineWidth = 14; g.beginPath(); g.arc(0, 0, 102, 0, Math.PI * 2); g.stroke();
  g.rotate(-Math.PI / 4); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 24;
  g.beginPath(); g.moveTo(-52, 0); g.lineTo(20, 0); g.stroke();
  g.lineWidth = 18; g.beginPath(); g.arc(38, 0, 24, Math.PI * 0.3, Math.PI * 1.7); g.stroke();
  g.setTransform(1, 0, 0, 1, 384, 128);
  g.fillStyle = 'rgba(12,16,26,0.94)'; g.beginPath(); g.arc(0, 0, 112, 0, Math.PI * 2); g.fill();
  g.strokeStyle = color; g.lineWidth = 14; g.beginPath(); g.arc(0, 0, 102, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 20;
  g.beginPath(); g.moveTo(-44, -22); g.lineTo(0, 24); g.lineTo(44, -22); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const W = 1.7, D = 3.4;

export class BayMark {
  readonly root = new THREE.Group();
  private pad: THREE.Mesh;
  private badge: THREE.Mesh;
  private pointer: THREE.Mesh;
  private fade = uniform(1);
  private key = '';
  private until = 0;

  constructor(color: string) {
    const tex = atlas(color), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const tx = texture(tex, uv());
    m.colorNode = tx.rgb; m.opacityNode = tx.a.mul(this.fade);
    const quad = (u0: number, v0: number, u1: number, v1: number, w: number, h: number, seg = 1) => {
      const geo = new THREE.PlaneGeometry(w, h, seg > 1 ? 2 : 1, seg), a = geo.attributes.uv;
      for (let i = 0; i < a.count; i++) a.setXY(i, u0 + (u1 - u0) * a.getX(i), v0 + (v1 - v0) * a.getY(i));
      const mesh = new THREE.Mesh(geo, m);
      mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.visible = false;
      this.root.add(mesh);
      return mesh;
    };
    this.pad = quad(0, 0, 0.5, 1, W * 2, D * 2, 6);
    this.badge = quad(0.5, 0, 1, 0.5, 1, 1);
    this.pointer = quad(0.5, 0.5, 1, 1, 1, 1);
    this.root.name = 'garage';
  }

  private lay(at: XZ, yaw: number, t: number, ground: (p: XZ) => number) {
    const k = `${at[0]},${at[1]}`;
    if (k === this.key && t < this.until) return;
    this.key = k; this.until = t + 3;
    const a = this.pad.geometry.attributes.position, u = this.pad.geometry.attributes.uv, fx = -Math.sin(yaw), fz = -Math.cos(yaw), y0 = ground(at);
    for (let i = 0; i < a.count; i++) {
      const s = (u.getX(i) * 2 - 0.5) * W * 2, f = (u.getY(i) - 0.5) * D * 2, x = fx * f - fz * s, z = fz * f + fx * s;
      a.setXYZ(i, x, ground([at[0] + x, at[1] + z]) - y0 + 0.08, z);
    }
    a.needsUpdate = true;
    this.pad.position.set(at[0], y0, at[1]);
  }

  hide() { this.root.visible = false; }

  show(cam: THREE.Camera, t: number, night: number, bay: { at: XZ; yaw: number; d: number; range: number } | null, car: { x: number; y: number; z: number } | null, ground: (p: XZ) => number) {
    this.root.visible = !!bay || !!car;
    const k = bay ? Math.min(1, (bay.range - bay.d) / 30) : 1;
    this.fade.value = Math.max(car ? 0.6 : 0, k) * (night > 0.5 ? 0.85 : 1);
    this.pad.visible = this.badge.visible = !!bay;
    const face = (m: THREE.Mesh, x: number, y: number, z: number) => {
      const d = Math.hypot(x - cam.position.x, z - cam.position.z);
      m.position.set(x, y + Math.sin(t * 2.4) * 0.1, z);
      m.quaternion.copy(cam.quaternion);
      m.scale.setScalar(Math.min(2.6, Math.max(0.7, d * 0.028)));
    };
    if (bay) { this.lay(bay.at, bay.yaw, t, ground); face(this.badge, bay.at[0], this.pad.position.y + 3.3, bay.at[1]); }
    this.pointer.visible = !!car;
    if (car) face(this.pointer, car.x, car.y + 3, car.z);
  }
}
