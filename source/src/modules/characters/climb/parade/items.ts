import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from '../../../../core/assets.ts';
import type { Character } from '../../api.ts';
import { gripFrame } from '../../held.ts';
import { CHEST, SPINE, hand, type Rig } from '../../rig.ts';
import { scoreAtlas, scoreQuad } from './digits.ts';
import { FITS, SNARE } from './grip.ts';
import { HOLDS, forgetScores, type ParadeHeld } from './holds.ts';
import { PARADE_ITEMS, THROW, type ParadeItem } from './names.ts';
import { standIn } from './standin.ts';

export type ParadeAssets = Pick<Assets, 'get' | 'gltf'> & Partial<Pick<Assets, 'release'>>;
interface Part { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }
interface Drawn { key: string; list: { geometry: THREE.BufferGeometry; material: THREE.Material }[] }
export type Dress = (src: THREE.MeshStandardMaterial, crowd: boolean) => THREE.Material;

interface Model {
  parts: Part[];
  level: number | null;
  wear: THREE.Vector3;
  text?: { at: THREE.Vector3; size: [number, number] };
}
interface Kit {
  assets: ParadeAssets; users: number; gen: number; gone: boolean;
  models: Map<ParadeItem, Model>;
  drawn: Map<string, Drawn>;
  dressed: Map<THREE.Material, THREE.Material[]>;
  worn: Set<() => void>;
  ink: THREE.MeshStandardMaterial | null;
  ready: Promise<void>;
}

let kit: Kit | null = null, gen = 0;
const ALL = Object.keys(PARADE_ITEMS) as ParadeItem[];

const triple = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

function read(i: ParadeItem, root: THREE.Object3D, level: number, extra: unknown): Model | null {
  root.updateMatrixWorld(true);
  const parts: Part[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || o.name.startsWith('pranked')) return;
    parts.push({ geometry: m.geometry.clone().applyMatrix4(m.matrixWorld), material: m.material as THREE.MeshStandardMaterial });
  });
  if (!parts.length) return null;
  const to = new THREE.Matrix4(), node = root.getObjectByName(i === 'snare' ? 'anchor_mount' : 'grip');
  if (node) to.copy(node.matrixWorld).invert();
  else if (i !== 'snare') {
    const box = new THREE.Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!); }
    to.makeTranslation(box.getCenter(new THREE.Vector3()).negate());
  }
  if (i !== 'snare') {
    const F = FITS[i];
    if (F.turn) to.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(F.turn));
    to.premultiply(new THREE.Matrix4().makeTranslation(F.seat));
  }
  for (const p of parts) { p.geometry.applyMatrix4(to); p.geometry.userData.shared = true; }
  const x = extra as { wear?: unknown; text_area?: Record<string, { size_m?: unknown; center?: unknown }> } | undefined, wear = x?.wear;
  const m: Model = { parts, level, wear: triple(wear) ? new THREE.Vector3(...wear) : SNARE.wear.clone() };
  if (i === 'paddle') {
    const t = Object.values(x?.text_area ?? {})[0], s = t?.size_m;
    m.text = t && triple(t.center) && Array.isArray(s) && s[0] > 0 && s[1] > 0 ? { at: new THREE.Vector3(...t.center).applyMatrix4(to), size: [s[0], s[1]] } : { at: FITS.paddle.at.clone(), size: [0.2, 0.17] };
  }
  return m;
}

function plain(i: ParadeItem): Model {
  const p = standIn(i);
  if (i === 'balloon') p.geometry.translate(FITS.balloon.seat.x, FITS.balloon.seat.y, FITS.balloon.seat.z);
  p.geometry.userData.shared = true;
  const m: Model = { parts: [p], level: null, wear: SNARE.wear.clone() };
  if (i === 'paddle') m.text = { at: FITS.paddle.at.clone().addScaledVector(FITS.paddle.face, 0.006), size: [0.17, 0.145] };
  return m;
}

