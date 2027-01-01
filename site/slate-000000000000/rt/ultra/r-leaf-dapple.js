// Dappled tree shadows. Under a crown, the sun visibility of solid surfaces comes from a map baked across the
// sun's beam (bake/r-leaf-dapple.mjs) in place of the scene's shadow filter, which is skipped there.
// The shadow cascades still decide what else shades the point: anything nearer the sun than the crown keeps the
// scene's own filter, and anything seen past the crown darkens the flecks. Leaves are untouched.
//
// Switches: c-r-leaf-dapple-all, c-r-leaf-dapple-high (low tier: one depth read, shorter reach).
// ?dapple=soft:0.0016,reach:60 tunes; ?dapple=tune keeps the constants live in shared.leafDapple.set.

import { cost } from './r-cost.js';
import { NC } from '../shade-csm.js';
import { chunks, reachOf, work, urlOf } from './plug.js';
import { windowed } from './dtrees-window.js';
import { coverWGSL } from './ycover.js';

/** Chunks of a district-wide map, held in a pool of atlas slots while near the eye. */
function streamed(ctx, M, reach) {
  const { device, app } = ctx, C = M.chunks, cell = M.tile + 2 * M.pad, tm = M.tile * M.texel, rec = 1 + M.info * M.info;
  // A chunk's footprint on the ground, for points near y = 0.
  const det = M.x[0] * M.y[2] - M.x[2] * M.y[0];
  const ground = (u, v) => [(u * M.y[2] - v * M.x[2]) / det, (v * M.x[0] - u * M.y[0]) / det];
  const boxes = C.map((c) => {
    const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => ground((c.origin[0] + a * c.grid[0]) * tm, (c.origin[1] + b * c.grid[1]) * tm));
    return [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))];
  });
  // At most 16 chunks, fewer where they are dense, within an atlas of about 16 M texels.
  const cap = Math.max(1, ...C.map((c) => c.slots)), most = Math.floor(Math.min(8192, device.limits.maxTextureDimension2D) / cell);
  const n = Math.max(1, Math.min(C.length, 16, Math.floor(Math.min(most * most, (16 << 20) / (cell * cell)) / cap)));
  const per = Math.min(most, Math.max(32, Math.ceil(Math.sqrt(cap * n)))), rows = Math.ceil((cap * n) / per);
  const gx = Math.min(...C.map((c) => c.origin[0])), gy = Math.min(...C.map((c) => c.origin[1]));
  const gw = Math.max(...C.map((c) => c.origin[0] + c.grid[0])) - gx, gh = Math.max(...C.map((c) => c.origin[1] + c.grid[1])) - gy;
  const head = gw * gh, map = new Uint32Array(head);
  const W = per * cell, H = rows * cell;
  const tex = device.createTexture({ label: 'leaf-dapple', size: [W, H], format: 'r8unorm', mipLevelCount: M.mips, usage: 6 });
  const tab = device.createBuffer({ label: 'leaf-dapple-table', size: (head + cap * n * rec) * 4, usage: 0x88 });
  const mark = (c, src, base) => {
    for (let j = 0; j < c.grid[1]; j++) for (let i = 0; i < c.grid[0]; i++) { const v = src ? src[j * c.grid[0] + i] : 0; map[(c.origin[1] - gy + j) * gw + c.origin[0] - gx + i] = v ? v + base : 0; }
    for (let j = 0; j < c.grid[1]; j++) { const o = (c.origin[1] - gy + j) * gw + c.origin[0] - gx; device.queue.writeBuffer(tab, o * 4, map, o, c.grid[0]); }
  };
  chunks(app, {
    name: 'dapple', boxes, reach: reachOf(app, reach), slots: n,
    load: (k) => work(app, 'raw', { r: { url: urlOf(app, 'ultra/r-leaf-dapple/', C[k].file), off: C[k].off ?? 0, len: C[k].len ?? 0 } }),
    put(k, s, r) {
      const c = C[k], len = new DataView(r.data.buffer).getUint32(0, true), t = new Uint32Array(r.data.slice(4, 4 + len).buffer), px = r.data.subarray(4 + len);
      const h = c.grid[0] * c.grid[1], base = s * cap;
      if (c.slots) device.queue.writeBuffer(tab, (head + base * rec) * 4, t, h, c.slots * rec);
      for (let i = 0; i < c.slots; i++) {
        let lvl = px.slice(i * cell * cell, (i + 1) * cell * cell), e = cell; const at = base + i;
        for (let l = 0; l < M.mips; l++) {
          if (l) { lvl = half(lvl, e, e); e >>= 1; }
          device.queue.writeTexture({ texture: tex, mipLevel: l, origin: [(at % per) * e, Math.floor(at / per) * e] }, lvl, { bytesPerRow: e }, [e, e]);
        }
      }
      mark(c, t, base);
    },
    drop: (k) => mark(C[k], null, 0),
  });
  return { tex, tab, M: { ...M, origin: [gx, gy], grid: [gw, gh], per, size: [W, H] } };
}

