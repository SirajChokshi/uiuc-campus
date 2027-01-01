import * as THREE from 'three/webgpu';

type V = [number, number, number];
const tmp = new THREE.Color(), m4 = new THREE.Matrix4(), nm = new THREE.Matrix3(), v3 = new THREE.Vector3(), eu = new THREE.Euler(), qt = new THREE.Quaternion();

class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
    grow?: { k: number; pivot: V };
  add(g: THREE.BufferGeometry, color: string, at: V, rot: V = [0, 0, 0], scale: V = [1, 1, 1]) {
    const geo = g.index ? g.toNonIndexed() : g;
    m4.compose(new THREE.Vector3(...at), qt.setFromEuler(eu.set(...rot)), new THREE.Vector3(...scale));
    nm.getNormalMatrix(m4);
    tmp.set(color);
    const p = geo.attributes.position, n = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      v3.fromBufferAttribute(p, i).applyMatrix4(m4);
      if (this.grow) { const { k, pivot: [x, y, z] } = this.grow; v3.set(x + (v3.x - x) * k, y + (v3.y - y) * k, z + (v3.z - z) * k); }
      const ao = 0.72 + 0.28 * Math.min(1, Math.max(0, v3.y) / 0.6);
      this.pos.push(v3.x, v3.y, v3.z);
      v3.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v3.x, v3.y, v3.z);
      this.col.push(tmp.r * ao, tmp.g * ao, tmp.b * ao);
    }
    if (geo !== g) geo.dispose();
    g.dispose();
    return this;
  }
  box(c: string, x: number, y: number, z: number, w: number, h: number, d: number, rot?: V) { return this.add(new THREE.BoxGeometry(w, h, d), c, [x, y + h / 2, z], rot); }
  cyl(c: string, x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 14, rot?: V) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), c, [x, y + h / 2, z], rot); }
  ball(c: string, x: number, y: number, z: number, r: number, s: V = [1, 1, 1]) { return this.add(new THREE.SphereGeometry(r, 12, 8), c, [x, y, z], [0, 0, 0], s); }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.userData.shared = true;
    return g;
  }
}

const CARD = '#b48a58', TAPE = '#d9c49a', WOOD = '#7a5233', DARK = '#2a2c30', STEEL = '#8d939a';
const carton = (b: Builder, x: number, y: number, z: number, w: number, h: number, d: number, c = CARD) =>
  b.box(c, x, y, z, w, h, d).box(TAPE, x, y + h, z, 0.08, 0.008, d).box('#efeae0', x + w * 0.2, y + h * 0.45, z + d / 2, w * 0.3, h * 0.25, 0.01);
const jitter = (i: number) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5; return s - Math.floor(s); };