async function load(K: Kit, i: ParadeItem) {
  const id = PARADE_ITEMS[i], e = K.assets.get?.(id);
  let m: Model | null = null;
  if (e && /\.(glb|gltf)$/i.test(e.path ?? '')) {
    const level = e.lods?.find((l) => l.path)?.level ?? 0;
    try {
      const g = await K.assets.gltf(id, level);
      if (g && K.gone) void K.assets.release?.(id, level);
      else if (g) m = read(i, g.scene, level, e.extra?.parade);
    } catch (err) { console.warn(`characters: ${id}`, err); }
  }
  if (!K.gone) K.models.set(i, m ?? plain(i));
}

export interface ParadeKit {
  ready: Promise<string[]>;
  release(): void;
}

export function prepareParadeItems(assets: ParadeAssets): ParadeKit {
  if (!kit) {
    const K: Kit = { assets, users: 0, gen: ++gen, gone: false, models: new Map(), drawn: new Map(), dressed: new Map(), worn: new Set(), ink: null, ready: Promise.resolve() };
    K.ready = Promise.all(ALL.map((i) => load(K, i))).then(() => { for (const f of K.worn) f(); });
    kit = K;
  }
  const K = kit;
  K.users++;
  let done = false;
  return {
    ready: K.ready.then(() => (K.gone ? [] : ALL.filter((i) => K.models.get(i)?.level != null).map((i) => PARADE_ITEMS[i]))),
    release() { if (done) return; done = true; if (--K.users === 0 && kit === K) releaseParadeItems(); },
  };
}

export function releaseParadeItems() {
  const K = kit;
  if (!K) return;
  kit = null; K.gone = true;
  forgetScores();
  for (const f of [...K.worn]) f();
  for (const d of K.drawn.values()) for (const p of d.list) p.geometry.dispose();
  for (const ms of K.dressed.values()) for (const m of ms) m?.dispose();
  K.ink?.map?.dispose(); K.ink?.dispose();
  for (const [i, m] of K.models) {
    for (const p of m.parts) { p.geometry.dispose(); if (m.level === null) p.material.dispose(); }
    if (m.level !== null) void K.assets.release?.(PARADE_ITEMS[i], m.level);
  }
  K.models.clear(); K.drawn.clear(); K.dressed.clear(); K.worn.clear();
}

function bind(src: THREE.BufferGeometry, to: THREE.Matrix4, bones: [number, number][]) {
  const P = src.attributes.position, N = src.attributes.normal, n = P.count, nm = new THREE.Matrix3().getNormalMatrix(to), v = new THREE.Vector3();
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), B = new Float32Array(n * 4), W = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(to).toArray(pos, i * 3);
    if (N) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0);
    v.toArray(nrm, i * 3);
    bones.forEach(([b, w], j) => { B[i * 4 + j] = b; W[i * 4 + j] = w; });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('aBones', new THREE.BufferAttribute(B, 4)); g.setAttribute('aWeights', new THREE.BufferAttribute(W, 4));
  for (const k of ['uv', 'color']) {
    const A = src.attributes[k];
    if (!A) continue;
    const out = new Float32Array(n * A.itemSize);
    for (let i = 0; i < n; i++) for (let j = 0; j < A.itemSize; j++) out[i * A.itemSize + j] = A.getComponent(i, j);
    g.setAttribute(k, new THREE.BufferAttribute(out, A.itemSize));
  }
  const idx = src.index ? Array.from(src.index.array as ArrayLike<number>) : Array.from({ length: n }, (_, i) => i);
  if (to.determinant() < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  g.setIndex(idx);
  return g;
}

function inHand(rig: Rig, s: number) {
  const to = gripFrame(rig, s);
  return s ? to : to.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
}