const K = {
  soft: 0.0028,  // penumbra radius per metre behind the crown
  least: 0.004,  // least penumbra radius in metres
  most: 0.05,    // widest penumbra radius in metres
  reach: 70,     // metres from the eye where the scene's shadows take over
  low: 40,       // the same in the low tier
  floor: 0,      // light left in full shade under a crown
  debug: 0,
};
const KEYS = Object.keys(K);
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(6)));
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

async function inflate(res) { return new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }

function half(a, w, h) {
  const W = w >> 1, H = h >> 1, b = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; b[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1] + 2) >> 2; }
  return b;
}

function wgsl(M, k, on, low) {
  const tm = f(M.tile * M.texel), cell = M.tile + 2 * M.pad, head = M.grid[0] * M.grid[1], top = M.mips - 1;
  // A streamed window keeps its origin and light basis at the end of the table.
  const word = (i) => `bitcast<f32>(leafDapTab[${M.live + i}u])`, axis = (i) => `vec3f(${word(i)}, ${word(i + 1)}, ${word(i + 2)})`;
  const fixed = M.live ? '' : `const leafDapX = ${v3(M.x)}; const leafDapY = ${v3(M.y)}; const leafDapZ = ${v3(M.sun)};`;
  const moving = M.live ? `  let leafDapX = ${axis(2)}; let leafDapY = ${axis(5)}; let leafDapZ = ${axis(8)};` : '';
  const origin = M.live ? `vec2i(bitcast<i32>(leafDapTab[${M.live}u]), bitcast<i32>(leafDapTab[${M.live + 1}u]))` : `vec2i(${M.origin[0]}, ${M.origin[1]})`;
  // Composed maps (dtrees-stamps.js) carry a weight per cell corner, so that every rim eases into the scene's shadow.
  const soft = !!M.stamps;
  const rim = soft ? `  let cw = leafDapTab[rec + 1u + ic.y * ${M.info}u + ic.x];
  let cf = saturate(fr * ${f(M.info)} - vec2f(ic));
  let c4 = vec4f((vec4u(cw) >> vec4u(16u, 20u, 24u, 28u)) & vec4u(15u)) / 15.0;
  let edge = mix(mix(c4.x, c4.y, cf.x), mix(c4.z, c4.w, cf.x), cf.y);
  if (edge <= 0.0) { return vec2f(0.0); }
` : '';
  const ahead = soft ? 'if (z0 < front - 2.0) { return vec2f(0.0); }' : 'if (z0 < front - 0.8 || (D.w > 0.995 && z0 > back + 0.8)) { return vec2f(0.0); }';
  // Applied on return, which leaves the line that time of day rewrites as it is.
  const ease = soft ? ' * edge * smoothstep(enter, enter + 1.0, d) * smoothstep(front - 2.0, front - 0.8, z0)' : '';
  const code = /* wgsl */`
${fixed}
fn leafDapHolds(c: i32, p: vec3f) -> bool {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2];
  let e = abs(vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w) - 0.5); let z = dot(C.xyz, p) + C.w;
  return max(e.x, e.y) < 0.49 && z > 0.0 && z < shU.csm[c * 4 + 3].w;
}
/** Depth along the beam of the first caster in cascade c, o metres off st. */
fn leafDapDepth(st: vec2f, o: vec2f, uvM: vec2f, c: i32, range: f32, top: f32, size: f32) -> f32 {
  let tc = clamp(vec2i((st + vec2f(o.x, -o.y) * uvM) * size), vec2i(0), vec2i(i32(size) - 1));
  return textureLoad(shCsm, tc, c, 0) * range - top;
}

/** x visibility under a crown, y how much of it applies; y = 0 leaves the scene's own filter. */
fn leafDapUnder(pos: vec3f, nrm: vec3f, depth: f32) -> vec2f {
${moving}
  let high = ${low ? 'false' : on('high')};
  let reach = select(${k('low')}, ${k('reach')}, high);
  if (depth > reach || shU.light.w < 0.5 || !${on('all')}) { return vec2f(0.0); }
  let q = vec2f(dot(leafDapX, pos), dot(leafDapY, pos)) / ${tm};
  let fl = floor(q); let g = vec2i(fl) - ${origin};
  if (g.x < 0 || g.y < 0 || g.x >= ${M.grid[0]} || g.y >= ${M.grid[1]}) { return vec2f(0.0); }
  let slot = leafDapTab[g.y * ${M.grid[0]} + g.x];
  if (slot == 0u) { return vec2f(0.0); }
  let s = slot - 1u; let rec = ${head}u + s * ${1 + M.info * M.info}u;
  let fr = q - fl; let ic = min(vec2u(fr * ${f(M.info)}), vec2u(${M.info - 1}u));
  let D = unpack4x8unorm(leafDapTab[rec + 1u + ic.y * ${M.info}u + ic.x]);
  if (D.y <= 0.0) { return vec2f(0.0); }
${rim}  let base = bitcast<f32>(leafDapTab[rec]);
  let d = -dot(leafDapZ, pos);
  let front = base + D.x * ${f(255 * M.step)};
  let thick = D.y * ${f(255 * M.step)};
  let back = front + thick;
  // Surfaces inside the crown, such as its own limbs, keep the scene's shadows.
  let enter = front + min(thick * 0.5, 3.0) + 0.3;
  if (d < enter) { return vec2f(0.0); }

  var c = shCascade(depth);
  while (c < ${NC} && !leafDapHolds(c, pos)) { c++; }
  if (c >= ${NC}) { return vec2f(0.0); }
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let H = shU.csm[c * 4 + 3];
  let ndl = dot(nrm, leafDapZ); let fn_ = select(nrm, -nrm, ndl < 0.0);
  let an = abs(ndl); let slope = sqrt(saturate(1.0 - an * an)); let tanT = min(slope / max(an, 0.05), 6.0);
  let p = pos + fn_ * (H.z * (0.5 + slope));
  let st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w);
  let uvM = vec2f(length(A.xyz), length(B.xyz));
  let size = f32(textureDimensions(shCsm).x);
  let dp = -dot(leafDapZ, p);
  let bias = H.z * (1.5 + 1.5 * tanT) + 0.03;
  let z0 = leafDapDepth(st, vec2f(0.0), uvM, c, H.w, C.w, size);
  // Something stands between the sun and the crown, or the crown casts nothing here.
  ${ahead}

  let gap = max(d - (front + thick * 0.6), 0.5);
  // Footprint of a pixel across the beam, stretched where the view grazes the surface.
  let V = normalize(shU.eye.xyz - pos);
  let foot = depth * shU.eye.w * 0.5 / sqrt(max(abs(dot(V, fn_)), 0.1)) * max(an, 0.35);
  let r = max(clamp(gap * ${k('soft')}, ${k('least')}, ${k('most')}), foot);
  // The map holds distance to the nearest edge of the shade.
  let lod = log2(max(foot * 2.0 / ${f(M.texel)}, 1.0));
  let at = (vec2f(f32(s % ${M.per}u), f32(s / ${M.per}u)) * ${f(cell)} + ${f(M.pad)} + fr * ${f(M.tile)}) / vec2f(${f(M.size[0])}, ${f(M.size[1])});
  let sd = (textureSampleLevel(leafDapMap, shLin, at, min(lod, ${f(top)})).x - 0.5) * ${f(2 * M.span)};
  let v = saturate(0.5 + sd / (2.0 * min(r, ${f(M.span)})));
  let w = 1.0 - smoothstep(reach * 0.9, reach, depth);
  // The solid core needs no look for other casters.
  if (v < 0.01) { return vec2f(${M.look ? k('floor') : '0.0'}, w${ease}); }
  var other = select(1.0, 0.0, z0 > back + 0.8 && z0 < dp - bias);
  ${low ? '' : `if (high) {
    // Look past the crown around the point for what else shades it.
    let rr = max(H.z * 2.0, 0.05);
    let sl = vec2f(dot(leafDapX, fn_), dot(leafDapY, fn_)) / max(an, 0.15);
    var seen = select(1.0, 0.0, z0 <= back + 0.8); var lit = seen * other;
    for (var i = 0; i < 4; i++) {
      let o = select(select(vec2f(-0.38, 0.92), vec2f(0.38, -0.92), i == 3), select(vec2f(0.92, 0.38), vec2f(-0.92, -0.38), i == 1), i < 2) * rr;
      let z = leafDapDepth(st, o, uvM, c, H.w, C.w, size);
      let here = dp + clamp(dot(sl, o), -0.5, 0.5);
      if (z < front - 0.8) { seen += 1.0; }
      else if (z > back + 0.8) { seen += 1.0; lit += step(here - bias, z); }
    }
    other = mix(1.0, lit / max(seen, 1.0), saturate(seen * 0.5));
  }`}
  ${soft ? '' : `// Walls and roofs the crown hides from the cascades.
  if (D.z < 0.999) {
    let occ = base + D.z * ${f(255 * M.step)};
    let tol = 0.8 + ${f(M.texel * (M.tile / M.info))} * tanT;
    other *= 1.0 - smoothstep(tol, tol + 0.5, d - occ);
  }`}
  return vec2f(other * ${M.look ? `mix(${k('floor')}, 1.0, v)` : 'v'}, w${ease});
}
`;
  return soft ? coverWGSL(code, M, M.walls ?? true) : code;
}

