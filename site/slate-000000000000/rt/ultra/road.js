// Road plugin: scanned, weathered carriageways, walks, curbs and markings. Shades families 16-19 of layer `u-road`.
// Live switches: c-road-all, c-road-high (?q.road=low), c-road-detail, c-road-wear, c-road-brdf.
import { cost } from './cost.js';
import { roadWGSL, LOOK, LOOK_GI } from './road-wgsl.js';
import { load as matRoadLoad } from './r-mat-road-shade.js';
import { windowed, lookups } from './road-stream.js';
import { webpLayers } from './plug.js';
import { load as droadLoad, upgrade } from './droad.js';
import { trim, gridOf } from './wroad-win.js';
import { install as ygrain } from './ygrain.js';
import { grade as xcrackGrade, cracks as xcrack } from './xcrack.js';
import * as ystreet from './ystreet.js';
import { lazyStamps } from './wroad-stamps.js';
import { xgasOn } from './xgas.js';
import { settleAprons } from './xgas-apron.js';
import { halfWidths, settleBanks } from './curb-bank.js';

const inflate = async (r) => new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const RANK = [5, 6, 4, 3, 2, 2, 3, 6, 9, 0, 5]; // which stamps a crowded cell keeps, by kind
const ORDER = [2, 3, 7, 5, 4, 8, 6, 0, 9, 10, 1];

/** Adds what the shader would otherwise work out per pixel: corridor slopes, wheel gauges and a finer stamp grid. */
function extend(src, P, S, app, d) {
  const F = P.field, grid = 2, gw = Math.ceil((F.w * F.cell) / grid), gh = Math.ceil((F.h * F.cell) / grid);
  if (F.tiles && P.droad) {
    const L = lazyStamps(src, P, S, { grid, gw, gh, RANK, ORDER }), W = windowed(app, d, src, P, { grid, gw, gh, cells: new Map(), rows: L.rows, lazy: L.blocks });
    W.X.look = lookups(W.X, F);
    return W;
  }
  const out = new Float32Array(src.length + ((F.tiles ? 0 : gw * gh) + P.stamps * 3) * 4);
  out.set(src);
  for (let k = 0; k < P.nc; k++) {
    const a = (P.corrAt + k) * 4, b = (P.corrAt + Math.min(k + 1, P.nc - 1)) * 4, l = (P.lanesAt + k) * 4;
    out[a + 3] = (src[b] - src[a]) / P.corr; out[l + 3] = Math.min(0.9, src[l + 1] * 0.26);
  }
  const gridAt = src.length / 4, stampAt = gridAt + (F.tiles ? 0 : gw * gh), cells = new Map();
  out.fill(-1, gridAt * 4, stampAt * 4);
  for (let i = 0; i < (P.stamps ?? 0); i++) {
    const o = (P.stampAt + i * 3) * 4, [x, z, c, n, iu, iv, str, kind, cell, ch] = src.subarray(o, o + 10);
    const row = Math.floor(cell / 4);
    out.set([x, z, c * iu, n * iu, -n * iv, c * iv, str, 0, ((cell - row * 4) * S.cell + S.pad) / S.size, (row * S.cell + S.pad) / S.size, 0.5 * Math.log2(Math.abs(iu * iv)), kind * 8 + ch], (stampAt + i * 3) * 4);
    const w = Math.abs(0.5 / iu), h = 0.5 / iv, ex = Math.abs(c) * w + Math.abs(n) * h, ez = Math.abs(n) * w + Math.abs(c) * h;
    for (let j = Math.max(0, Math.floor((z - ez - F.z0) / grid)); j <= Math.min(gh - 1, Math.floor((z + ez - F.z0) / grid)); j++)
      for (let q = Math.max(0, Math.floor((x - ex - F.x0) / grid)); q <= Math.min(gw - 1, Math.floor((x + ex - F.x0) / grid)); q++) {
        // Skip cells the turned rectangle misses.
        const dx = F.x0 + (q + 0.5) * grid - x, dz = F.z0 + (j + 0.5) * grid - z, r = (grid / 2) * (Math.abs(c) + Math.abs(n));
        if (Math.abs(dx * c + dz * n) > w + r || Math.abs(dz * c - dx * n) > h + r) continue;
        const key = j * gw + q; let l = cells.get(key); if (!l) cells.set(key, (l = [])); l.push([i, RANK[kind] + str * 0.5, ORDER[kind]]);
      }
  }
  if (F.tiles) {
    for (const [key, l] of cells) { if (l.length > 4) l.sort((a, b) => b[1] - a[1]).length = 4; cells.set(key, l.sort((a, b) => a[2] - b[2]).map((e) => e[0])); }
    const W = windowed(app, d, src, P, { grid, gw, gh, cells, rows: out.subarray(stampAt * 4) });
    W.X.look = lookups(W.X, F);
    return W;
  }
  for (const [key, l] of cells) {
    if (l.length > 4) l.sort((a, b) => b[1] - a[1]).length = 4;
    l.sort((a, b) => a[2] - b[2]).forEach(([i], e) => { out[(gridAt + key) * 4 + e] = i; });
  }
  return { data: out, X: { grid, gw, gh, gridAt, stampAt } };
}

