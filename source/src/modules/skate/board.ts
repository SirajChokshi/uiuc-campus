import * as THREE from 'three/webgpu';
import type { Assets } from '../../core/assets.ts';
import { DECK as SHAPE, deckRise } from './deck.ts';
import { drawnModel } from './drive-board/model.ts';

const MODEL = 'veh_scooter_skateboard';
const SCALE = SHAPE.scale;
const LEN = SHAPE.len, WID = SHAPE.wid, DECK = 0.098, THICK = 0.012, AXLE = 0.181, WHEEL = 0.028, TRACK = 0.09;

const halfWidth = (z: number) => {
  const k = Math.max(0, Math.abs(z) - (LEN / 2 - 0.16)) / 0.16;
  return (WID / 2) * Math.sqrt(Math.max(0, 1 - k ** 2.4));
};

type Part = 0 | 1 | 2;
class Soup {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; idx: number[] = [];
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, c: number) {
    const p = g.attributes.position, n = g.attributes.normal, base = this.pos.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m), k = new THREE.Color(c);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nrm.push(v.x, v.y, v.z);
      this.col.push(k.r, k.g, k.b);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

function sheet(part: Part, rows: number, cols: number) {
  const pos: number[] = [], idx: number[] = [];
  const z = (i: number) => -Math.cos((i / rows) * Math.PI) * (LEN / 2) * 0.999;
  if (part < 2) {
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const Z = z(i), x = ((j / cols) * 2 - 1) * halfWidth(Z);
      pos.push(x, DECK + deckRise(x, Z) - (part ? THICK : 0), Z);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j, b = a + 1, c = a + cols + 1, d = c + 1;
      if (part) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  } else {
    const ring: [number, number][] = [];
    for (let i = 0; i <= rows; i++) ring.push([halfWidth(z(i)), z(i)]);
    for (let i = rows; i >= 0; i--) ring.push([-halfWidth(z(i)), z(i)]);
    ring.forEach(([x, Z], i) => {
      const y = DECK + deckRise(x, Z);
      pos.push(x, y, Z, x, y - THICK, Z);
      if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function procedural(fine: boolean) {
  const root = new THREE.Group(), rows = fine ? 40 : 20, cols = fine ? 10 : 6, solid = new Soup();
  const mesh = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, paint); o.receiveShadow = true; root.add(o); return o; };
  const paint = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  paint.userData.weather = 'moving';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
  const place = (x: number, y: number, z: number, rx = 0, rz = 0) => m.compose(at.set(x, y, z), q.setFromEuler(new THREE.Euler(rx, 0, rz)), one);
  const seg = fine ? 12 : 6;
  solid.add(sheet(0, rows, cols), m.identity(), 0x1c1c1e).add(sheet(1, rows, cols), m, 0xc24a2a).add(sheet(2, rows, 0), m, 0xc8a57a);
  for (const s of [-1, 1]) {
    const Z = s * AXLE, under = DECK - THICK, metal = solid;
    solid.add(new THREE.BoxGeometry(0.058, 0.006, 0.085), place(0, under - 0.003, Z), 0x151515);
    solid.add(new THREE.CylinderGeometry(0.011, 0.012, 0.026, seg), place(0, 0.055, Z - s * 0.012), 0xe8702a);
    metal.add(new THREE.BoxGeometry(0.056, 0.009, 0.082), place(0, under - 0.01, Z), 0xb4b7bb);
    metal.add(new THREE.CylinderGeometry(0.017, 0.026, 0.04, seg), place(0, 0.05, Z, s * 0.5), 0xb4b7bb);
    metal.add(new THREE.CylinderGeometry(0.009, 0.009, 0.13, seg), place(0, WHEEL, Z, 0, Math.PI / 2), 0xb4b7bb);
    metal.add(new THREE.CylinderGeometry(0.021, 0.016, 0.07, seg), place(0, WHEEL + 0.006, Z, 0, Math.PI / 2), 0xaeb1b5);
    metal.add(new THREE.CylinderGeometry(0.004, 0.004, 0.21, 6), place(0, WHEEL, Z, 0, Math.PI / 2), 0x55575a);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const bx = a * 0.021, bz = Z + b * 0.03;
      metal.add(new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 8), place(bx, DECK + deckRise(bx, bz) + 0.0015, bz), 0x8c8f94);
    }
  }
  mesh(solid.build());

  const w = 0.016, r = WHEEL, prof = [[0.012, -w], [r - 0.006, -w], [r - 0.002, -w + 0.003], [r, -w + 0.008], [r, w - 0.008], [r - 0.002, w - 0.003], [r - 0.006, w], [0.012, w]].map(([a, b]) => new THREE.Vector2(a, b));
  const tyre = new Soup();
  tyre.add(new THREE.LatheGeometry(prof, fine ? 24 : 12), place(0, 0, 0, 0, Math.PI / 2), 0xeee6d2);
  tyre.add(new THREE.CylinderGeometry(0.0125, 0.0125, w * 2 - 0.004, 10), place(0, 0, 0, 0, Math.PI / 2), 0x3a3c40);
  tyre.add(new THREE.BoxGeometry(w * 2 + 0.001, 0.006, 0.01), place(0, 0.019, 0), 0xc2462a);
  const wg = tyre.build();
  const wheels: THREE.Object3D[] = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const o = mesh(wg); o.position.set(x * TRACK, WHEEL, z * AXLE); wheels.push(o); }
  return { root, wheels };
}

