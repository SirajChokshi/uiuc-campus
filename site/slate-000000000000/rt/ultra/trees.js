// Leaf shading, wind and impostors for the u-trees layer.
// A leaf is a thin two-sided slab that reflects R, transmits T and carries a waxy sheen. How much sun and sky reach
// each point through its crown is baked into the vertices by bake/r-leaf-light.mjs. Indirect light is plain gi
// irradiance. The response itself is in r-leaf-light-wgsl.js.
//
// Materials are family 3 with param: bits 0-3 baseline kind, bit 4 baked light, 8-11 mode (1 single leaves, 2 sprays,
// 3 clumps, 4 impostor), 12-15 translucency, 16-19 gloss, 20-23 mark 0xA, 24-31 crown radius in 0.1 m.
// Cost switches: c-trees-all, c-trees-high, c-trees-shadow, c-trees-ambient, c-trees-ycrown.

import { cost } from './cost.js';
import { YCROWN, ycrownFit, ycrownMeans, ycrownWGSL } from './ycrown.js';
import { withMute, muteWGSL, shapeCrowns } from './dtrees-mute.js';
import { LOOK2, look2WGSL, toneBark } from './dtrees2-look.js';
import { WLEAF2, wleaf2WGSL } from './wleaf2.js';
import { YF, dressLive, liveMeans, liveTable, liveWGSL } from './yfoliage.js';
import { XFAR, xfarWGSL, xfarKinds } from './xfar.js';
import { markSway, swayWGSL, swayCall } from './wsway.js';
import { dressBark } from './ybark.js';
import { LEAF as K, leafAmbient, leafWGSL, leafVertex } from './r-leaf-light-wgsl.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));
const KEYS = Object.keys({ ...withMute(K), ...LOOK2, ...WLEAF2, ...YF, ...XFAR, ...YCROWN });