export default async (ctx) => {
  const { device, Q } = ctx;
  let M, atlas, table;
  try {
    M = await (await ctx.get('dapple.json')).json();
    if (M.version !== 3) throw new Error('old map; rebake with bake/r-leaf-dapple.mjs');
    if (M.stamps) { if (!M.trees) return null; } else if (M.chunks) { if (!M.chunks.length) return null; } else [atlas, table] = await Promise.all(['atlas.bin', 'table.bin'].map(async (n) => inflate(await ctx.get(n))));
  } catch (e) { console.warn('r-leaf-dapple: no baked map', e); return null; }
  const sun = ctx.app.frame?.sun ?? ctx.app.world?.sun;
  if (sun && !M.stamps) { const l = Math.hypot(sun[0], sun[1], sun[2]); if ((sun[0] * M.sun[0] + sun[1] * M.sun[1] + sun[2] * M.sun[2]) / l < 0.9995) { console.warn('r-leaf-dapple: map baked for another sun'); return null; } }

  const C = cost(ctx, []);
  if (M.stamps) M = { ...M, walls: ctx.app.switch?.('ycover').on ?? true };
  // Maps from dtrees-gen.mjs carry their own softness.
  const k = { ...K, ...(M.look ?? {}) }, tune = (Q.get('dapple') ?? '').includes('tune');
  for (const kv of (Q.get('dapple') ?? '').split(',')) { const [a, b] = kv.split(':'); if (a in k && b !== undefined) k[a] = +b; }

  const S = M.stamps ? windowed(ctx, M, reachOf(ctx.app, C.low ? k.low : k.reach), half) : M.chunks ? streamed(ctx, M, k.reach) : null;
  if (S) M = S.M;
  let [W, H] = M.size, lvl = atlas;
  const tex = S?.tex ?? device.createTexture({ label: 'leaf-dapple', size: [W, H], format: 'r8unorm', mipLevelCount: M.mips, usage: 6 });
  if (!S) for (let l = 0; l < M.mips; l++) {
    if (l) { lvl = half(lvl, W, H); W >>= 1; H >>= 1; }
    device.queue.writeTexture({ texture: tex, mipLevel: l }, lvl, { bytesPerRow: W }, [W, H]);
  }
  const tab = S?.tab ?? device.createBuffer({ label: 'leaf-dapple-table', size: table.byteLength, usage: 0x88 });
  if (!S) device.queue.writeBuffer(tab, 0, table);
  const bindings = [
    ['var leafDapMap: texture_2d<f32>', { texture: {} }, tex.createView()],
    ['var<storage, read> leafDapTab: array<u32>', { buffer: { type: 'read-only-storage' } }, tab],
  ];
  let K_ = (n) => f(k[n]);
  const state = { path: 'none' };
  ctx.shared.leafDapple = state;
  if (tune) {
    const buf = device.createBuffer({ size: 32, usage: 0x48 });
    state.set = (o) => { Object.assign(k, o); const u = new Float32Array(8); KEYS.forEach((n, i) => (u[i] = k[n])); device.queue.writeBuffer(buf, 0, u); };
    state.set({});
    bindings.push(['var<uniform> leafDapK: array<vec4f, 2>', { buffer: {} }, buf]);
    K_ = (n) => { const i = KEYS.indexOf(n); return `leafDapK[${i >> 2}][${i & 3}]`; };
  }

  return C.wrap({
    bindings,
    wgsl: (ctx.shared.rTod?.shadow?.dapple ?? String)(wgsl(M, K_, C.on, C.low)),
    patch(code) {
      // Take over the call in the stock lighting, so that the full filter runs only outside the crowns.
      const site = /let vis = shLit \* (\w+)\(at, geo, depth, px, false\);/, m = site.exec(code);
      if (!m) return code;
      state.path = m[1];
      return code.replace(site, 'let vis = shLit * leafDapShadow(at, geo, depth, px);') + `
fn leafDapShadow(pos: vec3f, nrm: vec3f, depth: f32, px: vec2f) -> f32 {
  let v = leafDapUnder(pos, nrm, depth);
  ${tune ? `if (${K_('debug')} > 0.5) { return select(0.3, v.x, v.y > 0.0); }` : ''}
  if (v.y >= 1.0) { return v.x; }
  let b = ${m[1]}(pos, nrm, depth, px, false);
  return mix(b, v.x, v.y);
}
`;
    },
    stats: () => ({ path: state.path, trees: M.trees, low: !C.is('high') }),
  });
}