function blob() {
  const pos = [0, 0, 0], col = [0, 0, 0, 0.5], idx: number[] = [], n = 20;
  for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, s = k ? 1.7 : 0.8;
    pos.push(Math.cos(a) * 0.14 * s, 0, Math.sin(a) * 0.4 * (k ? 1.25 : 0.85));
    col.push(0, 0, 0, k ? 0 : 0.42);
    const j = (i + 1) % n;
    if (k) idx.push(1 + i, 1 + n + i, 1 + j, 1 + j, 1 + n + i, 1 + n + j); else idx.push(0, 1 + j, 1 + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  const o = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  o.renderOrder = 1;
  return o;
}

export class Board {
  readonly root = new THREE.Group();
  readonly tilt = new THREE.Group();
  readonly pivot = new THREE.Group();
  readonly shadow = blob();
  deck = DECK * SCALE;
  axle = AXLE * SCALE;
  kind: 'procedural' | 'model' = 'procedural';
  private body = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private made: THREE.Object3D | null = null;
  private fine: boolean;
  private shownFor = 0;

  constructor(fine: boolean, assets?: Assets, useModel = true) {
    this.root.name = 'skateboard';
    this.fine = fine;
    this.tilt.rotation.order = 'YXZ';
    this.pivot.rotation.order = 'YXZ';
    this.root.add(this.tilt); this.tilt.add(this.pivot); this.pivot.add(this.body);
    this.body.scale.setScalar(SCALE);
    this.shadow.name = 'skateboard-shadow';
    if (!useModel || !assets?.get(MODEL)) { this.standIn(); return; }
    drawnModel(assets, MODEL, fine ? 0 : 1).then((o) => {
      if (!o) return this.standIn();
      const anchor = o.getObjectByName('anchor_rider'), v = new THREE.Vector3();
      o.updateMatrixWorld(true);
      const h = anchor ? anchor.getWorldPosition(v).y : DECK;
      if (!(h > 0.05 && h < 0.16)) return this.standIn();
      const wh = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map((n) => o.getObjectByName(n)).filter((w): w is THREE.Object3D => !!w);
      if (this.made) { this.body.remove(this.made); this.made = null; }
      this.fit(o, wh, h);
      this.kind = 'model';
    }).catch(() => this.standIn());
  }

  get loaded() { return this.body.children.length > 0; }

  wait(dt: number) { if (!this.body.children.length && (this.shownFor += dt) > 0.4) this.standIn(); }

  private standIn() {
    if (this.made || this.kind === 'model') return;
    const p = procedural(this.fine);
    this.made = p.root; this.fit(p.root, p.wheels, DECK);
  }

  private fit(o: THREE.Object3D, wheels: THREE.Object3D[], h: number) {
    this.deck = h * SCALE;
    this.pivot.position.y = this.deck * 0.7;
    this.body.position.y = -this.deck * 0.7;
    this.body.add(o);
    this.wheels = wheels;
  }

  roll(dist: number) { for (const w of this.wheels) w.rotation.x = (w.rotation.x - dist / (WHEEL * SCALE)) % (Math.PI * 2); }
}
