// Carriageway and markings of the `road` lane under r-mat. road.js loads this when r-mat will load, puts its layers
// in place of the two only the old carriageway and paint read, appends its tables to the road buffer and hands
// families 16 and 19 to it.
// A carriageway pixel on Green St takes three lookups nearby (wear and grain at two scales); the low tier takes one.
import { fl, v3 } from '../shade-gpu.js';
import { PLUGINS } from './list.js';
import { matLoads } from './r-mat-lib.js';
import { webpLayers, district } from './plug.js';

const v2 = (a) => `vec2f(${a.map(fl).join(', ')})`;
const inflate = async (r) => new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
const LANE = 3.5, SLAB = 4.57, ROWS = 256, COLS = 8;

/**
 * qroad sampling: the exact footprint of a pixel on level ground, worked out from the camera axes so that it holds
 * steady under jitter. Taken from the radial distance it came out 15-50% too large toward the bottom and corners of
 * the frame. Concrete grain also takes the mip bias other textures get under temporal antialiasing, and the sampler
 * filters as the rest of the engine does. `off=qroad` or `off=qroad-mips`, read at load, keeps the earlier sampling.
 */
export const SAMPLING = { aniso: 8, bias: 0.5 };
export function sampling(ctx) {
  const on = (n) => (ctx.app?.switch?.(n) ?? { on: true }).on !== false;
  if (!on('qroad') || !on('qroad-mips')) return null;
  const most = +(ctx.Q?.get?.('aniso') ?? SAMPLING.aniso) || SAMPLING.aniso;
  return { aniso: Math.max(4, Math.min(SAMPLING.aniso, most)), get scale() { return ctx.shared?.rTemporal ? 2 ** -SAMPLING.bias : 1; } };
}
const FOOT = `  // The exact footprint on level ground, from the camera axes.
  let qR = shU.toWorld[0].xyz; let qU = shU.toWorld[1].xyz; let qD = rel / dist;
  let qw = max(max(-dot(rel, shU.toWorld[2].xyz), 0.1 * dist) * shU.eye.w, 1e-4);
  let qi = 1.0 / select(min(qD.y, -0.015), max(qD.y, 0.015), qD.y > 0.0);
  let qa = (qR.xz - qD.xz * (qR.y * qi)) * qw; let qb = (qU.xz - qD.xz * (qU.y * qi)) * qw;
  F.c.dx = qa; F.c.dy = qb; F.c.px = max(sqrt(abs(qa.x * qb.y - qa.y * qb.x)), 1e-4); F.c.lod = log2(F.c.px);
`;
/** Lays the corrected sampling over the road shading. */
export function sampled(code, { scale }) {
  const at = '  F.c.px = sqrt(w * len); F.c.lod = log2(F.c.px);\n';
  if (!code.includes(at)) return code;
  code = code.replace(at, () => at + FOOT);
  if (scale !== 1) code = code.replace('let gqx = select(F.qx, F.c.dx.yx, inBox); let gqy = select(F.qy, F.c.dy.yx, inBox);', `let gqx = select(F.qx, F.c.dx.yx, inBox) * ${fl(scale)}; let gqy = select(F.qy, F.c.dy.yx, inBox) * ${fl(scale)};`);
  return code;
}

/** What sets each slab apart, two rows apiece: [tone, warmth, wear, joint darkness] and [drift across, drift along, grain, 0]. */
function slabs() {
  let seed = 4571;
  const R = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const g = () => (R() + R() + R() - 1.5) / 1.5;
  const out = new Float32Array(ROWS * COLS * 8);
  // Long stretches of one age run the width of the street.
  const stretch = []; for (let r = 0, left = 0, v = 0; r < ROWS; r++) { if (left-- <= 0) { left = 6 + Math.floor(R() * 10); v = (R() - 0.5) * 0.18; } stretch.push(v); }
  for (let c = 0; c < COLS; c++) {
    let left = 0, pour = 0, warm = 0, last = 0, side = 1;
    for (let r = 0; r < ROWS; r++) {
      // Slabs poured together share a tone; neighbours still differ.
      if (left-- <= 0) { left = 2 + Math.floor(R() * 4); side = R() < 0.8 ? -side : side; pour = side * (0.08 + R() * 0.1); warm = g() * 0.9 - side * 0.3; }
      let t = g() * 0.2; if (Math.abs(t - last) < 0.08) t = last + (last > 0 ? -0.12 : 0.12);
      last = t;
      let tone = 1 + stretch[r] + pour + t, w = warm + g() * 0.5, wear = 0.8 + R() * 0.35;
      const q = R();
      if (q < 0.04) { tone = 1.2 + R() * 0.05; w = -1; wear = 0.65; } // replaced
      else if (q < 0.08) { tone = 0.8 + R() * 0.04; w = 1; wear = 1.1; } // older
      out.set([tone, w, wear, 0.6 + R() * 0.4, g() * 0.16, g() * 0.22, 0.8 + R() * 0.5, 0], (r * COLS + c) * 8);
    }
  }
  return out;
}

/**
 * How each kind of stamp acts, four rows apiece: [gain, gain lost with height, offset, scale], [smoothed, darkening rgb],
 * [cover rgb, cover], [roughness, its share, roughness taken off, relief flattened]. Cracks (0, 10) also cut cavity and paint.
 */
