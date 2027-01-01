import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Mat } from '../mesher.ts';
import { GLASS_MAT, GLOW_MAT, GOODS_MAT, SHEET } from './stock-atlas.ts';
import { paintGoodsSteps } from './stock-paint.ts';
import { RETAIL_H, RETAIL_MAT, RETAIL_W } from './stock-retail.ts';
import { paintRetailSteps } from './stock-retail-paint.ts';

type N = any;
const T: N = TSL;

export const isGoods = (k: Mat) => k === GOODS_MAT || k === GLOW_MAT || k === GLASS_MAT || k === RETAIL_MAT;

const sheets = new Map<Mat, HTMLCanvasElement>();
export const paintedSheet = (of: Mat) => sheets.get(of === RETAIL_MAT ? RETAIL_MAT : GOODS_MAT);
export function goodsSheet(of: Mat = GOODS_MAT) {
  const k = of === RETAIL_MAT ? RETAIL_MAT : GOODS_MAT, p = painting(k);
  if (p) { while (!p.steps.next().done); done(k, p.sheet); }
  return sheets.get(k)!;
}
export function* paintingGoods(of: Mat, spread = false): Generator<void, void> {
  const k = of === RETAIL_MAT ? RETAIL_MAT : GOODS_MAT, p = painting(k, spread);
  if (!p) return;
  while (under.get(k) === p && !p.steps.next().done) yield;
  if (under.get(k) === p) done(k, p.sheet);
}
const under = new Map<Mat, { sheet: HTMLCanvasElement; steps: Generator<void, void> }>();
const done = (k: Mat, sheet: HTMLCanvasElement) => { sheets.set(k, sheet); under.delete(k); };
export const adoptSheet = (of: Mat, sheet: HTMLCanvasElement) => { const k = of === RETAIL_MAT ? RETAIL_MAT : GOODS_MAT; if (!sheets.has(k)) done(k, sheet); };
function painting(k: Mat, spread = false) {
  if (sheets.has(k)) return undefined;
  let p = under.get(k);
  if (p) return p;
  const retail = k === RETAIL_MAT, sheet = document.createElement('canvas');
  sheet.width = retail ? RETAIL_W : SHEET; sheet.height = retail ? RETAIL_H : SHEET;
  under.set(k, (p = { sheet, steps: (retail ? paintRetailSteps : paintGoodsSteps)((spread ? sheet.getContext('2d', { willReadFrequently: true }) : sheet.getContext('2d'))!) }));
  return p;
}

export function goodsMaterial(k: Mat, held: Map<Mat, THREE.Texture>, lit: (m: THREE.MeshStandardNodeMaterial, albedo: N) => THREE.Material): THREE.Material {
  const tint = T.attribute('color', 'vec3');
  if (k === GLASS_MAT) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0.3, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.userData.weather = false;
    const rim = T.pow(T.saturate(T.dot(T.normalView, T.positionViewDirection).abs()).oneMinus(), 2.0);
    m.colorNode = tint; m.emissiveNode = tint.mul(rim.mul(0.4).add(0.12));
    m.opacityNode = rim.mul(0.5).add(0.22);
    return m;
  }
  const of = k === RETAIL_MAT ? RETAIL_MAT : GOODS_MAT;
  let t = held.get(of) ?? (of === GOODS_MAT ? held.get(GLOW_MAT) : undefined);
  if (!t) {
    t = new THREE.CanvasTexture(goodsSheet(of));
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  }
  held.set(k, t);
  const tex: N = T.texture(t);
  if (k === GLOW_MAT) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.userData.weather = false;
    m.colorNode = tex.rgb.mul(tint).mul(1.25); m.opacityNode = tex.a; m.alphaTest = 0.4;
    return m;
  }
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  m.opacityNode = tex.a; m.alphaTest = 0.4;
  return lit(m, tex.rgb);
}
