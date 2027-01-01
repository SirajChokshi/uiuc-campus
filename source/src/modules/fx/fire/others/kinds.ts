import type { V3 } from '../../../../core/physics.ts';
import type { FirePatch, FireSpec, Fuel, PatchShape } from '../api.ts';
import { FUELS } from '../fuels.ts';

export type OtherKind =
  | 'fireplace' | 'hearth' | 'stove' | 'candle' | 'lantern' | 'wok' | 'tandoor' | 'oven' | 'spit' | 'smoker' | 'kiln'
  | 'firepit' | 'firetable' | 'campfire' | 'bonfire' | 'torch' | 'grill' | 'burner'
  | 'flare' | 'explosion' | 'police' | 'pursuit' | 'electric' | 'smoke' | 'smokescreen' | 'steam' | 'ember';

export type OtherSize = number | { width: number; length?: number; height?: number };

export interface OtherShape { width: number; length: number; height: number }

type Layout = 'bed' | 'ring' | 'row' | 'point' | 'jet' | 'scatter';
interface Kind {
  fuel: Fuel;
  layout: Layout;
  kept?: boolean;
  size: readonly [number, number, number];
  spec?: Partial<FireSpec>;
}

const STILL = { smoke: 0, light: 0, age: 2, priority: -0.2 };
const KEPT = { age: 2, priority: -0.2 };

export const KINDS: Record<OtherKind, Kind> = {
  fireplace: { fuel: 'hearth', layout: 'bed', kept: true, size: [0.6, 0.2, 0.4], spec: { ...STILL, embers: 0.5, shimmer: 0.5 } },
  hearth: { fuel: 'hearth', layout: 'bed', kept: true, size: [0.8, 0.35, 0.5], spec: { ...STILL, embers: 0.6, shimmer: 0.5 } },
  stove: { fuel: 'hearth', layout: 'bed', kept: true, size: [0.16, 0.08, 0.12], spec: { ...STILL, embers: 0.2, shimmer: 0.3 } },
  candle: { fuel: 'candle', layout: 'point', size: [0.02, 0.02, 0.05], spec: { ...STILL, embers: 0, shimmer: 0, soot: 0 } },
  lantern: { fuel: 'candle', layout: 'point', size: [0.025, 0.025, 0.07], spec: { ...STILL, embers: 0, shimmer: 0, soot: 0, priority: 0.2 } },
  wok: { fuel: 'gas', layout: 'ring', kept: true, size: [0.3, 0.3, 0.18], spec: { ...STILL, heat: 0.9, embers: 0, shimmer: 0.6 } },
  tandoor: { fuel: 'hearth', layout: 'ring', kept: true, size: [0.35, 0.35, 0.25], spec: { ...STILL, embers: 0.5, shimmer: 0.6 } },
  oven: { fuel: 'hearth', layout: 'bed', kept: true, size: [0.6, 0.1, 0.16], spec: { ...STILL, embers: 0.2, shimmer: 0.3 } },
  spit: { fuel: 'gas', layout: 'row', kept: true, size: [0.3, 0.08, 0.6], spec: { ...STILL, embers: 0, shimmer: 0.5 } },
  smoker: { fuel: 'wood', layout: 'bed', kept: true, size: [0.4, 0.25, 0.1], spec: { heat: 0.4, smoke: 0.15, soot: 0.25, embers: 0.3, light: 0, age: 2, priority: -0.2 } },
  kiln: { fuel: 'hearth', layout: 'bed', kept: true, size: [0.08, 0.05, 0.08], spec: { ...STILL, embers: 0, shimmer: 0.3 } },
  firepit: { fuel: 'wood', layout: 'ring', kept: true, size: [0.7, 0.7, 0.6], spec: { ...KEPT, smoke: 0.3, embers: 0.7 } },
  firetable: { fuel: 'gas', layout: 'ring', kept: true, size: [0.6, 0.6, 0.45], spec: { ...KEPT, smoke: 0, embers: 0, light: 0 } },
  campfire: { fuel: 'wood', layout: 'ring', kept: true, size: [0.8, 0.8, 0.9], spec: { age: 2 } },
  bonfire: { fuel: 'wood', layout: 'ring', size: [2, 2, 2.6], spec: { age: 2, embers: 1.3 } },
  torch: { fuel: 'wood', layout: 'point', size: [0.08, 0.08, 0.35], spec: { smoke: 0.25, soot: 0.7, embers: 0.4, age: 1 } },
  grill: { fuel: 'wood', layout: 'row', kept: true, size: [0.6, 0.4, 0.15], spec: { heat: 0.6, smoke: 0.4, soot: 0.2, embers: 0.4, age: 2, priority: -0.2 } },
  burner: { fuel: 'gas', layout: 'ring', kept: true, size: [0.2, 0.2, 0.08], spec: { smoke: 0, embers: 0, age: 1 } },
  flare: { fuel: 'flare', layout: 'jet', size: [0.04, 0.04, 0.3], spec: { tint: [1, 0.08, 0.06], smoke: 0.6, linger: 1.4, embers: 0.8, age: 1, priority: -0.1 } },
  explosion: { fuel: 'fuel', layout: 'scatter', size: [3, 3, 1.6], spec: { heat: 0.8, smoke: 1.2, duration: 5, priority: 0.6 } },
  police: { fuel: 'fuel', layout: 'scatter', size: [1.6, 1.2, 1.4], spec: { smoke: 1.1, priority: 0.2 } },
  pursuit: { fuel: 'fuel', layout: 'row', size: [2.4, 0.6, 1.1], spec: { smoke: 0.9, clear: 0.5, priority: 0.2 } },
  electric: { fuel: 'electric', layout: 'bed', size: [0.4, 0.3, 0.5], spec: { heat: 0.8 } },
  smoke: { fuel: 'trash', layout: 'bed', size: [0.8, 0.8, 0.5], spec: { heat: 0, smoke: 0.8, soot: 0.7, embers: 0, light: 0 } },
  steam: { fuel: 'trash', layout: 'bed', size: [0.15, 0.15, 0.3], spec: { heat: 0, smoke: 0, steam: 0.5, soot: 0, embers: 0, light: 0, shimmer: 0, linger: 0.4, priority: -0.2 } },
  ember: { fuel: 'wood', layout: 'point', size: [0.06, 0.06, 0.14], spec: { smoke: 0, embers: 1.2, light: 0, shimmer: 0.2, age: 1, priority: 0.1 } },
  smokescreen: { fuel: 'trash', layout: 'row', size: [3, 1, 0.5], spec: { heat: 0, smoke: 1.3, soot: 0.15, linger: 1.8, embers: 0, light: 0 } },
};

