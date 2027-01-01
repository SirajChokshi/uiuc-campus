// Fine baked light on building fronts: reveals, sills, lintels, awnings, recesses, arcades and soffits.
// bake/gi-walls.mjs traces the merged geometry and keeps, in small bricks per facing, the ratio of traced light
// to what the 1.5 m volume gives. The emphasis on local contrast is applied to the voxels at load
// (gi-walls-codec.js), so a pixel takes two index reads, one filtered tap and little arithmetic.
// gi.tune({ wallsK }) or ?giwallsk= scales the correction live; ?giwallsdepth= sets the emphasis at load.
import { holds } from '../gatefix-files.js';
import { fl, v3 } from '../shade-gpu.js';
import { ready, layout, SPAN } from './gi-walls-codec.js';
import { chunks, reachOf, work, urlOf } from './plug.js';

const TUNE = { reach: [40, 65], low: [18, 28], depth: 1 };

/**
 * Chunks of a district-wide bake (version 7), each in a slab of one texture while near the eye. The first slices
 * hold, per slot, the chunk's origin and size in cells, then one slot number per block of the whole bake.
 */
function streamed(ctx, M, depth) {
  const { device, app } = ctx, TW = 256, TH = 128, C = M.chunks, reach = reachOf(app, TUNE.reach[1]), B = M.cell;
  const { chunks: _, ...shared } = M;
  const one = C.map((c) => {
    const m = { ...shared, size: [TW, TH, 0], grid: c.grid, cells: c.cells, voxels: c.voxels, shapes: M.shapes.map((s, i) => ({ n: s.n, count: c.counts[i] })) };
    m.size[2] = layout(m).depth;
    return m;
  });
  const slab = Math.max(...one.map((m) => m.size[2]));
  const boxes = C.map((c) => [c.grid.lo[0] * B, c.grid.lo[2] * B, (c.grid.lo[0] + c.grid.n[0] * 4) * B, (c.grid.lo[2] + c.grid.n[2] * 4) * B]);
  const mean = boxes.reduce((s, b) => s + (b[2] - b[0]) * (b[3] - b[1]), 0) / boxes.length;
  const x0 = Math.min(...C.map((c) => c.grid.lo[0])), z0 = Math.min(...C.map((c) => c.grid.lo[2]));
  const gw = Math.ceil((Math.max(...C.map((c) => c.grid.lo[0] + c.grid.n[0] * 4)) - x0) / 4), gh = Math.ceil((Math.max(...C.map((c) => c.grid.lo[2] + c.grid.n[2] * 4)) - z0) / 4);
  const slots = Math.max(1, Math.min(C.length, 9, Math.ceil((Math.PI * reach * reach) / mean) + 3, Math.floor(2000 / slab)));
  const head = Math.ceil((slots * 8 + gw * gh) / (TW * TH)), size = [TW, TH, head + slab * slots];
  const tex = device.createTexture({ label: 'gi.walls', size, dimension: '3d', format: 'rgba8unorm', usage: 6 });
  const map = new Int32Array(head * TW * TH);
  const mark = (k, v) => {
    const g = C[k].grid, i = Math.floor((g.lo[0] - x0) / 4), j = Math.floor((g.lo[2] - z0) / 4);
    const w = Math.ceil((g.lo[0] - x0) / 4 + g.n[0]) - i, h = Math.ceil((g.lo[2] - z0) / 4 + g.n[2]) - j;
    for (let r = j; r < j + h; r++) {
      const o = slots * 8 + r * gw + i;
      for (let q = o; q < o + w; q++) if (v || map[q] === held.get(k)) map[q] = v;
    }
    held.set(k, v);
    device.queue.writeTexture({ texture: tex }, map, { bytesPerRow: TW * 4, rowsPerImage: TH }, [TW, TH, head]);
  };
  const held = new Map();
  chunks(app, {
    name: 'walls', boxes, reach, slots,
    load: (k) => work(app, 'walls', { r: { url: urlOf(app, 'ultra/gi/', C[k].file), off: C[k].off ?? 0, len: C[k].len ?? 0 }, M: one[k], depth }),
    put(k, s, r) {
      device.queue.writeTexture({ texture: tex, origin: [0, 0, head + s * slab] }, r.data, { bytesPerRow: TW * 4, rowsPerImage: TH }, one[k].size);
      map.set([...C[k].grid.lo, 0, ...C[k].grid.n, 0], s * 8);
      mark(k, s + 1);
    },
    drop: (k) => mark(k, 0),
  });
  return { tex, size, slots, head, slab, x0, z0, gw, gh };
}

