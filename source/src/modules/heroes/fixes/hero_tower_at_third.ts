import type * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { borrowed, linear, move, onLevel, type Onto, type RGB } from './_green.ts';

const BED = linear(0x66734b), PAVING: RGB = [0.48, 0.48, 0.45];

const fix: HeroFix = {
  revisions: ['2026-12-29T07:09:04Z'],
  model: onLevel(1, (scene) => {
    const onto = new Map<THREE.Material, Onto>();
    move(scene, /^pier_cladding$/, (f, m) => {
      if (f.su <= 0 || f.sv < f.su * 2.5 || Math.abs(f.n.y) > 0.3) return null;
      let to = onto.get(m);
      if (!to) onto.set(m, (to = { material: m, bands: (q) => Math.min(6, Math.max(2, Math.round(q.sv / (q.su * 1.28)))) }));
      return to;
    });
    const bed = borrowed('grass', linear(0x56663a), BED), paving = borrowed('sidewalk', linear(0x9a968e), PAVING);
    move(scene, /^emissive_panels$/, (f) => {
      if (f.n.y < 0.9 || f.mid.y > 1 || f.su < 500) return null;
      const [r, g, b] = f.color;
      if (Math.abs(r - BED[0]) + Math.abs(g - BED[1]) + Math.abs(b - BED[2]) < 0.02) return bed;
      return r > 0.35 && r >= b && r - b < 0.1 ? paving : null;
    });
  }),
};
export default fix;
