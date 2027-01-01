import type { LayerDef } from './layer.ts';

export const SHARED: LayerDef[] = [
  { id: 'concrete', scans: ['mat_concrete_plain'], key: 'concrete', tile: 3, color: 0x9c978e, rough: 0.88, vary: 0.6, loose: true, age: 'grime' },
  { id: 'precast', scans: ['mat_concrete_precast'], key: 'concrete', tile: 3, color: 0xa8a49b, rough: 0.85, vary: 0.5, age: 'grime' },
  { id: 'tinted', scans: ['mat_concrete_plain'], key: 'concrete', tile: 3, recolor: 0xd0d0d0, contrast: 0.6, rough: 0.85, vary: 0.5, loose: true, age: 'grime' },
  { id: 'stone', scans: ['mat_stone_rubble'], key: 'limestone', tile: 2.5, color: 0x9a9080, rough: 0.9, vary: 0.5, age: 'grime' },
  { id: 'brick', key: 'brick_red', tile: 2, color: 0x8a4632, rough: 0.9, vary: 0.4, age: 'grime' },
  { id: 'ballast', key: 'gravel', tile: 1.6, color: 0x77716a, rough: 0.95, vary: 0.9, loose: true, age: 'grime', bump: 1.1 },
  { id: 'earth', key: 'dirt', tile: 4, color: 0x6e5a44, rough: 0.97, vary: 1, loose: true, age: 'none' },
  { id: 'turf', key: 'grass', tile: 4, color: 0x56702e, rough: 0.95, vary: 1, loose: true, age: 'none' },
  { id: 'timber', key: 'wood', tile: 2, color: 0x7a5a3e, rough: 0.85, vary: 0.4, age: 'grime' },
  { id: 'steel', scans: ['mat_steel_brushed'], key: 'steel', tile: 1.5, recolor: 0xe0e0e0, contrast: 0.7, rough: 0.5, metal: 0.55, vary: 0.4, loose: true, age: 'rust' },
  { id: 'painted', scans: ['mat_steel_brushed'], key: 'paint', tile: 1.5, recolor: 0xe0e0e0, contrast: 0.4, rough: 0.55, metal: 0.1, vary: 0.3, loose: true, age: 'rust' },
  { id: 'rust', scans: ['mat_steel_brushed'], key: 'steel', tile: 1.5, recolor: 0x6a4430, contrast: 0.9, rough: 0.85, metal: 0.15, vary: 0.8, loose: true, age: 'grime' },
  { id: 'sheetmetal', scans: ['mat_metal_corrugated'], key: 'roof_metal', tile: 2, recolor: 0xe0e0e0, contrast: 0.7, rough: 0.5, metal: 0.4, vary: 0.4, age: 'rust' },
  { id: 'louver', scans: ['mat_louver_metal'], key: 'metal_panel', tile: 1.5, recolor: 0xc8c8c8, contrast: 0.9, rough: 0.6, metal: 0.3, age: 'grime' },
  { id: 'matte', key: 'paint', tile: 2, recolor: 0xe0e0e0, contrast: 0.15, rough: 0.45, vary: 0.1, age: 'grime' },
  { id: 'cloth', key: 'fabric', tile: 1.5, recolor: 0xe0e0e0, contrast: 0.6, rough: 0.95, vary: 0.4, age: 'grime' },
  { id: 'glass', key: 'glass_dark', tile: 2, recolor: 0x20262c, contrast: 0.3, rough: 0.12, metal: 0.6, age: 'none' },
  { id: 'lamp', key: 'paint', recolor: 0xe0e0e0, contrast: 0, rough: 0.3, glow: 1, age: 'none' },
  { id: 'beacon', key: 'paint', recolor: 0xe0e0e0, contrast: 0, rough: 0.3, glow: 2, age: 'none' },
];
