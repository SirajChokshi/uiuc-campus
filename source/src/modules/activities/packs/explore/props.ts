import * as THREE from 'three/webgpu';
import { attribute, float, length, max as most, mix, pow, smoothstep, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type V = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
const WOOD = 0x6b4a2f, DARKWOOD = 0x4a3222, IRON = 0x24272b, BRASS = 0xc59a45, ORANGE = 0xf2600c, CREAM = 0xf1e6cc;

class Parts {
  private list: THREE.BufferGeometry[] = [];
  seg: number;
  constructor(seg: number) { this.seg = seg; }
  add(g: THREE.BufferGeometry, color: number, jitter = 0) {
    g.deleteAttribute('uv');
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const c = new THREE.Color(color), pos = g.attributes.position, n = pos.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = jitter ? 1 + (Math.sin(pos.getX(i) * 31 + pos.getY(i) * 17 + pos.getZ(i) * 23) * jitter) : 1;
      a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.list.push(g);
    return this;
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), c); }
  rod(c: number, a: V, b: V, r: number, r2 = r) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length();
    const g = new THREE.CylinderGeometry(r2, r, l, Math.max(5, this.seg >> 1));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    A.add(B).multiplyScalar(0.5);
    return this.add(g.translate(A.x, A.y, A.z), c);
  }
  lathe(c: number, prof: [number, number][], at: V = [0, 0, 0]) { return this.add(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), this.seg * 2).translate(...at), c); }
  ball(c: number, at: V, r: number, s: V = [1, 1, 1], jitter = 0) { return this.add(new THREE.SphereGeometry(r, this.seg, Math.max(5, this.seg - 4)).scale(...s).translate(...at), c, jitter); }
  ring(c: number, at: V, R: number, r: number, upright = false) { const g = new THREE.TorusGeometry(R, r, 6, this.seg * 2); if (!upright) g.rotateX(Math.PI / 2); return this.add(g.translate(...at), c); }
  tri(c: number, a: V, b: V, d: V) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...d], 3));
    g.computeVertexNormals();
    return this.add(g, c);
  }
  geo() { const g = mergeGeometries(this.list, false)!; for (const q of this.list) q.dispose(); return g; }
}

function lanternBody(p: Parts, y: number, k = 1, at: [number, number] = [0, 0]) {
  const o: V = [at[0], y, at[1]], s = (pts: [number, number][]) => pts.map(([r, h]): [number, number] => [r * k, h * k]);
  p.lathe(IRON, s([[0, 0], [0.11, 0], [0.12, 0.03], [0.09, 0.06], [0.09, 0.08], [0, 0.08]]), o);
  p.lathe(IRON, s([[0, 0.3], [0.12, 0.29], [0.12, 0.31], [0.05, 0.38], [0.04, 0.42], [0, 0.43]]), o);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, x = Math.cos(a) * 0.095 * k, z = Math.sin(a) * 0.095 * k; p.rod(IRON, [o[0] + x, y + 0.07 * k, o[2] + z], [o[0] + x, y + 0.3 * k, o[2] + z], 0.008 * k); }
  p.ring(BRASS, [o[0], y + 0.49 * k, o[2]], 0.07 * k, 0.008 * k, true);
}
const glass = (r: number, h: number, y: number, at: [number, number] = [0, 0]) => new THREE.CylinderGeometry(r * 0.85, r, h, 16).translate(at[0], y, at[1]);