const vertex = (k, sway) => ({
  reach: 0.7,
  wgsl: /* wgsl */`
fn treesHash(p: vec2f) -> f32 { return fract(sin(dot(floor(p * 2.0), vec2f(12.9898, 78.233))) * 43758.5453); }
${leafVertex(f(k.hue))}${sway ? swayWGSL(sway) : ''}
/** Each tree's crown leans, tapers and bulges its own way. d is the offset from the trunk in world axes. */
fn leafShape(d: vec3f, root: vec2f, rad: f32) -> vec3f {
  let a = treesHash(root + 31.0); let b = treesHash(root.yx + 47.0); let c = treesHash(root + 71.0); let e = treesHash(root.yx + 13.0);
  // 0 at the foot of the crown, 1 at its top.
  let foot = rad * 0.75; let span = rad * 1.9;
  let u = (d.y - foot) / span;
  let k = smoothstep(-0.25, 0.35, u);
  if (k <= 0.0) { return vec3f(0.0); }
  let r = length(d.xz); let dir = d.xz / max(r, 1e-3);
  let ang = atan2(d.z, d.x);
  let ph = a * 6.2832;
  // Lobes around the crown that shift with height.
  let lobe = sin(ang * 2.0 + ph + u * 2.5) * 0.6 + sin(ang * 3.0 - ph * 1.7 - u * 3.0 + b * 6.0) * 0.4;
  // Broad-shouldered or tapering.
  let taper = (c - 0.5) * 0.4 * (saturate(u) - 0.45);
  let push = (lobe * 0.16 + taper) * min(r, rad * 1.2);
  let lean = vec2f(cos(e * 6.2832), sin(e * 6.2832)) * (rad * 0.14 * saturate(u));
  let lift = sin(ang + ph * 2.3) * 0.12 * min(r, rad);
  let h = dir * push + lean;
  let o = vec3f(h.x, lift, h.y) * k;
  return o * min(1.0, 0.6 / max(length(o), 1e-3));
}`,
  body: /* wgsl */`
  var o = v;
  let mine = ((v.param >> 20u) & 15u) == 10u;
  let mode = select(0u, (v.param >> 8u) & 15u, mine);
${sway ? swayCall : ''}  let shaped = v.inst && (((v.param >> 20u) & 15u) == 11u || (mode >= 1u && mode <= 4u && (v.param & 32u) != 0u));
  let radS = max(f32(v.param >> 24u) * 0.1, 1.0);
  if (mode == 4u) {
    // Impostor: face the eye and show the nearest of eight baked views.
    let toEye = F.eye.xz - v.origin.xz;
    let fw = normalize(toEye + vec2f(1e-4, 0.0));
    let rt = vec2f(fw.y, -fw.x);
    let baked = (v.param & 16u) != 0u;
    if (select(v.extra == 0u, v.local.z != 0.0, baked)) { o.pos = v.origin; return o; }
    let z = normalize(v.n.xz + vec2f(1e-5, 0.0));
    let x = vec2f(z.y, -z.x);
    let ang = atan2(dot(fw, x), dot(fw, z));
    let view = floor(fract(ang / 6.2831853 + 1.0625) * 8.0);
    let sx = length(v.pos.xz - v.origin.xz) / max(abs(v.local.x), 1e-3);
    let h = rt * (v.local.x * sx);
    o.pos = vec3f(v.origin.x + h.x, v.pos.y, v.origin.z + h.y);
    if (shaped) { o.pos += leafShape(vec3f(h.x, v.pos.y - v.origin.y, h.y), v.origin.xz, radS * sx); }
    o.n = normalize(vec3f(fw.x, 0.25, fw.y));
    o.uv = v.uv + vec2f(view * 0.0625, 0.0);
    if (baked) {
      let rad = max(f32(v.param >> 24u) * 0.1, 1.0);
      // Where on the crown this corner lies, in crown radii.
      let e = vec3f(clamp(v.local.x / rad, -1.2, 1.2), clamp((v.local.y - (v.height * 0.95 - rad * 0.8)) / rad, -1.2, 1.2), (v.col.a - 0.25) * 2.0);
      let w3 = vec3f(rt.x * e.x + fw.x * e.z, e.y, rt.y * e.x + fw.y * e.z);
      o.n = normalize(w3 + vec3f(fw.x, 0.3, fw.y) * 0.5);
      // Sunlight through a ball of foliage, about the mean baked for this corner.
      let q = w3 * 0.85; let b = dot(q, F.sun.xyz);
      let path = max(sqrt(max(b * b - dot(q, q) + 1.0, 0.0)) - b, 0.0);
      let sun = clamp(v.col.b * v.col.b * exp((0.75 - path) * 1.8), 0.0, 1.0);
      o.col = leafBaked(v, max(sqrt(sun), 0.03));
    }
    return o;
  }
  var w = f32(v.extra >> 8u) / 255.0;
  if (shaped) { let sc = (v.pos.y - v.origin.y) / max(v.local.y, 0.5); o.pos += leafShape(v.pos - v.origin, v.origin.xz, radS * clamp(sc, 0.4, 2.0)); }
  if (mode >= 1u && mode <= 3u && (v.param & 16u) != 0u) {
    o.col = leafBaked(v, -1.0);
    let rad = max(f32(v.param >> 24u) * 0.1, 1.0);
    w = saturate(pow(saturate(v.local.y / v.height), 1.5) * 0.6 + saturate(length(v.local.xz) / rad) * 0.45);
  }
  let dist = distance(v.pos, F.eye.xyz);
  let lim = select(70.0, 40.0, v.shadow);
  let fadeK = (1.0 - smoothstep(lim * 0.6, lim, dist)) * ${f(k.wind)};
  if (w <= 0.0 || fadeK <= 0.0) { return o; }
  let t = v.time; let seed = treesHash(v.origin.xz) * 6.283;
  let dir = vec3f(0.8, 0.0, 0.6);
  let gust = 0.55 + 0.45 * sin(t * 0.6 - dot(v.origin.xz, dir.xz) * 0.07) * sin(t * 0.21 + seed);
  let amp = clamp(v.height, 3.0, 20.0) * 0.008;
  let sway = (gust * 0.8 + 0.3 * sin(t * 1.3 + seed)) * w * w * amp;
  let ph = dot(v.local, vec3f(0.9, 0.7, 1.1)) + seed;
  var d = dir * sway + vec3f(sin(t * 2.1 + ph), sin(t * 2.7 + ph * 1.3), cos(t * 1.9 + ph)) * (w * 0.025 * (0.5 + gust));
  if (mine) {
    let q = dot(v.local, vec3f(7.1, 5.3, 6.7));
    d += v.n * (sin(t * 9.0 + q) * sin(t * 5.3 + q * 0.7) * 0.012 * w * (0.4 + gust));
  }
  o.pos += d * fadeK;
  return o;`,
});

