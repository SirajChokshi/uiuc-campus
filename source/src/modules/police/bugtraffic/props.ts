import * as THREE from 'three/webgpu';
import { SIZE, type Prop, type PropKind } from './layout.ts';

const ORANGE = 0xff5a0a, WHITE = 0xf2f2ee, DARK = 0x1d1f24, BLUE = 0x1f4fd0, STEEL = 0x8a8f98, RED = 0xff2010, YELLOW = 0xffc400;

function part(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const geo = (g.index ? g.toNonIndexed() : g).deleteAttribute('uv');
  geo.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function merge(list: THREE.BufferGeometry[]) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const all = new Float32Array(list.reduce((n, g) => n + g.attributes.position.count * 3, 0));
    let o = 0;
    for (const g of list) { all.set(g.attributes[name].array, o); o += g.attributes.position.count * 3; }
    out.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  out.userData.shared = true;
  return out;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tube = (r0: number, r1: number, h: number, n = 12) => new THREE.CylinderGeometry(r0, r1, h, n);

function board(w: number, h: number, y: number, a: number, b: number) {
  const n = 8, out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) out.push(part(box(w / n, h, 0.05), i % 2 ? b : a, -w / 2 + ((i + 0.5) * w) / n, y));
  return out;
}

function shape(k: PropKind) {
  switch (k) {
    case 'cone': return merge([
      part(box(0.42, 0.04, 0.42), DARK, 0, 0.02),
      part(tube(0.135, 0.18, 0.3), ORANGE, 0, 0.19),
      part(tube(0.105, 0.135, 0.18), WHITE, 0, 0.43),
      part(tube(0.085, 0.105, 0.12), ORANGE, 0, 0.58),
      part(tube(0.065, 0.085, 0.12), WHITE, 0, 0.7),
      part(tube(0.04, 0.065, 0.12), ORANGE, 0, 0.82),
    ]);
    case 'drum': return merge([
      part(tube(0.36, 0.38, 0.08, 14), DARK, 0, 0.04),
      part(tube(0.26, 0.3, 0.95, 14), ORANGE, 0, 0.55),
      part(tube(0.278, 0.286, 0.16, 14), WHITE, 0, 0.72),
      part(tube(0.292, 0.3, 0.16, 14), WHITE, 0, 0.4),
      part(box(0.14, 0.14, 0.1), YELLOW, 0, 1.1),
    ]);
    case 'barrier': return merge([
      ...board(2.4, 0.26, 1.0, BLUE, WHITE),
      ...board(2.4, 0.22, 0.62, ORANGE, WHITE),
      ...[-1, 1].flatMap((s) => [
        part(box(0.07, 1.2, 0.07), STEEL, s * 0.95, 0.58, 0.2, -0.35),
        part(box(0.07, 1.2, 0.07), STEEL, s * 0.95, 0.58, -0.2, 0.35),
        part(box(0.16, 0.14, 0.1), DARK, s * 0.95, 1.2),
        part(tube(0.09, 0.09, 0.12), YELLOW, s * 0.95, 1.34, 0, Math.PI / 2),
      ]),
    ]);
    case 'flare': return merge([part(tube(0.035, 0.035, 0.4, 8), RED, 0, 0.05, 0, 0, 0, Math.PI / 2 - 0.15)]);
    default: { const never: never = k; void never; return merge([]); }
  }
}

function stripShape() {
  const out = [part(box(0.5, 0.08, 0.7), YELLOW, -0.25, 0.04), part(box(0.5, 0.08, 0.7), DARK, 0.25, 0.04)];
  for (let i = 0; i < 4; i++) for (const z of [-0.17, 0.17]) out.push(part(new THREE.ConeGeometry(0.06, 0.22, 5), 0xe0e4ea, -0.375 + i * 0.25, 0.19, z));
  return merge(out);
}

const CAP: Record<PropKind, number> = { cone: 32, drum: 6, barrier: 20, flare: 16 };


const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), ax = new THREE.Vector3();

export class Props {
  readonly group = new THREE.Group();
  readonly list: Prop[] = [];
  private meshes = new Map<PropKind, THREE.InstancedMesh>();
  private strip: THREE.InstancedMesh;
  private dirty = false;

