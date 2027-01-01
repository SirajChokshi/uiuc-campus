// r-dayroad: carriageways and markings on every street. bake/r-dayroad-gen.mjs lays the streets out; each pixel,
// paint included, finds its street from its world position and is shaded by r-dayroad-look.js.
// Switches: c-r-dayroad-high and those of the look. ?without=r-dayroad shows the earlier road.
// ?dayroad=debug colours lanes, junctions and queues.
import { fl, v3 } from '../shade-gpu.js';
import { cost } from './r-cost.js';
import * as Look from './r-dayroad-look.js';

const inflate = async (r) => new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const TONE = { asphalt: [0.112, 0.11, 0.106], concrete: [0.18, 0.168, 0.152], white: [0.5, 0.497, 0.485], yellow: [0.5, 0.335, 0.105], green: [0.13, 0.22, 0.14] };

/** Loads layers into one texture array. See the notes in r-dayroad-work.js. */
async function layers(device, get, { w, h = w, list, srgb = false, label = 'dayroad' }) {
  const bc = device.features.has('texture-compression-bc');
  let mips = 1; while ((Math.min(w, h) >> mips) >= (bc ? 4 : 1)) mips++;
  const format = bc ? (srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm') : srgb ? 'rgba8unorm-srgb' : 'rgba8unorm';
  const tex = device.createTexture({ label, size: [w, h, list.length], format, mipLevelCount: mips, usage: 6 });
  const pool = Array.from({ length: Math.max(1, Math.min(4, list.length, (navigator.hardwareConcurrency || 4) - 1)) }, () => new Worker(new URL('./r-dayroad-work.js', import.meta.url), { type: 'module' }));
  const blob = async (f) => (f ? (await get(f)).blob() : null);
  let next = 0, bytes = 0;
  try {
    await Promise.all(pool.map(async (wk) => {
      while (next < list.length) {
        const l = next++, e = list[l];
        const [rgb, ...ch] = await Promise.all([e.rgb, e.r, e.g, e.b, e.a].map(blob));
        const r = await new Promise((ok, no) => {
          wk.onmessage = ({ data }) => (data.error ? no(new Error(data.error)) : ok(data));
          wk.onerror = (ev) => no(new Error(ev.message));
          wk.postMessage({ id: l, rgb, ch, w, h, mips, bc, srgb });
        });
        const u = new Uint8Array(r.buf); bytes += u.length;
        for (let m = 0; m < mips; m++) {
          const W = w >> m, H = h >> m;
          device.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, u, { offset: r.offs[m], bytesPerRow: bc ? (W >> 2) * 16 : W * 4, rowsPerImage: bc ? H >> 2 : H }, [W, H, 1]);
        }
      }
    }));
  } finally { for (const wk of pool) wk.terminate(); }
  const view = tex.createView({ dimension: '2d-array' });
  return { tex, view, bytes, mips, bind: (name) => [`var ${name}: texture_2d_array<f32>`, { texture: { viewDimension: '2d-array' } }, view] };
}