export default async (ctx) => {
  ctx.app.yfoliage = ctx.Q.get('yfoliage') !== '0';
  shapeCrowns(ctx.app);
  const k = { ...withMute(K), ...LOOK2, ...WLEAF2, ...YF, ...XFAR };
  const crown = ycrownFit(ctx.app.layers, await ycrownMeans(ctx.app), ctx.app.yfGain);
  Object.assign(k, crown.k);
  for (const kv of (ctx.Q.get('trees') ?? '').split(',')) { const [a, b] = kv.split(':'); if (a in k && b !== undefined) k[a] = +b; }
  const grown = ctx.app.layers?.find((l) => l?.name === 'u-trees'), live = ctx.app.yfoliage ? liveTable(grown, await liveMeans(ctx.app, grown), k.yfEven) : null;
  if (live) { dressLive(ctx.app, grown, live); ctx.app.yfGain = new Map(live.rows.filter((r) => Math.abs(r.gain - 1) > 0.01).map((r) => [grown.materials[r.at], r.gain])); }
  const look2 = ctx.Q.get('dtrees2') !== '0';
  const swayK = Math.max(0, +(ctx.Q.get('plantsway') ?? 1) || 0) * k.wind, swaying = swayK > 0 ? markSway(ctx.app) : 0;
  if (look2) toneBark(ctx.app, k);
  const bark = dressBark(ctx.app, ctx.Q);
  const C = cost(ctx, ['shadow', 'ambient', 'ycrown']);
  const gi = !!ctx.shared.gi;
  ctx.shared.leaf = { plain: true };
  const state = { path: 'none' };
  let bindings;
  // ?treestune keeps the constants live for tuning.
  let K_ = (n) => f(k[n]);
  if (ctx.Q.has('treestune')) {
    const buf = ctx.device.createBuffer({ size: Math.ceil(KEYS.length / 4) * 16, usage: 0x48 }), u = new Float32Array(buf.size / 4);
    const set = (o) => { Object.assign(k, o); KEYS.forEach((n, i) => (u[i] = k[n])); ctx.device.queue.writeBuffer(buf, 0, u); return { ...k }; };
    set({}); ctx.shared.treesTune = set;
    bindings = [[`var<uniform> treesU: array<vec4f, ${buf.size / 16}>`, { buffer: {} }, buf]];
    K_ = (n) => { const i = KEYS.indexOf(n); return `treesU[${i >> 2}][${i & 3}]`; };
  }
  const low = (ctx.Q.get('tier.trees') ?? ctx.Q.get('tier') ?? ctx.Q.get('q.trees') ?? ctx.Q.get('q')) === 'low';
  const made = C.wrap({
    bindings,
    wgsl: (() => { let w = (ctx.Q.get('wleaf2') !== '0' ? wleaf2WGSL : String)((look2 ? look2WGSL : String)(muteWGSL(leafWGSL(K_, C.on, low, !!bindings), K_, k), K_), K_); w = liveWGSL(w, live, K_); if (ctx.Q.get('xfar') !== '0') w = xfarWGSL(w, K_, k.xfcut * k.xfon, xfarKinds(ctx.app)); return w; })(),
    vertex: vertex(k, swaying ? swayK : 0),
    patch(src) {
      const code = src + '\n' + leafAmbient(src, gi) + '\n';
      // Leave shEval before the baseline leaf response, so that it is never evaluated for these leaves.
      // The sun share keeps screen occlusion off sunlit leaves.
      const site = /if \(kind != 3u\) \{ return ShOut\((\w+)\((\w+)\(s, n, V, dist, depth, px, kind\) \+ s\.emis, rel, dist, tr\), (\w+)\(SH_LEAF, 0\.0\)\); \}/;
      const m = site.exec(code);
      const chained = code.includes('fn shLeavesBase(');
      if (m) {
        const [, air, , matte] = m;
        // Another plugin's foliage hook still sees these leaves, over this response alone.
        const leaf = chained ? 'uLeaf(s, n, V, treesOver(treesLeaf(s, n, V, dist, depth, px)))' : 'treesLeaf(s, n, V, dist, depth, px)';
        state.path = 'direct';
        return code.replace(site, () => `if (kind != 3u) {
      if (treesMine(s)) { let tl = ${leaf}; return ShOut(${air}(tl + s.emis, rel, dist, tr), ${matte}(SH_LEAF, treesShare * 0.8)); }
      return ShOut(${air}(${m[2]}(s, n, V, dist, depth, px, kind) + s.emis, rel, dist, tr), ${matte}(SH_LEAF, 0.0)); }`)
          + (chained ? '\nfn treesOver(c: vec3f) -> vec3f { uLeafVis = 1.0; return c; }\n' : '');
      }
      const re = /fn shLeaves(Base|Was)?\(([^)]*)\) -> vec3f \{/, r = re.exec(code);
      if (!r) return code;
      state.path = 'inner';
      return code.replace(re, () => `${r[0]}\n  if (treesMine(s)) { ${r[1] === 'Base' ? 'uLeafVis = 1.0; ' : ''}return treesLeaf(s, n, V, dist, depth, px); }`)
        .replace('rel, dist, tr), shMatte(SH_LEAF, 0.0)); }', 'rel, dist, tr), shMatte(SH_LEAF, treesShare * 0.8)); }');
    },
    stats: () => ({ path: state.path, gi: gi ? 'plain' : 'none', low: low || !C.is('high'), ...(swaying && { sway: swaying }), ...(live && { live: live.rows.length }), ...(bark && { bark }) }),
  });
  return { ...made, wgsl: ycrownWGSL(made.wgsl, K_, C.on, C.on('ycrown'), crown) };
};