const fin = (v: number | undefined, d: number) => (v !== undefined && Number.isFinite(v) && v > 0 ? v : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function shapeOf(kind: OtherKind, size?: OtherSize): OtherShape {
  const [w, l, h] = KINDS[kind].size;
  if (typeof size === 'number') {
    const k = clamp(fin(size, w) / w, 0.2, 12);
    return { width: w * k, length: l * k, height: h * Math.pow(k, 0.65) };
  }
  const width = clamp(fin(size?.width, w), 0.01, 30), k = width / w;
  return { width, length: clamp(fin(size?.length, l * k), 0.01, 30), height: clamp(fin(size?.height, h * Math.pow(k, 0.65)), 0.02, 15) };
}

const DRAWN = 1;

export function heightFor(fuel: Fuel, shape: PatchShape, width: number, length: number, tall: number, heat = 1) {
  const w = Math.max(0.02, Math.min(width, length)), l = Math.max(0.02, width, length);
  const d = shape === 'seam' ? Math.min(l, 0.4 + w * 3) : shape === 'opening' ? l : Math.sqrt(w * Math.min(l, w * 2.5));
  const k = Math.max(0.2, heat), drawn = DRAWN * (shape === 'jet' ? 1.5 : 1);
  return tall / (FUELS[fuel].height * Math.pow(d, 0.65) * (0.35 + 0.65 * k) * drawn);
}

const patch = (fuel: Fuel, shape: PatchShape, at: V3, width: number, length: number, tall: number, heat: number, o: Partial<FirePatch> = {}): FirePatch => {
  const w = Math.max(0.02, width), l = Math.max(0.02, length);
  return { at, width: w, length: l, shape, height: heightFor(fuel, shape, w, l, tall, heat), ...o };
};

const jitter = (k: number) => { const v = Math.sin(k * 91.7 + 17.3) * 43758.5; return v - Math.floor(v); };

export function keptPatches(fuel: Fuel, w: number, l: number, h: number, heat = 1, round = false): FirePatch[] {
  const list: FirePatch[] = [];
  if (FUELS[fuel].bed > 0 && Math.max(w, l) > 0.15) list.push({ at: { x: 0, y: 0, z: 0 }, width: w, length: l, shape: 'area', height: 0 });
  const wide = clamp(Math.min(w, l * 1.3, h * 0.8, 0.28), 0.03, 0.28), side = Math.max(0.02, wide * 0.8);
  const add = (x: number, z: number, k: number) => { list.push(patch(fuel, 'point', { x, y: 0, z }, side, side, h * k * 0.88, heat)); };
  if (round || (w < l * 1.8 && l > 0.2)) {
    const n = clamp(Math.round((w * l) / 0.03), 4, 9), rx = Math.max(0, w / 2 - wide * 0.5), rz = Math.max(0, l / 2 - wide * 0.5);
    add(0, 0, 1);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + 0.4, r = Math.sqrt((i + 1) / n);
      add(Math.cos(a) * rx * r, Math.sin(a) * rz * r, (0.95 - 0.4 * r * r) * (0.85 + 0.2 * jitter(i)));
    }
    return list;
  }
  const n = clamp(Math.round(w / Math.max(0.04, wide * 0.6)), 2, 14), reach = Math.max(0, w / 2 - wide * 0.6);
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    add(u * reach, (i % 2 ? 0.25 : -0.25) * Math.max(0, l - wide), (1.02 - 0.35 * u * u) * (0.82 + 0.2 * jitter(i + 3)));
  }
  return list;
}

