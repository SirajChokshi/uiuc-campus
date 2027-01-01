
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { bakeWaves, calmTexels } from './water-leap-load.ts';
import { T, type N } from './water-surface.ts';
import type { WaterSkins } from './water-tex.ts';
import { spare } from '../../../core/hillclimb/mem/spare.ts';

const { dot, max, min, float } = T;

const STRETCH = 2;

function levelOf(dx: N, dy: N, n: N): N {
  const a = dot(dx, dx), b = dot(dy, dy);
  const side = max(max(a, b).mul(1 / (STRETCH * STRETCH)), min(a, b));
  return T.log2(max(side.mul(n).mul(n), 1e-6)).mul(0.5);
}

export function softTexture(t: THREE.DataTexture): N {
  const root = T.texture(t), sample = root.sample, n = float((t.image as { width: number }).width);
  root.sample = (uv: N) => {
    const s = sample.call(root, uv);
    s.grad = (dx: N, dy: N) => s.level(levelOf(dx, dy, n));
    return s;
  };
  return root;
}

export function softSkins(skins: WaterSkins): WaterSkins {
  const soft = (read: WaterSkins['color']) => (i: number | N, st: N, dx?: N, dy?: N): N => {
    const s = read.call(skins, i, st, dx, dy);
    if (!s.gradNode) return s;
    s.levelNode = levelOf(s.gradNode[0], s.gradNode[1], float(T.textureSize(s.getBase(), T.int(0)).x));
    s.gradNode = null;
    return s;
  };
  return Object.assign(Object.create(skins) as WaterSkins, { color: soft(skins.color), detail: soft(skins.detail) });
}

const tiles = new Map<string, { tex: THREE.DataTexture; ready: Promise<void> }>();

export function waveTile(ctx: Ctx, n: number, aniso: number, tiled: (d: Uint8Array, n: number, aniso: number) => THREE.DataTexture, here: (n: number) => Uint8Array): THREE.DataTexture {
  const key = `${n}/${aniso}`;
  let t = tiles.get(key);
  if (!t) {
    const tex = tiled(calmTexels(n), n, aniso);
    tex.name = 'water.leap.waves';
    const ready = bakeWaves(n, here).then((d) => { (tex.image as { data: Uint8Array }).data = d; tex.needsUpdate = true; spare(tex, ctx.renderer); });
    tiles.set(key, (t = { tex, ready }));
  }
  const { ready } = t;
  ctx.chunks?.alongside?.push(() => ready);
  return t.tex;
}