export default async (ctx, gi) => {
  const { device, Q } = ctx;
  const num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
  let M, data, X = null;
  // The generator of tiled volumes (version 2) bakes no wall light.
  if (!(await holds(ctx.app, 'ultra/gi/walls.json', gi.M?.version !== 2))) return null;
  try {
    M = await (await gi.get('walls.json')).json();
    if (M.version === 7 && M.chunks?.length && M.shapes.length <= 15) X = streamed(ctx, M, num('giwallsdepth', TUNE.depth));
    else {
      if (M.version !== 6 || M.size[0] > 256 || M.size[1] > 256 || M.shapes.length > 15) return null;
      const res = await gi.get(M.file);
      data = ready(M, new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), num('giwallsdepth', TUNE.depth));
    }
  } catch (e) { console.warn('gi-walls: no bake', e); return null; }
  const K = gi.slot('wallsK', num('giwallsk', 1));
  const tex = X?.tex ?? device.createTexture({ label: 'gi.walls', size: M.size, dimension: '3d', format: 'rgba8unorm', usage: 6 });
  if (!X) device.queue.writeTexture({ texture: tex }, data, { bytesPerRow: M.size[0] * 4, rowsPerImage: M.size[1] }, M.size);
  data = null;

  const [TW, TH, TD] = X?.size ?? M.size, g = M.grid ?? { lo: [0, 0, 0], n: [1, 1, 1] }, [nx, ny, nz] = g.n;
  const dims = M.shapes.slice(1).reduce((acc, Y, i) => `select(${acc}, ${v3(Y.n)}, lv == ${i + 2}u)`, v3(M.shapes[0].n));
  const len = nx * 4 * M.cell;

  const wgsl = /* wgsl */`
${X ? 'fn giWallsMap(i: u32) -> f32 { return f32(bitcast<i32>(giWallsWord(i))); }\n' : ''}fn giWallsWord(at: u32) -> u32 {
  return pack4x8unorm(textureLoad(giWallsT, vec3u(at & ${TW - 1}u, (at >> ${Math.log2(TW)}u) & ${TH - 1}u, at >> ${Math.log2(TW * TH)}u), 0));
}
/** Ratio to the volume's light on a building front. */
fn giWallsLight(p: vec3f, n: vec3f, dist: f32) -> vec3f {
  let far = select(vec2f(${TUNE.low.map(fl).join(', ')}), vec2f(${TUNE.reach.map(fl).join(', ')}), ${gi.high});
${X ? `  let wq = p * ${fl(1 / M.cell)};
  let blk = vec2i(floor((wq.xz - vec2f(${fl(X.x0)}, ${fl(X.z0)})) * 0.25));
  if (dist >= far.y || any(blk < vec2i(0)) || any(blk >= vec2i(${X.gw}, ${X.gh}))) { return vec3f(1.0); }
  let held = giWallsWord(u32(${X.slots * 8} + blk.y * ${X.gw} + blk.x));
  if (held == 0u) { return vec3f(1.0); }
  let o8 = (held - 1u) * 8u;
  let gn = vec3u(giWallsWord(o8 + 4u), giWallsWord(o8 + 5u), giWallsWord(o8 + 6u));
  let q = wq - vec3f(giWallsMap(o8), giWallsMap(o8 + 1u), giWallsMap(o8 + 2u));
  if (any(q < vec3f(0.0)) || any(q >= vec3f(gn * 4u))) { return vec3f(1.0); }
  let z0 = ${X.head}u + (held - 1u) * ${X.slab}u;
  let at = z0 * ${TW * TH}u;` : `  let q = p * ${fl(1 / M.cell)} - ${v3(g.lo)};
  if (dist >= far.y || any(q < vec3f(0.0)) || any(q >= ${v3(g.n.map((v) => v * 4))})) { return vec3f(1.0); }`}
  let an = abs(n) * vec3f(1.0, 0.98, 1.02);
  let cf = floor(q); let ci = vec3u(cf); let f = q - cf;
  let ax = an.x >= an.y && an.x >= an.z; let ay = !ax && an.y >= an.z;
  let sg = select(select(n.z, n.y, ay), n.x, ax);
  let d = select(select(4u, 2u, ay), 0u, ax) + select(1u, 0u, sg >= 0.0);
  let m = ci >> vec3u(2u);
  let top = giWallsWord(${X ? 'at + ((d * gn.y + m.y) * gn.z + m.z) * gn.x + m.x' : `((d * ${ny}u + m.y) * ${nz}u + m.z) * ${nx}u + m.x`});
  if (top == 0u) { return vec3f(1.0); }
  let ent = giWallsWord(${X ? 'at + ' : ''}top + ((ci.x & 3u) | ((ci.y & 3u) << 2u) | ((ci.z & 3u) << 4u)));
  if (ent == 0u) { return vec3f(1.0); }
  let lv = ent >> 28u;
  let uvw = select(select(f, f.xzy, ay), f.zyx, ax);
  let b = vec3f(vec3u(ent & 255u, (ent >> 8u) & 255u, (ent >> 16u) & 4095u)${X ? ' + vec3u(0u, 0u, z0)' : ''});
  let t = textureSampleLevel(giWallsT, giS, (b + 0.5 + uvw * ${dims}) * ${v3([1 / TW, 1 / TH, 1 / TD])}, 0.0).rgb;
${X ? '  let w = 1.0 - smoothstep(far.x, far.y, dist);' : `  let x = q.x * ${fl(M.cell)};
  let w = (1.0 - smoothstep(far.x, far.y, dist)) * saturate(min(x, ${fl(len)} - x) * ${fl(1 / 12)});`}
  giNear = min(giNear, mix(1.0, t.b, w));
  let L = t.r * ${fl(SPAN[1] - SPAN[0])} + ${fl(SPAN[0])};
  let warm = t.g * ${fl(((M.warm[1] - M.warm[0]) * 255) / 252)} + ${fl(M.warm[0])};
  return exp2((vec3f(L) + ${v3(M.hue)} * warm) * (w * ${K}));
}
`;
  return {
    bindings: [['var giWallsT: texture_3d<f32>', { texture: { viewDimension: '3d' } }, tex.createView()]],
    wgsl, light: 'giWallsLight', order: 'walls',
    // Exterior building surfaces. Ground, foliage, glass, movers, road, interiors, furniture, leaves, paving and
    // reflection surfaces keep their own light.
    takes: (f) => `!(${f} == 2u || ${f} == 3u || ${f} == 4u || ${f} == 6u || ${f} == 7u || (${f} >= 16u && ${f} <= 19u) || ${f} == 33u || (${f} >= 80u && ${f} <= 95u) || (${f} >= 97u && ${f} <= 100u) || (${f} >= 112u && ${f} <= 143u) || (${f} >= 168u && ${f} <= 191u))`,
    shared: { fine: { range: [0.1, 1.6], reach: TUNE.reach[1], screen: 0.8 } },
    stats: () => (X ? { mb: +((TW * TH * TD * 4) / 1e6).toFixed(1), slots: X.slots } : { mb: +(M.gpuBytes / 1e6).toFixed(1), cells: M.cells }),
  };
};
