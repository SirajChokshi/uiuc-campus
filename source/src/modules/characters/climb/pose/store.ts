import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from './lane.ts';

const T: N = TSL;
const { float, floor, int, ivec2, vertexIndex } = T;

export const KEPT = ['aCorrect', 'aCorrect2', 'aCorrectN', 'aBreath', 'aCloth', 'aHairMove', 'aHairKeep', 'aDeform', 'aDeform2', 'aFit', 'aFaceLid', 'aFaceA', 'aFaceB', 'aFaceC', 'aFaceD', 'aFaceE', 'aSim0', 'aSimN0'] as const;
export type Kept = (typeof KEPT)[number];
const WIDE = 1024;
const FIELD = 'surfPose';
const HEAD = KEPT.length + 1;

const marked = new WeakSet<object>();
const textures = new WeakMap<object, THREE.DataTexture>(), layouts = new WeakMap<object, readonly Kept[]>();
export const isMarked = (g: THREE.BufferGeometry | undefined) => !!g && marked.has(g.attributes);

const swung = new WeakSet<object>();
export const markSwung = (g: THREE.BufferGeometry) => { swung.add(g.attributes); };
export const isSwung = (g: THREE.BufferGeometry) => swung.has(g.attributes);

export const mark = (g: THREE.BufferGeometry) => { marked.add(g.attributes); };

export function wear(mat: THREE.Material, g: THREE.BufferGeometry | undefined) {
  if (!g || !marked.has(g.attributes)) return false;
  let t = textures.get(g.attributes);
  if (!t) {
    const n = g.attributes.position.count, held: Float32Array[] = [], slot = KEPT.map((k) => {
      const a = (g.attributes[k] as THREE.BufferAttribute | undefined)?.array as Float32Array | undefined;
      if (!a) return -1;
      g.deleteAttribute(k);
      return a.some((v) => v !== 0) ? held.push(a) - 1 : -1;
    });
    layouts.set(g.attributes, KEPT.filter((_, c) => slot[c] >= 0));
    const per = held.length, rows = Math.max(1, Math.ceil((HEAD + n * per) / WIDE)), data = new Float32Array(rows * WIDE * 4);
    slot.forEach((s, c) => { data[c * 4] = s < 0 ? KEPT.length : HEAD + s; data[c * 4 + 1] = s < 0 ? 0 : per; });
    held.forEach((a, s) => { for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) data[(HEAD + i * per + s) * 4 + j] = a[i * 4 + j]; });
    t = new THREE.DataTexture(data, WIDE, rows, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    textures.set(g.attributes, t);
    const own = t;
    g.addEventListener('dispose', () => own.dispose());
  }
  (mat as N)[FIELD] = t;
  return true;
}

const store: N = T.reference(`material.${FIELD}`, 'texture', null);

export const layoutOf = (g: THREE.BufferGeometry): readonly Kept[] => layouts.get(g.attributes) ?? [];

let known: readonly Kept[] | null = null;
export function reading(layout: readonly Kept[] | null) { known = layout; }
export const holds = (k: Kept) => !known || known.includes(k);
export const surely = (k: Kept) => !!known && known.includes(k);

export function read(k: Kept): N {
  if (known) {
    const s = known.indexOf(k);
    if (s < 0) return T.vec4(0);
    const at = float(vertexIndex).mul(known.length).add(HEAD + s).toVar(), y = floor(at.add(0.5).div(WIDE)).toVar();
    return store.load(ivec2(int(at.sub(y.mul(WIDE))), int(y)));
  }
  const where = store.load(ivec2(int(KEPT.indexOf(k)), int(0))).xy;
  const at = float(vertexIndex).mul(where.y).add(where.x);
  const y = floor(at.add(0.5).div(WIDE));
  return store.load(ivec2(int(at.sub(y.mul(WIDE))), int(y)));
}
