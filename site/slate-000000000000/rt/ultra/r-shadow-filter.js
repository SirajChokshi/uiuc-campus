// Contact-hardening sun shadow filter for r-shadow. Replaces `shShadow`.
// A spread of filtered taps tells whether a point lies near a shadow edge. Only inside that spread, and only where
// those taps met a caster, is caster depth read to size the penumbra.
import { NC } from '../shade-csm.js';
import { fl } from '../shade-gpu.js';

export const FILTER = {
  /** Cascades with contact hardening. */
  soft: 3,
  /** Tangent of the sun's effective angular radius. */
  angle: 0.00465 * 1.5,
  /** Extra softening of the first metres behind a caster, which hides the facets of shadow proxies. */
  near: 0.008, nearSpan: 4,
  /** Widest penumbra radius in texels, in the first cascade and beyond. */
  reach: [13, 10],
  /** Smallest kernel radius in texels. */
  least: 0.9,
  /** Widest radius, in texels, of the fixed kernel beyond the hardened cascades. */
  far: 1.8,
  /** Taps of medium and wide penumbrae. */
  mid: 12, wide: 24,
};

const GOLD = 2.399963;
const disc = (n, turn = 0) => Array.from({ length: n }, (_, i) => { const r = Math.sqrt((i + 0.5) / n), a = i * GOLD + turn; return [r * Math.cos(a), r * Math.sin(a)]; });
const ring = (n, r, turn) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI + turn; return [r * Math.cos(a), r * Math.sin(a)]; });
const v2 = ([x, y]) => `vec2f(${fl(x)}, ${fl(y)})`;

const PROBE = [[0, 0], ...ring(3, 0.45, 0.3), ...ring(6, 1.0, 0.8)];
const SMALL = ring(4, 0.85, 0.39);
const QUAD = [[0.8, 0.35], [-0.8, -0.35], [-0.35, 0.8], [0.35, -0.8]];

/** A disc with Gaussian-like weights. Medium penumbrae keep it fixed, which leaves them free of grain. */
function kernel(name, n, turned) {
  const P = disc(n, 0.3), W = P.map(([x, y]) => Math.exp(-2.2 * (x * x + y * y))), sum = W.reduce((a, b) => a + b);
  return `const ${name}K = array<vec3f, ${n}>(${P.map(([x, y], i) => `vec3f(${fl(x * 1.25)}, ${fl(y * 1.25)}, ${fl(W[i] / sum)})`).join(', ')});
fn ${name}(r: RshR, k: vec2f${turned ? ', m: mat2x2f' : ''}) -> f32 {
  var s = 0.0;
  for (var i = 0; i < ${n}; i++) { let t = ${name}K[i]; s += rshTap(r, ${turned ? '(m * t.xy)' : 't.xy'} * k) * t.z; }
  return s;
}
`;
}

const leafWGSL = (on) => /* wgsl */`
/** Where a leaf reads cascade c: xy in the map, z compared depth. */
fn shadeLeafAt(c: i32, pos: vec3f) -> vec3f {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let p = pos - C.xyz * (D.z * 1.2 + 0.12);
  return vec3f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w, (dot(C.xyz, p) + C.w) / D.w);
}
fn shadeLeafKernel(c: i32, pos: vec3f, depth: f32, lead: bool) -> f32 {
  let D = shU.csm[c * 4 + 3]; let texel = D.z;
  let t = shadeLeafAt(c, pos);
  var lo = texel * 2.4;
  if (lead) { lo = mix(lo, max(lo, shU.csm[min(c + 1, ${NC - 1}) * 4 + 3].z * 2.04), smoothstep(D.y * 0.65, D.y, depth)); }
  lo = max(max(lo, min(depth * shU.eye.w * 0.5, texel * 3.0)), min(0.035, texel * 5.0));
  let q = clamp(RSH_ANGLE * 6.0, lo, max(lo, texel * 4.0)) * vec2f(length(shU.csm[c * 4].xyz), length(shU.csm[c * 4 + 1].xyz));
  let a = vec2f(0.66, -0.27) * q; let b = vec2f(0.27, 0.66) * q;
  let two = textureSampleCompareLevel(shCsm, shCmp, t.xy + a, c, t.z) + textureSampleCompareLevel(shCsm, shCmp, t.xy - a, c, t.z);
  if (!${on('high')}) { return two * 0.5; }
  return (two + textureSampleCompareLevel(shCsm, shCmp, t.xy + b, c, t.z) + textureSampleCompareLevel(shCsm, shCmp, t.xy - b, c, t.z)) * 0.25;
}
/** One tap with a leaf's bias, for a second or distant lookup. */
fn shadeLeafQuick(pos: vec3f, depth: f32) -> f32 {
  if (shU.light.w < 0.5) { return 1.0; }
  let c = shadeCascade(pos, depth);
  if (c >= ${NC}) { return 1.0; }
  let t = shadeLeafAt(c, pos);
  return textureSampleCompareLevel(shCsm, shCmp, t.xy, c, t.z);
}
/** Metres from pos to the caster toward the sun, or -1.0 in open sun. */
fn shadeGap(pos: vec3f, depth: f32) -> f32 {
  if (shU.light.w < 0.5) { return -1.0; }
  let c = shadeCascade(pos, depth);
  if (c >= ${NC}) { return -1.0; }
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let st = vec2f(dot(A.xyz, pos) + A.w, dot(B.xyz, pos) + B.w);
  let gap = dot(C.xyz, pos) + C.w - textureLoad(shCsm, vec2i(st * vec2f(textureDimensions(shCsm))), c, 0) * D.w;
  return select(-1.0, gap, gap > D.z * 1.5 + 0.01);
}
`;

