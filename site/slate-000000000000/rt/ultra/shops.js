import { daySurfShops } from './r-daygrade-surf.js';
// Ultra look for landmarks and storefronts. Families 96-111, written by bake/shops.mjs.
// Live cost switches: c-shops-rooms, c-shops-grain, c-shops-glass, c-shops-facade, c-shops-high, c-shops-all. ?tier.shops=low starts in the low tier.
// ?shopsskip=97.98 leaves those families plain, for measuring. ?shopsstock=1 lights glazing on the stock path.
// ?shopsk=inside:0.8,f0:1.2 tunes the glass balance; ?shopsplain=1 keeps the balance for baseline light under gi.
import { cost } from './cost.js';
import { alone } from './dshops-alone.js';
import { spareLayers, streamRooms, liveView } from './wrooms-stream.js';
import { wgsl, patchEval } from './shops-wgsl.js';
import { PANO, ATLAS, withFacade } from './shops-views.js';
import { decodeBC7, canEncode } from '../load-tex.js';
import { webpLayers, district } from './plug.js';
import { facadeReachOf, linkFacade } from './shops-facade.js';

// Gains on shop interiors, upper rooms, daylight at the window, modelled rooms, mirrored facades, mirrored ground,
// reflectance and dust; share of sunlight on the lower storeys mirrored; blur of the mirrored street.
const PLAIN = { inside: 1, upper: 1, day: 1, model: 1, mirror: 1, ground: 1, f0: 1, dust: 1, shade: 0.35, soft: 0.5 };
// Under path-traced ambient light the street is darker and exposure higher, so rooms are dimmed to sit behind the glass.
const TRACED = { inside: 0.4, upper: 0.55, day: 0.7, model: 0.4, mirror: 1.9, ground: 0.7, f0: 1.25, dust: 0.5, shade: 0.6, soft: 0 };
/** Uploads a prebuilt mip chain. Devices without block compression get BC7 decoded at half size. */
function upload(d, label, buf, w, h, layers, mips, bc) {
  const bytes = new Uint8Array(buf), native = !bc || d.features.has('texture-compression-bc'), skip = native ? 0 : 1;
  const t = d.createTexture({ label, size: [w >> skip, h >> skip, layers], format: bc && native ? 'bc7-rgba-unorm' : 'rgba8unorm', mipLevelCount: mips - skip, usage: 6 });
  let at = 0;
  for (let l = 0; l < layers; l++) for (let m = 0; m < mips; m++) {
    const W = w >> m, H = h >> m, row = bc ? (W >> 2) * 16 : W * 4, rows = bc ? H >> 2 : H, n = row * rows, to = { texture: t, mipLevel: m - skip, origin: [0, 0, l] };
    if (native) d.queue.writeTexture(to, bytes, { offset: at, bytesPerRow: row, rowsPerImage: rows }, [W, H, 1]);
    else if (m >= skip) d.queue.writeTexture(to, decodeBC7(bytes.subarray(at, at + n), W, H), { bytesPerRow: W * 4, rowsPerImage: H }, [W, H, 1]);
    at += n;
  }
  return t;
}

/** The same from WebP layers. */
async function fromWebp(app, d, label, list, w, h, layers, mips) {
  const bc = d.features.has('texture-compression-bc') && canEncode(), skip = bc ? 0 : 1;
  const t = d.createTexture({ label, size: [w >> skip, h >> skip, layers], format: bc ? 'bc7-rgba-unorm' : 'rgba8unorm', mipLevelCount: mips - skip, usage: 6 });
  await webpLayers(app, d, 'ultra/shops/', list, t, { w, h, mips, skip, bc });
  return t;
}

