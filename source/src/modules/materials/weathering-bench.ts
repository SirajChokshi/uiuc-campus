import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../core/types.ts';
import type { TslNode as N } from './weathering.ts';

export function bench(ctx: Ctx, [x, z]: [number, number]) {
  const lib = ctx.services.materials, W = lib.weathering!, T: N = TSL;
  const y = (ctx.services.world?.groundY(x, z) ?? 0) + 80, g = new THREE.Group();
  const quad = (w: number, h: number) => {
    const q = new THREE.PlaneGeometry(w, h), uv = q.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    return q;
  };
  ['brick_red', 'concrete', 'limestone', 'stucco'].forEach((k, i) => {
    const m = new THREE.Mesh(quad(5.6, 6), W.apply(lib.clone(k), { age: 1, groundY: y, topY: y + 6 }));
    m.position.set(x - 9 + i * 6, y + 3, z); g.add(m);
  });
  ['sidewalk', 'asphalt', 'grass', 'pavers'].forEach((k, i) => {
    const src = lib.get(k), info = lib.info(k), img = src.map!.image as { data: Uint8Array; width: number };
    const nrm = (src.normalMap!.image as { data: Uint8Array }).data, orm = (src.roughnessMap!.image as { data: Uint8Array }).data;
    const m = new THREE.MeshStandardNodeMaterial();
    const r = T.float(0.8).toVar();
    m.colorNode = T.Fn(() => {
      const uv = T.uv(), tuv = uv.div(T.vec2(...info.tileSize)).toVar(), dx = T.dFdx(tuv).toVar(), dy = T.dFdy(tuv).toVar();
      const tiling = W.findTiling(img.data, nrm, orm.length === img.data.length ? orm : null, img.width, 'auto') ?? (i === 0 ? { kind: 'courses' as const, joints: [0.2, 0.5, 0.7, 0.9], step: 0.25 } : { kind: 'cells' as const, cols: 2, rows: 2, u: 0.1, v: 0.1 });
      const f = W.field(T.positionWorld.xz, undefined, undefined, 3);
      const read = (q: N, a: N, b: N) => T.texture(src.map, q).grad(a, b);
      const c = W.sample(f, read, tuv, dx, dy, tiling);
      const packed = W.packTiling(tiling);
      const again = T.texture(src.map, W.rearrangePacked(tuv, T.vec4(...packed.slice(0, 4)), T.vec4(...packed.slice(4, 8)))).grad(dx, dy);
      const o = W.ground(f, { color: T.mix(c.rgb, again.rgb, 0.01), rough: info.roughness, kind: W.kindOf(k), age: 1, cavity: 0.1, mottle: 1, edge: uv.x, slab: i ? undefined : 2, traffic: 0.2 });
      r.assign(o.rough);
      return o.color;
    })();
    m.roughnessNode = r;
    const p = new THREE.Mesh(quad(5.6, 8), m);
    p.rotation.x = -Math.PI / 2; p.position.set(x - 9 + i * 6, y, z + 4); g.add(p);
  });
  ctx.scene.add(g);
  return [x + 3, y + 5, z + 17, x, y + 1.8, z + 2];
}