const ORANGE = '#f26a1b', NAVY = '#1c3f7a', CREAM = '#f6efe0';
const PARTY = [ORANGE, '#2f6fd0', '#f5c518', '#e2457a', '#3fb37f', CREAM];
interface FloatLook { a: string; b: string; top: (b: Builder) => void }
export const FLOAT_DECK = 2.05;
const FLOATS: FloatLook[] = [
  { a: ORANGE, b: NAVY, top: (b) => {
    b.box(NAVY, 0, 2, -1.3, 1.9, 0.3, 1.4).box(CREAM, 0.05, 2.05, -1.3, 1.85, 0.2, 1.3).box('#2f8f6a', 0, 2.3, -1.3, 1.6, 0.28, 1.2, [0, 0.3, 0]);
    b.cyl('#1b1d24', 0, 2.58, -1.3, 0.7, 0.7, 0.6, 20).box('#1b1d24', 0, 3.18, -1.3, 2.1, 0.08, 2.1, [0, Math.PI / 4, 0]);
    b.ball('#f5c518', 0, 3.3, -1.3, 0.1).box('#f5c518', 0.7, 3.26, -1.3, 1.4, 0.05, 0.06).cyl('#f5c518', 1.42, 2.7, -1.3, 0.09, 0.04, 0.6, 8);
  } },
  { a: '#2f6fd0', b: '#f5c518', top: (b) => {
    for (let i = 0; i < 8; i++) b.ball(CREAM, Math.cos(i * 0.8) * 0.75, 2.2, -1.3 + Math.sin(i * 0.8) * 0.75, 0.45);
    b.cyl('#f2f2f2', 0, 2.3, -1.3, 0.55, 0.5, 1.9, 20).add(new THREE.ConeGeometry(0.5, 0.9, 20), '#d8332a', [0, 4.65, -1.3]);
    for (let i = 0; i < 4; i++) b.box('#d8332a', Math.cos(i * 1.571) * 0.6, 2.3, -1.3 + Math.sin(i * 1.571) * 0.6, 0.6, 0.8, 0.08, [0, -i * 1.571, 0]);
    b.ball('#7cc8f2', 0, 3.6, -0.82, 0.22, [1, 1, 0.4]).ball('#7cc8f2', 0, 3.6, -1.78, 0.22, [1, 1, 0.4]);
  } },
  { a: '#3fa36f', b: '#f5c518', top: (b) => {
    b.cyl('#8a5a34', 0, 2, -1.3, 0.9, 1.05, 0.5, 16).ball('#f5c518', 0, 3.6, -1.3, 1, [0.6, 1.3, 0.6]);
    for (let r = 0; r < 7; r++) for (let i = 0; i < 8; i++) { const y = 2.8 + r * 0.3, k = Math.sqrt(Math.max(0, 1 - ((y - 3.6) / 1.3) ** 2)) * 0.58, a = i * 0.785 + r * 0.4; b.ball('#ffd84a', Math.cos(a) * k, y, -1.3 + Math.sin(a) * k, 0.13); }
    for (let i = 0; i < 5; i++) b.add(new THREE.ConeGeometry(0.3, 1.7, 6), '#4c9a3a', [Math.cos(i * 1.257) * 0.65, 3.1, -1.3 + Math.sin(i * 1.257) * 0.65], [Math.sin(i * 1.257) * 0.45, 0, -Math.cos(i * 1.257) * 0.45]);
  } },
  { a: '#d8457f', b: CREAM, top: (b) => {
    b.add(new THREE.CylinderGeometry(1, 1, 0.9, 24), NAVY, [0, 3.1, -1.3], [Math.PI / 2, 0, 0]).add(new THREE.CylinderGeometry(0.9, 0.9, 0.96, 24), CREAM, [0, 3.1, -1.3], [Math.PI / 2, 0, 0]).add(new THREE.CylinderGeometry(0.5, 0.5, 1, 24), ORANGE, [0, 3.1, -1.3], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) b.cyl(STEEL, s * 0.95, 2, -0.4, 0.03, 0.03, 2.3, 6).add(new THREE.OctahedronGeometry(0.4), '#f5c518', [s * 0.95, 4.5, -0.4]);
  } },
];
function float(b: Builder, f: FloatLook) {
  const W = 2.5, L = 6.1;
  b.box(f.a, 0, 0.18, 0, W, 1.75, L).box(CREAM, 0, 1.93, 0, W + 0.1, 0.12, L + 0.1);
  for (let i = 0; i < 20; i++) b.box(i % 2 ? f.b : CREAM, 0, 0.18, -L / 2 + (i + 0.5) * (L / 20), W + 0.06, 0.5, L / 20 - 0.02);
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.box(i % 2 ? f.b : CREAM, -W / 2 + (i + 0.5) * (W / 8), 0.18, s * (L / 2), W / 8 - 0.02, 0.5, 0.06);
  b.box(f.b, 0, 1.05, 0, W + 0.04, 0.35, L + 0.04);
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) b.ball(PARTY[(i + (s > 0 ? 2 : 0)) % 5], s * 1.22, 2.05, -2.8 + i * 0.7, 0.2, [1, 0.8, 1.6]);
  for (const x of [-0.75, 0, 0.75]) b.add(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 14), x ? CREAM : f.a, [x, 1.3, L / 2 + 0.03], [Math.PI / 2, 0, 0]).add(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 12), x ? f.b : CREAM, [x, 1.3, L / 2 + 0.03], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    b.cyl('#d8d8d8', s * 1.15, 2, 2.85, 0.025, 0.025, 1.3, 6);
    for (let i = 0; i < 3; i++) b.ball(PARTY[(i * 2 + (s > 0 ? 1 : 0)) % 5], s * (1.15 + (i - 1) * 0.25), 3.4 + (i % 2) * 0.35, 2.85 + (i - 1) * 0.12, 0.27, [1, 1.2, 1]);
  }
  b.grow = { k: 1.4, pivot: [0, FLOAT_DECK, -1.3] };
  f.top(b);
  b.grow = undefined;
}