export default async (ctx) => {
  const { G } = ctx, d = G.d;
  const bin = (f) => ctx.get(f).then((r) => r.arrayBuffer()), json = (f) => ctx.get(f).then((r) => r.json());
  // facade's window table, read here so that it matches whichever facade data the build holds.
  const glazed = (ctx.app.layers ?? []).some((l) => l.name === 'u-facade') && !ctx.Q.has('shopsnofacade');
  const styles = glazed ? ctx.app.get('ultra/facade/table.bin').then((r) => new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()).catch(() => null) : null;
  let meta, V, grain, views, table;
  const mj = json('ready.json'), vj = json('views.json');
  let T, A, atlas;
  try {
    [meta, V, grain, views, table] = await Promise.all([mj, vj, mj.then((m) => (m.grain.webp ? null : bin('grain.bc7'))), vj.then((v) => (v.webp ? null : bin('views.bc7'))), bin('table.bin')]);
    const g = meta.grain;
    const [t, a] = await Promise.all([
      grain ? upload(d, 'shops', grain, g.size, g.size, g.layers, g.mips, true) : fromWebp(ctx.app, d, 'shops', g.webp, g.size, g.size, g.layers, g.mips),
      views ? upload(d, 'shops-views', views, PANO.w, PANO.h, V.layers, ATLAS.mips, true) : fromWebp(ctx.app, d, 'shops-views', V.webp, PANO.w, PANO.h, V.layers + spareLayers(V.near), ATLAS.mips)]);
    atlas = a;
    T = t.createView({ dimension: '2d-array' }); A = a.createView({ dimension: '2d-array' });
  } catch (e) { console.warn('shops: no data', e); return null; }
  const M = meta.grain;
  const F = await styles, tab = F ? withFacade(new Float32Array(table), V.end, new Float32Array(F), V.pools, V.facadePicks) : { table: new Float32Array(table), lines: V.lines, rows: 0 };
  const R = G.upload('shops-rows', 256, tab.lines, 'rgba32float', tab.table);
  if (V.webp && spareLayers(V.near)) { streamRooms(ctx.app, d, V, atlas, R.t, tab.table); R.view = liveView(R.t); }

  const Q = {
    base: V.base, decals: V.decals, facade: V.end, facadeRows: tab.rows, facadeReach: facadeReachOf(V, district(ctx.app)),
    tiles: M.tiles, fits: M.fits, weather: M.weather, size: M.size, tile: M.tile,
    // Splash reaches 1.1 m above ground; the margin covers ground away from any window.
    bottom: meta.ground[0] - 4, top: meta.ground[1] + 4,
  };
  Q.rooms = V.rooms;
  const bare = !ctx.shared.refl && !!ctx.shared.gi && !ctx.Q.has('shopsplain');
  const K = { ...PLAIN, ...(ctx.shared.gi && !ctx.Q.has('shopsplain') ? TRACED : {}) };
  for (const kv of (ctx.Q.get('shopsk') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined) K[k] = +v; }
  if (ctx.Q.get('shopsq') === 'low') ctx.Q.set('q.shops', 'low');
  const C = cost(ctx, ['rooms', 'grain', 'glass', 'facade']);
  const skip = (ctx.Q.get('shopsskip') ?? '').split(/[+. ]/).filter(Boolean);
  const code = daySurfShops(ctx, wgsl({ ...Q, refl: !!ctx.shared.refl, either: !!ctx.shared.refl?.either, wide: district(ctx.app) }, C.on, K));
  let own = false;
  return C.wrap({
    bindings: [
      ['var shopsT: texture_2d_array<f32>', { texture: { viewDimension: '2d-array' } }, T],
      ['var shopsRT: texture_2d<f32>', { texture: { sampleType: 'unfilterable-float' } }, R.view],
      ['var shopsV: texture_2d_array<f32>', { texture: { viewDimension: '2d-array' } }, A],
    ],
    wgsl: bare ? alone(wgsl, Q, C.on, K) : code,
    patch(w) {
      const p = ctx.Q.has('shopsstock') ? null : patchEval(w);
      own = !!p;
      return linkFacade(p ?? w, Q, C.on);
    },
    hooks: {
      surface: `let f = s.family;
  ${Q.facadeRows ? 'if (f != 33u && (f < 96u || f > 111u)) { return s; }' : 'if (f < 96u || f > 111u) { return s; }'}
  ${skip.map((k) => `if (f == ${+k}u) { return s; }`).join(' ')}
  if (${Q.facadeRows ? 'f == 33u || ' : ''}f == 97u || f == 98u) { return shopsGlass(s); }
  switch f {
    case 96u: { return shopsSurface(s); }
    case 99u: { return shopsClear(s); }
    case 100u: { return shopsInside(s); }
    case 101u: { return shopsAwning(s); }
    default: { return s; }
  }`,
    },
    stats: () => ({ rooms: V.rooms, interiors: V.sets.length, own, refl: !!ctx.shared.refl }),
  });
};
