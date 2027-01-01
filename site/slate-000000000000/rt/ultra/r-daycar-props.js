// Grounding under static props. bake/r-daycar-props-gen.mjs bakes, per prop model, how much sky it hides from the
// ground around its foot. Each nearby copy draws one shallow box that darkens the ground inside it, so the shade
// follows kerbs and slopes. Cost switches: c-r-daycar-props-all, c-r-daycar-props-high (fewer, nearer copies), c-r-daycar-props-decal (keeps furn's decals).
// ?daycarprops=<k> scales the strength. Props knocked loose or hidden leave no shade behind (r-daycar-props-gone.js).
import { COMMON, TAG } from '../shade-common.js';
import { decl, fl } from '../shade-gpu.js';
import { cost } from './r-cost.js';
import { goneSpots } from './r-daycar-props-gone.js';

const TUNE = { far: 60, lowFar: 35, most: 384, lowMost: 128, sky: 0.9, close: 0.6, sun: 0.75, rise: 0.3 };
const ROW = 12;

const inflate = async (r) => new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

const wgsl = (M, gbuf) => COMMON + TAG + gbuf + decl(['u:shU:ShU', 'u:daycarU:vec4f', 'r:daycarR:array<vec4f>', 'd:daycarZ', 't:daycarG', 't:daycarM', 's:daycarS', 't:daycarC']) + /* wgsl */`
struct DaycarO { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) i: u32 };
@vertex fn vsBox(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> DaycarO {
  var idx = array<u32, 36>(0u,2u,1u, 1u,2u,3u, 4u,5u,6u, 5u,7u,6u, 0u,1u,4u, 1u,5u,4u, 2u,6u,3u, 3u,6u,7u, 0u,4u,2u, 2u,4u,6u, 1u,3u,5u, 3u,7u,5u);
  let c = idx[v]; let k = vec3f(f32(c & 1u), f32((c >> 1u) & 1u), f32(c >> 2u)) * 2.0 - 1.0;
  let A = daycarR[i * 3u]; let B = daycarR[i * 3u + 1u];
  let q = k.xz * B.zw;
  let w = A.xyz + vec3f(B.x * q.x - B.y * q.y, k.y * ${fl(TUNE.rise)}, B.y * q.x + B.x * q.y);
  let e = (shU.view * vec4f(w, 1.0)).xyz;
  return DaycarO(vec4f(e.x * shU.proj.x, e.y * shU.proj.y, e.z * shU.proj.z + shU.proj.w, -e.z), i);
}
@fragment fn fs(i: DaycarO) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let raw = textureLoad(daycarZ, px, 0);
  if (raw >= 1.0) { discard; }
  let d = shU.proj.w / (raw + shU.proj.z);
  let st = i.pos.xy * shU.size.zw;
  let w = (shU.toWorld * vec4f((st * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / shU.proj.xy * d, -d, 1.0)).xyz;
  let A = daycarR[i.i * 3u]; let B = daycarR[i.i * 3u + 1u]; let C = daycarR[i.i * 3u + 2u];
  let r = w - A.xyz;
  var uv = vec2f(dot(r.xz, B.xy), dot(r.xz, vec2f(-B.y, B.x)) * C.z) / B.zw * 0.5 + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || abs(r.y) > ${fl(TUNE.rise)}) { discard; }
  let g = uGbuf(textureLoad(daycarG, px, 0), vec4f(0.0), vec4f(0.0));
  let f = g.family;
  if (!g.ok || f == 6u || f == 7u || (f >= 80u && f <= 95u) || f == 1u || f == 4u || f == 33u) { discard; }
  // Only the ground takes it; grass blades and the prop's own foot are spared or eased.
  let prop = (f >= 112u && f <= 127u) || (f >= 168u && f <= 173u);
  let up = select(smoothstep(0.55, 0.85, g.n.y), 1.0, f == 3u);
  let keep = up * (1.0 - smoothstep(0.1, ${fl(TUNE.rise)}, abs(r.y))) * (1.0 - smoothstep(daycarU.y * 0.65, daycarU.y, d)) * select(1.0, 0.0, prop && r.y > 0.04);
  if (keep <= 0.0) { discard; }
  let e = ${fl(0.5 / M.n)};
  uv = (C.xy + clamp(uv, vec2f(e), vec2f(1.0 - e))) / vec2f(${fl(M.cols)}, ${fl(M.rows)});
  let m = textureSampleLevel(daycarM, daycarS, uv, 0.0).rg;
  if (m.x + m.y < 0.01) { discard; }
  let tag = shRead(textureLoad(daycarC, px, 0).rgb, px);
  let sun = select(0.4, tag.sun, tag.ok);
  let gain = daycarU.x * C.w;
  let amb = saturate((m.x * ${fl(TUNE.sky)} + m.y * ${fl(TUNE.close)}) * gain);
  // In sunlight mostly what touches the ground darkens it; the cast shadow covers the rest.
  let lit = saturate((m.y * ${fl(TUNE.sun)} + m.x * m.x * 0.3) * gain);
  let k = 1.0 - min(mix(amb, lit, sun), 0.9) * keep;
  return vec4f(vec3f(k), 1.0);
}`;

