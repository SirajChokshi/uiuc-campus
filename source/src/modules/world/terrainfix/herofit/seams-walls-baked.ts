import { VERSION, type Baked, type Fit } from './baked.ts';
import { SKIRT } from './seams-walls.ts';

export function freshSkirts(b: Baked | null | undefined, keyOf: (id: string) => string | undefined, grade: (x: number, z: number) => number): Float32Array {
  if (!b || b.version !== VERSION || !b.stamp || !Array.isArray(b.fits)) return new Float32Array(0);
  const out: number[] = [];
  for (const f of b.fits as (Fit & { skirt?: number[] })[]) {
    if (!Array.isArray(f.skirt) || !f.skirt.length || f.skirt.length % SKIRT || keyOf(f.id) !== f.of) continue;
    let same = true;
    for (let k = 0; k + 2 < f.probe.length; k += 3) if (!(Math.abs(grade(f.probe[k], f.probe[k + 1]) - f.probe[k + 2]) < 0.02)) same = false;
    if (same) for (const v of f.skirt) out.push(v);
  }
  return Float32Array.from(out);
}