export function otherPatches(kind: OtherKind, size: OtherShape, heat = KINDS[kind].spec?.heat ?? 1, out?: V3): FirePatch[] {
  const { fuel, layout, kept } = KINDS[kind], { width: w, length: l, height: h } = size;
  if (kept && (layout === 'bed' || layout === 'row' || layout === 'ring')) return keptPatches(fuel, w, l, h, heat, layout === 'ring' && l > w * 0.6);
  switch (layout) {
    case 'point':
      return [patch(fuel, 'point', { x: 0, y: 0, z: 0 }, w, l, h, heat)];
    case 'jet':
      return [patch(fuel, 'jet', { x: 0, y: 0, z: 0 }, w, l, h, heat, { out: out ?? { x: 0, y: 1, z: 0 } })];
    case 'bed':
      return [patch(fuel, w > l * 2.5 ? 'seam' : 'area', { x: 0, y: 0, z: 0 }, w, l, h, heat)];
    case 'row': {
      const n = clamp(Math.round(w / Math.max(l, 0.15)), 2, 5);
      return Array.from({ length: n }, (_, i) => {
        const u = (i + 0.5) / n - 0.5;
        return patch(fuel, 'area', { x: u * w, y: 0, z: (jitter(i + 3) - 0.5) * l * 0.2 }, (w / n) * 1.1, l * 0.85, h * (0.8 + 0.3 * jitter(i + 9)), heat, { catches: Math.abs(u) * 0.8 });
      });
    }
    case 'ring': {
      if (w < 0.3) return [patch(fuel, 'point', { x: 0, y: 0, z: 0 }, w * 0.7, l * 0.7, h, heat), patch(fuel, 'point', { x: w * 0.15, y: 0, z: 0 }, w * 0.4, l * 0.4, h * 0.7, heat), patch(fuel, 'point', { x: -w * 0.15, y: 0, z: l * 0.1 }, w * 0.4, l * 0.4, h * 0.6, heat)];
      const n = w > 1.2 ? 5 : 3, list = [patch(fuel, 'area', { x: 0, y: 0, z: 0 }, w * 0.65, l * 0.65, h, heat)];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.4;
        list.push(patch(fuel, 'area', { x: Math.cos(a) * w * 0.24, y: 0, z: Math.sin(a) * l * 0.24 }, w * 0.45, l * 0.45, h * (0.55 + 0.15 * jitter(i)), heat, { catches: 0.1 + i * 0.1 }));
      }
      return list;
    }
    case 'scatter': {
      const list = [patch(fuel, 'area', { x: 0, y: 0, z: 0 }, w * 0.55, l * 0.55, h, heat)];
      for (let i = 0; i < 4; i++) {
        const a = i * 1.5708 + jitter(i + 5) * 0.4, r = 0.25 + jitter(i + 1) * 0.12, k = 0.3 + jitter(i + 7) * 0.15;
        list.push(patch(fuel, 'area', { x: Math.cos(a) * w * r, y: 0, z: Math.sin(a) * l * r }, w * k, l * k, h * (0.45 + jitter(i + 2) * 0.3), heat, { catches: 0.15 + i * 0.15 }));
      }
      return list;
    }
    default: { const never: never = layout; throw new Error(`unknown fire layout ${never}`); }
  }
}

export function otherLook(kind: OtherKind, size?: OtherSize): Partial<FireSpec> {
  const { fuel, spec } = KINDS[kind];
  const look: Partial<FireSpec> = { fuel, ...spec, patches: otherPatches(kind, shapeOf(kind, size)) };
  delete look.duration; delete look.age;
  return look;
}
