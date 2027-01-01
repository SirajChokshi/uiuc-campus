// r-refl glass: shared optics (reflGlass, reflWave), the balance of shop glass and the shading of facade glass.
// facade.js hosts the facade shading, so it holds with or without a baked reflection source.
// Rooms behind the glass come from glass*.jpg in ultra/facade (or ultra/r-refl), baked by bake/r-refl-glass.mjs.
import { OPTICS } from './r-refl-glass-optics.js';
import { ATLAS as A } from './r-refl-glass-atlas.js';
import { shadeWGSL, facadeLink } from './r-refl-glass-shade.js';
import { shopWGSL } from './r-refl-glass-shop.js';
import { liftShop } from './r-refl-glass-lift.js';
import { balanceWGSL, glassOn, glassQuery } from './r-glass-balance.js';
import { streetWGSL, mirrorWGSL } from './facade-wgsl.js';

const PACK = /* wgsl */`
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var o: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  textureStore(o, p, vec4f(textureLoad(a, p, 0).rgb, textureLoad(b, p, 0).r));
}`;
const DOWN = /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(g.xy) * 2;
  textureStore(dst, vec2i(g.xy), (textureLoad(src, p, 0) + textureLoad(src, p + vec2i(1, 0), 0) + textureLoad(src, p + vec2i(0, 1), 0) + textureLoad(src, p + vec2i(1, 1), 0)) * 0.25);
}`;

async function loadAtlas(ctx, more) {
  const d = ctx.device;
  // The atlas lies beside facade's table, at the top of r-refl's folder or in its first street's.
  let dir, meta;
  for (dir of ['ultra/facade/', 'ultra/r-refl/', ...(more ? [`ultra/r-refl/${more}`] : [])]) { meta = await ctx.app.get(dir + 'glass.json').then((r) => r.json()).catch(() => null); if (meta) break; }
  if (!meta) throw new Error('glass.json missing');
  const img = (f) => ctx.app.get(dir + f).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const pipe = (code) => d.createComputePipelineAsync({ layout: 'auto', compute: { module: d.createShaderModule({ code }), entryPoint: 'main' } });
  const [a, b, pack, down] = await Promise.all([img('glass.jpg'), img('glass-aux.jpg'), pipe(PACK), pipe(DOWN)]);
  const bind = (p, list) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map((resource, binding) => ({ binding, resource })) });
  const temp = [a, b].map((i) => { const t = d.createTexture({ size: [i.width, i.height], format: 'rgba8unorm', usage: 0x16 }); d.queue.copyExternalImageToTexture({ source: i }, { texture: t }, [i.width, i.height]); return t; });
  const T = d.createTexture({ label: 'r-refl-glass', size: [a.width, a.height], format: 'rgba8unorm', mipLevelCount: A.MIPS, usage: 0x0e });
  const lv = (m) => T.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const enc = d.createCommandEncoder(), pass = enc.beginComputePass();
  pass.setPipeline(pack); pass.setBindGroup(0, bind(pack, [temp[0].createView(), temp[1].createView(), lv(0)])); pass.dispatchWorkgroups(T.width / 8, T.height / 8);
  pass.setPipeline(down);
  for (let m = 1; m < A.MIPS; m++) { pass.setBindGroup(0, bind(down, [lv(m - 1), lv(m)])); pass.dispatchWorkgroups(Math.ceil((T.width >> m) / 8), Math.ceil((T.height >> m) / 8)); }
  pass.end(); d.queue.submit([enc.finish()]);
  a.close(); b.close();
  d.queue.onSubmittedWorkDone().then(() => temp.forEach((t) => t.destroy()));
  return { view: T.createView(), mean: meta.mean, mb: (T.width * T.height * 4 * 1.333) / 1e6 };
}

export async function glass(ctx, { on, gi, low = false, dir = '' }) {
  glassQuery(ctx.Q);
  if (ctx.shared.refl) { ctx.shared.refl.shopGlass = true; ctx.shared.refl.glass = { on, low, dir }; }
  return {
    bindings: [],
    wgsl: OPTICS + (glassOn() ? balanceWGSL({ on, gi }) : liftShop(shopWGSL({ on, gi }))),
    stats: () => ({ glassTier: low ? 'low' : 'high' }),
  };
}

/** Code and bindings that shade facade panes. on(part) is facade's cost switch. */
export async function facadeGlass(ctx, { on, low, rows }) {
  const refl = ctx.shared.refl, host = refl?.glass, gi = !!ctx.shared.gi, lite = low || !!host?.low;
  let atlas = null;
  if (!lite) try { atlas = await loadAtlas(ctx, host?.dir); } catch (e) { console.warn('facade: no room atlas, glass shows plain interiors', e); }
  return {
    bindings: atlas ? [['var reflGT: texture_2d<f32>', { texture: {} }, atlas.view]] : [],
    wgsl: (host ? '' : OPTICS) + streetWGSL + mirrorWGSL({ refl: !!refl, either: !!refl?.either })
      + shadeWGSL({ on: host?.on ?? (() => 'true'), gi, rooms: !!atlas, mean: atlas?.mean, low: lite }) + facadeLink({ on, rows, spandrel: ctx.Q?.get('dfacade2') !== '0' }),
    mb: atlas ? +atlas.mb.toFixed(1) : 0,
  };
}
