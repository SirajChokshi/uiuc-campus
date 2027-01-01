
import type { XZ } from './data.ts';
import type { PortalSpec } from './portals.ts';

interface Known { assets: string[]; at: XZ; spec: PortalSpec }

const KNOWN: Known[] = [
  { assets: ['hero_altgeld', 'int_altgeld'], at: [-100.85, -229.2], spec: { kind: 'double', finish: 'glazed_wood', leaves: 2, width: 1.9, height: 2.7, inset: 1.25 } },
  { assets: ['hero_eceb', 'int_eceb'], at: [-49.33, -823.87], spec: { kind: 'glass', leaves: 2, width: 1.8, height: 2.45, color: '#9ea3a7', offsets: [-3.75, 3.75], vestibule: true } },
  { assets: ['hero_lincoln_hall', 'int_lincoln_hall'], at: [-52.75, 98.21], spec: { kind: 'double', finish: 'glazed_wood', leaves: 2, width: 1.84, height: 2.8, color: '#6b4a32', vestibule: true } },
  { assets: ['hero_cif', 'int_cif'], at: [-124.85, -545.6], spec: { kind: 'glass', leaves: 2, width: 1.82, height: 2.5, vestibule: true } },
  { assets: ['hero_cif', 'int_cif'], at: [-57.85, -545.86], spec: { kind: 'glass', leaves: 2, width: 1.82, height: 2.5, vestibule: true } },
  { assets: ['int_illini_union'], at: [-1.68, -255.71], spec: { kind: 'double', finish: 'glazed_wood', leaves: 2, width: 1.5, height: 2.7 } },
];

export function surveyed(asset: string | undefined, at: XZ): PortalSpec | undefined {
  return asset ? KNOWN.find((k) => k.assets.includes(asset) && Math.hypot(k.at[0] - at[0], k.at[1] - at[1]) < 0.3)?.spec : undefined;
}
