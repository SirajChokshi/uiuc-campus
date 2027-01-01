import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALLOONS } from './rules.ts';

type V = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
const KRAFT = 0xb98a55, TAPE = 0xd9bd8c, NAVY = 0x1c3358, ORANGE = 0xe8550a, STEEL = 0x8d949c, DARK = 0x24272c, CREAM = 0xeeeae0;

class Parts {
  list: THREE.BufferGeometry[] = [];
  seg: number;
  constructor(seg: number) { this.seg = seg; }
  within(x: number, y: number, z: number, yaw: number, build: () => void) {
    const n = this.list.length;
    build();
    for (const g of this.list.slice(n)) g.rotateY(yaw).translate(x, y, z);
  }
  add(src: THREE.BufferGeometry, color: number) {
    const g = src;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.list.push(g);
    return this;
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), c); }
  soft(c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03) {
    r = Math.min(r, w / 3, h / 3, d / 3);
    const a = w / 2 - r, b = h / 2 - r, q = r * 0.5, s = new THREE.Shape();
    s.moveTo(-a, -b - q); s.absarc(a, -b, q, -Math.PI / 2, 0); s.absarc(a, b, q, 0, Math.PI / 2); s.absarc(-a, b, q, Math.PI / 2, Math.PI); s.absarc(-a, -b, q, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: q, bevelThickness: r, bevelSegments: this.seg > 8 ? 2 : 1, curveSegments: 3 });
    return this.add(g.translate(x, y, z - d / 2 + r), c);
  }
  rod(c: number, A: V, B: V, r: number, r2 = r, seg = this.seg) {
    const a = new THREE.Vector3(...A), b = new THREE.Vector3(...B), d = b.clone().sub(a), l = d.length();
    const g = new THREE.CylinderGeometry(r2, r, l, seg, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    a.add(b).multiplyScalar(0.5);
    return this.add(g.translate(a.x, a.y, a.z), c);
  }
  cyl(c: number, x: number, y: number, z: number, r: number, h: number, top = r) { return this.rod(c, [x, y, z], [x, y + h, z], r, top); }
  ball(c: number, x: number, y: number, z: number, r: number, sx = 1, sy = 1, sz = 1) { return this.add(new THREE.SphereGeometry(r, this.seg + 4, Math.max(6, this.seg - 2)).scale(sx, sy, sz).translate(x, y, z), c); }
  puffy(c: number, s: THREE.Shape, x: number, y: number, z: number, k: number) {
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.02 * k, bevelEnabled: true, bevelSize: 0.05 * k, bevelThickness: 0.09 * k, bevelSegments: 3, curveSegments: 8 });
    return this.add(g.scale(k, k, 1).translate(x, y, z), c);
  }
}