  constructor() {
    const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
    mat.userData.weather = 'moving';
    const make = (g: THREE.BufferGeometry, n: number) => {
      const m = new THREE.InstancedMesh(g, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; m.count = 0; m.visible = false; m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    for (const k of Object.keys(CAP) as PropKind[]) this.meshes.set(k, make(shape(k), CAP[k]));
    this.strip = make(stripShape(), 12);
    this.strip.castShadow = false;
  }

  add(kind: PropKind, x: number, y: number, z: number, yaw: number, sx = 1) {
    if (this.list.filter((p) => p.kind === kind).length >= CAP[kind]) return;
    this.list.push({ kind, x, y, z, yaw, sx, hit: false, vx: 0, vy: 0, vz: 0, spin: 0, tilt: 0, ax: 1, az: 0, rest: true });
    this.dirty = true;
  }

  lay(ax0: number, az0: number, bx: number, bz: number, ground: (x: number, z: number) => number) {
    const l = Math.hypot(bx - ax0, bz - az0), n = Math.min(12, Math.max(1, Math.round(l))), yaw = Math.atan2(-(bz - az0), bx - ax0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = ax0 + (bx - ax0) * t, z = az0 + (bz - az0) * t;
      this.strip.setMatrixAt(i, m4.compose(v3.set(x, ground(x, z) + 0.02, z), q.setFromAxisAngle(up, yaw), sc.set(l / n, 1, 1.2)));
    }
    this.strip.count = n; this.strip.visible = true; this.strip.instanceMatrix.needsUpdate = true;
  }
  lift() { this.strip.count = 0; this.strip.visible = false; }

  clear() { this.list.length = 0; this.lift(); this.dirty = true; this.flush(); }

  knock(p: Prop, vx: number, vz: number, r: number) {
    const k = 1.15 - SIZE[p.kind].mass * 0.45, sp = Math.hypot(vx, vz);
    p.hit = true; p.rest = false;
    p.vx = vx * k + (r - 0.5) * 4; p.vz = vz * k + (0.5 - r) * 4; p.vy = 2 + Math.min(6, sp * 0.22) * k;
    p.spin = (6 + sp * 0.5) * k;
    const l = Math.hypot(p.vx, p.vz) || 1; p.ax = p.vz / l; p.az = -p.vx / l;
  }

  step(dt: number, ground: (x: number, z: number, y: number) => number) {
    for (const p of this.list) {
      if (p.rest) continue;
      this.dirty = true;
      p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.tilt += p.spin * dt;
      const g = ground(p.x, p.z, p.y);
      if (p.y > g) continue;
      p.y = g;
      if (p.vy < -4) { p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.5; continue; }
      p.vy = 0; p.spin = 0;
      const f = Math.exp(-dt * 6); p.vx *= f; p.vz *= f;
      const lie = Math.round((p.tilt - Math.PI / 2) / (Math.PI * 2)) * Math.PI * 2 + Math.PI / 2;
      p.tilt += (lie - p.tilt) * Math.min(1, dt * 10);
      if (Math.hypot(p.vx, p.vz) < 0.3) { p.tilt = lie; p.rest = true; }
    }
    this.flush();
  }

  private flush() {
    if (!this.dirty) return;
    this.dirty = false;
    for (const [k, m] of this.meshes) {
      let n = 0;
      const S = SIZE[k];
      for (const p of this.list) {
        if (p.kind !== k) continue;
        q.setFromAxisAngle(up, p.yaw);
        if (p.hit) q.premultiply(q2.setFromAxisAngle(ax.set(p.ax, 0, p.az), p.tilt));
        m.setMatrixAt(n++, m4.compose(v3.set(p.x, p.y + (p.hit ? S.hd * 0.8 : 0), p.z), q, sc.set(p.sx, 1, 1)));
      }
      m.count = n; m.visible = n > 0;
      if (n) m.instanceMatrix.needsUpdate = true;
    }
  }
}

export const kitFor = (scene: THREE.Object3D) => () => { const k = new Props(); scene.add(k.group); return k; };