export default async (ctx) => {
  const d = ctx.device;
  if (!d.features.has('texture-compression-bc')) { ctx.app?.banksEarly?.end(); console.warn('road: needs BC textures'); return null; }
  const sj = ctx.get('lean.json').then((r) => r.json()), pj = ctx.get('plan.json').then((r) => r.json());
  const [S, P, scans, plan, field] = await Promise.all([
    sj, pj,
    sj.then((s) => (s.webp ? new ArrayBuffer(0) : ctx.get('lean.bc7').then((r) => r.arrayBuffer()))), ctx.get('plan.bin').then(inflate),
    pj.then((p) => (p.field.tiles ? new Uint8Array(0) : ctx.get('lean-field.bin').then(inflate))),
  ]);
  const C = cost(ctx, ['detail', 'wear', 'brdf']);
  let rows = trim(ctx.app, P, new Float32Array(plan.buffer, plan.byteOffset, plan.byteLength / 4));
  if (!(P.nc >= 2)) {
    // No corridor: two samples far away stand in for it.
    const at = rows.length / 4, more = new Float32Array(rows.length + 16); more.set(rows);
    for (let k = 0; k < 2; k++) { more.set([1e6, 0, 0.5, 0], (at + k) * 4); more.set([0, 3.5, 1, 0], (at + 2 + k) * 4); }
    Object.assign(P, { none: true, nc: 2, corr: P.corr || 2, corrAt: at, lanesAt: at + 2, head: at + 4 });
    rows = more;
  }
  // r-mat's carriageway, when that part will load.
  const M = await droadLoad(matRoadLoad, ctx, upgrade(S), P, rows);
  const share = M && P.droad && ystreet.on(ctx.Q) ? new Float32Array(P.droad.frames) : null;
  if (M && ctx.Q.get('xcrack') !== '0' && xcrackGrade(rows, P, gridOf(P, rows), share)) {
    const w = M.wgsl, town = ystreet.grade(rows, P, gridOf(P, rows), share);
    M.wgsl = (c, C, X) => (town ? ystreet.wear(xcrack(w(c, C, X)), S) : xcrack(w(c, C, X)));
  }
  ygrain(ctx, S, M);
  const layers = Object.keys(S.names).length;
  const tex = d.createTexture({ label: 'road.scans', size: [S.size, S.size, layers], format: 'bc7-rgba-unorm', mipLevelCount: S.mips, usage: 6 });
  let at = 0;
  let sent = scans.byteLength;
  if (S.webp) sent = await webpLayers(ctx.app, d, 'ultra/road/', S.webp, tex, { w: S.size, h: S.size, mips: S.mips });
  else for (let l = 0; l < (S.held ?? layers); l++) for (let m = 0; m < S.mips; m++) {
    const b = (S.size >> m) >> 2, n = b * b * 16;
    d.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, scans, { offset: at, bytesPerRow: b * 16, rowsPerImage: b }, [b * 4, b * 4, 1]);
    at += n;
  }
  await M?.upload(d, tex);
  const F = P.field;
  const ext = extend(rows, P, S, ctx.app, d), X = ext.X, data = M ? M.extend(ext.data) : ext.data;
  const fld = ext.tex ?? d.createTexture({ label: 'road.field', size: [F.w, F.h, 2], format: 'rgba8unorm', usage: 6 });
  if (!ext.tex) d.queue.writeTexture({ texture: fld }, field, { bytesPerRow: F.w * 4, rowsPerImage: F.h }, [F.w, F.h, 2]);
  const buf = d.createBuffer({ label: 'road.plan', size: data.byteLength, usage: 0x88 });
  const half = halfWidths(rows, P, gridOf(P, rows));
  d.queue.writeBuffer(buf, 0, data);
  ext.start?.(buf);
  M?.share(buf);
  ext.data = null;
  const texMB = Math.round((sent + (ext.bytes ?? field.byteLength)) / 1e6);
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: M?.aniso ?? 4 });
  const aprons = xgasOn(ctx.Q) ? settleAprons(ctx.app) : null;
  const banks = settleBanks(ctx.app, half);
  // No private correction of sky light on paving.
  const arr = { texture: { viewDimension: '2d-array' } }, gi = false; // r-post opens and warms shade for the whole frame
  return C.wrap({
    bindings: [
      ['var roadTex: texture_2d_array<f32>', arr, tex.createView({ dimension: '2d-array' })],
      ['var roadFld: texture_2d_array<f32>', arr, ext.view ?? fld.createView({ dimension: '2d-array' })],
      ['var roadSmp: sampler', { sampler: {} }, smp],
      ['var<storage, read> roadB: array<vec4f>', { buffer: { type: 'read-only-storage' } }, buf],
    ],
    wgsl: (M?.wgsl ?? ((c) => c))(roadWGSL(S, P, C, X, gi ? { ...LOOK, ...LOOK_GI } : LOOK), C, X),
    hooks: { surface: M ? 'return matRoadSurface(s);' : 'return roadSurface(s);', direct: 'return roadDirect(s, n, V, E, base);', ...(gi && { ambient: 'return roadAmbient(s, base);' }) },
    ...(M && { vertex: M.vertex }),
    stats: () => ({ ...(aprons && { aprons: { ...aprons, ms: +aprons.ms.toFixed(1) } }), ...(banks && { banks: { ...banks, ms: +banks.ms.toFixed(1) } }), stamps: P.stamps, texMB, tier: C.is('high') ? 'high' : 'low' }),
  });
};