/** `on(part)` gives a WGSL bool for the live switches `filter` and `soft` and the tier `high`. `low`: the low tier is fixed at load and alone compiled. */
export function filterWGSL({ on = () => 'true', low = false } = {}) {
  if (low) { const was = on; on = (p) => (p === 'high' ? 'false' : was(p)); }
  const both = (one) => `let head = shU.csm[first * 4 + 3];
  var blend = smoothstep(head.y, head.x, depth);
  let last = first == ${NC - 1};
  if (blend > 0.0 && !last && !rshHolds(first + 1, pos)) { blend = 0.0; }
  let count = select(1, 2, blend > 0.0 && !last);
  var s = select(0.0, blend, last);
  for (var k = 0; k < count; k++) { s += ${one('first + k', 'k == 0')} * select(blend, 1.0 - blend, k == 0); }
  return saturate(s);`;
  const fixed = `rshSmall(r, clamp(rshPen(20.0), lo, max(lo, texel * ${fl(FILTER.far)})) * uvM * 1.1);`;
  const turn = '(shIgn(px) - 0.5) * saturate((rt - 5.0) * 0.25) * 1.2';

  return /* wgsl */`
const RSH_ANGLE = ${fl(FILTER.angle)};
/** Penumbra radius in metres at gap metres behind a caster. */
fn rshPen(gap: f32) -> f32 { return gap * RSH_ANGLE + ${fl(FILTER.near * FILTER.nearSpan)} * (1.0 - exp(-gap / ${fl(FILTER.nearSpan)})); }
struct RshR { st: vec2f, z: f32, g: vec2f, inv: f32, c: i32, lim: f32 };
fn rshTap(r: RshR, o: vec2f) -> f32 {
  // Following the receiver's plane away from the light is capped, so bent or uneven surfaces do not shadow themselves.
  return textureSampleCompareLevel(shCsm, shCmp, r.st + o, r.c, (r.z + min(dot(r.g, o), r.lim)) * r.inv);
}
fn rshSmall(r: RshR, k: vec2f) -> f32 {
  return rshTap(r, vec2f(0.0)) * 0.28 + (${SMALL.map((p) => `rshTap(r, ${v2(p)} * k)`).join(' + ')}) * 0.18;
}
fn shadeQuad(r: RshR, k: vec2f) -> f32 { return (${QUAD.map((p) => `rshTap(r, ${v2(p)} * k)`).join(' + ')}) * 0.25; }
${low ? '' : `const RSH_GATE = array<vec2f, ${PROBE.length}>(${PROBE.map(v2).join(', ')});\n` + kernel('rshMid', FILTER.mid, false) + kernel('rshWide', FILTER.wide, true)}

/** Whether cascade c holds p with room for the filter. */
fn rshHolds(c: i32, p: vec3f) -> bool {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2];
  let e = abs(vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w) - 0.5); let z = dot(C.xyz, p) + C.w;
  return max(e.x, e.y) < 0.496 && z > 0.0 && z < shU.csm[c * 4 + 3].w;
}
/** Cascades hug the main view; points seen from another camera take the nearest cascade that holds them. */
fn shadeCascade(p: vec3f, depth: f32) -> i32 {
  var c = shCascade(depth);
  while (c < ${NC} && !rshHolds(c, p)) { c++; }
  return c;
}
${leafWGSL(on)}
/** Filtered visibility on a leaf, without the surface filter. */
fn shadeLeaf(pos: vec3f, depth: f32) -> f32 {
  if (shU.light.w < 0.5 || !${on('filter')}) { return 1.0; }
  let first = shadeCascade(pos, depth);
  if (first >= ${NC}) { return 1.0; }
  ${both((c, l) => `shadeLeafKernel(${c}, pos, depth, ${l})`)}
}

fn shadeReceiver(c: i32, pos: vec3f, nrm: vec3f, uvM: vec2f) -> RshR {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let texel = D.z;
  let ndl = -dot(nrm, C.xyz);
  let f = nrm * select(1.0, -1.0, ndl < 0.0);
  let an = abs(ndl); let slope = sqrt(saturate(1.0 - an * an));
  let tanT = min(slope / max(an, 0.02), 6.0);
  // A filtered compare reads up to a texel away, where the surface lies tanT texels nearer the light.
  let p = pos - C.xyz * (texel * (0.35 + 0.45 * tanT) + 0.002) + f * (texel * (0.25 + 0.6 * slope));
  let sl = vec2f(dot(A.xyz, f), dot(B.xyz, f)) / uvM / max(an, 0.02);
  var r: RshR; r.c = c; r.inv = 1.0 / D.w; r.lim = texel * 3.0 + 0.02;
  r.g = sl * min(1.0, 6.0 / max(length(sl), 1e-4)) / uvM;
  r.st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w); r.z = dot(C.xyz, p) + C.w;
  return r;
}

/** Four taps of one cascade on a solid surface. */
fn shadeQuick(pos: vec3f, nrm: vec3f, depth: f32) -> f32 {
  if (shU.light.w < 0.5) { return 1.0; }
  let c = shadeCascade(pos, depth);
  if (c >= ${NC}) { return 1.0; }
  let uvM = vec2f(length(shU.csm[c * 4].xyz), length(shU.csm[c * 4 + 1].xyz));
  return shadeQuad(shadeReceiver(c, pos, nrm, uvM), uvM * (shU.csm[c * 4 + 3].z * 1.3));
}

fn shadeSurface(c: i32, pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, lead: bool) -> f32 {
  let D = shU.csm[c * 4 + 3]; let texel = D.z; let range = D.w;
  let uvM = vec2f(length(shU.csm[c * 4].xyz), length(shU.csm[c * 4 + 1].xyz));
  let r = shadeReceiver(c, pos, nrm, uvM);
  let least = texel * ${fl(FILTER.least)};
  let ahead = select(max(least, shU.csm[min(c + 1, ${NC - 1}) * 4 + 3].z * ${fl(FILTER.least * 0.8)}), least, lead && c == ${NC - 1});
  let lo = max(mix(least, ahead, smoothstep(D.y * 0.8, D.y, depth)), min(depth * shU.eye.w * 0.5, texel * 3.0));
  ${low ? `return ${fixed}` : `if (c >= ${FILTER.soft} || !${on('soft')} || !${on('high')}) { return ${fixed} }`}
${low ? '' : `  let size = vec2f(textureDimensions(shCsm));
  let hi = max(lo, min(texel * select(${fl(FILTER.reach[1])}, ${fl(FILTER.reach[0])}, c == 0), rshPen(40.0)));
  let hu = max(hi, texel * 3.0) * uvM;
  var gate = 0.0; var met = 0u;
  for (var i = 0u; i < ${PROBE.length}u; i++) {
    let g = rshTap(r, RSH_GATE[i] * hu);
    gate += g; met |= select(0u, 1u << i, g < 0.999);
  }
  gate /= ${fl(PROBE.length)};
  if (gate <= 0.001) { return 0.0; }
  if (gate >= 0.999) { return 1.0; }
  let margin = 1.0 / (texel * 1.5 + 0.01);
  var acc = vec4f(0.0);
  while (met != 0u) {
    let d = RSH_GATE[firstTrailingBit(met)]; met &= met - 1u;
    let o = d * hu;
    let gap = min(r.z + min(dot(r.g, o), r.lim) - textureLoad(shCsm, clamp(vec2i((r.st + o) * size), vec2i(0), vec2i(size) - 1), c, 0) * range, 100.0);
    let w = saturate(gap * margin);
    // Casters count by how far their own penumbra reaches this point, which keeps contact crisp.
    let reach = rshPen(max(gap, 0.0)) * 1.5 + lo * 2.0;
    let near = w * (1.0 - smoothstep(reach, reach * 2.0 + hi * 0.25, length(d) * hi));
    acc += vec4f(gap * near, near, gap * w, w);
  }
  let gap = mix(acc.z / max(acc.w, 0.05), acc.x / max(acc.y, 0.05), saturate(acc.y * 2.0));
  let rad = clamp(rshPen(gap), lo, hi);
  let rt = rad / texel; let kk = rad * uvM;
  if (rt < 1.6) { return rshSmall(r, kk * 1.15); }
  if (rt < 5.0) { return rshMid(r, kk); }
  // Only the widest penumbrae turn a little, enough to break up copies of thin casters.
  let a = ${turn}; let ca = cos(a); let sa = sin(a);
  return rshWide(r, kk, mat2x2f(ca, sa, -sa, ca));`}
}

fn rshShadow(pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, leaf: bool) -> f32 {
  if (shU.light.w < 0.5 || !${on('filter')}) { return 1.0; }
  if (leaf) { return shadeLeaf(pos, depth); }
  let first = shadeCascade(pos, depth);
  if (first >= ${NC}) { return 1.0; }
  ${both((c, l) => `shadeSurface(${c}, pos, nrm, depth, px, ${l})`)}
}
`;
}

/** `shVis` for the lighting shader: points outside the main view, as reflections look up, take a cascade that holds them. */
export const VIS_WGSL = /* wgsl */`
fn rshVis(p: vec3f, depth: f32) -> f32 {
  if (shU.light.w < 0.5) { return 1.0; }
  let c = shadeCascade(p, depth);
  if (c >= ${NC}) { return 1.0; }
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let q = p - C.xyz * D.z * 2.0;
  return textureSampleCompareLevel(shCsm, shCmp, vec2f(dot(A.xyz, q) + A.w, dot(B.xyz, q) + B.w), c, (dot(C.xyz, q) + C.w) / D.w);
}
`;