// Withdrawn: builds draw the earlier road.
export default async (ctx) => {
  return null;
  const d = ctx.device;
  let L, raw;
  try { [L, raw] = await Promise.all([ctx.get('layout.json').then((r) => r.json()), ctx.get('layout.bin').then(inflate)]); }
  catch (e) { console.warn('r-dayroad: no layout', e?.message ?? e); return null; }
  if (L.version !== 1) return null;
  const C = cost(ctx, Look.switches ?? []);
  const get = (f) => ctx.get(`look/${f}`);
  let texBytes = 0;
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 });
  const K = {
    ctx, device: d, get, json: async (f) => (await get(f)).json(), inflate: async (f) => inflate(await get(f)),
    layout: L, C, on: C.on, high: C.on('high'), low: C.low, tone: TONE,
    layers: async (spec) => { const t = await layers(d, get, spec); texBytes += t.bytes; return t; },
  };
  let look = null;
  try { look = await Look.look(K); } catch (e) { console.warn('r-dayroad: look left out', e?.message ?? e); }
  if (!look) return null;
  const base = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4), own = look.rows ?? new Float32Array(0);
  const buf = d.createBuffer({ label: 'r-dayroad', size: Math.max(16, base.byteLength + Math.ceil(own.length / 4) * 16), usage: 0x88 });
  d.queue.writeBuffer(buf, 0, base);
  if (own.length) d.queue.writeBuffer(buf, base.byteLength, own);
  const debug = ctx.Q.get('dayroad') === 'debug';
  const mat = !!ctx.shared.mat;
  // Covers keep the ironwork of the road plugin's atlas when that plugin is up.
  let atlas = null;
  if (L.covers && ctx.app.switches?.().includes('c-road-all')) try { atlas = await (await ctx.app.get('ultra/road/lean.json')).json(); } catch { atlas = null; }
  // District sets keep the covers in a layer only r-mat's road fills.
  if (atlas && atlas.names?.covers === undefined && !(atlas.more?.covers !== undefined && ctx.shared.matRoad)) atlas = null;
  return C.wrap({
    scenery: true,
    bindings: [
      ['var<storage, read> drB: array<vec4f>', { buffer: { type: 'read-only-storage' } }, buf],
      ['var drSmp: sampler', { sampler: {} }, smp],
      ...(look.bindings ?? []),
    ],
    wgsl: core(L, C, base.length / 4, { mat, atlas, paint: !!look.paint, debug }) + '\n' + look.wgsl,
    hooks: { surface: 'return s;' },
    // The earlier carriageway shading is never reached, so keep it out of the pipeline shared with walks and curbs.
    compose(plugs) {
      const road = plugs.find((p) => p.name === 'road');
      if (road?.hooks?.surface === 'return matRoadSurface(s);' && road.wgsl?.includes('fn roadSurface(')) road.hooks = { ...road.hooks, surface: 'return roadSurface(s);' };
    },
    // Markings float 6-12 mm over the paving; near the eye they are let down, as the r-mat road does when present.
    ...(!ctx.shared.matRoad && { vertex: { families: [19], reach: 0.01, body: `var o = v;
  if ((v.extra & 0x8000u) != 0u${L.laid ? ' && (v.extra & 7u) != 5u' : ''}) { o.pos.y -= select(0.0065, 0.0035, v.param == 2u) * (1.0 - smoothstep(40.0, 90.0, distance(v.pos, F.eye.xyz))); }
  return o;` } }),
    ...(look.begin && { begin: look.begin }),
    // Carriageway and markings skip the earlier road shading. Wraps whatever `surface` is by now.
    patch(code) {
      const at = /fn surface\(\s*(\w+)\s*:\s*Surf\s*\)\s*->\s*Surf\s*\{/;
      if (!at.test(code)) throw new Error('r-dayroad: no surface entry');
      return code.replace(at, 'fn drNext($1: Surf) -> Surf {') + `
fn surface(s: Surf) -> Surf {
  if (s.family == 16u || s.family == 19u) { return drSurface(s); }
  return drNext(s);
}
`;
    },
    stats: () => ({ streets: L.streets.length, junctions: L.junctions.length, texMB: +(texBytes / 1e6).toFixed(1), tier: C.is('high') ? 'high' : 'low', ...(look.stats?.() ?? {}) }),
  });
};

