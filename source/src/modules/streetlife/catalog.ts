export interface KindSpec {
  size: [number, number, number];
  wall?: boolean;
  mount?: [number, number];
  high?: boolean;
    solid?: boolean;
    loose?: number;
    reach?: number;
}

export const KINDS = {
  dumpster: { size: [2.0, 1.5, 1.6], solid: true, loose: 0.05, reach: 1.3 },
  grease: { size: [1.2, 1.1, 0.8], solid: true, loose: 0.08 },
  cart: { size: [0.7, 1.15, 0.85], loose: 0.15 },
  pallets: { size: [1.25, 0.8, 1.05], solid: true, loose: 0.12 },
  trashbags: { size: [1.2, 0.75, 0.8], loose: 0.6, reach: 0.8 },
  boxes: { size: [1.1, 0.8, 0.8], loose: 0.4, reach: 0.8 },
  crates: { size: [0.9, 0.9, 0.5], loose: 0.2, reach: 0.8 },
  kegs: { size: [1.0, 0.6, 0.9], loose: 0.6, reach: 0.8 },
  cone: { size: [0.4, 0.7, 0.4], loose: 3, reach: 0.8 },
  condenser: { size: [1.0, 1.3, 1.2], wall: true, mount: [0, 0.9], solid: true },
  split_ac: { size: [0.9, 2.7, 0.4], wall: true, mount: [2.0, 2.65], high: true },
  gas_meter: { size: [0.6, 1.0, 0.4], wall: true, mount: [0, 1.0], reach: 0.7 },
  gas_bank: { size: [2.0, 1.45, 0.5], wall: true, mount: [0, 1.45] },
  electric_meter: { size: [0.35, 1.8, 0.25], wall: true, mount: [1.25, 1.7], reach: 0.7 },
  meter_bank: { size: [1.8, 2.1, 0.3], wall: true, mount: [0.7, 2.1] },
  power_box: { size: [0.7, 1.9, 0.35], wall: true, mount: [0.95, 1.85], reach: 0.8 },
  fdc: { size: [0.5, 0.9, 0.35], wall: true, mount: [0.4, 0.9], reach: 0.6 },
  newsbox: { size: [1.7, 1.2, 0.5], solid: true },
  litter_bin: { size: [0.65, 1.05, 0.65] },
  tree_grate: { size: [1.5, 0.02, 1.5], reach: 0.6 },
  transformer: { size: [1.2, 0.95, 1.2], solid: true },
  sign: { size: [0.4, 2.7, 0.1] },
  pedestal: { size: [0.3, 1.0, 0.3], reach: 0.8 },
  cabinet: { size: [1.0, 1.4, 0.5], solid: true },
  bollard: { size: [0.2, 1.1, 0.2], reach: 0.9 },
} satisfies Record<string, KindSpec>;

export type Kind = keyof typeof KINDS;
export const specOf = (k: Kind): KindSpec => KINDS[k];
export const isKind = (k: unknown): k is Kind => typeof k === 'string' && Object.hasOwn(KINDS, k);

export interface Variant { id: string; kind: Kind; w: number; h: number; d: number; base?: number;   weight?: number; mount?: [number, number] }

export function mountOf(v: Variant): [number, number] | undefined {
  const m = specOf(v.kind).mount;
  if (m && v.mount) return v.mount;
  if (!m || !v.base || v.base < 0.15) return m;
  return [v.base, v.h];
}