const SHAPES: Record<string, (b: Builder) => void> = {
  box: (b) => { carton(b, 0, 0, 0, 0.55, 0.42, 0.45); },
  dresser: (b) => {
    b.box(WOOD, 0, 0.08, 0, 0.75, 1.25, 0.48).box('#5e3d25', 0, 1.33, 0, 0.8, 0.05, 0.53).box('#4a3020', 0, 0, 0, 0.68, 0.08, 0.42);
    for (let i = 0; i < 5; i++) for (const s of [1, -1]) { b.box('#8f6442', 0, 0.12 + i * 0.24, s * 0.245, 0.66, 0.2, 0.02); for (const x of [-0.18, 0.18]) b.ball('#c9a24a', x, 0.22 + i * 0.24, s * 0.265, 0.022); }
    b.box('#e8dcc0', 0, 1.38, 0, 0.12, 0.2, 0.12).cyl('#efe3c4', 0, 1.56, 0, 0.18, 0.11, 0.22);
  },
  bookshelf: (b) => {
    b.box('#c8a27a', 0, 0, 0, 0.8, 1.5, 0.03);
    for (const x of [-0.41, 0.41]) b.box('#c8a27a', x, 0, 0, 0.03, 1.5, 0.34);
    const covers = ['#9c2f2f', '#23467a', '#d08a2a', '#3d6b4a', '#e6e0d0', '#5a3d6b'];
    for (let r = 0; r < 5; r++) {
      b.box('#c8a27a', 0, r * 0.37, 0, 0.8, 0.03, 0.34);
      if (r < 4) for (let i = 0; i < 9; i++) for (const s of [1, -1]) b.box(covers[(i * 7 + r * 3 + (s > 0 ? 1 : 0)) % 6], -0.34 + i * 0.085, r * 0.37 + 0.03, s * 0.08, 0.07, 0.2 + jitter(i + r * 9) * 0.11, 0.13);
    }
    for (let i = 0; i < 4; i++) b.box(covers[i], -0.15, 1.51 + i * 0.05, 0, 0.3, 0.05, 0.22, [0, i * 0.2, 0]);
  },
  fishtank: (b) => {
    b.box(DARK, 0, 0, 0, 0.95, 0.45, 0.5).box('#15171a', 0, 0.45, 0, 0.93, 0.05, 0.47).box('#3f8fc0', 0, 0.5, 0, 0.88, 0.5, 0.42).box('#15171a', 0, 1.0, 0, 0.93, 0.06, 0.47);
    for (const x of [-0.45, 0.45]) for (const z of [-0.22, 0.22]) b.box('#15171a', x, 0.5, z, 0.03, 0.5, 0.03);
    for (const s of [1, -1]) {
      b.box('#cdb98a', 0, 0.5, s * 0.212, 0.87, 0.08, 0.005);
      for (const [x, y] of [[-0.2, 0.78], [0.15, 0.7], [0.28, 0.86]]) { b.ball('#ff7a1a', x, y, s * 0.215, 0.05, [1.3, 0.8, 0.15]); b.box('#ff7a1a', x + 0.07, y - 0.03, s * 0.215, 0.04, 0.06, 0.01); }
      for (const x of [-0.35, -0.3, 0.02]) b.box('#3c8a3a', x, 0.57, s * 0.214, 0.04, 0.15 + jitter(x) * 0.15, 0.008);
    }
  },
  cake: (b) => {
    carton(b, 0, 0, 0, 0.9, 0.5, 0.8);
    b.cyl('#d8d8d8', 0, 0.5, 0, 0.38, 0.38, 0.03, 20);
    [[0.32, 0.53, '#f4e6ea'], [0.23, 0.77, '#f7b8c8'], [0.14, 0.97, '#f4e6ea']].forEach(([r, y, c], i) => {
      b.cyl(c as string, 0, y as number, 0, r as number, r as number, i ? 0.2 : 0.24, 20).cyl(i === 1 ? '#ff5f05' : '#23467a', 0, y as number, 0, (r as number) + 0.01, (r as number) + 0.01, 0.04, 20);
    });
    for (let i = 0; i < 5; i++) { const a = i * 1.257; b.cyl('#5fb3e6', Math.cos(a) * 0.08, 1.17, Math.sin(a) * 0.08, 0.01, 0.01, 0.1, 6); }
  },
  dishes: (b) => {
    b.box('#a67c52', 0, 0, 0, 0.9, 0.5, 0.6);
    for (const y of [0.05, 0.4]) b.box('#7d5a38', 0, y, 0, 0.93, 0.07, 0.63);
    b.box('#c0392b', 0, 0.2, 0.302, 0.4, 0.12, 0.01);
    for (let k = 0; k < 3; k++) for (let i = 0; i < 6 + k * 2; i++) b.cyl(i % 2 ? '#f2f2ee' : '#c9d6ea', -0.25 + k * 0.25, 0.5 + i * 0.025, k === 1 ? -0.1 : 0.08, 0.09, 0.13, 0.022, 16);
  },
  tv: (b) => {
    carton(b, 0, 0, -0.15, 0.9, 0.4, 0.5);
    b.box('#121316', 0, 0.45, 0, 1.5, 0.88, 0.06).box('#1d2a3a', 0, 0.48, 0.031, 1.44, 0.82, 0.005).box('#34485e', -0.3, 0.8, 0.034, 0.5, 0.4, 0.004);
    b.box(DARK, 0, 0.4, 0, 0.5, 0.03, 0.3).box(DARK, 0, 0.4, -0.05, 0.1, 0.2, 0.04);
  },
  debris: (b) => {
    for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.2 + jitter(i) * 1.1; b.box(['#4a3626', '#6a4a2c', '#2e2620', '#7a5a38', '#3d3f44'][i % 5], Math.cos(a) * r, 0.05 + (1.3 - r) * 0.45, Math.sin(a) * r, 0.5 + jitter(i + 9) * 0.7, 0.2 + jitter(i + 20) * 0.35, 0.3 + jitter(i + 3) * 0.4, [jitter(i) - 0.5, i, jitter(i + 5) - 0.5]); }
    b.box('#6d4a3a', 0, 0.1, 0, 1.7, 0.45, 0.8, [0.1, 0.4, 0.12]).box('#5a3d30', 0, 0.5, -0.3, 1.7, 0.5, 0.22, [0.1, 0.4, 0.12]);
    for (let i = 0; i < 5; i++) b.box('#3b2a1e', Math.cos(i * 1.3) * 0.5, 0.5, Math.sin(i * 1.3) * 0.5, 0.12, 0.06, 2.3, [0.35, i * 1.3, 0]);
  },
  pallets: (b) => {
    for (let l = 0; l < 6; l++) {
      const y = l * 0.16, c = l > 3 ? '#4b3a2c' : '#8d6e4c';
      for (let i = 0; i < 6; i++) b.box(c, 0, y + 0.12, -0.6 + i * 0.24, 1.4, 0.04, 0.17);
      for (const x of [-0.6, 0, 0.6]) b.box('#6e5439', x, y, 0, 0.12, 0.12, 1.4);
    }
    carton(b, 0.2, 0.96, 0.1, 0.7, 0.5, 0.6, '#6d5238');
  },
  skip: (b) => {
    b.box('#2f5a3c', 0, 0.18, 0, 2.0, 1.15, 1.5).box('#274c33', 0, 1.3, 0, 2.08, 0.08, 1.58).box('#1a1614', 0, 1.36, 0, 1.85, 0.03, 1.3);
    b.box(DARK, -0.5, 1.4, -1.1, 0.98, 0.05, 1.5, [-1.1, 0, 0]);
    for (const x of [-1.07, 1.07]) b.box('#274c33', x, 0.8, 0, 0.14, 0.2, 1.3);
    for (const x of [-0.8, 0.8]) for (const z of [-0.6, 0.6]) b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10), DARK, [x, 0.1, z], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 5; i++) b.ball('#3a2c22', -0.6 + i * 0.3, 1.4, jitter(i) * 0.6 - 0.3, 0.3, [1, 0.6, 1]);
  },
  hydrant: (b) => {
    b.cyl('#c8201c', 0, -0.1, 0, 0.2, 0.2, 0.16).cyl('#d0261f', 0, 0, 0, 0.14, 0.13, 0.6).ball('#e8e4da', 0, 0.62, 0, 0.16, [1, 0.7, 1]).cyl('#e8e4da', 0, 0.7, 0, 0.04, 0.04, 0.07, 5);
    b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.46, 10), '#e8e4da', [0, 0.42, 0], [0, 0, Math.PI / 2]).add(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 10), '#c9a24a', [0, 0.4, 0.17], [Math.PI / 2, 0, 0]);
  },
  tent: (b) => {
    for (const x of [-2, 2]) for (const z of [-1.5, 1.5]) b.box(STEEL, x, -0.2, z, 0.07, 2.6, 0.07);
    b.add(new THREE.ConeGeometry(2.9, 0.9, 4), '#f1f1ee', [0, 2.95, 0], [0, Math.PI / 4, 0], [1, 1, 0.78]).box('#f1f1ee', 0, 2.25, 0, 4.1, 0.28, 3.15).box('#e9e9e6', 0, 0.3, -1.5, 4, 2, 0.04);
    b.box('#d8262e', 0, 0.9, -1.46, 0.3, 0.9, 0.04).box('#d8262e', 0, 1.2, -1.46, 0.9, 0.3, 0.04).box('#d8262e', 0, 0.9, -1.54, 0.3, 0.9, 0.04).box('#d8262e', 0, 1.2, -1.54, 0.9, 0.3, 0.04);
    for (const x of [-1, 1]) { b.box('#34506e', x, 0.55, 0.2, 0.75, 0.12, 1.9).box('#fff', x, 0.67, -0.5, 0.5, 0.1, 0.3); for (const dx of [-0.32, 0.32]) for (const z of [-0.6, 1]) b.box(STEEL, x + dx, 0, z, 0.04, 0.55, 0.04); }
  },
  ...Object.fromEntries(FLOATS.map((f, i) => [`float${i}`, (b: Builder) => float(b, f)])),
  balloons: (b) => {
    b.box('#55595e', 0, 0, 0, 0.3, 0.2, 0.3);
    [[0.3, 3.1, 0], [-0.35, 3.4, 0.15], [0.05, 3.8, -0.2], [-0.1, 2.9, -0.35], [0.35, 3.7, 0.3]].forEach(([x, y, z], i) => {
      b.cyl('#f4f1ea', x / 2, 0.2, z / 2, 0.012, 0.012, y - 0.4, 4, [z / y, 0, -x / y]).ball(PARTY[i], x, y, z, 0.34, [1, 1.2, 1]);
    });
  },
  nozzle: (b) => {
    b.cyl('#55595e', 0, -0.3, 0, 0.22, 0.16, 0.35).ball('#b8bcc2', 0, 0.12, 0, 0.17);
    b.add(new THREE.CylinderGeometry(0.07, 0.1, 0.9, 12), '#c9ccd0', [0, 0.2, -0.5], [-Math.PI / 2 + 0.15, 0, 0]).add(new THREE.CylinderGeometry(0.1, 0.08, 0.15, 12), '#b3120f', [0, 0.27, -0.95], [-Math.PI / 2 + 0.15, 0, 0]);
  },
};