export class Props {
  root = new THREE.Group();
  fine: boolean;
  private matte: THREE.Material; private gloss: THREE.Material;
  private cache = new Map<string, THREE.BufferGeometry>();
  private owned: { dispose(): void }[] = [];
  constructor(quality: string) {
    this.fine = quality !== 'low';
    this.root.name = 'errands';
    this.matte = this.keep(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }));
    this.gloss = this.keep(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05 }));
  }
  keep<T extends { dispose(): void }>(o: T) { this.owned.push(o); return o; }
  make(key: string, build: (p: Parts) => void, shiny = false) {
    let g = this.cache.get(key);
    if (!g) {
      const p = new Parts(this.fine ? 14 : 8);
      build(p);
      g = this.keep(mergeGeometries(p.list, false));
      for (const q of p.list) q.dispose();
      g.name = key;
      this.cache.set(key, g);
    }
    const m = new THREE.Mesh(g, shiny ? this.gloss : this.matte);
    m.castShadow = this.fine; m.receiveShadow = true;
    this.root.add(m);
    return m;
  }
  dispose() { this.root.removeFromParent(); for (const o of this.owned) o.dispose(); this.owned = []; this.cache.clear(); }

  parcel() { return this.make('parcel', (p) => parcel(p, 0, 0, 0, 0.36, 0.24, 0.28, ORANGE)); }
  book(i: number) {
    const c = [0xa8322d, 0x2d6a4f, 0xd08a1e, 0x5b3f8c][i % 4];
    return this.make(`book${i % 4}`, (p) => { book(p, 0, 0, 0, c, 1.6); book(p, 0.03, 0.08, 0.01, 0x27466e, 1.4, 0.4); });
  }
  drink(i: number) { return this.make(`drink${i % 4}`, (p) => cup(p, 0, 0, 0, DRINKS[i % 4], 1.5), true); }

  mailCart() {
    return this.make('mailcart', (p) => {
      p.box(NAVY, 0, 0.2, 0, 1.1, 0.05, 0.62); p.box(STEEL, 0, 0.62, 0, 1.1, 0.03, 0.62);
      for (const x of [-0.53, 0.53]) for (const z of [-0.29, 0.29]) { p.rod(STEEL, [x, 0.15, z], [x, 1.0, z], 0.018); p.rod(DARK, [x * 0.9 - 0.03, 0.09, z * 0.9], [x * 0.9 + 0.03, 0.09, z * 0.9], 0.09); }
      p.rod(DARK, [0.53, 1, -0.29], [0.53, 1, 0.29], 0.022);
      p.soft(0xe7e3d8, 0, 0.4, 0, 0.98, 0.34, 0.52); p.box(ORANGE, 0, 0.42, 0, 0.99, 0.08, 0.53);
      parcel(p, -0.27, 0.635, -0.05, 0.42, 0.28, 0.36, ORANGE); parcel(p, 0.2, 0.635, 0.05, 0.36, 0.22, 0.3, 0x2f7fd8); parcel(p, -0.25, 0.915, -0.05, 0.26, 0.18, 0.22, 0x2f7fd8, 0.3);
      p.box(0x2850c8, 0.22, 0.875, 0.05, 0.26, 0.04, 0.2, -0.2);
    });
  }
  satchel(left: number) {
    return this.make(`satchel${left}`, (p) => {
      p.soft(0x27466e, 0, 0, 0, 0.4, 0.36, 0.24, 0.04);
      p.box(ORANGE, 0, -0.08, 0.122, 0.34, 0.05, 0.01); p.box(CREAM, 0, 0.01, 0.122, 0.34, 0.02, 0.01);
      p.box(0x1a3050, 0, 0.182, 0, 0.34, 0.01, 0.18);
      for (const s of [-1, 1]) p.box(DARK, s * 0.12, 0.02, -0.13, 0.05, 0.3, 0.03);
      for (let i = 0; i < Math.min(left, 4); i++) parcel(p, -0.12 + i * 0.08, 0.16, 0, 0.065, 0.09 + (i % 2) * 0.04, 0.14, i % 2 ? 0x2f7fd8 : ORANGE);
    });
  }
  table() {
    return this.make('table', (p) => {
      p.soft(CREAM, 0, 0.76, 0, 1.7, 0.05, 0.75, 0.015);
      for (const x of [-0.72, 0.72]) for (const z of [-0.3, 0.3]) p.rod(STEEL, [x, 0, z], [x, 0.74, z], 0.018);
      for (const z of [-0.38, 0.38]) for (let i = 0; i < 12; i++) p.box(BALLOONS[i % 4].hex, -0.78 + i * 0.142, 0.66, z, 0.142, 0.18 - (i % 2) * 0.03, 0.01);
      p.box(0xc9a77c, -0.35, 0.8, 0, 0.62, 0.03, 0.4);
      for (let i = 0; i < 6; i++) cup(p, -0.55 + (i % 3) * 0.2, 0.815, i < 3 ? -0.09 : 0.09, DRINKS[i % 4], 1.3);
      p.soft(0xe88fb0, 0.42, 0.9, 0, 0.4, 0.24, 0.4, 0.02); p.box(CREAM, 0.42, 0.9, 0, 0.41, 0.245, 0.06);
      p.cyl(DARK, 0.78, 0, 0.3, 0.08, 0.15); p.cyl(CREAM, 0.78, 0.1, 0.3, 0.008, 1.9);
      BALLOONS.forEach((b, i) => balloon(p, i, 0.78 + (i % 2 ? 0.25 : -0.25), 2.15 + (i >> 1) * 0.4, 0.3 + (i % 2) * 0.1, b.hex, 0.8));
    });
  }
  dressing(rugs: { at: V; yaw: number }[], posts: V[]) {
    const m = this.make('dressing', (p) => {
      rugs.forEach(({ at, yaw }, i) => p.within(at[0], at[1], at[2], yaw, () => {
        const c = [0x9c3d54, 0x3f6f8f, 0x5d7f4a][i % 3];
        p.box(c, 0, 0.03, -0.25, 1.5, 0.04, 1.6);
        for (const k of [-0.5, 0, 0.5]) { p.box(CREAM, k, 0.052, -0.25, 0.08, 0.006, 1.6); p.box(CREAM, 0, 0.053, -0.25 + k, 1.5, 0.006, 0.08); }
      }));
      for (const [x, y, z] of posts) { p.cyl(0x8a6a4a, x, y - 0.2, z, 0.05, 3.5); p.ball(CREAM, x, y + 3.32, z, 0.08); p.cyl(DARK, x, y - 0.05, z, 0.22, 0.2, 0.16); }
      for (let i = 1; i < posts.length; i++) {
        const [ax, ay, az] = posts[i - 1], [bx, by, bz] = posts[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(4, Math.round(len / 0.9)), yaw = -Math.atan2(bz - az, bx - ax);
        const on = (t: number): V => [ax + (bx - ax) * t, ay + (by - ay) * t + 3.2 - Math.sin(t * Math.PI) * 0.55, az + (bz - az) * t];
        for (let k = 0; k < n; k++) {
          p.rod(CREAM, on(k / n), on((k + 1) / n), 0.012, 0.012, 3);
          const flag = new THREE.ConeGeometry(0.26, 0.5, 3).rotateX(Math.PI).scale(1, 1, 0.08).rotateY(yaw);
          const [x, y, z] = on((k + 0.5) / n);
          p.add(flag.translate(x, y - 0.25, z), BUNTING[k % BUNTING.length]);
        }
      }
    });
    m.castShadow = false;
    return m;
  }
  balloon(i: number) {
    return this.make(`balloon${i}`, (p) => {
      p.rod(0xf2f2f2, [0, -0.6, 0], [0, 1.0, 0], 0.008, 0.008, 4);
      balloon(p, i, 0, 1.3, 0, BALLOONS[i].hex, 1.25);
    }, true);
  }

  rover() {
    const g = new THREE.Group();
    const body = this.make('rover', (p) => {
      p.soft(0x2c3036, 0, 0.2, 0, 0.56, 0.14, 0.92, 0.04);
      p.soft(0xe9e6dc, 0, 0.46, 0, 0.64, 0.44, 0.9, 0.08);
      p.soft(ORANGE, 0, 0.4, 0, 0.655, 0.09, 0.7, 0.02);
      p.soft(0x15181c, 0, 0.55, -0.45, 0.48, 0.16, 0.04, 0.03);
      p.soft(0x34507a, 0, 0.71, 0.02, 0.56, 0.08, 0.7, 0.02);
      for (const s of [-1, 1]) { p.box(0x34507a, s * 0.27, 0.8, 0.02, 0.025, 0.16, 0.7); p.box(0x34507a, 0, 0.8, 0.02 + s * 0.34, 0.56, 0.16, 0.025); }
      [0xa8322d, 0x2d6a4f, 0xd08a1e, 0x5b3f8c, 0x27466e, 0xc9c1a5, 0x7a3b2e].forEach((c, i) => p.box(c, 0, 0.87, -0.24 + i * 0.085, 0.36, 0.24 - (i % 3) * 0.03, 0.07));
      p.cyl(0xf2c230, 0, 0.67, 0.41, 0.07, 0.05); p.ball(0xe01010, 0, 0.73, 0.41, 0.055, 1, 0.7, 1);
      p.rod(DARK, [0.26, 0.65, 0.36], [0.26, 1.75, 0.36], 0.01, 0.01, 5);
      p.box(ORANGE, 0.26, 1.65, 0.52, 0.012, 0.18, 0.32);
      for (const s of [-1, 1]) for (const z of [-0.34, 0, 0.34]) {
        p.rod(0x18191c, [s * 0.31, 0.13, z], [s * 0.4, 0.13, z], 0.13); p.rod(0xbfc4ca, [s * 0.4, 0.13, z], [s * 0.41, 0.13, z], 0.07);
      }
    }, true);
    const eye = this.keep(new THREE.MeshBasicNodeMaterial({ color: 0x7fe7ff }));
    const eyes = new THREE.Mesh(this.keep(mergeGeometries([-0.11, 0.11].map((x) => new THREE.BoxGeometry(0.07, 0.07, 0.02).translate(x, 0.55, -0.472)))), eye);
    g.add(body, eyes); this.root.add(g);
    return { g, eye };
  }
}

