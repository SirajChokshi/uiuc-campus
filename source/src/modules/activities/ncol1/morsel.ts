import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dishOf, eat, GRIPS, leftOf, type Served } from '../../characters/ncol1/eating.ts';
import type { Fare } from '../nstory/fare.ts';
import { fareProp } from '../nstory/fareprops.ts';

const made = new Map<string, THREE.Object3D>();
let food: THREE.Object3D | null = null, bit: THREE.Object3D | null = null, kind: Fare = 'burger';
const off = new THREE.Vector3();

function paint(g: THREE.BufferGeometry, hex: number) {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3)); n.deleteAttribute('uv');
  return n;
}
const matOf = () => (fareProp('box').children[0] as THREE.Mesh).material;
function mesh(name: string, g: THREE.BufferGeometry) {
  g.userData.shared = true;
  const m = new THREE.Mesh(g, matOf()); m.castShadow = false; m.raycast = () => {};
  const o = new THREE.Group(); o.name = `activities.fare.${name}`; o.add(m);
  return o;
}
function once(key: string, make: () => THREE.Object3D) { let o = made.get(key); if (!o) made.set(key, (o = make())); return o; }

function bareBox() {
  const src = (fareProp('box').children[0] as THREE.Mesh).geometry, col = src.attributes.color, wood = new THREE.Color(0xa87c4c);
  const keep: number[] = [];
  for (let i = 0; i < col.count; i++) if (Math.abs(col.getX(i) - wood.r) + Math.abs(col.getY(i) - wood.g) + Math.abs(col.getZ(i) - wood.b) > 1e-3) keep.push(i);
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const A = src.attributes[k], d = new Float32Array(keep.length * 3);
    keep.forEach((i, j) => { d[j * 3] = A.getX(i); d[j * 3 + 1] = A.getY(i); d[j * 3 + 2] = A.getZ(i); });
    g.setAttribute(k, new THREE.BufferAttribute(d, 3));
  }
  return mesh('box', g);
}

function morsel(f: Fare) {
  const lump = (r: number, c: number, z = 0) => paint(new THREE.SphereGeometry(r, 8, 6).translate(0, 0, z), c);
  if (f === 'box') {
    const sticks = once('sticks', () => mesh('sticks', mergeGeometries([-1, 1].map((s) => paint(new THREE.BoxGeometry(0.005, 0.005, 0.2).rotateY(s * 0.03).translate(s * 0.008, 0, -0.1), 0xa87c4c)))!));
    if (sticks.children.length < 2) { const m = mesh('lump', lump(0.016, 0xd9a55a, -0.008)).children[0]; sticks.add(m); }
    return sticks;
  }
  if (f === 'fries') return once('fry', () => mesh('fry', paint(new THREE.BoxGeometry(0.012, 0.012, 0.075).translate(0, 0, -0.037), 0xe8b04a)));
  return once('tender', () => mesh('tender', paint(new THREE.CapsuleGeometry(0.014, 0.05, 3, 8).rotateX(Math.PI / 2).translate(0, 0, -0.035), 0xc98432)));
}

export function serve(f: Fare): THREE.Object3D | null {
  if (!eat(f)) return null;
  kind = f;
  food = f === 'box' ? once('box', bareBox) : fareProp(f);
  bit = dishOf(f) ? morsel(f) : null;
  if (bit) bit.visible = false;
  return food;
}

export function holdFood(s: Served, t: number, grow: number) {
  const p = food!;
  const k = s.scale * Math.max(0.01, grow) * (bit ? 1 : leftOf(t));
  off.fromArray(GRIPS[kind].hold).multiplyScalar(s.scale - k).applyQuaternion(s.turn);
  p.position.copy(s.at).add(off); p.quaternion.copy(s.turn); p.scale.setScalar(k);
  p.updateMatrixWorld(true);
  if (!bit) return;
  if (bit.parent !== p.parent) p.parent?.add(bit);
  bit.position.copy(s.tip); bit.quaternion.copy(s.aim); bit.scale.setScalar(Math.max(0.01, s.scale * grow));
  const sticks = kind === 'box';
  bit.visible = sticks || s.bite;
  if (sticks) bit.children[1].visible = s.bite;
  bit.updateMatrixWorld(true);
}

export function hideMorsel() { if (bit) bit.visible = false; }
export function clearFood() { bit?.removeFromParent(); bit = food = null; eat(null); }

