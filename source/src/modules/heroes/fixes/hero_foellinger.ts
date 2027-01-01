import type { HeroFix } from '../fix.ts';
import { borrowed, guard, matOf, meshesOf, rails, remap, repaint, split, through, type Rail, type Tri } from './_quads.ts';

const PANEL = through([[0, 0], [60, 125], [135, 172], [153, 182], [200, 198], [255, 225]]);
const BALUSTER = through([[0, 0], [85, 140], [187, 192], [255, 240]]);
const DENTIL = through([[0, 0], [88, 140], [187, 190], [255, 240]]);

export function softenAtlas(px: Uint8ClampedArray, w: number, h: number) {
  remap(px, w, h, 1024, [512, 0, 792, 202], PANEL);
  remap(px, w, h, 1024, [792, 0, 1024, 156], PANEL);
  remap(px, w, h, 1024, [0, 896, 512, 1024], BALUSTER);
  remap(px, w, h, 1024, [512, 896, 1024, 960], DENTIL);
}

const RAILS = Array.from({ length: 9 }, (_, i): Rail => ({ from: [-8.82 + 2.1 * i, 0.38, -28.43], to: [-8.82 + 2.1 * i, 2.21, -24.08], posts: 4, drop: 1.05, thick: 0.02 }));

const strip = (t: Tri) => t.z > -28.8 && t.z < -23.6 && t.y < 2.6 && t.r < 0.25 && RAILS.some((r) => Math.abs(t.x - r.from[0]) < 0.1);

const fix: HeroFix = {
  revisions: ['2026-12-29T07:16:05Z', '2026-12-29T10:20:29Z'],
  sharp: /^emissive_dome$/,
  model: guard(async (scene, at) => {
    if (at.level !== 1) return;
    scene.updateMatrixWorld(true);
    let walk: ReturnType<typeof borrowed> | undefined;
    for (const m of meshesOf(scene, /^lib_paint__cd2ccbc$/)) {
      if (!m.geometry.attributes.color || !m.geometry.attributes.uv) continue;
      const src = matOf(m);
      walk ??= borrowed(src, 'sidewalk', [src.color.r, src.color.g, src.color.b]);
      split(m, walk, (t) => t.y < 2.5 && t.r > 0.45 && t.r < 0.7 && Math.max(t.r, t.g, t.b) - Math.min(t.r, t.g, t.b) < 0.06);
    }
    for (const m of meshesOf(scene, /^shr_hdtrim__cc4b9a4$/)) {
      if (!m.geometry.attributes.uv1 || matOf(m).aoMap?.channel !== 1) continue;
      split(m, matOf(m), (t) => t.nz < -0.7 && t.x > -10 && t.x < 9.2 && t.z > -28.4 && t.z < -24.3 && t.y < 1.35, (g) => {
        const uv = g.attributes.uv1;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.2422, 0.0234);
      });
    }
    for (const m of meshesOf(scene, /^lib_paint__cd2ccbc$/)) {
      const parent = m.parent;
      if (parent && m.geometry.attributes.color && split(m, matOf(m), strip)) parent.remove(parent.children[parent.children.length - 1]);
    }
    rails(scene, /^lib_paint__cd2ccbc$/, RAILS, [0.08, 0.07, 0.07], [0.2422, 0.0234]);
    await repaint(meshesOf(scene, /^emissive_dome$/).map(matOf), softenAtlas);
  }),
};
export default fix;