const BUNTING = [0xf4f1e8, 0xff8fc7, 0xe8550a, 0x1f3c88];
const DRINKS = [0xff7f9c, 0x8fd16a, 0xffb347, 0x9b7be0];

function parcel(p: Parts, x: number, y: number, z: number, w: number, h: number, d: number, mark: number, ry = 0) {
  p.box(KRAFT, x, y + h / 2, z, w, h, d, ry);
  p.box(TAPE, x, y + h, z, w * 0.22, 0.008, d + 0.006, ry);
  p.box(mark, x + Math.cos(ry) * w * 0.28, y + h + 0.002, z - Math.sin(ry) * w * 0.28, w * 0.26, 0.008, d * 0.4, ry);
}
function book(p: Parts, x: number, y: number, z: number, c: number, k: number, ry = 0) {
  const w = 0.24 * k, h = 0.05 * k, d = 0.18 * k;
  p.box(c, x, y + h * 0.1, z, w, h * 0.2, d, ry); p.box(c, x, y + h * 0.9, z, w, h * 0.2, d, ry);
  p.box(0xefe6cf, x, y + h / 2, z, w * 0.95, h * 0.62, d * 0.93, ry);
  p.box(c, x + Math.sin(ry) * d * 0.47, y + h / 2, z + Math.cos(ry) * d * 0.47, w, h, d * 0.07, ry);
}
function cup(p: Parts, x: number, y: number, z: number, c: number, k: number) {
  p.cyl(c, x, y, z, 0.035 * k, 0.14 * k, 0.05 * k); p.cyl(CREAM, x, y + 0.05 * k, z, 0.043 * k, 0.035 * k, 0.047 * k);
  p.ball(0xf4f4f0, x, y + 0.14 * k, z, 0.052 * k, 1, 0.6, 1); p.rod(0x333a44, [x, y + 0.14 * k, z], [x + 0.015 * k, y + 0.23 * k, z], 0.006 * k, 0.006 * k, 5);
}
function balloon(p: Parts, i: number, x: number, y: number, z: number, c: number, k: number) {
  const shape = BALLOONS[i].shape;
  p.cyl(c, x, y - 0.36 * k, z, 0.035 * k, 0.1 * k, 0.01 * k);
  switch (shape) {
    case 'heart': {
      const s = new THREE.Shape();
      s.moveTo(0, -0.26); s.bezierCurveTo(-0.1, -0.15, -0.32, 0, -0.26, 0.14); s.bezierCurveTo(-0.2, 0.3, -0.04, 0.27, 0, 0.13);
      s.bezierCurveTo(0.04, 0.27, 0.2, 0.3, 0.26, 0.14); s.bezierCurveTo(0.32, 0, 0.1, -0.15, 0, -0.26);
      p.puffy(c, s, x, y, z, k); break;
    }
    case 'star': {
      const s = new THREE.Shape();
      for (let j = 0; j < 10; j++) { const a = Math.PI / 2 + (j * Math.PI) / 5, r = j % 2 ? 0.15 : 0.33; s[j ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      s.closePath(); p.puffy(c, s, x, y, z, k); break;
    }
    case 'round': p.ball(c, x, y, z, 0.24 * k, 1, 1.15, 1); break;
    case 'long': p.ball(c, x, y + 0.16 * k, z, 0.14 * k, 1, 3.4, 1); break;
    default: { const never: never = shape; void never; }
  }
}