function kinds(K) {
  const soil = [0.13, 0.11, 0.085], T = new Float32Array(11 * 16);
  const put = (k, { g = 1, hk = 0, lo = 0, hi = 1, sm = 0, dark = [0, 0, 0], to = [0, 0, 0], cov = 0, rt = 0, rw = 0, dr = 0, flat = 0 } = {}) =>
    T.set([g, hk, lo, 1 / (hi - lo), sm, ...dark, ...to, cov, rt, rw, dr, flat], k * 16);
  for (let k = 0; k < 11; k++) put(k);
  for (const k of [0, 10]) put(k, { g: 1.1, dark: [0.55, 0.55, 0.55] });
  put(1, { lo: 0.15, hi: 0.6, sm: 1, to: K.seal, cov: 0.8, rt: 0.6, rw: 1, flat: 0.8 });
  put(7, { lo: 0.3, hi: 0.6, sm: 1, to: K.asphalt.map((v) => v * 0.65), cov: 0.85, rt: 0.72, rw: 1 });
  put(2, { dark: [0.35, 0.35, 0.35], dr: 0.06 });
  put(3, { g: 1.4, dark: [0.4, 0.44, 0.5] });
  put(4, { g: 1.3, hk: 0.7, to: soil, cov: 0.7 });
  put(6, { dark: [0.3, 0.3, 0.3] });
  return T;
}

/** Braking wear builds up on the approach to every crossing, and driveway mouths don't break the curb line. */
function approaches(src, P) {
  const T = Float32Array.from(src), n = P.nc, x = (k) => P.field.x0 + k * P.corr;
  const mids = new Set(); for (let k = 0; k < n; k++) if (T[k * 8 + 7] > 0) mids.add(T[k * 8 + 4] + T[k * 8 + 5] * T[k * 8 + 6] * 0.5);
  for (let k = 0; k < n; k++) for (let e = 0; e < 2; e++) {
    // Westbound traffic keeps to the north side and brakes east of a crossing.
    let b = 0; for (const m of mids) { const d = (x(k) - m) * (e ? -1 : 1) - 12; b = Math.max(b, d < 0 ? 0.5 + d / 24 : 1 - d / 45); }
    T[k * 8 + 2 + e] = Math.max(src[k * 8 + 2 + e], b);
    let lo = src[k * 8 + e];
    if (lo < 14) for (let j = Math.max(0, k - 4); j <= Math.min(n - 1, k + 4); j++) lo = Math.min(lo, src[j * 8 + e]);
    if (src[k * 8 + e] - lo < 8) T[k * 8 + e] = lo;
  }
  return T;
}

/** Null when r-mat or this part stays out. */
export async function load(ctx, S, P, plan = null) {
  const Q = ctx.Q;
  if (!matLoads(Q, PLUGINS)) return null;
  const only = names(Q.get('matparts'));
  if ((only.length && !only.includes('road')) || names(Q.get('matskip')).includes('road')) return null;
  const get = (f) => ctx.app.get(`ultra/r-mat/road/${f}`);
  let J, layers, corr;
  try {
    J = await get('road.json').then((r) => r.json());
    [layers, corr] = await Promise.all([J.webp ? null : get('layers.bin').then(inflate), P.none ? new Uint8Array(P.nc * 32) : get('corridor.bin').then(inflate)]);
  }
  catch (e) { console.warn('r-mat-road: no data', e); return null; }
  if (J.size !== S.size || J.mips !== S.mips || corr.byteLength !== P.nc * 32) return null;
  const table = approaches(new Float32Array(corr.buffer, corr.byteOffset, corr.byteLength / 4), P);
  const slots = [S.names.conc, S.names.paint];
  // bake/roadfix.mjs lays Green St out in street records without lanes, with wear in the field and flush paint.
  let laid = false;
  if (plan && !P.none) for (let r = P.streetAt; r + 2 < (P.gridAt ?? P.stampAt); r += 3) if (plan[r * 4 + 2] === 0 && plan[r * 4 + 8] <= -1e4) { laid = true; break; }
  let at = 0, buf = null;
  const state = new Float32Array([1, 1, 1, 0]);
  const set = (wear, sheen, high) => {
    const v = [+wear, +sheen, +high];
    if (!buf || v.every((x, i) => x === state[i])) return;
    state.set(v); ctx.device.queue.writeBuffer(buf, at * 16, state);
  };

  const fine = sampling(ctx);
  return {
    ...(fine && { aniso: fine.aniso }),
    /** Overwrites the old concrete grain and paint wear, which nothing else reads. */
    upload(d, tex) {
      if (J.webp) return webpLayers(ctx.app, d, 'ultra/r-mat/road/', J.webp, tex, { w: S.size, h: S.size, mips: S.mips, slot: (l) => slots[l] });
      let o = 0;
      for (let l = 0; l < J.layers.length; l++) for (let m = 0; m < S.mips; m++) {
        const b = (S.size >> m) >> 2;
        d.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, slots[l]] }, layers, { offset: o, bytesPerRow: b * 16, rowsPerImage: b }, [b * 4, b * 4, 1]);
        o += b * b * 16;
      }
    },
    extend(data) {
      at = data.length / 4;
      const T = slabs(), Q = kinds(J.look), out = new Float32Array(data.length + 4 + table.length + T.length + Q.length);
      out.set(data); out.set(state, data.length); out.set(table, data.length + 4); out.set(T, data.length + 4 + table.length); out.set(Q, data.length + 4 + table.length + T.length);
      return out;
    },
    share(buffer) { buf = buffer; ctx.shared.matRoad = { set, layers: J.layers.length }; },
    /** Puts this shading in place of the old carriageway and paint, so neither is compiled twice. */
    wgsl(code, C, X) {
      const cut = (name) => { const i = code.indexOf(`fn ${name}(`); if (i < 0) return; const e = code.indexOf('\n', i), j = code[e - 1] === '}' ? e : code.indexOf('\n}\n', i) + 2; code = code.slice(0, i) + code.slice(j + 1); };
      const a = /if \(fam == 16u\) \{ r = roadCarriage\([^;]*; \}/, b = /else if \(fam == 19u\) \{ r = roadPaint\([^;]*; \}/;
      if (a.test(code) && b.test(code)) {
        code = code.replace(a, 'if (fam == 16u) { return s; }').replace(b, '');
        for (const f of ['roadCarriage', 'roadPaint', 'roadLanes', 'roadTrack', 'roadMain']) cut(f);
      }
      code = code.replace(/(fn roadDirect\([^)]*\) -> vec3f \{)/, '$1\n  let mf = s.family & 255u;\n  if ((mf == 16u || mf == 19u) && matOn) { return base; }');
      const own = wgsl(J, S, P, C, X, at, laid, district(ctx.app));
      return code + (fine ? sampled(own, fine) : own);
    },
    // Markings float 6-12 mm over the paving, enough for screen occlusion and contact shadows to outline them.
    // Near the eye they are let down to about 3 mm, keeping their order; far off the old gap guards against z-fighting.
    vertex: { families: [19], reach: 0.01, body: `var o = v;
  if ((v.extra & 0x8000u) != 0u${laid ? ' && (v.extra & 7u) != 5u' : ''}) { o.pos.y -= select(0.0065, 0.0035, v.param == 2u) * (1.0 - smoothstep(40.0, 90.0, distance(v.pos, F.eye.xyz))); }
  return o;` },
  };
}