export default async (ctx) => {
  const { G, device, Q } = ctx;
  let M, maps, recs;
  try {
    M = await (await ctx.get('props.json')).json();
    if (M.version !== 1 || !M.count) return null;
    [maps, recs] = await Promise.all([ctx.get('maps.bin').then(inflate), ctx.get('spots.bin').then(inflate)]);
  } catch { return null; }
  const C = cost(ctx, ['decal']);
  const atlas = G.upload('daycar-props', M.cols * M.n, M.rows * M.n, 'rg8unorm', maps);

  // Decoded once: x, y, z, radius, axis x, z, half x, z, column, row, flip, strength.
  const all = new Float32Array(M.count * ROW), dv = new DataView(recs.buffer, recs.byteOffset, recs.byteLength), tiles = new Map();
  for (const [key, [at, n]] of Object.entries(M.tiles)) {
    const [ti, tj] = key.split('_').map(Number);
    tiles.set(ti * 65536 + tj, [at, n]);
    for (let i = at; i < at + n; i++) {
      const o = i * 16, w = i * ROW, b = dv.getUint16(o + 12, true);
      let ax = dv.getInt8(o + 8), az = dv.getInt8(o + 9); const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
      const hx = dv.getUint8(o + 10) * 0.04, hz = dv.getUint8(o + 11) * 0.04;
      all[w] = (ti + dv.getUint16(o, true) / 65535) * M.tile; all[w + 1] = dv.getFloat32(o + 4, true); all[w + 2] = (tj + dv.getUint16(o + 2, true) / 65535) * M.tile;
      all[w + 3] = Math.hypot(hx, hz);
      all[w + 4] = ax; all[w + 5] = az; all[w + 6] = hx; all[w + 7] = hz;
      all[w + 8] = b % M.cols; all[w + 9] = Math.floor(b / M.cols); all[w + 10] = dv.getUint8(o + 14) & 1 ? -1 : 1; all[w + 11] = dv.getUint8(o + 15) / 255;
    }
  }

  const gone = goneSpots(ctx.app, M, all, ROW, tiles);

  const mult = { srcFactor: 'zero', dstFactor: 'src', operation: 'add' }, hold = { srcFactor: 'zero', dstFactor: 'one', operation: 'add' };
  const P = G.pass('daycar-props', wgsl(M, ctx.GBUF_WGSL), [{ format: 'rgba16float', blend: { color: mult, alpha: hold } }], { vertex: { entryPoint: 'vsBox' }, primitive: { cullMode: 'front' } });
  await G.ready();

  const strength = +(Q.get('daycarprops') ?? 1) || 1;
  const ubuf = G.uniform(16), U = new Float32Array(4);
  const sbuf = device.createBuffer({ label: 'daycar-props', size: TUNE.most * ROW * 4, usage: 0x88 });
  const rows = new Float32Array(TUNE.most * ROW), near = new Int32Array(4096), dist = new Float32Array(4096), order = [];
  const desc = { label: 'daycar-props', colorAttachments: [{ view: null, loadOp: 'load', storeOp: 'store' }] };
  let group = null, count = 0;

  function gather(f, far, most) {
    const e = f.eye, v = f.view, fx = -v[2], fz = -v[10], fl_ = Math.hypot(fx, fz) || 1;
    // Half the horizontal view, as a cosine, with room to spare.
    const half = Math.atan(1 / f.proj[0]) + 0.15, cs = Math.cos(half), sn = Math.sin(half);
    let n = 0;
    for (let ti = Math.floor((e[0] - far) / M.tile); ti <= Math.floor((e[0] + far) / M.tile); ti++)
      for (let tj = Math.floor((e[2] - far) / M.tile); tj <= Math.floor((e[2] + far) / M.tile); tj++) {
        const t = tiles.get(ti * 65536 + tj);
        if (!t) continue;
        for (let i = t[0]; i < t[0] + t[1] && n < near.length; i++) {
          if (gone?.has(i)) continue;
          const w = i * ROW, dx = all[w] - e[0], dz = all[w + 2] - e[2], r = all[w + 3], d = Math.hypot(dx, dz);
          if (d - r > far) continue;
          const along = (dx * fx + dz * fz) / fl_, side = Math.abs(dx * fz - dz * fx) / fl_;
          if (fl_ > 0.3 && side * cs - along * sn > r) continue;
          near[n] = i; dist[n++] = d;
        }
      }
    let m = n;
    if (n > most) {
      order.length = n;
      for (let i = 0; i < n; i++) order[i] = i;
      order.sort((a, b) => dist[a] - dist[b]);
      m = most;
      for (let i = 0; i < m; i++) { const s = near[order[i]] * ROW; for (let k = 0; k < ROW; k++) rows[i * ROW + k] = all[s + k]; }
    } else for (let i = 0; i < m; i++) { const s = near[i] * ROW; for (let k = 0; k < ROW; k++) rows[i * ROW + k] = all[s + k]; }
    return m;
  }

  // Takes the place of the decals furn lays under some of its props.
  const decals = (code) => code.replace(/(if \(fam == 120u\) \{[^}]*?)s\.alpha \*= (?!select\()([^;]+);/, (_, head, was) => `${head}s.alpha *= select(${was}, 0.0, ${C.on('decal')});`);

  return C.wrap({
    scenery: true,
    patch: decals,
    // furn's code joins after `patch` has run.
    gcLink: decals,
    gbuffer: ['normal'],
    chain: true,
    resize(w, h, T) { group = T.out !== T.color ? G.bind(P, [ctx.ubuf, ubuf, sbuf, T.depth, T.gbuf[0], atlas, G.lin, T.color]) : null; },
    mid(enc, f, T) {
      count = 0;
      if (!group || !C.is('all') || ctx.U[ctx.AT.post + 3] > 0) return;
      const high = C.is('high'), far = high ? TUNE.far : TUNE.lowFar;
      count = gather(f, far, high ? TUNE.most : TUNE.lowMost);
      if (!count) return;
      if (U[1] !== far) { U[0] = strength; U[1] = far; device.queue.writeBuffer(ubuf, 0, U); }
      device.queue.writeBuffer(sbuf, 0, rows, 0, count * ROW);
      desc.colorAttachments[0].view = T.out;
      const p = enc.beginRenderPass(desc);
      p.setPipeline(P.pipe); p.setBindGroup(0, group); p.draw(36, count); p.end();
    },
    stats: () => ({ spots: M.count, maps: M.maps, drawn: count, gone: gone?.count ?? 0 }),
  });
};