export type PropKind = 'lectern' | 'control' | 'tripod' | 'chest' | 'lid' | 'mound' | 'hole' | 'post' | 'hand' | 'shrine' | 'pennant';
export class Glow {
  private max: number; private n = 0;
  private pos: Float32Array; private col: Float32Array;
  private g = new THREE.BufferGeometry();
  mesh: THREE.Mesh;
  private r = new THREE.Vector3(); private u = new THREE.Vector3(); private c = new THREE.Color();
  constructor(max = 240) {
    this.max = max;
    this.pos = new Float32Array(max * 12); this.col = new Float32Array(max * 16);
    const uvs = new Float32Array(max * 8), idx = new Uint16Array(max * 6);
    for (let i = 0; i < max; i++) { uvs.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8); const b = i * 4; idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6); }
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute('tint', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    const t = attribute<'vec4'>('tint', 'vec4'), d = length(uv().sub(0.5).mul(2));
    const halo = pow(most(float(1).sub(d), 0), 2.6), core = smoothstep(0.22, 0.0, d);
    m.colorNode = mix(t.rgb, vec3(1, 0.95, 0.85), core.mul(0.6)).mul(halo.mul(1.4).add(core.mul(2.2))).mul(t.a);
    this.mesh = new THREE.Mesh(this.g, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 11; this.mesh.visible = false;
  }
  begin(cam: THREE.Camera) { this.n = 0; this.r.setFromMatrixColumn(cam.matrixWorld, 0); this.u.setFromMatrixColumn(cam.matrixWorld, 1); }
  add(x: number, y: number, z: number, h: number, color: number | string, a = 1, flat = false) {
    if (this.n >= this.max || a <= 0.01) return;
    const i = this.n++, c = this.c.set(color), r = this.r, u = this.u;
    const rx = flat ? 1 : r.x, ry = flat ? 0 : r.y, rz = flat ? 0 : r.z, ux = flat ? 0 : u.x, uy = flat ? 0 : u.y, uz = flat ? 1 : u.z;
    for (let k = 0; k < 4; k++) {
      const sx = (k === 1 || k === 2 ? 1 : -1) * h, sy = (k > 1 ? 1 : -1) * h, o = i * 12 + k * 3, q = i * 16 + k * 4;
      this.pos[o] = x + rx * sx + ux * sy; this.pos[o + 1] = y + ry * sx + uy * sy; this.pos[o + 2] = z + rz * sx + uz * sy;
      this.col[q] = c.r; this.col[q + 1] = c.g; this.col[q + 2] = c.b; this.col[q + 3] = a;
    }
  }
  end() {
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.g.setDrawRange(0, this.n * 6);
    this.g.attributes.position.needsUpdate = true; this.g.attributes.tint.needsUpdate = true;
  }
  dispose() { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

export interface Prop { o: THREE.Group; lamp?: THREE.MeshStandardNodeMaterial; mesh: THREE.Mesh }

export class Props {
  root = new THREE.Group();
  glow: Glow;
  private fine: boolean;
  private paint: THREE.MeshStandardNodeMaterial;
  private shapes = new Map<PropKind, { body: THREE.BufferGeometry; glass?: THREE.BufferGeometry }>();
  private owned: { dispose(): void }[] = [];
  constructor(quality: string) {
    this.fine = quality !== 'low';
    this.root.name = 'explore-props';
    this.paint = this.keep(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12, side: THREE.DoubleSide }));
    this.glow = this.keep(new Glow(this.fine ? 320 : 160));
    this.root.add(this.glow.mesh);
  }
  private keep<T extends { dispose(): void }>(o: T) { this.owned.push(o); return o; }

  private shape(kind: PropKind) {
    let s = this.shapes.get(kind);
    if (s) return s;
    const p = new Parts(this.fine ? 12 : 8);
    let g: THREE.BufferGeometry | undefined;
    switch (kind) {
      case 'lectern':
        p.lathe(IRON, [[0, 0], [0.26, 0], [0.24, 0.04], [0.06, 0.1], [0.04, 1.0], [0, 1.0]]);
        p.add(new THREE.BoxGeometry(0.62, 0.04, 0.44).rotateX(0.5).translate(0, 1.06, 0), WOOD);
        p.add(new THREE.BoxGeometry(0.36, 0.015, 0.25).rotateX(0.5).translate(0, 1.095, 0.012), CREAM);
        p.add(new THREE.CylinderGeometry(0.04, 0.04, 0.015, 14).rotateX(0.5).translate(0, 1.11, 0.02), 0xb3261e);
        p.rod(BRASS, [0.3, 1.0, -0.16], [0.3, 2.0, -0.16], 0.014);
        p.tri(0xc9a227, [0.3, 2.0, -0.16], [0.3, 1.68, -0.16], [0.72, 1.84, -0.16]);
        break;
      case 'pennant':
        p.rod(WOOD, [0, 0, 0], [0, 2.6, 0], 0.022);
        p.tri(ORANGE, [0, 2.6, 0], [0, 2.15, 0], [0.7, 2.38, 0]);
        p.ball(BRASS, [0, 2.63, 0], 0.045);
        break;
      case 'control': {
        p.rod(0x8a8f96, [0, 0, 0], [0, 1.35, 0], 0.025);
        const R = 0.27, y0 = 0.78, y1 = 1.22;
        for (let i = 0; i < 3; i++) {
          const a = i * 2.094, b = a + 2.094, A: V = [Math.cos(a) * R, y0, Math.sin(a) * R], B: V = [Math.cos(b) * R, y0, Math.sin(b) * R];
          const C: V = [B[0], y1, B[2]], D: V = [A[0], y1, A[2]];
          p.tri(0xf4f4f0, A, C, D).tri(ORANGE, A, B, C);
        }
        p.box(0x1c3f7a, 0, 1.36, 0, 0.14, 0.06, 0.18).box(0xd9dde2, 0, 1.395, 0, 0.1, 0.012, 0.12);
        break;
      }
      case 'tripod':
        for (let i = 0; i < 3; i++) { const a = i * 2.094; p.rod(0xd9a521, [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5], [Math.cos(a) * 0.08, 1.3, Math.sin(a) * 0.08], 0.028, 0.022); p.rod(IRON, [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5], [Math.cos(a) * 0.46, 0.12, Math.sin(a) * 0.46], 0.034); }
        p.lathe(IRON, [[0, 1.28], [0.12, 1.28], [0.12, 1.34], [0.06, 1.38], [0, 1.38]]);
        p.box(0x3d7f5a, 0, 1.5, 0, 0.2, 0.24, 0.2).rod(IRON, [0, 1.52, -0.1], [0, 1.52, -0.26], 0.06);
        p.rod(0xbfc4ca, [0.08, 1.6, 0.06], [0.08, 2.3, 0.06], 0.008);
        g = new THREE.SphereGeometry(0.05, 10, 8).translate(0.08, 2.33, 0.06);
        break;
      case 'chest':
        p.box(WOOD, 0, 0.22, 0, 0.9, 0.44, 0.56);
        for (const x of [-0.3, 0.3]) p.box(IRON, x, 0.22, 0, 0.08, 0.46, 0.58);
        p.box(BRASS, 0, 0.36, 0.295, 0.14, 0.14, 0.03).box(0xe9b949, 0, 0.43, 0, 0.8, 0.06, 0.46);
        for (let i = 0; i < 9; i++) p.ball(0xf0c04a, [Math.sin(i * 2.4) * 0.3, 0.46, Math.cos(i * 1.7) * 0.15], 0.09, [1, 0.5, 1]);
        break;
      case 'lid':
        p.add(new THREE.CylinderGeometry(0.28, 0.28, 0.9, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.7, 1).translate(0, 0, 0.28), DARKWOOD);
        for (const x of [-0.3, 0.3]) p.add(new THREE.CylinderGeometry(0.292, 0.292, 0.08, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.72, 1).translate(x, 0, 0.28), IRON);
        break;
      case 'mound':
        p.ball(0x5a4330, [0, -0.06, 0], 0.55, [1.1, 0.35, 0.9], 0.25).ball(0x4b3828, [0.35, -0.03, 0.2], 0.28, [1, 0.5, 1], 0.25);
        p.rod(0xd8402a, [-0.32, 0.17, -0.32], [0.32, 0.17, 0.32], 0.045).rod(0xd8402a, [0.32, 0.17, -0.32], [-0.32, 0.17, 0.32], 0.045);
        break;
      case 'hole':
        p.add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 18).translate(0, 0.03, 0), 0x1d150f);
        p.add(new THREE.TorusGeometry(0.45, 0.11, 8, 18).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, 0.04, 0), 0x5c4632, 0.3);
        p.ball(0x5c4632, [0.8, 0, 0.15], 0.38, [1, 0.55, 1], 0.3);
        break;
      case 'post':
        p.lathe(0x77736b, [[0, 0], [0.24, 0], [0.22, 0.14], [0.1, 0.2], [0, 0.2]]);
        p.rod(IRON, [0, 0.1, 0], [0, 2.05, 0], 0.035, 0.028);
        p.rod(IRON, [0, 2.02, 0], [0.42, 2.02, 0], 0.022).rod(IRON, [0, 1.72, 0], [0.26, 2.02, 0], 0.014);
        lanternBody(p, 1.32, 1.25, [0.38, 0]);
        g = glass(0.1, 0.27, 1.32 + 0.23, [0.38, 0]);
        break;
      case 'hand':
        lanternBody(p, 0, 0.62);
        g = glass(0.048, 0.13, 0.115);
        break;
      case 'shrine':
        p.lathe(0x8a857a, [[0, 0], [0.7, 0], [0.66, 0.18], [0.4, 0.24], [0.3, 0.9], [0.5, 1.0], [0.5, 1.1], [0, 1.1]]);
        lanternBody(p, 1.1, 3.2);
        g = glass(0.25, 0.68, 1.1 + 0.59);
        break;
      default: { const never: never = kind; void never; }
    }
    s = { body: this.keep(p.geo()), glass: g && this.keep(g) };
    this.shapes.set(kind, s);
    return s;
  }

  make(kind: PropKind, at = { x: 0, y: 0, z: 0 }, yaw = 0, color = 0xffb35c): Prop {
    const s = this.shape(kind), o = new THREE.Group(), mesh = new THREE.Mesh(s.body, this.paint);
    mesh.castShadow = this.fine; mesh.receiveShadow = true;
    o.add(mesh); o.position.set(at.x, at.y, at.z); o.rotation.y = yaw;
    this.root.add(o);
    if (!s.glass) return { o, mesh };
    const lamp = this.keep(new THREE.MeshStandardNodeMaterial({ color: 0x55504a, emissive: color, emissiveIntensity: 0, roughness: 0.3 }));
    lamp.userData.weather = false;
    o.add(new THREE.Mesh(s.glass, lamp));
    return { o, mesh, lamp };
  }
  dispose() { this.root.removeFromParent(); this.root.clear(); for (const o of this.owned) o.dispose(); this.owned = []; }
}
