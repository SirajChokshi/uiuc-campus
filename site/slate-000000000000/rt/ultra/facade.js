import { upperFacade } from './r-glass-upper.js';
// Glass of generated buildings in layer `u-facade` (family 33). Data in ultra/facade/, written by bake/dfacade-gen.mjs.
// Every pane is shaded once: near street level by shops (shops-facade.js) when that plugin is loaded, otherwise here.
import { cost, tierOf } from './cost.js';
import { facadeGlass } from './r-refl-glass.js';
import { dayGlassFacade, dayGlassDeck } from './r-daygrade-glass.js';
import { rglassOn, rglassLook, rglassFacade, rglassAdded, rglassBase } from './r-glass-facade.js';
import { markHouses } from './r-glass-house.js';
import { roofMaterials, roofRow, roofHook } from './r-glass-roof.js';

export default async (ctx) => {
  const d = ctx.device;
  if (!(ctx.app.layers ?? []).some((l) => l.name === 'u-facade')) return null;
  let meta, table;
  const more = rglassAdded(ctx);
  try {
    [meta, table] = await Promise.all([
      ctx.get('facade.json').then((r) => r.json()),
      ctx.get('table.bin').then((r) => new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),
    ]);
  } catch (e) { console.warn('facade: no data', e); return null; }
  let rows = Math.floor(table.byteLength / 128);
  const houses = rglassOn(ctx.Q) && markHouses(new Float32Array(table, 0, rows * 32)) > 0;
  // Windows r-dayfront adds share this table and this shading.
  const own = rglassOn(ctx.Q), K = rglassLook(ctx.Q);
  const added = rows ? await more : null, first = added ? rows : 0;
  // One more row serves every glass roof.
  const roof = rows && own && roofMaterials(ctx.app.layers.find((l) => l.name === 'u-facade')).length ? rows + (added?.length ?? 0) / 32 : 0;
  if (added || roof) {
    const all = new Float32Array(rows * 32 + (added?.length ?? 0) + (roof ? 32 : 0));
    all.set(new Float32Array(table, 0, rows * 32)); if (added) all.set(added, rows * 32); if (roof) all.set(roofRow(), roof * 32);
    table = all.buffer; rows = all.length / 32;
  }
  const buf = d.createBuffer({ label: 'facade-table', size: Math.max(128, rows * 128), usage: 0x88 });
  if (rows) d.queue.writeBuffer(buf, 0, table, 0, rows * 128);
  const C = cost(ctx, ['glass', 'room']);
  const G = await facadeGlass(ctx, { on: C.on, low: tierOf(ctx.Q, 'facade') === 'low', rows });
  const mine0 = own ? rglassFacade(G.wgsl, K, { added: first, roof, houses }) : null;
  const mine = mine0 && upperFacade(ctx, mine0);
  if (mine && first) ctx.shared.rglass = { added: first };
  return C.wrap({
    bindings: [['var<storage, read> facadeT: array<vec4f>', { buffer: { type: 'read-only-storage' } }, buf], ...G.bindings],
    wgsl: 'fn facadeRow(i: u32, k: u32) -> vec4f { return facadeT[i * 8u + k]; }\n' + (mine ?? dayGlassFacade(ctx.Q, G.wgsl)),
    patch: (w) => (mine ? rglassBase(dayGlassDeck(ctx.Q, w), K) : dayGlassDeck(ctx.Q, w)),
    hooks: { surface: `if ((s.family & 255u) == 33u${mine && first ? ' || (s.family & 255u) == 34u' : ''}) { return reflGFacade(s); }\nreturn s;` },
    ...(mine && roof && { resize: roofHook(ctx, roof) }),
    stats: () => ({ rows, surfaces: meta.surfaces?.length ?? 0, texMB: G.mb, ...(mine && roof && { roof }) }),
  });
};
