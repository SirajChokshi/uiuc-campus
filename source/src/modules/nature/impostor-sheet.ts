import type * as THREE from 'three/webgpu';
import { writeTexels } from '../../core/canvas-atlas.ts';
import { packNormals } from './hillclimb/gpu-vegmem-sheet.ts';
import { packSheet } from './hillclimb/mem-tmaps.ts';
import { VIEWS, insert, type Baked, type assemble } from './impostor.ts';
import { once } from './once.ts';

export function keepSheet(renderer: THREE.WebGPURenderer, { albedo, normal, sheet, baked }: { albedo: THREE.Texture; normal: THREE.Texture; sheet: ReturnType<typeof assemble>; baked?: readonly boolean[] }, tile: number) {
  let up = false;
  const packed = packSheet(albedo, sheet, tile, baked), bent = packNormals(normal, sheet, tile, baked);
  const sent = (other: THREE.Texture) => { up = true; renderer.initTexture(other); };
  once(renderer, albedo, () => sent(normal));
  once(renderer, normal, (none) => { sheet.normal = none; sent(albedo); });
  const perRow = sheet.w / (tile * VIEWS);
  return (i: number, b: Baked) => {
    if (!up) {
      insert(sheet, i, b, tile);
      packed?.note(i); bent?.note(i);
      albedo.needsUpdate = normal.needsUpdate = true;
      return;
    }
    const put = (t: THREE.Texture, from: Uint8Array, l: number) => {
      const w = (tile * VIEWS) >> l, h = tile >> l;
      writeTexels(renderer, t, from, (i % perRow) * w, Math.floor(i / perRow) * h, w, h, l);
    };
    if (!packed?.take(i, b)) for (let l = 0; tile >> l; l++) put(albedo, b.albedo[l].data, l);
    if (bent?.take(i, b)) return;
    put(normal, b.normal, 0);
    normal.needsUpdate = true;
  };
}