function wgsl(J, S, P, C, X, at, laid = false, wide = false) {
  const K = J.look, [cLo, , cHi] = K.rough.concrete, [aLo, , aHi] = K.rough.asphalt, pMid = K.rough.paint[1];
  const inner = (S.cell - 2 * S.pad) / S.size, slabAt = at + 1 + P.nc * 2, kindAt = slabAt + ROWS * COLS * 2;
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return /* wgsl */`
const matRoadSURF = roadL_CONC; const matRoadWEAR = roadL_PAINT;
const matRoadKS = ${v2(J.tile.surf.map((v) => 1 / v))}; const matRoadKW = ${v2(J.tile.wear.map((v) => 1 / v))};
// Clean concrete, raised so that the worn mean lands on the given colour.
const matRoadCONC = ${v3(K.concrete.map((v) => v * 1.12))}; const matRoadASPH = ${v3(K.asphalt)}; const matRoadSEAL = ${v3(K.seal)};
const matRoadWHITE = ${v3(K.white)}; const matRoadYEL = ${v3(K.yellow)}; const matRoadGRN = ${v3(K.green)};
const matRoadLANE = ${fl(LANE)}; const matRoadSLAB = ${fl(SLAB)};

struct matRoadF {
  c: roadC,
  q: vec2f,        // metres across and along the street
  qx: vec2f, qy: vec2f, // footprint in that frame
  across: vec2f, along: vec2f, // world directions of q
  lane: f32,       // position in lanes; whole numbers are lane edges
  pitch: f32,      // lane width
  load: f32,       // traffic on this lane
  wait: f32,       // how much traffic queues here
  edge: f32,       // metres to the curb
  age: f32,
  seed: f32,
  cross: vec4f,    // lanes of a street crossing here: first edge, width, count, half width of that street
  box: f32,        // 1 inside a junction
  loose: f32,      // wheel load read from the field, where no lanes are known
  hi: bool, det: bool, wear: bool, sheen: bool, lined: bool,
  wl: f32, wa: f32, wp: f32, wx: vec2f, wy: vec2f, // the frame wear is laid in
  joints: f32,
${laid ? '  laid: bool, half: f32, left: f32,' : ''}
};

/** Coverage of two joints of half width w. Far off they widen and fade more slowly than their true coverage, so the grid stays readable. */
fn matRoadJoint(d: vec2f, w: vec2f, px: vec2f) -> vec2f {
  let ww = max(w, px * 0.3); let f = max(px * 1.56, vec2f(0.0008));
  return saturate((min(d + f * 0.5, ww) - max(d - f * 0.5, -ww)) / f) * pow(w / ww, vec2f(0.6)) * (1.0 - smoothstep(vec2f(0.6), vec2f(2.0), px));
}

/** Smooth noise in 0..1 along two lines. */
fn matRoadRun(x: vec2f, k: vec2f) -> vec2f {
  let i = floor(x); let f = x - i; let o = k * 78.233;
  let a = fract(sin(i * 12.9898 + o) * 43758.5453); let b = fract(sin((i + 1.0) * 12.9898 + o) * 43758.5453);
  return mix(a, b, f * f * (3.0 - 2.0 * f));
}

fn matRoadFrame(pos: vec3f, rel: vec3f, dist: f32, sw: vec4f) -> matRoadF {
  var F: matRoadF;
  // Footprint from distance and view angle; screen derivatives shimmer under jitter.
  let w = max(dist * shU.eye.w, 1e-4);
  let fwd = rel.xz / max(length(rel.xz), 1e-4);
  let len = w / max(abs(rel.y) / dist, 0.015);
  F.c.p = pos.xz; F.c.dx = vec2f(-fwd.y, fwd.x) * w; F.c.dy = fwd * len; F.c.dist = dist;
  F.c.px = sqrt(w * len); F.c.lod = log2(F.c.px);
  F.hi = ${C.on('high')} && sw.z > 0.5; F.det = ${C.on('detail')}; F.wear = sw.x > 0.5; F.sheen = sw.y > 0.5;
  // Until a street claims it, paving lies on a world grid.
  F.edge = 9.0; F.age = 0.55; F.pitch = matRoadLANE; F.seed = 3.0;
  F.q = pos.zx; F.lane = pos.z / matRoadLANE; F.across = vec2f(0.0, 1.0); F.along = vec2f(1.0, 0.0);
  return F;
}

fn matRoadIn(F: matRoadF, v: vec2f) -> vec2f { return vec2f(dot(v, F.across), dot(v, F.along)); }

/** Green St: one unbroken grid hung on the centre line, carried through the junctions. */
fn matRoadMain(F: ptr<function, matRoadF>, k: vec4f) {
  let p = (*F).c.p;
  let f = clamp((p.x - roadF0.x) / ${fl(P.corr)}, 0.0, ${fl(P.nc - 1.001)}); let i = ${at + 1}u + u32(f) * 2u;
  let t = mix(roadB[i], roadB[i + 2u], fract(f));
  (*F).cross = roadB[i + 1u + select(0u, 2u, fract(f) > 0.5)];
  let o = p.y - k.x;
  (*F).q = vec2f(o, p.x); (*F).lane = o / matRoadLANE; (*F).age = k.z; (*F).seed = 0.0;
  let side = select(t.xz, t.yw, o > 0.0);
  (*F).edge = side.x - abs(o); (*F).wait = side.y;
  // Outer slabs carry bikes and parked cars, except where the street widens to four lanes.
  (*F).load = mix(1.0, mix(0.3, 0.8, smoothstep(7.2, 7.8, k.y) * step(abs(o), 7.0)), step(1.0, abs((*F).lane)));
  let X = (*F).cross;
  // The box takes in every slab whose middle lies within the crossing.
  let mid = (floor(p.x / matRoadSLAB) + 0.5) * matRoadSLAB; let mo = (floor(o / matRoadLANE) + 0.5) * matRoadLANE;
  (*F).box = select(0.0, step(abs(mid - (X.x + X.y * X.z * 0.5)), X.w + 1.0) * step(abs(mo), k.y + 1.5), X.w > 0.0);
  (*F).along = normalize(vec2f(1.0, k.w));
}

fn matRoadStreet(F: ptr<function, matRoadF>, id: u32, uv: vec2f, ux: vec2f, uy: vec2f, dx: vec2f, dy: vec2f) {
  let b = ${P.streetAt}u + (id - 2u) * 3u;
  let A = roadB[b]; let B = roadB[b + 1u]; let Cc = roadB[b + 2u];
  let sg = select(1.0, -1.0, ux.x * uy.y - uy.x * ux.y < 0.0);
  (*F).across = normalize((dx * uy.y - dy * ux.y) * sg + vec2f(1e-12, 0.0)); (*F).along = normalize((dy * ux.x - dx * uy.x) * sg + vec2f(0.0, 1e-12));
  (*F).q = vec2f(uv.x - A.x, uv.y - max(B.w, 0.0)); (*F).lane = (*F).q.x / A.y; (*F).pitch = A.y; (*F).age = B.z; (*F).seed = Cc.z + 1.0;
  let ln = floor((*F).lane);
  let open = u32(Cc.w);
  let on = select(0.0, B.y, ln >= 0.0 && ln < A.z && !(Cc.z >= 100.0 && ln == A.w))
    * select(1.0, smoothstep(Cc.x, Cc.x + 6.0, uv.y), (open & 1u) != 0u) * select(1.0, 1.0 - smoothstep(Cc.y - 6.0, Cc.y, uv.y), (open & 2u) != 0u);
${laid ? `  if ((*F).laid) {
    (*F).half = B.x; (*F).left = A.x;
    (*F).box = select((*F).box, 1.0, B.x > 1000.0); (*F).age = select(min(B.z, 0.6), B.z, B.x > 1000.0);
  } else { (*F).load = on; }` : '  (*F).load = on;'}
}

/** rub: tyre wear here. path: where wheels run, steady along the lane. */
struct matRoadS { s: roadS, rub: f32, path: f32, ero: f32, joint: f32, cav: f32 };

fn matRoadTap(l: i32, uv: vec2f, gx: vec2f, gy: vec2f, F: matRoadF, k: vec2f) -> vec4f {
  if (F.hi && F.c.dist < 120.0) { return textureSampleGrad(roadTex, roadSmp, uv, l, gx * k, gy * k); }
  return textureSampleLevel(roadTex, roadSmp, uv, l, max(F.c.lod + roadLOGN + log2(k.y) + 0.5, 0.0));
}
fn matRoadPath(lane: f32, pitch: f32) -> f32 {
  let d = abs(abs(fract(lane) - 0.5) * pitch - min(0.9, pitch * 0.26));
  let t = saturate(1.2 - d * 1.6);
  return t * t * (3.0 - 2.0 * t);
}

/** Stamped stains, damage and ironwork of the road plan. */
fn matRoadStamps(r: ptr<function, matRoadS>, c: roadC, under: f32) {
  let reach = select(30.0, 70.0, ${C.on('high')});
  if (under <= 0.0 || !${C.on('wear')} || c.dist > reach || !roadIn(c.p)) { return; }
  ${X.look ? X.look.cell : `let q = (c.p - roadF0) / ${fl(X.grid)};
  let ids = roadB[${X.gridAt}u + min(u32(q.y), ${X.gh - 1}u) * ${X.gw}u + min(u32(q.x), ${X.gw - 1}u)];`}
  let fade = 1.0 - smoothstep(reach * 0.7, reach, c.dist);
  for (var e = 0u; e < 4u; e++) {
    let id = ids[e];
    if (id < 0.0) { break; }
    let o = ${X.stampAt}u + u32(id) * 3u;
    let A = roadB[o]; let B = roadB[o + 1u];
    let rel = c.p - A.xy;
    let uv = vec2f(dot(rel, A.zw), dot(rel, B.xy)) + 0.5;
    if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) { continue; }
    let D = roadB[o + 2u];
    let code = u32(D.w); let kind = code >> 3u; let chan = code & 7u;
    let at = D.xy + uv * ${fl(inner)}; let lod = clamp(c.lod + ${fl(Math.log2(S.cell - 2 * S.pad))} + D.z, 0.0, 4.0);
    let st = B.z * fade;
    let iron = chan == 4u;
    let t = textureSampleLevel(roadTex, roadSmp, at, select(roadL_MASK, roadL_COV, iron), lod);
    if (iron) {
      let a = t.a * st;
      if (a < 0.01) { continue; }
      let d = textureSampleLevel(roadTex, roadSmp, at + vec2f(${fl(S.cell / S.size)}, 0.0), roadL_COV, lod);
      let tn = d.xy * 2.0 - 1.0;
      (*r).s.col = mix((*r).s.col, t.rgb * t.rgb * 0.75, a); (*r).s.rough = mix((*r).s.rough, clamp(d.z, 0.55, 0.8), a);
      (*r).s.n = mix((*r).s.n, normalize(A.zw) * tn.x + normalize(B.xy) * tn.y, a);
      (*r).cav = mix((*r).cav, 1.0, a); (*r).joint = max((*r).joint, a);
      continue;
    }
    let m = saturate(t[chan] * st * under);
    let i = ${kindAt}u + min(kind, 10u) * 4u;
    let G = roadB[i]; let M = roadB[i + 1u]; let O = roadB[i + 2u]; let R = roadB[i + 3u];
    let u = saturate((m * (G.x - G.y * (*r).s.h) - G.z) * G.w) * step(0.004, m);
    let k = mix(u, u * u * (3.0 - 2.0 * u), M.x);
    (*r).s.col = mix((*r).s.col * (1.0 - M.yzw * k), O.rgb, O.w * k);
    (*r).s.rough = mix((*r).s.rough - R.z * k, R.x, R.y * k);
    (*r).s.n *= 1.0 - R.w * k;
    let crack = select(0.0, k, kind == 0u || kind == 10u);
    (*r).cav *= 1.0 - crack * 0.4; (*r).joint = max((*r).joint, crack);
  }
}

fn matRoadGround(F: matRoadF, kind: u32, tint: vec3f, under: f32) -> matRoadS {
  var r: matRoadS;
  let conc = kind == 1u;
  let ln = floor(F.lane); let lf = F.lane - ln;
  let al = F.q.y / matRoadSLAB; let row = floor(al); let af = al - row;
  let fp = abs(F.qx) + abs(F.qy);

  // Wear baked in lane space: rubber, oil, marks, scuffing. Beside the main lanes in a junction it follows the cross street.
  var wl = F.wl; var wa = F.wa; var load = F.load; var gx = F.wx; var gy = F.wy; var path = matRoadPath(wl, F.wp) * F.load;
  let cl = (F.c.p.x - F.cross.x) / max(F.cross.y, 0.1);
  if (F.cross.w > 0.0 && cl > 0.0 && cl < F.cross.z) {
    path = max(path, matRoadPath(cl, F.cross.y) * 0.9);
    if (F.load < 0.5) { wl = cl; wa = ${laid ? 'select(F.q.x, F.c.p.y, F.laid)' : 'F.q.x'}; load = 0.9; gx = F.wx.yx; gy = F.wy.yx; }
  }
  r.path = max(path, F.loose);
  var W = vec4f(0.0, 0.0, 0.0, 0.5);
  if (F.det && F.wear) {
    let wn = floor(wl);
    let uv = vec2f((wl - wn + (wn - 2.0 * floor(wn * 0.5))) * 0.5, wa * matRoadKW.y + fract(wn * 0.618 + F.seed * 0.137));
    W = matRoadTap(matRoadWEAR, uv, gx, gy, F, matRoadKW);
  }
  r.ero = W.w;
  let near = 1.0 - smoothstep(0.1, 0.25, F.c.px);
  // Broad weathering, read from the wear already fetched.
  let wide = matRoadRun(vec2f(dot(F.c.p, vec2f(0.12, 0.09)), dot(F.c.p, vec2f(-0.08, 0.15))), vec2f(5.0, 9.0));
  let mottle = (wide.x + wide.y - 1.0) * 0.22 + (W.w - 0.5) * 0.12;
  // Wide, soft wear across the whole lane, heavier where traffic brakes. In junctions it follows both streets.
  let across = abs(fract(F.wl) - 0.5) * 2.0;
  let lane = (1.0 - smoothstep(0.1, 1.0, across)) * F.load;
  let cross = (1.0 - smoothstep(0.1, 1.0, abs(fract(cl) - 0.5) * 2.0)) * select(0.0, 0.6, F.cross.w > 0.0 && cl > 0.0 && cl < F.cross.z);
  let brake = max(lane, cross) * (0.3 + wide.x * 0.9 + W.w * 0.3) * (1.0 + F.wait * 0.7) * select(0.0, 1.0, F.wear);

  if (conc) {
    let si = ${slabAt}u + ((u32(i32(row + F.seed * 31.0) + 4096) % ${ROWS}u) * ${COLS}u + u32(clamp(ln + 4.0, 0.0, 7.0))) * 2u;
    let T = roadB[si]; let B = roadB[si + 1u];
    // The grid stops at junctions. Their large panels keep some tone of their own.
    let seen = 1.0 - smoothstep(1.2, 3.5, fp.y);
    let far = seen * (1.0 - F.box);
    let own = max(far, seen * F.joints * step(F.pitch, 50.0) * 0.9);
    // Junction frames may be stretched, so grain there lies in world space.
    let inBox = F.box > 0.5;
    let gq = select(F.q, F.c.p.yx, inBox); let gqx = select(F.qx, F.c.dx.yx, inBox); let gqy = select(F.qy, F.c.dy.yx, inBox);
    let h = select(fract(vec3f(T.x * 91.7, T.z * 37.3, T.w * 53.1)), vec3f(0.0), F.box > 0.5);
    var g = vec4f(0.5); var big = 0.0;
    if (F.det && F.hi && near > 0.0) {
      let flip = vec2f(select(1.0, -1.0, h.x > 0.5), 1.0);
      g = mix(g, textureSampleGrad(roadTex, roadSmp, gq * flip * matRoadKS + h.yz, matRoadSURF, gqx * flip * matRoadKS, gqy * matRoadKS), near);
      g.x = 0.5 + (g.x - 0.5) * flip.x;
      // The same aggregate at a larger scale carries the texture out to where the fine one averages away.
      let kb = matRoadKS * 0.45;
      big = (textureSampleGrad(roadTex, roadSmp, gq * kb + h.zy + 0.37, matRoadSURF, gqx * kb, gqy * kb).z - 0.5) * near * smoothstep(0.002, 0.015, F.c.px);
    }
    let ga = 1.0 + ((g.z - 0.5) * 0.8 + big * 0.7) * mix(1.0, B.z, far);
    let drift = dot(vec2f(lf, af) - 0.5, B.xy);
    let tone = mix(1.0, T.x + drift, own) + (0.3 - F.age) * 0.12 + mottle;
    let warm = T.y * own; let worn = mix(1.0, T.z, far);
    let rub = W.x * load * worn;
    let oil = saturate(W.y * load * (0.9 + F.wait * 0.5) * worn);
    let mark = W.z * worn;
    r.rub = rub;
    let soak = (1.0 - rub * (0.32 + F.age * 0.1) * (0.85 + g.w * 0.3)) * (1.05 - brake * worn * 0.17) * (1.0 - oil * 0.3) * (1.0 - mark * 0.5);
    var col = matRoadCONC * (vec3f(1.0) + vec3f(0.04, 0.0, -0.05) * clamp(warm, -1.5, 1.0)) * (tone * ga * soak) * mix(vec3f(1.0), vec3f(1.0, 0.95, 0.9), oil);
    // Grit and grime washed toward the gutter.
    if (F.edge < 4.5) {
      let rag = (W.w - 0.5) * 0.7 + (g.w - 0.5) * 0.3 + (matRoadRun(vec2f(F.q.y * 0.35), vec2f(sign(F.q.x) + 3.0)).x - 0.5) * 0.8;
      let gk = 1.0 - smoothstep(0.6, 1.8, F.edge + rag);
      let gw = 1.0 - smoothstep(0.5, 3.6, F.edge + rag + (wide.y - 0.5) * 1.2);
      col = mix(col, col * vec3f(0.58, 0.52, 0.45), max(gk * 0.9, gw * gw * 0.6));
    }
    // Dry concrete is matte; only the polished cores of the wheel tracks take a sheen.
    var rough = mix(0.92 - (g.w - 0.5) * 0.06, 0.8, smoothstep(0.15, 0.9, rub * 0.8 + r.path * 0.25));
    var n = (g.xy * 2.0 - 1.0) * (0.6 - rub * 0.2) + (h.zx - 0.5) * 0.008 * far;
    r.cav = mix(0.85, 1.0, smoothstep(0.0, 0.5, g.w));

    // Joints, uneven in darkness along their run.
    var j = 0.0;
    let jj = round(vec2f(F.lane, al)); let jl = jj.x; let jr = jj.y;
    let jd = (vec2f(F.lane, al) - jj) * vec2f(F.pitch, matRoadSLAB); let ad = abs(jd);
    if (F.joints > 0.0 && min(ad.x - fp.x, ad.y - fp.y) < 0.2) {
      let keep = ${laid ? 'select(smoothstep(1.0, 1.4, F.edge - jd.x * sign(F.q.x)), step(abs(F.left + jl * F.pitch), F.half - 1.2), F.laid)' : 'smoothstep(1.0, 1.4, F.edge - jd.x * sign(F.q.x))'};
      let v = matRoadRun(F.q.yx * vec2f(0.7, 1.3), jj + F.seed);
      let sx = fract(sin(jl * 3.1 + floor(row / 3.0) * 1.7) * 437.5);
      let k = T.w * mix(vec2f(0.5), vec2f(1.0, 1.05), v) * mix(vec2f(0.75), vec2f(1.1), vec2f(sx, fract(jr * 0.618))) * F.joints * vec2f(keep, 1.0);
      let c = matRoadJoint(jd, vec2f(0.006, 0.007) + v * 0.004, fp) * k;
      j = max(select(c.x, 0.0, F.lined), c.y);
      let hl = (1.0 - smoothstep(vec2f(0.0), 0.15 + fp, ad)) * k;
      col *= 1.0 - max(hl.x, hl.y) * (0.07 + F.age * 0.06);
      let lip = (vec2f(1.0) - smoothstep(vec2f(0.006), vec2f(0.03), ad)) * (1.0 - smoothstep(vec2f(0.005), vec2f(0.02), fp));
      n -= sign(jd) * lip * vec2f(keep, 1.0) * 0.3;
    }
    j = saturate(j);
    col = mix(col, matRoadSEAL, j * 0.85);
    rough = mix(rough, 0.7, j);
    r.cav *= 1.0 - j * 0.5; r.joint = j;
    r.s.col = col; r.s.rough = rough; r.s.n = select(F.across * n.x + F.along * n.y, n.yx, inBox); r.s.h = g.w;
  } else {
    var a = roadG(vec2f(0.0), 1.0, 0.5);
    if (F.det && F.hi && near > 0.0) {
      let k = ${fl(1 / S.tile.asph)};
      let t = roadT(roadL_ASPH, F.c.p * k, F.c.dx * k, F.c.dy * k);
      let kb = k * 0.4;
      let b = roadT(roadL_ASPH, F.c.p.yx * kb + 0.37, F.c.dx.yx * kb, F.c.dy.yx * kb).z;
      a = roadG((t.xy * 2.0 - 1.0) * near, 1.0 + ((t.z * t.z * 2.0 - 1.0) * 1.3 + (b * b * 2.0 - 1.0) * 1.2) * near, mix(0.5, t.w, near));
    }
    let rub = W.x * load; let oil = saturate(W.y * load * (0.9 + F.wait * 0.5));
    r.rub = rub;
    let age = clamp(F.age + (W.w - 0.5) * 0.5, 0.0, 1.0);
    let base = matRoadASPH * (mix(0.8, 1.2, age) + mottle * 1.5) * mix(vec3f(1.0), clamp(tint, vec3f(0.7), vec3f(1.3)), 0.5);
    var col = base * (a.a * (1.0 + rub * 0.2) * (1.0 - oil * 0.3) * (1.0 - W.z * 0.4));
    var rough = mix(0.88 - (a.h - 0.5) * 0.08, 0.7, smoothstep(0.15, 0.9, rub * 0.8 + r.path * 0.25));
    let dk = saturate((1.0 - smoothstep(0.2, 1.0 + W.w * 0.6, F.edge)) * (1.2 - a.h * 0.6));
    col = mix(col, vec3f(0.17, 0.155, 0.135) * a.a, dk * 0.6); rough = mix(rough, 0.92, dk);
    r.s.col = col; r.s.rough = rough; r.s.n = a.n * (1.2 - rub * 0.4); r.s.h = a.h;
    r.cav = mix(0.8, 1.0, smoothstep(0.1, 0.6, a.h));
  }
  r.s.rough = clamp(select(0.9, r.s.rough, F.sheen), select(${fl(aLo)}, ${fl(cLo)}, conc), select(${fl(aHi)}, ${fl(cHi)}, conc));
  matRoadStamps(&r, F.c, under);
  return r;
}

fn matRoadPaintCol(tint: vec3f) -> vec3f {
  let t = tint / max(max(tint.r, max(tint.g, tint.b)), 1e-3);
  let c = select(matRoadWHITE, t * 0.35, min(t.r, min(t.g, t.b)) < 0.7);
  return select(select(c, matRoadGRN, t.g > 0.9 && t.r < 0.6), matRoadYEL, t.b < 0.45 && t.r > 0.9 && t.g > 0.3);
}

fn matRoadPaint(F: matRoadF, r0: matRoadS, uv: vec2f, ux: vec2f, uy: vec2f, shape: u32, ex: u32, tint: vec3f) -> matRoadS {
  let reachI = ex & 7u; let age = 0.3 + f32((ex >> 3u) & 7u) / 7.0 * 0.7; let conc = ((ex >> 6u) & 1u) != 0u;
  var r = r0;
  let hw = select(array<f32, 4>(0.06, 0.1, 0.15, 0.25)[reachI & 3u], 0.3, reachI == 4u);
  let lined = reachI < 5u;
  let edgeD = hw - abs(uv.y);
  let rim = select(0.0, 1.0 - smoothstep(0.0, 0.03, edgeD), lined);
  // Wheels scrub some paint away where they cross it. Lines along the traffic stay whole.
  let scrub = select(max(r.path, r.rub), r.path * 0.3, F.lined);
  let loss = select(0.07 + age * 0.08, 0.04 + age * 0.06, F.lined) + scrub * (0.06 + age * 0.06) + rim * 0.08 * (1.0 - smoothstep(0.01, 0.05, F.c.px)) - select(0.0, 0.08, shape == 2u);
  // Paint leaves the crests first and in scuffed patches.
  let ev = saturate(0.5 + (r.ero - 0.5) * 0.2 + (0.5 - r.s.h) * 1.0);
  let soft = clamp(0.1 + F.c.px * 5.0, 0.1, 0.5);
  let far = smoothstep(0.03, 0.2, F.c.px);
  let keep = mix(smoothstep(loss - soft, loss + soft, ev), saturate(1.0 - loss), select(1.0, far, F.det));
  // A soft, ragged edge that ends in the ground's own colour.
  // Thin lines seen edge-on keep their full width.
  let fpv = max(abs(ux.y) + abs(uy.y), 0.006);
  let cover = select(1.0, mix(saturate((edgeD - 0.004 - (r.s.h - 0.5) * 0.016) / fpv + 0.3), 1.0, smoothstep(0.1, 0.5, fpv / hw)), lined);
  let a = keep * cover * (1.0 - r.joint * 0.6);
  // A thin coat: the ground's tone, grain and relief carry through it.
  let ground = shLum(r.s.col) / select(${fl(lum(K.asphalt))}, ${fl(lum(K.concrete) * 1.12)}, conc);
  let body = mix(mix(0.82, 0.96, saturate((ev - loss) * 2.5)), 0.93, far) - scrub * 0.06;
  let pc = matRoadPaintCol(tint) * (clamp(mix(1.0, ground, 0.35), 0.8, 1.15) * (1.0 + (r.s.h - 0.5) * 0.3 + (r.ero - 0.5) * 0.12) * (1.0 - scrub * 0.12));
  let worn = mix(pc, vec3f(shLum(pc)), age * 0.08);
  r.s.col = mix(r.s.col, worn, a * body);
  r.s.rough = mix(r.s.rough, ${fl(pMid + 0.12)}, select(0.0, a * 0.6, F.sheen));
  r.rub = a * body;
  return r;
}

fn matRoadSurface(s0: Surf) -> Surf {
  let fam = s0.family & 255u;
  if (fam != 16u && fam != 19u) { return roadSurface(s0); }
  matSkip = !${C.on('brdf')};
  // With the road switched off the flat colour is left to the core's own guess.
  if (!${C.on('all')}) { return roadSurface(s0); }
  let sw = roadB[${at}u];
  let conc = select(((s0.extra >> 6u) & 1u) != 0u, s0.param == 1u, fam == 16u);
  matClass = select(MAT_ASPHALT, MAT_ROADCONCRETE, conc);

  let dx = dpdx(s0.pos.xz); let dy = dpdy(s0.pos.xz); let ux = dpdx(s0.uv); let uy = dpdy(s0.uv);
  var s = s0;
  let rel = s.pos - shU.eye.xyz; let dist = max(length(rel), 1e-3);
  let N = normalize(s.n);
  shGeo = N; shHasGeo = true;
  s.emis = vec3f(0.0); s.metal = 0.0;
  var F = matRoadFrame(s.pos, rel, dist, sw);
  let tint = s.albedo * 2.0;
  let id = select(0u, s.extra, fam == 16u);
  let inF = roadIn(F.c.p);
  let k = roadCorr(F.c.p.x);
  let off = abs(F.c.p.y - k.x);
  // Junction paving and markings share the grid of the street they lie on.
  let main = id == 1u || (id == 0u && inF && F.c.p.x < -80.0 && ${P.none ? 'false && ' : wide ? `F.c.p.x >= roadF0.x && F.c.p.x <= roadF0.x + ${fl(Math.max(0, P.nc - 1) * (P.corr || 2))} && ` : ''} (fam == 19u || conc) && off < select(k.y + 2.5, 18.0, conc || fam == 19u));
${laid ? `  F.laid = id >= 2u && roadB[${P.streetAt}u + (id - 2u) * 3u].z == 0.0 && roadB[${P.streetAt}u + (id - 2u) * 3u + 2u].x <= -1e4;
  let own = F.laid;` : '  let own = false;'}
  if (main || own) { matRoadMain(&F, k); }
  F.wl = F.lane; F.wa = F.q.y; F.wp = matRoadLANE; F.wx = matRoadIn(F, F.c.dx); F.wy = matRoadIn(F, F.c.dy);
  if (id >= 2u) { matRoadStreet(&F, id, s.uv, ux, uy, dx, dy); }
  F.qx = matRoadIn(F, F.c.dx); F.qy = matRoadIn(F, F.c.dy);
  if (!own) { F.wl = F.lane; F.wa = F.q.y; F.wp = F.pitch; F.wx = F.qx; F.wy = F.qy; }
  if (!main && !own && inF && (F.hi || id == 0u)) {
    let f = roadField(F.c.p, 0);
    F.edge = f.x * 4.0; F.wait = saturate(f.z * 1.5 - 0.4);
    F.loose = select(0.0, saturate(f.y * 1.4), fam == 19u);
  }
  // One call serves both, since compilers inline each.
  let paint = fam == 19u;
  F.lined = paint && s.param == 0u;
${laid ? '  F.box = select(F.box, 1.0, paint && (s.extra & 7u) == 5u && F.cross.w > 0.0);' : ''}
  F.joints = select(1.0 - F.box, 1.0, own);
  var r = matRoadGround(F, select(s.param, select(0u, 1u, conc), paint), select(tint, vec3f(1.0), paint), select(1.0, select(0.0, 0.8, F.hi), paint));
  if (paint) {
    r = matRoadPaint(F, r, s.uv, ux, uy, s.param, s.extra, tint);
    matClass = select(matClass, MAT_ROADPAINT, r.rub > 0.5);
  }
  s.albedo = max(r.s.col, vec3f(0.002));
  s.n = normalize(N + vec3f(r.s.n.x, 0.0, r.s.n.y));
  s.rough = clamp(r.s.rough, 0.4, 1.0); s.ao = 1.0;
  matCavity = r.cav;
  // Holds sunlit concrete back from bleaching and leaves shade alone.
  shLit = select(1.0, 0.86 + select(0.0, 0.14 * r.rub, paint), conc);
  return s;
}
`;
}