function core(L, C, ownAt, { mat, atlas, paint, debug }) {
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return /* wgsl */`
const drASPH = ${v3(TONE.asphalt)}; const drCONC = ${v3(TONE.concrete)};
const drWHITE = ${v3(TONE.white)}; const drYEL = ${v3(TONE.yellow)}; const drGRN = ${v3(TONE.green)};
fn drRow(i: u32) -> vec4f { return drB[${ownAt}u + i]; }

struct drF {
  p: vec2f, q: vec2f, gx: vec2f, gy: vec2f, across: vec2f, along: vec2f,
  lane: f32, pitch: f32, lanes: f32, dir: f32, half: f32, edge: f32,
  load: f32, wait: f32, ahead: f32, age: f32, seed: f32, street: u32, kind: u32, known: f32,
  box: f32, xq: vec2f, xlane: f32, xpitch: f32, xlanes: f32, xload: f32, xacross: vec2f, xalong: vec2f,
  tint: vec3f, dist: f32, px: f32, hi: bool,
  // Added: footprint in world xz, view direction toward the eye, edges left and right of the centre line,
  // extent of the street along v, and the crossing street's index and seed.
  wx: vec2f, wy: vec2f, V: vec3f, left: f32, right: f32, span: vec2f, wear: f32, xstreet: u32, xseed: f32, xage: f32,
  // Signed metres inside the crossing street's footprint (negative outside, -9 if none within 4 m); the x fields are set whenever it exceeds -4.
  xin: f32,
};
struct drS { col: vec3f, n: vec2f, rough: f32, ao: f32, cav: f32, rub: f32, cut: f32 };
struct drMark { col: vec3f, shape: u32, age: f32, edge: f32, hw: f32, fp: f32 };

/** A neutral surface of the given kind, for looks to start from. */
fn drBase(F: drF) -> drS { return drS(select(drASPH, drCONC, F.kind == 1u), vec2f(0.0), 0.85, 1.0, 1.0, 0.0, 0.0); }
/** Tilt given in the street frame, turned into world xz. */
fn drTilt(F: drF, n: vec2f) -> vec2f { return F.across * n.x + F.along * n.y; }
fn drHash(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
/** Where wheels run in a lane, 0..1. */
fn drPath(lane: f32, pitch: f32) -> f32 {
  let d = abs(abs(fract(lane) - 0.5) * pitch - min(0.9, pitch * 0.26));
  let t = saturate(1.2 - d * 1.6);
  return t * t * (3.0 - 2.0 * t);
}
/** Coverage of a line of half width w at signed distance d under a pixel px wide. */
fn drLine(d: f32, w: f32, px: f32) -> f32 {
  let f = max(px * 1.3, 0.0008);
  return saturate((min(d + f * 0.5, w) - max(d - f * 0.5, -w)) / f);
}

struct drHit { seg: u32, st: u32, q: vec2f, d: vec2f, gap: f32, depth: f32 };

fn drSegT(g: u32, p: vec2f) -> f32 {
  let o = ${L.segAt}u + g * 4u; let A = drB[o]; let B = drB[o + 1u]; let M = drB[o + 2u];
  let a = dot(p - A.xy, M.xy); let b = dot(p - (A.xy + A.zw * B.x), M.zw);
  return a / max(a - b, 1e-4);
}
fn drHitOf(g0: u32, p: vec2f) -> drHit {
  var g = g0; let R = drB[${L.segAt}u + g * 4u + 3u];
  var t = drSegT(g, p);
  for (var i = 0; i < 3; i++) {
    if (t < 0.0 && f32(g) > R.z) { g -= 1u; } else if (t > 1.0 && f32(g) < R.w) { g += 1u; } else { break; }
    t = drSegT(g, p);
  }
  let o = ${L.segAt}u + g * 4u; let A = drB[o]; let B = drB[o + 1u];
  let st = u32(B.w); let so = ${L.streetAt}u + st * 4u; let E = drB[so + 1u]; let side = drB[so + 2u].w;
  let u = dot(p - A.xy, vec2f(-A.w, A.z)) * side;
  let ou = max(max(-E.x - u, u - E.y), 0.0); let ov = max(max(-t, t - 1.0), 0.0) * B.x;
  let gap = length(vec2f(ou, ov));
  let depth = select(-gap, min(min(u + E.x, E.y - u), min(t, 1.0 - t) * B.x + select(0.0, 50.0, (t > 0.5 && f32(g) < R.w) || (t <= 0.5 && f32(g) > R.z))), gap <= 0.0);
  return drHit(g, st, vec2f(u, B.y + t * B.z), A.zw, gap, depth);
}

fn drCell(p: vec2f) -> vec4f {
  let c = floor((p - vec2f(${fl(L.x0)}, ${fl(L.z0)})) / ${fl(L.cell)});
  if (any(c < vec2f(0.0)) || c.x >= ${fl(L.nbx * L.block)} || c.y >= ${fl(L.nbz * L.block)}) { return vec4f(-1.0); }
  let i = vec2u(c); let b = (i.y / ${L.block}u) * ${L.nbx}u + i.x / ${L.block}u;
  let at = drB[${L.topAt}u + b / 4u][b % 4u];
  if (at < 0.0) { return vec4f(-1.0); }
  return drB[u32(at) + (i.y % ${L.block}u) * ${L.block}u + i.x % ${L.block}u];
}

fn drFrame(pos: vec3f, cell: vec4f, kind: u32) -> drF {
  var F: drF;
  let rel = pos - shU.eye.xyz; let dist = max(length(rel), 1e-3);
  // Footprint from distance and view angle; screen derivatives shimmer under jitter.
  let w = max(dist * shU.eye.w, 1e-4);
  let fwd = rel.xz / max(length(rel.xz), 1e-4);
  let len = w / max(abs(rel.y) / dist, 0.015);
  F.p = pos.xz; F.wx = vec2f(-fwd.y, fwd.x) * w; F.wy = fwd * len; F.V = -rel / dist;
  F.dist = dist; F.px = sqrt(w * len); F.hi = ${C.on('high')}; F.kind = kind;
  F.q = pos.xz; F.across = vec2f(1.0, 0.0); F.along = vec2f(0.0, 1.0);
  F.pitch = 3.5; F.lane = pos.x / 3.5; F.half = 50.0; F.left = 50.0; F.right = 50.0; F.edge = 9.0;
  F.ahead = 1e4; F.age = 0.55; F.seed = 3.0; F.wear = 0.5; F.span = vec2f(-1e4, 1e4);
  F.xin = -9.0; F.xpitch = 3.5; F.xacross = vec2f(0.0, 1.0); F.xalong = vec2f(1.0, 0.0);

  if (kind != 2u && cell.x >= 0.0) {
    // Candidates come highest rank first: the first that holds the point wins, else the nearest.
    var H: array<drHit, 3>; var n = 0; var best = -1; var near = 5.0; var inside = false;
    for (var i = 0; i < 3; i++) {
      if (cell[i] < 0.0) { break; }
      H[i] = drHitOf(u32(cell[i]), F.p); n = i + 1;
      if (!inside) {
        if (H[i].gap <= 0.3) { best = i; inside = true; }
        else if (H[i].gap < near) {
          // Where neither holds the point, the higher-ranked street keeps its own roadside.
          if (best < 0 || H[i].gap + 2.5 < near) { near = H[i].gap; best = i; }
        }
      }
    }
    if (best >= 0) {
      let h = H[best]; let so = ${L.streetAt}u + h.st * 4u;
      let A = drB[so]; let E = drB[so + 1u]; let S = drB[so + 2u]; let R = drB[${L.segAt}u + h.seg * 4u + 3u];
      F.known = 1.0; F.street = h.st; F.q = h.q; F.along = h.d; F.across = vec2f(-h.d.y, h.d.x) * S.w;
      F.pitch = A.y; F.lanes = A.z; F.lane = (h.q.x - A.x) / A.y;
      F.left = E.x; F.right = E.y; F.half = 0.5 * (E.x + E.y); F.edge = max(min(h.q.x + E.x, E.y - h.q.x), 0.0);
      F.age = E.z; F.wear = E.w; F.seed = S.x; F.span = drB[so + 3u].zw;
      let ln = floor(F.lane);
      let on = ln >= 0.0 && ln < A.z;
      let back = ln < A.w;
      F.dir = select(0.0, select(1.0, -1.0, back), on);
      F.load = select(0.15, E.w, on);
      F.ahead = min(select(R.x - h.q.y, h.q.y - R.y, back), 1e4);
      F.wait = select(0.0, 1.0 - smoothstep(0.0, 28.0, F.ahead), on);
      for (var i = 0; i < n; i++) {
        if (i == best) { continue; }
        let x = H[i];
        if (x.gap > 4.0 || abs(dot(x.d, h.d)) > 0.8) { continue; }
        let xo = ${L.streetAt}u + x.st * 4u; let XA = drB[xo]; let XE = drB[xo + 1u]; let XS = drB[xo + 2u];
        // An alley or driveway mouth is no junction for the street it opens on.
        if (XA.z < 1.5 && XE.x + XE.y < 7.2 && XS.z < S.z) { continue; }
        if (x.depth <= F.xin) { continue; }
        F.xin = x.depth; F.box = step(x.gap, 1.5); F.xq = x.q; F.xpitch = XA.y; F.xlanes = XA.z; F.xlane = (x.q.x - XA.x) / XA.y;
        F.xload = select(0.0, XE.w, F.xlane >= 0.0 && F.xlane < XA.z);
        F.xalong = x.d; F.xacross = vec2f(-x.d.y, x.d.x) * XS.w; F.xstreet = x.st; F.xseed = XS.x; F.xage = XE.z;
        F.edge = max(F.edge, 9.0 * step(x.gap, 0.0));
      }
    }
  }
  F.gx = vec2f(dot(F.wx, F.across), dot(F.wx, F.along)); F.gy = vec2f(dot(F.wy, F.across), dot(F.wy, F.along));
  return F;
}

fn drMarkCol(tint: vec3f) -> vec3f {
  let t = tint / max(max(tint.r, max(tint.g, tint.b)), 1e-3);
  let c = select(drWHITE, t * 0.35, min(t.r, min(t.g, t.b)) < 0.7);
  return select(select(c, drGRN, t.g > 0.9 && t.r < 0.6), drYEL, t.b < 0.45 && t.r > 0.9 && t.g > 0.3);
}
${paint ? '' : `fn drPaint(F: drF, g: drS, m: drMark) -> drS {
  var r = g;
  let scrub = select(g.rub, g.rub * 0.4, m.shape == 0u);
  let keep = saturate(0.92 - m.age * 0.15 - scrub * (0.2 + m.age * 0.25) + select(0.0, 0.05, m.shape == 2u)) * (1.0 - g.cut * 0.7);
  let cover = select(1.0, mix(saturate(m.edge / max(m.fp, 0.006) + 0.3), 1.0, smoothstep(0.1, 0.5, m.fp / max(m.hw, 0.01))), m.hw > 0.0);
  let ground = shLum(g.col) / select(${fl(lum(TONE.asphalt))}, ${fl(lum(TONE.concrete))}, F.kind == 1u);
  let pc = m.col * clamp(mix(1.0, ground, 0.4), 0.75, 1.15) * (1.0 - scrub * 0.12);
  let a = keep * cover;
  r.col = mix(g.col, pc, a); r.rough = mix(g.rough, 0.72, a * 0.6); r.n = g.n * (1.0 - a * 0.4);
  r.rub = a;
  return r;
}`}

/** Cast iron covers of the road plan. */
fn drCover(g: drS, F: drF, ci: f32) -> drS {
  var r = g;
  if (ci < 0.0 || F.dist > 70.0) { return r; }
  let o = ${L.coverAt}u + u32(ci) * 2u; let A = drB[o]; let B = drB[o + 1u];
  let rel = F.p - A.xy; let q = vec2f(dot(rel, A.zw), dot(rel, vec2f(-A.w, A.z)));
${atlas ? `  let uv = q * B.xy + 0.5;
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) { return r; }
  let row = floor(B.z / 4.0);
  let at = (vec2f(B.z - row * 4.0, row) * ${fl(atlas.cell)} + ${fl(atlas.pad)}) / ${fl(atlas.size)} + uv * ${fl((atlas.cell - 2 * atlas.pad) / atlas.size)};
  let lod = clamp(log2(F.px * ${fl(atlas.cell - 2 * atlas.pad)} * sqrt(B.x * B.y)), 0.0, 4.0);
  let t = textureSampleLevel(roadTex, roadSmp, at, roadL_COV, lod);
  let a = t.a * (1.0 - smoothstep(50.0, 70.0, F.dist));
  if (a < 0.01) { return r; }
  let e = textureSampleLevel(roadTex, roadSmp, at + vec2f(${fl(atlas.cell / atlas.size)}, 0.0), roadL_COV, lod);
  let tn = e.xy * 2.0 - 1.0;
  r.col = mix(r.col, t.rgb * t.rgb * 0.75, a); r.rough = mix(r.rough, clamp(e.z, 0.55, 0.8), a);
  r.n = mix(r.n, A.zw * tn.x + vec2f(-A.w, A.z) * tn.y, a); r.cav = mix(r.cav, 1.0, a); r.cut = max(r.cut, a);
  return r;` : `  let grate = B.z >= 6.0;
  let e = abs(q) * B.xy * 2.0;
  let k = select(length(e), max(e.x, e.y), grate);
  let rad = 0.5 / max(B.x, B.y);
  let d = (k - 0.8) * rad;
  let a = saturate(0.5 - d / max(F.px, 0.004)) * (1.0 - smoothstep(50.0, 70.0, F.dist));
  let ring = (1.0 - smoothstep(0.0, 0.35, d)) * (1.0 - a);
  r.col *= 1.0 - ring * 0.18;
  if (a <= 0.0) { return r; }
  let fine = 1.0 - smoothstep(0.01, 0.04, F.px);
  let pat = select(0.5 + 0.5 * sin(k * 40.0), step(0.5, fract(q.x * 14.0)), grate);
  let rim = smoothstep(0.68, 0.74, k);
  let iron = vec3f(0.055, 0.05, 0.046) * (1.0 + (pat - 0.5) * 0.7 * fine * (1.0 - rim)) * (1.0 - drLine(d + 0.012, 0.01, F.px) * 0.6);
  r.col = mix(r.col, iron, a); r.rough = mix(r.rough, 0.62, a); r.n *= 1.0 - a; r.cav = mix(r.cav, 1.0, a); r.cut = max(r.cut, a);
  return r;`}
}

fn drSurface(s0: Surf) -> Surf {
  let paint = (s0.family & 255u) == 19u;
  var kind = s0.param;
  if (paint) { kind = (s0.extra >> 6u) & 1u; }
  let cell = drCell(s0.pos.xz);
  var F = drFrame(s0.pos, cell, kind);
  let tint = s0.albedo * 2.0;
  F.tint = select(tint, vec3f(1.0), paint);
  var r = drCover(drGround(F), F, cell.w);
${debug ? `  let hh = drHash(vec2f(f32(F.street), 1.0));
  var dc = mix(vec3f(0.05), hh * 0.3, F.known);
  dc = mix(dc, vec3f(0.02), drPath(F.lane, F.pitch) * step(0.5, abs(F.dir)));
  dc = mix(dc, vec3f(0.5, 0.05, 0.05), F.wait * 0.6);
  dc = mix(dc, vec3f(0.05, 0.4, 0.05), F.box * 0.4 + drPath(F.xlane, F.xpitch) * F.xload * 0.5);
  dc = mix(dc, vec3f(0.6), step(fract(F.q.y / 4.57), 0.05) * 0.6);
  r.col = dc;` : ''}
  var cls = select(0u, 1u, kind == 1u);
  if (paint) {
    let ri = s0.extra & 7u;
    var m: drMark;
    m.col = drMarkCol(tint); m.shape = s0.param; m.age = 0.3 + f32((s0.extra >> 3u) & 7u) / 7.0 * 0.7;
    m.hw = select(select(array<f32, 4>(0.06, 0.1, 0.15, 0.25)[ri & 3u], 0.3, ri == 4u), 0.0, ri >= 5u);
    m.edge = select(9.0, m.hw - abs(s0.uv.y), ri < 5u);
    m.fp = F.px;
    r = drPaint(F, r, m);
    if (r.rub > 0.5) { cls = 2u; }
  }
  var s = s0;
  let N = normalize(s0.n);
  shGeo = N; shHasGeo = true;
  s.albedo = max(r.col, vec3f(0.002));
  s.n = normalize(N + vec3f(r.n.x, 0.0, r.n.y));
  s.rough = clamp(r.rough, 0.35, 1.0); s.ao = saturate(r.ao); s.metal = 0.0; s.emis = vec3f(0.0);
${mat ? '  matClass = select(select(MAT_ASPHALT, MAT_ROADCONCRETE, cls == 1u), MAT_ROADPAINT, cls == 2u); matCavity = r.cav;\n  // Holds sunlit concrete back from bleaching and leaves shade alone, as the r-mat road does.\n  shLit = select(1.0, 0.86 + select(0.0, 0.14 * saturate(r.rub), paint), kind == 1u);' : ''}
  return s;
}
`;
}