export function drawParade(h: ParadeHeld, rig: Rig, crowd: boolean, dress: Dress): Drawn | null {
  const K = kit;
  if (!K) return null;
  const key = `parade${K.gen}:${crowd ? 'c' : 's'}:${h.parade}${h.score ?? ''}`;
  const had = K.drawn.get(key);
  if (had) return had;
  const want: [ParadeItem, THREE.Matrix4, [number, number][]][] = [[h.parade, inHand(rig, h.side), [[hand(h.side), 1]]]];
  if (h.other) want.push([h.other, inHand(rig, 1 - h.side), [[hand(1 - h.side), 1]]]);
  if (crowd && h === HOLDS.parade_drum) {
    const m = K.models.get('snare');
    if (!m) return null;
    want.push(['snare', new THREE.Matrix4().makeTranslation(m.wear), [[CHEST, 0.6], [SPINE, 0.4]]]);
  }
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const [i, to, bones] of want) {
    const m = K.models.get(i);
    if (!m) return null;
    for (const p of m.parts) {
      const l = by.get(p.material) ?? [];
      l.push(bind(p.geometry, to, bones)); by.set(p.material, l);
    }
  }
  const text = h.score === undefined ? undefined : K.models.get('paddle')?.text;
  if (text) {
    K.ink ??= new THREE.MeshStandardMaterial({ map: scoreAtlas(), alphaTest: 0.45, roughness: 0.6, metalness: 0 });
    const quad = scoreQuad(h.score!, text.size, text.at, FITS.paddle.face, FITS.paddle.axis);
    by.set(K.ink, [bind(quad, want[0][1], want[0][2])]);
  }
  const list: Drawn['list'] = [];
  for (const [src, gs] of by) {
    const ms = K.dressed.get(src) ?? [];
    K.dressed.set(src, ms);
    const material = (ms[+crowd] ??= dress(src as THREE.MeshStandardMaterial, crowd));
    const one = gs.length > 1 ? mergeGeometries(gs) : gs[0];
    if (one && gs.length > 1) for (const g of gs) g.dispose();
    for (const geometry of one ? [one] : gs) {
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 1.6);
      geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2.4, 1));
      geometry.userData.shared = true;
      list.push({ geometry, material });
    }
  }
  const d = { key, list };
  K.drawn.set(key, d);
  return d;
}

function instance(m: Model) {
  const g = new THREE.Group();
  for (const p of m.parts) { const o = new THREE.Mesh(p.geometry, p.material); o.castShadow = o.receiveShadow = true; g.add(o); }
  return g;
}

const wearing = new WeakMap<Character, () => void>();
const scaleOf = (ch: Character) => (ch as { member?: { anim?: { scale: number } } }).member?.anim?.scale ?? 1;

export function wearSnare(ch: Character): () => void {
  wearing.get(ch)?.();
  const K = kit;
  if (!K || !ch.wear) return () => {};
  const holder = new THREE.Group();
  holder.name = 'parade_snare';
  let on = true;
  const off = () => {
    if (!on) return;
    on = false; K.worn.delete(show); holder.removeFromParent();
    if (wearing.get(ch) === off) wearing.delete(ch);
  };
  const show = () => {
    if (K.gone) return off();
    const m = K.models.get('snare');
    if (!m || holder.parent) return;
    const body = instance(m);
    holder.add(body);
    holder.position.copy(m.wear);
    ch.object.add(holder);
    ch.wear!(holder, m.wear.clone());
  };
  wearing.set(ch, off);
  K.worn.add(show);
  show();
  return off;
}

export function paradeItem(i: ParadeItem): THREE.Object3D | null {
  const m = kit?.models.get(i);
  if (!m) return null;
  const g = instance(m);
  if (i === 'balloon') for (const o of g.children) o.position.sub(FITS.balloon.seat);
  return g;
}

export function throwFrom(ch: Character, out = new THREE.Vector3()) {
  ch.object.updateWorldMatrix(true, false);
  return ch.object.localToWorld(out.set(...THROW.from).multiplyScalar(scaleOf(ch)));
}
