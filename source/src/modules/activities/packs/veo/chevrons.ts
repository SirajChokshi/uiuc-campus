import * as THREE from 'three/webgpu';
import { texture, uv, vertexColor } from 'three/tsl';
import type { XZ } from '../../../../core/data.ts';
import type { Path } from '../../graph.ts';
import { TEAL } from './panel.ts';

const MAX = 14, GAP = 4.5, LIFT = 0.2;

function sprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round'; g.lineCap = 'butt';
  g.beginPath(); g.moveTo(22, 88); g.lineTo(64, 44); g.lineTo(106, 88);
  g.strokeStyle = 'rgba(6,40,40,0.85)'; g.lineWidth = 38; g.stroke();
  g.strokeStyle = TEAL; g.lineWidth = 28; g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Chevrons {
  readonly mesh: THREE.Mesh;
  private pos = new THREE.BufferAttribute(new Float32Array(MAX * 12), 3).setUsage(THREE.DynamicDrawUsage);
  private col = new THREE.BufferAttribute(new Float32Array(MAX * 16), 4).setUsage(THREE.DynamicDrawUsage);
  private spots = new Map<number, [number, number, number]>();
  private lane: (p: XZ, fx: number, fz: number) => number;
  private on?: Path;
  private clearAt = 0;
  private fade = 0;
  private last?: { path: Path; s: number };
  private o: XZ = [0, 0];

  constructor(lane: (p: XZ, fx: number, fz: number) => number) {
    this.lane = lane;
    const geo = new THREE.BufferGeometry(), u: number[] = [], idx: number[] = [];
    for (let i = 0; i < MAX; i++) { u.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
    geo.setAttribute('position', this.pos); geo.setAttribute('color', this.col); geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    geo.setIndex(idx); geo.setDrawRange(0, 0);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const t = texture(sprite(), uv());
    m.colorNode = t.rgb; m.opacityNode = t.a.mul(vertexColor().a);
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = 'veo_chevrons'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 11; this.mesh.visible = false;
  }

  private offs = new Map<number, number>();
  private along(path: Path, k: number) {
    const a = path.sample(k * GAP - 1.5).at, b = path.sample(k * GAP + 1.5).at, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  private offset(path: Path, k: number) {
    const raw = (j: number) => {
      let o = this.offs.get(j);
      if (o === undefined) { const [fx, fz] = this.along(path, j); this.offs.set(j, (o = this.lane(path.sample(j * GAP).at, fx, fz))); }
      return o;
    };
    const filled = (j: number) => raw(j) || Math.min(raw(j - 1) || raw(j - 2), raw(j + 1) || raw(j + 2));
    return (filled(k - 1) + 2 * filled(k) + filled(k + 1)) / 4;
  }

  show(r: { path: Path; s: number } | null, t: number, dt: number, ground: (p: XZ) => number) {
    if (r) this.last = r;
    this.fade = Math.max(0, Math.min(1, this.fade + (r ? 3 : -4) * dt));
    const q = this.last;
    this.mesh.visible = !!q && this.fade > 0;
    if (!q || !this.mesh.visible) return;
    const { path, s } = q;
    if (path !== this.on || t > this.clearAt) { this.spots.clear(); this.offs.clear(); this.on = path; this.clearAt = t + 5; this.o = path.sample(s).at; }
    this.mesh.position.set(this.o[0], 0, this.o[1]);
    let n = 0;
    for (let k = Math.ceil((s + 4) / GAP); n < MAX && k * GAP < path.length; k++) {
      const d = k * GAP - s, [fx, fz] = this.along(path, k);
      let c = this.spots.get(k);
      if (!c) {
        const m = path.sample(k * GAP).at, o = this.offset(path, k), q: XZ = [m[0] - fz * o, m[1] + fx * o];
        this.spots.set(k, (c = [q[0], ground(q) + LIFT, q[1]]));
      }
      const wave = 0.8 + 0.2 * Math.sin(k * 0.8 - t * 6);
      const alpha = this.fade * wave * Math.min(1, (d - 4) / 5, (MAX * GAP + 4 - d) / 14);
      for (let i = 0; i < 4; i++) {
        const side = (i === 1 || i === 2 ? 0.5 : -0.5) * (2.3 + d * 0.02), fwd = (i >= 2 ? 0.5 : -0.5) * (4 + d * 0.06), v = n * 4 + i;
        this.pos.setXYZ(v, c[0] - this.o[0] + fx * fwd - fz * side, c[1], c[2] - this.o[1] + fz * fwd + fx * side);
        this.col.setXYZW(v, 1, 1, 1, Math.max(0, alpha));
      }
      n++;
    }
    this.mesh.geometry.setDrawRange(0, n * 6);
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }
}