let material: THREE.MeshStandardNodeMaterial | undefined;
const cache = new Map<string, THREE.BufferGeometry>();

export function prop(name: string, shadows = true) {
  let g = cache.get(name);
  if (!g) { const b = new Builder(); SHAPES[name](b); cache.set(name, (g = b.done())); }
  if (!material) { material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 }); material.userData.weather = 'moving'; material.userData.shared = true; }
  const m = new THREE.Mesh(g, material);
  m.name = `jobs-${name}`; m.castShadow = shadows; m.receiveShadow = true;
  return m;
}

export const BURN: Record<string, [number, number]> = { debris: [0.5, 1.1], pallets: [0.5, 0.8], skip: [1.3, 0.8], car: [1.1, 0.9] };

export class Stream {
  mesh: THREE.Mesh;
  private pos: Float32Array; private n = 18; private mat: THREE.MeshBasicNodeMaterial;
  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = [], col: number[] = [];
    this.pos = new Float32Array(this.n * 4 * 3);
    for (let i = 0; i < this.n; i++) {
      const t = i / (this.n - 1), a = t < 0.7 ? 0.75 : 0.75 * (1 - (t - 0.7) / 0.3) + 0.05;
      for (let k = 0; k < 4; k++) col.push(0.82, 0.92, 1, k % 2 ? a * 0.55 : a);
      if (i) for (const k of [0, 2]) { const p = (i - 1) * 4 + k, q = i * 4 + k; idx.push(p, p + 1, q, q, p + 1, q + 1); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    this.mat = new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'jobs-stream'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5;
  }
  set(a: THREE.Vector3, b: THREE.Vector3, t: number, width: number, light: number, head = 1, tail = 0, fan = 0) {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1, sx = -dz / len, sz = dx / len, arc = 2.2 + len * 0.2;
    for (let i = 0; i < this.n; i++) {
      const u = tail + ((i / (this.n - 1)) * (head - tail)), x = a.x + dx * u, z = a.z + dz * u, y = a.y + (b.y - a.y) * u + arc * 4 * u * (1 - u);
      const w = (0.1 + u * u * (0.7 + fan)) * width * (1 + 0.18 * Math.sin(u * 22 - t * 30)), o = i * 12, p = this.pos;
      p[o] = x - sx * w; p[o + 1] = y; p[o + 2] = z - sz * w; p[o + 3] = x + sx * w; p[o + 4] = y; p[o + 5] = z + sz * w;
      const h = w * (1 - Math.min(0.5, fan * 0.2));
      p[o + 6] = x; p[o + 7] = y - h; p[o + 8] = z; p[o + 9] = x; p[o + 10] = y + h; p[o + 11] = z;
    }
    this.mat.color.setScalar(light);
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.visible = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

export function pointer(color: string) {
  const g = new THREE.ConeGeometry(0.55, 0.9, 4); g.rotateX(Math.PI);
  const m = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ color, toneMapped: false }));
  m.name = 'jobs-pointer';
  return m;
}
export function dropPointer(m: THREE.Mesh) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
const tint = new THREE.Color();
export function tintPointer(m: ReturnType<typeof pointer>, from: string, to: string, k: number) { m.material.color.set(from).lerp(tint.set(to), k); }
